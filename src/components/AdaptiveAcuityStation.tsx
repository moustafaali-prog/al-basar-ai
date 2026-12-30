import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Eye,
  EyeOff,
  Minimize2,
  RotateCcw,
  Users,
} from 'lucide-react';
import { CalibrationData } from '../types';
import { SNELLEN_LADDER, UNTESTABLE_ACUITY_LABEL, getOptotypePixelSize } from '../utils/acuityMath';
import { useFeedback } from './FeedbackProvider';

type ChartMode = 'HOTV' | 'TUMBLING_E';

/**
 * Singleton AudioContext for iOS Safari compatibility.
 * iOS limits AudioContexts created per user interaction, so we reuse one.
 */
let audioContextSingleton: AudioContext | null = null;
const getAudioContext = (): AudioContext | null => {
  if (!audioContextSingleton) {
    try {
      audioContextSingleton = new (window.AudioContext || (window as any).webkitAudioContext)();
    } catch {
      return null;
    }
  }
  if (audioContextSingleton.state === 'suspended') {
    audioContextSingleton.resume();
  }
  return audioContextSingleton;
};

const playTone = (frequency: number, duration = 0.08, volume = 0.03) => {
  try {
    const context = getAudioContext();
    if (!context) return;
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
    oscillator.onended = () => {
      // Don't close singleton context; reuse it
    };
  } catch {}
};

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
  chartMode: ChartMode;
  onChartModeChange: (mode: ChartMode) => void;
  /** Lets the shell hide the global mobile footer while Step 2 owns the screen. */
  onActiveTestingChange?: (isTesting: boolean) => void;
}

const HOTV_LETTERS = ['H', 'O', 'T', 'V'] as const;

/**
 * Per-eye line criterion: the child reads up to four optotypes on the current
 * line; three correct answers pass the line, two wrong answers fail it.
 * Every line from 6/60 upwards is presented in order, so the recorded acuity
 * is the last line that was actually completed — not a skipped fast-track
 * approximation. Four-alternative guessing passes a line by chance only ~5%.
 */
/** Pleasant high confirmation chime for every recorded response. */
const playResponseChime = () => playTone(1046.5, 0.07, 0.03);

/** Distinct two-note chime when an eye is completed. */
const playEyeCompletedChime = () => {
  playTone(784, 0.1, 0.035);
  window.setTimeout(() => playTone(1174.7, 0.16, 0.04), 115);
};

/** History record for 1-step undo. */
interface HistoryRecord {
  stepIndex: number;
  correctCount: number;
  wrongCount: number;
  orientation: number;
  targetLetter: string;
}

const HISTORY_MAX_DEPTH = 5;

/** Per-eye line criterion: the child reads up to four optotypes on the current
 * line; three correct answers pass the line, two wrong answers fail it.
 * Every line from 6/60 upwards is presented in order, so the recorded acuity
 * is the last line that was actually completed — not a skipped fast-track
 * approximation. Four-alternative guessing passes a line by chance only ~5%.
 */
