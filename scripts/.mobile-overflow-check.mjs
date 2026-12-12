import { chromium } from 'playwright';

/**
 * Prompt 3 · mobile hygiene check.
 *
 * Walks the whole four-step clinical journey at 360 / 390 / 412 px and asserts
 * that no screen ever produces a horizontal scrollbar (and that the page
 * reports no runtime errors while doing so).
 *
 *   BASE_URL=http://localhost:4173/ node scripts/.mobile-overflow-check.mjs
 */
const base = process.env.BASE_URL || 'http://localhost:4173/';
const widths = (process.env.WIDTHS || '360,390,412').split(',').map((value) => Number(value.trim()));

const browser = await chromium.launch({ headless: true });
const results = [];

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
  await page.waitForTimeout(220);
}

async function clickLabel(page, label) {
  const found = await page.evaluate((label) => {
    const button = document.querySelector(`button[aria-label="${label}"]`);
    if (!button) return false;
    button.click();
    return true;
  }, label);
  if (!found) throw new Error(`missing labelled button: ${label}`);
  await page.waitForTimeout(220);
}

async function measure(page, label) {
  const metrics = await page.evaluate(() => {
    const doc = document.documentElement;
    const overflow = Math.max(
      doc.scrollWidth - doc.clientWidth,
      document.body.scrollWidth - doc.clientWidth,
    );
    const offenders = [];
    document.querySelectorAll('body *').forEach((el) => {
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') return;
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && (rect.right > doc.clientWidth + 1 || rect.left < -1)) {
        offenders.push({
          tag: el.tagName.toLowerCase(),
          cls: (el.className && typeof el.className === 'string' ? el.className : '').slice(0, 70),
          text: (el.textContent || '').trim().slice(0, 40),
          left: Math.round(rect.left),
          right: Math.round(rect.right),
        });
      }
    });
    return {
      horizontalOverflow: overflow,
      scrollWidth: doc.scrollWidth,
      clientWidth: doc.clientWidth,
      offenders: offenders.slice(0, 8),
    };
  });
  return { label, ...metrics };
}

