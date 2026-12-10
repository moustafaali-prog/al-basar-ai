/**
 * Client-side ophthalmic image quality + geometric normalization helpers.
 *
 * Everything in this module is pure Canvas / local math:
 * no network requests, no cloud APIs, no external npm dependencies.
 * It powers the "high-precision" capture gate (blur + glare), the HVID
 * normalization of the Hirschberg reflex offset, and the human-in-the-loop
 * visual audit HUD in `OcularBiometryStation.tsx`.
 */

/**
 * Version stamp of the local classical CV engine. The study protocol pins this
 * value so an exported dataset can always be traced to the exact algorithm that
 * produced the Hirschberg / MRD₁ estimates.
 */
export const CV_ENGINE_VERSION = 'ocularImageAnalysis-v5.2-classical';

/* ------------------------------------------------------------------ *
 * Canonical geometry
 * ------------------------------------------------------------------ */

/** Analysis frame used for every pixel operation (matches the alignment SVG). */
export const ANALYSIS_WIDTH = 600;
export const ANALYSIS_HEIGHT = 300;

/** Eye regions of interest inside the analysis frame. */
export const EYE_ROI = {
  OD: { cx: 210, cy: 150, rx: 98, ry: 58 },
  OS: { cx: 390, cy: 150, rx: 98, ry: 58 },
} as const;

export type EyeKey = keyof typeof EYE_ROI;

/** Pediatric reference horizontal visible iris diameter (mean for Iraqi school children). */
export const STANDARD_PEDIATRIC_HVID_MM = 11.7;

/** Framing fallback: the reference frame width in pixels when HVID cannot be measured. */
export const FALLBACK_HVID_PX = 60;

/** Physiological corneal angle-kappa offset that must be removed before differencing eyes. */
export const ANGLE_KAPPA_ADJUSTMENT_MM = 0.5;

/** Hirschberg conversion used by this model (approximate, not a definitive measurement). */
export const PRISM_DIOPTERS_PER_MM = 15;

/** Clinically admissible pediatric ranges enforced before a record can be committed. */
export const HIRSCHBERG_LIMITS = { min: 0, max: 3 } as const;
export const MRD1_LIMITS = { min: 0.5, max: 6 } as const;

/* ------------------------------------------------------------------ *
 * Quality-gate thresholds
 * ------------------------------------------------------------------ */

/** A pixel is considered hyper-saturated (specular glare) when all channels exceed this. */
export const SATURATION_THRESHOLD = 245;

/** Glare is confirmed when saturated pixels span more than this share of the pupil disc. */
export const GLARE_SPAN_THRESHOLD = 0.55;

/**
 * Minimum normalized Laplacian variance (0..1 luminance) for an acceptably sharp frame.
 * Calibrated for real classroom mobile photography: the Laplacian is evaluated on the
 * *unblurred* luminance map, so this threshold is far lower than a smoothed-frame value.
 */
export const LAPLACIAN_VARIANCE_MIN = 0.0005;

/** Minimum normalized luminance standard deviation (flat / washed-out frame guard). */
export const CONTRAST_STD_MIN = 0.01;

/**
 * Canonical examiner-facing quality copy.
 * Kept in this module so the quality gate and the audit UI can never drift.
 * These are **soft, non-blocking hints**: the photo is always kept and the
 * measurements are always committed (WHO 2025 fieldwork must never stall on an
 * automatic quality score).
 */
export const QUALITY_MESSAGE_BLUR = '⚠️ تلميح: وضوح الصورة منخفض — يُفضَّل التقاط صورة جديدة، لكن القياس محفوظ.';
export const QUALITY_MESSAGE_GLARE = '⚠️ تلميح: انعكاس ضوئي يغطي الحدقة — يُفضَّل تغيير زاوية الإضاءة، لكن القياس محفوظ.';

/* ------------------------------------------------------------------ *
 * Types
 * ------------------------------------------------------------------ */

export interface ImagePoint {
  x: number;
  y: number;
}

/** Axis-aligned pixel rectangle used to focus quality metrics on the eyes. */
export interface FrameBounds {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Per-eye search window; derived from the photo instead of a fixed template. */
interface EyeRoi {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  /** Optional hard stop at the midline so the two pupils cannot merge. */
  clipMinX?: number;
  clipMaxX?: number;
}

/**
 * Any locally decoded frame the analyser can draw from. Burst capture keeps
 * full-resolution off-screen canvases in memory so no lossy re-encoding is
 * introduced between the sensor frame and the pixel measurements.
 */
export type OcularFrameSource = HTMLImageElement | HTMLCanvasElement | ImageBitmap;

/** How the natural-resolution photo is mapped into the analysis frame. */
export type AnalysisFit = 'cover' | 'contain';

/** Mapping from the natural-resolution photo into the canonical frame. */
export interface AnalysisTransform {
  imgWidth: number;
  imgHeight: number;
  scale: number;
  offsetX: number;
  offsetY: number;
}

export interface EyeLandmarks {
  eye: EyeKey;
  /** Detected pupil centre (analysis-frame pixels). */
  pupil: ImagePoint | null;
  /** Detected Purkinje / corneal reflex (analysis-frame pixels). */
  reflex: ImagePoint | null;
  /** Detected upper eyelid margin used for MRD₁ (analysis-frame pixels). */
  upperLid: ImagePoint | null;
  pupilRadiusPx: number | null;
  /** Raw pupil-to-reflex distance in pixels (Euclidean, kept for display). */
  offsetPx: number | null;
  /**
   * Signed horizontal decentration in analysis pixels: `reflex.x - pupil.x`.
   * Positive means the reflex sits to the RIGHT of the pupil centre in the image.
   * The sign is what makes nasal-vs-temporal asymmetry clinically readable.
   */
  signedOffsetPx: number | null;
  /** HVID measured in pixels (null when the standard framing fallback is used). */
  hvidPx: number | null;
  hvidSource: 'detected' | 'standard';
  /** Share of the pupil disc that is hyper-saturated (0..1). */
  saturatedPupilRatio: number;
  /** Confidence of the automatic pupil detection (0..1). */
  pupilConfidence: number;
}

/**
 * Luminance distribution of the analysis frame (0..1 scale).
 *
 * Dark classroom cameras are common: the sensor exposes for the bright
 * blackboard/window, leaving the child's eye band underexposed. The analyser
 * normalizes that band before running the pupil/reflex detector, so a genuinely
 * usable photo is not rejected just because the exposure meter guessed wrong.
 */
export interface ExposureStats {
  mean: number;
  median: number;
  p05: number;
  p95: number;
  /** Brightest pixel; used to keep the corneal reflex white after a dark lift. */
  max: number;
  /** Share of pixels below 0.25 luminance. */
  darkRatio: number;
  isUnderexposed: boolean;
  isLowContrast: boolean;
  isOverexposed: boolean;
}

export interface OcularFrameAnalysis {
  landmarks: Record<EyeKey, EyeLandmarks>;
  /** Normalized Laplacian variance over the eye band (0..1 luminance scale). */
  sharpness: number;
  /** Normalized luminance standard deviation over the eye band. */
  contrast: number;
  isBlurred: boolean;
  hasGlare: boolean;
  /** Worst saturated share across both pupils. */
  glareRatio: number;
  /** Millimetres per analysis pixel, derived from the (detected or standard) HVID. */
  mmPerPx: number;
  transform: AnalysisTransform;
  /** Exposure of the frame actually fed into the landmark detector. */
  exposure: ExposureStats;
  /** Exposure of the source frame before local normalization. */
  exposureBefore: ExposureStats;
  /** True when local exposure normalization changed the analysis frame. */
  exposureEnhanced: boolean;
  /** Number of full-resolution frames fused into this result (1 for a single upload). */
  burstCount?: number;
}

export interface OcularRangeValidation {
  hirschbergMM: number;
  mrd1MM: number;
  issues: string[];
}

export interface NetHirschbergResult {
  /** Net inter-ocular asymmetry after removing the 0.5 mm physiological angle-kappa offset. */
  hirschbergAsymMm: number;
  /** Hirschberg_Prism_Diopters = Math.round(Hirschberg_Asym_mm * 15). */
  prismDiopters: number;
  odOffsetMm: number | null;
  osOffsetMm: number | null;
}

/* ------------------------------------------------------------------ *
 * Low-level pixel helpers
 * ------------------------------------------------------------------ */

const luminance = (r: number, g: number, b: number): number => (0.299 * r + 0.587 * g + 0.114 * b) / 255;

const buildLuminanceMap = (data: Uint8ClampedArray, width: number, height: number): Float32Array => {
  const map = new Float32Array(width * height);
  for (let i = 0, p = 0; i < data.length; i += 4, p += 1) {
    map[p] = luminance(data[i], data[i + 1], data[i + 2]);
  }
  return map;
};

/** Separable box blur used to suppress tiny specular highlights before detection. */
const boxBlur = (source: Float32Array, width: number, height: number, radius: number): Float32Array => {
  if (radius < 1) return source;
  const horizontal = new Float32Array(width * height);
  const output = new Float32Array(width * height);
  const window = radius * 2 + 1;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let sum = 0;
      let count = 0;
      for (let k = -radius; k <= radius; k += 1) {
        const xx = x + k;
        if (xx < 0 || xx >= width) continue;
        sum += source[y * width + xx];
        count += 1;
      }
      horizontal[y * width + x] = sum / count;
    }
  }

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let sum = 0;
      let count = 0;
      for (let k = -radius; k <= radius; k += 1) {
        const yy = y + k;
        if (yy < 0 || yy >= height) continue;
        sum += horizontal[yy * width + x];
        count += 1;
      }
      output[y * width + x] = sum / count;
    }
  }

  return output;
};