const CORRECT_TO_PASS_LINE = 3;
const WRONG_TO_FAIL_LINE = 2;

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
  chartMode,
  onActiveTestingChange,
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
  /** A deliberate pause keeps the current line/counts and freezes the clock. */
  const [isPaused, setIsPaused] = useState<boolean>(false);
  /**
   * Bounded multi-step history. Every completed trial stores its exact
   * pre-answer snapshot so Undo can reverse wrong answers, correct answers and
   * line transitions without ever restarting the eye.
   */
  const [historyStack, setHistoryStack] = useState<HistoryRecord[]>([]);
  /** The station starts idle so no optotype or clock appears before the examiner is ready. */
  const [awaitingStart, setAwaitingStart] = useState<boolean>(
    () => !smartOd && !smartOs && !smartExaminerLocked,
  );
  /** Only this state is the true clinical cockpit; pause/start/switch gates are not. */
  const isActivelyTesting =
    !awaitingStart
    && !awaitingEyeSwitch
    && !isPaused
    && activeEye !== 'COMPLETED';

  /**
   * The shell keeps its mobile footer hidden for the whole OD/OS sequence —
   * not just while the first eye is live. This prevents the bar from popping
   * back over the OS response deck and keeps desktop navigation untouched.
   */
  useEffect(() => {
    onActiveTestingChange?.(activeEye !== 'COMPLETED');
    return () => onActiveTestingChange?.(false);
  }, [activeEye, onActiveTestingChange]);
  
  const [swipeLetter, setSwipeLetter] = useState<string>('H');
  const [swipeArmed, setSwipeArmed] = useState<boolean>(false);
  const mode = chartMode;
  const timerStartRef = useRef<number>(0);
  const pointerStartRef = useRef<{ id: number; x: number; y: number } | null>(null);
  const pendingUndoRef = useRef(false);

  useEffect(() => {
    if (!isActivelyTesting) return;
    const previousOverflow = document.body.style.overflow;
    const previousOverscroll = document.body.style.overscrollBehavior;
    const previousScrollX = window.scrollX;
    const previousScrollY = window.scrollY;
    document.body.style.overflow = 'hidden';
    document.body.style.overscrollBehavior = 'none';
    // Start the cockpit at the visual top. Without this the fixed overlay can
    // inherit a registration-page scroll offset and the first optotype appears
    // with the browser's address-bar state already partially collapsed.
    window.scrollTo(0, 0);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.body.style.overscrollBehavior = previousOverscroll;
      window.scrollTo(previousScrollX, previousScrollY);
    };
  }, [isActivelyTesting]);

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
    setIsPaused(false);
    setHistoryStack([]);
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
  useEffect(() => {
    if (
      !isPaused
      && !smartOd
      && !smartOs
      && !timerActive
      && activeEye !== 'COMPLETED'
      && !smartExaminerLocked
    ) {
      // Re-arm the start card whenever the station is (re)entered idle, but
      // never while an examiner-initiated pause is preserving the live line.
      setAwaitingStart(true);
    }
  }, [smartOd, smartOs, timerActive, activeEye, smartExaminerLocked, isPaused]);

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
    setIsPaused(false);
    setHistoryStack([]);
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
    setIsPaused(false);
    setHistoryStack([]);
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
   * Pause is deliberately different from ending the test: the current line,
   * trial counts and elapsed time are retained, but no optotype is shown and
   * the stopwatch stops until the examiner explicitly resumes.
   */
  const pauseActiveTest = () => {
    if (!isActivelyTesting) return;
    setTimerActive(false);
    setIsPaused(true);
    setClinicalFullscreen(false);
  };

  const resumeActiveTest = () => {
    if (!isPaused || activeEye === 'COMPLETED') return;
    setIsPaused(false);
    setClinicalFullscreen(true);
    timerStartRef.current = performance.now() - smartTimeSec * 1000;
    setTimerActive(true);
  };

  /** Complete per-eye line test.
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

    // Save the exact pre-answer state for multi-step undo, including a correct
    // answer or the line-pass transition. A completing answer is intentionally
    // not undoable: it has already recorded the eye's final threshold.
    const currentRecord: HistoryRecord = {
      stepIndex,
      correctCount,
      wrongCount,
      orientation,
      targetLetter,
    };

    const newCorrect = isCorrect ? correctCount + 1 : correctCount;
    const newWrong = isCorrect ? wrongCount : wrongCount + 1;
    const passesLine = isCorrect && newCorrect >= CORRECT_TO_PASS_LINE;
    const failsLine = !isCorrect && newWrong >= WRONG_TO_FAIL_LINE;
    const completesEye =
      failsLine
      || (passesLine && stepIndex >= SNELLEN_LADDER.length - 1);

    if (!completesEye) {
      setHistoryStack((history) => (
        [...history, currentRecord].slice(-HISTORY_MAX_DEPTH)
      ));
    }

    setCorrectCount(newCorrect);
    setWrongCount(newWrong);

    if (isCorrect) {
      if (passesLine) {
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

    if (failsLine) {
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

  /** Undo the last response - used for nurse mis-tap recovery. */
  const undoLastResponse = () => {
    if (pendingUndoRef.current || historyStack.length === 0) return;
    if (activeEye === 'COMPLETED' || awaitingStart || awaitingEyeSwitch) return;

    pendingUndoRef.current = true;
    const lastRecord = historyStack[historyStack.length - 1];

    // Vibrate so a fast nurse gets tactile confirmation of the reversal.
    navigator.vibrate?.([20, 40, 20]);

    // Restore the exact pre-answer snapshot and keep older snapshots available
    // for another Undo tap (bounded by HISTORY_MAX_DEPTH).
    setStepIndex(lastRecord.stepIndex);
    setCorrectCount(lastRecord.correctCount);
    setWrongCount(lastRecord.wrongCount);
    setOrientation(lastRecord.orientation);
    setTargetLetter(lastRecord.targetLetter);
    setFeedbackEffect(null);
    setHistoryStack((history) => history.slice(0, -1));

    notify('تم إلغاء الإجابة الأخيرة', 'info');

    // Reset flag after animation
    setTimeout(() => {
      pendingUndoRef.current = false;
    }, 300);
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
      if (e.key === 'Escape' && isActivelyTesting) {
        e.preventDefault();
        pauseActiveTest();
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
    isActivelyTesting,
    awaitingStart,
    awaitingEyeSwitch,
  ]);

  const currentStep = SNELLEN_LADDER[stepIndex];
  const renderedSizePx = getOptotypePixelSize(currentStep, calibration.pxPerMM, calibration.testingDistanceMeters ?? 2.0);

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
    <div
      className={`who-eyes-step2 min-h-screen bg-neutral-950 text-white flex flex-col${isActivelyTesting ? ' is-clinical-testing' : ''}${isActivelyTesting && clinicalFullscreen ? ' is-clinical-fullscreen' : ''}`}
    >
      {/* Clinical cockpit top bar: one compact row, never overlapping the optotype. */}
      {isActivelyTesting && (
        <header className="acuity-clinical-top-bar" aria-label="شريط فحص حدة البصر">
          <div className="acuity-eye-pill">
            <Eye size={14} aria-hidden="true" />
            <span>{activeEye}</span>
          </div>

          <div className="acuity-test-info">
            <span className="acuity-line-pill">{currentStep.snellen}</span>
            <span
              className="acuity-ladder-dots"
              aria-label={`تقدم القياس ${stepIndex + 1} من ${SNELLEN_LADDER.length}`}
            >
              {SNELLEN_LADDER.map((step, index) => (
                <i
                  key={step.snellen}
                  className={index < stepIndex ? 'is-done' : index === stepIndex ? 'is-current' : ''}
                />
              ))}
            </span>
          </div>

          <div
            className="acuity-trial-dots"
            aria-label={`محاولات السطر: ${correctCount} صحيحة، ${wrongCount} خاطئة`}
          >
            {[0, 1, 2].map((index) => (
              <i key={`pass-${index}`} className={index < correctCount ? 'is-pass-dot' : 'is-pending-dot'} />
            ))}
            {[0, 1].map((index) => (
              <i key={`miss-${index}`} className={index < wrongCount ? 'is-wrong-dot' : 'is-pending-dot'} />
            ))}
          </div>

          <div className="acuity-top-actions">
            <button
              type="button"
              onClick={undoLastResponse}
              disabled={historyStack.length === 0 || pendingUndoRef.current}
              className="acuity-top-btn"
              aria-label="إلغاء الإجابة الأخيرة"
              title="إلغاء الإجابة الأخيرة"
            >
              <RotateCcw size={17} aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={recordUntestable}
              className="acuity-88-top-btn acuity-88-icon"
              aria-label="رمز 88 — غير قابل للفحص"
              title="رمز 88 — غير قابل للفحص"
            >
              88
            </button>

            <button
              type="button"
              onClick={pauseActiveTest}
              className="acuity-top-btn"
              aria-label="إيقاف الفحص مؤقتاً"
              title="إيقاف الفحص مؤقتاً"
            >
              <Minimize2 size={17} aria-hidden="true" />
            </button>
          </div>
        </header>
      )}

      {/* Setup / Completed / Paused / Testing states */}
      {activeEye === 'COMPLETED' ? (
        <div className="acuity-complete-card">
          <div className="acuity-start-card">
            <span className="acuity-start-card__icon" aria-hidden="true">
              <Eye size={30} />
            </span>
            <h2 className="acuity-start-card__title">اكتمل فحص العينين</h2>
            <p className="acuity-start-card__meta">OD {smartOd || '—'} · OS {smartOs || '—'}</p>
          </div>
        </div>
      ) : awaitingStart ? (
        /* -------- Examiner-gated start card (no timer runs yet) -------- */
        <div className="acuity-start-gate flex-1 grid place-items-center p-6">
          <div className="acuity-start-card">
            <span className="acuity-start-card__icon" aria-hidden="true">
              <Eye size={30} />
            </span>
            <h2 className="acuity-start-card__title">فحص {activeEye === 'OD' ? 'OD' : 'OS'}</h2>
            <p className="acuity-start-card__meta">
              {(calibration.testingDistanceMeters ?? 2.0).toFixed(1)} م · {mode === 'HOTV' ? 'HOTV' : 'Tumbling E'}
            </p>
            <div className="acuity-start-card__actions">
              <button
                type="button"
                onClick={beginStation}
                className="acuity-start-card__btn"
              >
                ابدأ الفحص
              </button>
              {alternateExaminerId && (
                <button
                  type="button"
                  onClick={swapToAlternateExaminer}
                  className="acuity-start-card__swap"
                  aria-label="تبديل إلى الفاحص الثاني"
                  title="تعمية ثنائية: يسلم الفحص الرقمي إلى الفاحص الثاني"
                >
                  <Users size={17} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        </div>
      ) : awaitingEyeSwitch ? (
        /* -------- Mandatory OD→OS cover switch (no timer, no optotype) -------- */
        <div className="acuity-start-gate flex-1 grid place-items-center p-6">
          <div className="acuity-start-card acuity-switch-card">
            <div
              className="acuity-switch-eyes"
              role="img"
              aria-label="العين اليمنى OD مغطاة، والعين اليسرى OS مفتوحة"
            >
              <span className="acuity-switch-eye is-covered">
                <EyeOff size={23} aria-hidden="true" />
                <small>OD</small>
                <strong>مغطاة</strong>
              </span>
              <span className="acuity-switch-eye is-open">
                <Eye size={23} aria-hidden="true" />
                <small>OS</small>
                <strong>مفتوحة</strong>
              </span>
            </div>
            <h2 className="acuity-start-card__title">انتقل إلى العين اليسرى (OS)</h2>
            <p className="acuity-switch-instruction">
              غطِّ العين اليمنى (OD) واكشف العين اليسرى (OS) قبل بدء الفحص.
            </p>
            <p className="acuity-switch-result">
              {smartOd ? `OD: ${smartOd}` : 'OD غير مسجلة'}
            </p>
            <button
              type="button"
              onClick={beginSecondEye}
              className="acuity-start-card__btn"
            >
              ابدأ الفحص
            </button>
          </div>
        </div>
      ) : isPaused ? (
        /* -------- Paused test: preserve the exact line, counts and clock -------- */
        <div className="acuity-start-gate acuity-pause-gate">
          <div className="acuity-start-card acuity-pause-card">
            <span className="acuity-start-card__icon" aria-hidden="true">
              <Minimize2 size={30} />
            </span>
            <h2 className="acuity-start-card__title">الفحص متوقف مؤقتاً</h2>
            <p className="acuity-start-card__meta">
              {activeEye} · {currentStep.snellen} · {mode === 'HOTV' ? 'HOTV' : 'Tumbling E'}
            </p>
            <button
              type="button"
              onClick={resumeActiveTest}
              className="acuity-start-card__btn"
            >
              استئناف الفحص
            </button>
          </div>
        </div>
      ) : (
        /* ---------- Active Testing Cockpit ---------- */
        <>
          {/* Pure white calibrated stage: no HUD or controls overlap the optotype. */}
          <div className="acuity-stage-viewport">
            <div
              className={`optotype-stage acuity-stage ${feedbackEffect ? 'is-' + feedbackEffect : ''}`}
              onPointerDown={handleStagePointerDown}
              onPointerUp={handleStagePointerUp}
              onPointerCancel={handleStagePointerCancel}
              aria-label={`اختبار حدة البصر ${activeEye} — خط ${currentStep.snellen}`}
            >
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
            </div>
          </div>

          {/* Ergonomic response deck: physically left-to-right regardless of page RTL. */}
          <footer className="acuity-pad shrink-0">
            <div className="acuity-response-pad" dir="ltr">
              {mode === 'HOTV' ? (
                <div className="acuity-hotv-pad" dir="ltr">
                  {HOTV_LETTERS.map((letter) => (
                    <button
                      key={letter}
                      type="button"
                      onClick={() => handleLetterResponse(letter)}
                      className="acuity-response-btn h-20"
                      aria-label={`تسجيل الحرف ${letter}`}
                      dir="ltr"
                    >
                      {letter}
                    </button>
                  ))}
                </div>
              ) : (
                <div className="acuity-dpad" dir="ltr">
                  <span aria-hidden="true" />
                  <button
                    type="button"
                    aria-label="أعلى (270°)"
                    onClick={() => handleResponse(270)}
                    dir="ltr"
                    className="acuity-response-dpad-btn h-16"
                  >
                    <ArrowUp size={30} strokeWidth={2.4} aria-hidden="true" />
                  </button>
                  <span aria-hidden="true" />
                  <button
                    type="button"
                    aria-label="يسار (180°)"
                    onClick={() => handleResponse(180)}
                    dir="ltr"
                    className="acuity-response-dpad-btn h-16"
                  >
                    <ArrowLeft size={30} strokeWidth={2.4} aria-hidden="true" />
                  </button>
                  <span className="acuity-dpad-center" aria-hidden="true">E</span>
                  <button
                    type="button"
                    aria-label="يمين (0°)"
                    onClick={() => handleResponse(0)}
                    dir="ltr"
                    className="acuity-response-dpad-btn h-16"
                  >
                    <ArrowRight size={30} strokeWidth={2.4} aria-hidden="true" />
                  </button>
                  <span aria-hidden="true" />
                  <button
                    type="button"
                    aria-label="أسفل (90°)"
                    onClick={() => handleResponse(90)}
                    dir="ltr"
                    className="acuity-response-dpad-btn h-16"
                  >
                    <ArrowDown size={30} strokeWidth={2.4} aria-hidden="true" />
                  </button>
                  <span aria-hidden="true" />
                </div>
              )}
            </div>
          </footer>
        </>
      )}

    </div>
  );
};
