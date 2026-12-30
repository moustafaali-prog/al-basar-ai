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
export const CV_ENGINE_VERSION = 'ocularImageAnalysis-v6.4-classical';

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
 *
 * Modern flagship sensors (Samsung Galaxy S24 Ultra, iPhone 15/16) apply Multi-Frame
 * Noise Reduction (MFNR) that averages several exposures into a very clean but slightly
 * soft frame. Downscaling that 4000 px frame straight to the 600×300 analysis frame adds
 * another heavy low-pass, so a perfectly usable clinical photo scored ≈0.0003 and was
 * wrongly flagged «أعد التصوير». 0.00018 is calibrated for that MFNR + downscale path.
 *
 * Sharpness is measured twice: once on the 600×300 frame and once on a sharper
 * intermediate eye-band crop (see `measureEyeBandSharpness`) so genuine detail that
 * survives in the sensor frame can rescue a capture that the thumbnail smoothed away.
 *
 * For S24 Ultra / recent iPhones with aggressive ISP denoising, we also evaluate
 * sharpness on a higher-resolution intermediate crop (up to 1200px wide) BEFORE the
 * heavy downscale to 600×300, so MFNR smoothing + downscale never falsely flags
 * sharp clinical photos as blurry.
 */
export const LAPLACIAN_VARIANCE_MIN = 0.00018;

/** Medium smoothing quality for sharpness evaluation on the eye-band crop — preserves more high-freq detail than 'high'. */
export const SHARPNESS_SMOOTHING_QUALITY: ImageSmoothingQuality = 'medium';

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
  /** Confidence of the automatic reflex detection. */
  reflexConfidence: 'low' | 'medium' | 'high';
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
 *
 * FIX for eyebrow/lash rejection:
 * - Prefer circularity (aspect 0.55–1.85, fill >= 0.45) over raw darkness
 * - Reject dark bands touching the top edge of the ROI (eyebrows/lashes)
 * - Require a clear sclera/iris ring around the pupil (surroundLum boost)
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
      // Reject blobs touching top edge (eyebrows/lashes)
      const touchesTop = blob.minY <= 1;
      return blob.area >= 12
        && blob.area <= 6000
        && blobWidth >= 3
        && blobHeight >= 3
        && blobWidth <= 140
        && blobHeight <= 140
        && aspect >= 0.55        // tighter circularity: reject eyebrow bands
        && aspect <= 1.85
        && fill >= 0.45          // higher fill: reject irregular lash blobs
        && blob.cy >= height * 0.08
        && blob.cy <= height * 0.78
        && !touchesTop;          // reject eyebrow/lash blobs at top edge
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
 *
 * FIX for warm LED flashes on Android/iOS dark brown irides:
 * - Relax whiteness floor from 0.56 to 0.42
 * - Relax minSpecular from 0.62 to 0.52 dynamic range
 * - Add per-eye confidence score (low | medium | high)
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
): { point: ImagePoint | null; confidence: 'low' | 'medium' | 'high' } => {
  const dynamicRange = maxLum - minLum;
  if (dynamicRange < 0.1) return { point: null, confidence: 'low' };

  const irisRadius = Math.min(
    roi.rx * 0.95,
    Math.max((hvidPx ?? pupilRadiusPx * 2.4) / 2, pupilRadiusPx * 1.05),
  );
  // A 3 mm Hirschberg deviation is ≈ 24 analysis px; capping the search keeps
  // sclera / limbus highlights out of the candidate set even for large pupils.
  const searchRadius = Math.max(6, Math.min(irisRadius * 0.92, 34));
  const searchRadiusSq = searchRadius * searchRadius;
  const minSpecular = minLum + dynamicRange * 0.52; // relaxed from 0.62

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
      if (whiteness < 0.42) continue; // relaxed from 0.56 for warm LED flashes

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

  if (!Number.isFinite(peakScore)) return { point: null, confidence: 'low' };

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

  const point = sumWeight > 0
    ? { x: sumX / sumWeight, y: sumY / sumWeight }
    : { x: peakX, y: peakY };

  // Confidence based on peak score relative to dynamic range
  const normalizedScore = peakScore / Math.max(0.001, maxLum);
  let confidence: 'low' | 'medium' | 'high' = 'low';
  if (normalizedScore > 0.8) confidence = 'high';
  else if (normalizedScore > 0.5) confidence = 'medium';

  return { point, confidence };
};


