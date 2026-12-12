import { chromium } from 'playwright';
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, locale: 'ar-IQ' });
await page.goto('http://localhost:3000/', { waitUntil: 'networkidle' });
await page.getByRole('button', { name: 'المتابعة محلياً بدون حساب' }).click();
await page.getByRole('button', { name: 'أدوات الفاحص' }).click();
await page.waitForTimeout(300);
console.log('VISIBLE BUTTONS');
for (const b of await page.getByRole('button').all()) {
  if (!(await b.isVisible())) continue;
  console.log(JSON.stringify((await b.innerText()).trim()), await b.getAttribute('aria-label'), await b.getAttribute('class'));
}
console.log('VISIBLE SUMMARIES');
for (const s of await page.locator('summary').all()) {
  if (!(await s.isVisible())) continue;
  console.log(JSON.stringify((await s.innerText()).trim()), await s.getAttribute('class'));
}
console.log('TEXT', (await page.locator('body').innerText()).slice(0,5000));
await page.screenshot({path:'scripts/.drawer.png', fullPage:false});
await browser.close();
