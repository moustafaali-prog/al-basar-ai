import { chromium } from 'playwright';

const base = process.env.BASE_URL || 'https://moustafaali-prog.github.io/al-basar-ai/?v=9a5b573';
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  locale: 'ar-IQ',
  serviceWorkers: 'block',
});
const page = await context.newPage();
const errors = [];
page.on('pageerror', (err) => errors.push(String(err)));
page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });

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
  await page.waitForTimeout(220);
}

async function clickLabel(label) {
  const found = await page.evaluate((label) => {
    const button = document.querySelector(`button[aria-label="${label}"]`);
    if (!button) return false;
    button.click();
    return true;
  }, label);
  if (!found) throw new Error(`missing labelled button: ${label}`);
  await page.waitForTimeout(220);
}

const result = {};
await page.goto(base, { waitUntil: 'networkidle', timeout: 60000 });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle', timeout: 60000 });
await page.waitForTimeout(600);

result.boot = await page.evaluate(() => {
  const nav = performance.getEntriesByType('navigation')[0];
  const res = performance.getEntriesByType('resource');
  const js = res.filter((e) => e.name.endsWith('.js')).map((e) => ({
    name: e.name.split('/').pop(),
    encoded: e.encodedBodySize,
    transfer: e.transferSize,
  }));
  return {
    title: document.title,
    gate: !!document.querySelector('.auth-dialog'),
    gateTitle: document.querySelector('.auth-dialog__titles h2')?.textContent?.trim(),
    fcp: Math.round(performance.getEntriesByName('first-contentful-paint')[0]?.startTime || 0),
    dcl: Math.round(nav.domContentLoadedEventEnd),
    load: Math.round(nav.loadEventEnd),
    js,
    totalJsEncoded: js.reduce((sum, item) => sum + item.encoded, 0),
    viewport: { w: innerWidth, h: innerHeight },
    horizontalOverflow: document.documentElement.scrollWidth - innerWidth,
  };
});

await page.getByRole('button', { name: 'المتابعة محلياً بدون حساب' }).click();
await page.waitForTimeout(500);

// --- Step 1: registration + paper acuity -----------------------------------
await page.locator('input[placeholder="مدرسة..."]').fill('مدرسة النور الابتدائية');
await page.locator('select').selectOption({ label: 'حكومي حضري' });
await page.locator('input[placeholder="NURSE-01"]').fill('NURSE-01');
await clickText('كود تلقائي');
await clickText('الصف 1', 'startsWith');
await clickText('موجودة وموقعة', 'startsWith');
await clickText('ذكر', 'includes');
await clickText('بدون نظارة', 'includes');
await clickText('لا');
await clickLabel('بدء مؤقت فحص 6م');
await page.waitForTimeout(300);
await page.evaluate(() => {
  document.querySelectorAll('button').forEach((button) => {
    if (button.textContent.trim() === '6/6') button.click();
  });
});
await page.waitForTimeout(300);
result.step1 = await page.evaluate(() => ({
  childId: document.querySelector('#child-id')?.value,
  step: document.querySelector('.stepper__step.is-active')?.textContent?.trim(),
  nextDisabled: Array.from(document.querySelectorAll('button')).find((b) => b.textContent.trim().startsWith('متابعة إلى فحص البصر'))?.disabled,
  body: document.body.innerText.slice(0, 240),
}));
await clickText('متابعة إلى فحص البصر', 'startsWith');
await page.waitForTimeout(1200);

// --- Step 2: acuity staircase ----------------------------------------------
await page.waitForSelector('.who-eyes-step2', { timeout: 15000 });
result.step2Start = await page.evaluate(() => ({
  step: document.querySelector('.stepper__step.is-active')?.textContent?.trim(),
  heading: document.querySelector('.acuity-start-card__title')?.textContent?.trim(),
  chunks: performance.getEntriesByType('resource').filter((e) => e.name.endsWith('.js')).map((e) => e.name.split('/').pop()),
}));
await clickText('ابدأ الآن');
await page.waitForSelector('.acuity-hud-eye', { timeout: 8000 });

