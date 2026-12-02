import { chromium } from "playwright"

/**
 * Drives the wallet on qorechain-diana with the local demo keys: seal and send, then the exchange stand-in answers.
 * Usage: node e2e/flow.mjs [url] [screenshot dir] [same|less]. "less" makes 20% less arrive, which must end Held.
 */
const [url = "http://127.0.0.1:5179/", dir = "/tmp", landing = "same"] = process.argv.slice(2)
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
const errors = []
page.on("pageerror", (e) => errors.push(String(e)))
await page.goto(`${url}#send`)
await page.getByText("Demo wallet").waitFor({ timeout: 30000 })
await page.getByLabel("Amount (fUSD)").fill("1")
if (landing === "less") await page.getByText(/make 20% less arrive/).click()
await page.getByRole("button", { name: "Seal and send" }).click()
const tracker = page.getByText("Your transfer").locator("xpath=ancestor::*[@data-slot='card'][1]")
await tracker.getByText(landing === "less" ? "Held: the deposit doesn’t match your record" : "Accepted and credited", { exact: true }).last().waitFor({ timeout: 300000 })
await page.waitForTimeout(1000)
await tracker.screenshot({ path: `${dir}/flow-${landing}.png` })
console.log("result:", (await tracker.innerText()).split("\n").slice(0, 4).join(" | "))
console.log("links:", await tracker.locator("a[href*='explore.qore.network']").count())
console.log("errors:", errors.length ? errors : "none")
await browser.close()
