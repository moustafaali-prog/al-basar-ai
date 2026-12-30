import React, { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Clock,
  Eye,
  Glasses,
  GraduationCap,
  Minus,
  Pencil,
  Play,
  Plus,
  QrCode,
  RefreshCw,
  ScanLine,
  ShieldCheck,
  Square,
  UserCheck,
  UserRound,
  Users,
} from 'lucide-react';
import { UNTESTABLE_ACUITY_LABEL } from '../utils/acuityMath';
import { SCHOOL_REGISTRY } from '../constants/protocolV64';
import { extractParticipantNumber, randomBlockSeqLabel } from '../utils/recordIdentity';
import { defaultAgeForGrade, readSessionContext, writeSessionContext } from '../utils/sessionContext';
import { buildHandoffToken, type StudentHandoffToken } from '../utils/handoffToken';
import { WashoutTimer } from './WashoutTimer';
import type { ScannedStudentData } from './QRScannerModal';
import type { WHOPreScreenDraft } from '../types';

const QRScannerModal = lazy(() =>
  import('./QRScannerModal').then(({ QRScannerModal }) => ({
    default: QRScannerModal,
  })),
);

const StudentHandoffQrModal = lazy(() =>
  import('./StudentHandoffQrModal').then(({ StudentHandoffQrModal }) => ({
    default: StudentHandoffQrModal,
  })),
);

interface RegistrationProps {
  childId: string;
  setChildId: (id: string) => void;
  /** IRB Option A: child name is not collected; the code is the only identifier. */
  consentFlashPhoto: 0 | 1;
  setConsentFlashPhoto: (value: 0 | 1) => void;
  examinerId: string;
  setExaminerId: (id: string) => void;
  /** Child name field - for internal use and clinic comparison */
  childName?: string;
  setChildName?: (name: string) => void;
  parentalConsent: number;
  setParentalConsent: (val: number) => void;
  schoolName: string;
  setSchoolName: (name: string) => void;
  schoolSector: string;
  setSchoolSector: (sector: string) => void;
  gradeLevel: number;
  setGradeLevel: (grade: number) => void;
  ageYears: number;
  setAgeYears: (age: number) => void;
  gender: string;
  setGender: (gender: string) => void;
  wearsGlasses: number;
  setWearsGlasses: (val: number) => void;
  whoPreScreen: WHOPreScreenDraft;
  setWHOPreScreen: (value: WHOPreScreenDraft) => void;
  crossoverSequence: string;
  setCrossoverSequence: (seq: string) => void;
  paperExaminerId: string;
  setPaperExaminerId: (id: string) => void;
  /** The signed-in examiner on duty — pre-fills the paper-station examiner id. */
  examinerName?: string;
  /** The second examiner (dual-examiner blinding) — one-tap swap at the station. */
  alternateExaminerId?: string;
  /** Editable second-examiner id (dual-examiner blinding). */
  setAlternateExaminerId?: (id: string) => void;
  onPaperTestStarted: () => void;
  showPaperStation: boolean;
  isDigitalFirst: boolean;
  sequenceLocked: boolean;
  smartCompleted: boolean;
  identityLocked: boolean;
  stationReady: boolean;
  paperStationStarted: boolean;
  paperOd: string;
  setPaperOd: (val: string) => void;
  paperOs: string;
  setPaperOs: (val: string) => void;
  paperTimeSec: number;
  setPaperTimeSec: (sec: number) => void;
  referralPHCC: string;
  setReferralPHCC: (val: string) => void;
  onProceedToSmartStation: () => void;
  onGenerateNextId: () => void;
  /** Notifies the host app when the QR scanner overlay opens/closes (Android back button). */
  onQRScannerOpenChange?: (open: boolean) => void;
  /** Incremented by the host app to force-close the scanner (hardware back button). */
  qrScannerCloseSignal?: number;
  /** Non-identifying school code used by the purified hand-off token. */
  schoolId?: string;
  /** Optotype chart selected for the smart station (part of the hand-off token). */
  chartMode?: 'HOTV' | 'TUMBLING_E';
  /** Applies a chart mode received through a hand-off QR. */
  onChartModeChange?: (mode: 'HOTV' | 'TUMBLING_E') => void;
}

interface CompactYesNoProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  allowUnknown?: boolean;
}

