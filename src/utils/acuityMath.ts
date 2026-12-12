import { AcuityStep, StudentScreeningRecord, DiagnosticKPIs, SUSEvaluationRecord } from '../types';

/**
 * Configured visual-acuity display steps used by this application.
 * The values are geometric targets at a 2.0 m viewing distance, not evidence of
 * device calibration or clinical validation.
 * Physical height at 2.0 meters (2000 mm):
 * h = 2 * d * tan(5' / 2) * 10^(LogMAR)
 * For 6/6 (LogMAR 0.0): 2 * 2000 * tan(0.041667 deg) = 2.9089 mm
 */
export const SNELLEN_LADDER: AcuityStep[] = [
  { snellen: '6/60',  logmar: 1.00, mm: 29.09 },
  { snellen: '6/36',  logmar: 0.80, mm: 18.35 },
  { snellen: '6/24',  logmar: 0.60, mm: 11.58 },
  { snellen: '6/18',  logmar: 0.50, mm: 9.20 },
  { snellen: '6/12',  logmar: 0.30, mm: 5.80 },
  { snellen: '6/9.5', logmar: 0.20, mm: 4.61 },
  { snellen: '6/7.5', logmar: 0.10, mm: 3.66 },
  { snellen: '6/6',   logmar: 0.00, mm: 2.91 },
];

/** WHO (2025) Implementation Handbook: the binary referral cutoff is 6/12 (LogMAR >= 0.30). */
export const REFERRAL_LOGMAR_CUTOFF = 0.30;

/** WHO (2025) code 88 sentinel: untestable child = mandatory referral. */
export const UNTTESTABLE_LOGMAR = 88;
export const UNTESTABLE_ACUITY_LABEL = '88 (غير قابل للفحص - إحالة وجوبية)';

/** Urgent (48 h) acuity threshold: 6/36 => LogMAR >= 0.80. */
export const URGENT_LOGMAR_CUTOFF = 0.80;

/** Inter-ocular difference threshold that triggers a standard referral. */
export const IOD_LOGMAR_THRESHOLD = 0.20;

/** Asthenopia symptom count that triggers a standard referral (WHO 2025). */
export const ASTHENOPIA_REVIEW_THRESHOLD = 3;

/** External-eye red flags that mandate an urgent (48 h) ophthalmology review. */
export const URGENT_EXTERNAL_EYE_FLAGS = [
  'LEUKOCORIA',
  'CORNEAL_HAZINESS',
  'ANISOCORIA',
  'EYE_MISALIGNMENT',
] as const;

/** External-eye findings that mandate a standard (2-week PHCC) referral. */
export const REVIEW_EXTERNAL_EYE_FLAGS = ['SCLERAL_REDNESS'] as const;

export const LOGMAR_MAP: Record<string, number> = {
  // Censored result at the chart floor. 1.00 is a lower bound, not an exact acuity.
  'أقل من 6/60': 1.00,
  '6/60': 1.00,
  '6/36': 0.80,
  '6/24': 0.60,
  '6/18': 0.50,
  '6/12': 0.30,
  '6/9.5': 0.20,
  '6/7.5': 0.10,
  '6/6': 0.00,
  // WHO (2025) "Untestable Child" code. The child who cannot be tested is a
  // mandatory referral; the value is a sentinel code, not a measured acuity.
  [UNTESTABLE_ACUITY_LABEL]: UNTTESTABLE_LOGMAR,
};

function getObservedLogmar(
  snellen: string | undefined | null,
  recordedLogmar: number | null | undefined,
): number | null {
  const label = snellen?.trim();
  if (!label) return null;
  // Tolerate the WHO untestable code written with or without its full label.
  if (label === '88' || label.startsWith('88 ')) return UNTTESTABLE_LOGMAR;
  const mapped = LOGMAR_MAP[label] ?? (label === '6/9' ? 0.2 : undefined);
  if (mapped !== undefined) return mapped;
  return Number.isFinite(recordedLogmar) ? Number(recordedLogmar) : null;
}

/**
 * A numeric LogMAR score is valid only when it is finite and is **not** the
 * WHO untestable sentinel (`88`). The sentinel is an administrative code, never
 * a measured acuity value, so it must never be averaged, differenced or
 * printed as a number.
 */
export function isValidLogmar(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value !== UNTTESTABLE_LOGMAR;
}

/** True when a value is the WHO untestable sentinel (`88`). */
export function isUntestableLogmar(value: number | null | undefined): boolean {
  return value === UNTTESTABLE_LOGMAR;
}

/**
 * Worse-seeing eye = Math.max(OD, OS) over valid numeric LogMAR scores.
 * The worse eye is the primary unit of analysis (Murdoch et al.). Returns
 * `null` (not `NaN`) when neither eye has a valid numeric score — the CSV
 * layer turns `null` into SPSS system-missing (`''`).
 */
export function worseEyeLogMAR(
  odLogmar: number | null | undefined,
  osLogmar: number | null | undefined
): number | null {
  const valid = [odLogmar, osLogmar].filter((value): value is number => isValidLogmar(value));
  if (valid.length === 0) return null;
  return Math.max(...valid);
}

