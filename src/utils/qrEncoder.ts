/**
 * Minimal, dependency-free QR encoder (byte mode, error-correction level M).
 *
 * Why this file exists
 * --------------------
 * The study needs an offline **student hand-off** token: a QR code that carries
 * nothing but the study code and the demographic fields needed to start the
 * next station on another phone. No external library may be added (offline
 * PWA, no CDN), so the encoder is implemented here from the ISO/IEC 18004
 * specification.
 *
 * Scope and limits (deliberate, not accidental):
 *  - byte mode only (UTF-8 payloads),
 *  - error-correction level **M** (≈15% recovery),
 *  - versions 1–10 (up to 213 data codewords → ~200 characters), which is
 *    far beyond the ~120-character hand-off payload,
 *  - the eight standard data masks are evaluated and the least-penalty one is
 *    selected.
 *
 * The output is a boolean matrix that the UI renders as an SVG — resolution
 * independent, and perfectly readable by any phone camera.
 */

/** A rendered QR symbol: `modules[row][col] === true` means a dark module. */
export interface QrMatrix {
  size: number;
  modules: boolean[][];
}

/* -------------------------------------------------------------------------- */
/* Galois field GF(256) with the QR primitive polynomial 0x11D                 */
/* -------------------------------------------------------------------------- */

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);

(() => {
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) GF_EXP[i] = GF_EXP[i - 255];
})();

const gfMul = (a: number, b: number): number => {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
};

/* -------------------------------------------------------------------------- */
/* Version tables (error-correction level M, versions 1–10)                    */
/* -------------------------------------------------------------------------- */

interface VersionSpec {
  /** Error-correction codewords per block. */
  ec: number;
  /** Number of blocks in group 1 and their data-codeword count. */
  group1Blocks: number;
  group1Data: number;
  /** Number of blocks in group 2 and their data-codeword count. */
  group2Blocks: number;
  group2Data: number;
  /** Alignment-pattern centre coordinates. */
  alignment: number[];
}

const VERSIONS: VersionSpec[] = [
  { ec: 10, group1Blocks: 1, group1Data: 16, group2Blocks: 0, group2Data: 0, alignment: [] },
  { ec: 16, group1Blocks: 1, group1Data: 28, group2Blocks: 0, group2Data: 0, alignment: [6, 18] },
  { ec: 26, group1Blocks: 1, group1Data: 44, group2Blocks: 0, group2Data: 0, alignment: [6, 22] },
  { ec: 18, group1Blocks: 2, group1Data: 32, group2Blocks: 0, group2Data: 0, alignment: [6, 26] },
  { ec: 24, group1Blocks: 2, group1Data: 43, group2Blocks: 0, group2Data: 0, alignment: [6, 30] },
  { ec: 16, group1Blocks: 4, group1Data: 27, group2Blocks: 0, group2Data: 0, alignment: [6, 34] },
  { ec: 18, group1Blocks: 4, group1Data: 31, group2Blocks: 0, group2Data: 0, alignment: [6, 22, 38] },
  { ec: 22, group1Blocks: 2, group1Data: 38, group2Blocks: 2, group2Data: 39, alignment: [6, 24, 42] },
  { ec: 22, group1Blocks: 3, group1Data: 36, group2Blocks: 2, group2Data: 37, alignment: [6, 26, 46] },
  { ec: 26, group1Blocks: 4, group1Data: 43, group2Blocks: 1, group2Data: 44, alignment: [6, 28, 50] },
];

const dataCodewords = (version: VersionSpec): number =>
  version.group1Blocks * version.group1Data + version.group2Blocks * version.group2Data;

const totalCodewords = (version: VersionSpec): number =>
  dataCodewords(version) + version.ec * (version.group1Blocks + version.group2Blocks);

/* -------------------------------------------------------------------------- */
/* Bit stream                                                                  */
/* -------------------------------------------------------------------------- */

class BitBuffer {
  private bits: number[] = [];

  push(value: number, length: number): void {
    for (let i = length - 1; i >= 0; i -= 1) {
      this.bits.push((value >>> i) & 1);
    }
  }

  get length(): number {
    return this.bits.length;
  }

  toBytes(): number[] {
    const bytes: number[] = [];
    for (let i = 0; i < this.bits.length; i += 8) {
      let byte = 0;
      for (let j = 0; j < 8; j += 1) {
        byte = (byte << 1) | (this.bits[i + j] ?? 0);
      }
      bytes.push(byte);
    }
    return bytes;
  }
}

