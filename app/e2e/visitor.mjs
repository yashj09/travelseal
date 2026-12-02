import { chromium } from "playwright"

/**
 * A stranger on the public site: create a wallet (sponsored), send an honest deposit (Accepted), then one where 20%
 * less arrives (Held). Usage: node e2e/visitor.mjs [url] [screenshot dir]
 */
const [url = "https://travelseal.vercel.app/", dir = "/tmp"] = process.argv.slice(2)
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
const errors = []
page.on("pageerror", (e) => errors.push(String(e)))
const t0 = Date.now()
const at = (m) => console.log(`${((Date.now() - t0) / 1000).toFixed(0)}s ${m}`)
await page.goto(`${url}#send`)
await page.getByRole("button", { name: "Create my wallet" }).click()
await page.getByRole("button", { name: "Seal and send" }).waitFor({ timeout: 150000 })
at("wallet ready")
const tracker = page.locator("#send")
const sendOnce = async (expect) => {
  await page.getByLabel("Amount (fUSD)").fill("1")
  await page.getByRole("button", { name: "Seal and send" }).click()
  await Promise.race([
    tracker.getByText(expect, { exact: false }).first().waitFor({ timeout: 240000 }),
    page.getByText("The send didn’t finish").waitFor({ timeout: 240000 }).then(async () => { throw new Error(await page.locator("[role=alert]").last().innerText()) }),
  ])
  await page.getByRole("button", { name: "Seal and send" }).and(page.locator(":not([disabled])")).waitFor({ timeout: 30000 })
  at(`saw ${expect}`)
}
try {
  await sendOnce("Accepted and credited")
  await page.screenshot({ path: `${dir}/visitor-accepted.png`, fullPage: false })
  await page.getByText(/make 20% less arrive/).click()
  await sendOnce("Held: the deposit doesn’t match your record")
  await page.screenshot({ path: `${dir}/visitor-held.png`, fullPage: false })
} finally {
  console.log("page errors:", errors.length ? errors : "none")
  await browser.close()
}
