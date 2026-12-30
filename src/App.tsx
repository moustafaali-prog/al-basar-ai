/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  BookOpen,
  Camera,
  Check,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  Fingerprint,
  Hospital,
  LayoutDashboard,
  Lock,
  Menu,
  LogIn,
  LogOut,
  RefreshCw,
  Ruler,
  Share,
  Smartphone,
  Sparkles,
  Stethoscope,
  Timer,
  UserCheck,
  Wrench,
} from 'lucide-react';

import {
  CalibrationData,
  StudentScreeningRecord,
  SupervisorSaveResult,
  WHOPreScreenDraft,
  WHOPreScreenResponses,
} from './types';
import {
  classifyClinicalDecision,
  computeBlurCardTier,
  isValidLogmar,
  isUntestableLogmar,
  paperReferral6_12,
  smartAcuityRefer6_12,
  smartAcuityRefer6_9_5,
  snellen6mRefer6_9_5,
  snellenLabelToLogmar,
  snellenToLogmar,
  UNTTESTABLE_LOGMAR,
  worseEyeLogMAR,
} from './utils/acuityMath';
import {
  DIGITAL_FIRST_SEQUENCE,
  PARTICIPANT_ID_LAST,
  PAPER_FIRST_SEQUENCE,
  crossoverAssignmentForParticipant,
  extractParticipantNumber,
  generateParticipantId,
  normalizeParticipantId,
  randomBlockSeqLabel,
} from './utils/recordIdentity';
import { EXTERNAL_EYE_FLAGS, canonicalizeExternalEyeFlag } from './constants/protocolV64';
import { analyzeRecordMerge } from './utils/recordMerge';
import { useRecordsStore } from './hooks/useRecordsStore';
import { useScreeningSession } from './hooks/useScreeningSession';
import { useDraftAutosave } from './hooks/useDraftAutosave';
import { useCloudSync } from './hooks/useCloudSync';
import {
  defaultAgeForGrade,
  readSessionContext,
} from './utils/sessionContext';
import type { ActiveScreeningDraft } from './utils/screeningDraft';
import { purgeLegacyEyePhotoStore } from './utils/eyePhotoStore';
import {
  clearRecords as clearIndexedRecords,
  deleteRecord as deleteIndexedRecord,
  loadAllRecords,
  saveRecords as saveIndexedRecords,
} from './utils/recordStore';
import {
  APP_BUILD_VERSION,
  detectDeviceEnvironment,
  schoolIdFromName,
} from './utils/deviceEnvironment';

import { useFeedback } from './components/FeedbackProvider';
import { isSupabaseConfigured } from './utils/supabaseConfig';
import {
  SUPERVISOR_PROTOCOL_COLUMNS,
  validateSupervisorUpdate,
} from './utils/supervisorProtocol';
import { AppErrorBoundary } from './components/AppErrorBoundary';
import type { CloudAuthUser } from './utils/supabaseAuth';
import {
  clearExaminerProfile,
  getOrCreateDeviceId,
  isSessionLocked,
  loadExaminerProfile,
  purgeLegacyAdminPin,
  saveExaminerProfile,
  setSessionLocked,
  type ExaminerProfile,
} from './utils/examinerProfile';
import {
  clearBiometricCredential,
  getBiometricBinding,
  hasBiometricCredential,
} from './utils/biometricAuth';
import { useInstallPrompt } from './utils/useInstallPrompt';
import { useHardwareBackButton } from './utils/useHardwareBackButton';

type ClinicalStepId = 'protocol' | 'acuity' | 'biometry' | 'cdss';
type ActiveTab = ClinicalStepId;
type ChartMode = 'HOTV' | 'TUMBLING_E';

/**
 * Keep the first paint focused on the current station. Camera/vision,
 * statistics, training and cloud-management code are fetched only when the
 * examiner actually opens that part of the workflow.
 */
const RegistrationAndPaperStation = lazy(() =>
  import('./components/RegistrationAndPaperStation').then(({ RegistrationAndPaperStation }) => ({
    default: RegistrationAndPaperStation,
  })),
);
const AdaptiveAcuityStation = lazy(() =>
  import('./components/AdaptiveAcuityStation').then(({ AdaptiveAcuityStation }) => ({
    default: AdaptiveAcuityStation,
  })),
);
const OcularBiometryStation = lazy(() =>
  import('./components/OcularBiometryStation').then(({ OcularBiometryStation }) => ({
    default: OcularBiometryStation,
  })),
);
const CDSSAndEmpathySimulator = lazy(() =>
  import('./components/CDSSAndEmpathySimulator').then(({ CDSSAndEmpathySimulator }) => ({
    default: CDSSAndEmpathySimulator,
  })),
);
const CalibrationModule = lazy(() =>
  import('./components/CalibrationModule').then(({ CalibrationModule }) => ({
    default: CalibrationModule,
  })),
);
const MasterDatabaseAndStatistics = lazy(() =>
  import('./components/MasterDatabaseAndStatistics').then(({ MasterDatabaseAndStatistics }) => ({
    default: MasterDatabaseAndStatistics,
  })),
);
const NurseSUSScale = lazy(() =>
  import('./components/NurseSUSScale').then(({ NurseSUSScale }) => ({
    default: NurseSUSScale,
  })),
);
const MethodologyAndGoldStandardModal = lazy(() =>
  import('./components/MethodologyAndGoldStandardModal').then(({ MethodologyAndGoldStandardModal }) => ({
    default: MethodologyAndGoldStandardModal,
  })),
);
const InteractiveStudentTrainingModal = lazy(() =>
  import('./components/InteractiveStudentTrainingModal').then(({ InteractiveStudentTrainingModal }) => ({
    default: InteractiveStudentTrainingModal,
  })),
);
const CloudAuthModal = lazy(() =>
  import('./components/CloudAuthModal').then(({ CloudAuthModal }) => ({
    default: CloudAuthModal,
  })),
);
const AdminDashboard = lazy(() =>
  import('./components/AdminDashboard').then(({ AdminDashboard }) => ({
    default: AdminDashboard,
  })),
);
const PHCCVerificationPage = lazy(() =>
  import('./components/PHCCVerificationPage').then(({ PHCCVerificationPage }) => ({
    default: PHCCVerificationPage,
  })),
);
const ExaminerRecordsPanel = lazy(() =>
  import('./components/ExaminerRecordsPanel').then(({ ExaminerRecordsPanel }) => ({
    default: ExaminerRecordsPanel,
  })),
);
const CloudSettingsPanel = lazy(() =>
  import('./components/CloudSettingsPanel').then(({ CloudSettingsPanel }) => ({
    default: CloudSettingsPanel,
  })),
);
const WashoutTimer = lazy(() =>
  import('./components/WashoutTimer').then(({ WashoutTimer }) => ({
    default: WashoutTimer,
  })),
);

const LazyContentFallback: React.FC<{ label?: string }> = ({
  label = 'جارٍ تجهيز المحتوى…',
}) => (
  <div className="lazy-content-fallback" role="status" aria-live="polite">
    <span className="lazy-content-fallback__dot" aria-hidden="true" />
    <span>{label}</span>
  </div>
);

const CLINICAL_STEPS = [
  {
    id: 'protocol',
    num: 1,
    label: 'التلميذ',
    tabLabel: 'تسجيل',
    meta: 'التعريف والموافقة',
    description: 'سجّل هوية التلميذ وموافقة ولي الأمر.',
    icon: UserCheck,
  },
  {
    id: 'acuity',
    num: 2,
    label: 'النظر',
    tabLabel: 'البصر',
    meta: 'لوحة العينين',
    description: 'اعرض الرموز وسجّل استجابة كل عين.',
    icon: Eye,
  },
  {
    id: 'biometry',
    num: 3,
    label: 'صورة العين',
    tabLabel: 'الكاميرا',
    meta: 'المنعكس والجفن',
    description: 'التقط صورة العينين وراجع المحاذاة.',
    icon: Camera,
  },
  {
    id: 'cdss',
    num: 4,
    label: 'النتيجة',
    tabLabel: 'النتيجة',
    meta: 'الإحالة والبطاقة',
    description: 'راجع النتيجة وسلّم الإرشادات ثم احفظ.',
    icon: Activity,
  },
] as const;

const EMPTY_WHO_PRE_SCREEN: WHOPreScreenDraft = {
  childAssent: '',
  diabetes: '',
  eyePainOrSevereItch: '',
  parentVisionConcern: '',
  parentHearingConcern: '',
  teacherVisionConcern: '',
  learningConcern: '',
  spectacles: '',
  hearingAids: '',
};

/** Loaded once per page load so a school morning keeps its school/nurse context. */
const INITIAL_SESSION_CONTEXT = readSessionContext();

/** Supabase `storageKey` used by `supabaseClient.ts`. */
const CLOUD_AUTH_STORAGE_KEY = 'albasar_cloud_auth_v1';

/**
 * A local-only examiner should never download the Supabase SDK (≈216 KB) just
 * to discover there is no cloud session. The SDK is imported on the first
 * sign-in attempt instead.
 */
const hasStoredCloudSession = (): boolean => {
  try {
    return Boolean(window.localStorage.getItem(CLOUD_AUTH_STORAGE_KEY));
  } catch {
    return false;
  }
};

