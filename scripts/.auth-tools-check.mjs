import { chromium } from 'playwright';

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

const chunks = () => page.evaluate(() =>
  performance.getEntriesByType('resource')
    .filter((e) => e.name.endsWith('.js'))
    .map((e) => e.name.split('/').pop())
);

await page.goto('http://localhost:4173/', { waitUntil: 'networkidle' });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle' });
await page.getByRole('button', { name: 'المتابعة محلياً بدون حساب' }).click();
await page.waitForTimeout(500);

const result = { initialChunks: await chunks() };

// --- Login modal opened from the toolbar (non-gate mode) --------------------
await page.getByRole('button', { name: 'تسجيل الدخول', exact: true }).click();
await page.waitForSelector('.auth-dialog', { timeout: 10000 });
result.login = await page.evaluate(() => ({
  title: document.querySelector('.auth-dialog__titles h2')?.textContent?.trim(),
  tabs: Array.from(document.querySelectorAll('.auth-tabs button')).map((b) => b.textContent.trim()),
  skip: document.querySelector('.auth-dialog__skip')?.textContent?.trim(),
  emailPlaceholder: document.querySelector('.auth-dialog input[type="email"]')?.getAttribute('placeholder'),
  passwordPlaceholder: document.querySelector('.auth-dialog input[type="password"]')?.getAttribute('placeholder'),
  gate: document.querySelector('.auth-dialog')?.classList.contains('auth-dialog--gate'),
}));
result.loginChunks = await chunks();
await page.locator('.auth-dialog__skip').click();
await page.waitForTimeout(400);
result.loginClosed = await page.evaluate(() => !document.querySelector('.auth-dialog'));

// --- Examiner tools drawer ---------------------------------------------------
await page.getByRole('button', { name: 'أدوات الفاحص' }).click();
await page.waitForSelector('.admin-drawer', { timeout: 10000 });
await page.waitForTimeout(700);
result.drawer = await page.evaluate(() => ({
  title: document.querySelector('.admin-drawer__header h2')?.textContent?.trim(),
  tabs: Array.from(document.querySelectorAll('.admin-drawer__tabs button')).map((b) => b.textContent.trim()),
  activeTab: document.querySelector('.admin-drawer__tabs button.active')?.textContent?.trim(),
  content: document.querySelector('.admin-drawer__content')?.innerText?.slice(0, 180),
}));
result.drawerCalibChunks = await chunks();

await page.getByRole('button', { name: 'سجلاتي وتنزيلها' }).click();
await page.waitForTimeout(900);
result.records = await page.evaluate(() => ({
  content: document.querySelector('.admin-drawer__content')?.innerText?.slice(0, 220),
  activeTab: document.querySelector('.admin-drawer__tabs button.active')?.textContent?.trim(),
}));
result.recordsChunks = await chunks();

// --- Training modal from the drawer ----------------------------------------
await page.getByRole('button', { name: 'دليل التدريب' }).click();
await page.waitForTimeout(1200);
result.training = await page.evaluate(() => ({
  open: !!document.querySelector('.training-modal, [class*="training"]'),
  drawerClosed: !document.querySelector('.admin-drawer'),
  heading: document.body.innerText.match(/مركز التدريب[^\n]*/)?.[0] || null,
  body: document.body.innerText.slice(0, 180),
}));
result.trainingChunks = await chunks();
const trainingClose = page.getByRole('button', { name: 'إغلاق مركز التدريب' });
if (await trainingClose.count()) await trainingClose.click();
await page.waitForTimeout(400);

// --- QR scanner from Step 1 ------------------------------------------------
await page.evaluate(() => {
  const button = Array.from(document.querySelectorAll('button'))
    .find((b) => b.textContent.trim() === 'مسح QR');
  if (button) button.click();
});
await page.waitForTimeout(1600);
result.qr = await page.evaluate(() => ({
  open: !!document.querySelector('[class*="qr"]'),
  body: document.body.innerText.slice(0, 200),
}));
result.qrChunks = await chunks();
const qrClose = page.getByRole('button', { name: 'إغلاق نافذة المسح' });
if (await qrClose.count()) await qrClose.click();
await page.waitForTimeout(400);

result.final = await page.evaluate(() => ({
  dialog: !!document.querySelector('.auth-dialog'),
  drawer: !!document.querySelector('.admin-drawer'),
  station: !!document.querySelector('.station-content'),
  body: document.body.innerText.slice(0, 140),
}));
result.errors = errors;
console.log(JSON.stringify(result, null, 2));
await browser.close();