/** True when either eye of the pair recorded the WHO untestable code (88). */
export function isUntestablePair(
  odLogmar: number | null | undefined,
  osLogmar: number | null | undefined
): boolean {
  return isUntestableLogmar(odLogmar) || isUntestableLogmar(osLogmar);
}

function binaryFlag(value: unknown): 0 | 1 | null {
  if (value === 0 || value === '0') return 0;
  if (value === 1 || value === '1') return 1;
  return null;
}

export function hasDocumentedReference(record: StudentScreeningRecord): boolean {
  const validDate = typeof record.Gold_Standard_Date === 'string' && !Number.isNaN(Date.parse(record.Gold_Standard_Date));
  return Boolean(
    record.Gold_Standard_Method?.trim() &&
    record.Gold_Standard_Examiner_ID?.trim() &&
    validDate &&
    record.Gold_Standard_Criteria?.trim() &&
    ['YES', 'NO', 'UNKNOWN'].includes(record.Gold_Standard_Masked ?? '')
  );
}

/** Wilson score interval for a binomial proportion, returned as percentages. */
function wilsonInterval95(successes: number, total: number): [number, number] | null {
  if (total <= 0) return null;
  const z = 1.959963984540054;
  const p = successes / total;
  const denominator = 1 + (z * z) / total;
  const center = (p + (z * z) / (2 * total)) / denominator;
  const margin = (z * Math.sqrt((p * (1 - p) / total) + (z * z) / (4 * total * total))) / denominator;
  return [+(Math.max(0, center - margin) * 100).toFixed(1), +(Math.min(1, center + margin) * 100).toFixed(1)];
}

/**
 * Hirschberg Ratio:
 * Approximate conversion used by this model: 1 mm corresponds to about 15 prism diopters.
 * The ratio varies and should not be treated as a definitive clinical measurement.
 */
export function convertHirschbergToPrism(decentrationMM: number): number {
  return Math.round(decentrationMM * 15);
}

/**
 * Calculate physical optotype height in pixels given pxPerMM
 */
export function getOptotypePixelSize(step: AcuityStep, pxPerMM: number, testingDistanceMeters = 2.0): number {
  const distanceFactor = (testingDistanceMeters || 2.0) / 2.0;
  return Math.max(9, Math.round(step.mm * distanceFactor * pxPerMM));
}

/** Normalizes a Snellen / WHO-88 label to its LogMAR value (undefined when unknown). */
export function snellenToLogmar(label: string | undefined | null): number | undefined {
  const value = label?.trim();
  if (!value) return undefined;
  if (value === '88' || value.startsWith('88 ')) return UNTTESTABLE_LOGMAR;
  return LOGMAR_MAP[value] ?? (value === '6/9' ? 0.2 : undefined);
}

/** Converts a Snellen label to LogMAR, returning null for untestable or unknown labels.
 * Used by App.tsx to store Smart_LogMAR_OD/OS (88 sentinel → null instead of 88). */
export function snellenLabelToLogmar(label: string | undefined | null): number | null {
  const v = snellenToLogmar(label);
  return isValidLogmar(v) ? v : null;
}

/** Worst (largest) valid LogMAR across the supplied labels; `null` when none are valid. */
function worstValidLogmarFromLabels(labels: Array<string | undefined | null>): number | null {
  const values = labels.map(snellenToLogmar).filter((value): value is number => isValidLogmar(value));
  if (values.length === 0) return null;
  return Math.max(...values);
}

/** True when any supplied Snellen label carries the WHO untestable sentinel. */
function anyUntestableLabel(labels: Array<string | undefined | null>): boolean {
  return labels.some((label) => snellenToLogmar(label) === UNTTESTABLE_LOGMAR);
}

/**
 * Smart (2 m) acuity referral at the 6/12 tier (worse eye LogMAR >= 0.30).
 * A WHO untestable result (code 88) always refers.
 */
export function smartAcuityRefer6_12(
  odSnellen: string | undefined | null,
  osSnellen: string | undefined | null,
): 0 | 1 {
  const labels = [odSnellen, osSnellen];
  if (anyUntestableLabel(labels)) return 1;
  const worst = worstValidLogmarFromLabels(labels);
  return worst !== null && worst >= REFERRAL_LOGMAR_CUTOFF ? 1 : 0;
}

/**
 * Smart (2 m) acuity referral at the 6/9.5 tier (worse eye LogMAR >= 0.20).
 * A WHO untestable result (code 88) always refers.
 */
export function smartAcuityRefer6_9_5(
  odSnellen: string | undefined | null,
  osSnellen: string | undefined | null,
): 0 | 1 {
  const labels = [odSnellen, osSnellen];
  if (anyUntestableLabel(labels)) return 1;
  const worst = worstValidLogmarFromLabels(labels);
  return worst !== null && worst >= 0.20 ? 1 : 0;
}

/** Paper (6 m) Snellen referral at the 6/9.5 tier (worse eye LogMAR >= 0.20) or untestable. */
export function snellen6mRefer6_9_5(
  odSnellen: string | undefined | null,
  osSnellen: string | undefined | null,
): 0 | 1 {
  const labels = [odSnellen, osSnellen];
  if (anyUntestableLabel(labels)) return 1;
  const worst = worstValidLogmarFromLabels(labels);
  return worst !== null && worst >= 0.20 ? 1 : 0;
}

