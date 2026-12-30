/**
 * ============================================================
 * Protocol v6.4 — Clinical decision engine (CDSS + blur card)
 * ============================================================
 *
 * The composite model decision is driven by the smart (2 m) acuity, the
 * ocular biometry, the external-eye flags and the WHO pre-screen ONLY.
 * The paper station carries its own independent referral flag and is
 * intentionally excluded so the two methods cannot contaminate each other
 * (`AlBasar_Composite_Refer_6_12` vs `Snellen6m_Refer_6_12`).
 *
 * Frozen rules (AGENTS.md Law 5, imported from `constants/protocolV64.ts`):
 *  - Standard referral: worst smart LogMAR STRICTLY > 0.30 (6/12 = PASS),
 *    IOD >= 0.20, non-urgent external-eye review flag, or known diabetes.
 *  - Urgent red flags: worst >= 0.80 (<= 6/36), Hirschberg >= 1.0 mm,
 *    MRD1 < 2.5 mm, corneal haziness, severe eye pain/itch, or WHO code 88.
 *  - `Local_Asthenopia_Score` is an EXPLORATORY review flag only: it never
 *    enters `Smart_Acuity_Refer_6_12` nor the standard clinical referral.
 *  - Parent-facing urgent wording never promises "48 hours" (Gate 4 pending).
 */

import {
  ASTHENOPIA_GTE,
  EXTERNAL_EYE_REVIEW_FLAGS,
  EXTERNAL_EYE_URGENT_FLAGS,
  IOD_GTE,
  PTOSIS_MRD1_LT,
  STRABISMUS_MM_GTE,
  URGENT_LOGMAR_GTE,
  URGENT_REVIEW_WORDING_AR,
  WHO_6_12_FAIL_GT,
  WHO_UNTESTABLE_CODE,
  canonicalizeExternalEyeFlag,
} from '../constants/protocolV64';
import {
  UNTTESTABLE_LOGMAR,
  isValidLogmar,
  snellenToLogmar,
} from './acuityMath';

/** Extra WHO 2025 / AAPOS inputs that complete the triage verdict. */
export interface ClinicalDecisionContext {
  /** Paper-station (6 m) acuity for the right eye. */
  paperOd?: string;
  /** Paper-station (6 m) acuity for the left eye. */
  paperOs?: string;
  /** Step 3 external-eye flags (official v6.4 ids; legacy ids are tolerated). */
  externalEyeFindings?: string[];
  /** WHO 2025 pre-screen answers (history flags, never diagnoses). */
  whoPreScreen?: {
    diabetes?: string;
    eyePainOrSevereItch?: string;
    childAssent?: string;
  } | null;
}

export type ClinicalUrgency = 'MODEL_NO_FLAG' | 'MODEL_REVIEW' | 'MODEL_PRIORITY';

export interface ClinicalDecision {
  urgency: ClinicalUrgency;
  categoryAr: string;
  categoryEn: string;
  detailsAr: string;
  referralCode: number;
}

const canonicalFindings = (findings: string[] | undefined): string[] =>
  (findings ?? []).map(canonicalizeExternalEyeFlag);

/** True when the worst smart LogMAR reaches the urgent red-flag tier. */
export const isUrgentLogmar = (worstLog: number | null): boolean =>
  worstLog !== null && worstLog >= URGENT_LOGMAR_GTE;

/** True when the worst smart LogMAR fails the WHO 6/12 tier STRICTLY. */
export const isReferLogmarStrict = (worstLog: number | null): boolean =>
  worstLog !== null && worstLog > WHO_6_12_FAIL_GT;

/**
 * `Blur_Card_Tier` (0–3) per Protocol v6.4 / AGENTS.md Law 5:
 *  - 0 = none (all checks pass),
 *  - 1 = mild (6/18-band failure, IOD >= 0.20, or a non-urgent review flag,
 *    including the exploratory asthenopia >= 3/5 review flag),
 *  - 2 = moderate (6/24),
 *  - 3 = severe / urgent red flag (<= 6/36 i.e. >= 0.80 LogMAR, corneal
 *    haziness, diabetes, severe eye pain/itch, strabismus >= 1.0 mm,
 *    ptosis MRD1 < 2.5 mm, or untestable code 88).
 */