for (const width of widths) {
  const context = await browser.newContext({
    viewport: { width, height: 844 },
    deviceScaleFactor: 2,
    locale: 'ar-IQ',
    serviceWorkers: 'block',
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    const text = msg.text();
    // Network failures for optional third-party assets (the web font CSS) are
    // not app errors and must not fail the layout gate.
    if (/Failed to load resource|ERR_(CONNECTION|NETWORK|INTERNET)/i.test(text)) return;
    errors.push(text);
  });

  const screens = [];
  await page.goto(base, { waitUntil: 'networkidle', timeout: 60000 });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForTimeout(700);

  const localContinue = page.getByRole('button', { name: /المتابعة محلياً بدون حساب/ });
  if (await localContinue.count()) {
    await localContinue.first().click();
    await page.waitForTimeout(700);
  }

  screens.push(await measure(page, 'step-1-registration'));

  // --- Step 1: fill the paper station ---------------------------------------
  await page.locator('input[placeholder="مدرسة..."]').fill('مدرسة النور الابتدائية');
  await page.locator('select').first().selectOption({ label: 'حكومي حضري' }).catch(() => {});
  await page.locator('input[placeholder="NURSE-01"]').fill('NURSE-01').catch(() => {});
  await clickText(page, 'كود تلقائي');
  await clickText(page, 'الصف 1', 'startsWith');
  await clickText(page, 'موجودة وموقعة', 'startsWith');
  await clickText(page, 'ذكر', 'includes');
  await clickText(page, 'بدون نظارة', 'includes');
  await clickText(page, 'لا');
  await clickLabel(page, 'بدء مؤقت فحص 6م');
  await page.waitForTimeout(300);
  await page.evaluate(() => {
    document.querySelectorAll('button').forEach((button) => {
      if (button.textContent.trim() === '6/6') button.click();
    });
  });
  await page.waitForTimeout(400);
  screens.push(await measure(page, 'step-1-filled'));

  // The handoff QR modal is the widest overlay on step 1.
  await page.evaluate(() => {
    const button = Array.from(document.querySelectorAll('button')).find((item) =>
      item.getAttribute('aria-label')?.includes('رمز تسليم'),
    );
    button?.click();
  });
  await page.waitForTimeout(700);
  screens.push(await measure(page, 'step-1-qr-modal'));
  await page.keyboard.press('Escape').catch(() => {});
  await page.waitForTimeout(500);

  await clickText(page, 'متابعة إلى فحص البصر', 'startsWith');
  await page.waitForTimeout(1200);
  screens.push(await measure(page, 'step-2-acuity-start'));

  // --- Step 2: acuity staircase ---------------------------------------------
  await clickText(page, 'ابدأ الآن');
  await page.waitForSelector('.acuity-hud-eye', { timeout: 8000 });
  screens.push(await measure(page, 'step-2-acuity-live'));

  const readStage = () => page.evaluate(() => {
    const holder = document.querySelector('.optotype-holder');
    return {
      letter: (holder?.textContent || '').trim().replace(/[^HOTV]/g, '').slice(0, 1),
    };
  });
  const answer = async () => {
    const stage = await readStage();
    if (!stage.letter) return;
    await page.evaluate((key) => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    }, stage.letter);
    await page.waitForTimeout(150);
  };
  for (let i = 0; i < 24; i += 1) await answer();
  await page.waitForFunction(() => document.body.innerText.includes('انتقل إلى OS'), { timeout: 10000 });
  await clickText(page, 'ابدأ فحص العين اليسرى', 'includes');
  await page.waitForSelector('.acuity-hud-eye', { timeout: 8000 });
  for (let i = 0; i < 24; i += 1) await answer();
  await page.waitForFunction(() => document.body.innerText.includes('اكتمل فحص العينين'), { timeout: 10000 });
  await page.waitForTimeout(500);
  screens.push(await measure(page, 'step-2-acuity-complete'));

  await clickText(page, 'متابعة إلى فحص العين', 'startsWith');
  await page.waitForSelector('.ocular-layout', { timeout: 20000 });
  await page.waitForTimeout(800);
  screens.push(await measure(page, 'step-3-biometry'));

  // --- Step 3: preset values ------------------------------------------------
  await page.waitForFunction(
    () => Array.from(document.querySelectorAll('summary')).some((s) => s.textContent.includes('قيم جاهزة')),
    { timeout: 10000 },
  );
  await page.evaluate(() => {
    const summary = Array.from(document.querySelectorAll('summary')).find((s) => s.textContent.includes('قيم جاهزة'));
    if (summary) summary.click();
  });
  await page.waitForTimeout(400);
  await clickText(page, 'طبيعي مبدئياً', 'includes');
  await clickText(page, 'سليمة', 'exact');
  await page.waitForTimeout(400);
  screens.push(await measure(page, 'step-3-biometry-filled'));

  await clickText(page, 'عرض النتيجة');
  await page.waitForTimeout(1600);
  screens.push(await measure(page, 'step-4-result'));

  // --- Tools drawer (supervisor UI) -----------------------------------------
  await page.evaluate(() => {
    const button = document.querySelector('button[aria-label="أدوات الفاحص"]');
    button?.click();
  });
  await page.waitForSelector('.admin-drawer', { timeout: 10000 });
  await page.waitForTimeout(700);
  screens.push(await measure(page, 'drawer-records'));

  const worst = screens.reduce((max, item) => Math.max(max, item.horizontalOverflow), 0);
  results.push({
    width,
    horizontalOverflow: worst,
    screens: screens.map((item) => ({
      label: item.label,
      overflow: item.horizontalOverflow,
      offenders: item.offenders,
    })),
    errors,
  });

  await page.screenshot({ path: `scripts/.prompt3-${width}.png`, fullPage: false });
  await context.close();
}

const failed = results.filter((item) => item.horizontalOverflow > 0 || item.errors.length > 0);
console.log(JSON.stringify({
  results: results.map((item) => ({
    width: item.width,
    horizontalOverflow: item.horizontalOverflow,
    screens: item.screens.map((screen) => ({
      label: screen.label,
      overflow: screen.overflow,
      offenders: screen.offenders.length,
      details: screen.offenders,
    })),
    errors: item.errors,
  })),
  passed: failed.length === 0,
}, null, 2));
await browser.close();
if (failed.length > 0) process.exitCode = 1;
