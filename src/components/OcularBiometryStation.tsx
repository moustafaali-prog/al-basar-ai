import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  Camera,
  CheckCircle2,
  ChevronDown,
  Crosshair,
  Eye,
  RefreshCw,
  ShieldCheck,
  Sliders,
  Sparkles,
  Upload,
  Zap,
} from 'lucide-react';
import { convertHirschbergToPrism } from '../utils/acuityMath';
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
  /** Rear-camera torch (flash) — present on `MediaTrackSupportedConstraints` only. */
  torch?: boolean;
};

type ExtendedTrackCapabilities = MediaTrackCapabilities & {
  focusMode?: string[];
  exposureMode?: string[];
  whiteBalanceMode?: string[];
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
  if (!context) return null;
  context.drawImage(video, 0, 0, canvas.width, canvas.height);
  const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
  let sum = 0;
  for (let index = 0; index < data.length; index += 4) {
    sum += (0.299 * data[index] + 0.587 * data[index + 1] + 0.114 * data[index + 2]) / 255;
  }
  return sum / (canvas.width * canvas.height);
};

const waitFor = (milliseconds: number): Promise<void> => new Promise((resolve) => {
  window.setTimeout(resolve, milliseconds);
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
 */
const cropUploadedEyeBand = async (image: HTMLImageElement): Promise<HTMLImageElement | null> => {
  try {
    const probe = analyzeOcularFrame(image, { fit: 'contain' });
    const od = probe.landmarks.OD.pupil;
    const os = probe.landmarks.OS.pupil;
    if (!od || !os) return null;

    const naturalOd = analysisToNatural(od, probe.transform);
    const naturalOs = analysisToNatural(os, probe.transform);
    const imageWidth = image.naturalWidth || image.width;
    const imageHeight = image.naturalHeight || image.height;
    if (imageWidth < 80 || imageHeight < 80) return null;

    const centerX = (naturalOd.x + naturalOs.x) / 2;
    const centerY = (naturalOd.y + naturalOs.y) / 2;
    const separation = Math.abs(naturalOs.x - naturalOd.x);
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
    context.imageSmoothingQuality = 'high';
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
  onProceedToCDSS: () => void;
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
 * WHO 2025 / AAPOS pediatric external-eye red flags.
 * Exactly five findings; every one of them is visible when the examiner opens
 * the "abnormal" list. `LEUKOCORIA`, `CORNEAL_HAZINESS`, `ANISOCORIA` and
 * `EYE_MISALIGNMENT` mandate an urgent (48 h) referral, `SCLERAL_REDNESS`
 * mandates a standard (2-week PHCC) referral.
 */
const EYE_FINDINGS = [
  { id: 'LEUKOCORIA', short: 'انعكاس حدقي أبيض / غير طبيعي', tone: 'urgent' },
  { id: 'CORNEAL_HAZINESS', short: 'عتامة أو تندب القرنية', tone: 'urgent' },
  { id: 'SCLERAL_REDNESS', short: 'احمرار ملتحمة حاد أو إفرازات قيحية', tone: 'warn' },
  { id: 'ANISOCORIA', short: 'تفاوت واضح في حجم الحدقتين', tone: 'urgent' },
  { id: 'EYE_MISALIGNMENT', short: 'انحراف أو حول ظاهر بالعين المجردة', tone: 'urgent' },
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
  onProceedToCDSS,
}) => {
  const { notify } = useFeedback();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const previewRef = useRef<HTMLDivElement | null>(null);
  const hadRetakeRef = useRef(false);
  const lidWarningShownRef = useRef(false);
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

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [cameraError, setCameraError] = useState('');
  /** Rear camera by default: higher resolution and the correct view for examining a child. */
  const [cameraFacingMode, setCameraFacingMode] = useState<'user' | 'environment'>('environment');
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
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
    const hasStrabismus = hirschbergMM >= 1.0;
    const hasPtosis = mrd1MM < 2.5;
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
    const video = videoRef.current;
    if (video?.srcObject) {
      const stream = video.srcObject as MediaStream;
      stream.getTracks().forEach((track) => track.stop());
      video.srcObject = null;
    }
    cameraTrackRef.current = null;
    cameraCapabilitiesRef.current = null;
    cameraLockedRef.current = false;
    setCameraLockLabel('');
    setTorchOn(false);
    setTorchSupported(false);
    setCameraActive(false);
    setCameraError('');
  }, [stopStabilityMonitor]);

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

    // Keep AE/AF/WB continuous while the examiner frames the child. The lock
    // is applied only after the stability detector confirms a settled view.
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
      // Lock focus only. Switching `exposureMode` to `manual` without an explicit
      // exposureTime/ISO is accepted by some Android builds but silently parks
      // the sensor at a very dark exposure — the exact reason captured frames
      // looked black while the live preview appeared usable. Exposure stays
      // continuous for the whole 300 ms burst instead.
      if (capabilities.focusMode?.includes('single-shot')) constraints.focusMode = 'single-shot';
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
   * capture path, then locks focus when the scene has been stable long enough.
   * Exposure deliberately stays continuous: locking AE without explicit
   * exposureTime/ISO values is what turned step-3 captures black on Android.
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
            if (!state.locked && !state.locking && now >= state.lockSuppressedUntil) {
              state.locking = true;
              void setCameraLock(true).then((applied) => {
                state.locking = false;
                if (applied) {
                  state.locked = true;
                  state.lockedAt = performance.now();
                } else {
                  state.lockSuppressedUntil = performance.now() + CAMERA_LOCK_SUPPRESS_MS;
                }
              });
            }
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

  const startCamera = async (facing: 'user' | 'environment' = cameraFacingMode) => {
    if (cameraStarting || burstActiveRef.current) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      const message = 'تعذر الوصول إلى الكاميرا على هذا المتصفح. استخدم زر رفع الصورة بدلاً منها.';
      setCameraError(message);
      notify(message, 'error');
      return;
    }

    stopStabilityMonitor();
    if (videoRef.current?.srcObject) {
      const existing = videoRef.current.srcObject as MediaStream;
      existing.getTracks().forEach((track) => track.stop());
      videoRef.current.srcObject = null;
    }
    cameraTrackRef.current = null;
    cameraCapabilitiesRef.current = null;
    cameraLockedRef.current = false;
    setCameraLockLabel('');

    setCameraStarting(true);
    setCameraError('');

    /** Set once the flow commits to this stream; a late-resolving prompt is stopped. */
    let startSucceeded = false;
    const pendingStream = navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: facing },
        width: { ideal: 1920 },
        height: { ideal: 1080 },
        frameRate: { ideal: 30 },
      },
    });

    try {
      const stream = await withTimeout(
        pendingStream,
        CAMERA_START_TIMEOUT_MS,
        'تأخر تشغيل الكاميرا — تأكد من السماح بالوصول إلى الكاميرا من إعدادات المتصفح ثم أعد المحاولة، أو استخدم رفع الصورة.',
      );
      const video = videoRef.current;
      if (!video) {
        stream.getTracks().forEach((track) => track.stop());
        const message = 'تعذر تجهيز معاينة الكاميرا. استخدم زر رفع الصورة.';
        setCameraError(message);
        notify(message, 'error');
        return;
      }
      video.srcObject = stream;
      video.setAttribute('playsinline', 'true');
      await withTimeout(
        video.play().then(() => undefined),
        CAMERA_PREVIEW_TIMEOUT_MS,
        'تعذر تشغيل معاينة الكاميرا. أعد المحاولة أو استخدم رفع الصورة.',
      );
      await configureCameraTrack(stream, facing);
      startSucceeded = true;
      setCameraActive(true);
      setCameraFacingMode(facing);
      startStabilityMonitor();
      void autoTorchForDarkScene(stream, facing);
    } catch (error) {
      stopStabilityMonitor();
      // If the examiner answers a permission prompt after the 12 s deadline,
      // stop the late track so the camera indicator turns off. This listener
      // must only be installed on failure: attaching it before the awaiting
      // flow claims the stream made it stop every freshly granted stream
      // immediately, leaving a frozen/black 2×2 preview on some devices.
      void pendingStream.then(
        (stream) => {
          if (!startSucceeded) stream.getTracks().forEach((track) => track.stop());
        },
        () => {},
      );
      const video = videoRef.current;
      if (video?.srcObject) {
        const stream = video.srcObject as MediaStream;
        stream.getTracks().forEach((track) => track.stop());
        video.srcObject = null;
      }
      cameraTrackRef.current = null;
      cameraCapabilitiesRef.current = null;
      cameraLockedRef.current = false;
      setCameraLockLabel('');
      const message = error instanceof Error && error.message
        ? error.message
        : 'تعذر فتح الكاميرا. تحقق من الصلاحيات أو استخدم رفع الصورة.';
      setCameraError(message);
      notify(message, 'error');
    } finally {
      setCameraStarting(false);
    }
  };

  /** One-tap switch between the rear and the front camera. */
  const toggleCameraFacing = () => {
    const next: 'user' | 'environment' = cameraFacingMode === 'environment' ? 'user' : 'environment';
    void startCamera(next);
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
      if (!cameraLockedRef.current) {
        const lockedNow = await setCameraLock(true);
        if (lockedNow) await waitFor(180);
      }

      const frames: HTMLCanvasElement[] = [];
      for (let index = 0; index < BURST_FRAME_COUNT; index += 1) {
        if (index > 0) await waitFor(BURST_INTERVAL_MS);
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

  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      const image = new Image();
      image.onload = () => {
        stopCamera();
        if (userImage) hadRetakeRef.current = true;
        void cropUploadedEyeBand(image).then((cropped) => processLoadedImage(cropped ?? image));
      };
      image.src = e.target?.result as string;
    };
    reader.readAsDataURL(file);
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

  const handlePreviewPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!userImage) return;
    const target = previewRef.current;
    if (!target) return;

    const source = analysis ?? createFallbackAnalysis(userImage);
    if (!analysis) setAnalysis(source);

    const rect = target.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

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

  const hasSuspicion = hirschbergRecorded && mrd1Recorded && (hirschbergMM >= 1.0 || mrd1MM < 2.5);
  const alignmentState = !hirschbergRecorded || !mrd1Recorded ? 'idle' : hasSuspicion ? 'warn' : 'pass';
  const prismDiopters = convertHirschbergToPrism(hirschbergMM);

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

  return (
    <div className="ocular-layout">
      {consentFlashPhoto === 0 && (
        <section className="m3-card card-pad ocular-capture-card">
          <div className="card-head card-head--tight">
            <div>
              <h2 className="card-head__title">
                <Eye size={20} aria-hidden="true" />
                صورة العين — متخطاة
              </h2>
              <p className="card-head__sub">لم يُمنح إذن صورة العين بالفلاش (Consent_Flash_Photo = 0).</p>
            </div>
          </div>
          <div className="ocular-status is-info" role="status">
            <ShieldCheck size={16} aria-hidden="true" />
            <span>
              تُخطّى كاميرا الخطوة 3 ويُحفظ الانعكاس القرني وMRD₁ كـ«غير متاح».
              تبقى قوائم فحص العين الخارجي والإجهاد البصري متاحة بالكامل.
            </span>
          </div>
        </section>
      )}

      {consentFlashPhoto !== 0 && (
      <section className="m3-card card-pad ocular-capture-card">
        <div className="card-head card-head--tight">
          <div>
            <h2 className="card-head__title">
              <Camera size={20} aria-hidden="true" />
              صورة العين
            </h2>
            <p className="card-head__sub">عينان مفتوحتان، إضاءة موزعة، بدون انعكاس مباشر.</p>
          </div>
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
              <div className="alignment-frame" aria-hidden="true">
                <svg viewBox="0 0 600 300" preserveAspectRatio="none">
                  <rect x="62" y="84" width="476" height="132" rx="66" fill="none" stroke="#7dd3fc" strokeWidth="2.5" strokeDasharray="10 7" />
                  <line x1="300" y1="78" x2="300" y2="222" stroke="rgba(248,250,252,.28)" strokeWidth="1.5" strokeDasharray="5 5" />
                  <circle cx="300" cy="150" r="3" fill="rgba(248,250,252,.78)" />
                </svg>
              </div>
              {isShutterActive && <div className="capture-shutter" />}
              <span className="capture-guide-label">ضع العينين داخل الإطار</span>
              <div className="capture-viewfinder-controls">
                <button
                  type="button"
                  className="capture-control-btn capture-control-btn--icon"
                  onClick={toggleCameraFacing}
                  disabled={cameraStarting || burstActive}
                  aria-label="تبديل الكاميرا بين الخلفية والأمامية"
                  title="تبديل الكاميرا"
                >
                  <RefreshCw size={17} aria-hidden="true" />
                </button>
                {torchSupported && (
                  <button
                    type="button"
                    className={`capture-control-btn capture-control-btn--icon capture-control-btn--torch${torchOn ? ' is-active' : ''}`}
                    onClick={() => void toggleTorch()}
                    disabled={burstActive}
                    aria-pressed={torchOn}
                    aria-label="تشغيل أو إيقاف فلاش الكاميرا"
                    title={torchOn ? 'إيقاف الفلاش' : 'تشغيل الفلاش'}
                  >
                    <Zap size={17} aria-hidden="true" />
                  </button>
                )}
              </div>
              <span
                className={`capture-live-status is-${stabilityState}${burstActive ? ' is-bursting' : ''}`}
                role="status"
                aria-live="polite"
                title={cameraLockLabel ? `${cameraLockLabel} مقفول` : undefined}
              >
                {burstActive
                  ? 'جارٍ الالتقاط…'
                  : stabilityState === 'stable'
                    ? 'ثابت — جاهز'
                    : 'ثبّت الكاميرا'}
              </span>
            </>
          ) : userImage ? (
            <div
              className="precision-frame"
              ref={previewRef}
              onPointerDown={handlePreviewPointerDown}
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
            </div>
          ) : (
            <div className="capture-empty">
              {cameraStarting ? (
                <>
                  <span className="capture-spinner" aria-hidden="true" />
                  <strong>جارٍ تشغيل الكاميرا…</strong>
                  <span>انتظر لحظة حتى تظهر المعاينة.</span>
                </>
              ) : (
                <>
                  <Camera size={42} aria-hidden="true" />
                  <strong>{cameraError ? 'تعذر تشغيل الكاميرا' : 'جاهز لفحص العين'}</strong>
                  <span>{cameraError || 'افتح الكاميرا أو ارفع صورة واضحة للعين.'}</span>
                  {cameraError && (
                    <button type="button" className="m3-btn m3-btn--outline capture-retry" onClick={() => startCamera()}>
                      <RefreshCw size={15} aria-hidden="true" />
                      إعادة المحاولة
                    </button>
                  )}
                </>
              )}
            </div>
          )}
        </div>

        {cameraActive && liveLowLight && (
          <p className="capture-light-warning" role="status">
            <Zap size={13} aria-hidden="true" />
            الإضاءة منخفضة — قرّب الطفل من مصدر ضوء أو فعّل الفلاش.
          </p>
        )}

        <div className="capture-actions">
          <button
            type="button"
            onClick={() => (cameraActive ? void capturePhoto() : void startCamera())}
            className={`m3-btn m3-btn--primary m3-btn--block${cameraActive && stabilityState === 'stable' && !burstActive ? ' capture-ready' : ''}`}
            disabled={cameraStarting || burstActive}
            aria-busy={burstActive}
          >
            {burstActive ? <span className="capture-inline-spinner" aria-hidden="true" /> : <Camera size={20} aria-hidden="true" />}
            {cameraStarting
              ? 'جارٍ تشغيل الكاميرا…'
              : cameraActive
                ? burstActive
                  ? 'جارٍ الالتقاط…'
                  : 'التقاط الصورة'
                : userImage
                  ? 'إعادة التصوير'
                  : 'فتح الكاميرا'}
          </button>

          <div className="capture-actions__row">
            <label className="m3-btn m3-btn--outline m3-btn--sm cursor-pointer">
              <Camera size={16} aria-hidden="true" />
              كاميرا الجهاز
              <input type="file" accept="image/*" capture="environment" onChange={handleFileUpload} className="hidden" />
            </label>
            <label className="m3-btn m3-btn--outline m3-btn--sm cursor-pointer">
              <Upload size={16} aria-hidden="true" />
              رفع صورة
              <input type="file" accept="image/*" onChange={handleFileUpload} className="hidden" />
            </label>
            {userImage && (
              <button type="button" className="m3-btn m3-btn--outline m3-btn--sm" onClick={startManualMode}>
                <Crosshair size={16} aria-hidden="true" />
                تحديد يدوي
              </button>
            )}
            {userImage && (
              <button type="button" className="m3-btn m3-btn--ghost m3-btn--sm" onClick={resetImage}>
                <RefreshCw size={16} aria-hidden="true" />
                مسح
              </button>
            )}
          </div>
        </div>

        {!cameraActive && userImage && captureEnhancement !== 'none' && (
          <p className={`capture-exposure-note is-${captureEnhancement}`} role="status">
            {captureEnhancement === 'enhanced' && (
              <>
                <Sparkles size={13} aria-hidden="true" />
                حُسّنت إضاءة الصورة محلياً قبل التحليل.
              </>
            )}
            {captureEnhancement === 'dark' && (
              <>
                <AlertCircle size={13} aria-hidden="true" />
                الإضاءة ما زالت منخفضة — أعد التصوير بإضاءة أفضل أو فعّل الفلاش.
              </>
            )}
            {captureEnhancement === 'overexposed' && (
              <>
                <AlertCircle size={13} aria-hidden="true" />
                الإضاءة قوية — تجنّب الضوء المباشر لتقليل انعكاس الحدقة.
              </>
            )}
          </p>
        )}

        {userImage && manualMode && manualStep && (
          <div className="manual-flow" role="status" aria-live="polite">
            <div className="manual-flow__head">
              <strong>تحديد يدوي</strong>
              <span>{manualCompletedCount} / {MANUAL_LANDMARK_STEPS.length}</span>
              <button type="button" className="manual-flow__cancel" onClick={cancelManualMode}>
                إلغاء
              </button>
            </div>
            <ol className="manual-flow__steps">
              {MANUAL_LANDMARK_STEPS.map((step, index) => {
                const done = Boolean(auditPoints[step.eye][step.type]);
                const current = index === manualStepIndex;
                return (
                  <li
                    key={`${step.eye}-${step.type}`}
                    className={`manual-flow__step${done ? ' is-done' : ''}${current ? ' is-current' : ''}`}
                  >
                    <span className="manual-flow__num">{done ? '✓' : index + 1}</span>
                    <span>{step.label}</span>
                    {step.optional && <small>اختياري</small>}
                  </li>
                );
              })}
            </ol>
            <p className="manual-flow__hint">
              المس الصورة عند <strong>{manualStep.label}</strong>
              {manualStep.optional && ' — أو تخطَّ هذه النقطة.'}
            </p>
            {manualStep.optional && (
              <button type="button" className="m3-btn m3-btn--ghost m3-btn--sm mt-2" onClick={skipManualStep}>
                تخطي
              </button>
            )}
          </div>
        )}

        {qualityMessage ? (
          <div className={`ocular-status is-${qualityState === 'clear' ? 'pass' : 'warn'}`} role="status">
            <AlertCircle size={16} aria-hidden="true" />
            <span>{qualityMessage}</span>
          </div>
        ) : autoStatus !== 'idle' ? (
          <div
            className={`ocular-status is-${autoStatus === 'done' ? 'pass' : autoStatus === 'scanning' ? 'info' : 'warn'}`}
            role="status"
          >
            {autoStatus === 'done'
              ? <CheckCircle2 size={16} aria-hidden="true" />
              : autoStatus === 'scanning'
                ? <Sparkles size={16} aria-hidden="true" />
                : <AlertCircle size={16} aria-hidden="true" />}
            <span>{autoStatus === 'scanning' ? 'جارٍ تحليل الصورة…' : autoMessage}</span>
          </div>
        ) : null}

        {userImage && analysis && (
          <div className="ocular-ai-readout" role="status" aria-live="polite">
            <span className="ocular-ai-readout__title">
              <Sparkles size={13} aria-hidden="true" />
              تحليل ذكي محلي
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
                </span>
              );
            })}
            {((analysis.exposureEnhanced && captureEnhancement !== 'dark' && captureEnhancement !== 'overexposed')
              || captureEnhancement === 'enhanced') && (
              <span className="ocular-ai-readout__boost">حُسّنت الإضاءة</span>
            )}
          </div>
        )}

        <p className="field-hint mt-2 flex items-start gap-1.5">
          <ShieldCheck size={13} aria-hidden="true" />
          تحليل محلي بالكامل — لا تُرفع الصورة.
        </p>
      </section>
      )}

      <section className="m3-card card-pad">
        <div className="card-head card-head--tight">
          <div>
            <h2 className="card-head__title">
              <Eye size={20} aria-hidden="true" />
              القياس
            </h2>
            <p className="card-head__sub">Hirschberg و MRD₁ من الصورة.</p>
          </div>
          <span className={`alignment-chip is-${alignmentState}`}>
            <Activity size={13} aria-hidden="true" />
            {alignmentState === 'pass' ? 'طبيعي' : alignmentState === 'warn' ? 'مراجعة' : 'بانتظار القياس'}
          </span>
        </div>

        <div className="reading-grid mt-2">
          <div className="reading-box">
            <span>Hirschberg</span>
            <strong>{hirschbergRecorded ? `${formatMM(hirschbergMM)} mm` : '—'}</strong>
            <small>{hirschbergRecorded ? `${prismDiopters} PD تقديري` : 'بانتظار القياس'}</small>
          </div>
          <div className="reading-box">
            <span>MRD₁</span>
            <strong>{mrd1Recorded ? `${mrd1MM.toFixed(1)} mm` : '—'}</strong>
            <small>{mrd1Recorded ? (mrd1MM < 2.5 ? 'اشتباه تدلي جفن' : 'ضمن الحدود') : 'بانتظار القياس'}</small>
          </div>
        </div>

        <div className="ocular-external">
          <button
            type="button"
            className={`ocular-external__pass${externalEyeScreened && externalEyeFindings.length === 0 && !externalEyeGateAbnormal ? ' is-active' : ''}`}
            aria-pressed={externalEyeScreened && externalEyeFindings.length === 0 && !externalEyeGateAbnormal}
            onClick={applyHealthyExternalEye}
          >
            <CheckCircle2 size={20} aria-hidden="true" />
            <span>
              <strong>العينان سليمتان ظاهرياً</strong>
              <small>لا احمرار أو إفرازات</small>
            </span>
          </button>
          <button
            type="button"
            className="m3-btn m3-btn--ghost m3-btn--sm"
            aria-expanded={externalEyeGateAbnormal}
            onClick={() => {
              setExternalEyeGateAbnormal((open) => !open);
              setExternalEyeScreened(true);
            }}
          >
            ملاحظة غير طبيعية
          </button>
        </div>

        {externalEyeGateAbnormal && (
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
        )}

        {externalEyeScreened && externalEyeFindings.length > 0 && (
          <p className="external-gate-summary" role="status">
            {externalEyeFindings.length} ملاحظة مسجلة.
          </p>
        )}

        <details className="m3-details ocular-details">
          <summary>
            <span className="flex items-center gap-2">
              <Sparkles size={15} aria-hidden="true" />
              أعراض الإجهاد البصري
            </span>
            <span className="pill pill--neutral">{asthenopiaScore} / 5</span>
          </summary>
          <div className="details-body">
            <div className="symptom-chips" role="group" aria-label="أعراض الإجهاد البصري">
              {ASTHENOPIA_SIGNS.map((item) => {
                const selected =
                  (item.key === 'squint' && symptomSquint) ||
                  (item.key === 'tilt' && symptomTilt) ||
                  (item.key === 'rub' && symptomRub) ||
                  (item.key === 'close' && symptomClose) ||
                  (item.key === 'headache' && symptomHeadache);
                const toggle = () => {
                  if (item.key === 'squint') setSymptomSquint(!symptomSquint);
                  if (item.key === 'tilt') setSymptomTilt(!symptomTilt);
                  if (item.key === 'rub') setSymptomRub(!symptomRub);
                  if (item.key === 'close') setSymptomClose(!symptomClose);
                  if (item.key === 'headache') setSymptomHeadache(!symptomHeadache);
                };
                return (
                  <button
                    key={item.key}
                    type="button"
                    aria-pressed={selected}
                    onClick={toggle}
                    className={`symptom-chip${selected ? ' is-active' : ''}`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>
        </details>

        <details className="m3-details ocular-details">
          <summary>
            <span className="flex items-center gap-2">
              <Sliders size={15} aria-hidden="true" />
              قيم جاهزة وتعديل متقدم
            </span>
            <span className="text-[10px] font-semibold text-slate-400">للمراجع</span>
          </summary>
          <div className="details-body">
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

            <div className="flex items-center justify-between gap-2 flex-wrap mt-2">
              <button
                type="button"
                onClick={() => runAutoDetection(userImage, false)}
                disabled={!userImage}
                className="m3-btn m3-btn--secondary m3-btn--sm"
              >
                <Sparkles size={14} aria-hidden="true" />
                إعادة الكشف التلقائي
              </button>
              <span className="field-hint">HVID = 11.7 مم</span>
            </div>

            <div className="slider-row">
              <div className="slider-row__head">
                <span>مصدر القياس — AI_Quality_Flag</span>
                <output>
                  {aiQualityFlag === 1 && 'تلقائي (1)'}
                  {aiQualityFlag === 2 && 'محاولة ثانية (2)'}
                  {aiQualityFlag === 3 && 'تحديد يدوي (3)'}
                  {!aiQualityFlag && 'غير مسجل'}
                </output>
              </div>
              <div className="segmented w-fit">
                <button type="button" className="segmented__btn" aria-pressed={aiQualityFlag === 1} onClick={() => setAIQualityFlag(1)}>
                  1 — تلقائي
                </button>
                <button type="button" className="segmented__btn" aria-pressed={aiQualityFlag === 2} onClick={() => setAIQualityFlag(2)}>
                  2 — إعادة
                </button>
                <button type="button" className="segmented__btn" aria-pressed={aiQualityFlag === 3} onClick={() => setAIQualityFlag(3)}>
                  3 — يدوي
                </button>
              </div>
            </div>
          </div>
        </details>

        <div className={`ocular-status mt-3 is-${!hirschbergRecorded || !mrd1Recorded ? 'warn' : triageOcularFlag === 0 ? 'pass' : 'warn'}`}>
          <ShieldCheck size={16} aria-hidden="true" />
          <span>
            {(!hirschbergRecorded || !mrd1Recorded) && 'أكمل القياس: التقط صورة أو حدد النقاط يدوياً.'}
            {hirschbergRecorded && mrd1Recorded && triageOcularFlag === 0 && 'القياسات ضمن الحدود المبدئية.'}
            {hirschbergRecorded && mrd1Recorded && triageOcularFlag === 1 && `اشتباه حَوَل — ${prismDiopters} PD تقديري.`}
            {hirschbergRecorded && mrd1Recorded && triageOcularFlag === 2 && `MRD₁ منخفض (${mrd1MM.toFixed(1)} مم).`}
            {hirschbergRecorded && mrd1Recorded && triageOcularFlag === 3 && 'اشتباه حَوَل مع تدلي جفن — يحتاج تقييماً.'}
          </span>
        </div>

        <button type="button" onClick={onProceedToCDSS} className="m3-btn m3-btn--primary m3-btn--block mt-3">
          المتابعة إلى التحليل
          <ChevronDown size={16} className="-rotate-90" aria-hidden="true" />
        </button>
      </section>
    </div>
  );
};