/** One-line pre-screen row: a 2–3 word label and three tiny answer chips. */
const CompactYesNo: React.FC<CompactYesNoProps> = ({
  label,
  value,
  onChange,
  allowUnknown = false,
}) => (
  <div className="compact-yesno">
    <span className="compact-yesno__label">{label}</span>
    <div className="compact-yesno__pills">
      <button type="button" aria-pressed={value === 'YES'} onClick={() => onChange('YES')}>نعم</button>
      <button type="button" aria-pressed={value === 'NO'} onClick={() => onChange('NO')}>لا</button>
      {allowUnknown && (
        <button type="button" aria-pressed={value === 'UNKNOWN'} onClick={() => onChange('UNKNOWN')}>؟</button>
      )}
    </div>
  </div>
);

const GRADE_CHOICES = [
  { grade: 1, age: 6, label: 'الصف 1' },
  { grade: 2, age: 7, label: 'الصف 2' },
  { grade: 3, age: 8, label: 'الصف 3' },
  { grade: 4, age: 9, label: 'الصف 4' },
  { grade: 5, age: 10, label: 'الصف 5' },
  { grade: 6, age: 11, label: 'الصف 6' },
] as const;

/**
 * Station B paper chips (Protocol v6.4 PAPER_LOGMAR_MAP):
 * 6/6, 6/9, 6/12, 6/18, 6/24, 6/36, 6/60, the censored floor, and code 88.
 * The smart-only rows (6/9.5, 6/7.5) must never appear at the paper station.
 */
const PAPER_ACUITY_CHOICES = [
  '6/6',
  '6/9',
  '6/12',
  '6/18',
  '6/24',
  '6/36',
  '6/60',
  'أقل من 6/60',
  UNTESTABLE_ACUITY_LABEL,
] as const;

const HEALTHY_PRE_SCREEN: WHOPreScreenDraft = {
  childAssent: 'YES',
  diabetes: 'NO',
  eyePainOrSevereItch: 'NO',
  parentVisionConcern: 'NO',
  parentHearingConcern: 'NO',
  teacherVisionConcern: 'NO',
  learningConcern: 'NO',
  spectacles: 'NONE',
  hearingAids: 'NO',
};

/**
 * A pre-screen is "healthy" when every symptom/history flag is negative.
 * The spectacles flag is a *history* flag, not a symptom: a child who wears
 * distance glasses is still healthy, so the value is accepted when it agrees
 * with the participant record (`wearsGlasses`).
 */
const isHealthyPreScreen = (value: WHOPreScreenDraft, wearsGlasses: number): boolean =>
  value.childAssent === 'YES' &&
  value.diabetes === 'NO' &&
  value.eyePainOrSevereItch === 'NO' &&
  value.parentVisionConcern === 'NO' &&
  value.parentHearingConcern === 'NO' &&
  value.teacherVisionConcern === 'NO' &&
  value.learningConcern === 'NO' &&
  (
    value.spectacles === 'NONE' ||
    (wearsGlasses === 1 && value.spectacles === 'DISTANCE')
  ) &&
  value.hearingAids === 'NO';

interface PaperAcuityGridProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
}

const PaperAcuityGrid: React.FC<PaperAcuityGridProps> = ({ label, value, onChange, disabled }) => (
  <div className="paper-eye">
    <div className="paper-eye__head">
      <strong>{label}</strong>
      <span className="paper-eye__value">{value || 'لم تُسجّل'}</span>
    </div>
    <div className="snellen-grid" role="group" aria-label={`حدة البصر الورقية — ${label}`}>
      {PAPER_ACUITY_CHOICES.map((option) => {
        const isUntestable = option === UNTESTABLE_ACUITY_LABEL;
        return (
          <button
            key={option}
            type="button"
            className={`snellen-chip${isUntestable ? ' snellen-chip--untestable' : ''}`}
            aria-pressed={value === option}
            disabled={disabled}
            onClick={() => onChange(option)}
            title={option}
          >
            <strong>{isUntestable ? '88' : option}</strong>
          </button>
        );
      })}
    </div>
  </div>
);