/** Paper (6 m) acuity referral at the 6/12 tier (worse eye LogMAR >= 0.30) or untestable. */
export function paperReferral6_12(
  odSnellen: string | undefined | null,
  osSnellen: string | undefined | null,
): 0 | 1 {
  const labels = [odSnellen, osSnellen];
  if (anyUntestableLabel(labels)) return 1;
  const worst = worstValidLogmarFromLabels(labels);
  return worst !== null && worst >= REFERRAL_LOGMAR_CUTOFF ? 1 : 0;
}

/** Extra WHO 2025 / AAPOS inputs that complete the triage verdict. */
export interface ClinicalDecisionContext {
  /** Paper-station (6 m) acuity for the right eye. */
  paperOd?: string;
  /** Paper-station (6 m) acuity for the left eye. */
  paperOs?: string;
  /** Step 3 external-eye red flags (WHO/AAPOS ids). */
  externalEyeFindings?: string[];
  /** WHO 2025 pre-screen answers (history flags, never diagnoses). */
  whoPreScreen?: {
    diabetes?: string;
    eyePainOrSevereItch?: string;
    childAssent?: string;
  } | null;
}

/**
 * Apply the application's configured screening flags. These labels are not clinical
 * diagnoses, but they encode the WHO 2025 / AAPOS referral tiers used by the study:
 *
 * - Urgent (`MODEL_PRIORITY`, 48 h ophthalmology referral): Hirschberg >= 1.0 mm,
 *   MRD1 < 2.5 mm, acuity <= 6/36, WHO code 88 in either station, an external-eye
 *   red flag (leukocoria / corneal haze / anisocoria / misalignment) or severe
 *   eye pain or itch.
 * - Standard (`MODEL_REVIEW`, 2-week PHCC referral): acuity <= 6/12, inter-ocular
 *   difference >= 0.20 LogMAR, scleral redness, known diabetes, or >= 3 asthenopia
 *   symptoms.
 *
 * `context` carries the paper-station acuity, the Step 3 external-eye findings and
 * the WHO pre-screen answers so App.tsx (record commit) and the Step 4 CDSS panel
 * always render the exact same verdict.
 */