const answered = [];
const stageLog = [];
const readAcuityStage = () => page.evaluate(() => {
  const holder = document.querySelector('.optotype-holder');
  const dots = Array.from(document.querySelectorAll('.acuity-progress-dots i'));
  const currentIndex = dots.findIndex((dot) => dot.classList.contains('is-current'));
  return {
    letter: (holder?.textContent || '').trim().replace(/[^HOTV]/g, '').slice(0, 1),
    eye: document.querySelector('.acuity-hud-eye')?.textContent?.trim() || '',
    line: `السطر ${currentIndex >= 0 ? currentIndex + 1 : 0}/${dots.length || 8}`,
    gate: document.body.innerText.includes('انتقل إلى OS'),
    completed: document.body.innerText.includes('اكتمل فحص العينين'),
  };
});

const answerCurrent = async () => {
  const stage = await readAcuityStage();
  if (!stage.letter) throw new Error(`no HOTV optotype on stage: ${JSON.stringify(stage)}`);
  answered.push(stage.letter);
  stageLog.push({ eye: stage.eye, line: stage.line });
  await page.evaluate((key) => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  }, stage.letter);
  await page.waitForTimeout(170);
  return stage;
};

// Full per-eye sequence: eight lines × three correct answers = 24 per eye.
for (let i = 0; i < 24; i += 1) await answerCurrent();
await page.waitForFunction(
  () => document.body.innerText.includes('انتقل إلى OS'),
  { timeout: 10000 },
);
const gateState = await readAcuityStage();
if (gateState.completed) throw new Error('both eyes completed before the OS gate');
await clickText('ابدأ فحص العين اليسرى', 'includes');
await page.waitForSelector('.acuity-hud-eye', { timeout: 8000 });
const osStart = await readAcuityStage();
for (let i = 0; i < 24; i += 1) await answerCurrent();
await page.waitForFunction(
  () => document.body.innerText.includes('اكتمل فحص العينين'),
  { timeout: 10000 },
);
await page.waitForTimeout(600);

result.step2Sequence = {
  odEye: stageLog[0]?.eye || null,
  osEye: osStart.eye,
  osStartLine: osStart.line,
  answers: answered.length,
  gateBeforeOs: !gateState.completed,
  odLines: stageLog.slice(0, 24).map((item) => item.line),
  osLines: stageLog.slice(24).map((item) => item.line),
};
const lineNumbers = stageLog.map((item) => Number(item.line.match(/السطر\s*(\d+)/)?.[1] || 0));
const expectedLineNumbers = [1, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 5, 6, 6, 6, 7, 7, 7, 8, 8, 8];
const sameLineNumbers = JSON.stringify(lineNumbers) === JSON.stringify([...expectedLineNumbers, ...expectedLineNumbers]);
if (result.step2Sequence.answers !== 48) throw new Error(`expected 48 step-2 answers, got ${result.step2Sequence.answers}`);
if (!result.step2Sequence.gateBeforeOs) throw new Error('OS gate was skipped');
if (!result.step2Sequence.odEye?.includes('OD')) throw new Error('OD eye label missing');
if (!result.step2Sequence.osEye?.includes('OS')) throw new Error('OS eye label missing');
if (!result.step2Sequence.osStartLine?.includes('السطر 1/')) throw new Error('OS did not restart at line 1');
if (!sameLineNumbers) throw new Error(`step-2 lines out of order: ${lineNumbers.join(',')}`);
result.step2Done = await page.evaluate(() => ({
  body: document.body.innerText.match(/اكتمل فحص العينين[\s\S]{0,140}/)?.[0] || null,
  nextDisabled: Array.from(document.querySelectorAll('button')).find((b) => b.textContent.trim().startsWith('متابعة إلى فحص العين'))?.disabled,
}));
result.answered = answered.join('');
await clickText('متابعة إلى فحص العين', 'startsWith');
await page.waitForSelector('.ocular-layout', { timeout: 20000 });
await page.waitForTimeout(800);