export const RegistrationAndPaperStation: React.FC<RegistrationProps> = ({
  childId,
  setChildId,
  consentFlashPhoto,
  setConsentFlashPhoto,
  examinerId,
  setExaminerId,
  childName,
  setChildName,
  parentalConsent,
  setParentalConsent,
  schoolName,
  setSchoolName,
  schoolSector,
  setSchoolSector,
  gradeLevel,
  setGradeLevel,
  ageYears,
  setAgeYears,
  gender,
  setGender,
  wearsGlasses,
  setWearsGlasses,
  whoPreScreen,
  setWHOPreScreen,
  crossoverSequence,
  setCrossoverSequence,
  paperExaminerId,
  setPaperExaminerId,
  examinerName,
  alternateExaminerId,
  setAlternateExaminerId,
  onPaperTestStarted,
  showPaperStation,
  isDigitalFirst,
  sequenceLocked,
  smartCompleted,
  identityLocked,
  stationReady,
  paperStationStarted,
  paperOd,
  setPaperOd,
  paperOs,
  setPaperOs,
  paperTimeSec,
  setPaperTimeSec,
  referralPHCC,
  setReferralPHCC,
  onProceedToSmartStation,
  onGenerateNextId,
  onQRScannerOpenChange,
  qrScannerCloseSignal,
  schoolId = '',
  chartMode = 'HOTV',
  onChartModeChange,
}) => {
  const [timerRunning, setTimerRunning] = useState(false);
  const [startTime, setStartTime] = useState(0);
  const [isQRScannerOpen, setIsQRScannerOpen] = useState(false);
  const [scanSuccessMessage, setScanSuccessMessage] = useState<string | null>(null);
  const [preScreenOpen, setPreScreenOpen] = useState(false);
  const [isHandoffOpen, setIsHandoffOpen] = useState(false);
  const [sessionPanelOpen, setSessionPanelOpen] = useState(false);
  const [handoffToken, setHandoffToken] = useState<StudentHandoffToken | null>(null);
  /**
   * Phase 5 / STARD flow register: a local, name-free tally of children whose
   * verbal assent was declined (WHO handbook step A). Stored only in memory for
   * the session and surfaced as a bare count — never tied to a child name.
   */
  const [assentDeclinedCount, setAssentDeclinedCount] = useState(0);

  /** Phase 5: the stratified permuted-block label for the current child. */
  const blockLabel = childId.trim()
    ? randomBlockSeqLabel(schoolId ?? '', extractParticipantNumber(childId) ?? 0, ageYears)
    : '';

  /**
   * The purified hand-off token: study code + demographics only.
   * It is rebuilt async because AES-GCM-256 sealing uses SubtleCrypto.
   */
  useEffect(() => {
    let cancelled = false;
    buildHandoffToken({
      childId,
      schoolId,
      ageYears,
      ageMonths: ageYears * 12,
      gender,
      chartMode,
      wearsGlasses,
    }).then((token) => {
      if (!cancelled) setHandoffToken(token);
    }).catch(() => {
      if (!cancelled) setHandoffToken(null);
    });
    return () => { cancelled = true; };
  }, [childId, schoolId, ageYears, gender, chartMode, wearsGlasses]);

  /**
   * Keeps the host app's hardware-back overlay stack in sync: the Android
   * back button must close the QR scanner instead of leaving the app.
   */
  const openQRScanner = () => {
    setIsQRScannerOpen(true);
    onQRScannerOpenChange?.(true);
  };
  const closeQRScanner = () => {
    setIsQRScannerOpen(false);
    onQRScannerOpenChange?.(false);
  };
  useEffect(() => {
    return () => {
      if (isQRScannerOpen) onQRScannerOpenChange?.(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isQRScannerOpen]);

  // The host app can force the scanner shut (Android hardware back button).
  useEffect(() => {
    if (!qrScannerCloseSignal) return;
    closeQRScanner();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qrScannerCloseSignal]);

  useEffect(() => {
    // Merge with the latest context so a mounted Step 1 never clears the smart
    // examiner ID that App.tsx captured at the digital station.
    const latest = readSessionContext();
    writeSessionContext({
      schoolName,
      schoolSector,
      referralPHCC,
      examinerId,
      paperExaminerId,
      smartExaminerId: latest.smartExaminerId,
      alternateExaminerId: latest.alternateExaminerId,
      gradeLevel,
    });
  }, [schoolName, schoolSector, referralPHCC, examinerId, paperExaminerId, gradeLevel]);

  /**
   * Pre-fill the paper-station examiner from the signed-in profile.
   * An explicit choice is never overwritten (dual-examiner blinding).
   */
  useEffect(() => {
    if (paperExaminerId) return;
    const fallback = (examinerName || '').trim();
    if (fallback) setPaperExaminerId(fallback);
  }, [examinerName, paperExaminerId, setPaperExaminerId]);

  useEffect(() => {
    let interval: any = null;
    if (timerRunning) {
      interval = setInterval(() => {
        const elapsed = (performance.now() - startTime) / 1000;
        setPaperTimeSec(+elapsed.toFixed(1));
      }, 100);
    }
    return () => clearInterval(interval);
  }, [timerRunning, startTime, setPaperTimeSec]);

  const togglePaperTimer = () => {
    if (!timerRunning) {
      setStartTime(performance.now() - paperTimeSec * 1000);
      setTimerRunning(true);
      onPaperTestStarted();
    } else {
      setTimerRunning(false);
    }
  };

  /**
   * Tapping any Snellen chip starts the paper station automatically.
   *
   * The examiner must never be blocked by a forgotten "Start" button: the tap on
   * an acuity line IS the start of the paper measurement, so the timer is armed
   * and `onPaperTestStarted()` is called to stamp `paperStartedAt`/`paperCompletedAt`
   * in App.tsx. The duration is seeded with a small positive offset so the saved
   * `Paper_Time_Sec` is always a valid (> 0) number even when the examiner taps
   * Start manually a moment later.
   */
  const handlePaperAcuityChange = (eye: 'OD' | 'OS', value: string) => {
    if (!timerRunning) {
      setStartTime(performance.now() - Math.max(paperTimeSec, 0.3) * 1000);
      setTimerRunning(true);
      onPaperTestStarted();
    }
    if (eye === 'OD') setPaperOd(value);
    else setPaperOs(value);
  };

  const resetPaperTimer = () => {
    setTimerRunning(false);
    setPaperTimeSec(0);
  };

  const setPreScreenValue = <K extends keyof WHOPreScreenDraft>(key: K, value: WHOPreScreenDraft[K]) => {
    setWHOPreScreen({ ...whoPreScreen, [key]: value });
  };

  const chooseGrade = (grade: number) => {
    setGradeLevel(grade);
    setAgeYears(defaultAgeForGrade(grade));
  };

  const adjustAge = (delta: number) => {
    setAgeYears(Math.min(14, Math.max(5, ageYears + delta)));
  };

  const preScreenGateHealthy = isHealthyPreScreen(whoPreScreen, wearsGlasses) && !preScreenOpen;

  /**
   * One-tap well-child path: records assent and all healthy WHO pre-screen
   * answers. Parental consent is left to its own explicit pill so the nurse
   * never signs consent implicitly. Every answer stays editable.
   *
   * The spectacles answer is derived from the participant's own record so the
   * SPSS export can never contradict itself: a child recorded as wearing
   * glasses is marked "DISTANCE" spectacles, never "NONE".
   */
  const applyHealthyPreScreen = () => {
    setWHOPreScreen({
      ...HEALTHY_PRE_SCREEN,
      spectacles: wearsGlasses === 1 ? 'DISTANCE' : 'NONE',
    });
    setPreScreenOpen(false);
  };

  const handleQRScanSuccess = (data: ScannedStudentData, _rawText: string) => {
    if (data.childId) setChildId(data.childId);
    if (data.schoolName) setSchoolName(data.schoolName);
    if (data.schoolSector) setSchoolSector(data.schoolSector);
    if (data.gradeLevel !== undefined && !isNaN(data.gradeLevel)) setGradeLevel(data.gradeLevel);
    if (data.ageYears !== undefined && !isNaN(data.ageYears)) setAgeYears(data.ageYears);
    if (data.gender) setGender(data.gender);
    if (data.parentalConsent !== undefined && !isNaN(data.parentalConsent)) setParentalConsent(data.parentalConsent);
    if (data.referralPHCC) setReferralPHCC(data.referralPHCC);
    if (data.examinerId) setExaminerId(data.examinerId);
    // Purified hand-off token: demographics only (no clinical data is ever
    // transferred by a hand-off QR).
    if (data.wearsGlasses !== undefined && !isNaN(data.wearsGlasses)) setWearsGlasses(data.wearsGlasses);
    if (data.chartMode) onChartModeChange?.(data.chartMode);

    setScanSuccessMessage(data.childId ? `تم مسح ${data.childId}` : 'تم مسح QR');
    setTimeout(() => setScanSuccessMessage(null), 5000);
  };

  return (
    <div className="space-y-4">
      <section
        className={`session-bar m3-card${sessionPanelOpen ? ' is-open' : ''}${identityLocked ? ' is-locked' : ''}`}
        aria-label="جلسة المدرسة الحالية"
      >
        <button
          type="button"
          className="session-bar__summary"
          aria-expanded={sessionPanelOpen}
          onClick={() => setSessionPanelOpen((open) => !open)}
        >
          <span className="session-bar__pin" aria-hidden="true"><UserCheck size={16} /></span>
          <span className="session-bar__text" title={`${schoolName || 'مدرسة —'} · ${examinerId || 'الفاحص —'}`}>
            <strong className={schoolName ? '' : 'is-missing'}>{schoolName || 'مدرسة —'}</strong>
            <span className="session-bar__sep">·</span>
            <span>{examinerId || 'الفاحص —'}</span>
          </span>
          <span className="session-bar__change" aria-hidden="true"><Pencil size={14} /></span>
        </button>

        {sessionPanelOpen && (
          <div className="session-bar__panel">
            <div className="session-bar__grid">
              <div className="field">
                <label>المدرسة (السجل الرسمي v6.4)</label>
                <select
                  value={schoolName}
                  onChange={(event) => setSchoolName(event.target.value)}
                  className="m3-select"
                  disabled={identityLocked}
                >
                  <option value="">اختر المدرسة…</option>
                  {SCHOOL_REGISTRY.map((school) => (
                    <option key={school.id} value={school.name}>
                      {school.id} · {school.name}{school.provisional ? ' (مؤقتة — البوابة 4)' : ''}
                    </option>
                  ))}
                </select>
                {schoolName && !schoolId?.startsWith('SCH') && !schoolId?.startsWith('PILOT') && (
                  <small className="text-[10px] text-amber-700">اسم خارج السجل — سيُخصَّص رمز احتياطي.</small>
                )}
              </div>
              <div className="field">
                <label>الكتلة العشوائية (STARD)</label>
                <output className="m3-input m3-input--mono" aria-label="رمز الكتلة العشوائية">
                  {blockLabel || '— بانتظار كود التلميذ —'}
                </output>
                <button
                  type="button"
                  className="m3-btn mt-1 text-[11px]"
                  onClick={() => setAssentDeclinedCount((count) => count + 1)}
                  aria-label="تسجيل رفض موافقة شفهية للطفل"
                >
                  + تسجيل رفض موافقة شفهية
                </button>
                <small className="text-[10px] text-slate-500">
                  عدّاد الرفض الشفهية (بدون أسماء): {assentDeclinedCount}
                </small>
              </div>
              <div className="field">
                <label>القطاع</label>
                <select
                  value={schoolSector}
                  onChange={(event) => setSchoolSector(event.target.value)}
                  className="m3-select"
                  disabled={identityLocked}
                >
                  <option value="">اختر القطاع</option>
                  <option value="حكومي حضري">حكومي حضري</option>
                  <option value="حكومي ريفي">حكومي ريفي</option>
                  <option value="أهلي">أهلي</option>
                </select>
              </div>
              <div className="field">
                <label>الفاحص</label>
                <input
                  value={examinerId}
                  onChange={(event) => setExaminerId(event.target.value)}
                  className="m3-input m3-input--mono"
                  placeholder="NURSE-01"
                  disabled={identityLocked}
                />
              </div>
              <div className="field">
                <label>فاحص 6م</label>
                <div className="session-examiner-row">
                  <input
                    value={paperExaminerId}
                    onChange={(event) => setPaperExaminerId(event.target.value)}
                    className="m3-input m3-input--mono"
                    placeholder={examinerName || 'اسم/كود الفاحص'}
                    disabled={identityLocked}
                    autoComplete="off"
                  />
                  {alternateExaminerId && !identityLocked && (
                    <button
                      type="button"
                      onClick={() => setPaperExaminerId(alternateExaminerId)}
                      className="icon-action icon-action--sm"
                      aria-label="الفاحص الثاني"
                      title="الفاحص الثاني"
                    >
                      <Users size={16} aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
              <div className="field">
                <label>الفاحص الثاني</label>
                <input
                  value={alternateExaminerId}
                  onChange={(event) => setAlternateExaminerId(event.target.value)}
                  className="m3-input m3-input--mono"
                  placeholder="كود الفاحص"
                  disabled={identityLocked}
                  autoComplete="off"
                />
              </div>
              <div className="field">
                <label>PHCC</label>
                <input
                  value={referralPHCC}
                  onChange={(event) => setReferralPHCC(event.target.value)}
                  className="m3-input"
                  placeholder="مركز صحي..."
                  disabled={identityLocked}
                />
              </div>
            </div>
          </div>
        )}
      </section>

      <fieldset disabled={identityLocked} className="contents" aria-label="بيانات التلميذ">
        <section className="m3-card card-pad registration-card">
          <div className="card-head card-head--tight">
            <h2 className="card-head__title"><UserCheck size={19} aria-hidden="true" /> التسجيل</h2>
          </div>

          {scanSuccessMessage && (
            <div className="scan-success-chip" role="status">
              <CheckCircle2 size={15} aria-hidden="true" />
              <span>{scanSuccessMessage}</span>
            </div>
          )}

          <div className="registration-form">
            {setChildName && (
              <div className="reg-field reg-field--wide">
                <label htmlFor="child-name" className="reg-label">اسم الطالب</label>
                <input
                  id="child-name"
                  type="text"
                  value={childName || ''}
                  onChange={e => setChildName(e.target.value)}
                  onBlur={e => setChildName(e.target.value.replace(/\s+/g, ' ').trim())}
                  className="m3-input"
                  placeholder="الاسم الثلاثي"
                  maxLength={100}
                  dir="rtl"
                />
              </div>
            )}

            <div className="reg-field reg-field--wide">
              <label htmlFor="child-id" className="reg-label">كود التلميذ</label>
              <div className="child-code-row">
                <input id="child-id" type="text" value={childId} onChange={e=>setChildId(e.target.value)} className="m3-input m3-input--mono child-code-row__input" placeholder="BAB-101" />
                <button type="button" onClick={onGenerateNextId} className="child-code-row__action" aria-label="توليد كود تلقائي" title="كود تلقائي">
                  <RefreshCw size={17} aria-hidden="true" />
                </button>
                <button type="button" onClick={() => setIsHandoffOpen(true)} className="child-code-row__action" aria-label="رمز التسليم" title="رمز التسليم">
                  <QrCode size={17} aria-hidden="true" />
                </button>
                <button type="button" onClick={openQRScanner} className="child-code-row__action is-primary" aria-label="مسح QR" title="مسح QR">
                  <ScanLine size={18} aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="reg-field">
              <span className="reg-label"><GraduationCap size={15} aria-hidden="true" /> الصف</span>
              <div className="grade-chip-grid" role="group" aria-label="الصف الدراسي">
                {GRADE_CHOICES.map(({ grade }) => (
                  <button
                    key={grade}
                    type="button"
                    aria-pressed={gradeLevel === grade}
                    aria-label={`الصف ${grade}`}
                    onClick={() => chooseGrade(grade)}
                    className="grade-chip"
                  >
                    <strong>{grade}</strong>
                  </button>
                ))}
              </div>
            </div>

            <div className="reg-field">
              <span className="reg-label"><UserRound size={15} aria-hidden="true" /> العمر</span>
              <div className="stepper-pill" role="group" aria-label="عمر التلميذ بالسنوات">
                <button type="button" onClick={() => adjustAge(-1)} aria-label="إنقاص العمر" disabled={ageYears <= 5}>
                  <Minus size={16} aria-hidden="true" />
                </button>
                <strong>{ageYears}<small>سنة</small></strong>
                <button type="button" onClick={() => adjustAge(1)} aria-label="زيادة العمر" disabled={ageYears >= 14}>
                  <Plus size={16} aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="reg-field">
              <span className="reg-label">الجنس</span>
              <div className="icon-choice-row">
                <button type="button" className="icon-choice" aria-pressed={gender === 'ذكر'} onClick={() => setGender('ذكر')}>
                  <UserRound size={17} aria-hidden="true" />
                  <span>ذكر</span>
                </button>
                <button type="button" className="icon-choice" aria-pressed={gender === 'أنثى'} onClick={() => setGender('أنثى')}>
                  <UserCheck size={17} aria-hidden="true" />
                  <span>أنثى</span>
                </button>
              </div>
            </div>

            <div className="reg-field">
              <span className="reg-label"><Glasses size={15} aria-hidden="true" /> النظارة</span>
              <span className="reg-label__pva">PVA/UVA</span>
              <div className="icon-choice-row">
                <button type="button" className="icon-choice" aria-pressed={wearsGlasses === 0} onClick={() => setWearsGlasses(0)}>
                  <Eye size={17} aria-hidden="true" />
                  <span>بدون</span>
                </button>
                <button type="button" className="icon-choice" aria-pressed={wearsGlasses === 1} onClick={() => setWearsGlasses(1)}>
                  <Glasses size={17} aria-hidden="true" />
                  <span>بنظارة</span>
                </button>
              </div>
            </div>

            <div className="consent-stack reg-field--wide">
              <button
                type="button"
                role="switch"
                aria-checked={parentalConsent === 1}
                aria-label="موافقة الفحص"
                className={`consent-toggle${parentalConsent === 1 ? ' is-on' : ''}`}
                onClick={() => setParentalConsent(parentalConsent === 1 ? 0 : 1)}
              >
                <span className="consent-toggle__label"><ShieldCheck size={16} aria-hidden="true" /> موافقة الفحص</span>
                <span className="consent-toggle__state">{parentalConsent === 1 ? 'موجودة' : 'غير موجودة'}</span>
                <span className="switch-track" aria-hidden="true"><i /></span>
              </button>
              <button
                type="button"
                role="switch"
                aria-checked={consentFlashPhoto === 1}
                aria-label="موافقة التصوير"
                className={`consent-toggle${consentFlashPhoto === 1 ? ' is-on' : ''}`}
                disabled={parentalConsent !== 1}
                onClick={() => setConsentFlashPhoto(consentFlashPhoto === 1 ? 0 : 1)}
              >
                <span className="consent-toggle__label"><Camera size={16} aria-hidden="true" /> موافقة التصوير</span>
                <span className="consent-toggle__state">{consentFlashPhoto === 1 ? 'مسموح' : 'بدون'}</span>
                <span className="switch-track" aria-hidden="true"><i /></span>
              </button>
            </div>

            <div className="prescreen-block reg-field--wide">
              <div className="prescreen-gate">
                <span className="prescreen-gate__label">
                  <ShieldCheck size={16} aria-hidden="true" />
                  علامات قبلية
                </span>
                <div className="choice-pills">
                  <button
                    type="button"
                    className="choice-pill"
                    data-tone="pass"
                    aria-pressed={preScreenGateHealthy}
                    onClick={applyHealthyPreScreen}
                  >
                    لا
                  </button>
                  <button
                    type="button"
                    className="choice-pill"
                    data-tone="warn"
                    aria-pressed={!preScreenGateHealthy && preScreenOpen}
                    onClick={() => setPreScreenOpen(true)}
                  >
                    نعم
                  </button>
                </div>
              </div>

              {preScreenOpen && (
                <div className="prescreen-mini">
                  <CompactYesNo
                    label="موافقة الطفل"
                    value={whoPreScreen.childAssent}
                    onChange={(v) => setPreScreenValue('childAssent', v as WHOPreScreenDraft['childAssent'])}
                  />
                  <CompactYesNo
                    label="ألم العين"
                    value={whoPreScreen.eyePainOrSevereItch}
                    onChange={(v) => setPreScreenValue('eyePainOrSevereItch', v as WHOPreScreenDraft['eyePainOrSevereItch'])}
                    allowUnknown
                  />
                  <CompactYesNo
                    label="سكري"
                    value={whoPreScreen.diabetes}
                    onChange={(v) => setPreScreenValue('diabetes', v as WHOPreScreenDraft['diabetes'])}
                    allowUnknown
                  />

                  <details className="prescreen-more">
                    <summary><Plus size={14} aria-hidden="true" /> سجل إضافي</summary>
                    <div className="prescreen-more__body">
                      <CompactYesNo
                        label="قلق الرؤية"
                        value={whoPreScreen.parentVisionConcern}
                        onChange={(v) => setPreScreenValue('parentVisionConcern', v as WHOPreScreenDraft['parentVisionConcern'])}
                        allowUnknown
                      />
                      <CompactYesNo
                        label="قلق السمع"
                        value={whoPreScreen.parentHearingConcern}
                        onChange={(v) => setPreScreenValue('parentHearingConcern', v as WHOPreScreenDraft['parentHearingConcern'])}
                        allowUnknown
                      />
                      <CompactYesNo
                        label="ملاحظة المعلم"
                        value={whoPreScreen.teacherVisionConcern}
                        onChange={(v) => setPreScreenValue('teacherVisionConcern', v as WHOPreScreenDraft['teacherVisionConcern'])}
                        allowUnknown
                      />
                      <CompactYesNo
                        label="صعوبة التعلم"
                        value={whoPreScreen.learningConcern}
                        onChange={(v) => setPreScreenValue('learningConcern', v as WHOPreScreenDraft['learningConcern'])}
                        allowUnknown
                      />
                      <CompactYesNo
                        label="معين سمعي"
                        value={whoPreScreen.hearingAids}
                        onChange={(v) => setPreScreenValue('hearingAids', v as WHOPreScreenDraft['hearingAids'])}
                        allowUnknown
                      />
                      <div className="compact-yesno compact-yesno--spectacles">
                        <span className="compact-yesno__label"><Glasses size={14} aria-hidden="true" /> النظارة</span>
                        <div className="compact-yesno__pills">
                          <button type="button" aria-pressed={whoPreScreen.spectacles === 'NONE'} onClick={() => setPreScreenValue('spectacles', 'NONE')}>بدون</button>
                          <button type="button" aria-pressed={whoPreScreen.spectacles === 'DISTANCE'} onClick={() => setPreScreenValue('spectacles', 'DISTANCE')}>مسافة</button>
                          <button type="button" aria-pressed={whoPreScreen.spectacles === 'NEAR'} onClick={() => setPreScreenValue('spectacles', 'NEAR')}>قريبة</button>
                          <button type="button" aria-pressed={whoPreScreen.spectacles === 'UNKNOWN'} onClick={() => setPreScreenValue('spectacles', 'UNKNOWN')}>؟</button>
                        </div>
                      </div>
                    </div>
                  </details>
                </div>
              )}
            </div>
          </div>
        </section>
      </fieldset>

      {showPaperStation && (
        <details className="m3-card card-pad paper-card">
          <summary className="paper-card__summary">
            <span className="paper-card__title"><Eye size={17} aria-hidden="true" /> فحص 6م</span>
            <span className="paper-card__values">
              <span>OD <strong>{paperOd || '—'}</strong></span>
              <span>OS <strong>{paperOs || '—'}</strong></span>
              <span className="paper-card__time"><Clock size={12} aria-hidden="true" /> <strong>{paperTimeSec.toFixed(1)}</strong>ث</span>
            </span>
          </summary>
          <div className="paper-card__toolbar">
            <span className={`paper-timer${timerRunning ? ' is-running' : ''}`} role="timer" aria-live="off">
              <Clock size={14} aria-hidden="true" />
              <strong>{paperTimeSec.toFixed(1)}</strong>
              <small>ث</small>
            </span>
            <button
              type="button"
              onClick={togglePaperTimer}
              disabled={!stationReady}
              className={`paper-timer-btn${timerRunning ? ' is-running' : ''}`}
              aria-label={timerRunning ? 'إيقاف مؤقت فحص 6م' : 'بدء مؤقت فحص 6م'}
              title={timerRunning ? 'إيقاف المؤقت' : 'بدء المؤقت'}
            >
              {timerRunning ? <Square size={17} aria-hidden="true" /> : <Play size={17} aria-hidden="true" />}
            </button>
          </div>
          <div className="paper-eyes">
            <PaperAcuityGrid
              label="OD"
              value={paperOd}
              onChange={(value) => handlePaperAcuityChange('OD', value)}
              disabled={!stationReady}
            />
            <PaperAcuityGrid
              label="OS"
              value={paperOs}
              onChange={(value) => handlePaperAcuityChange('OS', value)}
              disabled={!stationReady}
            />
          </div>
        </details>
      )}

      {/* Mandatory 2-minute accommodative washout between Station 1 and Station 2. */}
      <div className="m3-card card-pad washout-card">
        <span className="washout-card__label"><Clock size={17} aria-hidden="true" /> راحة بصرية 2د</span>
        <WashoutTimer variant="light" />
      </div>

      {isQRScannerOpen && (
        <Suspense fallback={<div className="modal-loading" role="status"><div className="modal-loading__card">جارٍ تشغيل قارئ QR…</div></div>}>
          <QRScannerModal
            isOpen
            onClose={closeQRScanner}
            onScanSuccess={handleQRScanSuccess}
          />
        </Suspense>
      )}

      {isHandoffOpen && (
        <Suspense fallback={<div className="modal-loading" role="status"><div className="modal-loading__card">جارٍ توليد الرمز…</div></div>}>
          <StudentHandoffQrModal
            isOpen
            onClose={() => setIsHandoffOpen(false)}
            token={handoffToken}
          />
        </Suspense>
      )}
    </div>
  );
};
