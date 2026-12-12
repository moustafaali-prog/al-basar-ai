import { chromium } from 'playwright';
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, locale: 'ar-IQ' });
await page.goto('http://localhost:3000/', { waitUntil: 'networkidle' });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle' });
console.log('TITLE', await page.title());
console.log('BUTTONS');
for (const b of await page.getByRole('button').all()) {
  console.log(JSON.stringify((await b.innerText()).trim()), await b.getAttribute('aria-label'), await b.getAttribute('class'));
}
console.log('SUMMARIES');
for (const s of await page.locator('summary').all()) console.log(JSON.stringify((await s.innerText()).trim()));
console.log('INPUTS');
for (const i of await page.locator('input').all()) console.log(await i.getAttribute('id'), await i.getAttribute('placeholder'), await i.getAttribute('type'));
await browser.close();
