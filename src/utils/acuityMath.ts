import { AcuityStep, StudentScreeningRecord, DiagnosticKPIs, SUSEvaluationRecord } from '../types';
import {
  APP_6_95_FAIL_GT,
  EXTERNAL_EYE_REVIEW_FLAGS,
  EXTERNAL_EYE_URGENT_FLAGS,
  IOD_GTE,
  PAPER_6_9_FAIL_GT,
  PAPER_LOGMAR_MAP,
  SMART_ACUITY_LADDER,
  SMART_LOGMAR_MAP,
  ASTHENOPIA_GTE,
  URGENT_LOGMAR_GTE,
  WHO_6_12_FAIL_GT,
  WHO_UNTESTABLE_CODE,
} from '../constants/protocolV64';

/* ------------------------------------------------------------------ *
 * Protocol v6.4 frozen constants — re-exported under their legacy
 * application names so every existing import keeps working (Law 5:
 * thresholds live ONLY in `constants/protocolV64.ts`).
 * ------------------------------------------------------------------ */

/**
 * Configured visual-acuity display steps used by the smart (2 m) station.
 * The values are geometric targets at a 2.0 m viewing distance, not evidence
 * of device calibration or clinical validation.
 */
export const SNELLEN_LADDER: AcuityStep[] = SMART_ACUITY_LADDER;

/** Paper (6 m) LogMAR map — exact logarithmic mapping (6/36 = 0.78 …). */
export { PAPER_LOGMAR_MAP };

/** Smart (2 m) ladder LogMAR map (the historical `LOGMAR_MAP`). */
export const LOGMAR_MAP: Record<string, number> = SMART_LOGMAR_MAP;

/** WHO (2025) primary referral cutoff — STRICTLY greater-than (> 0.30). */
export const REFERRAL_LOGMAR_CUTOFF = WHO_6_12_FAIL_GT;

/** WHO (2025) code 88 sentinel: untestable child = mandatory referral. */
export const UNTTESTABLE_LOGMAR = WHO_UNTESTABLE_CODE;
export const UNTESTABLE_ACUITY_LABEL = '88 (غير قابل للفحص - إحالة وجوبية)';

/** Urgent red-flag acuity threshold: 6/36 => LogMAR >= 0.80. */
export const URGENT_LOGMAR_CUTOFF = URGENT_LOGMAR_GTE;

/** Inter-ocular difference threshold (amblyopia-risk indicator). */
export const IOD_LOGMAR_THRESHOLD = IOD_GTE;

/** Exploratory asthenopia review threshold (never a referral trigger). */
export const ASTHENOPIA_REVIEW_THRESHOLD = ASTHENOPIA_GTE;

/** External-eye URGENT red flags (v6.4: corneal haziness + legacy urgent ids). */
export const URGENT_EXTERNAL_EYE_FLAGS = EXTERNAL_EYE_URGENT_FLAGS;

/** External-eye non-urgent review flags (v6.4 WHO Sec 3.4 triad). */
export const REVIEW_EXTERNAL_EYE_FLAGS = EXTERNAL_EYE_REVIEW_FLAGS;

/* ------------------------------------------------------------------ *
 * Label → LogMAR resolvers (STATION-SPECIFIC — never mix the maps)
 * ------------------------------------------------------------------ */

function resolveLogmar(
  snellen: string | undefined | null,
  recordedLogmar: number | null | undefined,
  map: Record<string, number>,
): number | null {
  const label = snellen?.trim();
  if (!label) return null;
  // Tolerate the WHO untestable code written with or without its full label.
  if (label === '88' || label.startsWith('88 ')) return UNTTESTABLE_LOGMAR;
  const mapped = map[label];
  if (mapped !== undefined) return mapped;
  return Number.isFinite(recordedLogmar) ? Number(recordedLogmar) : null;
}

/**
 * A numeric LogMAR score is valid only when it is finite and is **not** the
 * WHO untestable sentinel (`88`). The sentinel is an administrative code,
 * never a measured acuity value, so it must never be averaged, differenced
 * or printed as a number.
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

/** Normalizes a smart-station Snellen / WHO-88 label to LogMAR (undefined when unknown). */
export function snellenToLogmar(label: string | undefined | null): number | undefined {
  const value = label?.trim();
  if (!value) return undefined;
  if (value === '88' || value.startsWith('88 ')) return UNTTESTABLE_LOGMAR;
  return SMART_LOGMAR_MAP[value];
}

