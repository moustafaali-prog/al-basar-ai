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
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle', timeout: 60000 });
await page.waitForTimeout(500);

await page.getByRole('button', { name: 'المتابعة محلياً بدون حساب' }).click();
await page.waitForTimeout(500);

// Step 1
await page.locator('input[placeholder="مدرسة..."]').fill('مدرسة النور الابتدائية');
await page.locator('select').selectOption({ label: 'حكومي حضري' });
await page.locator('input[placeholder="NURSE-01"]').fill('NURSE-01');
await clickText('كود تلقائي');
await page.locator('input[placeholder="أدخل اسم التلميذ الكامل"]').fill('اختبار إضاءة منخفضة');
await clickText('الصف 1', 'startsWith');
await clickText('موجودة وموقعة', 'startsWith');
await clickText('ذكر', 'includes');
await clickText('بدون نظارة', 'includes');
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
await page.waitForTimeout(600);

// Step 2 — right eye first, then the mandatory left-eye gate.
const answerAcuity = async () => {
  for (let index = 0; index < 32; index += 1) {
    const letter = await page.evaluate(() => {
      const holder = document.querySelector('.optotype-holder');
      return (holder?.textContent || '').trim().replace(/[^HOTV]/g, '').slice(0, 1);
    });
    if (!letter) break;
    await page.evaluate((key) => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    }, letter);
    await page.waitForTimeout(180);
    const done = await page.evaluate(() => document.body.innerText.includes('اكتمل فحص العينين'));
    if (done) break;
  }
};

await clickText('ابدأ الآن');
await page.waitForSelector('.acuity-eye-badge', { timeout: 5000 });
// The HOTV path starts at line 1; 8 lines x 3 correct answers pass each eye.
await answerAcuity();
await page.waitForFunction(() => document.body.innerText.includes('انتقل إلى العين اليسرى'), { timeout: 10000 });
await clickText('ابدأ فحص العين اليسرى', 'includes');
await page.waitForSelector('.acuity-eye-badge', { timeout: 5000 });
await answerAcuity();
await page.waitForFunction(() => document.body.innerText.includes('اكتمل فحص العينين'), { timeout: 10000 });
await page.waitForTimeout(500);
await clickText('متابعة إلى فحص العين', 'startsWith');
await page.waitForSelector('.ocular-layout', { timeout: 20000 });