/* -------------------------------------------------------------------------- */
/* Reed–Solomon                                                                */
/* -------------------------------------------------------------------------- */

const generatorPolynomial = (degree: number): number[] => {
  let poly = [1];
  for (let i = 0; i < degree; i += 1) {
    const next = new Array<number>(poly.length + 1).fill(0);
    for (let j = 0; j < poly.length; j += 1) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], GF_EXP[i]);
    }
    poly = next;
  }
  return poly;
};

/** Error-correction codewords for one data block. */
const reedSolomon = (data: number[], degree: number): number[] => {
  const generator = generatorPolynomial(degree);
  const remainder = new Array<number>(degree).fill(0);
  for (const byte of data) {
    const factor = byte ^ remainder[0];
    remainder.shift();
    remainder.push(0);
    for (let i = 0; i < degree; i += 1) {
      remainder[i] ^= gfMul(generator[i + 1], factor);
    }
  }
  return remainder;
};

/* -------------------------------------------------------------------------- */
/* Format / version information (BCH)                                         */
/* -------------------------------------------------------------------------- */

/** Error-correction level bits: M = 0b00. */
const ECC_FORMAT_BITS = 0b00;

const formatBits = (mask: number): number => {
  const data = (ECC_FORMAT_BITS << 3) | mask;
  let remainder = data << 10;
  for (let i = 14; i >= 10; i -= 1) {
    if ((remainder >>> i) & 1) remainder ^= 0b10100110111 << (i - 10);
  }
  return ((data << 10) | remainder) ^ 0b101010000010010;
};

const versionBits = (version: number): number => {
  let remainder = version << 12;
  for (let i = 17; i >= 12; i -= 1) {
    if ((remainder >>> i) & 1) remainder ^= 0b1111100100101 << (i - 12);
  }
  return (version << 12) | remainder;
};

/* -------------------------------------------------------------------------- */
/* Matrix construction                                                         */
/* -------------------------------------------------------------------------- */

const MASKS: ((row: number, col: number) => boolean)[] = [
  (row, col) => (row + col) % 2 === 0,
  (row) => row % 2 === 0,
  (_row, col) => col % 3 === 0,
  (row, col) => (row + col) % 3 === 0,
  (row, col) => (Math.floor(row / 2) + Math.floor(col / 3)) % 2 === 0,
  (row, col) => ((row * col) % 2) + ((row * col) % 3) === 0,
  (row, col) => (((row * col) % 2) + ((row * col) % 3)) % 2 === 0,
  (row, col) => (((row + col) % 2) + ((row * col) % 3)) % 2 === 0,
];

const drawFinder = (modules: boolean[][], reserved: boolean[][], row: number, col: number): void => {
  for (let r = -1; r <= 7; r += 1) {
    for (let c = -1; c <= 7; c += 1) {
      const y = row + r;
      const x = col + c;
      if (y < 0 || y >= modules.length || x < 0 || x >= modules.length) continue;
      const inRing = (r >= 0 && r <= 6 && (c === 0 || c === 6)) || (c >= 0 && c <= 6 && (r === 0 || r === 6));
      const inCore = r >= 2 && r <= 4 && c >= 2 && c <= 4;
      modules[y][x] = inRing || inCore;
      reserved[y][x] = true;
    }
  }
};

const drawAlignment = (modules: boolean[][], reserved: boolean[][], row: number, col: number): void => {
  for (let r = -2; r <= 2; r += 1) {
    for (let c = -2; c <= 2; c += 1) {
      const y = row + r;
      const x = col + c;
      if (y < 0 || y >= modules.length || x < 0 || x >= modules.length) continue;
      modules[y][x] = Math.max(Math.abs(r), Math.abs(c)) !== 1;
      reserved[y][x] = true;
    }
  }
};

