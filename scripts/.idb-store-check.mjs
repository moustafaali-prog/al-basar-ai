import { chromium } from 'playwright';

const base = process.env.BASE_URL || 'http://localhost:3000/';
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ locale: 'ar-IQ', serviceWorkers: 'block' });
const page = await context.newPage();
const pageErrors = [];
page.on('pageerror', (error) => pageErrors.push(String(error)));
page.on('console', (message) => {
  if (message.type() === 'error') pageErrors.push(message.text());
});

await page.goto(base, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForTimeout(800);

const probe = async () => page.evaluate(async () => {
  const store = await import('/src/utils/eyePhotoStore.ts');
  return {
    types: Object.keys(store).sort(),
    available: store.isEyePhotoStoreAvailable(),
  };
});

const initial = await probe();

const malformedReads = await page.evaluate(async () => {
  const { getEyePhoto } = await import('/src/utils/eyePhotoStore.ts');
  const values = [undefined, null, '', '   ', 123, {}, []];
  const results = [];
  for (const value of values) {
    try {
      const result = await getEyePhoto(value);
      results.push({ value: String(value), result, threw: false });
    } catch (error) {
      results.push({ value: String(value), result: null, threw: true, error: String(error) });
    }
  }
  return results;
});

const malformedWrites = await page.evaluate(async () => {
  const { saveEyePhoto, deleteEyePhoto } = await import('/src/utils/eyePhotoStore.ts');
  const blob = new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'image/jpeg' });
  const saves = [];
  for (const value of [undefined, null, '', '   ']) {
    try {
      saves.push({ value: String(value), result: await saveEyePhoto(value, blob), threw: false });
    } catch (error) {
      saves.push({ value: String(value), result: false, threw: true, error: String(error) });
    }
  }
  const emptyBlob = await saveEyePhoto('__regression_empty_blob__', null);
  let deletesThrew = false;
  try {
    await deleteEyePhoto(undefined);
    await deleteEyePhoto(null);
    await deleteEyePhoto('');
  } catch {
    deletesThrew = true;
  }
  return { saves, emptyBlob, deletesThrew };
});

const key = `__regression_${Date.now()}__`;
const roundTrip = await page.evaluate(async (testKey) => {
  const { saveEyePhoto, getEyePhoto, deleteEyePhoto } = await import('/src/utils/eyePhotoStore.ts');
  const payload = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x41, 0x4c, 0x42, 0x41, 0x53, 0x41, 0x52]);
  const saveResult = await saveEyePhoto(`  ${testKey}  `, new Blob([payload], { type: 'image/jpeg' }));
  const read = await getEyePhoto(testKey);
  const bytes = read ? Array.from(new Uint8Array(await read.arrayBuffer())) : null;
  const missing = await getEyePhoto(`${testKey}_missing`);
  await deleteEyePhoto(testKey);
  const afterDelete = await getEyePhoto(testKey);
  return {
    saveResult,
    found: Boolean(read),
    size: read?.size ?? null,
    type: read?.type ?? null,
    bytesMatch: JSON.stringify(bytes) === JSON.stringify(Array.from(payload)),
    missing,
    afterDelete,
  };
}, key);

await page.reload({ waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForTimeout(800);

// Persistence: write again, reload, then read the same key.
await page.evaluate(async (testKey) => {
  const { saveEyePhoto } = await import('/src/utils/eyePhotoStore.ts');
  await saveEyePhoto(testKey, new Blob(['persisted-photo'], { type: 'image/jpeg' }));
}, key);
await page.reload({ waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForTimeout(800);
const persistence = await page.evaluate(async (testKey) => {
  const { getEyePhoto, deleteEyePhoto } = await import('/src/utils/eyePhotoStore.ts');
  const blob = await getEyePhoto(testKey);
  const text = blob ? await blob.text() : null;
  await deleteEyePhoto(testKey);
  return { found: Boolean(blob), text };
}, key);

const pass =
  initial.available === true &&
  initial.types.includes('getEyePhoto') &&
  malformedReads.every((item) => item.threw === false && item.result === null) &&
  malformedWrites.saves.every((item) => item.threw === false && item.result === false) &&
  malformedWrites.emptyBlob === false &&
  malformedWrites.deletesThrew === false &&
  roundTrip.saveResult === true &&
  roundTrip.found === true &&
  roundTrip.type === 'image/jpeg' &&
  roundTrip.bytesMatch === true &&
  roundTrip.missing === null &&
  roundTrip.afterDelete === null &&
  persistence.found === true &&
  persistence.text === 'persisted-photo' &&
  pageErrors.length === 0;

console.log(JSON.stringify({
  pass,
  initial,
  malformedReads,
  malformedWrites,
  roundTrip,
  persistence,
  pageErrors,
}, null, 2));
await browser.close();
if (!pass) process.exit(1);
