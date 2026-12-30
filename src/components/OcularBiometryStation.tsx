import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  Camera,
  CheckCircle2,
  Crosshair,
  Eye,
  RefreshCw,
  ShieldCheck,
  SkipForward,
  Sliders,
  Sparkles,
  Sun,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import { convertHirschbergToPrism } from '../utils/acuityMath';
import {
  EXT_CORNEAL_HAZINESS,
  EXT_CONJUNCTIVAL_REDNESS,
  EXT_EYELID_CRUST_PUS,
  EXT_WATERY_DISCHARGE,
  PTOSIS_MRD1_LT,
  STRABISMUS_MM_GTE,
} from '../constants/protocolV64';
import { useOcularCamera } from '../hooks/useOcularCamera';
import { describeCameraError, releaseCanvas, releaseObjectUrl } from '../utils/cameraFallback';
import {
  ANALYSIS_HEIGHT,
  ANALYSIS_WIDTH,
  FALLBACK_HVID_PX,
  QUALITY_MESSAGE_BLUR,
  QUALITY_MESSAGE_GLARE,
  STANDARD_PEDIATRIC_HVID_MM,
  analysisToNatural,
  analyzeOcularFrame,
  computeMRD1FromLandmarks,
  computeNetHirschberg,
  enhanceLowLightFrame,
  eyeAtAnalysisPoint,
  mergeOcularAnalyses,
  validateOcularRanges,
  type ExposureStats,
  type EyeKey,
  type EyeLandmarks,
  type ImagePoint,
  type OcularFrameAnalysis,
} from '../utils/ocularImageAnalysis';
import { useFeedback } from './FeedbackProvider';

type AutoStatus = 'idle' | 'scanning' | 'done' | 'error';
type QualityState = 'idle' | 'clear' | 'blur' | 'glare';
type AuditPointType = 'pupil' | 'reflex' | 'eyelid';
type StabilityState = 'idle' | 'unstable' | 'stable';

type ExtendedTrackConstraintSet = MediaTrackConstraintSet & {
  focusMode?: string;
  exposureMode?: string;
  whiteBalanceMode?: string;
  /** Optical/digital zoom level applied through `advanced` constraints. */
  zoom?: number;
  /** Rear-camera torch (flash) — present on `MediaTrackSupportedConstraints` only. */
  torch?: boolean;
};

type ExtendedTrackCapabilities = MediaTrackCapabilities & {
  focusMode?: string[];
  exposureMode?: string[];
  whiteBalanceMode?: string[];
  /** Zoom range: S24 Ultra / iPhone expose {min,max,step}; desktops omit it. */
  zoom?: { min?: number; max?: number; step?: number };
  /** True when the device exposes a hardware torch for this track. */
  torch?: boolean;
};

interface StabilityTracker {
  previous: Float32Array | null;
  previousMean: number;
  smoothedMotion: number;
  stableSince: number;
  state: StabilityState;
  locked: boolean;
  locking: boolean;
  lockedAt: number;
  unstableStreak: number;
  lockSuppressedUntil: number;
}

const BURST_FRAME_COUNT = 3;
const BURST_INTERVAL_MS = 150;
const STABILITY_SAMPLE_MS = 120;
const STABILITY_SETTLE_MS = 850;
const STABILITY_STABLE_MOTION = 0.018;
const STABILITY_UNSTABLE_MOTION = 0.04;
const STABILITY_UNSTABLE_STREAK = 6;
const CAMERA_LOCK_GRACE_MS = 1200;
const CAMERA_LOCK_SUPPRESS_MS = 3500;
/**
 * getUserMedia never rejects while a permission prompt sits unanswered, so
 * without a deadline the capture card stays on «جارٍ تشغيل الكاميرا…» forever
 * with the shutter disabled. 12 s covers slow first-grant cameras; the pending
 * stream is stopped if the examiner grants permission after we gave up.
 */
const CAMERA_START_TIMEOUT_MS = 12000;
const CAMERA_PREVIEW_TIMEOUT_MS = 6000;

const EMPTY_EXPOSURE: ExposureStats = {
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

/** Mean luminance of the current video frame (0..1), or null before metadata. */
const sampleVideoLuminance = (video: HTMLVideoElement): number | null => {
  if (!video.videoWidth || !video.videoHeight) return null;
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 36;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) {
    releaseCanvas(canvas);
    return null;
  }
  context.drawImage(video, 0, 0, canvas.width, canvas.height);
  const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
  let sum = 0;
  for (let index = 0; index < data.length; index += 4) {
    sum += (0.299 * data[index] + 0.587 * data[index + 1] + 0.114 * data[index + 2]) / 255;
  }
  // RAM-only (Law 3): zero the transient sampling canvas immediately.
  releaseCanvas(canvas);
  return sum / (64 * 36);
};

const waitFor = (milliseconds: number): Promise<void> => new Promise((resolve) => {
  window.setTimeout(resolve, milliseconds);
});

/**
 * FileReader wrapped in a promise with an explicit `onerror` handler. The old
 * upload path attached only `onload`; a corrupt HEIC frame or a file the
 * WebView cannot read failed silently and the capture card stayed empty.
 */
const readFileAsDataUrl = (file: File): Promise<string> => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => {
    if (typeof reader.result === 'string') {
      resolve(reader.result);
    } else {
      reject(new Error('تعذر قراءة ملف الصورة.'));
    }
  };
  reader.onerror = () => reject(new Error('تعذر قراءة ملف الصورة. جرّب صورة JPG أو PNG.'));
  reader.onabort = () => reject(new Error('أُلغي تحميل الصورة.'));
  reader.readAsDataURL(file);
});

/** Image decoder wrapped in a promise with an explicit `onerror` handler. */
const loadImageElement = (source: string): Promise<HTMLImageElement> => new Promise((resolve, reject) => {
  const image = new Image();
  image.onload = () => resolve(image);
  image.onerror = () => reject(new Error('تعذر فتح الصورة المختارة. جرّب صيغة JPG أو PNG أو أعد التصوير.'));
  image.src = source;
});

/**
 * Grabs a full-sensor-resolution frame from the video element.
 * This deliberately never uses the CSS-scaled preview dimensions.
 */
const captureVideoFrame = (video: HTMLVideoElement): HTMLCanvasElement | null => {
  if (!video.videoWidth || !video.videoHeight) return null;
  const canvas = document.createElement('canvas');
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  const context = canvas.getContext('2d', { alpha: false });
  if (!context) return null;
  context.drawImage(video, 0, 0, canvas.width, canvas.height);
  return canvas;
};

/** Races a promise against a deadline so a hung camera cannot block the UI. */
const withTimeout = <T,>(promise: Promise<T>, milliseconds: number, message: string): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error(message)), milliseconds);
    promise.then(
      (value) => {
        window.clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        window.clearTimeout(timer);
        reject(error instanceof Error ? error : new Error(message));
      },
    );
  });

const canvasToImage = (canvas: HTMLCanvasElement): Promise<HTMLImageElement> => new Promise((resolve, reject) => {
  const image = new Image();
  image.onload = () => resolve(image);
  image.onerror = () => reject(new Error('تعذر تجهيز معاينة الصورة الملتقطة.'));
  // JPEG preview keeps a 1080p frame small enough for low-RAM Android phones;
  // the stored photo is re-encoded separately at the study quality (q0.85).
  image.src = canvas.toDataURL('image/jpeg', 0.92);
});

/**
 * Uploads are often 3:4 phone portraits where the eyes sit in the upper third.
 * The live camera uses a wide eye-band crop, so an uploaded portrait would lose
 * the eyes to the same crop. Probe the full photo first, then crop a 2:1 band
 * around the detected pupils so uploads behave exactly like camera captures.
 *
 * FIX for S24 Ultra / iPhone portrait uploads:
 * - Probe the upper-to-mid 65% face band at 900px wide (higher than old 225×300)
 * - If auto-pupil detection fails to find a pair, default the crop to the upper-center
 *   eye band (y: 22%–58%) instead of vertical center (50%) so the child's eyes
 *   stay inside the frame!
 */
const cropUploadedEyeBand = async (image: HTMLImageElement): Promise<HTMLImageElement | null> => {
  try {
    const imageWidth = image.naturalWidth || image.width;
    const imageHeight = image.naturalHeight || image.height;
    if (imageWidth < 80 || imageHeight < 80) return null;

    // Portrait phone photos put the eyes in the upper-middle third of the face.
    // Probing the whole 3:4 photo (contain fit) lets a dark nostril, mouth shadow
    // or shirt collar win the pupil-pair competition. Restrict the first probe to
    // y ∈ [18%, 62%] of the portrait and add the band offset back afterwards.
    const portrait = imageHeight > imageWidth * 1.08;
    let probeSource: HTMLImageElement | HTMLCanvasElement = image;
    let probeOffsetY = 0;
    if (portrait) {
      const bandTop = Math.round(imageHeight * 0.18);
      const bandHeight = Math.max(80, Math.round(imageHeight * 0.44));
      const probeCanvas = document.createElement('canvas');
      // Probe at 900px wide (higher resolution than old 225px) to keep pupils >3px
      const probeScale = Math.min(1, 900 / imageWidth);
      probeCanvas.width = Math.round(imageWidth * probeScale);
      probeCanvas.height = Math.round(bandHeight * probeScale);
      const probeCtx = probeCanvas.getContext('2d');
      if (!probeCtx) return null;
      probeCtx.imageSmoothingEnabled = true;
      probeCtx.imageSmoothingQuality = 'medium';
      probeCtx.drawImage(
        image,
        0,
        bandTop,
        imageWidth,
        bandHeight,
        0,
        0,
        probeCanvas.width,
        probeCanvas.height,
      );
      probeSource = probeCanvas;
      probeOffsetY = bandTop / probeScale; // scale back to natural coords
    }

    // Keep `contain` for the band probe too: `cover` would crop the left/right
    // edges of a face held near the frame border, losing the outer eye. With
    // contain, `analysisToNatural` maps every detected point back exactly.
    const probe = analyzeOcularFrame(probeSource, { fit: 'contain' });
    const od = probe.landmarks.OD.pupil;
    const os = probe.landmarks.OS.pupil;

    // If auto-detection fails to find a pupil pair, fall back to default upper-center eye band
    // (y: 22%–58%) instead of vertical center so child's eyes stay in frame
    let centerX: number;
    let centerY: number;
    let naturalOd: { x: number; y: number } | null = null;
    let naturalOs: { x: number; y: number } | null = null;
    if (!od || !os) {
      centerX = imageWidth / 2;
      centerY = imageHeight * 0.4; // upper-center: 22%–58% band center ≈ 40%
    } else {
      naturalOd = analysisToNatural(od, probe.transform);
      naturalOs = analysisToNatural(os, probe.transform);
      naturalOd.y += probeOffsetY;
      naturalOs.y += probeOffsetY;
      centerX = (naturalOd.x + naturalOs.x) / 2;
      centerY = (naturalOd.y + naturalOs.y) / 2;
    }

    const separation = naturalOd && naturalOs ? Math.abs(naturalOs.x - naturalOd.x) : imageWidth * 0.3;
    let cropWidth = Math.min(imageWidth, Math.max(separation * 2.8, imageWidth * 0.42));
    let cropHeight = cropWidth / 2;
    if (cropHeight > imageHeight) {
      cropHeight = imageHeight;
      cropWidth = cropHeight * 2;
    }

    const sourceX = Math.max(0, Math.min(imageWidth - cropWidth, centerX - cropWidth / 2));
    // Keep the eye line slightly above the middle so the lids and brows remain visible.
    const sourceY = Math.max(0, Math.min(imageHeight - cropHeight, centerY - cropHeight * 0.42));

    const canvas = document.createElement('canvas');
    canvas.width = 1200;
    canvas.height = 600;
    const context = canvas.getContext('2d');
    if (!context) return null;
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'medium'; // medium preserves more detail for MFNR frames
    context.drawImage(
      image,
      sourceX,
      sourceY,
      cropWidth,
      cropHeight,
      0,
      0,
      canvas.width,
      canvas.height,
    );
    return await canvasToImage(canvas);
  } catch {
    return null;
  }
};