export function classifyClinicalDecision(
  odSnellen: string,
  osSnellen: string,
  hirschbergMM: number | null,
  mrd1MM: number | null,
  asthenopiaScore: number,
  context: ClinicalDecisionContext = {},
): {
  urgency: 'MODEL_NO_FLAG' | 'MODEL_REVIEW' | 'MODEL_PRIORITY';
  categoryAr: string;
  categoryEn: string;
  detailsAr: string;
  referralCode: number;
} {
  // The composite model decision is driven by the smart (2 m) acuity, the
  // ocular biometry, the external-eye red flags and the WHO pre-screen only.
  // The paper station carries its own independent referral flag and is
  // intentionally excluded here so the two methods cannot contaminate each
  // other (see `AlBasar_Composite_Refer_6_12` in the record schema).
  const smartLabels = [odSnellen, osSnellen];
  const untestable = anyUntestableLabel(smartLabels);
  const odLog = snellenToLogmar(odSnellen);
  const osLog = snellenToLogmar(osSnellen);
  const worstLog = worstValidLogmarFromLabels(smartLabels);
  // Inter-ocular difference is undefined when either eye is untestable/invalid.
  const iod = isValidLogmar(odLog) && isValidLogmar(osLog) ? Math.abs(odLog - osLog) : null;

  const hasStrabismus = typeof hirschbergMM === 'number' && Number.isFinite(hirschbergMM) && hirschbergMM >= 1.0;
  const hasPtosis = typeof mrd1MM === 'number' && Number.isFinite(mrd1MM) && mrd1MM < 2.5;

  const findings = context.externalEyeFindings ?? [];
  const urgentFlags = findings.filter((flag) =>
    (URGENT_EXTERNAL_EYE_FLAGS as readonly string[]).includes(flag));
  const reviewFlags = findings.filter((flag) =>
    (REVIEW_EXTERNAL_EYE_FLAGS as readonly string[]).includes(flag));

  const eyePain = context.whoPreScreen?.eyePainOrSevereItch === 'YES';
  const diabetes = context.whoPreScreen?.diabetes === 'YES';

  const urgentReasons: string[] = [];
  if (untestable) urgentReasons.push('رمز 88 (غير قابل للفحص الميداني) في المحطة الرقمية');
  if (hasStrabismus) urgentReasons.push('عدم تماثل انعكاس قرني ≥ 1.0 مم');
  if (hasPtosis) urgentReasons.push('MRD₁ أقل من 2.5 مم');
  // The WHO-88 sentinel (88 LogMAR) is not a real acuity value — never print it
  // as a numeric LogMAR; the code-88 reason above already states the finding.
  if (!untestable && worstLog !== null && worstLog >= URGENT_LOGMAR_CUTOFF) {
    urgentReasons.push(`أسوأ حدة بصر ${worstLog.toFixed(2)} LogMAR (≤ 6/36)`);
  }
  if (urgentFlags.length > 0) urgentReasons.push(`علامات فحص خارجي: ${urgentFlags.join('، ')}`);
  if (eyePain) urgentReasons.push('ألم أو حكة شديدة في العين');

  if (urgentReasons.length > 0) {
    return {
      urgency: 'MODEL_PRIORITY',
      categoryAr: 'إحالة عاجلة — أولوية عاجلة (48 ساعة — مقترح محلي)',
      categoryEn: 'Urgent referral - local 48-hour priority',
      detailsAr: `أسباب الإحالة العاجلة: ${urgentReasons.join('؛ ')}. تُمنح الحالة أولوية عاجلة (48 ساعة — مقترح محلي) لمراجعة طبيب العيون.`,
      referralCode: 1,
    };
  }

  const reviewReasons: string[] = [];
  if (!untestable && worstLog !== null && worstLog >= REFERRAL_LOGMAR_CUTOFF) reviewReasons.push(`أسوأ حدة بصر ${worstLog.toFixed(2)} LogMAR (≤ 6/12)`);
  if (iod !== null && iod >= IOD_LOGMAR_THRESHOLD) reviewReasons.push(`فرق العينين ${iod.toFixed(2)} LogMAR`);
  if (reviewFlags.length > 0) reviewReasons.push(`علامات فحص خارجي: ${reviewFlags.join('، ')}`);
  if (diabetes) reviewReasons.push('سكري معروف لدى الطفل');
  if (asthenopiaScore >= ASTHENOPIA_REVIEW_THRESHOLD) reviewReasons.push(`أعراض إجهاد بصري (${asthenopiaScore}/5)`);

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

/**
 * Protocol v5.2 — the canonical **79-variable** analysis schema.
 *
 * Every variable is declared exactly once, in export order, together with the
 * way it is read from the record. The CSV writer is generated from this list,
 * so a header can never drift away from its cell (the classic source of broken
 * SPSS imports).
 *
 * Export rules:
 *  - continuous values (`null`, `undefined`, `NaN`, the WHO untestable
 *    sentinel `88`) become an empty cell = SPSS system-missing,
 *  - binary variables export `0`/`1` and an empty cell when unknown,
 *  - coded variables (e.g. the 0/1/2/8/9 reference-standard codes) export
 *    their integer code and an empty cell when unknown,
 *  - **no PII and no photo URLs**: `Child_Name`, `Eye_Photo_URL`, the free-text
 *    school name and the free-text clinical summaries are deliberately absent
 *    from the analysis file. The school is identified by the non-identifying
 *    `School_ID` code instead.
 *
 * Fields intentionally **not** exported (legacy / duplicate / free-text):
 * `Child_Name`, `Eye_Photo_URL`, `School_Name`, `External_Eye_Findings`,
 * `WHO_PreScreen_Summary`, `Paper_Untestable_Reason`, `AI_Quality_Flag`,
 * `Referral_PHCC`, `FollowUp_Status`, `Spectacles_Prescribed_Fitted`,
 * `Gold_Standard_*`, `Paper/Smart_Examiner_ID` and the station timestamps.
 */
type SpssCellKind = 'text' | 'num' | 'binary' | 'code';

interface SpssVariable {
  name: string;
  kind: SpssCellKind;
  get: (record: StudentScreeningRecord) => string | number | null | undefined;
}

const SPSS_VARIABLES: SpssVariable[] = [
  // ---- Provenance / environment (17) ----
  // Child_Name is included for internal clinic comparison and staff verification
  // but is set to NULL in Supabase (IRB privacy requirement)
  { name: 'Child_Name', kind: 'text', get: (r) => r.Child_Name },
  { name: 'Child_ID', kind: 'text', get: (r) => r.Child_ID },
  { name: 'School_ID', kind: 'text', get: (r) => r.School_ID },
  { name: 'School_Sector', kind: 'text', get: (r) => r.School_Sector },
  { name: 'Examiner_ID', kind: 'text', get: (r) => r.Examiner_ID },
  { name: 'Device_ID', kind: 'text', get: (r) => r.Device_ID },
  { name: 'Device_Model', kind: 'text', get: (r) => r.Device_Model },
  { name: 'OS_Version', kind: 'text', get: (r) => r.OS_Version },
  { name: 'Browser_Version', kind: 'text', get: (r) => r.Browser_Version },
  { name: 'App_Build_Version', kind: 'text', get: (r) => r.App_Build_Version },
  { name: 'CV_Engine_Version', kind: 'text', get: (r) => r.CV_Engine_Version },
  { name: 'Calibration_Date_Operator', kind: 'text', get: (r) => r.Calibration_Date_Operator },
  { name: 'Calib_Session_Valid', kind: 'binary', get: (r) => r.Calib_Session_Valid },
  { name: 'Calib_pxPerMM', kind: 'num', get: (r) => r.Calib_pxPerMM },
  { name: 'Testing_Dist_m', kind: 'num', get: (r) => r.Testing_Dist_m },
  { name: 'Ambient_Lux', kind: 'num', get: (r) => r.Ambient_Lux },
  { name: 'Screen_Luminance_cd_m2', kind: 'num', get: (r) => r.Screen_Luminance_cd_m2 },
  { name: 'School_Coverage_Mode', kind: 'text', get: (r) => r.School_Coverage_Mode },

  // ---- Consent / demographics / randomization (12) ----
  { name: 'Parental_Consent', kind: 'binary', get: (r) => r.Parental_Consent },
  { name: 'Consent_Flash_Photo', kind: 'binary', get: (r) => r.Consent_Flash_Photo },
  { name: 'Child_Assent', kind: 'text', get: (r) => r.Child_Assent },
  { name: 'Age_Months', kind: 'num', get: (r) => r.Age_Months },
  { name: 'Age_Years', kind: 'num', get: (r) => r.Age_Years },
  { name: 'Grade_Level', kind: 'num', get: (r) => r.Grade_Level },
  { name: 'Gender', kind: 'text', get: (r) => r.Gender },
  { name: 'Wears_Glasses', kind: 'binary', get: (r) => r.Wears_Glasses },
  { name: 'Baseline_Spectacle_Source', kind: 'text', get: (r) => r.Baseline_Spectacle_Source },
  { name: 'Random_Block_Seq', kind: 'text', get: (r) => r.Random_Block_Seq },
  { name: 'Exam_Period_AI', kind: 'text', get: (r) => r.Exam_Period_AI },
  { name: 'Optotype_Chart_AgeRule', kind: 'text', get: (r) => r.Optotype_Chart_AgeRule },

  // ---- Sequence / paper station (11) ----
  { name: 'Crossover_Sequence', kind: 'text', get: (r) => r.Crossover_Sequence },
  { name: 'Examination_Date', kind: 'text', get: (r) => r.Examination_Date },
  { name: 'Paper_Snellen_OD', kind: 'text', get: (r) => r.Paper_Snellen_OD },
  { name: 'Paper_LogMAR_OD', kind: 'num', get: (r) => r.Paper_LogMAR_OD },
  { name: 'Paper_Snellen_OS', kind: 'text', get: (r) => r.Paper_Snellen_OS },
  { name: 'Paper_LogMAR_OS', kind: 'num', get: (r) => r.Paper_LogMAR_OS },
  { name: 'Paper_LogMAR_Worse', kind: 'num', get: (r) => r.Paper_LogMAR_Worse ?? worseEyeLogMAR(r.Paper_LogMAR_OD, r.Paper_LogMAR_OS) },
  { name: 'Paper_Time_Sec', kind: 'num', get: (r) => r.Paper_Time_Sec },
  { name: 'Paper_Referral', kind: 'binary', get: (r) => r.Paper_Referral },
  { name: 'Paper_Untestable_Flag', kind: 'binary', get: (r) => r.Paper_Untestable_Flag },
  { name: 'Snellen6m_Refer_6_9_5', kind: 'binary', get: (r) => r.Snellen6m_Refer_6_9_5 },

  // ---- Smart station (12) ----
  { name: 'Smart_Snellen_OD', kind: 'text', get: (r) => r.Smart_Snellen_OD },
  { name: 'Smart_LogMAR_OD', kind: 'num', get: (r) => r.Smart_LogMAR_OD },
  { name: 'Smart_Snellen_OS', kind: 'text', get: (r) => r.Smart_Snellen_OS },
  { name: 'Smart_LogMAR_OS', kind: 'num', get: (r) => r.Smart_LogMAR_OS },
  { name: 'Smart_LogMAR_Worse', kind: 'num', get: (r) => r.Smart_LogMAR_Worse ?? worseEyeLogMAR(r.Smart_LogMAR_OD, r.Smart_LogMAR_OS) },
  { name: 'Smart_IOD_LogMAR', kind: 'num', get: (r) => r.Smart_IOD_LogMAR },
  { name: 'Smart_Acuity_Time_Sec', kind: 'num', get: (r) => r.Smart_Acuity_Time_Sec },
  { name: 'Smart_Total_Time_Sec', kind: 'num', get: (r) => r.Smart_Total_Time_Sec },
  { name: 'Smart_Acuity_Refer_6_12', kind: 'binary', get: (r) => r.Smart_Acuity_Refer_6_12 },
  { name: 'Smart_Acuity_Refer_6_9_5', kind: 'binary', get: (r) => r.Smart_Acuity_Refer_6_9_5 },
  { name: 'Smart_Untestable_Flag', kind: 'binary', get: (r) => r.Smart_Untestable_Flag },
  { name: 'Smart_Untestable_Reason', kind: 'code', get: (r) => r.Smart_Untestable_Reason },

  // ---- CV / triage (10) ----
  { name: 'CV_Capture_Method', kind: 'code', get: (r) => r.CV_Capture_Method },
  { name: 'CV_Failure_Retry_Count', kind: 'num', get: (r) => r.CV_Failure_Retry_Count },
  { name: 'CV_Strabismus_Flag', kind: 'binary', get: (r) => r.CV_Strabismus_Flag },
  { name: 'CV_Ptosis_Flag', kind: 'binary', get: (r) => r.CV_Ptosis_Flag },
  { name: 'Hirschberg_Asym_mm', kind: 'num', get: (r) => r.Hirschberg_Asym_mm },
  { name: 'Hirschberg_Prism_Diopters', kind: 'num', get: (r) => r.Hirschberg_Prism_Diopters },
  { name: 'MRD1_Min_mm', kind: 'num', get: (r) => r.MRD1_Min_mm },
  { name: 'Triage_Ocular_Flag', kind: 'code', get: (r) => r.Triage_Ocular_Flag },
  { name: 'Asthenopia_Score', kind: 'num', get: (r) => r.Asthenopia_Score },
  { name: 'Blur_Card_Tier', kind: 'code', get: (r) => r.Blur_Card_Tier },

  // ---- Decision (3) ----
  { name: 'AlBasar_Composite_Refer_6_12', kind: 'binary', get: (r) => r.AlBasar_Composite_Refer_6_12 },
  { name: 'Actual_Referral_Issued', kind: 'binary', get: (r) => r.Actual_Referral_Issued },
  { name: 'Referral_Urgency', kind: 'text', get: (r) => r.Referral_Urgency },

  // ---- Reference standard (5) ----
  { name: 'Ref_Specialist_ID', kind: 'text', get: (r) => r.Ref_Specialist_ID },
  { name: 'Ref_Target_Acuity_Refractive', kind: 'code', get: (r) => r.Ref_Target_Acuity_Refractive },
  { name: 'Ref_Target_Strabismus', kind: 'code', get: (r) => r.Ref_Target_Strabismus },
  { name: 'Ref_Target_Ptosis', kind: 'code', get: (r) => r.Ref_Target_Ptosis },
  { name: 'Ref_Target_External_Eye', kind: 'code', get: (r) => r.Ref_Target_External_Eye },

  // ---- Visit-2 follow-up (9) ----
  { name: 'FollowUp_Attendance_Status', kind: 'code', get: (r) => r.FollowUp_Attendance_Status },
  { name: 'FollowUp_Provider_Type', kind: 'code', get: (r) => r.FollowUp_Provider_Type },
  { name: 'FollowUp_Diagnostic_Done', kind: 'binary', get: (r) => r.FollowUp_Diagnostic_Done },
  { name: 'FollowUp_Transfer_Dropout_Flag', kind: 'binary', get: (r) => r.FollowUp_Transfer_Dropout_Flag },
  { name: 'FollowUp_Phone_Attempts', kind: 'num', get: (r) => r.FollowUp_Phone_Attempts },
  { name: 'Tier2_Cycloplegic_Done', kind: 'binary', get: (r) => r.Tier2_Cycloplegic_Done },
  { name: 'Spectacles_Prescribed', kind: 'binary', get: (r) => r.Spectacles_Prescribed },
  { name: 'Spectacles_Dispensed_Source', kind: 'code', get: (r) => r.Spectacles_Dispensed_Source },
  { name: 'Days_to_Dispensing', kind: 'num', get: (r) => r.Days_to_Dispensing },
];

/** Number of variables in the Protocol v5.2 analysis schema (now 80 with Child_Name). */
export const SPSS_VARIABLE_COUNT = SPSS_VARIABLES.length;

/**
 * Generate the Protocol v5.2 CSV with a UTF-8 BOM for Arabic support in Excel
 * and SPSS v.26+.
 *
 * `null`, `undefined`, `NaN`/`Infinity` and the WHO untestable sentinel (`88`)
 * are all exported as an empty cell (SPSS system-missing). A raw `88` must
 * never be imported as a numeric LogMAR value.
 */
export function generateSPSS_CSV(records: StudentScreeningRecord[]): string {
  if (records.length === 0) return '';

  const quote = (value: string | number | null | undefined) =>
    `"${String(value ?? '').replace(/"/g, '""')}"`;

  /** SPSS system-missing: null, non-finite values and the WHO 88 sentinel become `''`. */
  const numCell = (value: number | null | undefined): string => {
    if (value === null || value === undefined) return '';
    if (!Number.isFinite(value)) return '';
    if (value === UNTTESTABLE_LOGMAR) return '';
    return String(value);
  };

  /** Binary (0/1) variable; anything else is unknown -> system-missing. */
  const binaryCell = (value: number | null | undefined): string =>
    value === 0 || value === 1 ? String(value) : '';

  /** Coded variable (integer code); anything else is unknown -> system-missing. */
  const codeCell = (value: number | null | undefined): string => {
    if (value === null || value === undefined) return '';
    if (!Number.isFinite(value)) return '';
    if (!Number.isInteger(value)) return '';
    if (value === UNTTESTABLE_LOGMAR) return '';
    return String(value);
  };

  const cellFor = (variable: SpssVariable, record: StudentScreeningRecord): string => {
    const value = variable.get(record);
    switch (variable.kind) {
      case 'num':
        return numCell(typeof value === 'number' ? value : Number.NaN);
      case 'binary':
        return binaryCell(typeof value === 'number' ? value : Number.NaN);
      case 'code':
        return codeCell(typeof value === 'number' ? value : Number.NaN);
      default:
        return quote(
          typeof value === 'string'
            ? value
            : value === null || value === undefined
              ? ''
              : String(value),
        );
    }
  };

  const headers = SPSS_VARIABLES.map((variable) => variable.name);
  const rows = records.map((record) =>
    SPSS_VARIABLES.map((variable) => cellFor(variable, record)).join(','),
  );

  // UTF-8 BOM: \uFEFF
  return '\uFEFF' + headers.join(',') + '\n' + rows.join('\n');
}

/**
 * Calculate Advanced Diagnostic Performance & Agreement Statistics:
 * 1. Cohen's Kappa (κ) between Conventional Paper (6m) and Smart Mobile (2m)
 * 2. Sensitivity (%), Specificity (%), PPV (%), NPV (%), and Accuracy (%) against Gold Standard
 */
export function calculateDiagnosticMetrics(records: StudentScreeningRecord[]): DiagnosticKPIs {
  const totalN = records.length;
  if (totalN === 0) {
    return {
      totalN: 0,
      paperCompleteN: 0,
      smartCompleteN: 0,
      pairedN: 0,
      kappa: null,
      kappaInterpretation: 'لا توجد بيانات كافية',
      observedAgreement: 0,
      expectedAgreement: 0,
      contingencyPaperSmart: { bothRefer: 0, paperOnly: 0, smartOnly: 0, bothNormal: 0 },
      goldEvaluatedN: 0,
      sensitivity: null,
      specificity: null,
      ppv: null,
      npv: null,
      accuracy: null,
      sensitivityCI95: null,
      specificityCI95: null,
      ppvCI95: null,
      npvCI95: null,
      verifiedRate: null,
      contingencySmartGold: { tp: 0, fp: 0, fn: 0, tn: 0 },
      timedN: 0,
      meanTimeSavedSec: null,
    };
  }

  // 1. Contingency Paper vs Smart
  let a = 0; // Paper=1, Smart=1
  let b = 0; // Paper=1, Smart=0
  let c = 0; // Paper=0, Smart=1
  let d = 0; // Paper=0, Smart=0
  let totalSavedSec = 0;
  let pairedN = 0;
  let paperCompleteN = 0;
  let smartCompleteN = 0;
  let timedN = 0;

  records.forEach((r) => {
    const paperOd = getObservedLogmar(r.Paper_Snellen_OD, r.Paper_LogMAR_OD);
    const paperOs = getObservedLogmar(r.Paper_Snellen_OS, r.Paper_LogMAR_OS);
    const smartOd = getObservedLogmar(r.Smart_Snellen_OD, r.Smart_LogMAR_OD);
    const smartOs = getObservedLogmar(r.Smart_Snellen_OS, r.Smart_LogMAR_OS);
    const paperComplete = paperOd !== null && paperOs !== null;
    const smartComplete = smartOd !== null && smartOs !== null;
    if (paperComplete) paperCompleteN++;
    if (smartComplete) smartCompleteN++;
    if (!paperComplete || !smartComplete) return;

    // Compare visual-acuity referral outcomes only; ocular triage must not contaminate Smart method agreement.
    // WHO (2025) cutoff: 6/12 => LogMAR >= 0.30; code 88 (untestable) always refers (88 >= 0.30).
    const pRef = Math.max(paperOd, paperOs) >= REFERRAL_LOGMAR_CUTOFF ? 1 : 0;
    const sRef = Math.max(smartOd, smartOs) >= REFERRAL_LOGMAR_CUTOFF ? 1 : 0;
    if (pRef === 1 && sRef === 1) a++;
    else if (pRef === 1 && sRef === 0) b++;
    else if (pRef === 0 && sRef === 1) c++;
    else d++;

    pairedN++;
    if (Number.isFinite(r.Paper_Time_Sec) && Number.isFinite(r.Smart_Time_Sec) && r.Paper_Time_Sec > 0 && r.Smart_Time_Sec > 0) {
      totalSavedSec += r.Paper_Time_Sec - r.Smart_Time_Sec;
      timedN++;
    }
  });

  const observedAgreement = pairedN > 0 ? (a + d) / pairedN : 0;
  const pPaper1 = pairedN > 0 ? (a + b) / pairedN : 0;
  const pPaper0 = pairedN > 0 ? (c + d) / pairedN : 0;
  const pSmart1 = pairedN > 0 ? (a + c) / pairedN : 0;
  const pSmart0 = pairedN > 0 ? (b + d) / pairedN : 0;
  const expectedAgreement = (pPaper1 * pSmart1) + (pPaper0 * pSmart0);

  const kappa = pairedN > 0 && expectedAgreement < 1
    ? (observedAgreement - expectedAgreement) / (1 - expectedAgreement)
    : null;

  let kappaInterpretation = pairedN === 0
    ? 'لا توجد أزواج فحص مكتملة'
    : kappa === null
      ? 'غير محدد: لا يوجد تباين كافٍ'
    : 'اتساق مرتفع (تفسير استرشادي)';
  if (kappa !== null && kappa < 0.20) kappaInterpretation = 'اتساق طفيف (Slight Agreement)';
  else if (kappa !== null && kappa < 0.40) kappaInterpretation = 'اتساق مقبول (Fair Agreement)';
  else if (kappa !== null && kappa < 0.60) kappaInterpretation = 'اتساق متوسط (Moderate Agreement)';
  else if (kappa !== null && kappa < 0.80) kappaInterpretation = 'اتساق جوهري عالي (Substantial Agreement)';

  // 2. Gold Standard Validation Metrics
  let tp = 0; // Smart=1, Gold=1
  let fp = 0; // Smart=1, Gold=0
  let fn = 0; // Smart=0, Gold=1
  let tn = 0; // Smart=0, Gold=0

  const goldRecords = records.filter((r) =>
    binaryFlag(r.Gold_Standard_Confirmed) !== null && hasDocumentedReference(r) &&
    getObservedLogmar(r.Smart_Snellen_OD, r.Smart_LogMAR_OD) !== null &&
    getObservedLogmar(r.Smart_Snellen_OS, r.Smart_LogMAR_OS) !== null
  );
  const goldEvaluatedN = goldRecords.length;

  goldRecords.forEach((r) => {
    // The diagnostic-accuracy endpoint is digital visual acuity alone. The composite
    // model referral flag also includes ocular and symptom inputs.
    const smartOd = getObservedLogmar(r.Smart_Snellen_OD, r.Smart_LogMAR_OD)!;
    const smartOs = getObservedLogmar(r.Smart_Snellen_OS, r.Smart_LogMAR_OS)!;
    // WHO (2025) cutoff 6/12 (LogMAR >= 0.30); code 88 (untestable) always refers.
    const sRef: 0 | 1 = Math.max(smartOd, smartOs) >= REFERRAL_LOGMAR_CUTOFF ? 1 : 0;
    const gRef = binaryFlag(r.Gold_Standard_Confirmed)!;
    if (sRef === 1 && gRef === 1) tp++;
    else if (sRef === 1 && gRef === 0) fp++;
    else if (sRef === 0 && gRef === 1) fn++;
    else tn++;
  });

  const sensitivity = tp + fn > 0 ? +((tp / (tp + fn)) * 100).toFixed(1) : null;
  const specificity = tn + fp > 0 ? +((tn / (tn + fp)) * 100).toFixed(1) : null;
  const ppv = tp + fp > 0 ? +((tp / (tp + fp)) * 100).toFixed(1) : null;
  const npv = tn + fn > 0 ? +((tn / (tn + fn)) * 100).toFixed(1) : null;
  const accuracy = goldEvaluatedN > 0 ? +(((tp + tn) / goldEvaluatedN) * 100).toFixed(1) : null;

  return {
    totalN,
    paperCompleteN,
    smartCompleteN,
    pairedN,
    kappa: kappa === null ? null : +kappa.toFixed(3),
    kappaInterpretation,
    observedAgreement: +(observedAgreement * 100).toFixed(1),
    expectedAgreement: +(expectedAgreement * 100).toFixed(1),
    contingencyPaperSmart: { bothRefer: a, paperOnly: b, smartOnly: c, bothNormal: d },
    goldEvaluatedN,
    sensitivity,
    specificity,
    ppv,
    npv,
    accuracy,
    sensitivityCI95: wilsonInterval95(tp, tp + fn),
    specificityCI95: wilsonInterval95(tn, tn + fp),
    ppvCI95: wilsonInterval95(tp, tp + fp),
    npvCI95: wilsonInterval95(tn, tn + fn),
    verifiedRate: totalN > 0 ? +((goldEvaluatedN / totalN) * 100).toFixed(1) : null,
    contingencySmartGold: { tp, fp, fn, tn },
    timedN,
    meanTimeSavedSec: timedN > 0 ? +(totalSavedSec / timedN).toFixed(1) : null,
  };
}

/**
 * Generate CSV for SUS evaluations with UTF-8 BOM for SPSS v.26
 */
export function generateSUS_CSV(evaluations: SUSEvaluationRecord[]): string {
  if (evaluations.length === 0) return '';
  const headers = [
    'Evaluation_ID',
    'Examiner_ID',
    'Examiner_Name',
    'PHCC_Or_Hospital',
    'Role',
    'Evaluation_Date',
    'Q1_Frequent_Use',
    'Q2_Complexity',
    'Q3_Ease_Of_Use',
    'Q4_Tech_Support_Needed',
    'Q5_Functions_Integrated',
    'Q6_Inconsistency',
    'Q7_Fast_Learning',
    'Q8_Cumbersome',
    'Q9_Confident',
    'Q10_Learn_A_Lot',
    'SUS_Raw_Sum',
    'SUS_Total_Score',
    'Grade',
    'Acceptability',
    'Notes'
  ];

  const quote = (value: unknown) => `"${String(value ?? '').replace(/"/g, '""')}"`;
  const rows = evaluations.map((e) => {
    let rawSum = 0;
    e.answers.forEach((v, idx) => {
      rawSum += (idx % 2 === 0) ? (v - 1) : (5 - v);
    });
    return [
      quote(e.id),
      quote(e.examinerId),
      quote(e.examinerName),
      quote(e.phccOrHospital),
      quote(e.role),
      quote(e.evaluationDate),
      ...e.answers,
      rawSum,
      e.susScore,
      quote('درجة وصفية'),
      quote('لا توجد عتبات تفسير محلية موثقة'),
      quote(e.notes)
    ].join(',');
  });

  return '\uFEFF' + headers.join(',') + '\n' + rows.join('\n');
}
