import { execFileSync } from "node:child_process"
import { mkdirSync, renameSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { chromium } from "playwright"

/**
 * Records a silent walkthrough of the live wallet for the demo video, with pauses where the voiceover talks.
 * Writes on chain: with the local demo keys, or on the public site with a fresh sponsored wallet. Usage: node e2e/record.mjs <out dir> [url]
 * Scenes: landing and hero tracker, the problem, how it works, seal and send (accepted), a mismatched send (held), tracking a deposit, Q-Day.
 */
const [out = "/tmp/travelseal-video", url = "http://127.0.0.1:5179/"] = process.argv.slice(2)
mkdirSync(out, { recursive: true })
const size = { width: 1440, height: 900 }
const browser = await chromium.launch()
const context = await browser.newContext({ viewport: size, recordVideo: { dir: out, size } })
const page = await context.newPage()
const pause = (ms) => page.waitForTimeout(ms)
const t0 = Date.now()
const marks = []
// Seconds since the recording started, so each scene can be cut and timed to the voiceover afterwards.
const mark = (s) => {
  marks.push({ scene: s, t: (Date.now() - t0) / 1000 })
  console.log(`${((Date.now() - t0) / 1000).toFixed(1)}s ${s}`)
}
const go = async (id) => {
  await page.locator(`#${id}`).evaluate((el) => el.scrollIntoView({ behavior: "smooth", block: "start" }))
  await pause(1500)
}
const tracker = () => page.getByText("Your transfer").locator("xpath=ancestor::*[@data-slot='card'][1]")

await page.goto(url)
await page.locator(".stamp").first().waitFor({ timeout: 60000 }) // the hero's real transfer has loaded
mark("landing")
await pause(10000)
await go("problem")
mark("the problem")
await pause(12000)
await page.mouse.wheel(0, 250)
await pause(12000)
await go("how")
mark("how it works")
await pause(12000)

await go("send")
const create = page.getByRole("button", { name: "Create my wallet" })
if (await create.isVisible().catch(() => false)) {
  // Public site: a fresh, sponsored wallet made in the browser.
  mark("create wallet")
  await pause(3000)
  await create.click()
  await page.getByRole("button", { name: "Seal and send" }).waitFor({ timeout: 180000 })
  await go("send")
  await pause(4000)
}
mark("to: an address with no key")
const toField = page.getByLabel("To")
const exchange = await toField.inputValue()
await toField.fill("qor10gwyu2ua3uaxchstr5h54rrwnv7477spxkmprv")
await page.getByText("This demo can only seal to").waitFor()
await pause(4500)
await toField.fill(exchange)
await pause(2500)
mark("send: honest")
await page.getByLabel("Amount (fUSD)").fill("1")
await pause(2500)
await page.getByRole("button", { name: "Seal and send" }).click()
await tracker().getByText("Accepted and credited", { exact: true }).last().waitFor({ timeout: 300000 })
await tracker().evaluate((el) => el.scrollIntoView({ behavior: "smooth", block: "center" }))
mark("accepted")
await pause(8000)

await go("send")
mark("send: mismatch")
await page.getByText(/make 20% less arrive/).click()
await pause(2000)
await page.getByRole("button", { name: "Seal and send" }).click()
await tracker().getByText("Held: the deposit doesn’t match your record", { exact: true }).last().waitFor({ timeout: 300000 })
await tracker().evaluate((el) => el.scrollIntoView({ behavior: "smooth", block: "center" }))
mark("held")
await pause(8000)

await go("track")
mark("track")
await page.getByRole("button", { name: "Accepted", exact: true }).click()
await page.locator("#track").getByText("Accepted and credited").first().waitFor({ timeout: 60000 })
  await page.locator("#track [data-slot=card]").last().evaluate((el) => el.scrollIntoView({ behavior: "smooth", block: "center" }))
await pause(5000)

await go("why")
mark("q-day")
await pause(6000) // the story reads before it plays
await page.getByRole("button", { name: "Simulate Q-Day" }).click()
await page.getByText("What Eve reads from the RSA copy").waitFor({ timeout: 120000 })
await pause(8000)
await page.mouse.wheel(0, 500)
await pause(14000)
mark("end")

writeFileSync(join(out, "marks.json"), JSON.stringify(marks, null, 2))
await context.close()
await browser.close()
const webm = await page.video().path() // this run's own file, never a leftover from an earlier run
const final = join(out, "walkthrough.webm")
renameSync(webm, final)
try {
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", final, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20", join(out, "walkthrough.mp4")])
  console.log("wrote", join(out, "walkthrough.mp4"))
} catch {
  console.log("wrote", final, "(no ffmpeg for mp4)")
}