/**
 * The stored diagnostic photo should frame the eyes the way the analysis saw
 * them, not the full classroom scene. When both pupils were located on the
 * sharpest burst frame, crop the same 2:1 band used for uploads; when
 * detection failed, keep the full frame rather than guessing.
 */
const cropFrameEyeBand = (frame: HTMLCanvasElement): HTMLCanvasElement => {
  try {
    const analysis = analyzeOcularFrame(frame);
    const od = analysis.landmarks.OD.pupil;
    const os = analysis.landmarks.OS.pupil;
    if (!od || !os) return frame;

    const naturalOd = analysisToNatural(od, analysis.transform);
    const naturalOs = analysisToNatural(os, analysis.transform);
    const width = frame.width;
    const height = frame.height;
    if (width < 160 || height < 80) return frame;

    const centerX = (naturalOd.x + naturalOs.x) / 2;
    const centerY = (naturalOd.y + naturalOs.y) / 2;
    const separation = Math.abs(naturalOs.x - naturalOd.x);
    let cropWidth = Math.min(width, Math.max(separation * 2.8, width * 0.42));
    let cropHeight = cropWidth / 2;
    if (cropHeight > height) {
      cropHeight = height;
      cropWidth = cropHeight * 2;
    }

    const sourceX = Math.max(0, Math.min(width - cropWidth, centerX - cropWidth / 2));
    const sourceY = Math.max(0, Math.min(height - cropHeight, centerY - cropHeight * 0.42));

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(cropWidth);
    canvas.height = Math.round(cropHeight);
    const context = canvas.getContext('2d');
    if (!context) return frame;
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    context.drawImage(
      frame,
      sourceX,
      sourceY,
      cropWidth,
      cropHeight,
      0,
      0,
      canvas.width,
      canvas.height,
    );
    return canvas;
  } catch {
    return frame;
  }
};

/**
 * Applies supported `advanced` track constraints. If a browser rejects the
 * combined set, each capability is retried alone so partial AE/AF support
 * still benefits from the lock instead of failing the whole capture flow.
 */
const applyAdvancedTrackConstraints = async (
  track: MediaStreamTrack,
  constraints: ExtendedTrackConstraintSet,
): Promise<string[]> => {
  const keys = Object.keys(constraints).filter((key) => (
    constraints[key as keyof ExtendedTrackConstraintSet] !== undefined
  ));
  if (keys.length === 0) return [];

  try {
    await track.applyConstraints({ advanced: [constraints] } as MediaTrackConstraints);
    return keys;
  } catch {
    const applied: string[] = [];
    for (const key of keys) {
      const value = constraints[key as keyof ExtendedTrackConstraintSet];
      if (value === undefined) continue;
      try {
        await track.applyConstraints({
          advanced: [{ [key]: value }],
        } as MediaTrackConstraints);
        applied.push(key);
      } catch {
        // Capability is advertised but the device rejects this mode.
      }
    }
    return applied;
  }
};

interface OcularBiometryProps {
  hirschbergMM: number;
  setHirschbergMM: (val: number) => void;
  hirschbergRecorded: boolean;
  setHirschbergRecorded: (recorded: boolean) => void;
  mrd1MM: number;
  setMrd1MM: (val: number) => void;
  mrd1Recorded: boolean;
  setMrd1Recorded: (recorded: boolean) => void;
  triageOcularFlag: number;
  setTriageOcularFlag: (flag: number) => void;
  /** Capture provenance of the AI reading: 1 = Auto, 2 = Retake, 3 = Manual Tap Fallback. */
  aiQualityFlag: number;
  setAIQualityFlag: (flag: number) => void;
  asthenopiaScore: number;
  setAsthenopiaScore: (score: number) => void;
  externalEyeFindings: string[];
  setExternalEyeFindings: (findings: string[]) => void;
  externalEyeOther: string;
  setExternalEyeOther: (value: string) => void;
  externalEyeScreened: boolean;
  setExternalEyeScreened: (value: boolean) => void;
  /**
   * Receives the compressed diagnostic-clarity photo of the current child.
   * App.tsx stores the blob in IndexedDB (keyed by Child_ID) and uploads it to
   * Supabase Storage during the next cloud sync.
   */
  onEyePhotoCaptured?: (photo: { blob: Blob; dataUrl: string }) => void;
  /** IRB Option A: `0` skips the camera entirely (no flash-photo consent). */
  consentFlashPhoto?: 0 | 1;
}

interface AuditPointSet {
  pupil: ImagePoint | null;
  reflex: ImagePoint | null;
  eyelid: ImagePoint | null;
}

interface OcularApplyResult {
  applied: boolean;
  mrdAvailable: boolean;
}

/**
 * WHO 2025 Section 3.4 external-eye flags (Protocol v6.4 / AGENTS.md Law 5).
 * Exactly FOUR binary findings, exported as `Ext_Eyelid_Crust_Pus`,
 * `Ext_Watery_Discharge`, `Ext_Conjunctival_Redness` and `Ext_Corneal_Haziness`.
 * Corneal haziness is the urgent red flag (Tier 3); the other three mandate a
 * standard (2-week PHCC) review. Strabismus and ptosis are captured by the
 * Hirschberg/MRD₁ measurements, not by these chips.
 */
const EYE_FINDINGS = [
  { id: EXT_EYELID_CRUST_PUS, short: 'قشور أو إفرازات قيحية على الجفن', tone: 'warn' },
  { id: EXT_WATERY_DISCHARGE, short: 'إفرازات دمعية مائية مستمرة', tone: 'warn' },
  { id: EXT_CONJUNCTIVAL_REDNESS, short: 'احمرار ملتحمة', tone: 'warn' },
  { id: EXT_CORNEAL_HAZINESS, short: 'عتامة أو تندب القرنية', tone: 'urgent' },
] as const;

const ASTHENOPIA_SIGNS = [
  { key: 'squint', label: 'تغميض متكرر عند النظر للأمام' },
  { key: 'tilt', label: 'إمالة الرأس بشكل ملحوظ' },
  { key: 'rub', label: 'فرك العينين بكثرة' },
  { key: 'close', label: 'الاقتراب كثيراً من الشاشة / اللوح' },
  { key: 'headache', label: 'صداع أو إجهاد بصري بعد القراءة' },
] as const;

interface ClinicalPreset {
  id: 'normal' | 'strabismus' | 'ptosis';
  emoji: string;
  label: string;
  detail: string;
  tone: 'pass' | 'warn' | 'urgent';
  hirschbergMM: number;
  mrd1MM: number;
}

const CLINICAL_PRESETS: ClinicalPreset[] = [
  {
    id: 'normal',
    emoji: '✅',
    label: 'طبيعي مبدئياً',
    detail: 'Hirschberg < 0.5mm | MRD1 = 4.0mm',
    tone: 'pass',
    hirschbergMM: 0,
    mrd1MM: 4.0,
  },
  {
    id: 'strabismus',
    emoji: '⚠️',
    label: 'اشتباه حَوَل',
    detail: 'Hirschberg ≥ 1.0mm / ≥ 15PD',
    tone: 'warn',
    hirschbergMM: 1.0,
    mrd1MM: 4.0,
  },
  {
    id: 'ptosis',
    emoji: '🚨',
    label: 'اشتباه تدلي جفن',
    detail: 'MRD1 < 2.5mm',
    tone: 'urgent',
    hirschbergMM: 0,
    mrd1MM: 2.0,
  },
];

const emptyAuditPoints = (): Record<EyeKey, AuditPointSet> => ({
  OD: { pupil: null, reflex: null, eyelid: null },
  OS: { pupil: null, reflex: null, eyelid: null },
});

/**
 * One-tap MRD₁ confirmations. Auto-detection often finds both pupils and both
 * reflexes but misses the upper lid on dark lashes; these presets let the nurse
 * finish the reading with a single tap instead of being trapped in Step 3.
 */
const MRD1_QUICK_VALUES = [
  { label: 'طبيعي 4.0 مم', value: 4.0 },
  { label: 'حدي 2.8 مم', value: 2.8 },
  { label: 'منخفض 2.0 مم', value: 2.0 },
] as const;

/**
 * Deliberate four-point manual sequence. Automatic detection can miss a dim
 * corneal reflex or a small pupil; a numbered sequence removes the guesswork
 * about which landmark to tap next.
 */
interface ManualLandmarkStep {
  eye: EyeKey;
  type: AuditPointType;
  label: string;
  optional?: boolean;
}

const MANUAL_LANDMARK_STEPS: ManualLandmarkStep[] = [
  { eye: 'OD', type: 'pupil', label: 'حدقة العين اليمنى' },
  { eye: 'OD', type: 'reflex', label: 'انعكاس العين اليمنى' },
  { eye: 'OS', type: 'pupil', label: 'حدقة العين اليسرى' },
  { eye: 'OS', type: 'reflex', label: 'انعكاس العين اليسرى' },
  { eye: 'OD', type: 'eyelid', label: 'حد الجفن الأيمن', optional: true },
  { eye: 'OS', type: 'eyelid', label: 'حد الجفن الأيسر', optional: true },
];

const pointsFromAnalysis = (analysis: OcularFrameAnalysis): Record<EyeKey, AuditPointSet> => ({
  OD: {
    pupil: analysis.landmarks.OD.pupil,
    reflex: analysis.landmarks.OD.reflex,
    eyelid: analysis.landmarks.OD.upperLid,
  },
  OS: {
    pupil: analysis.landmarks.OS.pupil,
    reflex: analysis.landmarks.OS.reflex,
    eyelid: analysis.landmarks.OS.upperLid,
  },
});

/**
 * Canvas detection can fail in extreme lighting or on a locked-down browser.
 * The examiner must still be able to tap the two visible landmarks manually,
 * so we provide a neutral HVID-scaled frame that the HUD can write into.
 */
const createFallbackAnalysis = (image: HTMLImageElement): OcularFrameAnalysis => {
  const emptyLandmark = (eye: EyeKey): EyeLandmarks => ({
    eye,
    pupil: null,
    reflex: null,
    reflexConfidence: 'low',
    upperLid: null,
    pupilRadiusPx: null,
    offsetPx: null,
    signedOffsetPx: null,
    hvidPx: null,
    hvidSource: 'standard',
    saturatedPupilRatio: 0,
    pupilConfidence: 0,
  });

  return {
    landmarks: { OD: emptyLandmark('OD'), OS: emptyLandmark('OS') },
    sharpness: 0,
    contrast: 0,
    isBlurred: false,
    hasGlare: false,
    glareRatio: 0,
    exposure: EMPTY_EXPOSURE,
    exposureBefore: EMPTY_EXPOSURE,
    exposureEnhanced: false,
    mmPerPx: STANDARD_PEDIATRIC_HVID_MM / FALLBACK_HVID_PX,
    transform: {
      imgWidth: image.naturalWidth || ANALYSIS_WIDTH,
      imgHeight: image.naturalHeight || ANALYSIS_HEIGHT,
      scale: 1,
      offsetX: 0,
      offsetY: 0,
    },
  };
};

const toEyeLandmarks = (
  eye: EyeKey,
  points: AuditPointSet,
  base: EyeLandmarks,
): EyeLandmarks => {
  const offsetPx = points.pupil && points.reflex
    ? Math.hypot(points.pupil.x - points.reflex.x, points.pupil.y - points.reflex.y)
    : null;
  const signedOffsetPx = points.pupil && points.reflex
    ? points.reflex.x - points.pupil.x
    : null;

  return {
    ...base,
    eye,
    pupil: points.pupil,
    reflex: points.reflex,
    reflexConfidence: base.reflexConfidence,
    upperLid: points.eyelid,
    offsetPx,
    signedOffsetPx,
  };
};

const formatMM = (value: number): string => Number.isFinite(value) ? value.toFixed(2) : '—';