/**
 * Variance of the 4-neighbour Laplacian over the eye band.
 * A low value means the frame is blurred (camera shake or defocus).
 */
export const computeLaplacianVariance = (
  map: Float32Array,
  width: number,
  height: number,
  bounds?: FrameBounds,
): number => {
  const x0 = bounds?.x0 ?? EYE_ROI.OD.cx - EYE_ROI.OD.rx - 8;
  const x1 = bounds?.x1 ?? EYE_ROI.OS.cx + EYE_ROI.OS.rx + 8;
  const y0 = bounds?.y0 ?? EYE_ROI.OD.cy - EYE_ROI.OD.ry - 8;
  const y1 = bounds?.y1 ?? EYE_ROI.OD.cy + EYE_ROI.OD.ry + 8;

  let sum = 0;
  let sumSq = 0;
  let count = 0;

  for (let y = Math.max(1, y0); y <= Math.min(height - 2, y1); y += 1) {
    for (let x = Math.max(1, x0); x <= Math.min(width - 2, x1); x += 1) {
      const index = y * width + x;
      const lap = 4 * map[index] - map[index - 1] - map[index + 1] - map[index - width] - map[index + width];
      sum += lap;
      sumSq += lap * lap;
      count += 1;
    }
  }

  if (count === 0) return 0;
  const mean = sum / count;
  return Math.max(0, sumSq / count - mean * mean);
};

/** Normalized luminance standard deviation over the eye band (flat-frame guard). */
export const computeLuminanceStdDev = (
  map: Float32Array,
  width: number,
  height: number,
  bounds?: FrameBounds,
): number => {
  const x0 = bounds?.x0 ?? EYE_ROI.OD.cx - EYE_ROI.OD.rx - 8;
  const x1 = bounds?.x1 ?? EYE_ROI.OS.cx + EYE_ROI.OS.rx + 8;
  const y0 = bounds?.y0 ?? EYE_ROI.OD.cy - EYE_ROI.OD.ry - 8;
  const y1 = bounds?.y1 ?? EYE_ROI.OD.cy + EYE_ROI.OD.ry + 8;

  let sum = 0;
  let sumSq = 0;
  let count = 0;
  for (let y = Math.max(0, y0); y <= Math.min(height - 1, y1); y += 1) {
    for (let x = Math.max(0, x0); x <= Math.min(width - 1, x1); x += 1) {
      const value = map[y * width + x];
      sum += value;
      sumSq += value * value;
      count += 1;
    }
  }
  if (count === 0) return 0;
  const mean = sum / count;
  return Math.sqrt(Math.max(0, sumSq / count - mean * mean));
};

const insideEllipse = (x: number, y: number, roi: { cx: number; cy: number; rx: number; ry: number }): boolean => {
  const dx = (x - roi.cx) / roi.rx;
  const dy = (y - roi.cy) / roi.ry;
  return dx * dx + dy * dy <= 1;
};

const distance = (a: ImagePoint, b: ImagePoint): number => Math.hypot(a.x - b.x, a.y - b.y);

