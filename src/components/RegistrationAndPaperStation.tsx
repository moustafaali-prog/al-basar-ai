import React, { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Clock,
  Eye,
  Play,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Square,
  UserCheck,
} from 'lucide-react';
import { UNTESTABLE_ACUITY_LABEL } from '../utils/acuityMath';
import { defaultAgeForGrade, readSessionContext, writeSessionContext } from '../utils/sessionContext';
import { buildHandoffToken } from '../utils/handoffToken';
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

interface YesNoPillsProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  allowUnknown?: boolean;
  unknownLabel?: string;
}

const YesNoPills: React.FC<YesNoPillsProps> = ({
  label,
  value,
  onChange,
  allowUnknown = false,
  unknownLabel = 'لا أعلم',
}) => (
  <div className="prescreen-row">
    <div className="prescreen-row__label">{label}</div>
    <div className="choice-pills">
      <button type="button" className="choice-pill" data-tone="pass" aria-pressed={value === 'YES'} onClick={() => onChange('YES')}>
        نعم
      </button>
      <button type="button" className="choice-pill" data-tone="warn" aria-pressed={value === 'NO'} onClick={() => onChange('NO')}>
        لا
      </button>
      {allowUnknown && (
        <button type="button" className="choice-pill" aria-pressed={value === 'UNKNOWN'} onClick={() => onChange('UNKNOWN')}>
          {unknownLabel}
        </button>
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

const AGE_CHOICES = [5, 6, 7, 8, 9, 10, 11, 12, 13, 14] as const;

/** Five chips per row: 6/6 → 6/18 then 6/24 → code 88. */
const PAPER_ACUITY_CHOICES = [
  '6/6',
  '6/7.5',
  '6/9.5',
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
  const [sessionPanelOpen, setSessionPanelOpen] = useState(
    () => !schoolName || !schoolSector || !examinerId,
  );

  /**
   * The purified hand-off token: study code + demographics only.
   * It is rebuilt on every render so the QR always mirrors the form.
   */
  const handoffToken = useMemo(
    () =>
      buildHandoffToken({
        childId,
        schoolId,
        ageYears,
        ageMonths: ageYears * 12,
        gender,
        chartMode,
        wearsGlasses,
      }),
    [childId, schoolId, ageYears, gender, chartMode, wearsGlasses],
  );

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

  const handleQRScanSuccess = (data: ScannedStudentData, rawText: string) => {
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

    const populatedFields: string[] = [];
    if (data.childId) populatedFields.push(`الكود: ${data.childId}`);
    if (data.schoolName) populatedFields.push(`المدرسة: ${data.schoolName}`);
    if (data.gradeLevel) populatedFields.push(`الصف: ${data.gradeLevel}`);
    if (data.ageMonths !== undefined) populatedFields.push(`العمر: ${data.ageMonths} شهراً`);
    if (data.wearsGlasses !== undefined) populatedFields.push(`النظارة: ${data.wearsGlasses === 1 ? 'نعم' : 'لا'}`);

    setScanSuccessMessage(
      populatedFields.length > 0
        ? `تم مسح الباركود وتعبئة: ${populatedFields.join(' • ')}`
        : `تم التعرف على الباركود: ${rawText}`
    );

    setTimeout(() => setScanSuccessMessage(null), 6000);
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
          <span className="session-bar__pin" aria-hidden="true">📌</span>
          <span className="session-bar__text">
            <strong>الجلسة:</strong>
            <span className={schoolName ? '' : 'is-missing'}>{schoolName || 'لم تُضبط المدرسة'}</span>
            <span className="session-bar__sep">·</span>
            <span>{schoolSector || 'القطاع —'}</span>
            <span className="session-bar__sep">·</span>
            <span>{referralPHCC || 'PHCC —'}</span>
            <span className="session-bar__sep">·</span>
            <span>الفاحص {examinerId || '—'}</span>
          </span>
          <span className="session-bar__change">{sessionPanelOpen ? 'إخفاء' : 'تغيير'}</span>
        </button>

        {sessionPanelOpen && (
          <div className="session-bar__panel">
            <div className="session-bar__grid">
              <div className="field">
                <label>اسم المدرسة</label>
                <input
                  value={schoolName}
                  onChange={(event) => setSchoolName(event.target.value)}
                  className="m3-input"
                  placeholder="مدرسة..."
                  disabled={identityLocked}
                />
              </div>
              <div className="field">
                <label>قطاع المدرسة</label>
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
                <label>كود الفاحص</label>
                <input
                  value={examinerId}
                  onChange={(event) => setExaminerId(event.target.value)}
                  className="m3-input m3-input--mono"
                  placeholder="NURSE-01"
                  disabled={identityLocked}
                />
              </div>
              <div className="field">
                <label>فاحص المحطة الورقية (6م)</label>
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
                    className="m3-btn m3-btn--sm m3-btn--tonal"
                    title="تعمية ثنائية: سلّم الفحص الورقي إلى الفاحص الثاني"
                  >
                    👥 الفاحص الثاني
                  </button>
                )}
              </div>
              <div className="field">
                <label>الفاحص الثاني (للتعمية)</label>
                <input
                  value={alternateExaminerId}
                  onChange={(event) => setAlternateExaminerId(event.target.value)}
                  className="m3-input m3-input--mono"
                  placeholder="اسم/كود الفاحص الثاني"
                  disabled={identityLocked}
                  autoComplete="off"
                />
              </div>
              <div className="field">
                <label>المركز الصحي التابع</label>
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
        <section className="m3-card card-pad">
          <div className="card-head card-head--tight">
            <h2 className="card-head__title"><UserCheck size={20} aria-hidden="true" /> التسجيل</h2>
          </div>

          {scanSuccessMessage && (
            <div className="notice notice--pass mb-3" role="status">
              <CheckCircle2 size={17} aria-hidden="true" />
              <span className="flex-1">تم مسح QR وتعبئة البيانات.</span>
              <button type="button" onClick={()=>setScanSuccessMessage(null)} className="text-xs font-bold underline">إخفاء</button>
            </div>
          )}

          <div className="space-y-5">
            {/* Child name field - for clinic staff to verify the patient */}
            {setChildName && (
              <div>
                <label htmlFor="child-name" className="mb-2 block font-semibold">
                  اسم الطالب
                </label>
                <input
                  id="child-name"
                  type="text"
                  value={childName || ''}
                  onChange={e => setChildName(e.target.value.replace(/\s+/g, ' ').trim())}
                  className="m3-input"
                  placeholder="ادخل اسم الطالب"
                  maxLength={100}
                  dir="rtl"
                />
              </div>
            )}
            <div>
              <label htmlFor="child-id" className="mb-2 flex items-center gap-2 font-semibold">
                كود التلميذ
                <span
                  className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-bold text-emerald-800"
                  title="لا يُجمع اسم التلميذ؛ يُستخدم الكود فقط"
                >
                  <ShieldCheck size={13} aria-hidden="true" />
                  كود فقط
                </span>
              </label>
              <div className="child-code-row">
                <input id="child-id" type="text" value={childId} onChange={e=>setChildId(e.target.value)} className="m3-input m3-input--mono child-code-row__input" placeholder="BAB-101" />
                <button type="button" onClick={onGenerateNextId} className="m3-btn m3-btn--outline child-code-row__action">
                  <RefreshCw size={15} />
                  كود تلقائي
                </button>
                <button type="button" onClick={() => setIsHandoffOpen(true)} className="m3-btn m3-btn--outline child-code-row__action" aria-label="إنشاء رمز تسليم للتلميذ">
                  <QrCode size={16} />
                  رمز التسليم
                </button>
                <button type="button" onClick={openQRScanner} className="m3-btn m3-btn--primary child-code-row__action child-code-row__action--primary">
                  <QrCode size={16} />
                  مسح QR
                </button>
              </div>
            </div>

            <div>
              <label className="block mb-3 font-semibold">الصف</label>
              <div className="grade-chip-grid" role="group" aria-label="اختيار الصف الدراسي">
                {GRADE_CHOICES.map(({ grade, label }) => (
                  <button
                    key={grade}
                    type="button"
                    aria-pressed={gradeLevel === grade}
                    onClick={() => {
                      const nextAge = defaultAgeForGrade(grade);
                      setGradeLevel(grade);
                      if (gradeLevel !== grade || ageYears === 0) setAgeYears(nextAge);
                    }}
                    className="grade-chip"
                  >
                    <strong>{label}</strong>
                  </button>
                ))}
              </div>
              <div className="age-quick-row" role="group" aria-label="تعديل عمر التلميذ بالسنوات">
                <span className="age-quick-row__label">العمر ±1</span>
                {AGE_CHOICES.map((age) => (
                  <button
                    key={age}
                    type="button"
                    className="age-chip"
                    aria-pressed={ageYears === age}
                    onClick={() => setAgeYears(age)}
                  >
                    {age}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block mb-2 font-semibold">الجنس</label>
                <div className="choice-pills choice-pills--lg">
                  <button type="button" className="choice-pill choice-pill--lg" aria-pressed={gender === 'ذكر'} onClick={() => setGender('ذكر')}>👦 ذكر</button>
                  <button type="button" className="choice-pill choice-pill--lg" aria-pressed={gender === 'أنثى'} onClick={() => setGender('أنثى')}>👧 أنثى</button>
                </div>
              </div>
              <div>
                <label className="block mb-2 font-semibold">النظارة</label>
                <div className="choice-pills choice-pills--lg">
                  <button type="button" className="choice-pill choice-pill--lg" aria-pressed={wearsGlasses === 0} onClick={() => setWearsGlasses(0)}>بدون نظارة UVA</button>
                  <button type="button" className="choice-pill choice-pill--lg" aria-pressed={wearsGlasses === 1} onClick={() => setWearsGlasses(1)}>نظارة PVA</button>
                </div>
              </div>
            </div>

            <div className="consent-stack">
              <div className="consent-row">
                <span className="consent-row__label"><ShieldCheck size={16} aria-hidden="true" /> موافقة ولي الأمر</span>
                <div className="choice-pills choice-pills--lg">
                  <button type="button" className="choice-pill choice-pill--lg" data-tone="pass" aria-pressed={parentalConsent === 1} onClick={() => setParentalConsent(1)}>موجودة وموقعة ✅</button>
                  <button type="button" className="choice-pill choice-pill--lg" data-tone="warn" aria-pressed={parentalConsent === 0} onClick={() => setParentalConsent(0)}>غير موجودة</button>
                </div>
              </div>
              <div className="consent-row">
                <span className="consent-row__label"><Camera size={16} aria-hidden="true" /> تصوير العين</span>
                <div className="choice-pills choice-pills--lg">
                  <button
                    type="button"
                    className="choice-pill choice-pill--lg"
                    data-tone="pass"
                    aria-pressed={consentFlashPhoto === 1}
                    disabled={parentalConsent !== 1}
                    onClick={() => setConsentFlashPhoto(1)}
                  >
                    مسموح
                  </button>
                  <button
                    type="button"
                    className="choice-pill choice-pill--lg"
                    aria-pressed={consentFlashPhoto === 0}
                    onClick={() => setConsentFlashPhoto(0)}
                  >
                    بدون
                  </button>
                </div>
              </div>
            </div>

            <div className="prescreen-block">
              <div className="prescreen-gate">
                <span className="prescreen-gate__label">
                  <ShieldCheck size={17} aria-hidden="true" />
                  علامات إنذار قبل الفحص؟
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
                <div className="prescreen-list">
                  <YesNoPills
                    label="موافقة الطفل على الفحص"
                    value={whoPreScreen.childAssent}
                    onChange={(v) => setPreScreenValue('childAssent', v as any)}
                  />
                  <YesNoPills
                    label="سكري معروف لدى الطفل؟"
                    value={whoPreScreen.diabetes}
                    onChange={(v) => setPreScreenValue('diabetes', v as any)}
                    allowUnknown
                  />
                  <YesNoPills
                    label="ألم أو حكة شديدة في العين الآن؟"
                    value={whoPreScreen.eyePainOrSevereItch}
                    onChange={(v) => setPreScreenValue('eyePainOrSevereItch', v as any)}
                    allowUnknown
                  />
                  <YesNoPills
                    label="قلق ولي الأمر بشأن رؤية الطفل؟"
                    value={whoPreScreen.parentVisionConcern}
                    onChange={(v) => setPreScreenValue('parentVisionConcern', v as any)}
                    allowUnknown
                  />
                  <YesNoPills
                    label="قلق ولي الأمر بشأن سمع الطفل؟"
                    value={whoPreScreen.parentHearingConcern}
                    onChange={(v) => setPreScreenValue('parentHearingConcern', v as any)}
                    allowUnknown
                  />
                  <YesNoPills
                    label="ملاحظة المعلم لمشكلة رؤية في الصف؟"
                    value={whoPreScreen.teacherVisionConcern}
                    onChange={(v) => setPreScreenValue('teacherVisionConcern', v as any)}
                    allowUnknown
                  />
                  <YesNoPills
                    label="صعوبة تعلّم أو تركيز ملحوظة؟"
                    value={whoPreScreen.learningConcern}
                    onChange={(v) => setPreScreenValue('learningConcern', v as any)}
                    allowUnknown
                  />
                  <YesNoPills
                    label="يستخدم معيناً سمعياً؟"
                    value={whoPreScreen.hearingAids}
                    onChange={(v) => setPreScreenValue('hearingAids', v as any)}
                    allowUnknown
                  />
                  <div className="prescreen-row">
                    <div className="prescreen-row__label">النظارة المعتادة</div>
                    <div className="choice-pills">
                      <button type="button" className="choice-pill" aria-pressed={whoPreScreen.spectacles === 'NONE'} onClick={() => setPreScreenValue('spectacles', 'NONE')}>لا يستخدم</button>
                      <button type="button" className="choice-pill" aria-pressed={whoPreScreen.spectacles === 'DISTANCE'} onClick={() => setPreScreenValue('spectacles', 'DISTANCE')}>مسافة</button>
                      <button type="button" className="choice-pill" aria-pressed={whoPreScreen.spectacles === 'NEAR'} onClick={() => setPreScreenValue('spectacles', 'NEAR')}>قريبة</button>
                      <button type="button" className="choice-pill" aria-pressed={whoPreScreen.spectacles === 'UNKNOWN'} onClick={() => setPreScreenValue('spectacles', 'UNKNOWN')}>لا أعلم</button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>
      </fieldset>

      {showPaperStation && (
        <details className="m3-card card-pad paper-card" open>
          <summary className="paper-card__summary">
            <span className="paper-card__title"><Eye size={18} aria-hidden="true" /> فحص 6م</span>
            <span className="paper-card__values">
              <span>OD <strong>{paperOd || '—'}</strong></span>
              <span>OS <strong>{paperOs || '—'}</strong></span>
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
              label="العين اليمنى · OD"
              value={paperOd}
              onChange={(value) => handlePaperAcuityChange('OD', value)}
              disabled={!stationReady}
            />
            <PaperAcuityGrid
              label="العين اليسرى · OS"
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
