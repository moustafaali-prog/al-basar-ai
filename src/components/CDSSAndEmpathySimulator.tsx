import React, { useRef, useEffect, useCallback, useMemo } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Download,
  Eye,
  Share2,
  ShieldCheck,
} from 'lucide-react';
import {
  UNTTESTABLE_LOGMAR,
  classifyClinicalDecision,
  isValidLogmar,
  snellenToLogmar,
  worseEyeLogMAR,
} from '../utils/acuityMath';
import { computeBlurCardTier } from '../utils/clinicalDecision';
import { URGENT_REVIEW_WORDING_AR } from '../constants/protocolV64';
import { WHOPreScreenDraft } from '../types';

interface CDSSProps {
  childId: string;
  examinerId: string;
  parentalConsent: number;
  schoolName: string;
  schoolSector: string;
  gradeLevel: number;
  ageYears: number;
  gender: string;
  wearsGlasses: number;
  crossoverSequence: string;
  paperOd: string;
  paperOs: string;
  paperTimeSec: number;
  smartOd: string;
  smartOs: string;
  smartTimeSec: number;
  hirschbergMM: number;
  mrd1MM: number;
  hirschbergRecorded: boolean;
  mrd1Recorded: boolean;
  triageOcularFlag: number;
  asthenopiaScore: number;
  referralPHCC: string;
  /** WHO/AAPOS external-eye red flags recorded in Step 3. */
  externalEyeFindings: string[];
  /** WHO 2025 pre-screen answers recorded in Step 1. */
  whoPreScreen: WHOPreScreenDraft;
  /** Compressed diagnostic-clarity photo of the eyes (data URL), when captured. */
  eyePhotoDataUrl?: string;
  /** IRB Option A: `0` = flash-photo consent refused (camera skipped, biometry null). */
  consentFlashPhoto?: 0 | 1;
  onProceedToDatabase: () => void;
}

type VerdictTone = 'pass' | 'warn' | 'urgent' | 'pending';

/** Canvas 2D exposes `direction` at runtime but the TS DOM lib does not declare it. */
type RtlCanvasContext = CanvasRenderingContext2D & { direction: 'ltr' | 'rtl' | 'inherit' };

const BLACKBOARD_WIDTH = 1200;
const BLACKBOARD_HEIGHT = 480;
const ARABIC_FONT = '"Cairo", "Noto Kufi Arabic", system-ui, -apple-system, "Segoe UI", sans-serif';

const NURSING_INSTRUCTIONS: Record<VerdictTone, string[]> = {
  pass: [
    'طمئن ولي الأمر أن الفحص الأولي لم يُظهر إشارة إحالة.',
    'شجّع على إعادة الفحص سنوياً، والرجوع فوراً عند أي شكوى في الرؤية.',
    'سلّم بطاقة ولي الأمر عند الطلب، ووثّق أن النتيجة أُبلغت.',
  ],
  warn: [
    'أبلغ ولي الأمر أن الطفل يحتاج مراجعة مركز الصحة الأولية خلال أسبوعين.',
    'سلّمه بطاقة ولي الأمر مع اسم المركز ورقم التواصل.',
    'ذكّره بإحضار النظارة الطبية إن كان يستخدمها.',
    'سجّل موعد المراجعة في متابعة السجل.',
  ],
  urgent: [
    `أبلغ ولي الأمر أن الحالة أُعطيت ${URGENT_REVIEW_WORDING_AR} لمراجعة طبيب العيون.`,
    'تأكد من وجود مرافق ووسيلة نقل مناسبة.',
    'سلّم بطاقة ولي الأمر ورقم المركز الصحي أو المستشفى.',
    'أبلغ مشرف الصحة المدرسية بالحالة قبل نهاية اليوم.',
  ],
  pending: [
    'أكمل فحص العينين وقياسات العين قبل تسليم أي إرشادات لولي الأمر.',
    'لا تُبلغ نتيجة غير مكتملة أو مؤقتة.',
  ],
};

