import { chromium } from 'playwright';

const base = process.env.BASE_URL || 'http://localhost:4173/';
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const errors = [];
page.on('pageerror', (error) => errors.push(String(error)));

await page.goto(base, { waitUntil: 'networkidle', timeout: 60000 });
await page.waitForTimeout(1000);
const localContinue = page.getByRole('button', { name: /المتابعة محلياً بدون حساب/ });
if (await localContinue.count()) {
  await localContinue.first().click();
  await page.waitForTimeout(600);
}

// Open the examiner tools drawer and switch to the records panel.
await page.evaluate(() => {
  const button = document.querySelector('button[aria-label="أدوات الفاحص"]');
  button?.click();
});
await page.waitForTimeout(800);
await page.evaluate(() => {
  const button = Array.from(document.querySelectorAll('button')).find((item) => item.textContent.includes('سجلاتي وتنزيلها'));
  button?.click();
});
await page.waitForTimeout(2500);

const panel = await page.evaluate(() => {
  const content = document.querySelector('.admin-drawer__content');
  const text = content?.innerText ?? '';
  return {
    hasPanel: text.includes('سجلاتي على هذا الجهاز'),
    hasUnsynced: text.includes('غير مزامن'),
    hasBackup: text.includes('آخر نسخة'),
    hasJsonButton: text.includes('نسخة JSON'),
    hasCsvButton: text.includes('تنزيل سجلاتي'),
    snippet: text.slice(0, 220),
  };
});

console.log(JSON.stringify({ panel, errors }, null, 2));
await browser.close();
if (errors.length || !panel.hasPanel || !panel.hasUnsynced || !panel.hasBackup) process.exitCode = 1;