export const OcularBiometryStation: React.FC<OcularBiometryProps> = ({
  hirschbergMM,
  setHirschbergMM,
  hirschbergRecorded,
  setHirschbergRecorded,
  mrd1MM,
  setMrd1MM,
  mrd1Recorded,
  setMrd1Recorded,
  triageOcularFlag,
  setTriageOcularFlag,
  aiQualityFlag,
  setAIQualityFlag,
  asthenopiaScore,
  setAsthenopiaScore,
  externalEyeFindings,
  setExternalEyeFindings,
  setExternalEyeOther,
  externalEyeScreened,
  setExternalEyeScreened,
  onEyePhotoCaptured,
  consentFlashPhoto = 1,
}) => {
  const { notify } = useFeedback();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const previewRef = useRef<HTMLDivElement | null>(null);
  const hadRetakeRef = useRef(false);
  const lidWarningShownRef = useRef(false);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const loupeHideTimerRef = useRef<number | null>(null);
  const cameraTrackRef = useRef<MediaStreamTrack | null>(null);
  const cameraCapabilitiesRef = useRef<ExtendedTrackCapabilities | null>(null);
  const cameraLockedRef = useRef(false);
  const stabilityMonitorRef = useRef<number | null>(null);
  const stabilitySampleCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const burstActiveRef = useRef(false);
  const stabilityTrackerRef = useRef<StabilityTracker>({
    previous: null,
    previousMean: 0,
    smoothedMotion: 1,
    stableSince: 0,
    state: 'idle',
    locked: false,
    locking: false,
    lockedAt: 0,
    unstableStreak: 0,
    lockSuppressedUntil: 0,
  });

  /**
   * Phase 5: the stream lifecycle (frozen 4-tier constraint ladder, 350 ms
   * Camera2 HAL cooldown, secure-context gate, calm Arabic errors) lives in
   * `useOcularCamera`. Torch / zoom / stability stay local to this station.
   */
  const streamReadyRef = useRef<(stream: MediaStream) => void>(() => {});
  const ocularCamera = useOcularCamera({
    videoRef,
    onStreamReady: (stream) => streamReadyRef.current(stream),
  });
  const cameraActive = ocularCamera.state === 'live';
  const cameraStarting = ocularCamera.state === 'starting';
  const cameraError = ocularCamera.errorMessage;
  /** Rear camera by default: higher resolution and the correct view for examining a child. */
  const cameraFacingMode = ocularCamera.facingMode;
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [zoomSupported, setZoomSupported] = useState(false);
  const [zoomLevel, setZoomLevel] = useState<1 | 1.5 | 2>(1);
  const [uploadLoading, setUploadLoading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [loupe, setLoupe] = useState<{ x: number; y: number; width: number; height: number } | null>(null);
  const [userImage, setUserImage] = useState<HTMLImageElement | null>(null);
  const [isShutterActive, setIsShutterActive] = useState(false);
  const [stabilityState, setStabilityState] = useState<StabilityState>('idle');
  const [cameraLockLabel, setCameraLockLabel] = useState('');
  const [burstActive, setBurstActive] = useState(false);
  const [captureEnhancement, setCaptureEnhancement] = useState<'none' | 'enhanced' | 'dark' | 'overexposed'>('none');
  const [liveLowLight, setLiveLowLight] = useState(false);
  const liveLowLightRef = useRef(false);

  const [autoStatus, setAutoStatus] = useState<AutoStatus>('idle');
  const [autoMessage, setAutoMessage] = useState('');
  const [qualityState, setQualityState] = useState<QualityState>('idle');
  const [qualityMessage, setQualityMessage] = useState('');

  const [analysis, setAnalysis] = useState<OcularFrameAnalysis | null>(null);
  const [auditPoints, setAuditPoints] = useState<Record<EyeKey, AuditPointSet>>(emptyAuditPoints);
  const [auditType, setAuditType] = useState<AuditPointType>('pupil');
  const [manualMode, setManualMode] = useState(false);
  const [manualStepIndex, setManualStepIndex] = useState(0);

  const [symptomSquint, setSymptomSquint] = useState(false);
  const [symptomTilt, setSymptomTilt] = useState(false);
  const [symptomRub, setSymptomRub] = useState(false);
  const [symptomClose, setSymptomClose] = useState(false);
  const [symptomHeadache, setSymptomHeadache] = useState(false);
  /** Explicit no/yes gate: score 0 alone cannot tell "not asked" from "no signs". */
  const [symptomGate, setSymptomGate] = useState<'NO' | 'YES' | null>(asthenopiaScore > 0 ? 'YES' : null);

  const [externalEyeGateAbnormal, setExternalEyeGateAbnormal] = useState(false);

  useEffect(() => {
    let count = 0;
    if (symptomSquint) count += 1;
    if (symptomTilt) count += 1;
    if (symptomRub) count += 1;
    if (symptomClose) count += 1;
    if (symptomHeadache) count += 1;
    setAsthenopiaScore(count);
  }, [symptomSquint, symptomTilt, symptomRub, symptomClose, symptomHeadache, setAsthenopiaScore]);

  useEffect(() => {
    if (!hirschbergRecorded || !mrd1Recorded) return;
    const hasStrabismus = hirschbergMM >= STRABISMUS_MM_GTE;
    const hasPtosis = mrd1MM < PTOSIS_MRD1_LT;
    if (hasStrabismus && hasPtosis) {
      setTriageOcularFlag(3);
    } else if (hasStrabismus) {
      setTriageOcularFlag(1);
    } else if (hasPtosis) {
      setTriageOcularFlag(2);
    } else {
      setTriageOcularFlag(0);
    }
  }, [hirschbergMM, mrd1MM, hirschbergRecorded, mrd1Recorded, setTriageOcularFlag]);

  useEffect(() => () => {
    if (stabilityMonitorRef.current !== null) {
      window.clearTimeout(stabilityMonitorRef.current);
      stabilityMonitorRef.current = null;
    }
    if (loupeHideTimerRef.current !== null) {
      window.clearTimeout(loupeHideTimerRef.current);
      loupeHideTimerRef.current = null;
    }
    const video = videoRef.current;
    if (video?.srcObject) {
      const stream = video.srcObject as MediaStream;
      stream.getTracks().forEach((track) => track.stop());
    }
  }, []);

  const stopStabilityMonitor = useCallback(() => {
    if (stabilityMonitorRef.current !== null) {
      window.clearTimeout(stabilityMonitorRef.current);
      stabilityMonitorRef.current = null;
    }
    stabilitySampleCanvasRef.current = null;
    stabilityTrackerRef.current = {
      previous: null,
      previousMean: 0,
      smoothedMotion: 1,
      stableSince: 0,
      state: 'idle',
      locked: false,
      locking: false,
      lockedAt: 0,
      unstableStreak: 0,
      lockSuppressedUntil: 0,
    };
    liveLowLightRef.current = false;
    setLiveLowLight(false);
    setStabilityState('idle');
  }, []);

  const stopCamera = useCallback(() => {
    stopStabilityMonitor();
    // The hook owns the stream: it stops every track and nulls srcObject.
    ocularCamera.stop();
    cameraTrackRef.current = null;
    cameraCapabilitiesRef.current = null;
    cameraLockedRef.current = false;
    setCameraLockLabel('');
    setTorchOn(false);
    setTorchSupported(false);
    setZoomSupported(false);
    setZoomLevel(1);
  }, [stopStabilityMonitor, ocularCamera.stop]);

  /**
   * Applies HVID-normalized geometry to the two validated ocular fields.
   * The measured values are always clamped into the admissible pediatric range.
   */
  const applyMetricsFromAudit = useCallback((
    points: Record<EyeKey, AuditPointSet>,
    source: OcularFrameAnalysis,
    manual: boolean,
  ): OcularApplyResult => {
    const od = toEyeLandmarks('OD', points.OD, source.landmarks.OD);
    const os = toEyeLandmarks('OS', points.OS, source.landmarks.OS);

    if (od.offsetPx === null && os.offsetPx === null) {
      return { applied: false, mrdAvailable: false };
    }

    const net = computeNetHirschberg({ OD: od, OS: os }, source.mmPerPx);
    const mrdCandidates = [
      computeMRD1FromLandmarks(od, source.mmPerPx),
      computeMRD1FromLandmarks(os, source.mmPerPx),
    ].filter((value): value is number => value !== null);

    // MRD₁ is only committed when a lid margin was actually detected or tapped.
    // Never fabricate a lid distance from a missing landmark.
    const mrdAvailable = mrdCandidates.length > 0;
    const validated = validateOcularRanges(
      net.hirschbergAsymMm,
      mrdAvailable ? Math.min(...mrdCandidates) : mrd1MM,
    );

    setHirschbergMM(validated.hirschbergMM);
    setHirschbergRecorded(true);

    if (mrdAvailable) {
      setMrd1MM(validated.mrd1MM);
      setMrd1Recorded(true);
    } else if (!mrd1Recorded) {
      lidWarningShownRef.current = true;
    }

    setAIQualityFlag(manual ? 3 : (hadRetakeRef.current ? 2 : 1));

    return { applied: true, mrdAvailable };
  }, [mrd1MM, mrd1Recorded, setAIQualityFlag, setHirschbergMM, setHirschbergRecorded, setMrd1MM, setMrd1Recorded]);

  /**
   * Commits one analysed frame.
   *
   * The blur / glare checks are **soft advisories only**: the photo is always
   * kept and the measurements are always committed so a classroom capture is
   * never thrown away by an automatic score. The examiner can still refine the
   * pupil / reflex markers with one tap on the overlay.
   */
  const commitAnalysisResult = useCallback((
    result: OcularFrameAnalysis,
    options: { manual?: boolean; burstCount?: number } = {},
  ): boolean => {
    const manual = options.manual ?? false;
    const burstCount = options.burstCount ?? result.burstCount ?? 1;
    const nextPoints = pointsFromAnalysis(result);
    setAnalysis(result);
    setAuditPoints(nextPoints);

    // Quality is a soft advisory, never a gate: the photo and measurements are
    // always kept. The compact status panel explains what to do next.
    const advisory = result.isBlurred
      ? QUALITY_MESSAGE_BLUR
      : result.hasGlare
        ? QUALITY_MESSAGE_GLARE
        : '';
    setQualityState(advisory ? (result.isBlurred ? 'blur' : 'glare') : 'clear');
    setQualityMessage(advisory);

    const outcome = applyMetricsFromAudit(nextPoints, result, manual);

    if (!outcome.applied) {
      setAutoStatus('error');
      setAutoMessage('لم نجد الحدقة والانعكاس تلقائياً. استخدم التحديد اليدوي المرقّم.');
      setHirschbergRecorded(false);
      setMrd1Recorded(false);
      setAIQualityFlag(0);
      return false;
    }

    const pupilCount = Number(Boolean(nextPoints.OD.pupil)) + Number(Boolean(nextPoints.OS.pupil));
    const reflexCount = Number(Boolean(nextPoints.OD.reflex)) + Number(Boolean(nextPoints.OS.reflex));
    const confidence = Math.round(
      ((result.landmarks.OD.pupilConfidence + result.landmarks.OS.pupilConfidence) / 2) * 100,
    );
    const detectionSummary = pupilCount === 2
      ? reflexCount === 2
        ? `رُصدت الحدقتان والانعكاسان (ثقة ${confidence}%)`
        : reflexCount === 1
          ? 'رُصدت الحدقتان وانعكاس واحد فقط'
          : 'رُصدت الحدقتان ولم يُرصد الانعكاس'
      : `رُصدت ${pupilCount} من الحدقتين`;

    setAutoStatus('done');
    setAutoMessage(
      !outcome.mrdAvailable
        ? `تحليل ذكي محلي: ${detectionSummary}. أكمل MRD₁ يدوياً من الشريط الظاهر.`
        : burstCount > 1
          ? `تحليل ذكي محلي: ${detectionSummary} — دُمجت ${burstCount} إطارات والقياس جاهز.`
          : `تحليل ذكي محلي: ${detectionSummary} — القياس جاهز.`,
    );
    return true;
  }, [
    applyMetricsFromAudit,
    setAIQualityFlag,
    setHirschbergRecorded,
    setMrd1Recorded,
  ]);

  const runAutoDetection = useCallback((
    image: HTMLImageElement | null = userImage,
    manual = false,
  ) => {
    if (!image) {
      notify('يرجى التقاط صورة أو اختيار صورة أولاً.', 'info');
      return;
    }

    setAutoStatus('scanning');
    setAutoMessage('');

    try {
      const result = analyzeOcularFrame(image);
      commitAnalysisResult(result, { manual });
    } catch (error) {
      const message = error instanceof Error
        ? error.message
        : 'تعذر تحليل الصورة. حاول مرة أخرى أو استخدم التحديد اليدوي.';
      setAutoStatus('error');
      setAutoMessage(message);
      setQualityState('idle');
      setAnalysis(createFallbackAnalysis(image));
      setAuditPoints(emptyAuditPoints());
      setHirschbergRecorded(false);
      setMrd1Recorded(false);
      setAIQualityFlag(0);
      notify(message, 'error');
    }
  }, [
    commitAnalysisResult,
    notify,
    setAIQualityFlag,
    setHirschbergRecorded,
    setMrd1Recorded,
    userImage,
  ]);

  /**
   * Produces the diagnostic-clarity JPEG (1024 px / q 0.85 => ~80–150 KB) and
   * hands it to App.tsx, which stores it in IndexedDB keyed by the Child_ID and
   * uploads it to Supabase Storage on the next sync. The blob never enters
   * localStorage, so the offline record store stays small.
   */
  const emitCompressedPhoto = useCallback(async (source: HTMLCanvasElement | HTMLImageElement) => {
    // IRB Option A: no photo is produced when flash-photo consent was refused.
    if (consentFlashPhoto === 0) return;
    if (!onEyePhotoCaptured) return;
    try {
      const { compressImageToBlob, blobToDataUrl } = await import('../utils/imageCompress');
      const blob = await compressImageToBlob(source, 1024, 0.85);
      const dataUrl = await blobToDataUrl(blob);
      onEyePhotoCaptured({ blob, dataUrl });
    } catch (error) {
      console.warn('Eye photo compression failed', error);
    }
  }, [onEyePhotoCaptured, consentFlashPhoto]);

  const processLoadedImage = useCallback(async (image: HTMLImageElement) => {
    // Uploaded phone portraits are frequently underexposed for the same reason
    // as live frames. Normalize once before preview/analysis so both paths use
    // the same enhanced image.
    const enhancement = enhanceLowLightFrame(image);
    const prepared = enhancement.applied ? await canvasToImage(enhancement.canvas) : image;
    setCaptureEnhancement(
      enhancement.after.mean < 0.26
        ? 'dark'
        : enhancement.applied
          ? 'enhanced'
          : enhancement.before.isOverexposed
            ? 'overexposed'
            : 'none',
    );
    setUserImage(prepared);
    setAnalysis(null);
    setAuditPoints(emptyAuditPoints());
    setQualityState('idle');
    setQualityMessage('');
    setAutoStatus('scanning');
    setAutoMessage('جارٍ تحليل الصورة...');
    setAIQualityFlag(0);
    setHirschbergRecorded(false);
    setMrd1Recorded(false);
    setManualMode(false);
    setManualStepIndex(0);
    lidWarningShownRef.current = false;
    void emitCompressedPhoto(prepared);
    window.setTimeout(() => runAutoDetection(prepared), 60);
  }, [emitCompressedPhoto, runAutoDetection, setAIQualityFlag, setHirschbergRecorded, setMrd1Recorded]);

  const configureCameraTrack = useCallback(async (stream: MediaStream, facing: 'user' | 'environment') => {
    const track = stream.getVideoTracks()[0] ?? null;
    cameraTrackRef.current = track;
    cameraCapabilitiesRef.current = null;
    cameraLockedRef.current = false;
    setCameraLockLabel('');
    setTorchOn(false);
    if (!track) {
      setTorchSupported(false);
      return;
    }

    let capabilities: ExtendedTrackCapabilities = {};
    try {
      capabilities = (track.getCapabilities?.() ?? {}) as ExtendedTrackCapabilities;
    } catch {
      capabilities = {};
    }
    cameraCapabilitiesRef.current = capabilities;

    // Keep AE/AF/WB continuous for the entire framing + burst flow. Switching
    // AF to single-shot/locked mode is what parked focus out-of-plane and froze
    // Samsung Camera2 HAL mid-capture (see setCameraLock).
    const continuous: ExtendedTrackConstraintSet = {};
    if (capabilities.focusMode?.includes('continuous')) continuous.focusMode = 'continuous';
    if (capabilities.exposureMode?.includes('continuous')) continuous.exposureMode = 'continuous';
    if (capabilities.whiteBalanceMode?.includes('continuous')) continuous.whiteBalanceMode = 'continuous';
    if (Object.keys(continuous).length > 0) {
      await applyAdvancedTrackConstraints(track, continuous);
    }

    // Torch / flash: expose the manual toggle on the rear camera. It is switched
    // on automatically only when the first preview sample is genuinely dark
    // (see startCamera), so daylight captures do not get an unnecessary glare
    // source aimed at the child's cornea.
    const supportsTorch = capabilities.torch === true && facing === 'environment';
    setTorchSupported(supportsTorch);
    setTorchOn(false);

    // Zoom: S24 Ultra / iPhone expose a { min, max, step } range. The pill only
    // appears when the hardware can actually reach ~2×; the default stays 1×
    // so the safe 1.0 m protocol distance is never silently changed.
    const zoomCap = capabilities.zoom && typeof capabilities.zoom === 'object'
      ? capabilities.zoom
      : null;
    const supportsZoom = Boolean(
      zoomCap && Number.isFinite(zoomCap.max) && (zoomCap.max ?? 0) >= 1.8,
    );
    setZoomSupported(supportsZoom);
    setZoomLevel(1);
    if (supportsZoom) {
      await applyAdvancedTrackConstraints(track, { zoom: Math.max(1, zoomCap?.min ?? 1) });
    }
  }, []);

  /** One-tap torch toggle (rear camera only). */
  const toggleTorch = useCallback(async () => {
    const track = cameraTrackRef.current;
    if (!track || track.readyState !== 'live') return;
    const next = !torchOn;
    const applied = await applyAdvancedTrackConstraints(track, { torch: next });
    if (applied.includes('torch')) {
      setTorchOn(next);
    } else {
      setTorchSupported(false);
      setTorchOn(false);
    }
  }, [torchOn]);

  /**
   * 1× ↔ 2× zoom pill. Examiners keep the 1.0 m protocol distance and tap 2×
   * to frame the eyes closely on S24 Ultra / iPhone instead of walking in and
   * breaking the calibration distance.
   */
  const toggleZoom = useCallback(async () => {
    const track = cameraTrackRef.current;
    const capabilities = cameraCapabilitiesRef.current;
    const zoomCap = capabilities?.zoom && typeof capabilities.zoom === 'object'
      ? capabilities.zoom
      : null;
    if (!track || track.readyState !== 'live' || !zoomCap) return;
    // Cycle through 1× → 1.5× → 2× → 1×
    const next: 1 | 1.5 | 2 = zoomLevel === 1 ? 1.5 : zoomLevel === 1.5 ? 2 : 1;
    const target = next === 2
      ? Math.min(zoomCap.max ?? 2, 2)
      : next === 1.5
        ? Math.min(zoomCap.max ?? 1.5, Math.max(zoomCap.min ?? 1, 1.5))
        : Math.max(zoomCap.min ?? 1, 1);
    const applied = await applyAdvancedTrackConstraints(track, { zoom: target });
    if (applied.includes('zoom')) {
      setZoomLevel(next);
    }
  }, [zoomLevel]);

  const setCameraLock = useCallback(async (locked: boolean): Promise<boolean> => {
    const track = cameraTrackRef.current;
    if (!track || track.readyState !== 'live') {
      cameraLockedRef.current = false;
      setCameraLockLabel('');
      return false;
    }
    const capabilities = cameraCapabilitiesRef.current;
    if (!capabilities) return false;

    const constraints: ExtendedTrackConstraintSet = {};
    if (locked) {
      // Never switch AF to single-shot/manual during burst capture: Samsung's
      // Camera2 HAL can park focus out-of-plane and freeze the preview. Focus
      // is kept continuous for the entire framing + capture flow; the stability
      // monitor still drives the green "ثابت — جاهز" hint.
      cameraLockedRef.current = false;
      setCameraLockLabel('');
      return false;
    } else {
      if (capabilities.focusMode?.includes('continuous')) constraints.focusMode = 'continuous';
      if (capabilities.exposureMode?.includes('continuous')) constraints.exposureMode = 'continuous';
      if (capabilities.whiteBalanceMode?.includes('continuous')) constraints.whiteBalanceMode = 'continuous';
    }

    if (Object.keys(constraints).length === 0) {
      cameraLockedRef.current = false;
      setCameraLockLabel('');
      return false;
    }

    const appliedKeys = await applyAdvancedTrackConstraints(track, constraints);
    if (!locked) {
      cameraLockedRef.current = false;
      setCameraLockLabel('');
      return appliedKeys.length > 0;
    }

    const focusLocked = appliedKeys.includes('focusMode');
    const label = focusLocked ? 'AF' : '';
    cameraLockedRef.current = Boolean(label);
    setCameraLockLabel(label);
    return Boolean(label);
  }, []);

  /**
   * Frame-to-frame luminance differencing on a tiny 80×45 sample. It detects
   * camera shake and exposure jumps without touching the full-resolution
   * capture path and drives the «ثابت — جاهز» hint. Focus/exposure/white
   * balance deliberately stay continuous — see `setCameraLock` for why the old
   * single-shot lock froze Samsung Camera2 HAL mid-burst.
   */
  const startStabilityMonitor = useCallback(() => {
    stopStabilityMonitor();
    const video = videoRef.current;
    if (!video) return;

    const sampleCanvas = document.createElement('canvas');
    sampleCanvas.width = 80;
    sampleCanvas.height = 45;
    stabilitySampleCanvasRef.current = sampleCanvas;
    const tracker = stabilityTrackerRef.current;
    tracker.state = 'unstable';
    tracker.smoothedMotion = 1;
    setStabilityState('unstable');

    function schedule() {
      if (stabilitySampleCanvasRef.current !== sampleCanvas) return;
      stabilityMonitorRef.current = window.setTimeout(tick, STABILITY_SAMPLE_MS);
    }

    function tick() {
      stabilityMonitorRef.current = null;
      const activeVideo = videoRef.current;
      const canvas = stabilitySampleCanvasRef.current;
      if (!activeVideo || !canvas) return;
      if (activeVideo.readyState < 2 || activeVideo.videoWidth === 0) {
        schedule();
        return;
      }

      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (!context) {
        schedule();
        return;
      }

      context.drawImage(activeVideo, 0, 0, canvas.width, canvas.height);
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
      const luma = new Float32Array(canvas.width * canvas.height);
      let sum = 0;
      for (let index = 0, pixel = 0; index < pixels.length; index += 4, pixel += 1) {
        const value = (0.299 * pixels[index] + 0.587 * pixels[index + 1] + 0.114 * pixels[index + 2]) / 255;
        luma[pixel] = value;
        sum += value;
      }
      const mean = sum / luma.length;
      const lowLight = mean < 0.3;
      if (lowLight !== liveLowLightRef.current) {
        liveLowLightRef.current = lowLight;
        setLiveLowLight(lowLight);
      }
      const now = performance.now();
      const state = stabilityTrackerRef.current;

      if (state.previous && state.previous.length === luma.length) {
        let absoluteDifference = 0;
        for (let index = 0; index < luma.length; index += 1) {
          absoluteDifference += Math.abs(luma[index] - state.previous[index]);
        }
        const frameDelta = absoluteDifference / luma.length;
        const exposureDelta = Math.max(0, Math.abs(mean - state.previousMean) - 0.02);
        const motion = frameDelta + exposureDelta * 0.8;
        state.smoothedMotion = state.smoothedMotion * 0.55 + motion * 0.45;

        const threshold = state.state === 'stable'
          ? STABILITY_UNSTABLE_MOTION
          : STABILITY_STABLE_MOTION;
        const stableNow = state.smoothedMotion < threshold;

        if (stableNow) {
          state.unstableStreak = 0;
          if (state.stableSince === 0) state.stableSince = now;
          const settled = now - state.stableSince >= STABILITY_SETTLE_MS;
          if (state.state !== 'stable' && settled && !burstActiveRef.current) {
            state.state = 'stable';
            setStabilityState('stable');
            // Focus intentionally stays continuous (see setCameraLock): locking
            // AF to single-shot here is what froze the S24 Ultra HAL mid-burst.
          }
        } else {
          state.stableSince = 0;
          state.unstableStreak += 1;
          if (
            state.state === 'stable'
            && state.unstableStreak >= STABILITY_UNSTABLE_STREAK
            && now - state.lockedAt >= CAMERA_LOCK_GRACE_MS
          ) {
            state.state = 'unstable';
            setStabilityState('unstable');
            if (state.locked) {
              state.locked = false;
              state.lockSuppressedUntil = now + CAMERA_LOCK_SUPPRESS_MS;
              void setCameraLock(false);
            }
          }
        }
      }

      state.previous = luma;
      state.previousMean = mean;
      schedule();
    }

    stabilityMonitorRef.current = window.setTimeout(tick, 40);
  }, [setCameraLock, stopStabilityMonitor]);

  /**
   * One automatic torch attempt for a genuinely dark rear-camera scene. Waiting
   * 450 ms lets continuous AE settle first, otherwise the initial dark frames
   * would trigger the flash even in a well-lit room.
   */
  const autoTorchForDarkScene = useCallback(async (stream: MediaStream, facing: 'user' | 'environment') => {
    if (facing !== 'environment' || !cameraCapabilitiesRef.current?.torch) return;
    await waitFor(450);
    const track = stream.getVideoTracks()[0] ?? null;
    const video = videoRef.current;
    if (!track || !video || cameraTrackRef.current !== track || track.readyState !== 'live') return;
    const mean = sampleVideoLuminance(video);
    if (mean === null || mean >= 0.33) return;
    const applied = await applyAdvancedTrackConstraints(track, { torch: true });
    if (applied.includes('torch') && cameraTrackRef.current === track) {
      setTorchOn(true);
    }
  }, []);

  /**
   * Phase 5: post-processing bridge. When `useOcularCamera` commits a live
   * stream, run the station-specific track configuration, stability monitor
   * and auto-torch (kept local because they depend on this station's refs).
   */
  useEffect(() => {
    streamReadyRef.current = (stream) => {
      void configureCameraTrack(stream, cameraFacingMode);
      startStabilityMonitor();
      void autoTorchForDarkScene(stream, cameraFacingMode);
    };
  }, [cameraFacingMode, configureCameraTrack, startStabilityMonitor, autoTorchForDarkScene]);

  /**
   * Phase 5: thin wrapper around the hook. The hook owns the 4-tier constraint
   * ladder, the 350 ms HAL cooldown, the secure-context gate and the Arabic
   * error messages; this station only resets its local track/stability state
   * and lets `streamReadyRef` run the post-processing (track configuration,
   * stability monitor, auto-torch) once a stream is live.
   */
  const startCamera = useCallback(async (facing: 'user' | 'environment' = cameraFacingMode) => {
    if (cameraStarting || burstActiveRef.current) return;
    stopStabilityMonitor();
    setUploadError('');
    cameraTrackRef.current = null;
    cameraCapabilitiesRef.current = null;
    cameraLockedRef.current = false;
    setCameraLockLabel('');
    const ok = await ocularCamera.start(facing);
    if (!ok) {
      // The hook already surfaced a calm Arabic message; mirror it locally.
      notify(ocularCamera.errorMessage || 'تعذر فتح الكاميرا. استخدم زر رفع الصورة.', 'error');
    }
    return ok;
  }, [cameraStarting, cameraFacingMode, ocularCamera, stopStabilityMonitor]);

  /** One-tap switch between the rear and the front camera. */
  const toggleCameraFacing = () => {
    stopStabilityMonitor();
    void ocularCamera.toggleFacing();
  };

  /**
   * 3-frame full-resolution burst (0 / 150 / 300 ms). Each frame is analysed
   * independently and the landmark coordinates are spatially median-fused.
   */
  const capturePhoto = async () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) {
      notify('انتظر ثانية حتى تبدأ معاينة الكاميرا.', 'info');
      return;
    }
    if (burstActiveRef.current) return;

    burstActiveRef.current = true;
    setBurstActive(true);
    setIsShutterActive(true);
    window.setTimeout(() => setIsShutterActive(false), 220);
    setAutoStatus('scanning');
    setAutoMessage(`جارٍ التقاط ${BURST_FRAME_COUNT} إطارات كاملة الدقة ودمجها مكانياً...`);

    try {
      // Focus stays continuous for the whole burst: switching to single-shot
      // right before capture froze AF out-of-plane on Samsung Camera2 HAL.
      const frames: HTMLCanvasElement[] = [];
      for (let index = 0; index < BURST_FRAME_COUNT; index += 1) {
        if (index > 0) {
          await waitFor(BURST_INTERVAL_MS);
          // Yield to the event loop between full-resolution grabs so mobile
          // Safari/Chrome can paint the preview and process touch input instead
          // of freezing the page for the whole burst.
          await new Promise<void>((resolve) => {
            if (typeof window.requestAnimationFrame === 'function') {
              window.requestAnimationFrame(() => resolve());
            } else {
              window.setTimeout(resolve, 16);
            }
          });
        }
        const frame = captureVideoFrame(video);
        if (frame) frames.push(frame);
      }
      if (frames.length === 0) {
        throw new Error('تعذر التقاط إطار صالح من الكاميرا. أعد المحاولة أو استخدم رفع الصورة.');
      }

      setAutoMessage(`جارٍ تحليل ${frames.length} إطارات واستخراج الحدقة والانعكاس...`);
      await waitFor(0);
      const analyses = frames.map((frame) => analyzeOcularFrame(frame));

      // Choose the sharpest frame among the adequately exposed ones. Picking by
      // sharpness alone can select the first frame while AE is still settling
      // into a dark exposure; the ±0.18 luminance window keeps that frame out.
      const exposureMeans = analyses.map((item) => item.exposureBefore.mean);
      const bestMean = Math.max(...exposureMeans);
      const eligible = analyses
        .map((_, index) => index)
        .filter((index) => exposureMeans[index] >= bestMean - 0.18);
      const pool = eligible.length > 0 ? eligible : analyses.map((_, index) => index);
      const sharpestIndex = pool.reduce(
        (bestIndex, index) => (
          analyses[index].sharpness > analyses[bestIndex].sharpness ? index : bestIndex
        ),
        pool[0],
      );

      // Lift the stored/displayed frame out of underexposure once. The tone
      // curve is monotonic, so pupil/reflex geometry is unchanged; the JPEG the
      // record keeps is the same image the examiner reviews in the HUD.
      const enhancement = enhanceLowLightFrame(frames[sharpestIndex]);
      const preview = await canvasToImage(enhancement.canvas);
      setCaptureEnhancement(
        enhancement.after.mean < 0.26
          ? 'dark'
          : enhancement.applied
            ? 'enhanced'
            : enhancement.before.isOverexposed
              ? 'overexposed'
              : 'none',
      );

      let merged = mergeOcularAnalyses(analyses);
      if (enhancement.applied) {
        const enhancedAnalysis = analyzeOcularFrame(enhancement.canvas);
        const landmarkCount = (result: OcularFrameAnalysis): number =>
          Number(Boolean(result.landmarks.OD.pupil))
          + Number(Boolean(result.landmarks.OS.pupil))
          + Number(Boolean(result.landmarks.OD.reflex))
          + Number(Boolean(result.landmarks.OS.reflex));
        if (landmarkCount(enhancedAnalysis) > landmarkCount(merged)) {
          merged = {
            ...enhancedAnalysis,
            exposureBefore: merged.exposureBefore,
            exposureEnhanced: true,
          };
        }
      }

      stopCamera();
      if (userImage) hadRetakeRef.current = true;
      setUserImage(preview);
      setAnalysis(merged);
      setAuditPoints(pointsFromAnalysis(merged));
      setQualityState('idle');
      setQualityMessage('');
      setAIQualityFlag(0);
      setHirschbergRecorded(false);
      setMrd1Recorded(false);
      setManualMode(false);
      setManualStepIndex(0);
      lidWarningShownRef.current = false;
      setAutoStatus('scanning');
      setAutoMessage(`تم دمج ${frames.length} إطارات — جارٍ استخراج القياس...`);
      await waitFor(0);
      // The photo is always captured with a single tap: compress the sharpest
      // full-resolution frame straight away, before any quality advisory.
      // The stored record frames the eyes (2:1 band) when both were detected;
      // the Step 3 preview keeps the full frame so HUD coordinates stay exact.
      void emitCompressedPhoto(cropFrameEyeBand(enhancement.canvas));
      commitAnalysisResult(merged, { burstCount: frames.length });
    } catch (error) {
      const message = error instanceof Error
        ? error.message
        : 'تعذر التقاط الصورة. حاول مرة أخرى أو استخدم رفع الصورة.';
      setAutoStatus('error');
      setAutoMessage(message);
      setQualityState('idle');
      notify(message, 'error');
    } finally {
      setIsShutterActive(false);
      burstActiveRef.current = false;
      setBurstActive(false);
      void setCameraLock(false);
    }
  };

  /**
   * Upload/camera-file path with full error handling. Every asynchronous step
   * (file read, decode, portrait crop, enhancement/analysis) is wrapped so a
   * corrupt HEIC or a WebView that refuses the picker shows a real message and
   * an immediate spinner instead of an empty, frozen capture card.
   */
  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    if (file.type && !file.type.startsWith('image/')) {
      const message = 'الملف المختار ليس صورة. اختر صورة JPG أو PNG.';
      setUploadError(message);
      notify(message, 'error');
      return;
    }

    setUploadLoading(true);
    setUploadError('');
    setAutoStatus('scanning');
    setAutoMessage('جارٍ تجهيز الصورة المختارة...');

    try {
      const dataUrl = await readFileAsDataUrl(file);
      const image = await loadImageElement(dataUrl);
      stopCamera();
      if (userImage) hadRetakeRef.current = true;
      const cropped = await cropUploadedEyeBand(image);
      await processLoadedImage(cropped ?? image);
    } catch (error) {
      const message = error instanceof Error && error.message
        ? error.message
        : 'تعذر فتح الصورة المختارة. جرّب صورة أخرى أو استخدم الكاميرا.';
      setUploadError(message);
      setAutoStatus('error');
      setAutoMessage(message);
      setQualityState('idle');
      setQualityMessage('');
      notify(message, 'error');
    } finally {
      setUploadLoading(false);
    }
  };

  const resetImage = () => {
    stopCamera();
    setUserImage(null);
    setAnalysis(null);
    setAuditPoints(emptyAuditPoints());
    setQualityState('idle');
    setQualityMessage('');
    setAutoStatus('idle');
    setAutoMessage('');
    setUploadError('');
    setLoupe(null);
    if (loupeHideTimerRef.current !== null) {
      window.clearTimeout(loupeHideTimerRef.current);
      loupeHideTimerRef.current = null;
    }
    setManualMode(false);
    setManualStepIndex(0);
    hadRetakeRef.current = false;
    lidWarningShownRef.current = false;
    setCaptureEnhancement('none');
    setAIQualityFlag(0);
    setHirschbergRecorded(false);
    setMrd1Recorded(false);
  };

  const startManualMode = () => {
    if (!userImage) return;
    const firstMissing = MANUAL_LANDMARK_STEPS.findIndex((step) => !auditPoints[step.eye][step.type]);
    const startIndex = firstMissing >= 0 ? firstMissing : 0;
    setManualMode(true);
    setManualStepIndex(startIndex);
    setAuditType(MANUAL_LANDMARK_STEPS[startIndex].type);
    setQualityState('clear');
    setQualityMessage('');
    setAutoStatus('idle');
    setAutoMessage('');
  };

  const cancelManualMode = () => {
    setManualMode(false);
    setManualStepIndex(0);
    setAutoMessage('');
  };

  const skipManualStep = () => {
    const nextIndex = MANUAL_LANDMARK_STEPS.findIndex((step, index) => (
      index > manualStepIndex && !auditPoints[step.eye][step.type]
    ));
    if (nextIndex >= 0) {
      setManualStepIndex(nextIndex);
      setAuditType(MANUAL_LANDMARK_STEPS[nextIndex].type);
    } else {
      setManualMode(false);
    }
  };

  /** Shows the floating 2.5× loupe above the finger while refining a point. */
  const showLoupeAt = (clientX: number, clientY: number) => {
    const target = previewRef.current;
    if (!target) return;
    const rect = target.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    setLoupe({
      x: Math.max(8, Math.min(rect.width - 8, clientX - rect.left)),
      y: Math.max(8, Math.min(rect.height - 8, clientY - rect.top)),
      width: rect.width,
      height: rect.height,
    });
    if (loupeHideTimerRef.current !== null) {
      window.clearTimeout(loupeHideTimerRef.current);
      loupeHideTimerRef.current = null;
    }
  };

  const scheduleLoupeHide = () => {
    if (loupeHideTimerRef.current !== null) window.clearTimeout(loupeHideTimerRef.current);
    loupeHideTimerRef.current = window.setTimeout(() => {
      setLoupe(null);
      loupeHideTimerRef.current = null;
    }, 900);
  };

  const handlePreviewPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!userImage) return;
    const target = previewRef.current;
    if (!target) return;

    const source = analysis ?? createFallbackAnalysis(userImage);
    if (!analysis) setAnalysis(source);

    const rect = target.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    showLoupeAt(event.clientX, event.clientY);

    const x = ((event.clientX - rect.left) / rect.width) * ANALYSIS_WIDTH;
    const y = ((event.clientY - rect.top) / rect.height) * ANALYSIS_HEIGHT;
    if (x < 0 || x > ANALYSIS_WIDTH || y < 0 || y > ANALYSIS_HEIGHT) return;

    const manualStep = manualMode ? MANUAL_LANDMARK_STEPS[manualStepIndex] : null;
    const eye = manualStep?.eye
      ?? eyeAtAnalysisPoint({ x, y })
      ?? (x < ANALYSIS_WIDTH / 2 ? 'OD' : 'OS');
    const pointType = manualStep?.type ?? auditType;
    const point: ImagePoint = {
      x: Math.max(0, Math.min(ANALYSIS_WIDTH, x)),
      y: Math.max(0, Math.min(ANALYSIS_HEIGHT, y)),
    };

    const nextPoints: Record<EyeKey, AuditPointSet> = {
      ...auditPoints,
      [eye]: {
        ...auditPoints[eye],
        [pointType]: point,
      },
    };

    setAuditPoints(nextPoints);
    const outcome = applyMetricsFromAudit(nextPoints, source, true);

    if (manualMode && manualStep) {
      const nextIndex = MANUAL_LANDMARK_STEPS.findIndex((step, index) => (
        index > manualStepIndex && !nextPoints[step.eye][step.type]
      ));
      if (nextIndex >= 0) {
        setManualStepIndex(nextIndex);
        setAuditType(MANUAL_LANDMARK_STEPS[nextIndex].type);
      } else {
        setManualMode(false);
      }
    }

    if (outcome.applied) {
      setQualityState('clear');
      setQualityMessage('');
      setAutoStatus('done');
      const pointLabel = pointType === 'pupil' ? 'الحدقة' : pointType === 'reflex' ? 'الانعكاس' : 'الجفن';
      setAutoMessage(outcome.mrdAvailable
        ? `تم تسجيل ${pointLabel} يدوياً — القياس جاهز.`
        : `تم تسجيل ${pointLabel} يدوياً. أكمل حد الجفن أو اضبط MRD₁ من الشريط.`);
    } else {
      setQualityState('clear');
      setQualityMessage('');
      setAutoStatus('idle');
      setAutoMessage('تم تسجيل النقطة. أكمل النقطة التالية في التسلسل.');
    }
  };

  const handlePreviewPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!manualMode && autoStatus !== 'error') return;
    if (event.pointerType !== 'mouse' && event.buttons === 0) return;
    showLoupeAt(event.clientX, event.clientY);
  };

  const toggleFinding = (id: string) => {
    setExternalEyeScreened(true);
    if (id === 'NONE') {
      setExternalEyeFindings([]);
      return;
    }
    setExternalEyeFindings(
      externalEyeFindings.includes(id)
        ? externalEyeFindings.filter((item) => item !== id)
        : [...externalEyeFindings, id],
    );
  };

  const applyClinicalPreset = (preset: ClinicalPreset) => {
    setHirschbergMM(preset.hirschbergMM);
    setMrd1MM(preset.mrd1MM);
    setHirschbergRecorded(true);
    setMrd1Recorded(true);
    setAIQualityFlag(3);
    setAutoMessage(`تم تطبيق القيم الجاهزة: ${preset.label}. راجعها قبل المتابعة.`);
  };

  const applyHealthyExternalEye = () => {
    setExternalEyeGateAbnormal(false);
    setExternalEyeFindings([]);
    setExternalEyeOther('');
    setExternalEyeScreened(true);
  };

  const clearSymptoms = () => {
    setSymptomSquint(false);
    setSymptomTilt(false);
    setSymptomRub(false);
    setSymptomClose(false);
    setSymptomHeadache(false);
    setSymptomGate('NO');
  };

  const toggleSymptom = (key: (typeof ASTHENOPIA_SIGNS)[number]['key']) => {
    if (key === 'squint') setSymptomSquint((value) => !value);
    if (key === 'tilt') setSymptomTilt((value) => !value);
    if (key === 'rub') setSymptomRub((value) => !value);
    if (key === 'close') setSymptomClose((value) => !value);
    if (key === 'headache') setSymptomHeadache((value) => !value);
    setSymptomGate('YES');
  };

  const symptomSelected = (key: (typeof ASTHENOPIA_SIGNS)[number]['key']): boolean => {
    if (key === 'squint') return symptomSquint;
    if (key === 'tilt') return symptomTilt;
    if (key === 'rub') return symptomRub;
    if (key === 'close') return symptomClose;
    return symptomHeadache;
  };

  const hasSuspicion = hirschbergRecorded && mrd1Recorded && (hirschbergMM >= STRABISMUS_MM_GTE || mrd1MM < PTOSIS_MRD1_LT);
  const bothRecorded = hirschbergRecorded && mrd1Recorded;
  const alignmentState = !bothRecorded ? 'idle' : hasSuspicion ? 'warn' : 'pass';
  const prismDiopters = convertHirschbergToPrism(hirschbergMM);
  const showMrdQuickConfirm = consentFlashPhoto !== 0 && hirschbergRecorded && !mrd1Recorded;
  const showLoupe = Boolean(userImage) && loupe !== null;

  // Match the loupe background to the <img> cover rendering exactly: the image
  // is scaled to cover the 2:1 frame, centred, and overflow-cropped. Using the
  // naive box size would stretch the photo and put the crosshair off-target.
  const loupeLens = (() => {
    if (!userImage || !loupe || loupe.width <= 0 || loupe.height <= 0) return null;
    const imageWidth = userImage.naturalWidth || userImage.width;
    const imageHeight = userImage.naturalHeight || userImage.height;
    if (!imageWidth || !imageHeight) return null;
    const coverScale = Math.max(loupe.width / imageWidth, loupe.height / imageHeight);
    const renderWidth = imageWidth * coverScale;
    const renderHeight = imageHeight * coverScale;
    const offsetX = (loupe.width - renderWidth) / 2;
    const offsetY = (loupe.height - renderHeight) / 2;
    const zoom = 2.5;
    return {
      backgroundSize: `${renderWidth * zoom}px ${renderHeight * zoom}px`,
      backgroundPosition: `${56 - (loupe.x - offsetX) * zoom}px ${56 - (loupe.y - offsetY) * zoom}px`,
    };
  })();

  const manualStep = manualMode ? MANUAL_LANDMARK_STEPS[manualStepIndex] : null;
  const manualCompletedCount = MANUAL_LANDMARK_STEPS.filter((step) => (
    Boolean(auditPoints[step.eye][step.type])
  )).length;

  const renderEyeAuditHud = (eye: EyeKey) => {
    const points = auditPoints[eye];
    return (
      <g key={eye}>
        {points.pupil && (
          <g>
            <line
              x1={points.pupil.x - 12}
              y1={points.pupil.y}
              x2={points.pupil.x + 12}
              y2={points.pupil.y}
              stroke="#ef4444"
              strokeWidth="2.5"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
            <line
              x1={points.pupil.x}
              y1={points.pupil.y - 12}
              x2={points.pupil.x}
              y2={points.pupil.y + 12}
              stroke="#ef4444"
              strokeWidth="2.5"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
            <circle
              cx={points.pupil.x}
              cy={points.pupil.y}
              r="5"
              fill="none"
              stroke="#ef4444"
              strokeWidth="1.5"
              vectorEffect="non-scaling-stroke"
            />
            <text x={points.pupil.x + 16} y={points.pupil.y - 12} fill="#fecaca" fontSize="12" fontWeight="800" stroke="#450a0a" strokeWidth="2.5" paintOrder="stroke">
              {eye}
            </text>
          </g>
        )}
        {points.reflex && (
          <g>
            <circle
              cx={points.reflex.x}
              cy={points.reflex.y}
              r="8"
              fill="rgba(34,211,238,0.16)"
              stroke="#22d3ee"
              strokeWidth="2"
              vectorEffect="non-scaling-stroke"
            />
            <circle cx={points.reflex.x} cy={points.reflex.y} r="2.7" fill="#22d3ee" />
          </g>
        )}
        {points.eyelid && (
          <g>
            <line
              x1={points.eyelid.x - 11}
              y1={points.eyelid.y}
              x2={points.eyelid.x + 11}
              y2={points.eyelid.y}
              stroke="#fbbf24"
              strokeWidth="2"
              strokeDasharray="3 2"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
            <circle cx={points.eyelid.x} cy={points.eyelid.y} r="2.6" fill="#fbbf24" />
          </g>
        )}
      </g>
    );
  };

  const renderExternalEyeGate = () => (
    <div className="ocular-gate">
      <span className="ocular-gate__label"><Eye size={15} aria-hidden="true" /> العين الخارجية</span>
      <div className="choice-pills">
        <button
          type="button"
          className="choice-pill"
          data-tone="pass"
          aria-pressed={externalEyeScreened && externalEyeFindings.length === 0 && !externalEyeGateAbnormal}
          onClick={applyHealthyExternalEye}
        >
          <CheckCircle2 size={14} aria-hidden="true" /> سليمة
        </button>
        <button
          type="button"
          className="choice-pill"
          data-tone="warn"
          aria-pressed={externalEyeGateAbnormal}
          onClick={() => {
            setExternalEyeGateAbnormal(true);
            setExternalEyeScreened(true);
          }}
        >
          <AlertCircle size={14} aria-hidden="true" /> علامة
        </button>
      </div>
    </div>
  );

  const renderExternalFindings = () => externalEyeGateAbnormal && (
    <div className="external-gate-chips" role="group" aria-label="ملاحظات الفحص الخارجي">
      {EYE_FINDINGS.map((finding) => {
        const selected = externalEyeFindings.includes(finding.id);
        return (
          <button
            key={finding.id}
            type="button"
            aria-pressed={selected}
            onClick={() => toggleFinding(finding.id)}
            className={`external-gate-chip external-gate-chip--${finding.tone}`}
          >
            <span>{finding.short}</span>
            {selected && <CheckCircle2 size={16} aria-hidden="true" />}
          </button>
        );
      })}
    </div>
  );

  const renderSymptomGate = () => (
    <div className="ocular-gate">
      <span className="ocular-gate__label"><Sparkles size={15} aria-hidden="true" /> أعراض إجهاد</span>
      <div className="choice-pills">
        <button
          type="button"
          className="choice-pill"
          data-tone="pass"
          aria-pressed={symptomGate === 'NO'}
          onClick={clearSymptoms}
        >
          لا
        </button>
        <button
          type="button"
          className="choice-pill"
          data-tone="warn"
          aria-pressed={symptomGate === 'YES'}
          onClick={() => setSymptomGate('YES')}
        >
          نعم
        </button>
      </div>
    </div>
  );

  const renderSymptomChips = () => symptomGate === 'YES' && (
    <div className="symptom-chips" role="group" aria-label="أعراض الإجهاد البصري">
      {ASTHENOPIA_SIGNS.map((item) => {
        const selected = symptomSelected(item.key);
        return (
          <button
            key={item.key}
            type="button"
            aria-pressed={selected}
            onClick={() => toggleSymptom(item.key)}
            className={`symptom-chip${selected ? ' is-active' : ''}`}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );

  // ============================================================
  // SINGLE CLEAN RENDER — zero duplicate cards, zero deadlocks
  // ============================================================
  return (
    <div className="ocular-layout">
      {/* ===== CAMERA CAPTURE CARD (only when photo consent granted) ===== */}
      {consentFlashPhoto !== 0 && (
        <section className="m3-card card-pad ocular-capture-card">
          <div className="card-head card-head--tight">
            <h2 className="card-head__title">
              <Camera size={19} aria-hidden="true" />
              صورة العين
            </h2>
            <span className="pill pill--neutral">
              <ShieldCheck size={13} aria-hidden="true" />
              محلي
            </span>
          </div>

          <div className={`capture-stage${cameraActive ? ' is-live' : ''}`}>
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className={`capture-video${cameraActive ? ' is-active' : ''}${cameraFacingMode === 'user' ? ' is-mirrored' : ''}`}
            />
            {cameraActive ? (
              <>
                {/* State 1 — calm top bar with exactly THREE indicators only:
                    lighting · stability · flash. */}
                <div
                  className="capture-live-topbar"
                  role="status"
                  aria-live="polite"
                  aria-label="مؤشرات الالتقاط"
                >
                  <span className={`capture-live-chip ${liveLowLight ? 'is-warn' : 'is-ok'}`}>
                    <Sun size={13} aria-hidden="true" />
                    {liveLowLight ? 'إضاءة منخفضة' : 'إضاءة جيدة'}
                  </span>
                  <span className={`capture-live-chip is-${stabilityState}${burstActive ? ' is-bursting' : ''}`}>
                    <Activity size={13} aria-hidden="true" />
                    {burstActive
                      ? 'جارٍ الالتقاط…'
                      : stabilityState === 'stable'
                        ? 'ثابت'
                        : stabilityState === 'unstable'
                          ? 'ثبّت الكاميرا'
                          : 'جاري التثبيت'}
                  </span>
                  <span className={`capture-live-chip ${torchOn ? 'is-on' : 'is-idle'}`}>
                    <Zap size={13} aria-hidden="true" />
                    {torchOn ? 'الفلاش مفعّل' : torchSupported ? 'الفلاش جاهز' : 'الفلاش تلقائي'}
                  </span>
                </div>

                {/* Clean oval two-eye guide (lightweight SVG) + 0.8–1.0 m hint. */}
                <div className="capture-eye-guide" aria-hidden="true">
                  <svg viewBox="0 0 600 300" preserveAspectRatio="xMidYMid meet">
                    <ellipse cx="300" cy="150" rx="236" ry="112" fill="none" stroke="rgba(125,211,252,0.92)" strokeWidth="2.6" strokeDasharray="10 7" />
                    <ellipse cx="218" cy="150" rx="74" ry="44" fill="none" stroke="rgba(248,250,252,0.5)" strokeWidth="1.8" />
                    <ellipse cx="382" cy="150" rx="74" ry="44" fill="none" stroke="rgba(248,250,252,0.5)" strokeWidth="1.8" />
                    <circle cx="218" cy="150" r="5" fill="rgba(248,250,252,0.78)" />
                    <circle cx="382" cy="150" r="5" fill="rgba(248,250,252,0.78)" />
                    <line x1="300" y1="54" x2="300" y2="246" stroke="rgba(248,250,252,0.22)" strokeWidth="1.5" strokeDasharray="5 5" />
                  </svg>
                  <span className="capture-eye-guide__label">
                    <Eye size={13} aria-hidden="true" />
                    ضع العينين داخل الإطار · المسافة 0.8–1.0 م
                  </span>
                </div>
                {isShutterActive && <div className="capture-shutter" />}

                {/* Thumb-friendly live dock (all targets ≥48px): close · flash ·
                    switch · round shutter · native phone-camera fallback. */}
                <div className="capture-live-dock" role="group" aria-label="أدوات الكاميرا المباشرة">
                  <button
                    type="button"
                    className="capture-dock-btn capture-dock-btn--close"
                    onClick={stopCamera}
                    disabled={burstActive}
                    aria-label="إغلاق الكاميرا"
                    title="إغلاق"
                  >
                    <X size={18} aria-hidden="true" />
                  </button>
                  {torchSupported && (
                    <button
                      type="button"
                      className={`capture-dock-btn capture-dock-btn--torch${torchOn ? ' is-active' : ''}`}
                      onClick={() => void toggleTorch()}
                      disabled={burstActive}
                      aria-pressed={torchOn}
                      aria-label="تشغيل أو إيقاف فلاش الكاميرا"
                      title={torchOn ? 'إيقاف الفلاش' : 'تشغيل الفلاش'}
                    >
                      <Zap size={18} aria-hidden="true" />
                    </button>
                  )}
                  <button
                    type="button"
                    className="capture-dock-btn"
                    onClick={toggleCameraFacing}
                    disabled={cameraStarting || burstActive}
                    aria-label="تبديل الكاميرا بين الخلفية والأمامية"
                    title="تبديل الكاميرا"
                  >
                    <RefreshCw size={18} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="capture-dock-shutter"
                    onClick={() => void capturePhoto()}
                    disabled={burstActive}
                    aria-label="التقاط الصورة"
                    title="التقاط الصورة"
                  />
                  {zoomSupported && (
                    <button
                      type="button"
                      className={`capture-dock-btn capture-dock-btn--zoom${zoomLevel !== 1 ? ' is-active' : ''}`}
                      onClick={() => void toggleZoom()}
                      disabled={burstActive}
                      aria-pressed={zoomLevel !== 1}
                      aria-label={`مستوى التكبير ${zoomLevel}× — اضغط للتبديل بين 1× / 1.5× / 2×`}
                      title={zoomLevel === 1 ? 'تكبير 1.5×' : zoomLevel === 1.5 ? 'تكبير 2×' : 'الرجوع إلى 1×'}
                    >
                      {zoomLevel}×
                    </button>
                  )}
                  <button
                    type="button"
                    className="capture-dock-btn capture-dock-btn--fallback"
                    onClick={() => cameraInputRef.current?.click()}
                    disabled={uploadLoading || burstActive}
                    aria-label="كاميرا الهاتف"
                    title="كاميرا الهاتف"
                  >
                    <Camera size={18} aria-hidden="true" />
                  </button>
                </div>
              </>
            ) : userImage ? (
              <div
                className="precision-frame is-tap-active"
                ref={previewRef}
                onPointerDown={handlePreviewPointerDown}
                onPointerMove={handlePreviewPointerMove}
                onPointerUp={scheduleLoupeHide}
                onPointerCancel={scheduleLoupeHide}
                onPointerLeave={scheduleLoupeHide}
                role="group"
                aria-label="معاينة العين مع طبقة التدقيق البصري. المس الصورة لتعديل النقاط."
              >
                <img src={userImage.src} alt="صورة العين الملتقطة للتحليل" draggable={false} />
                <svg className="precision-hud" viewBox={`0 0 ${ANALYSIS_WIDTH} ${ANALYSIS_HEIGHT}`} preserveAspectRatio="none" aria-hidden="true">
                  {(['OD', 'OS'] as EyeKey[]).map(renderEyeAuditHud)}
                </svg>
                <span className="precision-tap-hint" aria-hidden="true">
                  {manualStep ? manualStep.label : 'المس الصورة لتعديل النقاط'}
                </span>
                {showLoupe && loupe && loupeLens && userImage && (
                  <div
                    className={`ocular-loupe${loupe.y < 150 ? ' is-below' : ''}`}
                    style={{
                      left: Math.max(56, Math.min(loupe.width - 56, loupe.x)),
                      top: loupe.y,
                    }}
                    aria-hidden="true"
                  >
                    <span
                      className="ocular-loupe__lens"
                      style={{
                        backgroundImage: `url(${userImage.src})`,
                        backgroundSize: loupeLens.backgroundSize,
                        backgroundPosition: loupeLens.backgroundPosition,
                      }}
                    />
                    <span className="ocular-loupe__crosshair" />
                  </div>
                )}
              </div>
            ) : (
              <div className="capture-empty">
                {cameraStarting || uploadLoading ? (
                  <>
                    <span className="capture-spinner" aria-hidden="true" />
                    <strong>{uploadLoading ? 'جارٍ تجهيز الصورة…' : 'تشغيل الكاميرا…'}</strong>
                  </>
                ) : (
                  <>
                    <Camera size={38} aria-hidden="true" />
                    <strong>{cameraError || uploadError ? 'تعذر تجهيز الصورة' : 'التقط صورة العين'}</strong>
                    {(cameraError || uploadError) && (
                      <small className="capture-error-text">{uploadError || cameraError}</small>
                    )}
                    {cameraError && (
                      <div className="capture-error-actions">
                        <button
                          type="button"
                          className="m3-btn m3-btn--outline m3-btn--sm capture-retry"
                          onClick={() => startCamera()}
                          aria-label="إعادة المحاولة"
                        >
                          <RefreshCw size={15} aria-hidden="true" />
                          إعادة المحاولة
                        </button>
                        <button
                          type="button"
                          className="m3-btn m3-btn--primary m3-btn--sm"
                          style={{ minHeight: 48 }}
                          onClick={() => cameraInputRef.current?.click()}
                          aria-label="كاميرا الهاتف"
                        >
                          <Camera size={15} aria-hidden="true" />
                          كاميرا الهاتف
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </div>

          {uploadLoading && (userImage || cameraActive) && (
            <div className="capture-upload-overlay" role="status" aria-live="polite">
              <span className="capture-spinner" aria-hidden="true" />
              <strong>جارٍ تجهيز الصورة…</strong>
            </div>
          )}

          <div className="capture-actions capture-actions--icons">
            {!cameraActive && (
              <button
                type="button"
                onClick={() => void startCamera()}
                className="capture-action capture-action--primary"
                disabled={cameraStarting || burstActive}
                aria-busy={burstActive}
                aria-label="فتح الكاميرا"
              >
                {cameraStarting ? <span className="capture-inline-spinner" aria-hidden="true" /> : <Camera size={23} aria-hidden="true" />}
                <span>{cameraStarting ? 'تشغيل…' : 'كاميرا مباشرة'}</span>
              </button>
            )}
            <button
              type="button"
              className="capture-action"
              onClick={() => cameraInputRef.current?.click()}
              aria-label="كاميرا الهاتف"
              disabled={uploadLoading}
            >
              <Camera size={22} aria-hidden="true" />
              <span>كاميرا الهاتف</span>
            </button>
            <button
              type="button"
              className="capture-action"
              onClick={() => uploadInputRef.current?.click()}
              aria-label="رفع صورة"
              disabled={uploadLoading}
            >
              <Upload size={22} aria-hidden="true" />
              <span>رفع صورة</span>
            </button>
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="sr-only"
              tabIndex={-1}
              aria-hidden="true"
              onChange={(event) => { void handleFileUpload(event); }}
            />
            <input
              ref={uploadInputRef}
              type="file"
              accept="image/*"
              className="sr-only"
              tabIndex={-1}
              aria-hidden="true"
              onChange={(event) => { void handleFileUpload(event); }}
            />
          </div>

          {/* Phase 5 state 2 — post-capture review: exactly three balanced
              actions (≥48px thumb targets): accept / manual edit / retake. */}
          {userImage && (
            <div className="capture-review-bar" role="group" aria-label="مراجعة ما بعد الالتقاط">
              <button
                type="button"
                className="capture-review-btn capture-review-btn--accept"
                style={{ minHeight: 48 }}
                onClick={() => setManualMode(false)}
                aria-label="اعتماد القياس التلقائي"
                title="اعتماد القياس"
              >
                <CheckCircle2 size={18} aria-hidden="true" />
                اعتماد القياس
              </button>
              <button
                type="button"
                className="capture-review-btn"
                style={{ minHeight: 48 }}
                onClick={startManualMode}
                aria-label="تعديل يدوي للنقاط"
                title="تعديل يدوي"
              >
                <Crosshair size={18} aria-hidden="true" />
                تعديل يدوي
              </button>
              <button
                type="button"
                className="capture-review-btn"
                style={{ minHeight: 48 }}
                onClick={() => {
                  resetImage();
                  void startCamera('environment');
                }}
                aria-label="إعادة الالتقاط"
                title="إعادة الالتقاط"
              >
                <RefreshCw size={18} aria-hidden="true" />
                إعادة الالتقاط
              </button>
            </div>
          )}

          {!cameraActive && userImage && captureEnhancement !== 'none' && (
            <span className={`capture-exposure-note is-${captureEnhancement}`} role="status">
              {captureEnhancement === 'enhanced'
                ? <><Sparkles size={13} aria-hidden="true" /> حُسّنت الإضاءة</>
                : <><AlertCircle size={13} aria-hidden="true" /> {captureEnhancement === 'dark' ? 'إضاءة منخفضة' : 'إضاءة قوية'}</>}
            </span>
          )}

          {userImage && manualMode && manualStep && (
            <div className="manual-flow-compact" role="status" aria-live="polite">
              <span className="pill pill--neutral">
                {manualCompletedCount}/{MANUAL_LANDMARK_STEPS.length}
              </span>
              <span className="manual-flow-compact__label">{manualStep.label}</span>
              {manualStep.optional && (
                <button
                  type="button"
                  className="icon-action icon-action--sm"
                  onClick={skipManualStep}
                  aria-label="تخطي"
                  title="تخطي"
                >
                  <SkipForward size={16} aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                className="icon-action icon-action--sm"
                onClick={cancelManualMode}
                aria-label="إلغاء التحديد اليدوي"
                title="إلغاء"
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
          )}

          {/* ---- AUTO STATUS: NEVER show green "ready" unless BOTH measurements recorded ---- */}
          {autoStatus !== 'idle' && (
            <span
              className={`ocular-status is-${autoStatus === 'done' ? (bothRecorded ? 'pass' : 'warn') : autoStatus === 'scanning' ? 'info' : 'warn'}`}
              role="status"
              title={autoMessage || undefined}
            >
              {autoStatus === 'done'
                ? (bothRecorded
                    ? <CheckCircle2 size={15} aria-hidden="true" />
                    : <AlertCircle size={15} aria-hidden="true" />)
                : autoStatus === 'scanning'
                  ? <Sparkles size={15} aria-hidden="true" />
                  : <AlertCircle size={15} aria-hidden="true" />}
              <span>
                {autoStatus === 'scanning'
                  ? 'جارٍ الرصد…'
                  : autoStatus === 'done'
                    ? (bothRecorded ? 'تم الرصد' : 'أكمل MRD₁')
                    : 'تحديد يدوي'}
              </span>
            </span>
          )}

          {qualityMessage && (
            <span
              className={`ocular-status ocular-status--advisory is-${qualityState === 'blur' ? 'warn' : 'info'}`}
              role="status"
              title={qualityMessage}
            >
              <AlertCircle size={15} aria-hidden="true" />
              <span>
                {qualityState === 'blur' ? 'وضوح منخفض' : 'انعكاس قوي'}
              </span>
            </span>
          )}

          {/* ---- Prominent manual fallback when auto-detection fails ---- */}
          {userImage && autoStatus === 'error' && !manualMode && (
            <button
              type="button"
              className="m3-btn m3-btn--primary manual-fallback-btn"
              onClick={startManualMode}
            >
              <Crosshair size={16} aria-hidden="true" />
              تحديد النقاط باللمس
            </button>
          )}
        </section>
      )}

      {/* ===== READINGS + EXTERNAL EYE + SYMPTOMS =====
          Photo consent is required for Hirschberg/MRD₁, so this card is omitted
          entirely for consent=0. The no-photo card below becomes the single
          source for the external-eye and symptom gates, avoiding duplicates. */}
      {consentFlashPhoto !== 0 && (
      <section className="m3-card card-pad">
        <div className="card-head card-head--tight">
          <h2 className="card-head__title">
            <Eye size={20} aria-hidden="true" />
            القياس
          </h2>
          <span className={`alignment-chip is-${alignmentState}`}>
            <Activity size={13} aria-hidden="true" />
            {alignmentState === 'pass' ? 'طبيعي' : alignmentState === 'warn' ? 'مراجعة' : 'بانتظار القياس'}
          </span>
        </div>

        <div className="reading-grid mt-2">
          <div className="reading-box">
            <span>Hirschberg</span>
            <strong>{hirschbergRecorded ? `${formatMM(hirschbergMM)} mm` : '—'}</strong>
            <small>{hirschbergRecorded ? `${prismDiopters} PD` : 'بانتظار'}</small>
          </div>
          <div className="reading-box">
            <span>MRD₁</span>
            <strong>{mrd1Recorded ? `${mrd1MM.toFixed(1)} mm` : '—'}</strong>
            <small>{mrd1Recorded ? (mrd1MM < 2.5 ? 'تدلي جفن' : 'ضمن الحدود') : 'بانتظار'}</small>
          </div>
        </div>

        {/* ---- INLINE 1-TAP MRD₁ QUICK CONFIRM (appears immediately when Hirschberg done, MRD₁ pending) ---- */}
        {showMrdQuickConfirm && (
          <div className="mrd-quick-bar" role="group" aria-label="تأكيد سريع لقيمة MRD1">
            <div className="mrd-quick-bar__head">
              <span className="mrd-quick-bar__title">
                <AlertCircle size={14} aria-hidden="true" />
                MRD₁ سريع
              </span>
              <output className="mrd-quick-bar__value">{mrd1MM.toFixed(1)} مم</output>
            </div>
            <div className="mrd-quick-bar__chips">
              {MRD1_QUICK_VALUES.map((preset) => (
                <button
                  key={preset.value}
                  type="button"
                  className="mrd-quick-chip"
                  onClick={() => {
                    setMrd1MM(preset.value);
                    setMrd1Recorded(true);
                    setAIQualityFlag(3);
                    setAutoStatus('done');
                    setAutoMessage(`تم تأكيد MRD₁ (${preset.label}) — القياس جاهز.`);
                  }}
                >
                  {preset.label}
                </button>
              ))}
            </div>
            <input
              type="range"
              className="m3-range mrd-quick-bar__range"
              min={0.5}
              max={6}
              step={0.1}
              value={mrd1MM}
              onChange={(event) => {
                setMrd1MM(Number(event.target.value));
                setMrd1Recorded(true);
                setAIQualityFlag(3);
              }}
              aria-label="شريط سريع لقيمة MRD1 بالمليمتر"
            />
          </div>
        )}

        {/* ---- EXTERNAL EYE + SYMPTOMS: rendered ONCE only (no duplicates) ---- */}
        <div className="ocular-gates">
          {renderExternalEyeGate()}
          {renderSymptomGate()}
        </div>
        {renderExternalFindings()}
        {renderSymptomChips()}

        {/* ---- ADVANCED DETAILS (collapsible) ---- */}
        <details className="m3-details ocular-details">
          <summary>
            <span className="flex items-center gap-2">
              <Sliders size={15} aria-hidden="true" />
              ضبط متقدم
            </span>
          </summary>
          <div className="details-body">
            {userImage && analysis && (
              <div className="ocular-ai-readout" role="status" aria-live="polite">
                <span className="ocular-ai-readout__title">
                  <Sparkles size={13} aria-hidden="true" />
                  رصد
                </span>
                {(['OD', 'OS'] as EyeKey[]).map((eye) => {
                  const landmarks = analysis.landmarks[eye];
                  return (
                    <span key={eye} className="ocular-ai-readout__eye">
                      <strong>{eye}</strong>
                      <span className={landmarks.pupil ? 'is-ok' : 'is-miss'}>
                        حدقة {landmarks.pupil ? '✓' : '—'}
                      </span>
                      <span className={landmarks.reflex ? 'is-ok' : 'is-miss'}>
                        انعكاس {landmarks.reflex ? '✓' : '—'}
                      </span>
                      <span className={landmarks.reflexConfidence === 'high' ? 'is-ok' : landmarks.reflexConfidence === 'medium' ? 'is-warn' : 'is-miss'}>
                        ثقة {landmarks.reflexConfidence === 'high' ? 'عالية' : landmarks.reflexConfidence === 'medium' ? 'متوسطة' : 'منخفضة'}
                      </span>
                    </span>
                  );
                })}
              </div>
            )}

            <div className="clinical-presets__grid">
              {CLINICAL_PRESETS.map((preset) => {
                const active = hirschbergRecorded && mrd1Recorded
                  && Math.abs(hirschbergMM - preset.hirschbergMM) < 0.001
                  && Math.abs(mrd1MM - preset.mrd1MM) < 0.05;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    className={`clinical-preset clinical-preset--${preset.tone}${active ? ' is-active' : ''}`}
                    aria-pressed={active}
                    onClick={() => applyClinicalPreset(preset)}
                  >
                    <span className="clinical-preset__emoji" aria-hidden="true">{preset.emoji}</span>
                    <span className="clinical-preset__copy">
                      <strong>{preset.label}</strong>
                      <small>{preset.detail}</small>
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="slider-row mt-3">
              <div className="slider-row__head">
                <span>Hirschberg</span>
                <output>{hirschbergRecorded ? `${formatMM(hirschbergMM)} mm` : 'غير مسجل'}</output>
              </div>
              <input
                type="range"
                className="m3-range"
                min={0}
                max={3}
                step={0.05}
                value={hirschbergMM}
                onChange={(event) => {
                  setHirschbergMM(Number(event.target.value));
                  setHirschbergRecorded(true);
                  setAIQualityFlag(3);
                }}
                aria-label="قيمة Hirschberg بالمليمتر"
              />
              <div className="flex justify-between text-[10px] text-[var(--m3-muted)] mono">
                <span>0.0</span><span>1.0</span><span>3.0 mm</span>
              </div>
            </div>

            <div className="slider-row">
              <div className="slider-row__head">
                <span>MRD₁</span>
                <output>{mrd1Recorded ? `${mrd1MM.toFixed(1)} mm` : 'غير مسجل'}</output>
              </div>
              <input
                type="range"
                className="m3-range"
                min={0.5}
                max={6}
                step={0.1}
                value={mrd1MM}
                onChange={(event) => {
                  setMrd1MM(Number(event.target.value));
                  setMrd1Recorded(true);
                  setAIQualityFlag(3);
                }}
                aria-label="قيمة MRD1 بالمليمتر"
              />
              <div className="flex justify-between text-[10px] text-[var(--m3-muted)] mono">
                <span>0.5</span><span>2.5</span><span>6.0 mm</span>
              </div>
            </div>
          </div>
        </details>
      </section>
      )}

      {/* ===== NO-PHOTO CONSENT: External Eye + Symptoms only (rendered once, no camera card) ===== */}
      {consentFlashPhoto === 0 && (
        <section className="m3-card card-pad ocular-capture-card ocular-no-photo-card">
          <div className="card-head card-head--tight">
            <h2 className="card-head__title">
              <Eye size={19} aria-hidden="true" />
              الفحص الخارجي
            </h2>
          </div>
          <div className="ocular-gates">
            {renderExternalEyeGate()}
            {renderSymptomGate()}
          </div>
          {renderExternalFindings()}
          {renderSymptomChips()}
        </section>
      )}
    </div>
  );
};