const VERDICT_COPY: Record<VerdictTone, { title: string; subtitle: string; icon: typeof CheckCircle2 }> = {
  pass: {
    title: 'سليم',
    subtitle: 'لا توجد إشارة إحالة في الفحص الأولي',
    icon: CheckCircle2,
  },
  warn: {
    title: 'مراجعة المركز الصحي',
    subtitle: 'مراجعة خلال أسبوعين',
    icon: AlertTriangle,
  },
  urgent: {
    title: 'إحالة عاجلة — مقترح محلي',
    subtitle: 'أولوية مراجعة عاجلة',
    icon: AlertOctagon,
  },
  pending: {
    title: 'غير مكتمل',
    subtitle: 'أكمل خطوات الفحص لعرض التوصية',
    icon: AlertTriangle,
  },
};

/** Human-readable time-frame that is printed on the parent card. */
const VERDICT_TIMEFRAME: Record<VerdictTone, string> = {
  pass: 'فحص أولي سليم — لا توجد إحالة مطلوبة',
  warn: 'مراجعة خلال أسبوعين',
  urgent: URGENT_REVIEW_WORDING_AR,
  pending: 'النتيجة غير مكتملة بعد',
};

const resolveTone = (urgency: string): VerdictTone => {
  if (urgency === 'MODEL_NO_FLAG') return 'pass';
  if (urgency === 'MODEL_REVIEW') return 'warn';
  if (urgency === 'MODEL_PRIORITY') return 'urgent';
  return 'pending';
};