// Build a deliberately underexposed 1200×600 eye photo and upload it.
const dataUrl = await page.evaluate(() => {
  const width = 1200;
  const height = 600;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#c8987e';
  ctx.fillRect(0, 0, width, height);
  const glow = ctx.createRadialGradient(width / 2, height * 0.42, 40, width / 2, height / 2, width * 0.72);
  glow.addColorStop(0, 'rgba(255,255,255,0.28)');
  glow.addColorStop(1, 'rgba(0,0,0,0.14)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  for (const cx of [width * 0.33, width * 0.67]) {
    ctx.fillStyle = '#f2ede8';
    ctx.beginPath();
    ctx.ellipse(cx, 300, 155, 82, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#6b4a2e';
    ctx.beginPath();
    ctx.arc(cx, 300, 55, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#3f2c1b';
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.fillStyle = '#080808';
    ctx.beginPath();
    ctx.arc(cx, 300, 25, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cx + 3, 298, 6, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#4a2c1c';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(cx - 150, 270);
    ctx.quadraticCurveTo(cx, 245, cx + 150, 270);
    ctx.stroke();
  }

  const imageData = ctx.getImageData(0, 0, width, height);
  for (let index = 0; index < imageData.data.length; index += 4) {
    imageData.data[index] = Math.round(imageData.data[index] * 0.22);
    imageData.data[index + 1] = Math.round(imageData.data[index + 1] * 0.22);
    imageData.data[index + 2] = Math.round(imageData.data[index + 2] * 0.22);
  }
  ctx.putImageData(imageData, 0, 0);
  return canvas.toDataURL('image/png');
});

const buffer = Buffer.from(dataUrl.split(',')[1], 'base64');
await page.locator('input[type="file"]').setInputFiles({
  name: 'dark-eye.png',
  mimeType: 'image/png',
  buffer,
});

await page.waitForSelector('.ocular-ai-readout', { timeout: 20000 });
await page.waitForTimeout(800);

const result = await page.evaluate(() => {
  const image = document.querySelector('.precision-frame img');
  const readout = document.querySelector('.ocular-ai-readout');
  const note = document.querySelector('.capture-exposure-note');
  const status = document.querySelector('.ocular-status');

  const luminance = (img) => {
    if (!img || !img.naturalWidth) return null;
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 32;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    let sum = 0;
    for (let index = 0; index < data.length; index += 4) {
      sum += (0.299 * data[index] + 0.587 * data[index + 1] + 0.114 * data[index + 2]) / 255;
    }
    return sum / (canvas.width * canvas.height);
  };

  return {
    preview: image ? {
      width: image.naturalWidth,
      height: image.naturalHeight,
      mean: Number((luminance(image) ?? 0).toFixed(3)),
    } : null,
    note: note?.textContent?.trim() ?? null,
    noteClass: note?.className ?? null,
    readout: readout?.textContent?.replace(/\s+/g, ' ').trim() ?? null,
    boost: readout?.querySelector('.ocular-ai-readout__boost')?.textContent?.trim() ?? null,
    eyeRows: Array.from(readout?.querySelectorAll('.ocular-ai-readout__eye') ?? []).map((row) => row.textContent.replace(/\s+/g, ' ').trim()),
    status: status?.textContent?.replace(/\s+/g, ' ').trim() ?? null,
    statusClass: status?.className ?? null,
    autoMessage: document.querySelector('.auto-analysis-note')?.textContent?.replace(/\s+/g, ' ').trim() ?? null,
    hirschberg: document.querySelector('#hirschberg-value')?.textContent?.trim() ?? null,
    mrd1: document.querySelector('#mrd1-value')?.textContent?.trim() ?? null,
    bodySnippet: document.body.innerText.slice(0, 500),
    horizontalOverflow: document.documentElement.scrollWidth - innerWidth,
  };
});

await page.screenshot({ path: 'tmp-step3-dark-upload.png', fullPage: false });
console.log('[check] upload analysed');

// Complete the external-eye station and save the record.
await clickText('العينان سليمتان ظاهرياً', 'startsWith');
await clickText('عرض النتيجة');
await page.waitForTimeout(1400);
console.log('[check] result screen');
await clickText('حفظ وانتقال للتلميذ التالي', 'includes');
await page.waitForTimeout(1200);
console.log('[check] saved');

const saved = await page.evaluate(async () => {
  const records = JSON.parse(localStorage.getItem('albasar_master_records_v3') || '[]');
  const record = records[0] || null;

  const photo = await new Promise((resolve) => {
    const timer = setTimeout(() => resolve({ timeout: true }), 5000);
    const finish = (value) => {
      clearTimeout(timer);
      resolve(value);
    };
    const request = indexedDB.open('albasar_eye_photos');
    request.onerror = () => finish(null);
    request.onsuccess = () => {
      const db = request.result;
      const key = record?.Child_ID;
      if (!db.objectStoreNames.contains('photos') || typeof key !== 'string' || !key) {
        finish(null);
        return;
      }
      const tx = db.transaction('photos', 'readonly');
      // Never call get() with an empty key: IndexedDB throws a DataError that
      // otherwise surfaces as an unhandled page error and masks the real result.
      const get = tx.objectStore('photos').get(key);
      get.onerror = () => finish(null);
      get.onsuccess = () => {
        const stored = get.result;
        if (!stored?.blob) {
          finish(null);
          return;
        }
        const url = URL.createObjectURL(stored.blob);
        const image = new Image();
        image.onload = () => {
          const canvas = document.createElement('canvas');
          canvas.width = 64;
          canvas.height = 32;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
          const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
          let sum = 0;
          for (let index = 0; index < data.length; index += 4) {
            sum += (0.299 * data[index] + 0.587 * data[index + 1] + 0.114 * data[index + 2]) / 255;
          }
          URL.revokeObjectURL(url);
          finish({
            size: stored.blob.size,
            type: stored.blob.type,
            width: image.naturalWidth,
            height: image.naturalHeight,
            mean: Number((sum / (canvas.width * canvas.height)).toFixed(3)),
          });
        };
        image.onerror = () => finish({ size: stored.blob.size, type: stored.blob.type, width: 0, height: 0, mean: null });
        image.src = url;
      };
    };
  });

  return {
    count: records.length,
    record: record ? {
      id: record.Child_ID,
      name: record.Child_Name,
      aiQuality: record.AI_Quality_Flag,
      hirschberg: record.Hirschberg_Asym_mm,
      mrd1: record.MRD1_Min_mm,
      sync: record._syncStatus,
    } : null,
    photo,
    photoPresent: Boolean(photo && photo.size > 0),
    step: document.querySelector('.page-intro__eyebrow')?.textContent?.trim() ?? null,
    nextChildName: document.querySelector('input[placeholder="أدخل اسم التلميذ الكامل"]')?.value ?? null,
    nextChildId: document.querySelector('input[placeholder*="BAB-"]')?.value ?? null,
    draftAfterSave: (() => {
      try {
        return JSON.parse(localStorage.getItem('albasar_active_draft_v1') || 'null');
      } catch {
        return 'parse-error';
      }
    })(),
  };
});

console.log(JSON.stringify({ result, saved, errors }, null, 2));
await browser.close();