// --- Step 3: biometry preset ------------------------------------------------
result.step3 = await page.evaluate(() => ({
  step: document.querySelector('.stepper__step.is-active')?.textContent?.trim(),
  heading: document.querySelector('.ocular-layout h2')?.textContent?.trim(),
  body: document.body.innerText.slice(0, 260),
}));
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
await clickText('سليمة', 'exact');
await clickText('عرض النتيجة');
await page.waitForTimeout(1600);

// --- Step 4: result + save --------------------------------------------------
result.step4 = await page.evaluate(() => ({
  step: document.querySelector('.stepper__step.is-active')?.textContent?.trim(),
  heading: document.querySelector('.result-hero h1')?.textContent?.trim(),
  tier: document.querySelector('.result-hero__tier')?.textContent?.trim(),
  body: document.body.innerText.slice(0, 300),
}));
await clickText('حفظ والتالي', 'exact');
await page.waitForTimeout(1000);
result.saved = await page.evaluate(() => {
  const records = JSON.parse(localStorage.getItem('albasar_master_records_v3') || '[]');
  return {
    count: records.length,
    record: records[0] ? {
      id: records[0].Child_ID,
      name: records[0].Child_Name ?? null,
      photoUrl: records[0].Eye_Photo_URL ?? null,
      consent: records[0].Consent_Flash_Photo,
      composite: records[0].AlBasar_Composite_Refer_6_12,
      actual: records[0].Actual_Referral_Issued,
      od: records[0].Smart_Snellen_OD,
      os: records[0].Smart_Snellen_OS,
      sync: records[0]._syncStatus,
    } : null,
    step: document.querySelector('.stepper__step.is-active')?.textContent?.trim(),
  };
});

// --- Tools drawer lazy chunks ----------------------------------------------
await clickLabel('أدوات الفاحص');
await page.waitForSelector('.admin-drawer', { timeout: 10000 });
await page.waitForTimeout(600);
await clickText('سجلاتي وتنزيلها', 'includes');
await page.waitForTimeout(800);
result.drawer = await page.evaluate(() => ({
  title: document.querySelector('.admin-drawer__header h2')?.textContent?.trim(),
  tabs: Array.from(document.querySelectorAll('.admin-drawer__tabs button')).map((b) => b.textContent.trim()),
  recordsPanel: !!document.querySelector('.admin-drawer__content')?.innerText.includes('سجلاتي على هذا الجهاز'),
  chunks: performance.getEntriesByType('resource').filter((e) => e.name.endsWith('.js')).map((e) => e.name.split('/').pop()),
}));

result.errors = errors;
const { writeFileSync } = await import('node:fs');
writeFileSync('scripts/.deployed-check.out.json', JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  boot: {
    fcp: result.boot.fcp,
    dcl: result.boot.dcl,
    gate: result.boot.gate,
    totalJsEncoded: result.boot.totalJsEncoded,
    horizontalOverflow: result.boot.horizontalOverflow,
  },
  step1: { id: result.step1.childId, nextDisabled: result.step1.nextDisabled },
  step2: {
    heading: result.step2Start.heading,
    answered: result.answered?.length,
    gateBeforeOs: result.step2Sequence?.gateBeforeOs,
    odEye: result.step2Sequence?.odEye,
    osEye: result.step2Sequence?.osEye,
    osStartLine: result.step2Sequence?.osStartLine,
    nextDisabled: result.step2Done.nextDisabled,
  },
  step3: { heading: result.step3.heading },
  step4: { heading: result.step4.heading },
  saved: result.saved,
  drawer: { title: result.drawer.title, recordsPanel: result.drawer.recordsPanel },
  errors: result.errors,
}, null, 2));
await browser.close();