/** Paper (6 m) label → LogMAR via PAPER_LOGMAR_MAP (undefined when unknown). */
export function paperSnellenToLogmar(label: string | undefined | null): number | undefined {
  const value = label?.trim();
  if (!value) return undefined;
  if (value === '88' || value.startsWith('88 ')) return UNTTESTABLE_LOGMAR;
  return PAPER_LOGMAR_MAP[value];
}

/** Converts a smart-station Snellen label to LogMAR; null for untestable/unknown.
 * Used by App.tsx to store Smart_LogMAR_OD/OS (88 sentinel → null instead of 88). */
export function snellenLabelToLogmar(label: string | undefined | null): number | null {
  const v = snellenToLogmar(label);
  return isValidLogmar(v) ? v : null;
}

/** Worst (largest) valid smart-station LogMAR across labels; `null` when none. */
function worstValidLogmarFromLabels(labels: Array<string | undefined | null>): number | null {
  const values = labels.map(snellenToLogmar).filter((value): value is number => isValidLogmar(value));
  if (values.length === 0) return null;
  return Math.max(...values);
}

/** Worst (largest) valid paper-station LogMAR across labels; `null` when none. */
function paperWorstValidLogmarFromLabels(labels: Array<string | undefined | null>): number | null {
  const values = labels.map(paperSnellenToLogmar).filter((value): value is number => isValidLogmar(value));
  if (values.length === 0) return null;
  return Math.max(...values);
}

/** True when any smart-station label carries the WHO untestable sentinel. */
function anyUntestableLabel(labels: Array<string | undefined | null>): boolean {
  return labels.some((label) => snellenToLogmar(label) === UNTTESTABLE_LOGMAR);
}

/** True when any paper-station label carries the WHO untestable sentinel. */
function paperAnyUntestableLabel(labels: Array<string | undefined | null>): boolean {
  return labels.some((label) => paperSnellenToLogmar(label) === UNTTESTABLE_LOGMAR);
}

/* ------------------------------------------------------------------ *
 * Referral rules — STRICT comparisons (Protocol v6.4 / Law 5)
 *   6/12 (0.30) = PASS; failure is strictly `> cutoff`.
 * ------------------------------------------------------------------ */

/**
 * Smart (2 m) composite acuity referral at the 6/12 tier:
 * `worst > 0.30 || (iod !== null && iod >= 0.20) || untestable`.
 * A WHO untestable result (code 88) always refers.
 */
export function smartAcuityRefer6_12(
  odSnellen: string | undefined | null,
  osSnellen: string | undefined | null,
  iod?: number | null | undefined,
): 0 | 1 {
  const labels = [odSnellen, osSnellen];
  if (anyUntestableLabel(labels)) return 1;
  const worst = worstValidLogmarFromLabels(labels);
  if (worst !== null && worst > REFERRAL_LOGMAR_CUTOFF) return 1;
  if (typeof iod === 'number' && Number.isFinite(iod) && iod >= IOD_LOGMAR_THRESHOLD) return 1;
  return 0;
}

/**
 * Smart (2 m) PURE-acuity referral at the 6/12 tier (`worst > 0.30 || untestable`),
 * WITHOUT the IOD input — the symmetric endpoint used for κ / McNemar against
 * Station B and for the primary diagnostic-accuracy comparison.
 */
export function smartPureAcuityRefer6_12(
  odSnellen: string | undefined | null,
  osSnellen: string | undefined | null,
): 0 | 1 {
  const labels = [odSnellen, osSnellen];
  if (anyUntestableLabel(labels)) return 1;
  const worst = worstValidLogmarFromLabels(labels);
  return worst !== null && worst > REFERRAL_LOGMAR_CUTOFF ? 1 : 0;
}

/**
 * Smart (2 m) acuity referral at the exploratory 6/9.5 tier (worse eye
 * LogMAR > 0.20). A WHO untestable result (code 88) always refers.
 */
export function smartAcuityRefer6_9_5(
  odSnellen: string | undefined | null,
  osSnellen: string | undefined | null,
): 0 | 1 {
  const labels = [odSnellen, osSnellen];
  if (anyUntestableLabel(labels)) return 1;
  const worst = worstValidLogmarFromLabels(labels);
  return worst !== null && worst > APP_6_95_FAIL_GT ? 1 : 0;
}

/** Paper (6 m) Snellen referral at the 6/9 tier (worse eye LogMAR > 0.18) or untestable. */
export function snellen6mRefer6_9_5(
  odSnellen: string | undefined | null,
  osSnellen: string | undefined | null,
): 0 | 1 {
  const labels = [odSnellen, osSnellen];
  if (paperAnyUntestableLabel(labels)) return 1;
  const worst = paperWorstValidLogmarFromLabels(labels);
  return worst !== null && worst > PAPER_6_9_FAIL_GT ? 1 : 0;
}