const formatArabicDate = (date: Date): string => {
  try {
    return new Intl.DateTimeFormat('ar-IQ', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
};

export const CDSSAndEmpathySimulator: React.FC<CDSSProps> = ({
  childId,
  parentalConsent,
  schoolName,
  schoolSector,
  gradeLevel,
  ageYears,
  gender,
  wearsGlasses,
  paperOd,
  paperOs,
  paperTimeSec,
  smartOd,
  smartOs,
  smartTimeSec,
  hirschbergMM,
  mrd1MM,
  hirschbergRecorded,
  mrd1Recorded,
  triageOcularFlag,
  asthenopiaScore,
  referralPHCC,
  externalEyeFindings,
  whoPreScreen,
  eyePhotoDataUrl,
  consentFlashPhoto = 1,
  onProceedToDatabase,
}) => {
  const blackboardCanvasRef = useRef<HTMLCanvasElement | null>(null);
  /** Fixed at mount so the printed examination date never changes mid-session. */
  const examinationDate = useMemo(() => new Date(), []);

  const isSmartAcuityComplete = Boolean(smartOd.trim() && smartOs.trim());
  const activeOd = smartOd.trim() || 'غير مفحوص';
  const activeOs = smartOs.trim() || 'غير مفحوص';

  const isBiometryComplete = hirschbergRecorded && mrd1Recorded;
  /** With flash-photo consent refused, missing biometry is expected and must not block the record. */
  const biometrySatisfied = consentFlashPhoto === 0 || isBiometryComplete;
  const effectiveHirschberg = consentFlashPhoto === 0 ? null : hirschbergMM;
  const effectiveMrd1 = consentFlashPhoto === 0 ? null : mrd1MM;

  const decision = isSmartAcuityComplete && biometrySatisfied
    ? classifyClinicalDecision(smartOd, smartOs, effectiveHirschberg, effectiveMrd1, asthenopiaScore, {
        paperOd,
        paperOs,
        externalEyeFindings,
        whoPreScreen: {
          diabetes: whoPreScreen.diabetes,
          eyePainOrSevereItch: whoPreScreen.eyePainOrSevereItch,
          childAssent: whoPreScreen.childAssent,
        },
      })
    : {
        urgency: 'PENDING' as const,
        categoryAr: !isSmartAcuityComplete ? 'بانتظار إكمال الفحص الرقمي للعينين' : 'بانتظار توثيق قياسات العين',
        detailsAr: !isSmartAcuityComplete
          ? 'لا يُحسب ملخص الفرز حتى تُسجّل نتيجتا الفحص الرقمي بشكل مستقل.'
          : 'لا يُحسب ملخص الفرز حتى تُوثق قياسات Hirschberg وMRD₁ أو يؤكد الفاحص إدخالهما من قياس فعلي.',
        referralCode: 0,
      };

  const tone = resolveTone(decision.urgency);
  const verdict = VERDICT_COPY[tone];
  const VerdictIcon = verdict.icon;

  const odLog = snellenToLogmar(smartOd) ?? null;
  const osLog = snellenToLogmar(smartOs) ?? null;
  const paperOdLog = snellenToLogmar(paperOd) ?? null;
  const paperOsLog = snellenToLogmar(paperOs) ?? null;
  const validLogs = [odLog, osLog, paperOdLog, paperOsLog].filter(
    (value): value is number => isValidLogmar(value),
  );
  const worstLog = isSmartAcuityComplete && validLogs.length > 0
    ? Math.max(...validLogs)
    : 0;
  const untestable = [smartOd, smartOs, paperOd, paperOs]
    .some((label) => snellenToLogmar(label) === UNTTESTABLE_LOGMAR);
  const smartWorstLog = isValidLogmar(odLog) && isValidLogmar(osLog)
    ? Math.max(odLog, osLog)
    : null;
  const paperWorstLog = isValidLogmar(paperOdLog) && isValidLogmar(paperOsLog)
    ? Math.max(paperOdLog, paperOsLog)
    : null;
  const worstSnellen = untestable
    ? 'غير قابل للقياس الميداني'
    : isSmartAcuityComplete
      ? (smartWorstLog !== null && (paperWorstLog === null || smartWorstLog >= paperWorstLog)
          ? (isValidLogmar(odLog) && isValidLogmar(osLog) && odLog >= osLog ? smartOd : smartOs)
          : (paperWorstLog !== null && isValidLogmar(paperOdLog) && isValidLogmar(paperOsLog) && paperOdLog >= paperOsLog ? paperOd : paperOs))
      : 'بانتظار القياس';

  const drawBlackboard = useCallback(() => {
    const canvas = blackboardCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Arabic shaping / bidi on Android + iOS needs an explicit RTL canvas.
    (ctx as RtlCanvasContext).direction = 'rtl';

    ctx.filter = 'none';
    ctx.fillStyle = '#14532d';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 18;
    ctx.strokeRect(9, 9, canvas.width - 18, canvas.height - 18);

    ctx.textAlign = 'right';
    ctx.textBaseline = 'alphabetic';

    // ---------------- "What the child sees" simulation ----------------
    // The blur emulates the reduced acuity. Code 88 is NOT simulated with an
    // extreme fog: an untestable child gets a clear, printable message.
    if (untestable) {
      ctx.fillStyle = '#fde68a';
      ctx.font = `bold 34px ${ARABIC_FONT}`;
      ctx.fillText('تلميذ غير قابل للقياس الميداني — يلزم تقييم أخصائي عيون', canvas.width - 70, 150);
    } else {
      const blurRadius = Math.min(30, Math.max(0, worstLog * 24)).toFixed(1);
      ctx.filter = `blur(${blurRadius}px)`;
      ctx.fillStyle = '#ffffff';
      ctx.font = `bold 30px ${ARABIC_FONT}`;
      ctx.fillText('بسم الله الرحمن الرحيم', canvas.width - 70, 60);
      ctx.font = `26px ${ARABIC_FONT}`;
      ctx.fillText('درس الرياضيات:  ٣٥ + ١٥ = ٥٠', canvas.width - 70, 112);
      ctx.font = `23px ${ARABIC_FONT}`;
      ctx.fillText('قال المعلم: العلم نورٌ يضيء طريق المستقبل', canvas.width - 70, 162);
      ctx.filter = 'none';
    }

    // ---------------- Crisp parent-card information ----------------
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.28)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(48, 208);
    ctx.lineTo(canvas.width - 48, 208);
    ctx.stroke();

    const right = canvas.width - 70;
    const verdictColor = tone === 'urgent'
      ? '#fecaca'
      : tone === 'warn'
        ? '#fde68a'
        : tone === 'pass'
          ? '#bbf7d0'
          : '#e2e8f0';

    ctx.fillStyle = '#fef08a';
    ctx.font = `bold 27px ${ARABIC_FONT}`;
    ctx.fillText(`بطاقة ولي الأمر · كود التلميذ: ${childId || 'BAB-###'}`, right, 252);

    ctx.fillStyle = '#e2e8f0';
    ctx.font = `22px ${ARABIC_FONT}`;
    ctx.fillText(`المدرسة: ${schoolName || 'غير محددة'}`, right, 294);
    ctx.fillText(`تاريخ الفحص: ${formatArabicDate(examinationDate)}`, right, 330);

    ctx.fillStyle = verdictColor;
    ctx.font = `bold 28px ${ARABIC_FONT}`;
    ctx.fillText(`النتيجة: ${verdict.title} — ${VERDICT_TIMEFRAME[tone]}`, right, 378);

    ctx.fillStyle = '#bbf7d0';
    ctx.font = `21px ${ARABIC_FONT}`;
    ctx.fillText(`المركز الصحي للإحالة: ${referralPHCC || 'غير محددة'}`, right, 418);
    ctx.fillText(`أسوأ حدة بصر مسجلة: ${worstSnellen}`, right, 452);
  }, [
    childId,
    examinationDate,
    referralPHCC,
    schoolName,
    tone,
    untestable,
    verdict.title,
    worstLog,
    worstSnellen,
  ]);

  useEffect(() => {
    drawBlackboard();
  }, [drawBlackboard]);

  const downloadParentalCard = () => {
    const canvas = blackboardCanvasRef.current;
    if (!canvas) return;
    const link = document.createElement('a');
    link.download = `AlBasar_ReferralCard_${childId}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  };

  /** Web Share API with a PNG file; any failure (desktop, old WebView) downloads instead. */
  const shareParentalCard = async () => {
    const canvas = blackboardCanvasRef.current;
    if (!canvas) return;
    const fileName = `AlBasar_ReferralCard_${childId}.png`;
    try {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('canvas-to-blob-failed');
      const file = new File([blob], fileName, { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: 'بطاقة ولي الأمر — البصر',
          text: `بطاقة ${recordCode}`,
        });
        return;
      }
      throw new Error('web-share-unsupported');
    } catch {
      downloadParentalCard();
    }
  };

  const recordCode = childId.trim() || 'BAB-###';
  const canCommit = Boolean(paperOd && paperOs && isSmartAcuityComplete && biometrySatisfied);
  const missingRequirements = [
    !paperOd || !paperOs ? 'نتيجة الفحص الورقي للعينين' : '',
    !isSmartAcuityComplete ? 'الفحص الرقمي للعينين' : '',
    !biometrySatisfied ? 'توثيق قياسات العين' : '',
  ].filter(Boolean);

  const worseSmart = worseEyeLogMAR(odLog, osLog);
  const smartUntestable = [smartOd, smartOs].some((label) => snellenToLogmar(label) === UNTTESTABLE_LOGMAR);
  const smartIod = isValidLogmar(odLog) && isValidLogmar(osLog) ? Math.abs(odLog - osLog) : null;
  // Protocol v6.4 blur-card tiers 0–3 (shared engine with the record commit).
  const blurTier = computeBlurCardTier({
    worstLogmar: worseSmart,
    iod: smartIod,
    untestable: smartUntestable,
    externalEyeFindings,
    diabetes: whoPreScreen.diabetes === 'YES',
    eyePainOrSevereItch: whoPreScreen.eyePainOrSevereItch === 'YES',
    hirschbergMM: consentFlashPhoto === 0 ? null : hirschbergMM,
    mrd1MM: consentFlashPhoto === 0 ? null : mrd1MM,
    asthenopiaScore,
  });
  const blurTierLabel = blurTier === 3
    ? 'ضباب شديد / علامة حمراء'
    : blurTier === 2
      ? 'ضباب متوسط'
      : blurTier === 1
        ? 'ضباب خفيف'
        : 'بدون ضباب';

  const verdictLabel = decision.referralCode === 1
    ? 'إحالة · REFER'
    : tone === 'pending'
      ? 'بانتظار · PENDING'
      : 'اجتياز · PASS';

  return (
    <div className="whoeyes-step4" dir="rtl">
      <section className="result-stage">
        <div className={`result-hero result-hero--${tone}`} role="status" aria-live="polite">
          <div className="result-hero__top">
            <span className="result-hero__icon" aria-hidden="true">
              <VerdictIcon size={46} />
            </span>
            <div className="result-hero__copy">
              <span className="result-hero__eyebrow">{verdictLabel}</span>
              <h1>{verdict.title}</h1>
            </div>
          </div>

          <div className="result-hero__eyes">
            <div><small>OD</small><strong>{activeOd}</strong></div>
            <div><small>OS</small><strong>{activeOs}</strong></div>
            <span className={`result-hero__tier is-tier-${blurTier}`} title={blurTierLabel}>
              المستوى {blurTier}
            </span>
          </div>

          <div className="result-hero__meta">
            <span className="pill">{recordCode}</span>
            {referralPHCC && (
              <span className="result-hero__phcc">
                <ShieldCheck size={14} aria-hidden="true" />
                {referralPHCC}
              </span>
            )}
            {!canCommit && (
              <span className="pill pill--warn" title={`أكمل: ${missingRequirements.join('، ')}`}>
                أكمل البيانات
              </span>
            )}
          </div>
        </div>

        {eyePhotoDataUrl && (
          <figure className="result-photo">
            <img src={eyePhotoDataUrl} alt="صورة العينين الملتقطة أثناء الفحص" />
          </figure>
        )}

        <div className="result-board">
          <div className="result-board__head">
            <span><Eye size={17} aria-hidden="true" /> بطاقة السبورة</span>
            <div className="result-board__actions">
              <button
                type="button"
                onClick={downloadParentalCard}
                className="board-action"
                aria-label="حفظ البطاقة"
                title="حفظ البطاقة"
              >
                <Download size={17} aria-hidden="true" />
                <span>حفظ البطاقة</span>
              </button>
              <button
                type="button"
                onClick={() => { void shareParentalCard(); }}
                className="board-action is-primary"
                aria-label="مشاركة البطاقة"
                title="مشاركة"
              >
                <Share2 size={17} aria-hidden="true" />
                <span>مشاركة</span>
              </button>
            </div>
          </div>
          <div className="blackboard-frame">
            <canvas
              ref={blackboardCanvasRef}
              width={BLACKBOARD_WIDTH}
              height={BLACKBOARD_HEIGHT}
              aria-label={`بطاقة السبورة للأم للتلميذ ${recordCode}`}
              role="img"
            />
          </div>
        </div>
      </section>

      <details className="m3-details nursing-accordion">
        <summary>
          <span className="flex items-center gap-2">
            <ClipboardList size={17} aria-hidden="true" />
            إرشادات مختصرة
          </span>
        </summary>
        <div className="details-body">
          <ul>
            {NURSING_INSTRUCTIONS[tone].slice(0, 3).map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
      </details>
    </div>
  );
};
