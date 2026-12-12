import { chromium } from 'playwright';
import { existsSync, writeFileSync } from 'node:fs';

const base = process.env.BASE_URL || 'http://localhost:3000/';
const y4mPath = 'C:/Users/husse/AppData/Local/Temp/opencode/eye-pattern-640x480-2fps.y4m';

const makeY4m = (width, height, frameCount, fps = 30) => {
  const rgb = new Uint8Array(width * height * 3);
  const eyeCenters = [width * 0.33, width * 0.67];
  const eyeCy = height * 0.5;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let r = 200;
      let g = 152;
      let b = 126;
      const glow = 1 + 0.06 * Math.cos((x - width / 2) / width * Math.PI * 2) * Math.cos((y - height / 2) / height * Math.PI * 2);
      r *= glow;
      g *= glow;
      b *= glow;

      for (const cx of eyeCenters) {
        const dx = x - cx;
        const dy = y - eyeCy;
        const ellipse = (dx * dx) / (83 * 83) + (dy * dy) / (44 * 44);
        if (ellipse <= 1) {
          r = 242;
          g = 237;
          b = 232;
        }
        const iris = dx * dx + dy * dy;
        if (iris <= 29 * 29) {
          r = 107;
          g = 74;
          b = 46;
        }
        if (iris <= 13.5 * 13.5) {
          r = 8;
          g = 8;
          b = 8;
        }
        const rx = x - (cx + 2);
        const ry = y - (eyeCy - 2);
        if (rx * rx + ry * ry <= 3.4 * 3.4) {
          r = 255;
          g = 255;
          b = 255;
        }

        // Upper eyelid margin (dark arc) used by the MRD₁ detector.
        const lidY = eyeCy - 24 + 5 * ((dx / 83) ** 2) * 83 / 83;
        if (Math.abs(dx) <= 80 && Math.abs(y - lidY) <= 3) {
          r = 64;
          g = 42;
          b = 30;
        }
        const lowerY = eyeCy + 30 + 6 * ((dx / 83) ** 2);
        if (Math.abs(dx) <= 78 && Math.abs(y - lowerY) <= 1.5) {
          r = Math.round(r * 0.75);
          g = Math.round(g * 0.75);
          b = Math.round(b * 0.75);
        }
      }

      const index = (y * width + x) * 3;
      rgb[index] = Math.max(0, Math.min(255, Math.round(r)));
      rgb[index + 1] = Math.max(0, Math.min(255, Math.round(g)));
      rgb[index + 2] = Math.max(0, Math.min(255, Math.round(b)));
    }
  }

  const yPlane = new Uint8Array(width * height);
  const uPlane = new Uint8Array((width / 2) * (height / 2));
  const vPlane = new Uint8Array((width / 2) * (height / 2));

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = (y * width + x) * 3;
      const r = rgb[index];
      const g = rgb[index + 1];
      const b = rgb[index + 2];
      const noise = ((x * 7 + y * 13) % 5) - 2;
      yPlane[y * width + x] = Math.max(0, Math.min(255,
        Math.round(0.299 * r + 0.587 * g + 0.114 * b + noise)));
    }
  }

  for (let y = 0; y < height; y += 2) {
    for (let x = 0; x < width; x += 2) {
      let uSum = 0;
      let vSum = 0;
      for (let dy = 0; dy < 2; dy += 1) {
        for (let dx = 0; dx < 2; dx += 1) {
          const index = ((y + dy) * width + (x + dx)) * 3;
          const r = rgb[index];
          const g = rgb[index + 1];
          const b = rgb[index + 2];
          uSum += 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
          vSum += 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
        }
      }
      const uvIndex = (y / 2) * (width / 2) + x / 2;
      uPlane[uvIndex] = Math.max(0, Math.min(255, Math.round(uSum / 4)));
      vPlane[uvIndex] = Math.max(0, Math.min(255, Math.round(vSum / 4)));
    }
  }

  const header = `YUV4MPEG2 W${width} H${height} F${fps}:1 Ip A1:1 C420jpeg\n`;
  const frame = Buffer.concat([
    Buffer.from('FRAME\n'),
    Buffer.from(yPlane),
    Buffer.from(uPlane),
    Buffer.from(vPlane),
  ]);
  const output = Buffer.concat([Buffer.from(header), ...Array.from({ length: frameCount }, () => frame)]);
  writeFileSync(y4mPath, output);
};

