import { chromium } from 'playwright';

const base = process.env.BASE_URL || 'http://localhost:4173/';
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  locale: 'ar-IQ',
  serviceWorkers: 'block',
});
const page = await context.newPage();
const errors = [];
page.on('pageerror', (error) => errors.push(String(error)));
page.on('console', (message) => {
  if (message.type() !== 'error') return;
  const url = message.location?.()?.url ?? '';
  if (url.startsWith(base) || url === '') errors.push(message.text());
});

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

await page.goto(base, { waitUntil: 'networkidle', timeout: 60000 });
const localContinue = page.getByRole('button', { name: /المتابعة محلياً بدون حساب/ });
if (await localContinue.count()) {
  await localContinue.first().click();
  await page.waitForTimeout(700);
}

await page.locator('input[placeholder="مدرسة..."]').fill('مدرسة النور الابتدائية');
await page.locator('select').selectOption({ label: 'حكومي حضري' });
await page.locator('input[placeholder="NURSE-01"]').fill('NURSE-01');
await clickText('كود تلقائي');
await clickText('الصف 1', 'startsWith');
await clickText('موجودة وموقعة', 'startsWith');
await clickText('ذكر', 'includes');
await clickText('بدون نظارة', 'includes');

const consentToggle = page.locator('input[type="checkbox"]').first();
if (!(await consentToggle.isChecked())) throw new Error('consent default is not 1');
// The fixed top bar overlaps the checkbox in a small viewport; dispatch the
// native click directly so React's onChange handler still runs.
await consentToggle.evaluate((element) => element.click());
await page.waitForTimeout(200);
if (await consentToggle.isChecked()) throw new Error('consent toggle did not turn off');

await clickText('بدء المؤقت');
await page.waitForTimeout(300);
await page.evaluate(() => {
  document.querySelectorAll('button').forEach((button) => {
    if (button.textContent.trim() === '6/6') button.click();
  });
});
await page.waitForTimeout(300);
await clickText('متابعة إلى فحص البصر', 'startsWith');
await page.waitForSelector('.who-eyes-step2', { timeout: 15000 });
await page.waitForTimeout(400);
await clickText('ابدأ الآن');
await page.waitForSelector('.acuity-eye-badge', { timeout: 8000 });

const readAcuityStage = () => page.evaluate(() => {
  const holder = document.querySelector('.optotype-holder');
  return {
    letter: (holder?.textContent || '').trim().replace(/[^HOTV]/g, '').slice(0, 1),
    gate: document.body.innerText.includes('انتقل إلى العين اليسرى'),
    completed: document.body.innerText.includes('اكتمل فحص العينين'),
  };
});

const answerCurrent = async () => {
  const stage = await readAcuityStage();
  if (!stage.letter) throw new Error('no HOTV optotype');
  await page.evaluate((key) => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  }, stage.letter);
  await page.waitForTimeout(170);
};

for (let i = 0; i < 24; i += 1) await answerCurrent();
await page.waitForFunction(() => document.body.innerText.includes('انتقل إلى العين اليسرى'), { timeout: 10000 });
await clickText('ابدأ فحص العين اليسرى', 'includes');
await page.waitForSelector('.acuity-eye-badge', { timeout: 8000 });
for (let i = 0; i < 24; i += 1) await answerCurrent();
await page.waitForFunction(() => document.body.innerText.includes('اكتمل فحص العينين'), { timeout: 10000 });
await page.waitForTimeout(400);
await clickText('متابعة إلى فحص العين', 'startsWith');
await page.waitForSelector('.ocular-layout', { timeout: 20000 });
await page.waitForTimeout(600);

const skipCard = await page.evaluate(() => document.body.innerText.includes('صورة العين — متخطاة'));
if (!skipCard) throw new Error('step 3 did not skip the camera for Consent_Flash_Photo = 0');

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
await clickText('عرض النتيجة');
await page.waitForTimeout(1400);
await clickText('حفظ وانتقال للتلميذ التالي', 'includes');
await page.waitForTimeout(900);

const saved = await page.evaluate(() => {
  const records = JSON.parse(localStorage.getItem('albasar_master_records_v3') || '[]');
  const record = records[0] || {};
  return {
    count: records.length,
    consent: record.Consent_Flash_Photo,
    cvMethod: record.CV_Capture_Method,
    hirschberg: record.Hirschberg_Asym_mm ?? null,
    prism: record.Hirschberg_Prism_Diopters ?? null,
    mrd1: record.MRD1_Min_mm ?? null,
    triage: record.Triage_Ocular_Flag,
    photoUrl: record.Eye_Photo_URL ?? null,
    name: record.Child_Name ?? null,
  };
});

console.log(JSON.stringify({ skipCard, saved, errors }, null, 2));
await browser.close();
if (errors.length) process.exitCode = 1;
if (saved.consent !== 0 || saved.cvMethod !== 0) process.exitCode = 1;
if (saved.hirschberg !== null || saved.mrd1 !== null || saved.prism !== null) process.exitCode = 1;
