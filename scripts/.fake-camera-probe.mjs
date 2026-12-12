import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';

const width = 320;
const height = 240;
const makeY4m = (chroma) => {
  const yPlane = new Uint8Array(width * height);
  const uPlane = new Uint8Array((width / 2) * (height / 2));
  const vPlane = new Uint8Array((width / 2) * (height / 2));
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const dx = x - width / 2;
      const dy = y - height / 2;
      yPlane[y * width + x] = (dx * dx + dy * dy < 40 * 40) ? 235 : 120;
    }
  }
  uPlane.fill(110);
  vPlane.fill(140);
  const frame = Buffer.concat([Buffer.from('FRAME\n'), Buffer.from(yPlane), Buffer.from(uPlane), Buffer.from(vPlane)]);
  return Buffer.concat([
    Buffer.from(`YUV4MPEG2 W${width} H${height} F30:1 Ip A1:1 C${chroma}\n`),
    ...Array.from({ length: 10 }, () => frame),
  ]);
};

const variants = ['420jpeg', '420mpeg2', '420'];
for (const chroma of variants) {
  const path = `C:/Users/husse/AppData/Local/Temp/opencode/probe-${chroma}.y4m`;
  writeFileSync(path, makeY4m(chroma));
}

const probe = async (args, headless, constraints = [{ facingMode: 'environment' }, true]) => {
  const browser = await chromium.launch({ headless, args });
  try {
    const page = await browser.newPage();
    await page.goto('http://localhost:3000/', { waitUntil: 'domcontentloaded', timeout: 30000 });
    return await page.evaluate(async (constraints) => {
      const result = { devices: [], streams: [] };
      result.devices = (await navigator.mediaDevices.enumerateDevices()).map((device) => ({
        kind: device.kind,
        label: device.label,
        deviceId: device.deviceId.slice(0, 8),
      }));
      for (const video of constraints) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ video, audio: false });
          const track = stream.getVideoTracks()[0];
          const settings = track.getSettings?.() ?? {};
          const canvas = document.createElement('canvas');
          canvas.width = 64;
          canvas.height = 48;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          const live = document.createElement('video');
          live.muted = true;
          live.playsInline = true;
          live.srcObject = stream;
          await live.play();
          await new Promise((resolve) => setTimeout(resolve, 600));
          ctx.drawImage(live, 0, 0, canvas.width, canvas.height);
          const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
          let sum = 0;
          for (let i = 0; i < data.length; i += 4) sum += data[i] + data[i + 1] + data[i + 2];
          result.streams.push({
            requested: JSON.stringify(video),
            width: live.videoWidth,
            height: live.videoHeight,
            settings,
            meanRgb: Math.round(sum / (canvas.width * canvas.height * 3)),
          });
          stream.getTracks().forEach((item) => item.stop());
        } catch (error) {
          result.streams.push({ requested: JSON.stringify(video), error: String(error) });
        }
      }
      return result;
    }, constraints);
  } finally {
    await browser.close();
  }
};

const runs = [];
const eyePath = 'C:/Users/husse/AppData/Local/Temp/opencode/eye-pattern-640x480.y4m';
runs.push({
  label: 'eye-pattern-640 app constraints',
  result: await probe([
    '--use-fake-ui-for-media-stream',
    '--use-fake-device-for-media-stream',
    `--use-file-for-fake-video-capture=${eyePath}`,
  ], true, [{
    facingMode: 'environment',
    width: { ideal: 1920 },
    height: { ideal: 1080 },
    frameRate: { ideal: 30 },
  }]),
});
for (const chroma of variants) {
  const path = `C:/Users/husse/AppData/Local/Temp/opencode/probe-${chroma}.y4m`;
  const args = [
    '--use-fake-ui-for-media-stream',
    '--use-fake-device-for-media-stream',
    `--use-file-for-fake-video-capture=${path}`,
  ];
  runs.push({ label: `headless ${chroma}`, result: await probe(args, true) });
}
console.log(JSON.stringify(runs, null, 2));
