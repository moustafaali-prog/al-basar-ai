import React, { useState, useEffect, useCallback, useRef } from 'react';
import { AlertTriangle, Eye, Maximize2, Minimize2 } from 'lucide-react';
import { CalibrationData } from '../types';
import { SNELLEN_LADDER, UNTESTABLE_ACUITY_LABEL, getOptotypePixelSize } from '../utils/acuityMath';
import { useFeedback } from './FeedbackProvider';
import { WashoutTimer } from './WashoutTimer';

type ChartMode = 'HOTV' | 'TUMBLING_E';

interface AdaptiveAcuityProps {
  calibration: CalibrationData;
  smartOd: string;
  setSmartOd: (val: string) => void;
  smartOs: string;
  setSmartOs: (val: string) => void;
  smartTimeSec: number;
  setSmartTimeSec: (sec: number) => void;
  smartExaminerId: string;
  setSmartExaminerId: (id: string) => void;
  /** The examiner on duty at the smart (digital) station — used to prefill the id. */
  examinerName?: string;
  /** The second examiner (dual-examiner blinding) — one-tap swap at the station. */
  alternateExaminerId?: string;
  smartExaminerLocked: boolean;
  onSmartTestStarted: (eye: 'OD' | 'OS') => void;
  onSmartTestCompleted: () => void;
  onProceedToBiometry: () => void;
  chartMode: ChartMode;
  onChartModeChange: (mode: ChartMode) => void;
}

const HOTV_LETTERS = ['H', 'O', 'T', 'V'] as const;

/**
 * Per-eye line criterion: the child reads up to four optotypes on the current
 * line; three correct answers pass the line, two wrong answers fail it.
 * Every line from 6/60 upwards is presented in order, so the recorded acuity
 * is the last line that was actually completed — not a skipped fast-track
 * approximation. Four-alternative guessing passes a line by chance only ~5%.
 */
const OPTOTYPES_PER_LINE = 4;
const CORRECT_TO_PASS_LINE = 3;
const WRONG_TO_FAIL_LINE = 2;

const playTone = (frequency: number, duration = 0.08, volume = 0.03) => {
  try {
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContextClass) return;
    const context = new AudioContextClass();
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(volume, context.currentTime + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + duration);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start();
    oscillator.stop(context.currentTime + duration + 0.02);
    oscillator.onended = () => context.close();
  } catch {}
};

/** Pleasant high confirmation chime for every recorded response. */
const playResponseChime = () => playTone(1046.5, 0.07, 0.03);

/** Distinct two-note chime when an eye is completed. */
const playEyeCompletedChime = () => {
  playTone(784, 0.1, 0.035);
  window.setTimeout(() => playTone(1174.7, 0.16, 0.04), 115);
};

