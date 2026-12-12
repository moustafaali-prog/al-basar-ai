import { chromium } from 'playwright';

const base = process.env.BASE_URL || 'http://localhost:3000/';
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  locale: 'ar-IQ',
  serviceWorkers: 'block',
});
const page = await context.newPage();
const errors = [];
page.on('pageerror', (error) => errors.push(String(error)));
page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });

await page.goto(base, { waitUntil: 'networkidle', timeout: 60000 });
await page.evaluate(async () => {
  localStorage.clear();
  await new Promise((resolve) => {
    const request = indexedDB.deleteDatabase('albasar_eye_photos');
    request.onsuccess = () => resolve(null);
    request.onerror = () => resolve(null);
    request.onblocked = () => resolve(null);
  });
});
await page.reload({ waitUntil: 'networkidle', timeout: 60000 });
await page.waitForTimeout(500);
await page.getByRole('button', { name: 'المتابعة محلياً بدون حساب' }).click();
await page.waitForTimeout(400);

const childName = page.locator('input[placeholder="أدخل اسم التلميذ الكامل"]');
await childName.fill('تلميذ اختبار المسودة');
await page.waitForTimeout(700);

const afterTyping = await page.evaluate(() => {
  const raw = localStorage.getItem('albasar_active_draft_v1');
  let draft = null;
  try { draft = raw ? JSON.parse(raw) : null; } catch { draft = null; }
  return {
    hasDraft: Boolean(raw),
    childName: draft?.childName ?? null,
    childId: draft?.childId ?? null,
    activeStep: draft?.activeStep ?? null,
  };
});

await page.reload({ waitUntil: 'networkidle', timeout: 60000 });
await page.waitForTimeout(1000);
const afterReload = await page.evaluate(() => {
  const input = document.querySelector('input[placeholder="أدخل اسم التلميذ الكامل"]');
  const body = document.body.innerText;
  return {
    childName: input?.value ?? null,
    restoredNotice: body.includes('تم استعادة بيانات التلميذ الحالي'),
    draftExists: Boolean(localStorage.getItem('albasar_active_draft_v1')),
  };
});

// Clear the draft to leave the profile clean for the next scenario.
await page.evaluate(() => localStorage.removeItem('albasar_active_draft_v1'));

console.log(JSON.stringify({ afterTyping, afterReload, errors }, null, 2));
await browser.close();
