import { chromium } from 'playwright';

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ar-IQ', serviceWorkers: 'block' });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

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
  await page.waitForTimeout(250);
  return found;
}

await page.goto('https://moustafaali-prog.github.io/al-basar-ai/?v=bd3833f-debug', { waitUntil: 'networkidle', timeout: 60000 });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle', timeout: 60000 });
await page.waitForTimeout(700);
await page.getByRole('button', { name: 'المتابعة محلياً بدون حساب' }).click();
await page.waitForTimeout(600);

const log = [];
await page.locator('input[placeholder="مدرسة..."]').fill('مدرسة النور الابتدائية');
await page.locator('select').selectOption({ label: 'حكومي حضري' });
await page.locator('input[placeholder="NURSE-01"]').fill('NURSE-01');
log.push(['auto', await clickText('كود تلقائي')]);
await page.locator('input[placeholder="أدخل اسم التلميذ الكامل"]').fill('علي حسين محمد');
log.push(['grade', await clickText('الصف 1', 'startsWith')]);
log.push(['consent', await clickText('موجودة وموقعة', 'startsWith')]);
log.push(['timer', await clickText('بدء المؤقت')]);
await page.waitForTimeout(400);
log.push(['acuity', await page.evaluate(() => {
  let n = 0;
  document.querySelectorAll('button').forEach((b) => { if (b.textContent.trim() === '6/6') { b.click(); n += 1; } });
  return n;
})]);
await page.waitForTimeout(500);

const state = await page.evaluate(() => {
  const buttons = Array.from(document.querySelectorAll('button'));
  const next = buttons.find((b) => b.textContent.trim().startsWith('متابعة إلى فحص البصر'));
  return {
    step: document.querySelector('.page-intro__eyebrow')?.textContent?.trim(),
    childId: document.querySelector('#child-id')?.value,
    childName: document.querySelector('input[placeholder="أدخل اسم التلميذ الكامل"]')?.value,
    school: document.querySelector('input[placeholder="مدرسة..."]')?.value,
    sector: document.querySelector('select')?.value,
    examiner: document.querySelector('input[placeholder="NURSE-01"]')?.value,
    consentPressed: buttons.filter((b) => b.textContent.includes('موجودة وموقعة')).map((b) => b.getAttribute('aria-pressed')),
    gradePressed: buttons.filter((b) => b.textContent.trim().startsWith('الصف')).map((b) => ({ text: b.textContent.trim().slice(0, 8), pressed: b.getAttribute('aria-pressed') })),
    timer: document.body.innerText.match(/فحص الورقي المقارن[\s\S]{0,80}/)?.[0],
    nextDisabled: next?.disabled,
    nextFound: !!next,
    notices: Array.from(document.querySelectorAll('.notice, .field-hint')).map((n) => n.textContent.trim()).filter(Boolean).slice(0, 10),
    body: document.body.innerText.slice(0, 1200),
  };
});

console.log(JSON.stringify({ log, state, errors }, null, 2));
await browser.close();