export const AdaptiveAcuityStation: React.FC<AdaptiveAcuityProps> = ({
  calibration,
  smartOd,
  setSmartOd,
  smartOs,
  setSmartOs,
  smartTimeSec,
  setSmartTimeSec,
  smartExaminerId,
  setSmartExaminerId,
  examinerName,
  alternateExaminerId,
  smartExaminerLocked,
  onSmartTestStarted,
  onSmartTestCompleted,
  onProceedToBiometry,
  chartMode,
  onChartModeChange,
}) => {
  const { notify } = useFeedback();
  const [activeEye, setActiveEye] = useState<'OD' | 'OS' | 'COMPLETED'>(smartOd && smartOs ? 'COMPLETED' : 'OD');
  const [stepIndex, setStepIndex] = useState<number>(0);
  const [orientation, setOrientation] = useState<number>(0);
  const [targetLetter, setTargetLetter] = useState<string>('H');
  /** Correct / wrong answers on the current line only (reset on every line). */
  const [correctCount, setCorrectCount] = useState<number>(0);
  const [wrongCount, setWrongCount] = useState<number>(0);
  /**
   * OD is finished but OS has not started yet. This gate is mandatory so the
   * examiner physically covers the right eye and uncovers the left one before
   * any OS optotype is shown. The previous build jumped straight into OS and
   * hid the eye label in fullscreen, making the second eye indistinguishable
   * from the first.
   */
  const [awaitingEyeSwitch, setAwaitingEyeSwitch] = useState<boolean>(
    () => Boolean(smartOd && !smartOs),
  );
  const [isTrainingMode, setIsTrainingMode] = useState<boolean>(false);
  const [feedbackEffect, setFeedbackEffect] = useState<'correct' | 'wrong' | null>(null);
  const [timerActive, setTimerActive] = useState<boolean>(false);
  const [clinicalFullscreen, setClinicalFullscreen] = useState<boolean>(false);
  const [swipeLetter, setSwipeLetter] = useState<string>('H');
  const [swipeArmed, setSwipeArmed] = useState<boolean>(false);
  const mode = chartMode;
  const timerStartRef = useRef<number>(0);
  const pointerStartRef = useRef<{ id: number; x: number; y: number } | null>(null);

  useEffect(() => {
    if (!clinicalFullscreen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [clinicalFullscreen]);

  useEffect(() => {
    if (activeEye === 'COMPLETED' && clinicalFullscreen) setClinicalFullscreen(false);
  }, [activeEye, clinicalFullscreen]);

  /**
   * Picks the next optotype.
   *
   * The new letter / E orientation is **always strictly different** from the
   * previous one so a young child sees a visible change on every single trial
   * (a repeated target would let the child answer from memory instead of reading).
   */
  const pickRandomTarget = useCallback(() => {
    setOrientation((current) => {
      const angles = [0, 90, 180, 270];
      const options = angles.filter((angle) => angle !== current);
      return options[Math.floor(Math.random() * options.length)];
    });
    setTargetLetter((current) => {
      const options = HOTV_LETTERS.filter((letter) => letter !== current);
      return options[Math.floor(Math.random() * options.length)];
    });
  }, []);

  const startEyeTest = (eye: 'OD' | 'OS', isAutomaticTransition = false) => {
    if (smartExaminerLocked && !isAutomaticTransition) {
      notify('بدأت المحطة الرقمية بالفعل؛ لا يمكن إعادة تشغيلها دون إنشاء سجل جديد.', 'error');
      return;
    }
    setActiveEye(eye);
    setStepIndex(0);
    setCorrectCount(0);
    setWrongCount(0);
    setAwaitingEyeSwitch(false);
    setIsTrainingMode(false);
    pickRandomTarget();
    onSmartTestStarted(eye);
    if (!timerActive) {
      timerStartRef.current = performance.now() - smartTimeSec * 1000;
      setTimerActive(true);
    }
  };

  useEffect(() => {
    let interval: any = null;
    if (timerActive) {
      interval = setInterval(() => {
        const elapsed = (performance.now() - timerStartRef.current) / 1000;
        setSmartTimeSec(+elapsed.toFixed(1));
      }, 100);
    }
    return () => clearInterval(interval);
  }, [timerActive, setSmartTimeSec]);

  useEffect(() => {
    pickRandomTarget();
  }, [pickRandomTarget]);

  /**
   * SPIRIT/ALCOA+ — the stopwatch must only run while the child is actually
   * being tested.
   *
   * The station therefore starts **idle**: the examiner positions the child
   * at 2 m, covers the non-tested eye, and presses the start card. Only then
   * does the OD optotype appear and `Smart_Time_Sec` begin counting.
   */
  const [awaitingStart, setAwaitingStart] = useState<boolean>(
    () => !smartOd && !smartOs && !smartExaminerLocked,
  );

  useEffect(() => {
    if (!smartOd && !smartOs && !timerActive && activeEye !== 'COMPLETED' && !smartExaminerLocked) {
      // Re-arm the start card whenever the station is (re)entered idle.
      setAwaitingStart(true);
    }
  }, [smartOd, smartOs, timerActive, activeEye, smartExaminerLocked]);

  /**
   * Explicit examiner gate: arms the OD test and starts the stopwatch.
   *
   * The lock check happens **before** `awaitingStart` is cleared, so a locked
   * station can never end up on a blank screen.
   */
  const beginStation = () => {
    if (!awaitingStart) return;
    if (smartExaminerLocked) {
      notify('بدأت المحطة الرقمية بالفعل؛ لا يمكن إعادة تشغيلها دون إنشاء سجل جديد.', 'error');
      return;
    }
    startEyeTest('OD', false);
    setClinicalFullscreen(true);
    setAwaitingStart(false);
  };

  /**
   * Dual-examiner blinding — the smart station can be handed over to the
   * second examiner with one tap, so the paper and digital stations are never
   * run by the same person when the protocol requires it.
   */
  const swapToAlternateExaminer = () => {
    if (!alternateExaminerId) return;
    setSmartExaminerId(alternateExaminerId);
    notify(`تم تحويل الفحص الرقمي إلى الفاحص: ${alternateExaminerId}`, 'info');
  };

  // Pre-fill the station examiner from the signed-in profile, without ever
  // overwriting an explicit choice.
  useEffect(() => {
    if (smartExaminerId) return;
    const fallback = (examinerName || '').trim();
    if (fallback) setSmartExaminerId(fallback);
  }, [examinerName, smartExaminerId, setSmartExaminerId]);

  const concludeEye = (thresholdSnellen: string) => {
    playEyeCompletedChime();
    navigator.vibrate?.([40, 60, 40]);
    if (activeEye === 'OD') {
      setSmartOd(thresholdSnellen);
      // Pause the clock during the cover-switch so Smart_Time_Sec counts only
      // active testing, then show the OS gate. OS never starts on its own.
      setTimerActive(false);
      setAwaitingEyeSwitch(true);
      setClinicalFullscreen(false);
      notify(
        `اكتملت العين اليمنى OD: ${thresholdSnellen}. غطِّ العين اليمنى واكشف اليسرى ثم ابدأ فحص OS.`,
        'success',
      );
    } else if (activeEye === 'OS') {
      setSmartOs(thresholdSnellen);
      setActiveEye('COMPLETED');
      setAwaitingEyeSwitch(false);
      setTimerActive(false);
      onSmartTestCompleted();
      notify(`اكتمل فحص العينين — OD: ${smartOd || 'غير مسجلة'} · OS: ${thresholdSnellen}.`, 'success');
    }
  };

  // WHO (2025) code 88: an untestable child is a mandatory referral. This is a
  // direct one-tap field action; the value remains per-eye and is saved in the
  // existing Smart_Snellen fields without changing the SPSS schema.
  const recordUntestable = () => {
    if (activeEye === 'COMPLETED' || awaitingStart || awaitingEyeSwitch) return;
    navigator.vibrate?.([40, 60, 40]);
    playEyeCompletedChime();
    if (activeEye === 'OD') {
      setSmartOd(UNTESTABLE_ACUITY_LABEL);
      setTimerActive(false);
      setAwaitingEyeSwitch(true);
      setClinicalFullscreen(false);
      notify(
        'سُجّل رمز 88 للعين اليمنى (إحالة وجوبية). غطِّ العين اليمنى واكشف اليسرى ثم ابدأ فحص OS.',
        'info',
      );
    } else {
      setSmartOs(UNTESTABLE_ACUITY_LABEL);
      setActiveEye('COMPLETED');
      setAwaitingEyeSwitch(false);
      setTimerActive(false);
      onSmartTestCompleted();
      notify('سُجّل رمز 88 للعين اليسرى. اكتمل فحص العينين (إحالة وجوبية وفق WHO 2025).', 'info');
    }
  };

  /** Called only from the explicit OD→OS gate after the cover has been swapped. */
  const beginSecondEye = () => {
    if (!smartOd || activeEye === 'COMPLETED') return;
    setAwaitingEyeSwitch(false);
    startEyeTest('OS', true);
    setClinicalFullscreen(true);
  };

  /**
   * Complete per-eye line test.
   *
   * Every line from 6/60 upwards is presented in order. A line is passed with
   * 3 correct answers out of at most 4 optotypes, and failed by 2 wrong answers
   * (at most 4 presentations). On failure the last fully passed line becomes
   * the eye's threshold; failing 6/60 records «أقل من 6/60». There is no
   * fast-track jump: skipping lines made two lucky guesses look like 6/6.
   */
  const scoreAnswer = (isCorrect: boolean) => {
    if (isTrainingMode) {
      pickRandomTarget();
      return;
    }
    if (activeEye === 'COMPLETED' || awaitingStart || awaitingEyeSwitch) return;

    const newCorrect = isCorrect ? correctCount + 1 : correctCount;
    const newWrong = isCorrect ? wrongCount : wrongCount + 1;
    setCorrectCount(newCorrect);
    setWrongCount(newWrong);

    if (isCorrect) {
      if (newCorrect >= CORRECT_TO_PASS_LINE) {
        // ---------- The line was PASSED ----------
        setCorrectCount(0);
        setWrongCount(0);
        if (stepIndex >= SNELLEN_LADDER.length - 1) {
          concludeEye(SNELLEN_LADDER[stepIndex].snellen);
          return;
        }
        setStepIndex(stepIndex + 1);
        pickRandomTarget();
        return;
      }
      // More optotypes are needed on this line (maximum four presentations).
      pickRandomTarget();
      return;
    }

    if (newWrong >= WRONG_TO_FAIL_LINE) {
      // ---------- The line was FAILED ----------
      setCorrectCount(0);
      setWrongCount(0);
      concludeEye(
        stepIndex === 0
          ? 'أقل من 6/60'
          : SNELLEN_LADDER[stepIndex - 1].snellen,
      );
      return;
    }

    // One wrong answer: the line can still be passed with three correct ones.
    pickRandomTarget();
  };

  const flashFeedback = (isCorrect: boolean) => {
    setFeedbackEffect(isCorrect ? 'correct' : 'wrong');
    window.setTimeout(() => setFeedbackEffect(null), 260);
  };

  const handleResponse = (chosenAngle: number) => {
    if ((activeEye === 'COMPLETED' && !isTrainingMode) || awaitingStart || awaitingEyeSwitch) return;
    navigator.vibrate?.(20);
    const isCorrect = chosenAngle === orientation;
    playResponseChime();
    flashFeedback(isCorrect);
    scoreAnswer(isCorrect);
  };

  const handleLetterResponse = (letter: string) => {
    if ((activeEye === 'COMPLETED' && !isTrainingMode) || awaitingStart || awaitingEyeSwitch) return;
    navigator.vibrate?.(20);
    const isCorrect = letter === targetLetter;
    playResponseChime();
    flashFeedback(isCorrect);
    scoreAnswer(isCorrect);
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && clinicalFullscreen) {
        e.preventDefault();
        setClinicalFullscreen(false);
        return;
      }
      const target = e.target;
      if (target instanceof HTMLElement && target.closest('input, select, textarea, button, [contenteditable="true"]')) return;
      if ((!timerActive && !isTrainingMode) || awaitingStart || awaitingEyeSwitch) return;
      if (activeEye === 'COMPLETED' && !isTrainingMode) return;
      if (mode === 'HOTV') {
        const key = e.key.toUpperCase();
        if (HOTV_LETTERS.includes(key as any)) {
          e.preventDefault();
          handleLetterResponse(key);
        }
        return;
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleResponse(0);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        handleResponse(90);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleResponse(180);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        handleResponse(270);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    activeEye,
    isTrainingMode,
    timerActive,
    mode,
    orientation,
    targetLetter,
    wrongCount,
    correctCount,
    stepIndex,
    clinicalFullscreen,
    awaitingStart,
    awaitingEyeSwitch,
  ]);

  const currentStep = SNELLEN_LADDER[stepIndex];
  const renderedSizePx = getOptotypePixelSize(currentStep, calibration.pxPerMM, calibration.testingDistanceMeters ?? 2.0);

  const eyeLabel = activeEye === 'OD' ? 'العين اليمنى · OD' : activeEye === 'OS' ? 'العين اليسرى · OS' : 'اكتمل';

  const cycleSwipeLetter = (direction: 1 | -1) => {
    const index = HOTV_LETTERS.indexOf(swipeLetter as (typeof HOTV_LETTERS)[number]);
    const nextIndex = (index + direction + HOTV_LETTERS.length) % HOTV_LETTERS.length;
    setSwipeLetter(HOTV_LETTERS[nextIndex]);
    setSwipeArmed(true);
    playTone(659.3, 0.04, 0.018);
    navigator.vibrate?.(10);
  };

  /**
   * Pointer events (not touch-only) so the fullscreen stage responds to a
   * mouse, a pen and a finger identically — a nurse on a laptop must be able
   * to answer with a click, not only on a touchscreen.
   */
  const handleStagePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!event.isPrimary) return;
    pointerStartRef.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
  };

  const handleStagePointerCancel = () => {
    pointerStartRef.current = null;
  };

  const handleStagePointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    const start = pointerStartRef.current;
    if (!start || event.pointerId !== start.id) return;
    pointerStartRef.current = null;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);

    // A tap (not a swipe) is a direct response: the examiner touches the side
    // of the stage where the E opens, or the horizontal quarter that matches
    // the HOTV letter. This keeps the fullscreen field free of any written
    // instructions while still giving a fast, one-tap clinical response.
    if (Math.max(absX, absY) < 30) {
      if (!clinicalFullscreen) return;
      const rect = event.currentTarget.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      if (mode === 'HOTV') {
        const relativeX = (event.clientX - rect.left) / rect.width;
        const index = Math.min(HOTV_LETTERS.length - 1, Math.max(0, Math.floor(relativeX * HOTV_LETTERS.length)));
        handleLetterResponse(HOTV_LETTERS[index]);
        return;
      }
      const offsetX = event.clientX - (rect.left + rect.width / 2);
      const offsetY = event.clientY - (rect.top + rect.height / 2);
      if (Math.abs(offsetX) > Math.abs(offsetY)) {
        handleResponse(offsetX > 0 ? 0 : 180);
      } else {
        handleResponse(offsetY > 0 ? 90 : 270);
      }
      return;
    }

    if (mode === 'TUMBLING_E') {
      const angle = absX > absY ? (dx > 0 ? 0 : 180) : (dy > 0 ? 90 : 270);
      handleResponse(angle);
      return;
    }

    // HOTV: horizontal swipes arm the next letter, upward swipe confirms it.
    if (absX > absY) {
      cycleSwipeLetter(dx > 0 ? 1 : -1);
      return;
    }
    if (dy < 0 && swipeArmed) {
      handleLetterResponse(swipeLetter);
      setSwipeArmed(false);
      return;
    }
    setSwipeArmed(false);
  };

  return (
    <div className={`who-eyes-step2 min-h-screen bg-neutral-950 text-white flex flex-col${clinicalFullscreen ? ' is-clinical-fullscreen' : ''}`}>
      {/* Top bar */}
      {!clinicalFullscreen && (
      <header className="acuity-header flex items-center justify-between px-4 py-3 border-b border-white/10">
        <div className="flex items-center gap-3">
          <span className="pill flex items-center gap-1.5 bg-white/10 px-3 py-1.5 rounded-full text-sm font-semibold">
            <Eye size={14} /> {eyeLabel}
          </span>
          <span className="progress-pill bg-white/5 px-3 py-1.5 rounded-full text-xs">
            خطوة {Math.min(stepIndex + 1, SNELLEN_LADDER.length)} / {SNELLEN_LADDER.length}
          </span>
        </div>
        <div className="flex items-center gap-2">
          {/* Mandatory 2-minute accommodative washout; non-blocking helper for the nursing team. */}
          <WashoutTimer variant="dark" />
          <button
            type="button"
            onClick={() => onChartModeChange(mode === 'TUMBLING_E' ? 'HOTV' : 'TUMBLING_E')}
            disabled={smartExaminerLocked}
            className="px-3 py-1.5 rounded-full bg-white/10 text-xs font-bold disabled:opacity-40"
          >
            {mode === 'TUMBLING_E' ? 'حرف E' : 'أحرف HOTV'}
          </button>
          <button
            type="button"
            onClick={() => setClinicalFullscreen((value) => !value)}
            className="acuity-fullscreen-toggle"
            aria-pressed={clinicalFullscreen}
          >
            <Maximize2 size={15} aria-hidden="true" />
            <span>ملء الشاشة</span>
          </button>
        </div>
      </header>
      )}

      {/* Non-blocking calibration advisory (WHO 2025: optotype size needs a calibrated screen). */}
      {!clinicalFullscreen && !calibration.isCalibrated && (
        <div className="acuity-calibration-badge" role="status" aria-live="polite">
          <AlertTriangle size={13} aria-hidden="true" />
          <span>⚠️ يُنصح بمعايرة شاشة هذا الهاتف من لوحة المشرف لدقة مقاس الحروف.</span>
        </div>
      )}
      {/* Setup / Completed */}
      {activeEye === 'COMPLETED' ? (
        <div className="flex-1 grid place-items-center text-center p-8">
          <div>
            <h2 className="text-2xl font-extrabold">اكتمل فحص العينين</h2>
            <p className="mt-2 text-sm text-white/60">اليمنى OD: {smartOd || '—'} · اليسرى OS: {smartOs || '—'}</p>
            <p className="mt-1 text-xs text-white/45">فُحصت كل عين على حدة بالترتيب: OD ثم OS.</p>
            <button
              type="button"
              onClick={onProceedToBiometry}
              style={{ color: '#000', backgroundColor: '#fff' }}
              className="mt-6 px-4 py-2 rounded-lg font-bold"
            >
              الانتقال إلى فحص العين
            </button>
          </div>
        </div>
      ) : awaitingStart ? (
        /* -------- Examiner-gated start card (no timer runs yet) -------- */
        <div className="acuity-start-gate flex-1 grid place-items-center p-6">
          <div className="acuity-start-card">
            <span className="acuity-start-card__icon" aria-hidden="true">
              <Eye size={30} />
            </span>
            <span className="acuity-eye-step">العين 1 من 2 · OD</span>
            <h2 className="acuity-start-card__title">👁️ ابدأ فحص العين اليمنى OD</h2>
            <ul className="acuity-start-card__list">
              <li>الطفل على بُعد <strong>{(calibration.testingDistanceMeters ?? 2.0).toFixed(1)} متر</strong>، والعين اليسرى مغطاة.</li>
              <li>كل سطر يُقيَّم بـ {CORRECT_TO_PASS_LINE} إجابات صحيحة من {OPTOTYPES_PER_LINE} رموز قبل الانتقال إلى السطر الأصعب.</li>
              <li>المس الشاشة: في وضع E باتجاه الفتحة، وفي وضع HOTV ربع الحرف (H O T V من اليسار).</li>
            </ul>
            <button
              type="button"
              onClick={beginStation}
              className="acuity-start-card__btn"
            >
              ابدأ الآن
            </button>

            <div className="acuity-start-card__examiner-row">
              <label className="acuity-start-card__examiner-field">
                <span>الفاحص في المحطة الرقمية</span>
                <input
                  type="text"
                  value={smartExaminerId}
                  onChange={(event) => setSmartExaminerId(event.target.value)}
                  placeholder="اسم/كود الفاحص"
                  disabled={smartExaminerLocked}
                  autoComplete="off"
                />
              </label>
              {alternateExaminerId && !smartExaminerLocked && (
                <button
                  type="button"
                  onClick={swapToAlternateExaminer}
                  className="acuity-start-card__swap"
                  title="تعمية ثنائية: يسلم الفحص الرقمي إلى الفاحص الثاني"
                >
                  👥 تبديل مع الفاحص الثاني
                </button>
              )}
            </div>
          </div>
        </div>
      ) : awaitingEyeSwitch ? (
        /* -------- Mandatory OD→OS cover switch (no timer, no optotype) -------- */
        <div className="acuity-start-gate flex-1 grid place-items-center p-6">
          <div className="acuity-start-card acuity-switch-card">
            <span className="acuity-start-card__icon" aria-hidden="true">
              <Eye size={30} />
            </span>
            <span className="acuity-eye-step">العين 2 من 2 · OS</span>
            <h2 className="acuity-start-card__title">انتقل إلى العين اليسرى OS</h2>
            <p className="acuity-switch-result">
              نتيجة العين اليمنى OD: <strong>{smartOd || '—'}</strong>
            </p>
            <ul className="acuity-start-card__list">
              <li>غطِّ العين اليمنى بالكامل، ولا ترفع الغطاء أثناء فحص العين اليسرى.</li>
              <li>تأكد أن العين اليسرى مفتوحة ومواجهة للشاشة على بُعد <strong>{(calibration.testingDistanceMeters ?? 2.0).toFixed(1)} متر</strong>.</li>
              <li>سيبدأ فحص OS من السطر الأول، ويُسجَّل آخر سطر يجتازه الطفل فعلياً.</li>
            </ul>
            <button
              type="button"
              onClick={beginSecondEye}
              className="acuity-start-card__btn"
            >
              ابدأ فحص العين اليسرى
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Center Stage */}
          <main className="acuity-main flex-1 grid place-items-center bg-white">
            <div
              className={`optotype-stage acuity-stage ${feedbackEffect ? 'is-' + feedbackEffect : ''}`}
              onPointerDown={handleStagePointerDown}
              onPointerUp={handleStagePointerUp}
              onPointerCancel={handleStagePointerCancel}
            >
              {!clinicalFullscreen && (
              <div className="acuity-stage-hud">
                <span className="acuity-hud-eye"><Eye size={13} aria-hidden="true" /> {eyeLabel}</span>
                <span
                  className="acuity-progress-dots"
                  aria-label={`تقدم القياس ${stepIndex + 1} من ${SNELLEN_LADDER.length}`}
                >
                  {SNELLEN_LADDER.map((step, index) => (
                    <i
                      key={step.snellen}
                      className={index < stepIndex ? 'is-done' : index === stepIndex ? 'is-current' : ''}
                    />
                  ))}
                </span>
                <span className="acuity-hud-mode">
                  السطر {stepIndex + 1}/{SNELLEN_LADDER.length} · {correctCount}/{CORRECT_TO_PASS_LINE}
                </span>
              </div>
              )}

              {clinicalFullscreen && (
                <button
                  type="button"
                  className="acuity-fullscreen-exit"
                  onClick={() => setClinicalFullscreen(false)}
                  aria-label="الخروج من ملء الشاشة السريري"
                  onPointerDown={(event) => event.stopPropagation()}
                  onPointerUp={(event) => event.stopPropagation()}
                >
                  <Minimize2 size={18} aria-hidden="true" />
                </button>
              )}

              {clinicalFullscreen && (
                <div className="acuity-eye-badge" role="status" aria-live="polite">
                  <Eye size={15} aria-hidden="true" />
                  <strong>{activeEye === 'OD' ? 'العين اليمنى OD' : 'العين اليسرى OS'}</strong>
                  <span className="acuity-eye-badge__line">
                    السطر {stepIndex + 1}/{SNELLEN_LADDER.length} · {correctCount}/{CORRECT_TO_PASS_LINE}
                  </span>
                </div>
              )}

              <div
                className="optotype-holder"
                style={{ width: renderedSizePx, height: renderedSizePx }}
              >
                {mode === 'HOTV' ? (
                  <span className="hotv-letter" style={{ fontSize: renderedSizePx * 0.9, lineHeight: 1, color: '#000' }}>
                    {targetLetter}
                  </span>
                ) : (
                  <div style={{ width: '100%', height: '100%', transform: `rotate(${orientation}deg)` }}>
                    <svg viewBox="0 0 5 5" className="w-full h-full" aria-label="E">
                      <path d="M0,0 H5 V1 H1 V2 H4 V3 H1 V4 H5 V5 H0 Z" fill="#000"/>
                    </svg>
                  </div>
                )}
              </div>

              {!clinicalFullscreen && (
              <div className="acuity-stage-foot">
                {mode === 'TUMBLING_E'
                  ? 'اسحب على المسرح باتجاه فتحة E، أو استخدم الأزرار الكبيرة.'
                  : swipeArmed
                    ? `اخترت الحرف ${swipeLetter} — اسحب لأعلى للتأكيد، أو المس الزر مباشرة.`
                    : 'اسحب يميناً/يساراً لاختيار الحرف ثم لأعلى للتأكيد، أو المس الحرف المطابق.'}
              </div>
              )}
            </div>
          </main>

          {/* Bottom Pad */}
          {!clinicalFullscreen && (
          <footer className="acuity-pad p-4 bg-neutral-950">
            <button
              type="button"
              onClick={recordUntestable}
              className="acuity-88-btn"
              title="WHO 2025: طفل غير قابل للفحص = إحالة وجوبية (رمز 88)"
            >
              <AlertTriangle size={17} aria-hidden="true" />
              ⚠️ الطفل غير متعاون (كود 88 — إحالة وجوبية)
            </button>

            <div className="acuity-response-pad">
              {mode === 'HOTV' ? (
                <div className="grid grid-cols-4 gap-3">
                  {HOTV_LETTERS.map(l => (
                    <button
                      key={l}
                      type="button"
                      onClick={() => handleLetterResponse(l)}
                      style={{ color: '#000', fontSize: '2.25rem', lineHeight: 1, fontWeight: 900 }}
                      className="acuity-response-btn h-24 rounded-2xl bg-white font-black active:scale-95"
                      aria-label={`تسجيل الحرف ${l}`}
                    >
                      {l}
                    </button>
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-3">
                  <div />
                  <button type="button" aria-label="أعلى" onClick={() => handleResponse(270)} style={{ color: '#000', fontSize: '2.5rem', lineHeight: 1 }} className="acuity-response-btn h-24 rounded-2xl bg-white">▲</button>
                  <div />
                  <button type="button" aria-label="يسار" onClick={() => handleResponse(180)} style={{ color: '#000', fontSize: '2.5rem', lineHeight: 1 }} className="acuity-response-btn h-24 rounded-2xl bg-white">◀</button>
                  <div className="h-24 grid place-items-center text-white/40 text-xs">اتجاه الفتحة</div>
                  <button type="button" aria-label="يمين" onClick={() => handleResponse(0)} style={{ color: '#000', fontSize: '2.5rem', lineHeight: 1 }} className="acuity-response-btn h-24 rounded-2xl bg-white">▶</button>
                  <div />
                  <button type="button" aria-label="أسفل" onClick={() => handleResponse(90)} style={{ color: '#000', fontSize: '2.5rem', lineHeight: 1 }} className="acuity-response-btn h-24 rounded-2xl bg-white">▼</button>
                  <div />
                </div>
              )}
            </div>
          </footer>
          )}
        </>
      )}

    </div>
  );
};