export function computeBlurCardTier(input: {
  /** Worse-eye smart LogMAR (`null` when both eyes are 88/invalid). */
  worstLogmar: number | null;
  /** Inter-ocular difference in LogMAR (`null` when not computable). */
  iod?: number | null;
  /** True when either smart eye recorded the WHO untestable code (88). */
  untestable?: boolean;
  externalEyeFindings?: string[];
  /** WHO pre-screen: known diabetes. */
  diabetes?: boolean;
  /** WHO pre-screen: acute eye pain or severe itching. */
  eyePainOrSevereItch?: boolean;
  hirschbergMM?: number | null;
  mrd1MM?: number | null;
  /** Exploratory local asthenopia score (0–5). */
  asthenopiaScore?: number;
}): 0 | 1 | 2 | 3 {
  const findings = canonicalFindings(input.externalEyeFindings);

  // ---- Tier 3: severe / urgent red flags ----
  const strabismus =
    typeof input.hirschbergMM === 'number' &&
    Number.isFinite(input.hirschbergMM) &&
    input.hirschbergMM >= STRABISMUS_MM_GTE;
  const ptosis =
    typeof input.mrd1MM === 'number' &&
    Number.isFinite(input.mrd1MM) &&
    input.mrd1MM < PTOSIS_MRD1_LT;
  if (
    input.untestable ||
    isUrgentLogmar(input.worstLogmar) ||
    findings.includes('EXT_CORNEAL_HAZINESS') ||
    findings.includes('LEUKOCORIA') ||
    findings.includes('ANISOCORIA') ||
    findings.includes('EYE_MISALIGNMENT') ||
    input.diabetes === true ||
    input.eyePainOrSevereItch === true ||
    strabismus ||
    ptosis
  ) {
    return 3;
  }

  // ---- Tier 2: moderate (6/24 band) ----
  if (input.worstLogmar !== null && input.worstLogmar >= 0.60) return 2;

  // ---- Tier 1: mild (6/18 band, IOD, or a non-urgent review flag) ----
  const iodFlag =
    typeof input.iod === 'number' &&
    Number.isFinite(input.iod) &&
    input.iod >= IOD_GTE;
  const reviewFlag = findings.some((flag) =>
    (EXTERNAL_EYE_REVIEW_FLAGS as readonly string[]).includes(flag));
  const asthenopiaReview =
    typeof input.asthenopiaScore === 'number' &&
    Number.isFinite(input.asthenopiaScore) &&
    input.asthenopiaScore >= ASTHENOPIA_GTE;
  if (isReferLogmarStrict(input.worstLogmar) || iodFlag || reviewFlag || asthenopiaReview) {
    return 1;
  }

  return 0;
}

/**
 * Apply the application's configured screening flags. These labels are not
 * clinical diagnoses, but they encode the WHO 2025 / AAPOS referral tiers
 * used by the study. `context` carries the paper-station acuity, the Step 3
 * external-eye findings and the WHO pre-screen answers so App.tsx (record
 * commit) and the Step 4 CDSS panel always render the exact same verdict.
 *
 * The `asthenopiaScore` parameter is accepted for signature compatibility and
 * is deliberately NOT part of the referral verdict (exploratory flag only).
 */
