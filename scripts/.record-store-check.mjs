import { chromium } from 'playwright';

const base = process.env.BASE_URL || 'http://localhost:4173/';
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ar-IQ' });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (error) => errors.push(String(error)));
page.on('console', (message) => {
  if (message.type() !== 'error') return;
  const url = message.location?.()?.url ?? '';
  if (url.startsWith(base) || url === '') errors.push(message.text());
});

const legacyRecord = {
  Child_ID: 'BAB-LEGACY-1',
  Examiner_ID: 'NURSE-01',
  Examination_Date: '2026-01-01T00:00:00.000Z',
  School_Name: 'مدرسة النور',
  School_Sector: 'حكومي حضري',
  Grade_Level: 2,
  Age_Years: 7,
  Gender: 'ذكر',
  Wears_Glasses: 0,
  Crossover_Sequence: 'PAPER_FIRST',
  Paper_Snellen_OD: '6/6', Paper_LogMAR_OD: 0, Paper_Snellen_OS: '6/6', Paper_LogMAR_OS: 0,
  Smart_Snellen_OD: '6/6', Smart_LogMAR_OD: 0, Smart_Snellen_OS: '6/6', Smart_LogMAR_OS: 0,
  Smart_IOD_LogMAR: null, Paper_Time_Sec: 12, Paper_Referral: 0, Smart_Time_Sec: 20,
  Parental_Consent: 1, Triage_Ocular_Flag: 0, Asthenopia_Score: 0, Final_Triage_Referral: 0,
  Referral_Urgency: 'ROUTINE', Referral_PHCC: '', FollowUp_Status: 0,
};

// Seed the legacy localStorage dataset before the app boots.
await context.addInitScript((record) => {
  window.localStorage.setItem('albasar_master_records_v3', JSON.stringify([record]));
}, legacyRecord);

await page.goto(base, { waitUntil: 'networkidle', timeout: 60000 });
await page.waitForTimeout(1500);

const migrated = await page.evaluate(async () => {
  const openDb = () => new Promise((resolve, reject) => {
    const request = indexedDB.open('albasar_master_db');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const db = await openDb();
  const rows = await new Promise((resolve, reject) => {
    const tx = db.transaction('records', 'readonly');
    const req = tx.objectStore('records').getAll();
    req.onsuccess = () => resolve(req.result ?? []);
    req.onerror = () => reject(req.error);
  });
  const mirror = JSON.parse(window.localStorage.getItem('albasar_master_records_v3') || '[]');
  return {
    indexedCount: rows.length,
    indexedIds: rows.map((row) => row.Child_ID),
    mirrorCount: mirror.length,
    mirrorIds: mirror.map((row) => row.Child_ID),
  };
});

// The legacy record must exist in IndexedDB *and* stay in the mirror.
if (!migrated.indexedIds.includes('BAB-LEGACY-1')) throw new Error(`legacy record not migrated: ${JSON.stringify(migrated)}`);
if (!migrated.mirrorIds.includes('BAB-LEGACY-1')) throw new Error(`legacy mirror row lost: ${JSON.stringify(migrated)}`);

// A reload must not duplicate the migrated row.
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(1200);
const afterReload = await page.evaluate(async () => {
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open('albasar_master_db');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const rows = await new Promise((resolve, reject) => {
    const tx = db.transaction('records', 'readonly');
    const req = tx.objectStore('records').getAll();
    req.onsuccess = () => resolve(req.result ?? []);
    req.onerror = () => reject(req.error);
  });
  return rows.map((row) => row.Child_ID);
});
const legacyCount = afterReload.filter((id) => id === 'BAB-LEGACY-1').length;
if (legacyCount !== 1) throw new Error(`duplicate rows after reload: ${JSON.stringify(afterReload)}`);

console.log(JSON.stringify({ migrated, afterReload, errors }, null, 2));
await browser.close();
if (errors.length) process.exitCode = 1;
