import { chromium } from 'playwright';

/**
 * Captures the four clinical steps + the top bar at a given width so the
 * Prompt 3 layout can be reviewed visually.
 *
 *   node scripts/.prompt3-shots.mjs [width]
 */
const width = Number(process.argv[2] || 390);
const base = process.env.BASE_URL || 'http://localhost:4173/';

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  viewport: { width, height: 844 },
  deviceScaleFactor: 2,
  locale: 'ar-IQ',
  serviceWorkers: 'block',
});
const page = await context.newPage();
page.on('pageerror', (error) => console.log('PAGEERROR', String(error)));

await page.goto(base, { waitUntil: 'networkidle', timeout: 60000 });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle', timeout: 60000 });
await page.waitForTimeout(700);
const localContinue = page.getByRole('button', { name: /المتابعة محلياً بدون حساب/ });
if (await localContinue.count()) {
  await localContinue.first().click();
  await page.waitForTimeout(700);
}
await page.screenshot({ path: `scripts/.prompt3-shot-${width}-1-registration.png` });

await page.locator('input[placeholder="مدرسة..."]').fill('مدرسة النور الابتدائية');
await page.locator('select').first().selectOption({ label: 'حكومي حضري' }).catch(() => {});
await page.locator('input[placeholder="NURSE-01"]').fill('NURSE-01').catch(() => {});

const clickText = async (text, mode = 'exact') => {
  const found = await page.evaluate(({ text, mode }) => {
    const button = Array.from(document.querySelectorAll('button')).find((item) => {
      const label = item.textContent.trim();
      if (mode === 'startsWith') return label.startsWith(text);
      if (mode === 'includes') return label.includes(text);
      return label === text;
    });
    if (!button) return false;
    button.click();
    return true;
  }, { text, mode });
  if (!found) throw new Error(`missing button: ${text}`);
  await page.waitForTimeout(250);
};

await clickText('كود تلقائي');
await clickText('الصف 1', 'startsWith');
await clickText('موجودة وموقعة', 'startsWith');
await clickText('ذكر', 'includes');
await clickText('بدون نظارة', 'includes');
await clickText('بدء المؤقت');
await page.waitForTimeout(300);
await page.evaluate(() => {
  document.querySelectorAll('button').forEach((button) => {
    if (button.textContent.trim() === '6/6') button.click();
  });
});
await page.waitForTimeout(500);
await page.screenshot({ path: `scripts/.prompt3-shot-${width}-2-filled.png` });

await clickText('متابعة إلى فحص البصر', 'startsWith');
await page.waitForTimeout(1500);
await page.screenshot({ path: `scripts/.prompt3-shot-${width}-3-acuity.png` });

await browser.close();
console.log(`shots written for ${width}px`);