export function classifyClinicalDecision(
  odSnellen: string,
  osSnellen: string,
  hirschbergMM: number | null,
  mrd1MM: number | null,
  _asthenopiaScore: number,
  context: ClinicalDecisionContext = {},
): ClinicalDecision {
  const smartLabels = [odSnellen, osSnellen];
  const untestable = smartLabels.some((label) => snellenToLogmar(label) === WHO_UNTESTABLE_CODE);
  const odLog = snellenToLogmar(odSnellen);
  const osLog = snellenToLogmar(osSnellen);
  const validLogs = [odLog, osLog].filter((value): value is number => isValidLogmar(value));
  const worstLog = validLogs.length > 0 ? Math.max(...validLogs) : null;
  // Inter-ocular difference is undefined when either eye is untestable/invalid.
  const iod = isValidLogmar(odLog) && isValidLogmar(osLog) ? Math.abs(odLog - osLog) : null;

  const hasStrabismus =
    typeof hirschbergMM === 'number' && Number.isFinite(hirschbergMM) && hirschbergMM >= STRABISMUS_MM_GTE;
  const hasPtosis =
    typeof mrd1MM === 'number' && Number.isFinite(mrd1MM) && mrd1MM < PTOSIS_MRD1_LT;

  const findings = canonicalFindings(context.externalEyeFindings);
  const urgentFlags = findings.filter((flag) =>
    (EXTERNAL_EYE_URGENT_FLAGS as readonly string[]).includes(flag) ||
    flag === 'LEUKOCORIA' || flag === 'ANISOCORIA' || flag === 'EYE_MISALIGNMENT');
  const reviewFlags = findings.filter((flag) =>
    (EXTERNAL_EYE_REVIEW_FLAGS as readonly string[]).includes(flag));

  const eyePain = context.whoPreScreen?.eyePainOrSevereItch === 'YES';
  const diabetes = context.whoPreScreen?.diabetes === 'YES';

  const urgentReasons: string[] = [];
  if (untestable) urgentReasons.push('رمز 88 (غير قابل للفحص الميداني) في المحطة الرقمية');
  if (hasStrabismus) urgentReasons.push('عدم تماثل انعكاس قرني ≥ 1.0 مم');
  if (hasPtosis) urgentReasons.push('MRD₁ أقل من 2.5 مم');
  // The WHO-88 sentinel is not a real acuity value — never print it as a
  // numeric LogMAR; the code-88 reason above already states the finding.
  if (!untestable && isUrgentLogmar(worstLog)) {
    urgentReasons.push(`أسوأ حدة بصر ${worstLog?.toFixed(2)} LogMAR (≤ 6/36)`);
  }
  if (urgentFlags.length > 0) urgentReasons.push(`علامات فحص خارجي: ${urgentFlags.join('، ')}`);
  if (eyePain) urgentReasons.push('ألم أو حكة شديدة في العين');

  if (urgentReasons.length > 0) {
    return {
      urgency: 'MODEL_PRIORITY',
      categoryAr: `إحالة عاجلة — ${URGENT_REVIEW_WORDING_AR}`,
      categoryEn: 'Urgent referral - priority review as soon as possible',
      detailsAr: `أسباب الإحالة العاجلة: ${urgentReasons.join('؛ ')}. تُمنح الحالة ${URGENT_REVIEW_WORDING_AR} لمراجعة طبيب العيون.`,
      referralCode: 1,
    };
  }

  const reviewReasons: string[] = [];
  if (!untestable && isReferLogmarStrict(worstLog)) {
    reviewReasons.push(`أسوأ حدة بصر ${worstLog?.toFixed(2)} LogMAR (أقل من 6/12)`);
  }
  if (iod !== null && iod >= IOD_GTE) reviewReasons.push(`فرق العينين ${iod.toFixed(2)} LogMAR`);
  if (reviewFlags.length > 0) reviewReasons.push(`علامات فحص خارجي: ${reviewFlags.join('، ')}`);
  if (diabetes) reviewReasons.push('سكري معروف لدى الطفل');

  if (reviewReasons.length > 0) {
    return {
      urgency: 'MODEL_REVIEW',
      categoryAr: 'إحالة — مراجعة المركز الصحي خلال أسبوعين',
      categoryEn: 'Standard referral - PHCC review within two weeks',
      detailsAr: `أسباب المراجعة: ${reviewReasons.join('؛ ')}. تُحال الحالة إلى مركز الصحة الأولية خلال أسبوعين وفق WHO 2025.`,
      referralCode: 1,
    };
  }

  return {
    urgency: 'MODEL_NO_FLAG',
    categoryAr: 'لم تظهر إشارة إحالة وفق حدود النموذج الحالية',
    categoryEn: 'No referral flag under the current model rules',
    detailsAr: `نتائج السلم المسجلة: OD ${odSnellen} وOS ${osSnellen}. غياب إشارة النموذج لا يستبعد مشكلة بصرية ولا يغني عن التقييم السريري عند وجود أعراض أو مخاوف.`,
    referralCode: 0,
  };
}

/** Re-exported for consumers that reason about the sentinel directly. */
export { UNTTESTABLE_LOGMAR };