export default function App() {
  const { notify, confirmAction } = useFeedback();

  // Active screen state. Clinical steps are the 4-step wizard; admin views are secondary.
  const [activeTab, setActiveTab] = useState<ActiveTab>('protocol');
  const [lastClinicalTab, setLastClinicalTab] = useState<ClinicalStepId>('protocol');
  const [adminOpen, setAdminOpen] = useState(false);
  const [phccOpen, setPhccOpen] = useState(false);
  const [qrScannerOpen, setQrScannerOpen] = useState(false);
  const [qrScannerCloseSignal, setQrScannerCloseSignal] = useState(0);
  /** Compact account popover (lock / sign-out) in the top bar. */
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  /**
   * Supervisor drawer panels.
   *
   * - `dashboard` — the live, role-scoped data view (admin only).
   * - `tools`     — calibration / training / cloud plumbing (admin only).
   * - `calib`     — the examiner's screen-calibration tool.
   * - `records`   — the examiner's own records + CSV download.
   */
  const [adminPanel, setAdminPanel] = useState<'dashboard'|'tools'|'calib'|'records'|'sus'|'method'|'training'|'cloud'>('calib');

  // Methodology Modal State
  const [isMethodologyOpen, setIsMethodologyOpen] = useState(false);
  // Interactive Student Field Training & WHO Scenario Simulator
  const [isTrainingOpen, setIsTrainingOpen] = useState(false);
  // Calibration State
  const [calibration, setCalibration] = useState<CalibrationData>(() => {
    const saved = localStorage.getItem('albasar_calibration_v3');
    if (saved) {
      try {
        const parsed = JSON.parse(saved) as CalibrationData;
        return {
          ...parsed,
          // Old calibration records were timestamped automatically. Require one physical
          // re-check on this device before presenting them as calibrated.
          isCalibrated: parsed.isCalibrated === true,
        };
      } catch (e) {
        // Fallback
      }
    }
    return {
      pxPerMM: 3.78,
      referenceType: 'CARD_85_6',
      referenceLengthMM: 85.6,
      sliderPixelWidth: 324,
      estimatedDPI: 96,
      lastCalibratedDate: '',
      isCalibrated: false,
      testingDistanceMeters: 2.0,
    };
  });

  const handleUpdateCalibration = (data: CalibrationData) => {
    setCalibration(data);
    localStorage.setItem('albasar_calibration_v3', JSON.stringify(data));
  };

  // Student Demographics & Protocol State
  const [childId, setChildId] = useState('');
  /**
   * Child name for clinic staff verification and independent blinded PHCC
   * matching (the operational linking key alongside `Child_ID`).
   *
   * It is persisted in the draft, synced to Supabase (`child_name`) and
   * included in `generateLinkingMatchingCSV`, but it is deliberately absent
   * from the IRB-compliant SPSS analysis export (`generateSPSS_CSV`).
   */
  const [childName, setChildName] = useState('');
  const [consentFlashPhoto, setConsentFlashPhoto] = useState<0 | 1>(1);
  const [examinerId, setExaminerId] = useState(INITIAL_SESSION_CONTEXT.examinerId);
  const [parentalConsent, setParentalConsent] = useState<number>(0);
  const [schoolName, setSchoolName] = useState(INITIAL_SESSION_CONTEXT.schoolName);
  const [schoolSector, setSchoolSector] = useState(INITIAL_SESSION_CONTEXT.schoolSector);
  const [gradeLevel, setGradeLevel] = useState<number>(INITIAL_SESSION_CONTEXT.gradeLevel);
  const [ageYears, setAgeYears] = useState<number>(() =>
    defaultAgeForGrade(INITIAL_SESSION_CONTEXT.gradeLevel),
  );
  const [gender, setGender] = useState('');
  const [wearsGlasses, setWearsGlasses] = useState<number>(-1);
  const [crossoverSequence, setCrossoverSequence] = useState('PAPER_FIRST');
  const [whoPreScreen, setWHOPreScreen] = useState<WHOPreScreenDraft>(EMPTY_WHO_PRE_SCREEN);
  const [paperExaminerId, setPaperExaminerId] = useState(INITIAL_SESSION_CONTEXT.paperExaminerId);
  const [smartExaminerId, setSmartExaminerId] = useState(INITIAL_SESSION_CONTEXT.smartExaminerId);
  /**
   * The second examiner on duty (dual-examiner blinding). When set, the paper
   * and digital stations each offer a one-tap hand-over.
   */
  const [alternateExaminerId, setAlternateExaminerId] = useState(
    INITIAL_SESSION_CONTEXT.alternateExaminerId,
  );
  const [paperStartedAt, setPaperStartedAt] = useState('');
  const [paperCompletedAt, setPaperCompletedAt] = useState('');
  const [smartStartedAt, setSmartStartedAt] = useState('');
  const [smartCompletedAt, setSmartCompletedAt] = useState('');
  /** True while Step 2 owns the viewport, including the OD→OS hand-over gate. */
  const [clinicalAcuityRunning, setClinicalAcuityRunning] = useState(false);
  const [referralPHCC, setReferralPHCC] = useState(INITIAL_SESSION_CONTEXT.referralPHCC);

  // Station 1: Paper (6m)
  const [paperOd, setPaperOd] = useState('');
  const [paperOs, setPaperOs] = useState('');
  const [paperTimeSec, setPaperTimeSec] = useState<number>(0);

  // Station 2-A: Smart Mobile (2m)
  const [smartOd, setSmartOd] = useState('');
  const [smartOs, setSmartOs] = useState('');
  const [smartTimeSec, setSmartTimeSec] = useState<number>(0);

  // Station 2-B: Ocular Biometry & Hirschberg
  const [hirschbergMM, setHirschbergMM] = useState<number>(0.2);
  const [mrd1MM, setMrd1MM] = useState<number>(4.1);
  const [hirschbergRecorded, setHirschbergRecorded] = useState(false);
  const [mrd1Recorded, setMrd1Recorded] = useState(false);
  const [triageOcularFlag, setTriageOcularFlag] = useState<number>(0);
  const [aiQualityFlag, setAIQualityFlag] = useState<number>(0); // 1 = Auto, 2 = Retake, 3 = Manual Tap Fallback
  const [asthenopiaScore, setAsthenopiaScore] = useState<number>(0);
  const [externalEyeFindings, setExternalEyeFindings] = useState<string[]>([]);
  const [externalEyeOther, setExternalEyeOther] = useState('');
  const [externalEyeScreened, setExternalEyeScreened] = useState(false);
  /**
   * Compressed diagnostic-clarity photo of the current child's eyes.
   * The binary blob is stored in IndexedDB (keyed by Child_ID) so the local
   * record payload in localStorage never grows past a few kilobytes.
   */
  const [eyePhoto, setEyePhoto] = useState<{ blob: Blob; dataUrl: string } | null>(null);
  /** Number of usable captures in the current session (retries = attempts - 1). */
  const [captureAttemptCount, setCaptureAttemptCount] = useState<number>(0);
  /** ISO timestamp of the first entry into Step 3 (ocular biometry timing). */
  const [biometryStartedAt, setBiometryStartedAt] = useState<string>('');

  // Database state — Phase 5: extracted into `useRecordsStore` (verbatim move,
  // no behaviour change). Owns records + IndexedDB/localStorage persistence.
  const { records, setRecords, recordsReady, persistRecords } = useRecordsStore(notify);
  /** ISO timestamp of the last local JSON backup export. */
  const [lastBackupAt, setLastBackupAt] = useState<string>(() => {
    try {
      return localStorage.getItem('albasar_last_backup_at') ?? '';
    } catch {
      return '';
    }
  });

  const [isOnline, setIsOnline] = useState<boolean>(typeof navigator !== 'undefined' ? navigator.onLine : true);

  // Cloud auth is optional: local screening always works, cloud sync is opt-in.
  const [cloudUser, setCloudUser] = useState<CloudAuthUser | null>(null);
  const [cloudLoginOpen, setCloudLoginOpen] = useState<boolean>(false);
  /** True while the startup authentication gate is blocking the workflow. */
  const [authGateMode, setAuthGateMode] = useState<boolean>(false);
  /** True once the local session is unlocked (signed in, restored, or offline). */
  const [sessionActive, setSessionActive] = useState<boolean>(false);
  /** True once the lazy auth bootstrap has finished (or Supabase is absent). */
  const [cloudAuthReady, setCloudAuthReady] = useState<boolean>(!isSupabaseConfigured());
  /** Password recovery flow active */
  const [passwordResetMode, setPasswordResetMode] = useState<boolean>(false);
  const [newPassword, setNewPassword] = useState('');
  const [resetError, setResetError] = useState<string>('');
  /** Locally persisted examiner identity (never contains a password). */
  const [examinerProfile, setExaminerProfile] = useState<ExaminerProfile | null>(() => loadExaminerProfile());
  /** True when this device has a biometric credential bound to an examiner. */
  const [biometricBound, setBiometricBound] = useState<boolean>(() => hasBiometricCredential());
  /** Records waiting for the next cloud sync. */
  const pendingSyncCount = records.filter((record) => record._syncStatus !== 'synced').length;
  /** Records already confirmed on the supervisor cloud. */
  const syncedSyncCount = records.length - pendingSyncCount;

  /**
   * One shared Supabase auth listener. It is created only when this device
   * actually has (or just created) a cloud session, never for local-only use.
   */
  const cloudAuthUnsubscribeRef = useRef<(() => void) | null>(null);
  const cloudAuthSubscribingRef = useRef(false);

  const ensureCloudAuthSubscription = useCallback(async () => {
    if (cloudAuthUnsubscribeRef.current || cloudAuthSubscribingRef.current) return;
    cloudAuthSubscribingRef.current = true;
    try {
      const { subscribeToCloudAuth } = await import('./utils/supabaseAuth');
      cloudAuthUnsubscribeRef.current = await subscribeToCloudAuth((user) => setCloudUser(user));
    } catch {
      // Offline-first: the local workflow does not depend on a live listener.
    } finally {
      cloudAuthSubscribingRef.current = false;
    }
  }, []);

  /**
   * Server-trusted role.
   *
   * The role is **never** decided by the client: it is read from the Supabase
   * JWT (`app_metadata.role`), which only the Supabase dashboard or a
   * `service_role` key can set. A signed-out device is always an examiner.
   */
  // Phase 5: sticky session persistence + server-trusted role live in
  // `useScreeningSession` (verbatim move, no behaviour change).
  const { effectiveRole, isAdminSession } = useScreeningSession({
    schoolName,
    schoolSector,
    referralPHCC,
    examinerId,
    paperExaminerId,
    smartExaminerId,
    alternateExaminerId,
    gradeLevel,
  }, cloudUser);

  // Phase 5: keep a ref to the latest dataset so the sync/pull callbacks in
  // `useCloudSync` never read a stale closure.
  const recordsRef = useRef<StudentScreeningRecord[]>([]);
  useEffect(() => {
    recordsRef.current = records;
  }, [records]);

  // Phase 5: cloud sync orchestration (push, pull, outbox drain) lives in
  // `useCloudSync` (verbatim move, no behaviour change).
  const {
    isSyncing,
    outboxPending,
    refreshOutboxCount,
    syncLocalRecordsToCloud,
    pullLatestFromCloud,
  } = useCloudSync({
    isOnline,
    cloudUser,
    isAdminSession,
    recordsRef,
    setRecords,
    persistRecords,
    notify,
  });

  /* ---------------- Native PWA install experience ---------------- */
  const installPrompt = useInstallPrompt();

  /* ---------------- Hardware back button (Android) ---------------- */
  const closeOverlayFromBack = useCallback((id: string) => {
    if (id === 'auth') { setCloudLoginOpen(false); setAuthGateMode(false); setSessionActive(true); return; }
    if (id === 'admin') { setAdminOpen(false); return; }
    if (id === 'phcc') { setPhccOpen(false); return; }
    if (id === 'training') { setIsTrainingOpen(false); return; }
    if (id === 'methodology') { setIsMethodologyOpen(false); return; }
    if (id === 'qr-scanner') {
      setQrScannerOpen(false);
      setQrScannerCloseSignal((n) => n + 1);
      return;
    }
  }, []);

  const backButton = useHardwareBackButton(closeOverlayFromBack);
  /** Overlay ids that were open on the previous render (history bookkeeping). */
  const previousOverlaysRef = useRef<string[]>([]);

  /**
   * Keep the browser history in sync with the open overlays so the Android
   * hardware back button closes the top-most sheet instead of leaving the app.
   */
  useEffect(() => {
    const overlays: Array<[string, boolean]> = [
      ['auth', cloudLoginOpen],
      ['admin', adminOpen],
      ['phcc', phccOpen],
      ['training', isTrainingOpen],
      ['methodology', isMethodologyOpen],
      ['qr-scanner', qrScannerOpen],
    ];
    const openIds = overlays.filter(([, isOpen]) => isOpen).map(([id]) => id);
    const previous = previousOverlaysRef.current;
    previousOverlaysRef.current = openIds;

    // Register newly opened overlays.
    openIds.forEach((id) => {
      if (!previous.includes(id)) backButton.registerOpen(id);
    });
    // Unregister overlays that closed themselves.
    previous.forEach((id) => {
      if (!openIds.includes(id)) backButton.registerClose(id);
    });
  }, [cloudLoginOpen, adminOpen, isTrainingOpen, isMethodologyOpen, qrScannerOpen, backButton]);

  useEffect(() => {
    const updateOnline = () => setIsOnline(navigator.onLine);
    window.addEventListener('online', updateOnline);
    window.addEventListener('offline', updateOnline);
    return () => {
      window.removeEventListener('online', updateOnline);
      window.removeEventListener('offline', updateOnline);
    };
  }, []);

  // Phase 5: the outbox pending count + refresh live in `useCloudSync` (below);
  // `outboxPending` feeds the calm «X سجل قيد الانتظار» indicator.

  // Coming back online: drain the outbox first (records → SUS → QA duplicates).
  useEffect(() => {
    if (!isOnline || !cloudUser || cloudUser.id.startsWith('local-')) return;
    let cancelled = false;
    void (async () => {
      try {
        const { flushSyncOutbox } = await import('./utils/supabaseClient');
        const result = await flushSyncOutbox();
        if (!cancelled && result.flushed > 0) {
          notify(`تمت مزامنة ${result.flushed} سجل مؤجل من صندوق المزامنة.`, 'success');
        }
      } catch {
        // The queue keeps backoff state; the next online event retries.
      } finally {
        if (!cancelled) void refreshOutboxCount();
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOnline, cloudUser?.id]);

  // Dismiss the compact account popover on an outside click or Escape.
  useEffect(() => {
    if (!accountMenuOpen) return;
    const close = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('.topbar__account')) return;
      setAccountMenuOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setAccountMenuOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', onKey);
    };
  }, [accountMenuOpen]);

  /**
   * Auto-retry when the device comes back online. New/imported/supervisor
   * edits call the sync path directly, while this effect covers records that
   * were created while the device was offline.
   */
  useEffect(() => {
    if (!isOnline || !cloudAuthReady) return;
    if (!isSupabaseConfigured() || !cloudUser || cloudUser.id.startsWith('local-')) return;
    const timer = window.setTimeout(() => {
      void syncLocalRecordsToCloud(true);
    }, 1200);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOnline, cloudUser?.id, cloudAuthReady]);

  // Initialise cloud auth lazily after first paint — it does not block the offline-first UI.
  useEffect(() => {
    if (!isSupabaseConfigured()) {
      setCloudAuthReady(true);
      return;
    }

    const profile = loadExaminerProfile();
    const mayHaveCloudSession =
      hasStoredCloudSession() || Boolean(profile?.rememberMe && profile.userId);
    if (!mayHaveCloudSession) {
      // Local-only device: defer the whole Supabase SDK until a sign-in attempt.
      setCloudAuthReady(true);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const { loadCloudAuthUser, refreshCloudSession } = await import('./utils/supabaseAuth');
        const user = await loadCloudAuthUser();
        if (cancelled) return;
        setCloudUser(user);
        await ensureCloudAuthSubscription();

        // "Keep me signed in" restore: silently refresh the Supabase JWT in the
        // background so the restored session is never stale. A failure is
        // non-fatal — the local session keeps working offline.
        if (user && profile?.rememberMe && !isSessionLocked()) {
          try {
            const refreshed = await refreshCloudSession();
            if (!cancelled && refreshed) setCloudUser(refreshed);
          } catch {
            // keep the cached session
          }
        }
      } catch {
        // Offline-first: ignore cloud session restoration errors.
      } finally {
        if (!cancelled) setCloudAuthReady(true);
      }
    }, 800);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      cloudAuthUnsubscribeRef.current?.();
      cloudAuthUnsubscribeRef.current = null;
    };
  }, [ensureCloudAuthSubscription]);

  // Detect password recovery flow from Supabase redirect
  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    const params = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const search = new URLSearchParams(window.location.search);
    const type = params.get('type') || search.get('type');
    if (type === 'recovery') {
      setPasswordResetMode(true);
      // Clean URL to avoid re-trigger
      window.history.replaceState(null, '', window.location.pathname + window.location.hash.replace(/([&?])type=recovery/, ''));
    }
  }, []);

  useEffect(() => {
    setLastClinicalTab(activeTab);
  }, [activeTab]);

  /**
   * Startup gate.
   *
   * The app is usable in three ways, in priority order:
   *  1. **Silent restore** — the examiner enabled "keep me signed in", the
   *     device was not locked, and a cloud session still exists. The JWT is
   *     refreshed in the background and the examiner lands straight in the
   *     workflow.
   *  2. **Biometric unlock** — the examiner locked the app or signed out and
   *     a fingerprint / Face ID credential is bound to this device. The gate
   *     shows a prominent one-tap unlock that also works fully offline.
   *  3. **Explicit sign-in** — everything else.
   *
   * In every case a visible "continue locally" escape hatch keeps emergency
   * offline screening unblocked.
   */
  useEffect(() => {
    const profile = loadExaminerProfile();
    setExaminerProfile(profile);
    setBiometricBound(hasBiometricCredential());
    // The retired local supervisor PIN is replaced by the server-trusted role.
    purgeLegacyAdminPin();
    // IRB Option A-RLS: remove any legacy eye-photo IndexedDB on boot.
    void purgeLegacyEyePhotoStore();

    const locked = isSessionLocked();
    const canRestore = Boolean(profile?.rememberMe) && !locked;

    if (canRestore && profile) {
      // Restore the local session immediately — the cloud JWT refresh happens
      // in the background and never blocks the first paint. The role is left
      // at the least-privilege default until the server session confirms it.
      setSessionActive(true);
      setCloudUser({
        id: profile.userId || `local-${profile.deviceId}`,
        email: profile.email || null,
        fullName: profile.fullName || null,
        role: 'examiner',
      });
      if (profile.fullName) {
        setExaminerId((current) => (current.trim() ? current : profile.fullName));
      }
      return;
    }

    // No restorable session — show the gate (biometric button first when a
    // credential is bound to this device).
    const timer = window.setTimeout(() => {
      setAuthGateMode(true);
      setCloudLoginOpen(true);
    }, 420);
    return () => window.clearTimeout(timer);
  }, []);

  /** Auto-fill the examiner field in Step 1 with the signed-in triple name. */
  useEffect(() => {
    const fullName = examinerProfile?.fullName?.trim();
    if (!fullName) return;
    setExaminerId((current) => (current.trim() ? current : fullName));
  }, [examinerProfile]);

  // When a supervisor opens the live dashboard, immediately pull records that
  // examiner devices have already synced instead of showing only this browser's
  // local dataset.
  useEffect(() => {
    if (!adminOpen || adminPanel !== 'dashboard' || !isAdminSession) return;
    if (!isOnline || !isSupabaseConfigured()) return;
    void pullLatestFromCloud();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adminOpen, adminPanel, isAdminSession]);

  /**
   * Shared supervisor/reference-standard save path.
   *
   * The complete edit is persisted to IndexedDB first, then an immediate
   * authenticated Supabase upsert is attempted. The row becomes `synced` only
   * after the cloud accepts every field; a missing schema column or network
   * failure leaves the complete edit pending for a safe retry.
   */
  const handleUpdateRecord = async (
    updated: StudentScreeningRecord,
  ): Promise<SupervisorSaveResult> => {
    const validationError = validateSupervisorUpdate(updated);
    if (validationError) {
      notify(validationError, 'error');
      return { saved: false, cloudSynced: false, message: validationError };
    }

    const pendingRecord: StudentScreeningRecord = { ...updated, _syncStatus: 'pending' };
    const updatedList = records.map((record) => (
      record.Child_ID === updated.Child_ID ? pendingRecord : record
    ));
    if (!(await persistRecords(updatedList))) {
      const message = 'تعذر حفظ التعديل محلياً؛ لم تُعتمد تغييرات المشرف.';
      notify(message, 'error');
      return { saved: false, cloudSynced: false, message };
    }
    setRecords(updatedList);

    if (!isOnline) {
      const message = 'حُفظ التعديل محلياً وهو بانتظار المزامنة عند عودة الاتصال.';
      notify(message, 'info');
      return { saved: true, cloudSynced: false, message };
    }
    if (!isSupabaseConfigured() || !cloudUser || cloudUser.id.startsWith('local-')) {
      const message = 'حُفظ التعديل محلياً؛ سجّل الدخول إلى حساب المشرف لإرساله إلى Supabase.';
      notify(message, 'info');
      return { saved: true, cloudSynced: false, message };
    }

    try {
      const { upsertScreeningRecord } = await import('./utils/supabaseClient');
      const ownerId = pendingRecord.Owner_ID || cloudUser.id;
      const diagnostic = await upsertScreeningRecord(pendingRecord, ownerId);
      const droppedColumns = diagnostic.droppedColumns ?? [];
      if (droppedColumns.length > 0) {
        const criticalColumns = droppedColumns.filter((column) =>
          (SUPERVISOR_PROTOCOL_COLUMNS as readonly string[]).includes(column),
        );
        const detail = criticalColumns.length > 0 ? criticalColumns.join('، ') : droppedColumns.join('، ');
        const message = `حُفظ التعديل محلياً، لكن قاعدة البيانات تفتقد حقول البروتوكول: ${detail}. نفّذ supabase/quick-migration.sql ثم أعد المزامنة.`;
        notify(message, 'error');
        return { saved: true, cloudSynced: false, message };
      }

      const syncedRecord: StudentScreeningRecord = {
        ...pendingRecord,
        Owner_ID: ownerId,
        _syncStatus: 'synced',
      };
      const syncedList = updatedList.map((record) => (
        record.Child_ID === pendingRecord.Child_ID ? syncedRecord : record
      ));
      if (!(await persistRecords(syncedList))) {
        const message = 'رُفع التعديل إلى Supabase، لكن تعذر تحديث حالة IndexedDB؛ سيعاد المحاولة.';
        notify(message, 'error');
        return { saved: true, cloudSynced: true, message };
      }
      setRecords(syncedList);
      const message = 'حُفظت تحديثات المعيار المرجعي والزيارة الثانية محلياً وفي Supabase.';
      notify(message, 'success');
      return { saved: true, cloudSynced: true, message };
    } catch (error) {
      const message = `حُفظ التعديل محلياً، لكن تعذر إرساله إلى Supabase: ${error instanceof Error ? error.message : String(error)}`;
      notify(message, 'error');
      return { saved: true, cloudSynced: false, message };
    }
  };

  const handleImportRecords = async (incoming: StudentScreeningRecord[]) => {
    const analysis = analyzeRecordMerge(records, incoming);
    if (analysis.conflicts.length) {
      notify(`تغيرت البيانات أثناء مراجعة الملف؛ أُلغي الدمج بسبب تعارض المعرفات: ${analysis.conflicts.slice(0, 5).join('، ')}.`, 'error');
      return;
    }
    const updated = [
      ...analysis.additions.map(r => ({ ...r, _syncStatus: 'pending' as const })),
      ...records,
    ];
    if (!(await persistRecords(updated))) return;
    setRecords(updated);
    notify(`اكتمل الدمج: أضيف ${analysis.additions.length} سجل محلياً.`, 'success');
  };

  const handleClearRecords = async () => {
    const accepted = await confirmAction({
      title: 'حذف السجلات المحلية؟',
      message: 'سيؤدي هذا إلى حذف جميع سجلات الفحص من هذا المتصفح. لا يمكن التراجع عن الحذف.',
      confirmLabel: 'حذف السجلات',
      danger: true,
    });
    if (accepted) {
      try {
        localStorage.removeItem('albasar_master_records_v3');
      } catch {
        // A blocked localStorage must not prevent clearing IndexedDB.
      }
      await clearIndexedRecords().catch(() => undefined);
      setRecords([]);
      notify('حُذفت السجلات من التخزين المحلي لهذا المتصفح.', 'success');
    }
  };

  const openCloudLogin = () => {
    setAuthGateMode(false);
    setCloudLoginOpen(true);
  };

  const handleCloudSignedIn = (user: CloudAuthUser) => {
    setCloudUser(user);
    setSessionActive(true);
    setSessionLocked(false);
    const fullName = user.fullName?.trim();
    const email = user.email?.trim() ?? '';
    // The modal already persisted the identity (full name + device); reuse it
    // so the top-bar badge and the record attribution stay consistent. The
    // role is mirrored from the server JWT — never from client input.
    const persisted = loadExaminerProfile();
    const profile = persisted ?? saveExaminerProfile({
      fullName: fullName ?? '',
      email: email || '',
      deviceId: examinerProfile?.deviceId,
    });
    const withRole = saveExaminerProfile({
      fullName: profile.fullName,
      email: profile.email,
      deviceId: profile.deviceId,
      userId: user.id,
      rememberMe: profile.rememberMe,
      role: user.role,
    });
    setExaminerProfile(withRole);
    setBiometricBound(hasBiometricCredential());
    if (withRole.fullName) {
      setExaminerId((current) => (current.trim() ? current : withRole.fullName));
    }
    // A device that skipped the startup Supabase bootstrap starts listening
    // now, so token refreshes and sign-outs stay in sync with the UI.
    void ensureCloudAuthSubscription();
    notify('تم تسجيل الدخول إلى سحابة المشرف.', 'success');

    // An admin session immediately loads the full dataset so the live
    // dashboard is never empty when it is opened.
    if (user.role === 'admin') {
      window.setTimeout(() => {
        void pullLatestFromCloud();
      }, 400);
    }
  };

  const handleCloseCloudLogin = () => {
    setCloudLoginOpen(false);
    setAuthGateMode(false);
    // Leaving the gate without signing in must never block the offline
    // workflow — the examiner keeps screening locally.
    setSessionActive(true);
  };

  /**
   * 🔒 Lock the app — WITHOUT revoking the Supabase session.
   *
   * The `refresh_token` stays alive, so the next unlock (biometric or
   * password) lands on a live, renewable session and cloud sync keeps
   * working. Only the UI is gated.
   */
  const handleLockApp = async () => {
    const binding = getBiometricBinding();
    const accepted = await confirmAction({
      title: 'قفل الجلسة على هذا الجهاز؟',
      message: binding
        ? 'يمكنك فتحه لاحقاً ببصمة الإصبع أو الوجه — بدون إنترنت. تبقى جلسة Supabase سارية وتستمر المزامنة فور فتح التطبيق.'
        : 'سيلزم إدخال البريد الإلكتروني والرمز السري عند فتح التطبيق. تبقى جلسة Supabase سارية وتستمر المزامنة فور فتح التطبيق.',
      confirmLabel: '🔒 قفل الجلسة',
    });
    if (!accepted) return;
    setSessionLocked(true);
    setSessionActive(false);
    setCloudLoginOpen(false);
    setAuthGateMode(true);
    // Re-open the gate so the biometric button is immediately reachable.
    window.setTimeout(() => setCloudLoginOpen(true), 60);
    notify('تم قفل الجلسة. افتحها بالبصمة أو بالرمز السري — المزامنة تبقى فعّالة.', 'info');
  };

  /**
   * 🚪 Full sign-out — revokes the Supabase session and clears the device
   * binding, so the next user on this handset starts from a clean gate.
   */
  const handleCloudSignOut = async () => {
    const accepted = await confirmAction({
      title: 'تبديل الحساب / خروج نهائي؟',
      message: 'سيتم إنهاء جلسة Supabase وإلغاء ربط البصمة على هذا الجهاز. تبقى السجلات المحلية محفوظة على الجهاز، وسيُطلب من الحساب التالي تسجيل الدخول قبل المزامنة.',
      confirmLabel: '🚪 خروج نهائي',
      danger: true,
    });
    if (!accepted) return;
    try {
      const { signOutOfCloud } = await import('./utils/supabaseAuth');
      await signOutOfCloud();
    } catch {
      // حتى إذا فشل طلب الشبكة، نُمسح الجلسة محلياً
    }
    setCloudUser(null);
    // The biometric binding belongs to the *device*, not to the account, and
    // must not be usable by the next user of this handset.
    try {
      clearBiometricCredential();
    } catch {
      // ignore storage failures
    }
    setBiometricBound(false);
    clearExaminerProfile();
    setExaminerProfile(null);
    setSessionLocked(false);
    setSessionActive(false);
    setAuthGateMode(true);
    setCloudLoginOpen(true);
    notify('تم تسجيل الخروج وإلغاء ربط البصمة. الفحص المحلي مستمر.', 'info');
  };

  const generateNextId = (sourceRecords: StudentScreeningRecord[] = records) => {
    /**
     * Device-scoped protocol IDs (`BAB-A4F-007`) inside the frozen frame
     * BAB-001..540. The 3-character device prefix makes the code globally
     * unique; the stratified permuted-block randomization (below) assigns the
     * crossover sequence — ID parity no longer plays any role (Protocol v6.4).
     */
    const deviceId = examinerProfile?.deviceId || getOrCreateDeviceId();
    const nextId = generateParticipantId(
      sourceRecords.map((record) => record.Child_ID),
      deviceId,
    );
    const nextNumber = extractParticipantNumber(nextId) ?? 0;
    // «كود تلقائي» pressed on a fresh, still-empty form must not silently wipe
    // what the examiner already set for the new child (consent/gender/glasses).
    // The full reset below only applies when moving to the NEXT participant.
    const freshRegistration = !childId.trim();
    setChildId(nextId);
    setChildName('');
    setCrossoverSequence(
      crossoverAssignmentForParticipant({
        schoolId: schoolIdFromName(schoolName),
        participantNumber: nextNumber,
        ageYears: defaultAgeForGrade(gradeLevel),
      }).sequence,
    );
    if (nextNumber > PARTICIPANT_ID_LAST) {
      notify(`تم استكمال إطار العينة المعتمد (BAB-${PARTICIPANT_ID_LAST}). راجع بروتوكول الدراسة قبل تسجيل مشاركين إضافيين.`, 'info');
    }
    setPaperStartedAt('');
    setPaperCompletedAt('');
    setSmartStartedAt('');
    setSmartCompletedAt('');
    setSmartOd('');
    setSmartOs('');
    setSmartTimeSec(0);
    // Grade and station examiner IDs are session-level and stay pre-filled.
    // Age is re-derived from the preserved grade so the next child starts with
    // a safe default, not a stale age.
    setAgeYears(defaultAgeForGrade(gradeLevel));
    if (!freshRegistration) {
      setParentalConsent(0);
      setGender('');
      setWearsGlasses(-1);
      setWHOPreScreen(EMPTY_WHO_PRE_SCREEN);
    }
    setHirschbergMM(0.2);
    setMrd1MM(4.1);
    setHirschbergRecorded(false);
    setMrd1Recorded(false);
    setTriageOcularFlag(0);
    setAIQualityFlag(0);
    setPaperOd('');
    setPaperOs('');
    setPaperTimeSec(0);
    setAsthenopiaScore(0);
    setExternalEyeFindings([]);
    setExternalEyeOther('');
    setExternalEyeScreened(false);
    setEyePhoto(null);
    setCaptureAttemptCount(0);
    setBiometryStartedAt('');
  };

  // Typing (or QR-scanning) a BAB-xxx code re-assigns the stratified
  // permuted-block crossover (Protocol v6.4: seed 20261227, blocks 4/6,
  // stratified by School_ID × age group 6–8 / 9–12).
  const handleChildIdChange = (id: string) => {
    setChildId(id);
    const number = extractParticipantNumber(id);
    setCrossoverSequence(
      number === null
        ? 'PAPER_FIRST'
        : crossoverAssignmentForParticipant({
            schoolId: schoolIdFromName(schoolName),
            participantNumber: number,
            ageYears,
          }).sequence,
    );
  };

  const handleCommitRecord = async () => {
    if (parentalConsent !== 1) {
      notify('لا يمكن حفظ السجل قبل تأكيد الموافقة المطلوبة وفق بروتوكول الدراسة.', 'error');
      return;
    }

    if (!childId.trim() || !examinerId.trim() || !paperExaminerId.trim() || !smartExaminerId.trim() || !paperStartedAt || !paperCompletedAt || !smartStartedAt || !smartCompletedAt || paperTimeSec <= 0 || smartTimeSec <= 0 || !schoolName.trim() || !schoolSector || gradeLevel < 1 || gradeLevel > 6 || ageYears < 5 || ageYears > 14 || !gender || (wearsGlasses !== 0 && wearsGlasses !== 1) || !crossoverSequence) {
      notify('أكمل معرفات الفاحصين، أزمنة المحطتين، التسلسل المخصص، وبيانات المشارك والمدرسة قبل الحفظ.', 'error');
      setActiveTab('protocol');
      return;
    }

    // Each station must contain its own examiner-entered results before the record can be committed.
    if (!paperOd.trim() || !paperOs.trim()) {
      notify('أدخل نتيجة كلتا العينين في محطة الفحص الورقي قبل حفظ السجل.', 'error');
      setActiveTab('protocol');
      return;
    }

    if (records.some((record) => normalizeParticipantId(record.Child_ID) === normalizeParticipantId(childId))) {
      notify('كود التلميذ موجود مسبقاً. أدخل كوداً فريداً قبل الحفظ.', 'error');
      setActiveTab('protocol');
      return;
    }

    // Strict Blinding Check: Station 2 Smart Acuity MUST be completed independently.
    if (!smartOd.trim() || !smartOs.trim()) {
      notify('أكمل نتيجة كلتا العينين في المحطة الرقمية بشكل مستقل عن نتيجة المحطة الورقية.', 'error');
      setActiveTab('acuity');
      return;
    }

    if (consentFlashPhoto === 1 && (!hirschbergRecorded || !mrd1Recorded)) {
      notify('أكمل قياسي المنعكس القرني وMRD₁ أو أكّد إدخال كل قيمة من قياس فعلي قبل حفظ السجل.', 'error');
      setActiveTab('biometry');
      return;
    }

    // For storage: Smart_LogMAR uses null for 88 (untestable), Paper_LogMAR uses raw LogMAR
    // odLog/osLog preserve 88 for untestable detection in clinical decision logic
    const odLog = snellenToLogmar(smartOd);       // raw: 88 → 88, else normal LogMAR or undefined
    const osLog = snellenToLogmar(smartOs);
    const pLogOd = snellenToLogmar(paperOd);
    const pLogOs = snellenToLogmar(paperOs);

    // For CSV export: 88 (untestable) becomes null, not 88
    const smartOdLogForCsv = snellenLabelToLogmar(smartOd);
    const smartOsLogForCsv = snellenLabelToLogmar(smartOs);

    const round2 = (value: number | null | undefined): number | null =>
      typeof value === 'number' && Number.isFinite(value) ? +value.toFixed(2) : null;

    // For storage: Smart_LogMAR stores null when 88 (untestable); for iod, use raw values
    const smartOdLogForStorage = round2(odLog === UNTTESTABLE_LOGMAR ? null : odLog);
    const smartOsLogForStorage = round2(osLog === UNTTESTABLE_LOGMAR ? null : osLog);

    // Inter-ocular difference: null when either eye is 88 or invalid (use raw values)
    const iod = isValidLogmar(odLog) && isValidLogmar(osLog)
      ? round2(Math.abs(odLog - osLog))
      : null;

    // Worse eye LogMAR for CSV (null when either eye is 88 or invalid)
    const worseSmartForCsv = [smartOdLogForCsv, smartOsLogForCsv].filter(isValidLogmar);
    const smartOdLogWorse = worseSmartForCsv.length === 2 ? Math.max(...worseSmartForCsv) : null;

    // For Paper, 6/60 is a valid 1.00 LogMAR (not 88 sentinel)
    const worsePaperForCsv = [pLogOd, pLogOs].filter(isValidLogmar);
    const paperLogWorse = worsePaperForCsv.length === 2 ? Math.max(...worsePaperForCsv) : null;

    // Paper (6 m) referral is completely independent of the smart composite.
    const paperRef = paperReferral6_12(paperOd, paperOs);
    const paperUntestable = isUntestableLogmar(pLogOd) || isUntestableLogmar(pLogOs);
    const smartUntestable = isUntestableLogmar(odLog) || isUntestableLogmar(osLog);
    const untestableReason = whoPreScreen.childAssent === 'NO' ? 1 : 2;

    const consentRefusedPhoto = consentFlashPhoto === 0;

    const decision = classifyClinicalDecision(
      smartOd,
      smartOs,
      consentRefusedPhoto ? null : hirschbergMM,
      consentRefusedPhoto ? null : mrd1MM,
      asthenopiaScore,
      {
        paperOd,
        paperOs,
        externalEyeFindings,
        whoPreScreen: {
          diabetes: whoPreScreen.diabetes,
          eyePainOrSevereItch: whoPreScreen.eyePainOrSevereItch,
          childAssent: whoPreScreen.childAssent,
        },
      },
    );

    // Decoupled decision: the composite flag is smart + ocular + external +
    // pre-screen only; the operational referral ORs in the independent paper flag.
    const compositeRefer = decision.referralCode === 1 ? 1 : 0;
    const actualReferral = paperRef === 1 || compositeRefer === 1 ? 1 : 0;
    const referralUrgency =
      decision.urgency === 'MODEL_NO_FLAG' && paperRef === 1
        ? 'MODEL_REVIEW' as const
        : decision.urgency;

    // Official WHO Sec 3.4 external-eye flags (legacy finding ids are mapped).
    const canonicalExternalFindings = externalEyeFindings.map(canonicalizeExternalEyeFlag);
    const externalEyeFlagValue = (flagId: string): 0 | 1 | null =>
      externalEyeScreened ? (canonicalExternalFindings.includes(flagId) ? 1 : 0) : null;

    // WHO pre-screen history flags (1/0; null when the answer is unknown).
    const preScreenCode = (answer: string): number | null =>
      answer === 'YES' ? 1 : answer === 'NO' ? 0 : null;
    const preParentTeacherConcern: number | null =
      whoPreScreen.parentVisionConcern === 'YES' || whoPreScreen.teacherVisionConcern === 'YES'
        ? 1
        : whoPreScreen.parentVisionConcern === 'NO' && whoPreScreen.teacherVisionConcern === 'NO'
          ? 0
          : null;

    // `CV_Capture_Method`: 0 = camera skipped (no flash-photo consent),
    // otherwise mirrors the AI capture provenance (1 auto, 2 retake, 3 manual).
    const cvCaptureMethod = consentRefusedPhoto ? 0 : (aiQualityFlag || 3);

    const whoPreScreenComplete = Object.values(whoPreScreen).every((value) => value !== '');
    const whoPreScreenResponses = whoPreScreenComplete
      ? (whoPreScreen as WHOPreScreenResponses)
      : undefined;

    /* ------------------------------------------------------------------ *
     * Protocol v5.2 — automatic provenance (zero manual typing)
     * ------------------------------------------------------------------ */
    const environment = detectDeviceEnvironment();
    const cvEngineVersion = await import('./utils/ocularImageAnalysis')
      .then((module) => module.CV_ENGINE_VERSION)
      .catch(() => 'ocularImageAnalysis-v6.4-classical');

    // Step 3 (ocular biometry) duration — the smart acuity stopwatch only
    // covers Step 2, so the total smart time is Step 2 + Step 3.
    const biometrySeconds = biometryStartedAt
      ? Math.max(0, (Date.now() - Date.parse(biometryStartedAt)) / 1000)
      : 0;

    // Blur tier used by the counselling card (Protocol v6.4 tiers 0–3):
    // 0 = none, 1 = mild (6/18 / IOD / non-urgent review flag), 2 = moderate
    // (6/24), 3 = severe or an urgent red flag (incl. WHO code 88).
    const worseSmart = worseEyeLogMAR(odLog, osLog);
    const blurCardTier = computeBlurCardTier({
      worstLogmar: worseSmart,
      iod,
      untestable: smartUntestable,
      externalEyeFindings,
      diabetes: whoPreScreen.diabetes === 'YES',
      eyePainOrSevereItch: whoPreScreen.eyePainOrSevereItch === 'YES',
      hirschbergMM: consentRefusedPhoto ? null : hirschbergMM,
      mrd1MM: consentRefusedPhoto ? null : mrd1MM,
      asthenopiaScore,
    });

    // Stratified permuted-block randomization label (Protocol v6.4).
    const randomBlockSeq = randomBlockSeqLabel(
      schoolIdFromName(schoolName),
      extractParticipantNumber(childId) ?? 0,
      ageYears,
    );

    const examDateTime = new Date().toISOString();

    const newRecord: StudentScreeningRecord = {
      Child_ID: childId.trim() || 'BAB-Unknown',
      // Child name: kept for clinic staff verification and PHCC matching. It syncs
      // to Supabase but is excluded from the IRB-compliant SPSS analysis export
      // (only generateLinkingMatchingCSV includes it).
      Child_Name: childName.replace(/\s+/g, ' ').trim() || undefined,
      Examiner_ID: examinerId.trim(),
      Examiner_Full_Name: examinerProfile?.fullName?.trim() || examinerId.trim(),
      Device_ID: examinerProfile?.deviceId?.trim() || getOrCreateDeviceId(),
      _syncStatus: 'pending',
      Paper_Examiner_ID: paperExaminerId.trim(),
      Paper_Started_At: paperStartedAt,
      Paper_Completed_At: paperCompletedAt,
      Smart_Examiner_ID: smartExaminerId.trim(),
      Smart_Started_At: smartStartedAt,
      Smart_Completed_At: smartCompletedAt,
      // Official Protocol v6.4 column mirrors (SPSS Table 8 #03/#04/#11).
      Examiner_ID_Paper: paperExaminerId.trim(),
      Examiner_ID_AI: smartExaminerId.trim(),
      Exam_Date_Time: examDateTime,
      Parental_Consent: parentalConsent,
      Consent_Flash_Photo: consentFlashPhoto,
      Consent_Vision: parentalConsent,
      Child_Assent: whoPreScreen.childAssent === 'YES' ? 'YES' : whoPreScreen.childAssent === 'NO' ? 'NO' : undefined,
      Examination_Date: examDateTime,
      School_Name: schoolName,
      School_Sector: schoolSector,
      School_ID: schoolIdFromName(schoolName),
      School_Coverage_Mode: schoolSector.includes('ريفي') ? 'RURAL' : schoolSector.includes('أهلي') ? 'PRIVATE' : 'URBAN',
      Grade_Level: gradeLevel,
      Age_Years: ageYears,
      Age_Months: ageYears * 12,
      Gender: gender,
      Biological_Sex: gender,
      Wears_Glasses: wearsGlasses,
      Baseline_Spectacle_Use: wearsGlasses,
      Baseline_Spectacle_Source: whoPreScreen.spectacles || 'UNKNOWN',
      // Official WHO pre-screen history flags (Table 8 #30–32).
      Pre_Has_Diabetes: preScreenCode(whoPreScreen.diabetes),
      Pre_Eye_Pain_Itching: preScreenCode(whoPreScreen.eyePainOrSevereItch),
      Pre_Parent_Teacher_Concern: preParentTeacherConcern,
      Random_Block_Seq: randomBlockSeq,
      Exam_Period_AI: 'AI_PERIOD_1',
      Optotype_Chart_AgeRule: chartMode === 'HOTV' ? 'HOTV_MATCHING_CARD' : 'TUMBLING_E_DIRECTION',
      Device_Model: environment.Device_Model,
      OS_Version: environment.OS_Version,
      Browser_Version: environment.Browser_Version,
      App_Build_Version: APP_BUILD_VERSION,
      CV_Engine_Version: cvEngineVersion,
      Calibration_Date_Operator: calibration.lastCalibratedDate || '',
      Calib_Session_Valid: calibration.isCalibrated ? 1 : 0,
      Calib_pxPerMM: calibration.isCalibrated ? round2(calibration.pxPerMM) : null,
      Testing_Dist_m: calibration.testingDistanceMeters ?? 2.0,
      WHO_PreScreen: whoPreScreenResponses,
      WHO_Screening: {
        examinerId: smartExaminerId.trim(),
        startedAt: smartStartedAt,
        completedAt: smartCompletedAt,
        chartMethod: chartMode === 'HOTV' ? 'HOTV_MATCHING_CARD' : 'TUMBLING_E_DIRECTION',
        chartDistanceM: calibration.testingDistanceMeters ?? 2.0,
        odTopCorrect: null,
        odBottomCorrect: null,
        osTopCorrect: null,
        osBottomCorrect: null,
        odStatus: null,
        osStatus: null,
        externalEyeScreenCompleted: externalEyeScreened,
        externalEyeFindings,
        externalEyeOther,
      },
      Crossover_Sequence: crossoverSequence === 'DIGITAL_FIRST' ? DIGITAL_FIRST_SEQUENCE : PAPER_FIRST_SEQUENCE,
      Paper_Snellen_OD: paperOd,
      Paper_LogMAR_OD: round2(pLogOd === UNTTESTABLE_LOGMAR ? null : pLogOd),
      Paper_Snellen_OS: paperOs,
      Paper_LogMAR_OS: round2(pLogOs === UNTTESTABLE_LOGMAR ? null : pLogOs),
      Paper_LogMAR_Worse: round2(paperLogWorse),
      Paper_Time_Sec: paperTimeSec,
      Paper_Referral: paperRef,
      Paper_Untestable_Flag: paperUntestable ? 1 : 0,
      Paper_Untestable_Reason: paperUntestable ? untestableReason : 0,
      Snellen6m_Refer_6_9_5: snellen6mRefer6_9_5(paperOd, paperOs),
      // Official Protocol v6.4 Station B mirrors (Table 8 #33–39).
      Snellen6m_LogMAR_OD: round2(pLogOd === UNTTESTABLE_LOGMAR ? null : pLogOd),
      Snellen6m_LogMAR_OS: round2(pLogOs === UNTTESTABLE_LOGMAR ? null : pLogOs),
      Snellen6m_LogMAR_Worse: round2(paperLogWorse),
      Snellen6m_Untestable_Flag: paperUntestable ? 1 : 0,
      Snellen6m_Refer_6_12: paperRef,
      Snellen6m_Time_Sec: paperTimeSec,
      Smart_Snellen_OD: smartOd,
      Smart_Acuity_OD_Below_Test_Range: smartOd === 'أقل من 6/60',
      Smart_LogMAR_OD: smartOdLogForStorage,
      Smart_Snellen_OS: smartOs,
      Smart_Acuity_OS_Below_Test_Range: smartOs === 'أقل من 6/60',
      Smart_LogMAR_OS: smartOsLogForStorage,
      Smart_LogMAR_Worse: round2(smartOdLogWorse),
      Smart_IOD_LogMAR: iod,
      Smart_Time_Sec: smartTimeSec,
      Smart_Acuity_Time_Sec: smartTimeSec,
      Smart_Total_Time_Sec: Math.round((smartTimeSec + biometrySeconds) * 10) / 10,
      Smart_Acuity_Refer_6_12: smartAcuityRefer6_12(smartOd, smartOs, iod),
      Smart_Acuity_Refer_6_9_5: smartAcuityRefer6_9_5(smartOd, smartOs),
      Smart_Untestable_Flag: smartUntestable ? 1 : 0,
      Smart_Untestable_Reason: smartUntestable ? untestableReason : 0,
      Hirschberg_Asym_mm: consentRefusedPhoto ? null : round2(hirschbergMM),
      Hirschberg_Prism_Diopters: consentRefusedPhoto ? null : Math.round(hirschbergMM * 15),
      // Official Protocol v6.4 CV mirrors (Table 8 #49–50).
      Hirschberg_Nasal_Asym_mm: consentRefusedPhoto ? null : round2(hirschbergMM),
      Hirschberg_Prism_Delta: consentRefusedPhoto ? null : Math.round(hirschbergMM * 15),
      MRD1_Min_mm: consentRefusedPhoto ? null : round2(mrd1MM),
      Triage_Ocular_Flag: consentRefusedPhoto ? 0 : triageOcularFlag,
      AI_Quality_Flag: consentRefusedPhoto ? 0 : (aiQualityFlag || 3),
      CV_Capture_Method: cvCaptureMethod,
      CV_Strabismus_Flag: consentRefusedPhoto ? 0 : (triageOcularFlag === 1 || triageOcularFlag === 3 ? 1 : 0),
      CV_Ptosis_Flag: consentRefusedPhoto ? 0 : (triageOcularFlag === 2 || triageOcularFlag === 3 ? 1 : 0),
      CV_Failure_Retry_Count: Math.max(0, captureAttemptCount - 1),
      Blur_Card_Tier: blurCardTier,
      Asthenopia_Score: asthenopiaScore,
      // Official WHO Sec 3.4 external-eye flags + exploratory asthenopia (Table 8 #57–61).
      Ext_Eyelid_Crust_Pus: externalEyeFlagValue(EXTERNAL_EYE_FLAGS[0]),
      Ext_Watery_Discharge: externalEyeFlagValue(EXTERNAL_EYE_FLAGS[1]),
      Ext_Conjunctival_Redness: externalEyeFlagValue(EXTERNAL_EYE_FLAGS[2]),
      Ext_Corneal_Haziness: externalEyeFlagValue(EXTERNAL_EYE_FLAGS[3]),
      Local_Asthenopia_Score: asthenopiaScore,
      Final_Triage_Referral: actualReferral,
      AlBasar_Composite_Refer_6_12: compositeRefer,
      Actual_Referral_Issued: actualReferral,
      Referral_Urgency: referralUrgency,
      Referral_PHCC: referralPHCC,
      FollowUp_Status: 0,
      Spectacles_Prescribed_Fitted: 0,
      Gold_Standard_Confirmed: 99,
      Ref_Specialist_ID: '',
      Ref_Target_Acuity_Refractive: 9,
      Ref_Target_Strabismus: 9,
      Ref_Target_Ptosis: 9,
      Ref_Target_External_Eye: 9,
      // Protocol v6.4: Visit-2 codes stay unset (system-missing) until the
      // supervisor enters them; there is no "not verified" sentinel anymore.
      FollowUp_Provider_Type: 0,
      FollowUp_Diagnostic_Done: 0,
      FollowUp_Transfer_Dropout_Flag: 0,
      FollowUp_Phone_Attempts: 0,
      Tier2_Cycloplegic_Done: 0,
      Spectacles_Prescribed: 0,
      Spectacles_Dispensed_Source: 0,
      Days_to_Dispensing: null,
    };

    const updated = [newRecord, ...records];
    if (!(await persistRecords(updated))) return;

    setRecords(updated);

    notify(`حُفظ فحص التلميذ ${newRecord.Child_ID}. بدأ سجل تلميذ جديد.`, 'success');
    // Clear active draft after successful commit.
    clearDraft();
    setChildName('');
    // IRB Option A: the diagnostic photo is RAM-only for a saved record.
    setEyePhoto(null);
    setConsentFlashPhoto(1);
    generateNextId(updated);
    setActiveTab('protocol');
  };

  const paperFirstSequence = 'PAPER_FIRST';
  const digitalFirstSequence = 'DIGITAL_FIRST';
  const isDigitalFirst = crossoverSequence === digitalFirstSequence;
  const isPaperFirst = crossoverSequence === paperFirstSequence;
  const anyStationStarted = Boolean(paperStartedAt || smartStartedAt);
  const bothStationsComplete = Boolean(paperCompletedAt && smartCompletedAt);
  const registrationReady = Boolean(
    childId.trim() && parentalConsent === 1 && examinerId.trim() &&
    schoolName.trim() && schoolSector &&
    gradeLevel >= 1 && gradeLevel <= 6 && ageYears >= 5 && ageYears <= 14 &&
    gender && (wearsGlasses === 0 || wearsGlasses === 1) &&
    (isPaperFirst || isDigitalFirst)
  );
  const stationReady = registrationReady;

  const derivedChartMode: ChartMode =
    (ageYears >= 5 && ageYears <= 8) || (gradeLevel >= 1 && gradeLevel <= 3)
      ? 'HOTV'
      : 'TUMBLING_E';
  const [chartMode, setChartMode] = useState<ChartMode>(derivedChartMode);
  useEffect(() => {
    if (!smartStartedAt) setChartMode(derivedChartMode);
  }, [derivedChartMode, smartStartedAt]);

  /** Phase 5: apply a restored draft to the host state fields (RAM-only). */
  const applyDraft = (draft: ActiveScreeningDraft) => {
    setChildId(draft.childId ?? '');
    setConsentFlashPhoto(draft.consentFlashPhoto ?? 1);
    setGradeLevel(draft.gradeLevel ?? INITIAL_SESSION_CONTEXT.gradeLevel ?? 1);
    setAgeYears(draft.ageYears ?? defaultAgeForGrade(INITIAL_SESSION_CONTEXT.gradeLevel ?? 1));
    setGender(draft.gender ?? '');
    setWearsGlasses(draft.wearsGlasses ?? -1);
    setParentalConsent(draft.parentalConsent ?? 0);
    setWHOPreScreen(draft.whoPreScreen ?? EMPTY_WHO_PRE_SCREEN);
    setPaperOd(draft.paperOd ?? '');
    setPaperOs(draft.paperOs ?? '');
    setPaperTimeSec(draft.paperTimeSec ?? 0);
    if (draft.paperStationStarted) setPaperStartedAt(new Date().toISOString());
    setSmartOd(draft.smartOd ?? '');
    setSmartOs(draft.smartOs ?? '');
    setSmartTimeSec(draft.smartTimeSec ?? 0);
    if (draft.smartStationStarted) setSmartStartedAt(new Date().toISOString());
    setChartMode(draft.chartMode ?? 'TUMBLING_E');
    setHirschbergMM(draft.hirschbergMM ?? 0.2);
    setHirschbergRecorded(draft.hirschbergRecorded ?? false);
    setMrd1MM(draft.mrd1MM ?? 4.1);
    setMrd1Recorded(draft.mrd1Recorded ?? false);
    setAIQualityFlag(draft.aiQualityFlag ?? 0);
    setTriageOcularFlag(draft.triageOcularFlag ?? 0);
    setAsthenopiaScore(draft.asthenopiaScore ?? 0);
    setExternalEyeFindings(draft.externalEyeFindings ?? []);
    setExternalEyeOther(draft.externalEyeOther ?? '');
    setExternalEyeScreened(draft.externalEyeScreened ?? false);
    const stepMap: Record<number, ClinicalStepId> = { 1: 'protocol', 2: 'acuity', 3: 'biometry', 4: 'cdss' };
    setActiveTab(stepMap[draft.activeStep] ?? 'protocol');
  };

  const buildDraft = useCallback((): ActiveScreeningDraft | null => {
    const activeStep: 1 | 2 | 3 | 4 = activeTab === 'protocol' ? 1 : activeTab === 'acuity' ? 2 : activeTab === 'biometry' ? 3 : 4;
    const hasDraftContent =
      parentalConsent === 1 ||
      gender !== '' ||
      wearsGlasses === 0 ||
      wearsGlasses === 1 ||
      Object.values(whoPreScreen).some((value) => value !== '') ||
      Boolean(paperStartedAt || smartStartedAt) ||
      Boolean(paperOd.trim() || paperOs.trim() || smartOd.trim() || smartOs.trim()) ||
      activeTab !== 'protocol' ||
      externalEyeScreened ||
      externalEyeFindings.length > 0 ||
      externalEyeOther.trim() !== '' ||
      hirschbergRecorded ||
      mrd1Recorded ||
      aiQualityFlag > 0 ||
      triageOcularFlag > 0 ||
      asthenopiaScore > 0;
    if (!hasDraftContent) return null;
    return {
      version: 1,
      updatedAt: Date.now(),
      activeStep,
      childId,
      consentFlashPhoto,
      gradeLevel,
      ageYears,
      gender,
      wearsGlasses,
      parentalConsent,
      whoPreScreen,
      paperOd,
      paperOs,
      paperTimeSec,
      paperStationStarted: Boolean(paperStartedAt),
      smartOd,
      smartOs,
      smartTimeSec,
      smartStationStarted: Boolean(smartStartedAt),
      chartMode,
      hirschbergMM,
      hirschbergRecorded,
      mrd1MM,
      mrd1Recorded,
      aiQualityFlag,
      triageOcularFlag,
      asthenopiaScore,
      externalEyeFindings,
      externalEyeOther,
      externalEyeScreened,
    };
  }, [
    activeTab,
    childId,
    consentFlashPhoto,
    gradeLevel,
    ageYears,
    gender,
    wearsGlasses,
    parentalConsent,
    whoPreScreen,
    paperOd,
    paperOs,
    paperTimeSec,
    paperStartedAt,
    smartOd,
    smartOs,
    smartTimeSec,
    smartStartedAt,
    chartMode,
    hirschbergMM,
    hirschbergRecorded,
    mrd1MM,
    mrd1Recorded,
    aiQualityFlag,
    triageOcularFlag,
    asthenopiaScore,
    externalEyeFindings,
    externalEyeOther,
    externalEyeScreened,
  ]);

  // Phase 5: draft hydration + autosave + visibility flush live in the hook.
  const { clearDraft, hasLiveDraft, flushDraft } = useDraftAutosave({ buildDraft, applyDraft, notify });

  const canNavigateTo = (tabId: ClinicalStepId) => {
    if (anyStationStarted && !bothStationsComplete) return tabId === activeTab;
    if (tabId === 'protocol') return true;
    if (!registrationReady) return false;
    if (!isPaperFirst && !isDigitalFirst) return false;
    if (tabId === 'biometry' || tabId === 'cdss') return bothStationsComplete;
    if (isPaperFirst) {
      if (!paperCompletedAt) return false;
      if (!smartCompletedAt) return tabId === 'acuity';
      return tabId === 'acuity';
    }
    if (!smartCompletedAt) return tabId === 'acuity';
    if (!paperCompletedAt) return false;
    return tabId === 'acuity';
  };

  const navigateToTab = (tabId: ClinicalStepId) => {
    if (!canNavigateTo(tabId)) {
      notify('المحطة مقفلة حتى إكمال المحطة السابقة وفق التسلسل المسجل.', 'info');
      return;
    }
    setActiveTab(tabId);
  };

  /** Native-app feel: every step change starts the reader at the top. */
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [activeTab]);

  /**
   * Step 3 timing.
   *
   * The smart stopwatch covers the acuity station only; the protocol needs a
   * separate "smart total" (Steps 2 + 3), so the moment the examiner enters
   * the biometry station is stamped here — automatically, with no extra tap.
   */
  useEffect(() => {
    if (activeTab === 'biometry' && !biometryStartedAt) {
      setBiometryStartedAt(new Date().toISOString());
    }
  }, [activeTab, biometryStartedAt]);

  const proceedFromRegistration = () => {
    if (!registrationReady) {
      notify('أكمل الموافقة وبيانات المشارك قبل بدء المحطة الأولى.', 'error');
      return;
    }
    if (!paperStartedAt || !paperOd.trim() || !paperOs.trim()) {
      notify('ابدأ مؤقت الفحص الورقي وأدخل نتيجتي العينين قبل متابعة المسار.', 'error');
      return;
    }
    setPaperCompletedAt(new Date().toISOString());
    setActiveTab('acuity');
  };

  const activeClinicalIndex = CLINICAL_STEPS.findIndex((item) => item.id === activeTab);
  const activeClinicalStep = activeClinicalIndex >= 0 ? CLINICAL_STEPS[activeClinicalIndex] : null;
  const isClinicalView = activeClinicalStep !== null;

  const stepCompleted: Record<ClinicalStepId, boolean> = {
    protocol: Boolean(paperCompletedAt),
    acuity: Boolean(smartCompletedAt),
    biometry: consentFlashPhoto === 0 ? externalEyeScreened : hirschbergRecorded && mrd1Recorded,
    cdss: false,
  };

  /** Two-letter monogram for the compact account avatar (e.g. "أم"). */
  const examinerInitials = (() => {
    const source = examinerProfile?.fullName?.trim() || examinerProfile?.email?.trim() || '';
    if (!source) return '؟';
    const parts = source.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`;
    return source.slice(0, 2);
  })();

  const canGoBack = isClinicalView && activeClinicalIndex > 0;
  // Compute biometry completion with explicit feedback requirement
  const biometryComplete = consentFlashPhoto === 0 
    ? externalEyeScreened 
    : hirschbergRecorded && mrd1Recorded;
  
  const biometryMissing = activeTab === 'biometry' && !biometryComplete;
  const getMissingRequirement = () => {
    if (!biometryMissing) return null;
    if (consentFlashPhoto === 0) return 'أكمل فحص العين الخارجية';
    if (!hirschbergRecorded) return 'التقط صورة أو حدّد القياس';
    if (!mrd1Recorded) return 'أكمل قياس MRD₁';
    return null;
  };

  const stepNextDisabled =
    activeTab === 'protocol'
      ? !registrationReady
      : activeTab === 'acuity'
        ? !smartOd || !smartOs
        : activeTab === 'biometry'
          ? !biometryComplete
          : activeTab === 'cdss'
            ? !paperOd || !paperOs || !smartOd || !smartOs
              || (consentFlashPhoto !== 0 && (!hirschbergRecorded || !mrd1Recorded))
            : false;

  // Step 3 deliberately stays tappable while incomplete so the examiner gets a
  // toast naming the missing item instead of a silent disabled dead-click.
  const nextButtonDisabled = stepNextDisabled && !(activeTab === 'biometry' && !biometryComplete);

  const handleWizardBack = () => {
    if (!isClinicalView || activeClinicalIndex <= 0) return;
    const previousId = CLINICAL_STEPS[activeClinicalIndex - 1].id;
    if (previousId === 'protocol') {
      setActiveTab('protocol');
      return;
    }
    if (canNavigateTo(previousId)) {
      setActiveTab(previousId);
      return;
    }
    notify('أكمل المحطة الحالية أولاً قبل الرجوع إلى محطة لاحقة.', 'info');
  };

  const handleWizardNext = () => {
    if (!isClinicalView) return;
    if (activeTab === 'protocol') {
      proceedFromRegistration();
      return;
    }
    if (activeTab === 'acuity') {
      if (!smartOd.trim() || !smartOs.trim()) {
        notify('أكمل فحص العين اليمنى واليسرى قبل المتابعة.', 'error');
        return;
      }
      if (!paperCompletedAt) {
        notify('أنهِ المحطة الورقية المتبقية ثم تابع إلى فحص العين.', 'info');
        setActiveTab('protocol');
        return;
      }
      navigateToTab('biometry');
      return;
    }
    if (activeTab === 'biometry') {
      if (!biometryComplete) {
        notify(getMissingRequirement() ?? 'أكمل فحص العين قبل المتابعة.', 'error');
        return;
      }
      navigateToTab('cdss');
      return;
    }
    handleCommitRecord();
  };

  const nextLabel =
    activeTab === 'protocol'
      ? 'متابعة إلى فحص البصر'
      : activeTab === 'acuity'
        ? 'متابعة إلى فحص العين'
        : activeTab === 'biometry'
          ? 'عرض النتيجة'
          : 'حفظ والتالي';

  // Stable setters: inline arrow props re-created every render caused the lazy
  // OcularBiometryStation subtree to re-render (and occasionally restart camera
  // effects) on unrelated App state changes.
  const handleHirschbergMMChange = useCallback((value: number) => {
    setHirschbergMM(value);
    setHirschbergRecorded(true);
  }, []);

  const handleMrd1MMChange = useCallback((value: number) => {
    setMrd1MM(value);
    setMrd1Recorded(true);
  }, []);

  const handleAcuityActiveTestingChange = useCallback((isTesting: boolean) => {
    setClinicalAcuityRunning(isTesting);
  }, []);

  const gateActive = authGateMode && cloudLoginOpen;
  const acuityCockpitActive = activeTab === 'acuity' && clinicalAcuityRunning;

  // PWA Update Logic (Prompt 4)
  // Tracks whether a waiting service worker needs user action
  const [pwaUpdateReady, setPwaUpdateReady] = useState(false);
  const [waitingRegistration, setWaitingRegistration] = useState<ServiceWorkerRegistration | null>(null);
  /**
   * True **only** when this app asked the waiting worker to activate
   * (`SKIP_WAITING`). It gates the `controllerchange` reload so:
   *   - an explicit / auto update actually swaps the running bundles, and
   *   - the very first service-worker install (which claims the client) never
   *     triggers a reload that would interrupt the examiner.
   */
  const pwaUpdateRequestedRef = useRef(false);
  /**
   * Any deliberate interaction with the app disables the automatic update
   * reload for the rest of this session. A student who is typing a Child_ID or
   * tapping an answer must never lose the form to a cache swap.
   */
  const userInteractedRef = useRef(false);

  /**
   * The active draft is stored in a mutable ref because it changes on every
   * clinical field. PWA update guards therefore read the ref at the moment
   * the decision is made instead of relying on a stale render-time boolean.
   */

  // Mark the first real interaction with the app.
  useEffect(() => {
    const markInteraction = () => { userInteractedRef.current = true; };
    const opts = { passive: true } as AddEventListenerOptions;
    window.addEventListener('pointerdown', markInteraction, opts);
    window.addEventListener('keydown', markInteraction, opts);
    window.addEventListener('touchstart', markInteraction, opts);
    return () => {
      window.removeEventListener('pointerdown', markInteraction);
      window.removeEventListener('keydown', markInteraction);
      window.removeEventListener('touchstart', markInteraction);
    };
  }, []);

  // Effect: Register SW and listen for updatefound (waiting state)
  useEffect(() => {
    if (!navigator.serviceWorker) return;
    navigator.serviceWorker.getRegistration().then((registration) => {
      if (!registration) return;

      const trackWorker = (worker: ServiceWorker | null) => {
        if (!worker) return;
        const markInstalled = () => {
          if (worker.state !== 'installed') return;
          // The registration reaches `waiting` immediately after the worker
          // enters `installed`; defer the state read by one task so the pill
          // never points at a registration whose `waiting` slot is still null.
          window.setTimeout(() => {
            if (!registration.waiting) return;
            setWaitingRegistration(registration);
            setPwaUpdateReady(true);
          }, 0);
        };
        if (worker.state === 'installed') markInstalled();
        worker.addEventListener('statechange', markInstalled);
      };

      // `registration.installing` may already exist before `updatefound` is
      // observed. Track both paths so a waiting release can never be missed.
      trackWorker(registration.installing);
      if (registration.waiting) {
        setWaitingRegistration(registration);
        setPwaUpdateReady(true);
      }
      registration.addEventListener('updatefound', () => trackWorker(registration.installing));
    });
  }, []);

  // Effect: Handle controllerchange (SW took control after skipWaiting)
  useEffect(() => {
    if (!navigator.serviceWorker) return;
    const handleControllerChange = () => {
      // Only reload when WE requested the activation. The first-ever install
      // also fires `controllerchange`; reloading there would interrupt a
      // student who just opened the app.
      if (!pwaUpdateRequestedRef.current) return;
      pwaUpdateRequestedRef.current = false;
      window.location.reload();
    };
    navigator.serviceWorker.addEventListener('controllerchange', handleControllerChange);
    return () => {
      navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange);
    };
  }, []);

  // Effect: visibilitychange → foreground: call registration.update()
  useEffect(() => {
    if (!navigator.serviceWorker || !isOnline) return;
    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && isOnline) {
        navigator.serviceWorker.getRegistration().then((registration) => {
          if (registration) registration.update();
        });
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [isOnline]);

  // Effect: 30-minute interval update check (online only)
  useEffect(() => {
    if (!navigator.serviceWorker || !isOnline) return;
    const interval = setInterval(() => {
      navigator.serviceWorker.getRegistration().then((registration) => {
        if (registration) registration.update();
      });
    }, 30 * 60 * 1000);
    return () => clearInterval(interval);
  }, [isOnline]);

  /**
   * Effect: auto-apply the waiting update, but ONLY at a genuinely idle start.
   *
   * The exam must never be interrupted by a cache swap, so the automatic path
   * requires **all** of:
   *   - the app is still on Step 1,
   *   - no station has been started,
   *   - there is no live draft, and
   *   - the examiner has not touched the UI in this session.
   *
   * Otherwise the non-blocking update pill stays on screen and the examiner
   * decides when to swap the bundles.
   */
  useEffect(() => {
    if (!pwaUpdateReady || !waitingRegistration || !waitingRegistration.waiting) return;
    if (activeTab !== 'protocol') return;
    if (hasLiveDraft()) return;
    if (anyStationStarted) return;
    if (userInteractedRef.current) return;
    // Small delay to ensure UI settles
    const timer = setTimeout(() => {
      // Re-check every guard inside the timer: the examiner may have started
      // typing during the 1.2 s window.
      if (!hasLiveDraft() && !anyStationStarted && !userInteractedRef.current && waitingRegistration?.waiting) {
        pwaUpdateRequestedRef.current = true;
        waitingRegistration.waiting.postMessage({ type: 'SKIP_WAITING' });
        setPwaUpdateReady(false);
      }
    }, 1200);
    return () => clearTimeout(timer);
  }, [pwaUpdateReady, activeTab, anyStationStarted]);

  // Handle PWA update pill tap
  const handlePwaUpdateNow = async () => {
    if (!waitingRegistration?.waiting) return;

    // Persist the PII-free active draft before asking the worker to activate.
    // A failed write blocks the reload instead of risking data loss. Eye photos
    // are RAM-only under IRB Option A and are never persisted across reloads.
    if (hasLiveDraft() && !flushDraft()) {
      notify('تعذر حفظ المسودة المحلية؛ أُجّل التحديث لحماية بيانات الفحص.', 'error');
      return;
    }

    // A cache swap is never allowed to interrupt an active examination. The
    // update remains available as a pill and can be applied after Step 4.
    if (activeTab !== 'protocol' || anyStationStarted) {
      notify('حُفظت المسودة. سيبقى التحديث جاهزاً ولن تتغير الواجهة أثناء الفحص.', 'info');
      return;
    }

    pwaUpdateRequestedRef.current = true;
    waitingRegistration.waiting.postMessage({ type: 'SKIP_WAITING' });
    setPwaUpdateReady(false);
  };

  return (
    <div
      className={`app-shell${gateActive ? ' is-gated' : ''}${acuityCockpitActive ? ' is-clinical-running' : ''}`}
      dir="rtl"
      data-session={sessionActive ? 'active' : 'locked'}
    >
      <a href="#main-content" className="skip-link">تخطي إلى محتوى المحطة</a>

      <header className="topbar">
        <div className="topbar__inner" dir="rtl">
          <div className="topbar__brand">
            <div className="topbar__mark"><Eye size={18} aria-hidden="true" /></div>
            <span className="topbar__title">البصر</span>
          </div>

          {/* 4-step icon progress bar */}
          <nav className="stepper" aria-label="خطوات الفحص">
            {CLINICAL_STEPS.map((step) => {
              const StepIcon = step.icon;
              const isActive = activeTab === step.id;
              const isDone = stepCompleted[step.id];
              return (
                <button
                  key={step.id}
                  type="button"
                  className={`stepper__step${isActive ? ' is-active' : ''}${isDone ? ' is-done' : ''}`}
                  onClick={() => navigateToTab(step.id)}
                  aria-current={isActive ? 'step' : undefined}
                  aria-label={`${step.label}${isDone ? ' — مكتملة' : ''}`}
                  title={step.label}
                >
                  <span className="stepper__icon" aria-hidden="true">
                    {isDone && !isActive ? <Check size={13} /> : <StepIcon size={13} />}
                  </span>
                </button>
              );
            })}
          </nav>

          <div className="topbar__actions">
            {/* Compact live sync indicator dot (tap to sync) */}
            <button
              type="button"
              onClick={() => void syncLocalRecordsToCloud(true)}
              className={`icon-action icon-action--sync${isOnline ? '' : ' is-offline'}`}
              aria-label={
                pendingSyncCount > 0
                  ? `مزامنة: ${pendingSyncCount} معلّقة`
                  : 'الكل مزامن'
              }
              title={
                pendingSyncCount > 0
                  ? `مزامنة السجلات: ${syncedSyncCount} مزامن و${pendingSyncCount} معلّق`
                  : 'مزامنة السجلات — الكل مزامن'
              }
              disabled={!isOnline || isSyncing}
              aria-busy={isSyncing}
            >
              <span
                className={`sync-dot${isSyncing ? ' spin' : ''}${isOnline ? ' synced' : ' offline'}`}
                aria-hidden="true"
              />
              {pendingSyncCount > 0 && !isSyncing ? (
                <span className="sync-count">{pendingSyncCount}</span>
              ) : null}
            </button>

            {/* One clean menu icon button */}
            <button
              type="button"
              onClick={() => setAccountMenuOpen((open) => !open)}
              className={`icon-action icon-action--menu${accountMenuOpen ? ' is-open' : ''}`}
              aria-label="القائمة والحساب"
              aria-haspopup="menu"
              aria-expanded={accountMenuOpen}
            >
              <Menu size={18} aria-hidden="true" />
            </button>

            {examinerProfile ? (
              <div className="topbar__account">
                <button
                  type="button"
                  onClick={() => setAccountMenuOpen((open) => !open)}
                  className={`icon-action icon-action--account${accountMenuOpen ? ' is-open' : ''}`}
                  aria-label="القائمة والحساب"
                  aria-haspopup="menu"
                  aria-expanded={accountMenuOpen}
                  title={examinerProfile.fullName || examinerProfile.email || 'القائمة'}
                >
                  <span className="topbar__avatar" aria-hidden="true">{examinerInitials}</span>
                  {biometricBound && (
                    <span className="icon-action__bio-dot" aria-hidden="true">
                      <Fingerprint size={11} />
                    </span>
                  )}
                </button>

                {accountMenuOpen && (
                  <div className="account-menu" role="menu" aria-label="إجراءات الحساب">
                    <div className="account-menu__head">
                      <span className="account-menu__name">
                        {examinerProfile.fullName || examinerProfile.email || 'حساب الفاحص'}
                      </span>
                      {biometricBound && (
                        <span className="account-menu__badge">🔐 دخول بالبصمة مفعّل</span>
                      )}
                    </div>
                    <button
                      type="button"
                      role="menuitem"
                      className="account-menu__item"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        setAdminPanel(isAdminSession ? 'dashboard' : 'calib');
                        setAdminOpen(true);
                      }}
                    >
                      {isAdminSession
                        ? <LayoutDashboard size={17} aria-hidden="true" />
                        : <Wrench size={17} aria-hidden="true" />}
                      <span>{isAdminSession ? 'لوحة الإدارة' : 'أدوات الفاحص'}</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="account-menu__item"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        setPhccOpen(true);
                      }}
                    >
                      <Stethoscope size={17} aria-hidden="true" />
                      <span>إدخال بيانات المركز الصحي (PHCC)</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="account-menu__item"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        void handleLockApp();
                      }}
                    >
                      {biometricBound
                        ? <Fingerprint size={17} aria-hidden="true" />
                        : <Lock size={17} aria-hidden="true" />}
                      <span>🔒 قفل الجلسة (بالبصمة)</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="account-menu__item"
                      onClick={async () => {
                        const confirmed = await confirmAction({
                          title: 'مسح المسودة والبدء من جديد؟',
                          message: 'سيتم حذف بيانات التلميذ الحالي غير المحفوظة والعودة خطوة 1. لا يمكن التراجع.',
                          confirmLabel: 'مسح المسودة',
                          danger: true,
                        });
                        if (!confirmed) return;
                        setAccountMenuOpen(false);
                        clearDraft();
                        setEyePhoto(null);
                        // Reset screening state
                        setChildId('');
                        setChildName('');
                        setConsentFlashPhoto(1);
                        setGradeLevel(INITIAL_SESSION_CONTEXT.gradeLevel ?? 1);
                        setAgeYears(defaultAgeForGrade(INITIAL_SESSION_CONTEXT.gradeLevel ?? 1));
                        setGender('');
                        setWearsGlasses(-1);
                        setParentalConsent(0);
                        setWHOPreScreen(EMPTY_WHO_PRE_SCREEN);
                        setPaperOd('');
                        setPaperOs('');
                        setPaperTimeSec(0);
                        setPaperStartedAt('');
                        setPaperCompletedAt('');
                        setSmartOd('');
                        setSmartOs('');
                        setSmartTimeSec(0);
                        setSmartStartedAt('');
                        setSmartCompletedAt('');
                        setHirschbergMM(0.2);
                        setHirschbergRecorded(false);
                        setMrd1MM(4.1);
                        setMrd1Recorded(false);
                        setAIQualityFlag(0);
                        setTriageOcularFlag(0);
                        setAsthenopiaScore(0);
                        setExternalEyeFindings([]);
                        setExternalEyeOther('');
                        setExternalEyeScreened(false);
                        setActiveTab('protocol');
                        notify('تم مسح المسودة والعودة للبداية.', 'info');
                      }}
                    >
                      <span>🗑️ مسح المسودة والبدء من جديد</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="account-menu__item account-menu__item--danger"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        void handleCloudSignOut();
                      }}
                    >
                      <LogOut size={17} aria-hidden="true" />
                      <span>🚪 تبديل الحساب / خروج نهائي</span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={openCloudLogin}
                className="icon-action icon-action--login"
                aria-label="تسجيل الدخول"
                title="تسجيل الدخول"
              >
                <LogIn size={19} aria-hidden="true" />
                <span className="icon-action__label">دخول</span>
              </button>
            )}

          </div>
        </div>
      </header>

      <main
        className={`app-main${activeTab === 'acuity' ? ' app-main--acuity' : ''}`}
        id="main-content"
        inert={gateActive}
      >
          <> 
             <div className="station-content">
               <AppErrorBoundary area="المحطة">
                 <Suspense fallback={<LazyContentFallback label="جارٍ تجهيز المحطة…" />}>
                   {activeTab === 'protocol' && (
                     <RegistrationAndPaperStation
                  childId={childId}
                  setChildId={handleChildIdChange}
                  consentFlashPhoto={consentFlashPhoto}
                  setConsentFlashPhoto={setConsentFlashPhoto}
                  examinerId={examinerId}
                  setExaminerId={setExaminerId}
                  parentalConsent={parentalConsent}
                  setParentalConsent={setParentalConsent}
                  schoolName={schoolName}
                  setSchoolName={setSchoolName}
                  schoolSector={schoolSector}
                  setSchoolSector={setSchoolSector}
                  gradeLevel={gradeLevel}
                  setGradeLevel={setGradeLevel}
                  ageYears={ageYears}
                  setAgeYears={setAgeYears}
                  gender={gender}
                  setGender={setGender}
                  wearsGlasses={wearsGlasses}
                  setWearsGlasses={setWearsGlasses}
                  whoPreScreen={whoPreScreen}
                  setWHOPreScreen={setWHOPreScreen}
                  crossoverSequence={crossoverSequence}
                  setCrossoverSequence={setCrossoverSequence}
                  paperExaminerId={paperExaminerId}
                  setPaperExaminerId={setPaperExaminerId}
                  examinerName={examinerProfile?.fullName || examinerId}
                  alternateExaminerId={alternateExaminerId}
                  setAlternateExaminerId={setAlternateExaminerId}
                  onPaperTestStarted={() => {
                    setPaperExaminerId((current) => current || examinerId || 'PAPER-EXAMINER');
                    setPaperStartedAt(new Date().toISOString());
                    setPaperCompletedAt('');
                  }}
                  showPaperStation={true}
                  isDigitalFirst={isDigitalFirst}
                  sequenceLocked={anyStationStarted}
                  smartCompleted={Boolean(smartCompletedAt)}
                  identityLocked={anyStationStarted}
                  stationReady={stationReady}
                  paperStationStarted={Boolean(paperStartedAt)}
                  paperOd={paperOd}
                  setPaperOd={setPaperOd}
                  paperOs={paperOs}
                  setPaperOs={setPaperOs}
                  paperTimeSec={paperTimeSec}
                  setPaperTimeSec={setPaperTimeSec}
                  referralPHCC={referralPHCC}
                  setReferralPHCC={setReferralPHCC}
                  schoolId={schoolIdFromName(schoolName)}
                  chartMode={chartMode}
                  onChartModeChange={setChartMode}
                  onProceedToSmartStation={proceedFromRegistration}
                  onGenerateNextId={() => generateNextId()}
                  onQRScannerOpenChange={setQrScannerOpen}
                  qrScannerCloseSignal={qrScannerCloseSignal}
                     />
                   )}

                   {activeTab === 'acuity' && (
                     <AdaptiveAcuityStation
                  calibration={calibration}
                  smartOd={smartOd}
                  setSmartOd={setSmartOd}
                  smartOs={smartOs}
                  setSmartOs={setSmartOs}
                  smartTimeSec={smartTimeSec}
                  setSmartTimeSec={setSmartTimeSec}
                  smartExaminerId={smartExaminerId}
                  setSmartExaminerId={setSmartExaminerId}
                  examinerName={examinerProfile?.fullName || examinerId}
                  alternateExaminerId={alternateExaminerId}
                  smartExaminerLocked={Boolean(smartStartedAt)}
                  onSmartTestStarted={(eye) => {
                    setSmartExaminerId((current) => current || examinerId || 'SMART-EXAMINER');
                    if (eye === 'OD' || !smartStartedAt) setSmartStartedAt(new Date().toISOString());
                    setSmartCompletedAt('');
                  }}
                  onSmartTestCompleted={() => {
                    setSmartCompletedAt(new Date().toISOString());
                    if (isDigitalFirst) setActiveTab('protocol');
                  }}
                  onActiveTestingChange={handleAcuityActiveTestingChange}
                                    chartMode={chartMode}
                  onChartModeChange={setChartMode}
                     />
                   )}

                   {activeTab === 'biometry' && (
                     <OcularBiometryStation
                  hirschbergMM={hirschbergMM}
                  setHirschbergMM={handleHirschbergMMChange}
                  hirschbergRecorded={hirschbergRecorded}
                  setHirschbergRecorded={setHirschbergRecorded}
                  mrd1MM={mrd1MM}
                  setMrd1MM={handleMrd1MMChange}
                  mrd1Recorded={mrd1Recorded}
                  setMrd1Recorded={setMrd1Recorded}
                  triageOcularFlag={triageOcularFlag}
                  setTriageOcularFlag={setTriageOcularFlag}
                  aiQualityFlag={aiQualityFlag}
                  setAIQualityFlag={setAIQualityFlag}
                  asthenopiaScore={asthenopiaScore}
                  setAsthenopiaScore={setAsthenopiaScore}
                  externalEyeFindings={externalEyeFindings}
                  setExternalEyeFindings={setExternalEyeFindings}
                  externalEyeOther={externalEyeOther}
                  setExternalEyeOther={setExternalEyeOther}
                  externalEyeScreened={externalEyeScreened}
                  setExternalEyeScreened={setExternalEyeScreened}
                  onEyePhotoCaptured={(photo) => {
                     setEyePhoto(photo);
                     setCaptureAttemptCount((count) => count + 1);
                   }}
                  consentFlashPhoto={consentFlashPhoto}
                                       />
                   )}

                   {activeTab === 'cdss' && (
                     <CDSSAndEmpathySimulator
                  childId={childId}
                  examinerId={examinerId}
                  parentalConsent={parentalConsent}
                  schoolName={schoolName}
                  schoolSector={schoolSector}
                  gradeLevel={gradeLevel}
                  ageYears={ageYears}
                  gender={gender}
                  wearsGlasses={wearsGlasses}
                  crossoverSequence={crossoverSequence}
                  paperOd={paperOd}
                  paperOs={paperOs}
                  paperTimeSec={paperTimeSec}
                  smartOd={smartOd}
                  smartOs={smartOs}
                  smartTimeSec={smartTimeSec}
                  hirschbergMM={hirschbergMM}
                  mrd1MM={mrd1MM}
                  hirschbergRecorded={hirschbergRecorded}
                  mrd1Recorded={mrd1Recorded}
                  triageOcularFlag={triageOcularFlag}
                  asthenopiaScore={asthenopiaScore}
                  referralPHCC={referralPHCC}
                  externalEyeFindings={externalEyeFindings}
                  whoPreScreen={whoPreScreen}
                  eyePhotoDataUrl={eyePhoto?.dataUrl}
                  consentFlashPhoto={consentFlashPhoto}
                                    onProceedToDatabase={() => {
                    setAdminPanel(isAdminSession ? 'dashboard' : 'records');
                    setAdminOpen(true);
                  }}
                     />
                   )}
                 </Suspense>
               </AppErrorBoundary>
             </div>

            {/* ---- Phase 5: mandatory 120 s visual washout — B → C transition card ---- */}
            {isPaperFirst && paperCompletedAt && !smartCompletedAt && (
              <section
                className="m3-card card-pad"
                role="region"
                aria-label="فترة الراحة البصرية الإلزامية بين المحطة الورقية والرقمية"
              >
                <div className="card-head card-head--tight">
                  <h2 className="card-head__title">
                    <Timer size={19} aria-hidden="true" />
                   راحة بصرية إلزامية · دقيقتان
                  </h2>
                  <Suspense fallback={null}>
                    <WashoutTimer />
                  </Suspense>
                </div>
                <p className="mt-2 text-[12.5px] leading-7 text-[var(--m3-muted)]">
                  بعد انتهاء المحطة الورقية (6م) قبل الفحص الرقمي (2م): أرِح الطفل بطلب النظر إلى مسافة
                  بعيدة (~6م) لمدة دقيقتين دون شاشة، لإعادة تطابق التطبّع البصري. يبدأ المؤقت يدوياً ولا
                  يعيق إدخال البيانات.
                </p>
              </section>
            )}

            <div className="wizard-actions">
              <button
                type="button"
                onClick={handleWizardBack}
                disabled={!canGoBack}
                className="wizard-back-btn"
                aria-label="السابق"
                title="السابق"
              >
                <ChevronRight size={20} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={handleWizardNext}
                disabled={nextButtonDisabled}
                className={`m3-btn wizard-next-btn ${activeTab === 'cdss' ? 'm3-btn--pass' : 'm3-btn--primary'}`}
              >
                {nextLabel}
                <ChevronLeft size={18} aria-hidden="true" />
              </button>
            </div>

            <div
              className={`mobile-step-actions${acuityCockpitActive ? ' is-hidden-for-acuity' : ''}`}
              aria-label="التنقل بين خطوات الفحص"
            >
              <button
                type="button"
                onClick={handleWizardBack}
                disabled={!canGoBack}
                className="wizard-back-btn"
                aria-label="السابق"
                title="السابق"
              >
                <ChevronRight size={20} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={handleWizardNext}
                disabled={nextButtonDisabled}
                className={`m3-btn wizard-next-btn ${activeTab === 'cdss' ? 'm3-btn--pass' : 'm3-btn--primary'}`}
              >
                {nextLabel}
                <ChevronLeft size={18} aria-hidden="true" />
              </button>
            </div>
          </>
      </main>

      {/* ---------- Native install prompt (browser tab only) ---------- */}
      {installPrompt.visible && (
        <div className="install-banner" role="status">
          <span className="install-banner__icon" aria-hidden="true">
            <Smartphone size={19} />
          </span>
          <div className="install-banner__copy">
            <strong>📲 تثبيت التطبيق على الهاتف</strong>
            <small>
              {installPrompt.isIos
                ? 'في Safari: اضغط زر المشاركة ثم «إضافة إلى الشاشة الرئيسية».'
                : 'افتح التطبيق بملء الشاشة بدون شريط المتصفح.'}
            </small>
          </div>
          <div className="install-banner__actions">
            {!installPrompt.isIos && (
              <button
                type="button"
                className="m3-btn m3-btn--primary install-banner__btn"
                onClick={() => void installPrompt.install()}
              >
                {installPrompt.canInstall ? 'تثبيت' : 'غير متاح'}
              </button>
            )}
            {installPrompt.isIos && (
              <span className="install-banner__ios" aria-hidden="true"><Share size={16} /></span>
            )}
            <button
              type="button"
              className="install-banner__close"
              onClick={installPrompt.dismiss}
              aria-label="إخفاء رسالة التثبيت"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {adminOpen && (
        <div className="admin-drawer-overlay" onClick={() => setAdminOpen(false)}>
          <div className="admin-drawer" onClick={e => e.stopPropagation()}>
            <div className="admin-drawer__header">
              <h2>{isAdminSession ? '📊 لوحة الإدارة' : '🧰 الأدوات'}</h2>
              <button type="button" onClick={() => setAdminOpen(false)} aria-label="إغلاق">✕</button>
            </div>

            {isAdminSession ? (
              <>
                <nav className="admin-drawer__tabs">
                  <button
                    type="button"
                    onClick={() => setAdminPanel('dashboard')}
                    className={adminPanel === 'dashboard' ? 'active' : ''}
                  >
                    📊 لوحة البيانات
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAdminOpen(false);
                      navigateToTab('protocol');
                    }}
                  >
                    🩺 وضع الفحص
                  </button>
                  <button
                    type="button"
                    onClick={() => setAdminPanel('tools')}
                    className={adminPanel === 'tools' ? 'active' : ''}
                  >
                    🛠️ أدوات النظام والمعايرة
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAdminOpen(false);
                      setPhccOpen(true);
                    }}
                    className="w-full text-left"
                  >
                    <Stethoscope size={16} aria-hidden="true" />
                    إدخال بيانات المركز الصحي (PHCC)
                  </button>
                </nav>
                <div className="admin-drawer__content">
                  {adminPanel === 'dashboard' && (
                    <AppErrorBoundary area="لوحة البيانات">
                      <Suspense fallback={<LazyContentFallback label="جارٍ تجهيز لوحة البيانات…" />}>
                        <AdminDashboard
                          records={records}
                          isLoading={isSyncing}
                          onRefresh={pullLatestFromCloud}
                        />
                      </Suspense>
                    </AppErrorBoundary>
                  )}
                  {adminPanel === 'tools' && (
                    <AppErrorBoundary area="أدوات النظام">
                      <Suspense fallback={<LazyContentFallback label="جارٍ تجهيز أدوات النظام…" />}>
                        <div className="space-y-4">
                          <CalibrationModule calibration={calibration} onUpdateCalibration={handleUpdateCalibration} isAdmin={isAdminSession} />
                          <div className="m3-card" style={{ padding: '18px' }}>
                            <h3 style={{ margin: '0 0 6px', fontSize: '16px', fontWeight: 800 }}>🎓 تدريب الطلبة الميداني</h3>
                            <p style={{ margin: '0 0 14px', color: 'var(--m3-muted)', fontSize: '12.5px', lineHeight: 1.8 }}>
                              مركز تدريب تفاعلي: 8 وحدات مصوّرة، و7 حالات ميدانية، و12 تمرين قرار
                              يعمل بمحرك التطبيق نفسه، مع قراءة صوتية اختيارية.
                            </p>
                            <button
                              type="button"
                              onClick={() => setIsTrainingOpen(true)}
                              className="m3-btn m3-btn--primary"
                            >
                              فتح دليل التدريب التفاعلي
                            </button>
                          </div>
                          <div className="m3-card" style={{ padding: '18px' }}>
                            <h3 style={{ margin: '0 0 6px', fontSize: '16px', fontWeight: 800 }}>📘 المنهجية والمعيار الذهبي</h3>
                            <p style={{ margin: '0 0 14px', color: 'var(--m3-muted)', fontSize: '12.5px', lineHeight: 1.8 }}>
                              مرجع البروتوكول، معايير التصنيف، وضوابط التوثيق لمتابعة الزيارة الثانية.
                            </p>
                            <button
                              type="button"
                              onClick={() => setIsMethodologyOpen(true)}
                              className="m3-btn m3-btn--primary"
                            >
                              فتح دليل المنهجية
                            </button>
                          </div>
                          <CloudSettingsPanel
                            isOnline={isOnline}
                            isSyncing={isSyncing}
                            cloudUser={cloudUser}
                            outboxPending={outboxPending}
                            onOpenLogin={openCloudLogin}
                            onSync={() => void syncLocalRecordsToCloud()}
                            onPullLatest={() => void pullLatestFromCloud()}
                          />
                          <NurseSUSScale />
                          <details className="m3-card" style={{ padding: '18px' }}>
                            <summary style={{ cursor: 'pointer', fontWeight: 800, fontSize: '15px' }}>
                              📈 الإحصاء والتحقق (كابا · 2×2 · توثيق المرجع)
                            </summary>
                            <div style={{ marginTop: '14px' }}>
                              <MasterDatabaseAndStatistics
                                records={records}
                                onUpdateRecord={handleUpdateRecord}
                                onImportRecords={handleImportRecords}
                                onClearRecords={handleClearRecords}
                                onPullLatest={pullLatestFromCloud}
                              />
                            </div>
                          </details>
                        </div>
                      </Suspense>
                    </AppErrorBoundary>
                  )}
                </div>
              </>
            ) : (
              <>
                <nav className="admin-drawer__tabs">
                  <button
                    type="button"
                    onClick={() => setAdminPanel('calib')}
                    className={adminPanel === 'calib' ? 'active' : ''}
                  >
                    📏 معايرة الشاشة
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAdminOpen(false);
                      setIsTrainingOpen(true);
                    }}
                  >
                    📘 دليل التدريب
                  </button>
                  <button
                    type="button"
                    onClick={() => setAdminPanel('records')}
                    className={adminPanel === 'records' ? 'active' : ''}
                  >
                    📥 سجلاتي وتنزيلها
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAdminOpen(false);
                      setPhccOpen(true);
                    }}
                    className="w-full text-left"
                  >
                    <Stethoscope size={16} aria-hidden="true" />
                    إدخال بيانات المركز الصحي (PHCC)
                  </button>
                </nav>
                <div className="admin-drawer__content">
                  <AppErrorBoundary area="أدوات الفاحص">
                    <Suspense fallback={<LazyContentFallback label="جارٍ تجهيز أدوات الفاحص…" />}>
                      {adminPanel === 'calib' && (
                        <CalibrationModule calibration={calibration} onUpdateCalibration={handleUpdateCalibration} isAdmin={isAdminSession} />
                      )}
                      {adminPanel === 'records' && (
                        <ExaminerRecordsPanel
                          records={records}
                          ownerId={cloudUser?.id ?? null}
                          deviceId={examinerProfile?.deviceId ?? null}
                          lastBackupAt={lastBackupAt}
                          onBackupExported={(timestamp) => {
                            setLastBackupAt(timestamp);
                            try {
                              localStorage.setItem('albasar_last_backup_at', timestamp);
                            } catch {
                              // The timestamp is a convenience only.
                            }
                          }}
                        />
                      )}
                    </Suspense>
                  </AppErrorBoundary>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Secondary modals are mounted only when opened so their code is not part
          of the first interaction or the initial network waterfall. */}
      {phccOpen && (
        <div className="phcc-overlay fixed inset-0 z-[1000] bg-slate-950/90" onClick={() => setPhccOpen(false)}>
          <div className="phcc-overlay__inner fixed inset-0 z-[1001] flex flex-col h-full w-full bg-white overflow-hidden" onClick={(e) => e.stopPropagation()}>
            <div className="phcc-overlay__bar flex items-center justify-between gap-3 px-4 py-3 border-b border-slate-200 bg-white shrink-0">
              <button
                type="button"
                onClick={() => setPhccOpen(false)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                aria-label="إغلاق صفحة المركز الصحي"
              >
                <ArrowLeft size={16} aria-hidden="true" />
                إغلاق
              </button>
              <h2 className="text-sm font-black text-slate-900">إدخال بيانات المركز الصحي (PHCC)</h2>
              <button
                type="button"
                onClick={() => void pullLatestFromCloud()}
                disabled={isSyncing}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
              >
                <RefreshCw size={14} className={isSyncing ? 'spin' : ''} aria-hidden="true" />
                تحديث
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">
              <AppErrorBoundary area="صفحة المركز الصحي">
                <Suspense fallback={<LazyContentFallback label="جارٍ تجهيز صفحة المركز الصحي…" />}>
                  <PHCCVerificationPage
                    records={records}
                    onRefresh={pullLatestFromCloud}
                  />
                </Suspense>
              </AppErrorBoundary>
            </div>
          </div>
        </div>
      )}

      {isMethodologyOpen && (
        <AppErrorBoundary area="دليل المنهجية">
          <Suspense fallback={<LazyContentFallback label="جارٍ تجهيز دليل المنهجية…" />}>
            <MethodologyAndGoldStandardModal
              isOpen
              onClose={() => setIsMethodologyOpen(false)}
            />
          </Suspense>
        </AppErrorBoundary>
      )}

      {isTrainingOpen && (
        <AppErrorBoundary area="دليل التدريب">
          <Suspense fallback={<LazyContentFallback label="جارٍ تجهيز دليل التدريب…" />}>
            <InteractiveStudentTrainingModal
              isOpen
              onClose={() => setIsTrainingOpen(false)}
            />
          </Suspense>
        </AppErrorBoundary>
      )}

      {cloudLoginOpen && (
        <AppErrorBoundary area="نافذة الدخول">
          <Suspense fallback={<LazyContentFallback label="جارٍ تجهيز نافذة الدخول…" />}>
            <CloudAuthModal
              isOpen
              isOnline={isOnline}
              isGate={authGateMode}
              onClose={handleCloseCloudLogin}
              onSignedIn={handleCloudSignedIn}
            />
          </Suspense>
        </AppErrorBoundary>
      )}

      {passwordResetMode && (
        <div className="feedback-dialog-backdrop" style={{zIndex: 10000}}>
          <section className="auth-dialog auth-dialog--minimal" role="dialog" aria-modal="true">
            <header className="auth-dialog__header">
              <h2>إعادة تعيين الرمز السري</h2>
              <p>أدخل رمزاً سرياً جديداً لحسابك.</p>
            </header>
            <div className="auth-dialog__body">
              <label className="auth-field">
                <span>الرمز السري الجديد</span>
                <input
                  type="password"
                  value={newPassword}
                  onChange={e => setNewPassword(e.target.value)}
                  placeholder="••••••••"
                  minLength={6}
                />
              </label>
              {resetError && <p className="auth-dialog__error">{resetError}</p>}
              <button
                className="m3-btn m3-btn--primary m3-btn--block"
                onClick={async () => {
                  setResetError('');
                  if (newPassword.length < 6) {
                    setResetError('الرمز السري يجب أن يكون 6 أحرف على الأقل.');
                    return;
                  }
                  try {
                    const { getSupabaseClient } = await import('./utils/supabaseClient');
                    const client = getSupabaseClient();
                    if (!client) throw new Error('سحابة المشرف غير مهيأة.');
                    const { error } = await client.auth.updateUser({ password: newPassword });
                    if (error) throw error;
                    setPasswordResetMode(false);
                    setNewPassword('');
                    // Notify user
                    window.alert('تم تغيير الرمز السري بنجاح. سجّل الدخول بالرمز الجديد.');
                  } catch (err: any) {
                    setResetError(err.message || 'تعذر تغيير الرمز السري.');
                  }
                }}
              >
                حفظ الرمز السري الجديد
              </button>
              <button
                type="button"
                className="auth-dialog__skip"
                onClick={() => setPasswordResetMode(false)}
              >
                إلغاء
              </button>
            </div>
          </section>
        </div>
      )}

      {/* PWA Update Pill - bottom fixed, z ≤ 90 */}
      {pwaUpdateReady && (
        <button
          type="button"
          onClick={handlePwaUpdateNow}
          className="pwa-update-pill"
          aria-label="تحديث التطبيق الآن"
        >
          <RefreshCw size={14} aria-hidden="true" />
          <span>تحديث جاهز — تحديث الآن</span>
        </button>
      )}

      <footer className="app-footer">
        <p><strong>منظومة البصر</strong> · تسجيل وفحص بصري أولي للمشروع البحثي. <a href={`${import.meta.env.BASE_URL}guide.html`} target="_blank" rel="noopener">الدليل المصور والتدريبي</a>.</p>
        <p>تُحفظ السجلات محلياً في هذا المتصفح. مخرجات النظام لا تمثل تشخيصاً طبياً ولا بديلاً عن التقييم السريري.</p>
      </footer>
    </div>
  );
}
