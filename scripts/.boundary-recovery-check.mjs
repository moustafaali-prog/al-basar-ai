import { chromium } from 'playwright';

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ar-IQ', serviceWorkers: 'block' });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (err) => errors.push(String(err)));

let blocked = true;
await page.route('**/RegistrationAndPaperStation-*.js', (route) => {
  if (blocked) return route.abort();
  return route.continue();
});

await page.goto('http://localhost:4173/', { waitUntil: 'networkidle', timeout: 60000 });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle', timeout: 60000 });
await page.waitForTimeout(700);
await page.getByRole('button', { name: 'المتابعة محلياً بدون حساب' }).click();
await page.waitForTimeout(1200);

const failure = await page.evaluate(() => ({
  errorCard: !!document.querySelector('.app-error-card'),
  text: document.querySelector('.app-error-card')?.innerText?.slice(0, 180),
  station: !!document.querySelector('.station-content'),
}));

blocked = false;
await page.evaluate(() => {
  const button = Array.from(document.querySelectorAll('.app-error-card button')).find((b) => b.textContent.includes('إعادة المحاولة'));
  if (button) button.click();
});
await page.waitForTimeout(2500);

const gateAfterReload = await page.getByRole('button', { name: 'المتابعة محلياً بدون حساب' }).count();
if (gateAfterReload) {
  await page.getByRole('button', { name: 'المتابعة محلياً بدون حساب' }).click();
  await page.waitForTimeout(1200);
}

const recovery = await page.evaluate(() => ({
  errorCard: !!document.querySelector('.app-error-card'),
  station: !!document.querySelector('.station-content'),
  heading: document.querySelector('.station-content h2, .station-content h3')?.textContent?.trim(),
  gate: !!document.querySelector('.auth-dialog'),
  body: document.body.innerText.slice(0, 200),
}));

console.log(JSON.stringify({ failure, gateAfterReload, recovery, errors }, null, 2));
await browser.close();