const median = (values: number[]): number | null => {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

interface DarkBlob {
  area: number;
  cx: number;
  cy: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  meanLum: number;
}

/**
 * Connected dark regions over the whole analysis frame. This is deliberately
 * cheap and coarse: it only proposes the left/right eye pair, then the precise
 * per-eye detector refines the pupil, reflex and lid inside each ROI.
 */
const findDarkBlobs = (
  map: Float32Array,
  width: number,
  height: number,
  threshold: number,
): DarkBlob[] => {
  const visited = new Uint8Array(width * height);
  const stack = new Int32Array(width * height);
  const blobs: DarkBlob[] = [];

  for (let start = 0; start < map.length; start += 1) {
    if (visited[start] || map[start] > threshold) continue;

    let top = 0;
    stack[top] = start;
    top += 1;
    visited[start] = 1;

    let area = 0;
    let sumX = 0;
    let sumY = 0;
    let sumLum = 0;
    let minX = width;
    let maxX = 0;
    let minY = height;
    let maxY = 0;

    while (top > 0) {
      top -= 1;
      const index = stack[top];
      const x = index % width;
      const y = (index - x) / width;
      const luminance = map[index];

      area += 1;
      sumX += x;
      sumY += y;
      sumLum += luminance;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;

      const nx0 = Math.max(0, x - 1);
      const nx1 = Math.min(width - 1, x + 1);
      const ny0 = Math.max(0, y - 1);
      const ny1 = Math.min(height - 1, y + 1);
      for (let ny = ny0; ny <= ny1; ny += 1) {
        for (let nx = nx0; nx <= nx1; nx += 1) {
          const neighbour = ny * width + nx;
          if (visited[neighbour] || map[neighbour] > threshold) continue;
          visited[neighbour] = 1;
          stack[top] = neighbour;
          top += 1;
        }
      }
    }

    blobs.push({
      area,
      cx: sumX / area,
      cy: sumY / area,
      minX,
      maxX,
      minY,
      maxY,
      meanLum: sumLum / area,
    });
  }

  return blobs;
};

/**
 * Finds the most plausible pair of pupils anywhere in the frame and derives a
 * per-eye search ROI from it. This removes the old dependency on the child
 * filling one exact template position: a face that is smaller, larger, lower or
 * slightly off-centre is still measured instead of falling into manual mode.
 */
const locateEyeRois = (
  map: Float32Array,
  width: number,
  height: number,
): Record<EyeKey, EyeRoi> | null => {
  let minLum = 1;
  let maxLum = 0;
  for (let index = 0; index < map.length; index += 3) {
    const value = map[index];
    if (value < minLum) minLum = value;
    if (value > maxLum) maxLum = value;
  }
  if (maxLum - minLum < 0.08) return null;

  const threshold = Math.min(0.42, Math.max(0.1, minLum + (maxLum - minLum) * 0.3));
  const candidates = findDarkBlobs(map, width, height, threshold)
    .filter((blob) => {
      const blobWidth = blob.maxX - blob.minX + 1;
      const blobHeight = blob.maxY - blob.minY + 1;
      const aspect = blobWidth / blobHeight;
      const fill = blob.area / (blobWidth * blobHeight);
      return blob.area >= 12
        && blob.area <= 6000
        && blobWidth >= 3
        && blobHeight >= 3
        && blobWidth <= 140
        && blobHeight <= 140
        && aspect >= 0.32
        && aspect <= 3.2
        && fill >= 0.3
        && blob.cy >= height * 0.05
        && blob.cy <= height * 0.82;
    })
    .sort((a, b) => b.area - a.area)
    .slice(0, 80);

  if (candidates.length < 2) return null;

  let bestA: DarkBlob | null = null;
  let bestB: DarkBlob | null = null;
  let bestScore = -Infinity;
  const maxDy = Math.max(18, height * 0.13);

  for (let i = 0; i < candidates.length; i += 1) {
    const a = candidates[i];
    const radiusA = Math.sqrt(a.area / Math.PI);
    for (let j = i + 1; j < candidates.length; j += 1) {
      const b = candidates[j];
      const radiusB = Math.sqrt(b.area / Math.PI);
      const dy = Math.abs(a.cy - b.cy);
      if (dy > maxDy) continue;

      const areaRatio = Math.max(a.area, b.area) / Math.min(a.area, b.area);
      if (areaRatio > 4) continue;

      const separation = Math.abs(a.cx - b.cx);
      const separationRatio = separation / (radiusA + radiusB);
      if (separationRatio < 1.25 || separationRatio > 10) continue;

      const meanRadius = (radiusA + radiusB) / 2;
      const darkness = 1 - Math.min(1, ((a.meanLum + b.meanLum) / 2) / Math.max(0.001, threshold));
      const fillA = a.area / ((a.maxX - a.minX + 1) * (a.maxY - a.minY + 1));
      const fillB = b.area / ((b.maxX - b.minX + 1) * (b.maxY - b.minY + 1));
      const roundness = (fillA + fillB) / 2;
      const areaScore = 1 - Math.min(1, Math.abs(Math.log(a.area / b.area)) / Math.log(4));
      const alignScore = 1 - dy / maxDy;
      const sepScore = 1 - Math.min(1, Math.abs(separationRatio - 4.2) / 5.8);
      const sizeScore = 1 - Math.min(1, Math.abs(meanRadius - 13) / 18);
      const midX = (a.cx + b.cx) / 2;
      const centerScore = 1 - Math.min(1, Math.abs(midX - width / 2) / (width / 2));
      const midY = (a.cy + b.cy) / 2;
      const yScore = midY <= height * 0.62
        ? 1
        : 1 - Math.min(1, (midY - height * 0.62) / (height * 0.38));

      const score = darkness * 2 + roundness + areaScore
        + alignScore * 1.4 + sepScore * 1.6 + sizeScore * 0.6
        + centerScore * 0.5 + yScore * 0.8;

      if (score > bestScore) {
        bestScore = score;
        bestA = a;
        bestB = b;
      }
    }
  }

  if (!bestA || !bestB) return null;

  const [left, right] = bestA.cx <= bestB.cx ? [bestA, bestB] : [bestB, bestA];
  const meanRadius = (
    Math.sqrt(left.area / Math.PI) + Math.sqrt(right.area / Math.PI)
  ) / 2;
  const rx = Math.round(Math.min(112, Math.max(56, meanRadius * 3.6)));
  const ry = Math.round(Math.min(68, Math.max(34, meanRadius * 2.2)));
  const midline = Math.round((left.cx + right.cx) / 2);

  return {
    OD: {
      cx: Math.round(left.cx),
      cy: Math.round(left.cy),
      rx,
      ry,
      clipMaxX: midline - 2,
    },
    OS: {
      cx: Math.round(right.cx),
      cy: Math.round(right.cy),
      rx,
      ry,
      clipMinX: midline + 2,
    },
  };
};

interface DarkComponent {
  area: number;
  cx: number;
  cy: number;
}

/**
 * 8-connected component of dark pixels that contains the darkest pixel of the
 * eye ROI. Isolating one component keeps eyelashes, brows and temple shadows
 * from dragging the pupil centroid off the true pupil.
 */
const collectDarkComponent = (
  map: Float32Array,
  width: number,
  height: number,
  roi: EyeRoi,
  threshold: number,
  seedX: number,
  seedY: number,
): DarkComponent => {
  const x0 = Math.max(0, roi.cx - roi.rx, roi.clipMinX ?? 0);
  const x1 = Math.min(width - 1, roi.cx + roi.rx, roi.clipMaxX ?? width - 1);
  const y0 = Math.max(0, roi.cy - roi.ry);
  const y1 = Math.min(height - 1, roi.cy + roi.ry);
  const localWidth = x1 - x0 + 1;
  const localHeight = y1 - y0 + 1;

  if (
    localWidth <= 0 || localHeight <= 0
    || seedX < x0 || seedX > x1 || seedY < y0 || seedY > y1
    || map[seedY * width + seedX] > threshold
  ) {
    return { area: 0, cx: seedX, cy: seedY };
  }

  const visited = new Uint8Array(localWidth * localHeight);
  const queue = new Int32Array(localWidth * localHeight);
  const start = (seedY - y0) * localWidth + (seedX - x0);
  visited[start] = 1;
  queue[0] = start;

  let head = 0;
  let tail = 1;
  let area = 0;
  let sumX = 0;
  let sumY = 0;
  let sumWeight = 0;

  while (head < tail) {
    const localIndex = queue[head];
    head += 1;
    const x = x0 + (localIndex % localWidth);
    const y = y0 + Math.floor(localIndex / localWidth);
    const luminance = map[y * width + x];
    const weight = Math.max(0.001, threshold - luminance);

    area += 1;
    sumX += x * weight;
    sumY += y * weight;
    sumWeight += weight;

    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        if (dx === 0 && dy === 0) continue;
        const nx = x + dx;
        const ny = y + dy;
        if (nx < x0 || nx > x1 || ny < y0 || ny > y1) continue;
        if (!insideEllipse(nx, ny, roi)) continue;
        const neighborLocal = (ny - y0) * localWidth + (nx - x0);
        if (visited[neighborLocal]) continue;
        if (map[ny * width + nx] > threshold) continue;
        visited[neighborLocal] = 1;
        queue[tail] = neighborLocal;
        tail += 1;
      }
    }
  }

  return area > 0
    ? { area, cx: sumX / sumWeight, cy: sumY / sumWeight }
    : { area: 0, cx: seedX, cy: seedY };
};

/**
 * Horizontal visible iris diameter, averaged over several rows through the
 * pupil. Each limbus edge is the strongest iris→sclera gradient, which is
 * immune to the small specular reflex sitting inside the iris.
 */
const measureHvid = (
  map: Float32Array,
  width: number,
  height: number,
  roi: { cx: number; cy: number; rx: number; ry: number },
  pupil: ImagePoint,
  pupilRadiusPx: number,
  minLum: number,
  maxLum: number,
): number | null => {
  const dynamicRange = maxLum - minLum;
  const minDistance = Math.max(6, pupilRadiusPx * 1.25);
  const maxDistance = Math.min(roi.rx * 1.02, 88);
  const samples: number[] = [];

  // Robust iris level: median of an annulus just outside the pupil edge.
  const irisSamples: number[] = [];
  for (const dy of [-2, 0, 2]) {
    const row = Math.round(pupil.y + dy);
    if (row < 1 || row >= height - 1) continue;
    for (const side of [-1, 1] as const) {
      for (let d = pupilRadiusPx * 1.3; d <= pupilRadiusPx * 1.7; d += 1) {
        const x = Math.round(pupil.x + side * d);
        if (x < 1 || x >= width - 1) continue;
        if (!insideEllipse(x, row, roi)) continue;
        irisSamples.push(map[row * width + x]);
      }
    }
  }
  const irisLevel = median(irisSamples) ?? minLum + dynamicRange * 0.35;
  const scleraLevel = Math.max(irisLevel + 0.05, maxLum);
  const edgeMidpoint = (irisLevel + scleraLevel) / 2;

  const findLimbus = (row: number, step: 1 | -1): number | null => {
    let previous = map[row * width + Math.round(pupil.x + step * minDistance)];
    for (let dist = minDistance + 1; dist <= maxDistance; dist += 1) {
      const x = Math.round(pupil.x + step * dist);
      if (x < 1 || x >= width - 1) break;
      const value = map[row * width + x];
      if (value >= edgeMidpoint && previous < edgeMidpoint) {
        const next1 = map[row * width + x + step];
        const next2 = map[row * width + x + step * 2];
        if (next1 >= edgeMidpoint && next2 >= edgeMidpoint) {
          // Sub-pixel linear interpolation across the blurred limbus step.
          const t = (edgeMidpoint - previous) / Math.max(1e-6, value - previous);
          return x - step + t * step;
        }
      }
      previous = value;
    }
    return null;
  };

  for (const dy of [0, -2, 2, -4, 4]) {
    const row = Math.round(pupil.y + dy);
    if (row < 1 || row >= height - 1) continue;
    const leftEdge = findLimbus(row, -1);
    const rightEdge = findLimbus(row, 1);
    if (leftEdge === null || rightEdge === null) continue;
    const measured = rightEdge - leftEdge;
    if (
      measured >= Math.max(24, pupilRadiusPx * 1.8)
      && measured <= Math.min(170, roi.rx * 2 * 0.98)
    ) {
      samples.push(measured);
    }
  }

  return median(samples);
};

