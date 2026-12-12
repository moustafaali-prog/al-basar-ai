import { chromium } from 'playwright';

const base = process.env.BASE_URL || 'http://localhost:3000/';
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext();
const page = await context.newPage();
const errors = [];
page.on('pageerror', (error) => errors.push(String(error)));
page.on('console', (message) => {
  // A remote auth/font endpoint can time out in the offline sandbox; only
  // application-level errors (same-origin) are treated as failures.
  if (message.type() !== 'error') return;
  const location = message.location?.()?.url ?? '';
  if (location.startsWith(base) || location === '') errors.push(message.text());
});

await page.goto(base, { waitUntil: 'networkidle', timeout: 60000 });
await page.waitForTimeout(1200);

// Dismiss the startup authentication gate offline (the escape hatch).
const localContinue = page.getByRole('button', { name: /المتابعة محلياً بدون حساب/ });
if (await localContinue.count()) {
  await localContinue.first().click();
  await page.waitForTimeout(800);
}

// The registration station must be visible and must not ask for a child name.
const bodyText = await page.locator('body').innerText();
if (!bodyText.includes('بالكود فقط')) throw new Error('Missing "code only" badge');
if (bodyText.includes('اسم التلميذ')) throw new Error('Child name field is still present');

const consent = page.locator('input[type="checkbox"]').first();
if (!(await consent.count())) throw new Error('Consent flash-photo checkbox missing');
const checked = await consent.isChecked();
if (!checked) throw new Error('Consent flash-photo default is not 1');

// PIN lock: the calibration module is admin-only and not mounted by default.
const pins = await page.locator('#calibration-pin').count();
if (pins > 0) throw new Error('Calibration PIN input should not be visible before calibration');

console.log(JSON.stringify({
  badge: bodyText.includes('بالكود فقط'),
  childNameVisible: bodyText.includes('اسم التلميذ'),
  consentDefault: checked,
  errors,
}, null, 2));

await browser.close();
if (errors.length) process.exitCode = 1;