if (!existsSync(y4mPath)) {
  // 10 frames at 2 fps = 5 s of playback while staying under Chrome's Y4M
  // file-size soft limit (large files silently fall back to a 2×2 black track).
  makeY4m(640, 480, 10, 2);
}


const browser = await chromium.launch({
  headless: true,
  args: [
    '--use-fake-ui-for-media-stream',
    '--use-fake-device-for-media-stream',
    `--use-file-for-fake-video-capture=${y4mPath}`,
  ],
});
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  locale: 'ar-IQ',
  serviceWorkers: 'block',
  permissions: ['camera'],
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

await page.locator('input[placeholder="مدرسة..."]').fill('مدرسة النور الابتدائية');
await page.locator('select').selectOption({ label: 'حكومي حضري' });
await page.locator('input[placeholder="NURSE-01"]').fill('NURSE-01');
await clickText('كود تلقائي');
await page.locator('input[placeholder="أدخل اسم التلميذ الكامل"]').fill('اختبار كاميرا حقيقية');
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
await clickText('ابدأ الآن');
await page.waitForTimeout(400);
for (let index = 0; index < 40; index += 1) {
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
await page.waitForTimeout(500);
await clickText('متابعة إلى فحص العين', 'startsWith');
await page.waitForSelector('.ocular-layout', { timeout: 20000 });

const result = {};
await clickText('فتح الكاميرا');
await page.waitForTimeout(1800);

result.camera = await page.evaluate(async () => {
  const video = document.querySelector('.capture-video');
  const track = video?.srcObject?.getVideoTracks?.()[0] ?? null;
  let mean = null;
  if (video && video.videoWidth) {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 36;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    let sum = 0;
    for (let index = 0; index < data.length; index += 4) {
      sum += (0.299 * data[index] + 0.587 * data[index + 1] + 0.114 * data[index + 2]) / 255;
    }
    mean = Number((sum / (canvas.width * canvas.height)).toFixed(3));
  }
  return {
    videoWidth: video?.videoWidth ?? 0,
    videoHeight: video?.videoHeight ?? 0,
    readyState: video?.readyState ?? -1,
    mean,
    liveStatus: document.querySelector('.capture-live-status')?.textContent?.trim() ?? null,
    cameraActive: document.querySelector('.capture-video.is-active') !== null,
    lowLight: document.querySelector('.capture-light-warning')?.textContent?.trim() ?? null,
    torchButton: document.querySelector('button[aria-label="تشغيل أو إيقاف فلاش الكاميرا"]') !== null,
    trackLabel: track?.label ?? null,
    trackSettings: track?.getSettings?.() ?? null,
  };
});

await clickText('التقاط الصورة');
await page.waitForSelector('.precision-frame img', { timeout: 30000 });
await page.waitForTimeout(1500);

result.capture = await page.evaluate(() => {
  const image = document.querySelector('.precision-frame img');
  const status = document.querySelector('.ocular-status');
  const note = document.querySelector('.capture-exposure-note');
  const readout = document.querySelector('.ocular-ai-readout');
  return {
    preview: image ? { width: image.naturalWidth, height: image.naturalHeight } : null,
    status: status?.textContent?.replace(/\s+/g, ' ').trim() ?? null,
    statusClass: status?.className ?? null,
    note: note?.textContent?.replace(/\s+/g, ' ').trim() ?? null,
    readout: readout?.textContent?.replace(/\s+/g, ' ').trim() ?? null,
    eyeRows: Array.from(readout?.querySelectorAll('.ocular-ai-readout__eye') ?? [])
      .map((row) => row.textContent.replace(/\s+/g, ' ').trim()),
    readings: Array.from(document.querySelectorAll('.reading-box')).map((box) => box.textContent.replace(/\s+/g, ' ').trim()),
    bodySnippet: document.body.innerText.slice(0, 700),
    horizontalOverflow: document.documentElement.scrollWidth - innerWidth,
  };
});

await page.screenshot({ path: 'tmp-step3-fake-camera.png', fullPage: false });
console.log(JSON.stringify({ result, errors, y4mPath }, null, 2));
await browser.close();