/**
 * Purkinje (corneal light reflex) localization.
 * The search is constrained to the iris disc so eyelid/sclera highlights can
 * never be mistaken for the reflex, and the winning blob is refined with a
 * luminance-weighted centroid for sub-pixel Hirschberg stability.
 */
const findCornealReflex = (
  map: Float32Array,
  data: Uint8ClampedArray,
  width: number,
  height: number,
  roi: { cx: number; cy: number; rx: number; ry: number },
  pupil: ImagePoint,
  pupilRadiusPx: number,
  hvidPx: number | null,
  minLum: number,
  maxLum: number,
): ImagePoint | null => {
  const dynamicRange = maxLum - minLum;
  if (dynamicRange < 0.1) return null;

  const irisRadius = Math.min(
    roi.rx * 0.95,
    Math.max((hvidPx ?? pupilRadiusPx * 2.4) / 2, pupilRadiusPx * 1.05),
  );
  // A 3 mm Hirschberg deviation is ≈ 24 analysis px; capping the search keeps
  // sclera / limbus highlights out of the candidate set even for large pupils.
  const searchRadius = Math.max(6, Math.min(irisRadius * 0.92, 34));
  const searchRadiusSq = searchRadius * searchRadius;
  const minSpecular = minLum + dynamicRange * 0.62;

  let peakScore = -Infinity;
  let peakX = pupil.x;
  let peakY = pupil.y;
  let peakLum = 0;

  for (let y = Math.max(0, Math.floor(pupil.y - searchRadius)); y <= Math.min(height - 1, Math.ceil(pupil.y + searchRadius)); y += 1) {
    for (let x = Math.max(0, Math.floor(pupil.x - searchRadius)); x <= Math.min(width - 1, Math.ceil(pupil.x + searchRadius)); x += 1) {
      const dx = x - pupil.x;
      const dy = y - pupil.y;
      const distanceSq = dx * dx + dy * dy;
      if (distanceSq > searchRadiusSq) continue;

      const luminance = map[y * width + x];
      if (luminance < minSpecular) continue;

      const index = (y * width + x) * 4;
      const whiteness = Math.min(data[index], data[index + 1], data[index + 2]) / 255;
      if (whiteness < 0.56) continue;

      // Prefer the brightest, whitest pixel and only gently penalise distance
      // so a physiologic kappa offset is not pulled back to the pupil centre.
      const score = luminance + whiteness * 0.08 - (distanceSq / searchRadiusSq) * 0.03;
      if (score > peakScore) {
        peakScore = score;
        peakX = x;
        peakY = y;
        peakLum = luminance;
      }
    }
  }

  if (!Number.isFinite(peakScore)) return null;

  const refineThreshold = Math.max(minLum + dynamicRange * 0.6, peakLum * 0.72);
  let sumWeight = 0;
  let sumX = 0;
  let sumY = 0;
  const refineRadius = 4;

  for (let y = Math.max(0, peakY - refineRadius); y <= Math.min(height - 1, peakY + refineRadius); y += 1) {
    for (let x = Math.max(0, peakX - refineRadius); x <= Math.min(width - 1, peakX + refineRadius); x += 1) {
      if (Math.hypot(x - peakX, y - peakY) > refineRadius + 0.5) continue;
      const luminance = map[y * width + x];
      if (luminance < refineThreshold) continue;
      const weight = (luminance - refineThreshold + 0.02) ** 2;
      sumWeight += weight;
      sumX += x * weight;
      sumY += y * weight;
    }
  }

  return sumWeight > 0
    ? { x: sumX / sumWeight, y: sumY / sumWeight }
    : { x: peakX, y: peakY };
};


/* ------------------------------------------------------------------ *
 * Per-eye landmark detection
 * ------------------------------------------------------------------ */

const detectEyeLandmarks = (
  blurred: Float32Array,
  raw: Float32Array,
  data: Uint8ClampedArray,
  width: number,
  height: number,
  eye: EyeKey,
  roiOverride?: EyeRoi,
): EyeLandmarks => {
  const roi: EyeRoi = roiOverride ?? EYE_ROI[eye];

  // --- Luminance extrema and the darkest-pixel seed -----------------------
  let minLum = 1;
  let maxLum = 0;
  let seedX: number = roi.cx;
  let seedY: number = roi.cy;

  for (let y = Math.max(0, roi.cy - roi.ry); y <= Math.min(height - 1, roi.cy + roi.ry); y += 1) {
    for (
      let x = Math.max(0, roi.cx - roi.rx, roi.clipMinX ?? 0);
      x <= Math.min(width - 1, roi.cx + roi.rx, roi.clipMaxX ?? width - 1);
      x += 1
    ) {
      if (!insideEllipse(x, y, roi)) continue;
      const value = blurred[y * width + x];
      if (value < minLum) {
        minLum = value;
        seedX = x;
        seedY = y;
      }
      if (value > maxLum) maxLum = value;
    }
  }

  const dynamicRange = maxLum - minLum;

  // --- Pupil: one connected dark component containing the darkest pixel ---
  const darkThreshold = minLum + dynamicRange * 0.2;
  const component = collectDarkComponent(blurred, width, height, roi, darkThreshold, seedX, seedY);
  const pupilDetected = dynamicRange >= 0.06 && component.area >= 14 && component.area <= 6000;
  const pupil: ImagePoint | null = pupilDetected
    ? { x: component.cx, y: component.cy }
    : null;
  const pupilRadiusPx = pupilDetected
    ? Math.min(60, Math.max(3, Math.sqrt(component.area / Math.PI)))
    : null;

  // --- HVID first: it bounds the iris disc used for reflex localization ---
  const hvidPx = pupilDetected && pupil && pupilRadiusPx
    ? measureHvid(blurred, width, height, roi, pupil, pupilRadiusPx, minLum, maxLum)
    : null;

  // --- Corneal reflex (Purkinje): brightest specular blob inside the iris --
  const reflex = pupilDetected && pupil && pupilRadiusPx
    ? findCornealReflex(raw, data, width, height, roi, pupil, pupilRadiusPx, hvidPx, minLum, maxLum)
    : null;

  // --- Specular glare inside the pupil disc -------------------------------
  let pupilPixels = 0;
  let saturatedPixels = 0;
  if (pupil && pupilRadiusPx) {
    const radius = pupilRadiusPx * 1.15;
    const radiusSq = radius * radius;
    for (let y = Math.max(0, Math.floor(pupil.y - radius)); y <= Math.min(height - 1, Math.ceil(pupil.y + radius)); y += 1) {
      for (let x = Math.max(0, Math.floor(pupil.x - radius)); x <= Math.min(width - 1, Math.ceil(pupil.x + radius)); x += 1) {
        const dx = x - pupil.x;
        const dy = y - pupil.y;
        if (dx * dx + dy * dy > radiusSq) continue;
        pupilPixels += 1;
        const index = (y * width + x) * 4;
        if (data[index] > SATURATION_THRESHOLD && data[index + 1] > SATURATION_THRESHOLD && data[index + 2] > SATURATION_THRESHOLD) {
          saturatedPixels += 1;
        }
      }
    }
  }
  const saturatedPupilRatio = pupilPixels > 0 ? saturatedPixels / pupilPixels : 0;

  // --- Upper lid margin for MRD₁ ------------------------------------------
  let upperLid: ImagePoint | null = null;
  if (pupilDetected && pupil && pupilRadiusPx) {
    const start = Math.max(1, Math.round(pupil.y - pupilRadiusPx * 3.4));
    const end = Math.min(height - 2, Math.round(pupil.y - pupilRadiusPx * 0.35));
    const columns = [-2, -1, 0, 1, 2]
      .map((offset) => Math.round(pupil.x) + offset)
      .filter((x) => x >= 1 && x < width - 1);
    let bestGradient = 0;
    let bestY = -1;
    for (let y = start; y <= end; y += 1) {
      let gradient = 0;
      for (const x of columns) {
        gradient += Math.abs(blurred[(y + 1) * width + x] - blurred[(y - 1) * width + x]);
      }
      if (columns.length > 0) gradient /= columns.length;
      if (gradient > bestGradient) {
        bestGradient = gradient;
        bestY = y;
      }
    }
    if (bestY > 0 && bestGradient >= 0.016) {
      upperLid = { x: pupil.x, y: bestY };
    }
  }

  const offsetPx = pupil && reflex ? distance(pupil, reflex) : null;
  const signedOffsetPx = pupil && reflex ? reflex.x - pupil.x : null;

  return {
    eye,
    pupil,
    reflex,
    upperLid,
    pupilRadiusPx,
    offsetPx,
    signedOffsetPx,
    hvidPx,
    hvidSource: hvidPx ? 'detected' : 'standard',
    saturatedPupilRatio,
    pupilConfidence: pupilDetected ? Math.min(1, component.area / 220) : 0,
  };
};

