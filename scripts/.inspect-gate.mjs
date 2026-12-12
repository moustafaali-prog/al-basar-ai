import { chromium } from 'playwright';
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, locale: 'ar-IQ' });
await page.goto('http://localhost:3000/', { waitUntil: 'networkidle' });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(1000);
console.log('VISIBLE BUTTONS');
for (const b of await page.getByRole('button').all()) {
  if (!(await b.isVisible())) continue;
  console.log(JSON.stringify((await b.innerText()).trim()), await b.getAttribute('aria-label'), await b.getAttribute('class'));
}
console.log('DIALOGS', await page.getByRole('dialog').allInnerTexts());
await browser.close();