const penalty = (modules: boolean[][]): number => {
  const size = modules.length;
  let score = 0;

  // Rule 1 — runs of five or more identical modules.
  for (let i = 0; i < size; i += 1) {
    let runRow = 1;
    let runCol = 1;
    for (let j = 1; j < size; j += 1) {
      runRow = modules[i][j] === modules[i][j - 1] ? runRow + 1 : 1;
      if (runRow === 5) score += 3;
      else if (runRow > 5) score += 1;
      runCol = modules[j][i] === modules[j - 1][i] ? runCol + 1 : 1;
      if (runCol === 5) score += 3;
      else if (runCol > 5) score += 1;
    }
  }

  // Rule 2 — 2×2 blocks of one colour.
  for (let row = 0; row < size - 1; row += 1) {
    for (let col = 0; col < size - 1; col += 1) {
      const value = modules[row][col];
      if (
        value === modules[row][col + 1] &&
        value === modules[row + 1][col] &&
        value === modules[row + 1][col + 1]
      ) {
        score += 3;
      }
    }
  }

  // Rule 3 — finder-like patterns 1:1:3:1:1 with four light modules.
  const pattern = [true, false, true, true, true, false, true];
  const matches = (cells: boolean[], start: number): boolean => {
    for (let i = 0; i < 7; i += 1) if (cells[start + i] !== pattern[i]) return false;
    const before = cells.slice(Math.max(0, start - 4), start);
    const after = cells.slice(start + 7, start + 11);
    const lightBefore = before.length === 4 && before.every((v) => !v);
    const lightAfter = after.length === 4 && after.every((v) => !v);
    return lightBefore || lightAfter;
  };
  for (let i = 0; i < size; i += 1) {
    const row = modules[i];
    const col = modules.map((rowCells) => rowCells[i]);
    for (let j = 0; j <= size - 7; j += 1) {
      if (matches(row, j)) score += 40;
      if (matches(col, j)) score += 40;
    }
  }

  // Rule 4 — deviation from a 50% dark-module ratio.
  let dark = 0;
  for (const row of modules) for (const cell of row) if (cell) dark += 1;
  const percent = (dark * 100) / (size * size);
  score += Math.floor(Math.abs(percent - 50) / 5) * 10;

  return score;
};

/**
 * Encode a UTF-8 string into a QR matrix.
 *
 * @throws when the payload is longer than the supported versions (1–10).
 */