/* ------------------------------------------------------------------ *
 * Frame analysis
 * ------------------------------------------------------------------ */

/**
 * Draws the photo into the canonical analysis frame and returns the mapping used.
 *
 * The frame uses a "cover" fit: the photo is scaled until it fully covers the
 * 600×300 analysis frame and the overflow is cropped around the centre. This keeps
 * the eye band filled for both portrait and landscape framing instead of leaving
 * tiny black letterbox bars that would destroy the sharpness and glare metrics.
 */
export const buildAnalysisFrame = (image: OcularFrameSource, fit: AnalysisFit = 'cover'): {
  canvas: HTMLCanvasElement;
  transform: AnalysisTransform;
} => {
  const canvas = document.createElement('canvas');
  canvas.width = ANALYSIS_WIDTH;
  canvas.height = ANALYSIS_HEIGHT;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('تعذر تجهيز إطار التحليل للصورة.');
  }

  const imgWidth = (image instanceof HTMLImageElement
    ? image.naturalWidth || image.width
    : image.width) || ANALYSIS_WIDTH;
  const imgHeight = (image instanceof HTMLImageElement
    ? image.naturalHeight || image.height
    : image.height) || ANALYSIS_HEIGHT;
  const scale = fit === 'contain'
    ? Math.min(ANALYSIS_WIDTH / imgWidth, ANALYSIS_HEIGHT / imgHeight)
    : Math.max(ANALYSIS_WIDTH / imgWidth, ANALYSIS_HEIGHT / imgHeight);
  const drawWidth = imgWidth * scale;
  const drawHeight = imgHeight * scale;
  const offsetX = (ANALYSIS_WIDTH - drawWidth) / 2;
  const offsetY = (ANALYSIS_HEIGHT - drawHeight) / 2;

  // Full-sensor frames are downsampled into the canonical 600×300 analysis
  // frame. High-quality smoothing preserves sub-pixel limbus/reflex edges.
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  // Neutral mid-grey, not black: a contained portrait leaves side bars, and
  // pure black bars were being detected as giant dark "pupils".
  ctx.fillStyle = '#7f7f7f';
  ctx.fillRect(0, 0, ANALYSIS_WIDTH, ANALYSIS_HEIGHT);
  ctx.drawImage(image, offsetX, offsetY, drawWidth, drawHeight);

  return {
    canvas,
    transform: { imgWidth, imgHeight, scale, offsetX, offsetY },
  };
};

/* ------------------------------------------------------------------ *
 * Exposure normalization (dark classroom cameras)
 * ------------------------------------------------------------------ */

const percentileFromHistogram = (histogram: Uint32Array, total: number, ratio: number): number => {
  if (total <= 0) return 0;
  const target = total * ratio;
  let accumulated = 0;
  for (let index = 0; index < histogram.length; index += 1) {
    accumulated += histogram[index];
    if (accumulated >= target) return index / 255;
  }
  return 1;
};

/**
 * Measures the luminance distribution inside a rectangle of RGBA pixels.
 * `bounds` lets a contained portrait exclude the neutral letterbox bars.
 */
export const computeExposureStats = (
  data: Uint8ClampedArray,
  width: number,
  height: number,
  bounds?: FrameBounds,
): ExposureStats => {
  const x0 = Math.max(0, Math.floor(bounds?.x0 ?? 0));
  const x1 = Math.min(width - 1, Math.ceil(bounds?.x1 ?? width - 1));
  const y0 = Math.max(0, Math.floor(bounds?.y0 ?? 0));
  const y1 = Math.min(height - 1, Math.ceil(bounds?.y1 ?? height - 1));

  const histogram = new Uint32Array(256);
  let count = 0;
  let sum = 0;
  let darkPixels = 0;
  let max = 0;

  for (let y = y0; y <= y1; y += 1) {
    for (let x = x0; x <= x1; x += 1) {
      const index = (y * width + x) * 4;
      const luma = Math.round(
        0.299 * data[index] + 0.587 * data[index + 1] + 0.114 * data[index + 2],
      );
      histogram[luma] += 1;
      count += 1;
      sum += luma;
      if (luma < 64) darkPixels += 1;
      if (luma > max) max = luma;
    }
  }

  if (count === 0) {
    return {
      mean: 0,
      median: 0,
      p05: 0,
      p95: 0,
      max: 0,
      darkRatio: 1,
      isUnderexposed: true,
      isLowContrast: true,
      isOverexposed: false,
    };
  }

  const mean = sum / (count * 255);
  const median = percentileFromHistogram(histogram, count, 0.5);
  const p05 = percentileFromHistogram(histogram, count, 0.05);
  const p95 = percentileFromHistogram(histogram, count, 0.95);

  return {
    mean,
    median,
    p05,
    p95,
    max: max / 255,
    darkRatio: darkPixels / count,
    isUnderexposed: mean < 0.42 || median < 0.44,
    isLowContrast: p95 - p05 < 0.26,
    isOverexposed: p95 > 0.985 && mean > 0.78,
  };
};

interface ExposureNormalization {
  before: ExposureStats;
  after: ExposureStats;
  applied: boolean;
  gamma: number;
}

/**
 * Applies a monotonic levels + gamma lift to underexposed pixels.
 *
 * Why not histogram equalization: the pupil is intentionally the darkest region
 * and the corneal reflex the brightest. Equalization flattens both, while a
 * monotonic LUT keeps their relative positions intact — exactly what the
 * Hirschberg geometry depends on. The white-point stretch matters because a
 * dark sensor can render a genuine Purkinje reflex at 45/255; gamma alone can
 * never push that above the detector's whiteness gate.
 */
export const normalizeExposureInPlace = (
  data: Uint8ClampedArray,
  width: number,
  height: number,
  bounds?: FrameBounds,
  options: { force?: boolean; targetMedian?: number } = {},
): ExposureNormalization => {
  const before = computeExposureStats(data, width, height, bounds);
  const targetMedian = Math.min(0.72, Math.max(0.46, options.targetMedian ?? 0.54));

  if (!options.force && !before.isUnderexposed) {
    return { before, after: before, applied: false, gamma: 1 };
  }

  // A fully black frame (lens covered or a dead camera) cannot be recovered;
  // report no enhancement so the UI keeps the "still too dark" warning only.
  if (before.max < 0.01) {
    return { before, after: before, applied: false, gamma: 1 };
  }

  // No black-point clipping: the brown iris must stay clearly brighter than the
  // pupil, otherwise the connected-component detector merges iris + pupil into
  // one oversized disc and HVID/reflex geometry collapses. A white-point stretch
  // plus gamma preserves that ordering.
  const whitePoint = Math.min(1, Math.max(0.22, before.p95 * 1.1, before.max * 1.06));

  // Solve the gamma that brings the stretched median onto the target. A scene
  // whose levels stretch already landed near the target keeps gamma at 1.
  const normalizedMedian = Math.min(
    0.95,
    Math.max(0.02, (before.median || before.mean) / whitePoint),
  );
  let gamma = normalizedMedian < targetMedian
    ? Math.log(normalizedMedian) / Math.log(targetMedian)
    : 1;
  if (!Number.isFinite(gamma)) gamma = 1;
  gamma = Math.max(1, Math.min(2.4, gamma));

  const lut = new Uint8ClampedArray(256);
  for (let value = 0; value < 256; value += 1) {
    const normalized = Math.min(1, Math.max(0, (value / 255) / whitePoint));
    lut[value] = Math.round(255 * Math.pow(normalized, 1 / gamma));
  }

  for (let index = 0; index < data.length; index += 4) {
    data[index] = lut[data[index]];
    data[index + 1] = lut[data[index + 1]];
    data[index + 2] = lut[data[index + 2]];
  }

  const after = computeExposureStats(data, width, height, bounds);
  return { before, after, applied: true, gamma };
};