/* ------------------------------------------------------------------ *
 * Per-eye landmark detection
 * ------------------------------------------------------------------ */

/**
 * A dark connected component scored as a potential pupil.
 *
 * The old detector took the single darkest pixel inside a wide ellipse. On dark
 * brown pediatric irises the darkest pixel is frequently an eyebrow or the lash
 * line, so the component grew around hair instead of the round pupil. Candidates
 * are now scored by circularity, aspect ratio, vertical position inside the eye
 * ROI and the bright sclera/iris ring that surrounds a real pupil.
 */
interface PupilCandidate {
  area: number;
  cx: number;
  cy: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  meanLum: number;
  circularity: number;
  surroundLum: number;
  aspect: number;
  verticalPosition: number;
  score: number;
}

const collectPupilCandidates = (
  map: Float32Array,
  width: number,
  height: number,
  roi: EyeRoi,
  threshold: number,
  minLum: number,
  maxLum: number,
): PupilCandidate[] => {
  const x0 = Math.max(0, Math.round(roi.cx - roi.rx), roi.clipMinX ?? 0);
  const x1 = Math.min(width - 1, Math.round(roi.cx + roi.rx), roi.clipMaxX ?? width - 1);
  const y0 = Math.max(0, Math.round(roi.cy - roi.ry));
  const y1 = Math.min(height - 1, Math.round(roi.cy + roi.ry));
  const localWidth = x1 - x0 + 1;
  const localHeight = y1 - y0 + 1;
  if (localWidth <= 2 || localHeight <= 2) return [];

  const dynamicRange = Math.max(0.001, maxLum - minLum);
  const visited = new Uint8Array(localWidth * localHeight);
  const queue = new Int32Array(localWidth * localHeight);
  const candidates: PupilCandidate[] = [];

  const roiTop = roi.cy - roi.ry;
  const roiSpan = Math.max(1, roi.ry * 2);

  for (let startY = y0; startY <= y1; startY += 1) {
    for (let startX = x0; startX <= x1; startX += 1) {
      const startLocal = (startY - y0) * localWidth + (startX - x0);
      if (visited[startLocal]) continue;
      const startIndex = startY * width + startX;
      if (map[startIndex] > threshold || !insideEllipse(startX, startY, roi)) continue;

      visited[startLocal] = 1;
      queue[0] = startLocal;
      let head = 0;
      let tail = 1;
      let area = 0;
      let sumX = 0;
      let sumY = 0;
      let sumLum = 0;
      let perimeter = 0;
      let minX = width;
      let maxX = 0;
      let minY = height;
      let maxY = 0;

      while (head < tail) {
        const localIndex = queue[head];
        head += 1;
        const x = x0 + (localIndex % localWidth);
        const y = y0 + Math.floor(localIndex / localWidth);
        const index = y * width + x;
        const luminance = map[index];

        area += 1;
        sumX += x;
        sumY += y;
        sumLum += luminance;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;

        // 4-neighbour boundary: a pixel is on the perimeter when at least one
        // side is outside the component (different luminance class / ROI edge).
        // Kept as explicit loops (no per-pixel array allocation) because this
        // runs over every dark candidacy in three burst frames on mobile CPUs.
        for (let dy = -1; dy <= 1; dy += 1) {
          for (let dx = -1; dx <= 1; dx += 1) {
            if (dx === 0 && dy === 0) continue;
            if (dx !== 0 && dy !== 0) continue;
            const nx = x + dx;
            const ny = y + dy;
            const insideBounds = nx >= x0 && nx <= x1 && ny >= y0 && ny <= y1;
            if (!insideBounds || !insideEllipse(nx, ny, roi)) {
              perimeter += 1;
              continue;
            }
            const neighbourIndex = ny * width + nx;
            if (map[neighbourIndex] > threshold) {
              perimeter += 1;
              continue;
            }
            const neighbourLocal = (ny - y0) * localWidth + (nx - x0);
            if (visited[neighbourLocal]) continue;
            visited[neighbourLocal] = 1;
            queue[tail] = neighbourLocal;
            tail += 1;
          }
        }
      }

      // --- Shape and context filters --------------------------------------
      const blobWidth = maxX - minX + 1;
      const blobHeight = maxY - minY + 1;
      if (blobWidth < 3 || blobHeight < 3) continue;
      const aspect = blobWidth / blobHeight;
      const fill = area / (blobWidth * blobHeight);
      const radius = Math.sqrt(area / Math.PI);
      const circularity = perimeter > 0 ? (4 * Math.PI * area) / (perimeter * perimeter) : 0;
      const cx = sumX / area;
      const cy = sumY / area;
      const verticalPosition = (cy - roiTop) / roiSpan;
      const meanLum = sumLum / area;

      // Real pupils are round-ish, sit below the brow band, and are surrounded
      // by a brighter iris/sclera ring. Eyebrows are wide/flat, lashes ragged.
      const strict =
        area >= 12
        && area <= 7000
        && radius <= roi.ry * 0.9
        && aspect >= 0.6
        && aspect <= 1.6
        && fill >= 0.4
        && circularity >= 0.42
        && verticalPosition >= 0.26
        && verticalPosition <= 0.95;

      const relaxed =
        !strict
        && area >= 12
        && area <= 7000
        && radius <= roi.ry * 0.95
        && aspect >= 0.45
        && aspect <= 2.4
        && fill >= 0.28
        && circularity >= 0.24
        && verticalPosition >= 0.18
        && verticalPosition <= 0.98;

      if (!strict && !relaxed) continue;

      // Bright-surround check: sample a ring just outside the component. A true
      // pupil is encircled by iris/sclera; an eyebrow patch fades into skin of
      // similar luminance, so the ring contrast stays small.
      const ringRadius = Math.max(radius + 3, radius * 1.7);
      let surroundSum = 0;
      let surroundCount = 0;
      for (let step = 0; step < 24; step += 1) {
        const angle = (step / 24) * Math.PI * 2;
        const sx = Math.round(cx + Math.cos(angle) * ringRadius);
        const sy = Math.round(cy + Math.sin(angle) * ringRadius);
        if (sx < 0 || sx >= width || sy < 0 || sy >= height) continue;
        const sample = map[sy * width + sx];
        if (sample <= threshold) continue;
        surroundSum += sample;
        surroundCount += 1;
      }
      const surroundLum = surroundCount >= 6 ? surroundSum / surroundCount : maxLum;
      const surroundContrast = surroundLum - meanLum;
      if (strict && surroundContrast < dynamicRange * 0.08) continue;
      if (relaxed && surroundContrast <= 0) continue;

      const aspectScore = 1 - Math.min(1, Math.abs(Math.log(aspect)) / Math.log(1.6));
      const verticalScore = 1 - Math.min(1, Math.abs(verticalPosition - 0.55) / 0.5);
      const surroundScore = Math.min(1, Math.max(0, surroundContrast / Math.max(0.03, dynamicRange * 0.6)));
      const darknessScore = Math.min(1, Math.max(0, (threshold - meanLum) / Math.max(0.02, dynamicRange * 0.5)));
      const sizeScore = 1 - Math.min(1, Math.abs(radius - 13) / 24);

      const score = circularity * 2.6
        + aspectScore * 1.1
        + verticalScore * 0.9
        + surroundScore * 1.7
        + darknessScore * 0.8
        + sizeScore * 0.4
        + (strict ? 0.35 : 0);

      candidates.push({
        area, cx, cy, minX, maxX, minY, maxY, meanLum, circularity,
        surroundLum, aspect, verticalPosition, score,
      });
    }
  }

  return candidates.sort((a, b) => b.score - a.score);
};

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

  // --- Luminance extrema over the eye ROI --------------------------------
  let minLum = 1;
  let maxLum = 0;

  for (let y = Math.max(0, roi.cy - roi.ry); y <= Math.min(height - 1, roi.cy + roi.ry); y += 1) {
    for (
      let x = Math.max(0, roi.cx - roi.rx, roi.clipMinX ?? 0);
      x <= Math.min(width - 1, roi.cx + roi.rx, roi.clipMaxX ?? width - 1);
      x += 1
    ) {
      if (!insideEllipse(x, y, roi)) continue;
      const value = blurred[y * width + x];
      if (value < minLum) minLum = value;
      if (value > maxLum) maxLum = value;
    }
  }

  const dynamicRange = maxLum - minLum;

  // --- Pupil: best-scoring round dark component (never a blind darkest seed) --
  const darkThreshold = minLum + dynamicRange * 0.18;
  const candidates = dynamicRange >= 0.06
    ? collectPupilCandidates(blurred, width, height, roi, darkThreshold, minLum, maxLum)
    : [];
  const component = candidates[0] ?? null;
  const pupilDetected = Boolean(component && component.area >= 12);
  const pupil: ImagePoint | null = pupilDetected && component
    ? { x: component.cx, y: component.cy }
    : null;
  const pupilRadiusPx = pupilDetected && component
    ? Math.min(60, Math.max(3, Math.sqrt(component.area / Math.PI)))
    : null;

  // --- HVID first: it bounds the iris disc used for reflex localization ---
  const hvidPx = pupilDetected && pupil && pupilRadiusPx
    ? measureHvid(blurred, width, height, roi, pupil, pupilRadiusPx, minLum, maxLum)
    : null;

  // --- Corneal reflex (Purkinje): brightest specular blob inside the iris --
  const reflexResult = pupilDetected && pupil && pupilRadiusPx
    ? findCornealReflex(raw, data, width, height, roi, pupil, pupilRadiusPx, hvidPx, minLum, maxLum)
    : { point: null, confidence: 'low' as const };
  const reflex = reflexResult.point;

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
  // A true lid margin is the skin/lash edge over the upper iris. Three other
  // edges must never be reported as a lid: the corneal reflex and the pupil's
  // own rim (both inside the pupil), and the limbus (sclera→iris boundary).
  // Any of those would fabricate a severe-ptosis MRD₁, so the search is kept
  // between the detected limbus and the pupil margin, and a candidate is only
  // accepted when the region above it is brighter than the surrounding iris
  // (eyelid skin/lashes). Dark or ambiguous frames fall back to the examiner's
  // one-tap MRD₁ confirmation instead of inventing a value.
  let upperLid: ImagePoint | null = null;
  if (pupilDetected && pupil && pupilRadiusPx) {
    const irisRadiusPx = hvidPx ? hvidPx / 2 : pupilRadiusPx * 2.5;
    const start = Math.max(1, Math.round(pupil.y - irisRadiusPx) + 4);
    // Allow the lid to sit at the pupil margin (ptosis) but never deep inside
    // the pupil where only the corneal reflex lives.
    const end = Math.min(height - 2, Math.round(pupil.y - pupilRadiusPx) + 2);
    const columns = [-2, -1, 0, 1, 2]
      .map((offset) => Math.round(pupil.x) + offset)
      .filter((x) => x >= 1 && x < width - 1);

    // Horizontal iris reference: the iris is visible beside the pupil even when
    // the lid covers its upper part.
    let irisLumSum = 0;
    let irisLumCount = 0;
    for (const direction of [-1, 1]) {
      const sampleX = Math.round(pupil.x + direction * pupilRadiusPx * 1.35);
      if (sampleX < 1 || sampleX >= width - 1) continue;
      for (let offset = -2; offset <= 2; offset += 1) {
        const sampleY = Math.round(pupil.y) + offset;
        if (sampleY < 1 || sampleY >= height - 1) continue;
        irisLumSum += blurred[sampleY * width + sampleX];
        irisLumCount += 1;
      }
    }
    const irisLum = irisLumCount > 0 ? irisLumSum / irisLumCount : null;

    let bestGradient = 0;
    let bestY = -1;
    for (let y = start; y <= end; y += 1) {
      // Skip edges whose upper side is iris rather than lid skin. The pupil rim
      // and the limbus both have iris above them in a fully visible eye.
      let aboveSum = 0;
      let aboveCount = 0;
      for (const x of columns) {
        for (let offset = 3; offset <= 6; offset += 1) {
          const aboveY = y - offset;
          if (aboveY < 0) continue;
          aboveSum += blurred[aboveY * width + x];
          aboveCount += 1;
        }
      }
      if (aboveCount === 0) continue;
      const aboveLum = aboveSum / aboveCount;
      if (irisLum !== null && aboveLum < irisLum + 0.045) continue;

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
    reflexConfidence: reflexResult.confidence,
    upperLid,
    pupilRadiusPx,
    offsetPx,
    signedOffsetPx,
    hvidPx,
    hvidSource: hvidPx ? 'detected' : 'standard',
    saturatedPupilRatio,
    pupilConfidence: pupilDetected && component
      ? Math.min(1, 0.3 + component.circularity * 0.45 + Math.min(0.25, component.score * 0.06))
      : 0,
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

/**
 * Sharpness of the eye band measured on a *sharper intermediate crop*.
 *
 * The canonical 600×300 analysis frame is heavily downscaled. On flagship
 * sensors with Multi-Frame Noise Reduction (S24 Ultra, recent iPhones) the
 * high-frequency detail that proves focus is already smoothed away by the time
 * the frame reaches 600×300, so measuring only there produced false blur
 * advisories. This helper redraws the same band at up to 1200 px straight from
 * the source (i.e. before the heavy analysis downscale) and evaluates the
 * unblurred Laplacian there. The final score takes the better of the two
 * measurements, so a real detail edge can rescue a capture without weakening
 * the gate for genuinely soft frames.
 *
 * For S24 Ultra / recent iPhones with aggressive ISP denoising, we use 'medium'
 * smoothing quality instead of 'high' to preserve more high-frequency detail
 * during the intermediate crop draw.
 */
const measureEyeBandSharpness = (
  image: OcularFrameSource,
  transform: AnalysisTransform,
  bounds?: FrameBounds,
): number => {
  if (!bounds) return 0;
  const naturalWidth = transform.imgWidth;
  const naturalHeight = transform.imgHeight;
  if (naturalWidth < 80 || naturalHeight < 40) return 0;

  const scale = transform.scale;
  if (!Number.isFinite(scale) || scale <= 0) return 0;

  const x0 = Math.max(0, Math.floor((bounds.x0 - transform.offsetX) / scale));
  const y0 = Math.max(0, Math.floor((bounds.y0 - transform.offsetY) / scale));
  const x1 = Math.min(naturalWidth, Math.ceil((bounds.x1 - transform.offsetX) / scale));
  const y1 = Math.min(naturalHeight, Math.ceil((bounds.y1 - transform.offsetY) / scale));
  const bandWidth = x1 - x0;
  const bandHeight = y1 - y0;
  if (bandWidth < 40 || bandHeight < 20) return 0;

  const targetWidth = Math.round(Math.min(1200, Math.max(600, bandWidth)));
  const targetHeight = Math.max(40, Math.round((targetWidth * bandHeight) / bandWidth));
  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return 0;

  try {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = SHARPNESS_SMOOTHING_QUALITY; // 'medium' preserves more HF detail for MFNR frames
    ctx.drawImage(image, x0, y0, bandWidth, bandHeight, 0, 0, targetWidth, targetHeight);
    const pixels = ctx.getImageData(0, 0, targetWidth, targetHeight).data;
    const map = buildLuminanceMap(pixels, targetWidth, targetHeight);
    return computeLaplacianVariance(map, targetWidth, targetHeight);
  } catch {
    return 0;
  }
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
  // The sharper intermediate crop recovers detail already lost in the 600×300
  // downscale, which is what false-flagged S24 Ultra / iPhone MFNR frames.
  const analysisSharpness = computeLaplacianVariance(raw, ANALYSIS_WIDTH, ANALYSIS_HEIGHT, eyeBounds);
  const detailSharpness = measureEyeBandSharpness(image, transform, eyeBounds);
  const sharpness = Math.max(analysisSharpness, detailSharpness);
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
      reflexConfidence: 'medium',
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
