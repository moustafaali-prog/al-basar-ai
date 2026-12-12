import jsQR from 'jsqr';
import { encodeQr } from '../src/utils/qrEncoder';

const toImage = (matrix: ReturnType<typeof encodeQr>, scale = 8, quiet = 4) => {
  const size = (matrix.size + quiet * 2) * scale;
  const data = new Uint8ClampedArray(size * size * 4).fill(255);
  for (let row = 0; row < matrix.size; row += 1) {
    for (let col = 0; col < matrix.size; col += 1) {
      if (!matrix.modules[row][col]) continue;
      for (let dy = 0; dy < scale; dy += 1) {
        for (let dx = 0; dx < scale; dx += 1) {
          const x = (col + quiet) * scale + dx;
          const y = (row + quiet) * scale + dy;
          const index = (y * size + x) * 4;
          data[index] = 0;
          data[index + 1] = 0;
          data[index + 2] = 0;
          data[index + 3] = 255;
        }
      }
    }
  }
  return { data, size };
};

const cases = [
  'HELLO',
  JSON.stringify({ childId: 'BAB-101', schoolId: 'SCH-ABC123', ageMonths: 72, gender: 'M', chartMode: 'HOTV', wearsGlasses: 0 }),
  JSON.stringify({ childId: 'BAB-76X-101', schoolId: 'SCH-9F3A21', ageMonths: 84, gender: 'F', chartMode: 'TUMBLING_E', wearsGlasses: 1 }),
  'x'.repeat(180),
  JSON.stringify({ childId: 'BAB-999', schoolId: 'SCH-000001', ageMonths: 60, gender: 'M', chartMode: 'HOTV', wearsGlasses: 0, note: 'éèê' }),
];

let failures = 0;
for (const text of cases) {
  try {
    const matrix = encodeQr(text);
    const { data, size } = toImage(matrix);
    const decoded = jsQR(data, size, size);
    const ok = decoded?.data === text;
    if (!ok) failures += 1;
    console.log(`${ok ? 'PASS' : 'FAIL'} v-size=${matrix.size} len=${text.length} decoded=${decoded ? decoded.data.slice(0, 40) : 'null'}`);
  } catch (error) {
    failures += 1;
    console.log(`FAIL threw: ${(error as Error).message}`);
  }
}
console.log(failures === 0 ? 'ALL QR TESTS PASSED' : `${failures} QR TESTS FAILED`);
process.exitCode = failures === 0 ? 0 : 1;
