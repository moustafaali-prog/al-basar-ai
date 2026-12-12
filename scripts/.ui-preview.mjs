import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const OUT = resolve('scripts/.ui-preview');
const BASE_URL = process.env.BASE_URL || 'http://localhost:4173/';
mkdirSync(OUT, { recursive: true });

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function clickText(page, text, mode = 'exact') {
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
  await wait(250);
}

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'ar-IQ' });
const page = await context.newPage();
await page.goto(BASE_URL, { waitUntil: 'networkidle' });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(600);
await page.getByRole('button', { name: /المتابعة محلياً بدون حساب/ }).click();
await page.waitForTimeout(500);

await page.screenshot({ path: `${OUT}/step1-top.png`, fullPage: false });
await page.evaluate(() => window.scrollTo(0, 420));
await wait(300);
await page.screenshot({ path: `${OUT}/step1-mid.png`, fullPage: false });

// session context
await page.locator('input[placeholder="مدرسة..."]').fill('مدرسة النور الابتدائية');
await page.locator('select').first().selectOption({ label: 'حكومي حضري' }).catch(() => {});
await page.locator('input[placeholder="NURSE-01"]').fill('NURSE-01');
await clickText(page, 'كود تلقائي');
await clickText(page, 'الصف 1', 'startsWith');
await clickText(page, 'ذكر', 'includes');
await clickText(page, 'بدون نظارة', 'includes');
await clickText(page, 'موجودة وموقعة', 'startsWith');
await page.evaluate(() => {
  document.querySelector('.session-bar__summary')?.click();
});
await wait(300);
await page.evaluate(() => window.scrollTo(0, 0));
await wait(300);
await page.screenshot({ path: `${OUT}/step1-top.png`, fullPage: false });
await page.evaluate(() => window.scrollTo(0, 420));
await wait(300);
await page.screenshot({ path: `${OUT}/step1-mid.png`, fullPage: false });

// open pre-screen questions
await clickText(page, 'نعم');
await page.evaluate(() => window.scrollTo(0, 700));
await wait(300);
await page.screenshot({ path: `${OUT}/step1-prescreen.png`, fullPage: false });
await clickText(page, 'لا');

await page.getByRole('button', { name: 'بدء مؤقت فحص 6م' }).click();
await page.evaluate(() => {
  document.querySelectorAll('button').forEach((b) => { if (b.textContent.trim() === '6/6') b.click(); });
});
await wait(400);
await page.evaluate(() => {
  const el = document.querySelector('.paper-card');
  el?.scrollIntoView({ block: 'center' });
});
await wait(300);
await page.screenshot({ path: `${OUT}/step1-paper.png`, fullPage: false });

await clickText(page, 'متابعة إلى فحص البصر', 'startsWith');
await page.waitForSelector('.acuity-start-card', { timeout: 15000 });
await page.screenshot({ path: `${OUT}/step2-start.png`, fullPage: false });
await clickText(page, 'ابدأ الآن');
await page.waitForSelector('.acuity-hud-eye', { timeout: 10000 });
await wait(400);
await page.screenshot({ path: `${OUT}/step2-live.png`, fullPage: false });

// answer until the OS gate
const answer = async () => {
  const letter = await page.evaluate(() => {
    const holder = document.querySelector('.optotype-holder');
    return (holder?.textContent || '').trim().replace(/[^HOTV]/g, '').slice(0, 1);
  });
  if (!letter) return;
  await page.evaluate((key) => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  }, letter);
  await wait(140);
};
for (let i = 0; i < 24; i += 1) await answer();
await page.waitForFunction(() => document.body.innerText.includes('انتقل إلى OS'), { timeout: 10000 });
await page.screenshot({ path: `${OUT}/step2-gate.png`, fullPage: false });
await clickText(page, 'ابدأ فحص العين اليسرى', 'includes');
for (let i = 0; i < 24; i += 1) await answer();
await page.waitForFunction(() => document.body.innerText.includes('اكتمل فحص العينين'), { timeout: 10000 });
await wait(400);
await page.screenshot({ path: `${OUT}/step2-done.png`, fullPage: false });

await clickText(page, 'متابعة إلى فحص العين', 'startsWith');
await page.waitForSelector('.ocular-layout', { timeout: 20000 });
await wait(600);
await page.screenshot({ path: `${OUT}/step3-top.png`, fullPage: false });
await page.evaluate(() => window.scrollTo(0, 460));
await wait(300);
await page.screenshot({ path: `${OUT}/step3-mid.png`, fullPage: false });

await page.evaluate(() => {
  const summary = Array.from(document.querySelectorAll('summary')).find((s) => s.textContent.includes('قيم جاهزة'));
  summary?.click();
});
await wait(400);
await clickText(page, 'طبيعي مبدئياً', 'includes');
await clickText(page, 'سليمة');
await page.evaluate(() => window.scrollTo(0, 0));
await wait(300);
await page.screenshot({ path: `${OUT}/step3-filled.png`, fullPage: false });

await clickText(page, 'عرض النتيجة');
await page.waitForSelector('.result-stage', { timeout: 15000 });
await wait(600);
await page.screenshot({ path: `${OUT}/step4-top.png`, fullPage: false });
await page.evaluate(() => window.scrollTo(0, 420));
await wait(300);
await page.screenshot({ path: `${OUT}/step4-mid.png`, fullPage: false });

// drawer
await page.evaluate(() => {
  document.querySelector('button[aria-label="أدوات الفاحص"]')?.click();
});
await page.waitForSelector('.admin-drawer', { timeout: 10000 });
await wait(600);
await page.screenshot({ path: `${OUT}/drawer.png`, fullPage: false });

console.log('done');
await browser.close();
