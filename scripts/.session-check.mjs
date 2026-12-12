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

await page.goto('http://localhost:4173/', { waitUntil: 'networkidle' });
await page.evaluate(() => {
  localStorage.clear();
  localStorage.setItem('albasar_examiner_profile_v3', JSON.stringify({
    fullName: 'فاحص اختبار',
    email: 'examiner.test@example.org',
    deviceId: 'DEV-TEST01',
    userId: 'local-test-user',
    rememberMe: true,
  }));
});
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(700);

const result = {};
result.restore = await page.evaluate(() => ({
  gate: !!document.querySelector('.auth-dialog'),
  station: !!document.querySelector('.station-content'),
  accountButton: !!document.querySelector('.topbar__account'),
  sessionActive: !document.querySelector('.app-shell')?.classList.contains('is-gated'),
}));

await page.getByRole('button', { name: 'حساب الفاحص' }).click();
await page.waitForTimeout(250);
result.menu = await page.evaluate(() => ({
  name: document.querySelector('.account-menu__name')?.textContent?.trim(),
  items: Array.from(document.querySelectorAll('.account-menu__item')).map((b) => b.textContent.trim()),
}));

await page.evaluate(() => {
  const item = Array.from(document.querySelectorAll('.account-menu__item'))
    .find((b) => b.textContent.includes('قفل الجلسة'));
  if (item) item.click();
});
await page.waitForSelector('.feedback-dialog', { timeout: 5000 });
result.lockConfirm = await page.evaluate(() => ({
  title: document.querySelector('#feedback-dialog-title')?.textContent?.trim(),
  message: document.querySelector('#feedback-dialog-message')?.textContent?.trim(),
  actions: Array.from(document.querySelectorAll('.feedback-dialog__actions button')).map((b) => b.textContent.trim()),
}));
await page.evaluate(() => {
  const button = Array.from(document.querySelectorAll('.feedback-dialog__actions button'))
    .find((b) => b.textContent.includes('قفل الجلسة'));
  if (button) button.click();
});
await page.waitForTimeout(900);
result.locked = await page.evaluate(() => ({
  gate: !!document.querySelector('.auth-dialog'),
  gateClass: document.querySelector('.auth-dialog')?.className,
  lockedKey: localStorage.getItem('albasar_session_locked_v1'),
  profileStillThere: !!localStorage.getItem('albasar_examiner_profile_v3'),
  skip: document.querySelector('.auth-dialog__skip')?.textContent?.trim(),
}));

await page.evaluate(() => document.querySelector('.auth-dialog__skip')?.click());
await page.waitForTimeout(500);
result.localAfterLock = await page.evaluate(() => ({
  gate: !!document.querySelector('.auth-dialog'),
  station: !!document.querySelector('.station-content'),
  lockedKey: localStorage.getItem('albasar_session_locked_v1'),
}));

// Sign out from the account menu (if the restored profile is still available).
const accountButton = page.getByRole('button', { name: 'حساب الفاحص' });
if (await accountButton.count()) {
  await accountButton.click();
  await page.waitForTimeout(250);
  await page.evaluate(() => {
    const item = Array.from(document.querySelectorAll('.account-menu__item'))
      .find((b) => b.textContent.includes('تبديل الحساب'));
    if (item) item.click();
  });
  await page.waitForSelector('.feedback-dialog', { timeout: 5000 });
  result.signOutConfirm = await page.evaluate(() => ({
    title: document.querySelector('#feedback-dialog-title')?.textContent?.trim(),
    actions: Array.from(document.querySelectorAll('.feedback-dialog__actions button')).map((b) => b.textContent.trim()),
  }));
  await page.evaluate(() => {
    const button = Array.from(document.querySelectorAll('.feedback-dialog__actions button'))
      .find((b) => b.textContent.includes('خروج نهائي'));
    if (button) button.click();
  });
  await page.waitForTimeout(1200);
  result.signedOut = await page.evaluate(() => ({
    gate: !!document.querySelector('.auth-dialog'),
    profile: localStorage.getItem('albasar_examiner_profile_v3'),
    lockedKey: localStorage.getItem('albasar_session_locked_v1'),
    accountButton: !!document.querySelector('.topbar__account'),
  }));
}

result.errors = errors;
console.log(JSON.stringify(result, null, 2));
await browser.close();