/** Paper (6 m) acuity referral at the 6/12 tier (worse eye LogMAR > 0.30) or untestable. */
export function paperReferral6_12(
  odSnellen: string | undefined | null,
  osSnellen: string | undefined | null,
): 0 | 1 {
  const labels = [odSnellen, osSnellen];
  if (paperAnyUntestableLabel(labels)) return 1;
  const worst = paperWorstValidLogmarFromLabels(labels);
  return worst !== null && worst > REFERRAL_LOGMAR_CUTOFF ? 1 : 0;
}

/* ------------------------------------------------------------------ *
 * Re-exports (moved in Phase 2 to their focused modules)
 * ------------------------------------------------------------------ */

export {
  classifyClinicalDecision,
  computeBlurCardTier,
  type ClinicalDecision,
  type ClinicalDecisionContext,
  type ClinicalUrgency,
} from './clinicalDecision';

export {
  LINKING_VARIABLE_COUNT,
  SPSS_VARIABLE_COUNT,
  generateLinkingMatchingCSV,
  generateSPSS_CSV,
  generateSpecialistQA_CSV,
  academicStatusToCode,
  attendanceStatusToCode,
} from './spssExport';

/* ------------------------------------------------------------------ *
 * Diagnostic metrics (paper-vs-smart κ + smart-vs-reference 2×2)
 * ------------------------------------------------------------------ */

/**
 * Calculate Advanced Diagnostic Performance & Agreement Statistics:
 * 1. Cohen's Kappa (κ) between Conventional Paper (6m) and Smart Mobile (2m)
 * 2. Sensitivity (%), Specificity (%), PPV (%), NPV (%), and Accuracy (%) against Gold Standard
 *
 * Protocol v6.4: the paper↔smart agreement is the SYMMETRIC PURE-acuity rule
 * (`worst > 0.30 || untestable`, station-specific maps), and every referral
 * comparison uses the STRICT cutoff (6/12 = 0.30 is a PASS on both stations).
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

  // 1. Contingency Paper vs Smart (symmetric pure acuity, strict cutoff)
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
    const paperOd = resolveLogmar(r.Paper_Snellen_OD, r.Paper_LogMAR_OD, PAPER_LOGMAR_MAP);
    const paperOs = resolveLogmar(r.Paper_Snellen_OS, r.Paper_LogMAR_OS, PAPER_LOGMAR_MAP);
    const smartOd = resolveLogmar(r.Smart_Snellen_OD, r.Smart_LogMAR_OD, SMART_LOGMAR_MAP);
    const smartOs = resolveLogmar(r.Smart_Snellen_OS, r.Smart_LogMAR_OS, SMART_LOGMAR_MAP);
    const paperComplete = paperOd !== null && paperOs !== null;
    const smartComplete = smartOd !== null && smartOs !== null;
    if (paperComplete) paperCompleteN++;
    if (smartComplete) smartCompleteN++;
    if (!paperComplete || !smartComplete) return;

    // Compare pure visual-acuity referral outcomes only; ocular triage must not
    // contaminate the Smart method agreement. Code 88 (untestable) always refers.
    const pRef = paperReferral6_12(r.Paper_Snellen_OD, r.Paper_Snellen_OS);
    const sRef = smartPureAcuityRefer6_12(r.Smart_Snellen_OD, r.Smart_Snellen_OS);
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

  // 2. Gold Standard Validation Metrics (pure smart acuity, strict cutoff)
  let tp = 0; // Smart=1, Gold=1
  let fp = 0; // Smart=1, Gold=0
  let fn = 0; // Smart=0, Gold=1
  let tn = 0; // Smart=0, Gold=0

  const goldRecords = records.filter((r) =>
    binaryFlag(r.Gold_Standard_Confirmed) !== null && hasDocumentedReference(r) &&
    resolveLogmar(r.Smart_Snellen_OD, r.Smart_LogMAR_OD, SMART_LOGMAR_MAP) !== null &&
    resolveLogmar(r.Smart_Snellen_OS, r.Smart_LogMAR_OS, SMART_LOGMAR_MAP) !== null
  );
  const goldEvaluatedN = goldRecords.length;

  goldRecords.forEach((r) => {
    // The diagnostic-accuracy endpoint is digital PURE visual acuity alone.
    // WHO (2025) cutoff is STRICT: 6/12 (0.30) = PASS; code 88 always refers.
    const sRef = smartPureAcuityRefer6_12(r.Smart_Snellen_OD, r.Smart_Snellen_OS);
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
