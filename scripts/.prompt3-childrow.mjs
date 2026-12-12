import { chromium } from "playwright";
const width = Number(process.argv[2] || 360);
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width, height: 844 }, deviceScaleFactor: 2, locale: "ar-IQ", serviceWorkers: "block" });
const page = await context.newPage();
await page.goto("http://localhost:4173/", { waitUntil: "networkidle", timeout: 60000 });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: "networkidle", timeout: 60000 });
await page.waitForTimeout(600);
const c = page.getByRole("button", { name: /المتابعة محلياً بدون حساب/ });
if (await c.count()) { await c.first().click(); await page.waitForTimeout(600); }
await page.locator("#child-id").scrollIntoViewIfNeeded();
await page.waitForTimeout(400);
await page.screenshot({ path: `scripts/.prompt3-childrow-${width}.png` });
const info = await page.evaluate(() => {
  const row = document.querySelector(".child-code-row");
  const r = row.getBoundingClientRect();
  return { row: { x: Math.round(r.x), w: Math.round(r.width) }, children: Array.from(row.children).map((el) => { const b = el.getBoundingClientRect(); return { tag: el.tagName, x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) }; }) };
});
console.log(JSON.stringify(info, null, 2));
await browser.close();