export interface FrameEnhancement {
  /** Full-resolution (capped) canvas with the same geometry as the source. */
  canvas: HTMLCanvasElement;
  applied: boolean;
  gamma: number;
  before: ExposureStats;
  after: ExposureStats;
}

/**
 * Produces a display/storage copy of a captured frame with the eye band lifted
 * out of underexposure. Applied once, before preview and JPEG compression, so
 * the saved diagnostic photo is the same image the examiner reviewed.
 */
export const enhanceLowLightFrame = (
  source: OcularFrameSource,
  maxDimension = 1920,
): FrameEnhancement => {
  const sourceWidth = source instanceof HTMLImageElement
    ? source.naturalWidth || source.width
    : source.width;
  const sourceHeight = source instanceof HTMLImageElement
    ? source.naturalHeight || source.height
    : source.height;

  const scale = Math.min(1, maxDimension / Math.max(1, sourceWidth, sourceHeight));
  const width = Math.max(1, Math.round(sourceWidth * scale));
  const height = Math.max(1, Math.round(sourceHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { alpha: false, willReadFrequently: true });
  if (!context) {
    const empty = computeExposureStats(new Uint8ClampedArray(0), 1, 1);
    return { canvas, applied: false, gamma: 1, before: empty, after: empty };
  }

  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.drawImage(source, 0, 0, width, height);
  const imageData = context.getImageData(0, 0, width, height);
  const normalization = normalizeExposureInPlace(imageData.data, width, height);

  if (normalization.applied) {
    context.putImageData(imageData, 0, 0);
  }

  return {
    canvas,
    applied: normalization.applied,
    gamma: normalization.gamma,
    before: normalization.before,
    after: normalization.after,
  };
};

/**
 * Ranks two landmark sets so the better eye pair wins without user input.
 * Reflexes are weighted highest because they are the hardest landmark to
 * hallucinate and they directly drive the Hirschberg measurement.
 */
const scoreEyePair = (pair: Record<EyeKey, EyeLandmarks>): number => {
  let score = 0;
  for (const eye of ['OD', 'OS'] as EyeKey[]) {
    const landmarks = pair[eye];
    if (landmarks.pupil) score += 2;
    if (landmarks.reflex) score += 3;
    if (landmarks.hvidPx) score += 2;
    if (landmarks.upperLid) score += 1;
    score += landmarks.pupilConfidence ?? 0;
  }
  if (pair.OD.pupil && pair.OS.pupil) {
    const dy = Math.abs(pair.OD.pupil.y - pair.OS.pupil.y);
    if (dy < 24) score += 2;
    const separation = Math.abs(pair.OS.pupil.x - pair.OD.pupil.x);
    if (separation > 20 && separation < 480) score += 1;
    if (pair.OD.reflex && pair.OS.reflex) {
      const odOffset = Math.hypot(
        pair.OD.reflex.x - pair.OD.pupil.x,
        pair.OD.reflex.y - pair.OD.pupil.y,
      );
      const osOffset = Math.hypot(
        pair.OS.reflex.x - pair.OS.pupil.x,
        pair.OS.reflex.y - pair.OS.pupil.y,
      );
      if (odOffset < 40 && osOffset < 40) score += 2;
    }
  }
  return score;
};

/**
 * Full client-side analysis of a captured/uploaded eye photo:
 * sharpness gate, glare gate, per-eye landmarks and the HVID scale factor.
 */
export const analyzeOcularFrame = (
  image: OcularFrameSource,
  options: { fit?: AnalysisFit } = {},
): OcularFrameAnalysis => {
  const { canvas, transform } = buildAnalysisFrame(image, options.fit ?? 'cover');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('تعذر قراءة الصورة للتحليل.');
  const imageData = ctx.getImageData(0, 0, ANALYSIS_WIDTH, ANALYSIS_HEIGHT);
  const sourceData = new Uint8ClampedArray(imageData.data);

  // A contained portrait has neutral bars around the photo. Exclude them from
  // the exposure statistics so they cannot hide a genuinely dark eye band.
  const drawnX0 = Math.max(0, Math.floor(transform.offsetX));
  const drawnY0 = Math.max(0, Math.floor(transform.offsetY));
  const drawnX1 = Math.min(ANALYSIS_WIDTH - 1, Math.ceil(transform.offsetX + transform.imgWidth * transform.scale));
  const drawnY1 = Math.min(ANALYSIS_HEIGHT - 1, Math.ceil(transform.offsetY + transform.imgHeight * transform.scale));
  const exposureBounds: FrameBounds | undefined = drawnX1 > drawnX0 && drawnY1 > drawnY0
    ? { x0: drawnX0, y0: drawnY0, x1: drawnX1, y1: drawnY1 }
    : undefined;

  // Automatic exposure compensation of the analysis frame. This runs on the
  // downscaled 600×300 copy, so it is cheap enough even on a low-end phone and
  // never changes the stored photo geometry.
  const exposureResult = normalizeExposureInPlace(
    imageData.data,
    ANALYSIS_WIDTH,
    ANALYSIS_HEIGHT,
    exposureBounds,
  );

  const detectPair = (
    rawMap: Float32Array,
    blurredMap: Float32Array,
    pixels: Uint8ClampedArray,
  ): Record<EyeKey, EyeLandmarks> => {
    // The old fixed ROIs assumed the eyes landed on one exact template. Locate a
    // plausible pupil pair first, then let the precise detector refine it; the
    // template pair stays as a safe fallback when the photo has no clear pair.
    const located = locateEyeRois(blurredMap, ANALYSIS_WIDTH, ANALYSIS_HEIGHT);
    const fixedLandmarks = {
      OD: detectEyeLandmarks(blurredMap, rawMap, pixels, ANALYSIS_WIDTH, ANALYSIS_HEIGHT, 'OD'),
      OS: detectEyeLandmarks(blurredMap, rawMap, pixels, ANALYSIS_WIDTH, ANALYSIS_HEIGHT, 'OS'),
    };
    const dynamicLandmarks = located
      ? {
          OD: detectEyeLandmarks(blurredMap, rawMap, pixels, ANALYSIS_WIDTH, ANALYSIS_HEIGHT, 'OD', located.OD),
          OS: detectEyeLandmarks(blurredMap, rawMap, pixels, ANALYSIS_WIDTH, ANALYSIS_HEIGHT, 'OS', located.OS),
        }
      : null;

    const dynamicIsCoherent = Boolean(dynamicLandmarks && located
      && (!dynamicLandmarks.OD.pupil
        || Math.hypot(dynamicLandmarks.OD.pupil.x - located.OD.cx, dynamicLandmarks.OD.pupil.y - located.OD.cy) <= 26)
      && (!dynamicLandmarks.OS.pupil
        || Math.hypot(dynamicLandmarks.OS.pupil.x - located.OS.cx, dynamicLandmarks.OS.pupil.y - located.OS.cy) <= 26));

    return dynamicLandmarks && dynamicIsCoherent
      && scoreEyePair(dynamicLandmarks) >= scoreEyePair(fixedLandmarks)
      ? dynamicLandmarks
      : fixedLandmarks;
  };

  let raw = buildLuminanceMap(imageData.data, ANALYSIS_WIDTH, ANALYSIS_HEIGHT);
  let blurred = boxBlur(raw, ANALYSIS_WIDTH, ANALYSIS_HEIGHT, 2);
  let pixelsUsed = imageData.data;
  let landmarks = detectPair(raw, blurred, pixelsUsed);
  let exposure = exposureResult.after;
  let exposureEnhanced = exposureResult.applied;

  // Very dark frames can still hide the pupil after the first lift. Retry once
  // with a stronger, contrast-targeted normalization, but only accept the retry
  // when it gives a strictly better eye pair. This prevents noise amplification
  // from fabricating landmarks.
  const missingEye = !landmarks.OD.pupil || !landmarks.OS.pupil;
  if (missingEye && exposureResult.before.isUnderexposed) {
    const strongData = new Uint8ClampedArray(sourceData);
    const strong = normalizeExposureInPlace(
      strongData,
      ANALYSIS_WIDTH,
      ANALYSIS_HEIGHT,
      exposureBounds,
      { force: true, targetMedian: 0.62 },
    );
    const strongRaw = buildLuminanceMap(strongData, ANALYSIS_WIDTH, ANALYSIS_HEIGHT);
    const strongBlurred = boxBlur(strongRaw, ANALYSIS_WIDTH, ANALYSIS_HEIGHT, 2);
    const strongLandmarks = detectPair(strongRaw, strongBlurred, strongData);
    if (scoreEyePair(strongLandmarks) > scoreEyePair(landmarks)) {
      landmarks = strongLandmarks;
      raw = strongRaw;
      blurred = strongBlurred;
      pixelsUsed = strongData;
      exposure = strong.after;
      exposureEnhanced = true;
    }
  }

  // Measure sharpness/contrast around the eyes that were actually found, not a
  // generic template band. A close-up and a wide classroom portrait then share
  // the same quality semantics.
  const pupils = [landmarks.OD.pupil, landmarks.OS.pupil]
    .filter((point): point is ImagePoint => Boolean(point));
  const eyeBounds: FrameBounds | undefined = pupils.length > 0
    ? {
        x0: Math.max(0, Math.floor(Math.min(...pupils.map((point) => point.x)) - 70)),
        x1: Math.min(ANALYSIS_WIDTH - 1, Math.ceil(Math.max(...pupils.map((point) => point.x)) + 70)),
        y0: Math.max(0, Math.floor(Math.min(...pupils.map((point) => point.y)) - 55)),
        y1: Math.min(ANALYSIS_HEIGHT - 1, Math.ceil(Math.max(...pupils.map((point) => point.y)) + 55)),
      }
    : undefined;

  // Sharpness is measured on the *unblurred* luminance map: the 5×5 box blur used
  // for landmark detection destroys the high-frequency detail that actually encodes
  // motion blur, so scoring the blurred map made every classroom photo look soft.
  const sharpness = computeLaplacianVariance(raw, ANALYSIS_WIDTH, ANALYSIS_HEIGHT, eyeBounds);
  const contrast = computeLuminanceStdDev(blurred, ANALYSIS_WIDTH, ANALYSIS_HEIGHT, eyeBounds);

  const glareRatio = Math.max(landmarks.OD.saturatedPupilRatio, landmarks.OS.saturatedPupilRatio);

  // HVID scale: use the measured iris diameter when both eyes agree, otherwise
  // fall back to the canonical framing reference so the workflow never stalls.
  const detected = [landmarks.OD.hvidPx, landmarks.OS.hvidPx].filter((v): v is number => typeof v === 'number');
  let hvidReference: number | null = null;
  if (detected.length === 2) {
    const [a, b] = detected;
    if (Math.abs(a - b) <= Math.max(12, a * 0.25)) hvidReference = (a + b) / 2;
  } else if (detected.length === 1) {
    hvidReference = detected[0];
  }
  const hvidPx = hvidReference ?? FALLBACK_HVID_PX;

  if (hvidReference) {
    landmarks.OD.hvidPx = hvidReference;
    landmarks.OS.hvidPx = hvidReference;
    landmarks.OD.hvidSource = 'detected';
    landmarks.OS.hvidSource = 'detected';
  }

  const isBlurred = sharpness < LAPLACIAN_VARIANCE_MIN || contrast < CONTRAST_STD_MIN;
  const hasGlare = glareRatio > GLARE_SPAN_THRESHOLD;

  return {
    landmarks,
    sharpness,
    contrast,
    isBlurred,
    hasGlare,
    glareRatio,
    exposure,
    exposureBefore: exposureResult.before,
    exposureEnhanced,
    mmPerPx: STANDARD_PEDIATRIC_HVID_MM / hvidPx,
    transform,
    burstCount: 1,
  };
};

/* ------------------------------------------------------------------ *
 * Multi-frame spatial fusion
 * ------------------------------------------------------------------ */

const medianPoint = (points: ImagePoint[]): ImagePoint | null => {
  if (points.length === 0) return null;
  const x = median(points.map((point) => point.x));
  const y = median(points.map((point) => point.y));
  return x === null || y === null ? null : { x, y };
};

const mergeExposureStats = (values: ExposureStats[]): ExposureStats => {
  if (values.length === 0) {
    return {
      mean: 0,
      median: 0,
      p05: 0,
      p95: 0,
      max: 0,
      darkRatio: 1,
      isUnderexposed: true,
      isLowContrast: true,
      isOverexposed: false,
    };
  }
  const numericMedian = (pick: (value: ExposureStats) => number): number =>
    median(values.map(pick)) ?? 0;
  return {
    mean: numericMedian((value) => value.mean),
    median: numericMedian((value) => value.median),
    p05: numericMedian((value) => value.p05),
    p95: numericMedian((value) => value.p95),
    max: numericMedian((value) => value.max),
    darkRatio: numericMedian((value) => value.darkRatio),
    isUnderexposed: values.some((value) => value.isUnderexposed),
    isLowContrast: values.some((value) => value.isLowContrast),
    isOverexposed: values.some((value) => value.isOverexposed),
  };
};

/**
 * Fuses a short full-resolution burst into one robust measurement.
 *
 * Pupil centre, corneal reflex, upper-lid margin, pupil radius and HVID are the
 * per-coordinate median of the individual frames. Because hand tremor shifts
 * each frame by a different sub-pixel amount, the median cancels transient
 * jitter instead of averaging it into the final Hirschberg/MRD₁ geometry.
 * Quality booleans are recomputed from the median metrics so one bad frame
 * cannot silently open or close the gate.
 */
export const mergeOcularAnalyses = (frames: OcularFrameAnalysis[]): OcularFrameAnalysis => {
  if (frames.length === 0) {
    throw new Error('تعذر دمج الإطارات: لا توجد إطارات صالحة.');
  }
  if (frames.length === 1) {
    return { ...frames[0], burstCount: frames[0].burstCount ?? 1 };
  }

  const numericMedian = (values: number[]): number | null => median(values);

  const detectedHvidValues = frames
    .flatMap((frame) => [frame.landmarks.OD.hvidPx, frame.landmarks.OS.hvidPx])
    .filter((value): value is number => value !== null);
  const hvidReference = numericMedian(detectedHvidValues);
  const hvidPx = hvidReference ?? FALLBACK_HVID_PX;

  const mergeEye = (eye: EyeKey): EyeLandmarks => {
    const eyeFrames = frames.map((frame) => frame.landmarks[eye]);
    const pupils = eyeFrames
      .map((landmarks) => landmarks.pupil)
      .filter((point): point is ImagePoint => point !== null);
    const reflexes = eyeFrames
      .map((landmarks) => landmarks.reflex)
      .filter((point): point is ImagePoint => point !== null);
    const lids = eyeFrames
      .map((landmarks) => landmarks.upperLid)
      .filter((point): point is ImagePoint => point !== null);

    const pupil = medianPoint(pupils);
    const reflex = medianPoint(reflexes);
    const upperLid = medianPoint(lids);
    const pupilRadiusPx = numericMedian(eyeFrames
      .map((landmarks) => landmarks.pupilRadiusPx)
      .filter((value): value is number => value !== null));
    const signedOffsetPx = pupil && reflex ? reflex.x - pupil.x : null;

    return {
      eye,
      pupil,
      reflex,
      upperLid,
      pupilRadiusPx,
      offsetPx: pupil && reflex ? distance(pupil, reflex) : null,
      signedOffsetPx,
      hvidPx: hvidReference,
      hvidSource: hvidReference === null ? 'standard' : 'detected',
      saturatedPupilRatio: numericMedian(eyeFrames.map((landmarks) => landmarks.saturatedPupilRatio)) ?? 0,
      pupilConfidence: numericMedian(eyeFrames.map((landmarks) => landmarks.pupilConfidence)) ?? 0,
    };
  };

  const landmarks = { OD: mergeEye('OD'), OS: mergeEye('OS') };
  const sharpness = numericMedian(frames.map((frame) => frame.sharpness)) ?? 0;
  const contrast = numericMedian(frames.map((frame) => frame.contrast)) ?? 0;
  const glareRatio = Math.max(landmarks.OD.saturatedPupilRatio, landmarks.OS.saturatedPupilRatio);

  return {
    landmarks,
    sharpness,
    contrast,
    isBlurred: sharpness < LAPLACIAN_VARIANCE_MIN || contrast < CONTRAST_STD_MIN,
    hasGlare: glareRatio > GLARE_SPAN_THRESHOLD,
    glareRatio,
    exposure: mergeExposureStats(frames.map((frame) => frame.exposure)),
    exposureBefore: mergeExposureStats(frames.map((frame) => frame.exposureBefore)),
    exposureEnhanced: frames.some((frame) => frame.exposureEnhanced),
    mmPerPx: STANDARD_PEDIATRIC_HVID_MM / hvidPx,
    transform: frames[0].transform,
    burstCount: frames.length,
  };
};

/** Convenience wrapper: analyse every source and fuse the whole burst. */
export const analyzeOcularBurst = (frames: OcularFrameSource[]): OcularFrameAnalysis =>
  mergeOcularAnalyses(frames.map((frame) => analyzeOcularFrame(frame)));

/* ------------------------------------------------------------------ *
 * Geometric normalization
 * ------------------------------------------------------------------ */

/**
 * Net inter-ocular reflex asymmetry.
 *
 * The measurement uses the **signed horizontal** decentration of the corneal reflex
 * (`reflex.x - pupil.x`) rather than the unsigned pupil↔reflex distance. Two reasons:
 *
 * 1. A purely vertical displacement (hypertropia / hypotropia) must not inflate the
 *    horizontal strabismus metric.
 * 2. The sign separates nasal from temporal deviation. In a frontal (un-mirrored)
 *    capture the patient's right eye (OD) sits on the image left, so its nasal
 *    direction is +x, while OS sits on the image right with a nasal direction of −x.
 *    Mirroring OS onto the same nasal-positive axis makes a nasal deviation in OD
 *    and a temporal deviation in OS show up as a genuine 2× asymmetry instead of
 *    cancelling out as two equal unsigned distances.
 *
 * The physiological 0.5 mm angle-kappa offset (the reflex rests slightly nasal of
 * the pupil centre in a normal eye) is then removed from each eye.
 */
export const computeNetHirschberg = (
  landmarks: Record<EyeKey, EyeLandmarks>,
  mmPerPx: number,
): NetHirschbergResult => {
  const signedOdPx = landmarks.OD.signedOffsetPx
    ?? (landmarks.OD.pupil && landmarks.OD.reflex
      ? landmarks.OD.reflex.x - landmarks.OD.pupil.x
      : null);
  const signedOsPx = landmarks.OS.signedOffsetPx
    ?? (landmarks.OS.pupil && landmarks.OS.reflex
      ? landmarks.OS.reflex.x - landmarks.OS.pupil.x
      : null);

  // Nasal-positive axis (see the note above).
  const odNasalMm = signedOdPx === null ? null : signedOdPx * mmPerPx;
  const osNasalMm = signedOsPx === null ? null : -signedOsPx * mmPerPx;

  const odDeviationMm = odNasalMm === null ? null : odNasalMm - ANGLE_KAPPA_ADJUSTMENT_MM;
  const osDeviationMm = osNasalMm === null ? null : osNasalMm - ANGLE_KAPPA_ADJUSTMENT_MM;

  let asym: number | null = null;
  if (odDeviationMm !== null && osDeviationMm !== null) {
    asym = Math.abs(odDeviationMm - osDeviationMm);
  } else if (odDeviationMm !== null) {
    asym = Math.abs(odDeviationMm);
  } else if (osDeviationMm !== null) {
    asym = Math.abs(osDeviationMm);
  }

  const hirschbergAsymMm = asym === null ? 0 : asym;

  return {
    hirschbergAsymMm,
    prismDiopters: Math.round(hirschbergAsymMm * PRISM_DIOPTERS_PER_MM),
    odOffsetMm: odNasalMm,
    osOffsetMm: osNasalMm,
  };
};

/** MRD₁ estimate from the pupil margin to the detected lower lid margin. */
export const computeMRD1FromLandmarks = (
  landmarks: EyeLandmarks,
  mmPerPx: number,
): number | null => {
  if (!landmarks.upperLid || !landmarks.reflex) return null;
  // MRD₁ = corneal light reflex → upper eyelid margin (validated later).
  const gapPx = landmarks.reflex.y - landmarks.upperLid.y;
  return gapPx * mmPerPx;
};

/** Clamp + flag ocular values that leave the admissible pediatric ranges. */
export const validateOcularRanges = (
  hirschbergMM: number,
  mrd1MM: number,
): OcularRangeValidation => {
  const issues: string[] = [];

  let safeHirschberg = hirschbergMM;
  if (!Number.isFinite(safeHirschberg) || safeHirschberg < HIRSCHBERG_LIMITS.min || safeHirschberg > HIRSCHBERG_LIMITS.max) {
    safeHirschberg = Math.min(HIRSCHBERG_LIMITS.max, Math.max(HIRSCHBERG_LIMITS.min, Number.isFinite(hirschbergMM) ? hirschbergMM : 0));
    issues.push(`قيمة Hirschberg خارج النطاق السريري المسموح (${HIRSCHBERG_LIMITS.min}–${HIRSCHBERG_LIMITS.max} مم)؛ عُدّلت تلقائياً إلى ${safeHirschberg.toFixed(2)} مم.`);
  }

  let safeMrd1 = mrd1MM;
  if (!Number.isFinite(safeMrd1) || safeMrd1 < MRD1_LIMITS.min || safeMrd1 > MRD1_LIMITS.max) {
    safeMrd1 = Math.min(MRD1_LIMITS.max, Math.max(MRD1_LIMITS.min, Number.isFinite(mrd1MM) ? mrd1MM : MRD1_LIMITS.min));
    issues.push(`قيمة MRD₁ خارج النطاق السريري المسموح (${MRD1_LIMITS.min}–${MRD1_LIMITS.max} مم)؛ عُدّلت تلقائياً إلى ${safeMrd1.toFixed(1)} مم.`);
  }

  return { hirschbergMM: +safeHirschberg.toFixed(2), mrd1MM: +safeMrd1.toFixed(1), issues };
};

/* ------------------------------------------------------------------ *
 * Coordinate mapping helpers for the visual audit HUD
 * ------------------------------------------------------------------ */

export const analysisToNatural = (point: ImagePoint, t: AnalysisTransform): ImagePoint => ({
  x: (point.x - t.offsetX) / t.scale,
  y: (point.y - t.offsetY) / t.scale,
});

export const naturalToAnalysis = (point: ImagePoint, t: AnalysisTransform): ImagePoint => ({
  x: point.x * t.scale + t.offsetX,
  y: point.y * t.scale + t.offsetY,
});

/**
 * The preview stage renders the photo with `object-fit: cover`, exactly like the
 * analysis frame, so the natural→screen mapping uses the same cover fit model.
 */
export const naturalToScreen = (
  point: ImagePoint,
  t: AnalysisTransform,
  boxWidth: number,
  boxHeight: number,
): ImagePoint => {
  const scale = Math.max(boxWidth / t.imgWidth, boxHeight / t.imgHeight);
  return {
    x: point.x * scale + (boxWidth - t.imgWidth * scale) / 2,
    y: point.y * scale + (boxHeight - t.imgHeight * scale) / 2,
  };
};

export const screenToNatural = (
  x: number,
  y: number,
  t: AnalysisTransform,
  boxWidth: number,
  boxHeight: number,
): ImagePoint => {
  const scale = Math.max(boxWidth / t.imgWidth, boxHeight / t.imgHeight);
  return {
    x: (x - (boxWidth - t.imgWidth * scale) / 2) / scale,
    y: (y - (boxHeight - t.imgHeight * scale) / 2) / scale,
  };
};

/** Returns the eye whose region contains the analysis-frame point (nearest wins). */
export const eyeAtAnalysisPoint = (point: ImagePoint): EyeKey | null => {
  const score = (eye: EyeKey) => {
    const roi = EYE_ROI[eye];
    const dx = (point.x - roi.cx) / roi.rx;
    const dy = (point.y - roi.cy) / roi.ry;
    return dx * dx + dy * dy;
  };
  const odScore = score('OD');
  const osScore = score('OS');
  if (odScore > 1.6 && osScore > 1.6) return null;
  return odScore <= osScore ? 'OD' : 'OS';
};