export function encodeQr(text: string): QrMatrix {
  const bytes = Array.from(new TextEncoder().encode(text));

  let versionIndex = -1;
  for (let i = 0; i < VERSIONS.length; i += 1) {
    const version = VERSIONS[i];
    const countBits = i < 9 ? 8 : 16;
    const requiredBits = 4 + countBits + bytes.length * 8;
    if (requiredBits <= dataCodewords(version) * 8) {
      versionIndex = i;
      break;
    }
  }
  if (versionIndex < 0) {
    throw new Error('The QR payload is too long for the supported QR versions.');
  }

  const version = VERSIONS[versionIndex];
  const versionNumber = versionIndex + 1;
  const countBits = versionIndex < 9 ? 8 : 16;

  /* ---- data codewords ---- */
  const buffer = new BitBuffer();
  buffer.push(0b0100, 4); // byte mode
  buffer.push(bytes.length, countBits);
  bytes.forEach((byte) => buffer.push(byte, 8));

  const capacityBits = dataCodewords(version) * 8;
  buffer.push(0, Math.min(4, capacityBits - buffer.length)); // terminator
  while (buffer.length % 8 !== 0) buffer.push(0, 1); // byte alignment
  const dataBytes = buffer.toBytes();
  const padBytes = [0xec, 0x11];
  for (let i = 0; dataBytes.length < dataCodewords(version); i += 1) {
    dataBytes.push(padBytes[i % 2]);
  }

  /* ---- block splitting + error correction ---- */
  const blocks: { data: number[]; ec: number[] }[] = [];
  let offset = 0;
  for (let i = 0; i < version.group1Blocks; i += 1) {
    const data = dataBytes.slice(offset, offset + version.group1Data);
    offset += version.group1Data;
    blocks.push({ data, ec: reedSolomon(data, version.ec) });
  }
  for (let i = 0; i < version.group2Blocks; i += 1) {
    const data = dataBytes.slice(offset, offset + version.group2Data);
    offset += version.group2Data;
    blocks.push({ data, ec: reedSolomon(data, version.ec) });
  }

  /* ---- interleave ---- */
  const interleaved: number[] = [];
  const maxData = Math.max(version.group1Data, version.group2Data);
  for (let i = 0; i < maxData; i += 1) {
    for (const block of blocks) {
      if (i < block.data.length) interleaved.push(block.data[i]);
    }
  }
  for (let i = 0; i < version.ec; i += 1) {
    for (const block of blocks) interleaved.push(block.ec[i]);
  }

  /* ---- function patterns ---- */
  const size = versionNumber * 4 + 17;
  const modules: boolean[][] = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const reserved: boolean[][] = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));

  drawFinder(modules, reserved, 0, 0);
  drawFinder(modules, reserved, 0, size - 7);
  drawFinder(modules, reserved, size - 7, 0);

  for (let i = 8; i < size - 8; i += 1) {
    const dark = i % 2 === 0;
    modules[6][i] = dark;
    reserved[6][i] = true;
    modules[i][6] = dark;
    reserved[i][6] = true;
  }

  const centres = version.alignment;
  for (const row of centres) {
    for (const col of centres) {
      const nearFinder =
        (row === 6 && col === 6) ||
        (row === 6 && col === size - 7) ||
        (row === size - 7 && col === 6);
      if (!nearFinder) drawAlignment(modules, reserved, row, col);
    }
  }

  // Reserve the format-information areas (the dark module is set below).
  for (let i = 0; i <= 8; i += 1) {
    if (!reserved[8][i]) reserved[8][i] = true;
    if (!reserved[i][8]) reserved[i][8] = true;
  }
  for (let i = 0; i < 8; i += 1) {
    reserved[8][size - 1 - i] = true;
    reserved[size - 1 - i][8] = true;
  }
  if (versionNumber >= 7) {
    for (let i = 0; i < 18; i += 1) {
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      reserved[b][a] = true;
      reserved[a][b] = true;
    }
  }

  /* ---- data placement (zig-zag) ---- */
  let bitIndex = 0;
  const totalDataBits = interleaved.length * 8;
  const dataBit = (): boolean => {
    if (bitIndex >= totalDataBits) return false;
    const byte = interleaved[Math.floor(bitIndex / 8)];
    const bit = (byte >>> (7 - (bitIndex % 8))) & 1;
    bitIndex += 1;
    return bit === 1;
  };

  const placeData = (maskIndex: number): void => {
    bitIndex = 0;
    let right = size - 1;
    while (right >= 1) {
      if (right === 6) right = 5;
      for (let vert = 0; vert < size; vert += 1) {
        for (let j = 0; j < 2; j += 1) {
          const col = right - j;
          const upward = ((right + 1) & 2) === 0;
          const row = upward ? size - 1 - vert : vert;
          if (reserved[row][col]) continue;
          const bit = dataBit();
          modules[row][col] = MASKS[maskIndex](row, col) ? !bit : bit;
        }
      }
      right -= 2;
    }
  };

  const applyFormat = (maskIndex: number): void => {
    const bits = formatBits(maskIndex);
    const bit = (index: number) => ((bits >>> index) & 1) === 1;
    for (let i = 0; i <= 5; i += 1) modules[i][8] = bit(i);
    modules[7][8] = bit(6);
    modules[8][8] = bit(7);
    modules[8][7] = bit(8);
    for (let i = 9; i < 15; i += 1) modules[8][14 - i] = bit(i);
    for (let i = 0; i < 8; i += 1) modules[8][size - 1 - i] = bit(i);
    for (let i = 8; i < 15; i += 1) modules[size - 15 + i][8] = bit(i);
    modules[size - 8][8] = true; // dark module
  };

  const applyVersion = (): void => {
    if (versionNumber < 7) return;
    const bits = versionBits(versionNumber);
    for (let i = 0; i < 18; i += 1) {
      const bit = ((bits >>> i) & 1) === 1;
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      modules[b][a] = bit;
      modules[a][b] = bit;
    }
  };

  // Try every mask and keep the lowest-penalty symbol.
  let bestMask = 0;
  let bestPenalty = Number.POSITIVE_INFINITY;
  for (let maskIndex = 0; maskIndex < MASKS.length; maskIndex += 1) {
    placeData(maskIndex);
    applyFormat(maskIndex);
    applyVersion();
    const score = penalty(modules);
    if (score < bestPenalty) {
      bestPenalty = score;
      bestMask = maskIndex;
    }
  }

  placeData(bestMask);
  applyFormat(bestMask);
  applyVersion();

  return { size, modules };
}

/**
 * Render a QR matrix as an SVG path string.
 *
 * One path keeps the DOM small (important on low-end Android devices) and the
 * result scales crisply to any screen density.
 */
export function qrMatrixToSvgPath(matrix: QrMatrix): string {
  const parts: string[] = [];
  for (let row = 0; row < matrix.size; row += 1) {
    for (let col = 0; col < matrix.size; col += 1) {
      if (matrix.modules[row][col]) parts.push(`M${col} ${row}h1v1h-1z`);
    }
  }
  return parts.join('');
}
