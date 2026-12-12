import { chromium } from 'playwright';

/** Screenshots steps 3 and 4 at a given width after completing steps 1–2. */
const width = Number(process.argv[2] || 360);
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

async function clickText(text, mode = 'exact') {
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
}

await page.goto(base, { waitUntil: 'networkidle', timeout: 60000 });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle', timeout: 60000 });
await page.waitForTimeout(600);
const localContinue = page.getByRole('button', { name: /المتابعة محلياً بدون حساب/ });
if (await localContinue.count()) {
  await localContinue.first().click();
  await page.waitForTimeout(600);
}

await page.locator('input[placeholder="مدرسة..."]').fill('مدرسة النور الابتدائية');
await page.locator('select').first().selectOption({ label: 'حكومي حضري' }).catch(() => {});
await page.locator('input[placeholder="NURSE-01"]').fill('NURSE-01').catch(() => {});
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
await page.waitForTimeout(400);
await clickText('متابعة إلى فحص البصر', 'startsWith');
await page.waitForTimeout(1200);
await clickText('ابدأ الآن');
await page.waitForSelector('.acuity-eye-badge', { timeout: 8000 });
const answer = async () => {
  const letter = await page.evaluate(() => {
    const holder = document.querySelector('.optotype-holder');
    return (holder?.textContent || '').trim().replace(/[^HOTV]/g, '').slice(0, 1);
  });
  if (!letter) return;
  await page.evaluate((key) => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  }, letter);
  await page.waitForTimeout(140);
};
for (let i = 0; i < 24; i += 1) await answer();
await page.waitForFunction(() => document.body.innerText.includes('انتقل إلى العين اليسرى'), { timeout: 10000 });
await clickText('ابدأ فحص العين اليسرى', 'includes');
await page.waitForSelector('.acuity-eye-badge', { timeout: 8000 });
for (let i = 0; i < 24; i += 1) await answer();
await page.waitForFunction(() => document.body.innerText.includes('اكتمل فحص العينين'), { timeout: 10000 });
await page.waitForTimeout(500);
await page.screenshot({ path: `scripts/.prompt3-shot-${width}-2b-acuity-done.png` });
await clickText('متابعة إلى فحص العين', 'startsWith');
await page.waitForSelector('.ocular-layout', { timeout: 20000 });
await page.waitForTimeout(800);
await page.screenshot({ path: `scripts/.prompt3-shot-${width}-3-biometry.png` });

await page.waitForFunction(
  () => Array.from(document.querySelectorAll('summary')).some((s) => s.textContent.includes('قيم جاهزة')),
  { timeout: 10000 },
);
await page.evaluate(() => {
  const summary = Array.from(document.querySelectorAll('summary')).find((s) => s.textContent.includes('قيم جاهزة'));
  if (summary) summary.click();
});
await page.waitForTimeout(400);
await clickText('طبيعي مبدئياً', 'includes');
await clickText('العينان سليمتان ظاهرياً', 'startsWith');
await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
await page.waitForTimeout(300);
await page.screenshot({ path: `scripts/.prompt3-shot-${width}-3b-biometry-bottom.png` });
await clickText('عرض النتيجة');
await page.waitForTimeout(1600);
await page.evaluate(() => window.scrollTo(0, 0));
await page.screenshot({ path: `scripts/.prompt3-shot-${width}-4-result.png` });
await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
await page.waitForTimeout(400);
await page.screenshot({ path: `scripts/.prompt3-shot-${width}-4b-result-bottom.png` });

await browser.close();
console.log(`journey shots written for ${width}px`);
