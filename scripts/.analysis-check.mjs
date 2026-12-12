import { chromium } from 'playwright';

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1200, height: 800 }, locale: 'ar-IQ' });
const page = await context.newPage();
const errors = [];
const debug = [];
page.on('pageerror', (error) => errors.push(String(error)));
page.on('console', (message) => {
  if (message.type() === 'error') errors.push(message.text());
  if (message.text().startsWith('[hvid-debug]')) debug.push(message.text());
});

await page.goto('http://localhost:3000/', { waitUntil: 'networkidle', timeout: 60000 });
await page.waitForTimeout(500);

const result = await page.evaluate(async () => {
  const mod = await import('/src/utils/ocularImageAnalysis.ts');

  const makeEyeCanvas = (darkFactor) => {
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

      ctx.strokeStyle = 'rgba(74,44,28,0.5)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(cx - 150, 330);
      ctx.quadraticCurveTo(cx, 350, cx + 150, 330);
      ctx.stroke();
    }

    if (darkFactor < 1) {
      const imageData = ctx.getImageData(0, 0, width, height);
      for (let index = 0; index < imageData.data.length; index += 4) {
        imageData.data[index] = Math.round(imageData.data[index] * darkFactor);
        imageData.data[index + 1] = Math.round(imageData.data[index + 1] * darkFactor);
        imageData.data[index + 2] = Math.round(imageData.data[index + 2] * darkFactor);
      }
      ctx.putImageData(imageData, 0, 0);
    }

    return canvas;
  };

  const summarize = (analysis) => ({
    pupils: Number(Boolean(analysis.landmarks.OD.pupil)) + Number(Boolean(analysis.landmarks.OS.pupil)),
    reflexes: Number(Boolean(analysis.landmarks.OD.reflex)) + Number(Boolean(analysis.landmarks.OS.reflex)),
    lids: Number(Boolean(analysis.landmarks.OD.upperLid)) + Number(Boolean(analysis.landmarks.OS.upperLid)),
    hvidOD: analysis.landmarks.OD.hvidPx === null ? null : Number(analysis.landmarks.OD.hvidPx.toFixed(1)),
    hvidOS: analysis.landmarks.OS.hvidPx === null ? null : Number(analysis.landmarks.OS.hvidPx.toFixed(1)),
    hvidSource: analysis.landmarks.OD.hvidSource,
    od: analysis.landmarks.OD.pupil
      ? { x: Number(analysis.landmarks.OD.pupil.x.toFixed(1)), y: Number(analysis.landmarks.OD.pupil.y.toFixed(1)) }
      : null,
    os: analysis.landmarks.OS.pupil
      ? { x: Number(analysis.landmarks.OS.pupil.x.toFixed(1)), y: Number(analysis.landmarks.OS.pupil.y.toFixed(1)) }
      : null,
    blurred: analysis.isBlurred,
    glare: analysis.hasGlare,
    mmPerPx: Number(analysis.mmPerPx.toFixed(4)),
    exposureEnhanced: analysis.exposureEnhanced,
    exposureBefore: Number(analysis.exposureBefore.mean.toFixed(3)),
    exposureAfter: Number(analysis.exposure.mean.toFixed(3)),
    sharpness: Number(analysis.sharpness.toFixed(5)),
    contrast: Number(analysis.contrast.toFixed(5)),
  });

  const cases = {};
  for (const factor of [1, 0.6, 0.4, 0.3, 0.18]) {
    const canvas = makeEyeCanvas(factor);
    const started = performance.now();
    const analysis = mod.analyzeOcularFrame(canvas);
    const elapsed = performance.now() - started;
    cases[`factor_${factor}`] = {
      ...summarize(analysis),
      analysisMs: Number(elapsed.toFixed(1)),
    };
  }

  const dark = makeEyeCanvas(0.18);
  const enhancement = mod.enhanceLowLightFrame(dark, 1920);
  const enhancementStarted = performance.now();
  const enhanced = mod.enhanceLowLightFrame(dark, 1920);
  const enhancementMs = performance.now() - enhancementStarted;
  const enhancedAnalysis = mod.analyzeOcularFrame(enhanced.canvas);

  return {
    cases,
    enhancement: {
      applied: enhancement.applied,
      gamma: Number(enhancement.gamma.toFixed(2)),
      meanBefore: Number(enhancement.before.mean.toFixed(3)),
      meanAfter: Number(enhancement.after.mean.toFixed(3)),
      maxBefore: Number(enhancement.before.max.toFixed(3)),
      maxAfter: Number(enhancement.after.max.toFixed(3)),
      ms: Number(enhancementMs.toFixed(1)),
    },
    enhancedAnalysis: summarize(enhancedAnalysis),
  };
});

console.log(JSON.stringify({ result, errors, debug }, null, 2));
await browser.close();
