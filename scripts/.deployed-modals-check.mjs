import { chromium } from 'playwright';

const base = 'https://moustafaali-prog.github.io/al-basar-ai/?v=e9c92e4-modals';
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ar-IQ', serviceWorkers: 'block' });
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
  await page.waitForTimeout(250);
  return found;
}

async function clickLabel(label) {
  const found = await page.evaluate((label) => {
    const button = document.querySelector(`button[aria-label="${label}"]`);
    if (!button) return false;
    button.click();
    return true;
  }, label);
  await page.waitForTimeout(250);
  return found;
}

await page.goto(base, { waitUntil: 'networkidle', timeout: 60000 });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle', timeout: 60000 });
await page.waitForTimeout(700);
await page.getByRole('button', { name: 'المتابعة محلياً بدون حساب' }).click();
await page.waitForTimeout(700);

const result = {};

await clickLabel('أدوات الفاحص');
await page.waitForSelector('.admin-drawer', { timeout: 10000 });
await page.waitForTimeout(400);
result.trainingClick = await clickText('دليل التدريب', 'includes');
await page.waitForSelector('.train-dialog', { timeout: 20000 });
await page.waitForTimeout(400);
result.training = await page.evaluate(() => ({
  open: !!document.querySelector('.train-dialog'),
  title: document.querySelector('.train-dialog h2')?.textContent?.trim(),
  chunk: performance.getEntriesByType('resource').some((e) => e.name.includes('InteractiveStudentTrainingModal-')),
  drawerClosed: !document.querySelector('.admin-drawer'),
  bodyOverflow: getComputedStyle(document.body).overflow,
}));
result.trainingClose = await clickLabel('إغلاق مركز التدريب');
await page.waitForTimeout(600);
result.trainingClosed = await page.evaluate(() => !document.querySelector('.train-dialog'));

result.qrClick = await clickText('مسح QR');
await page.waitForSelector('.qr-dialog', { timeout: 20000 });
await page.waitForTimeout(1500);
result.qr = await page.evaluate(() => ({
  open: !!document.querySelector('.qr-dialog'),
  title: document.querySelector('.qr-dialog__title')?.textContent?.trim(),
  chunk: performance.getEntriesByType('resource').some((e) => e.name.includes('QRScannerModal-')),
  vendor: performance.getEntriesByType('resource').some((e) => e.name.includes('qr-vendor-')),
  cameraError: !!document.querySelector('.qr-dialog')?.innerText.match(/تعذر|غير متاح|خطأ/),
}));
result.qrClose = await clickLabel('إغلاق نافذة المسح');
await page.waitForTimeout(600);
result.qrClosed = await page.evaluate(() => !document.querySelector('.qr-dialog'));

result.errors = errors;
console.log(JSON.stringify(result, null, 2));
await browser.close();
