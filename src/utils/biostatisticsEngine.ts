/**
 * Protocol v6.4 — Biostatistics ENGINE (Phase 4): formats the four diagnostic
 * domains, the paper↔smart agreement block, referral-pathway M&E and the SUS
 * summary. Thresholds come from the frozen protocolV64 stack; pure math lives
 * in biostatisticsMath.ts (Law 9).
 */

import type {
  SpecialistQADuplicateRecord,
  StudentScreeningRecord,
  SUSEvaluationRecord,
} from '../types';
import {
  paperReferral6_12,
  paperSnellenToLogmar,
  smartAcuityRefer6_12,
  smartPureAcuityRefer6_12,
  snellenLabelToLogmar,
  worseEyeLogMAR,
} from './acuityMath';
import {
  accuracyOf,
  blandAltman,
  clopperPearsonCI,
  cohensKappa,
  iccAbsoluteSingle,
  iqrOf,
  lrMinus,
  lrPlus,
  meanOf,
  medianOf,
  mcnemarP,
  npvOf,
  percentileOf,
  ppvOf,
  rocAuc,
  sdOf,
  sensitivityOf,
  specificityOf,
  type BlandAltmanResult,
  type TwoByTwo,
} from './biostatisticsMath';
const LADDER_OFFSET_NOTE =
  'ملاحظة منهجية: يوجد إزاحة تقريب سلّمي بنحو +0.02 LogMAR بين المحطتين (0.78/0.48/0.18 ورقياً مقابل 0.80/0.50/0.20 رقمياً)؛ فسّرها عند قراءة Bland–Altman وICC.';

const emptyTable = (): TwoByTwo => ({ tp: 0, fp: 0, fn: 0, tn: 0 });
const finite = (v: unknown): v is number => Number.isFinite(v);

export interface DomainAccuracy {
  domain: 'acuity' | 'strabismus' | 'ptosis' | 'external_eye';
  table: TwoByTwo;
  evaluableN: number;
  indeterminateN: number;
  notApplicableN: number;
  notVerifiedN: number;
  sensitivity: number | null; specificity: number | null;
  ppv: number | null; npv: number | null; accuracy: number | null;
  lrPlus: number | null; lrMinus: number | null;
  ci: { sensitivity: [number, number] | null; specificity: [number, number] | null; ppv: [number, number] | null; npv: [number, number] | null };
}
export interface CaptureStratification {
  refusedN: number; // CV_Capture_Method = 0 (photo consent refused) excluded from the 2×2
  failedN: number;  // CV_Capture_Method = 4 (capture failure) excluded from the 2×2
  auto: DomainAccuracy | null; // CV_Capture_Method 1/2
  tap: DomainAccuracy | null;  // CV_Capture_Method 3 (human tap caliper)
}
export interface PaperSmartAgreement {
  pairedN: number; table: TwoByTwo;
  kappa: number | null; observedAgreement: number | null;
  mcnemar: { b: number; c: number; p: number | null; method: 'exact' | 'edwards' };
  icc: { icc: number | null; n: number };
  blandAltman: BlandAltmanResult; ladderOffsetNote: string;
  deltaT: { n: number; median: number | null; mean: number | null };
  smartTotalTime: { n: number; median: number | null; p90: number | null };
}
export interface ReferralPathway {
  screenedN: number; referredN: number;
  attendanceCounts: Record<string, number>;
  attendedN: number; prescribedN: number; dispensedGovN: number;
  dispensingRate: number | null; medianDaysToDispensing: number | null;
  transferN: number; dropoutN: number; trueLossN: number;
}
export interface SusSummary {
  n: number; mean: number | null; sd: number | null; median: number | null;
  q1: number | null; q3: number | null; iqr: number | null;
}
export interface QaSummary { duplicates: number; agreeingN: number; agreementRate: number | null }
export interface BiostatisticsReport {
  screenedN: number;
  domains: {
    acuity: DomainAccuracy; strabismus: CaptureStratification;
    ptosis: CaptureStratification; externalEye: DomainAccuracy;
  };
  acuityParallel: {
    pureWithIod: DomainAccuracy; pureExcludingIod: DomainAccuracy; pureExcludingUntestable: DomainAccuracy;
    roc: { auc: number | null; se: number | null; nPositive: number; nNegative: number };
  };
  agreement: PaperSmartAgreement; pathway: ReferralPathway; sus: SusSummary; qa: QaSummary;
}

/* ---- Reference-target buckets (0/1 evaluable · 2 indet · 8 N/A · 9/absent) ---- */

type RefBucket = 'evaluable' | 'indeterminate' | 'notApplicable' | 'notVerified';

const bucketRefTarget = (value: number | null | undefined): RefBucket => {
  if (value === 0 || value === 1) return 'evaluable';
  if (value === 2) return 'indeterminate';
  if (value === 8) return 'notApplicable';
  return 'notVerified';
};

const externalEyePositive = (record: StudentScreeningRecord): boolean =>
  record.Ext_Eyelid_Crust_Pus === 1 || record.Ext_Watery_Discharge === 1
  || record.Ext_Conjunctival_Redness === 1 || record.Ext_Corneal_Haziness === 1;

function finishDomain(
  domain: DomainAccuracy['domain'],
  table: TwoByTwo,
  indeterminateN: number,
  notApplicableN: number,
  notVerifiedN: number,
): DomainAccuracy {
  return {
    domain,
    table,
    evaluableN: table.tp + table.fp + table.fn + table.tn,
    indeterminateN, notApplicableN, notVerifiedN,
    sensitivity: sensitivityOf(table), specificity: specificityOf(table),
    ppv: ppvOf(table), npv: npvOf(table), accuracy: accuracyOf(table),
    lrPlus: lrPlus(table), lrMinus: lrMinus(table),
    ci: {
      sensitivity: clopperPearsonCI(table.tp, table.tp + table.fn), specificity: clopperPearsonCI(table.tn, table.tn + table.fp),
      ppv: clopperPearsonCI(table.tp, table.tp + table.fp), npv: clopperPearsonCI(table.tn, table.tn + table.fn),
    },
  };
}
/** Shared 2×2 builder: app index vs reference code, with all bucket counts. */
function buildDomain(
  domain: DomainAccuracy['domain'],
  records: StudentScreeningRecord[],
  appPositive: (record: StudentScreeningRecord) => boolean | null,
  refCode: (record: StudentScreeningRecord) => number | null | undefined,
): DomainAccuracy {
  const table = emptyTable();
  let indeterminateN = 0;
  let notApplicableN = 0;
  let notVerifiedN = 0;
  for (const record of records) {
    const bucket = bucketRefTarget(refCode(record));
    if (bucket === 'indeterminate') { indeterminateN += 1; continue; }
    if (bucket === 'notApplicable') { notApplicableN += 1; continue; }
    if (bucket === 'notVerified') { notVerifiedN += 1; continue; }
    const appIndex = appPositive(record);
    if (appIndex === null) continue; // app index unavailable → skip silently
    const refPositive = refCode(record) === 1;
    if (appIndex && refPositive) table.tp += 1;
    else if (appIndex && !refPositive) table.fp += 1;
    else if (!appIndex && refPositive) table.fn += 1;
    else table.tn += 1;
  }
  return finishDomain(domain, table, indeterminateN, notApplicableN, notVerifiedN);
}
/** Domain 2/3 stratification: methods 0 (refused) and 4 (failed) excluded. */
function buildCaptureStratification(
  records: StudentScreeningRecord[],
  appPositive: (record: StudentScreeningRecord) => boolean | null,
  refCode: (record: StudentScreeningRecord) => number | null | undefined,
): CaptureStratification {
  const refusedN = records.filter((r) => r.CV_Capture_Method === 0).length;
  const failedN = records.filter((r) => r.CV_Capture_Method === 4).length;
  const usable = records.filter((r) => r.CV_Capture_Method !== 0 && r.CV_Capture_Method !== 4);
  const auto = buildDomain('strabismus', usable.filter(
    (r) => r.CV_Capture_Method === 1 || r.CV_Capture_Method === 2,
  ), appPositive, refCode);
  const tap = buildDomain('strabismus', usable.filter((r) => r.CV_Capture_Method === 3), appPositive, refCode);
  return {
    refusedN, failedN,
    auto: auto.evaluableN > 0 ? auto : null,
    tap: tap.evaluableN > 0 ? tap : null,
  };
}
/** Paper↔smart agreement: symmetric PURE acuity + ICC/BA + durations. */
function buildAgreement(records: StudentScreeningRecord[]): PaperSmartAgreement {
  const table = emptyTable();
  let pairedN = 0;
  const iccPairs: Array<[number | null, number | null]> = [];
  const deltaT: number[] = [];
  const smartTotal: number[] = [];

  for (const record of records) {
    const paperRefer = paperReferral6_12(record.Paper_Snellen_OD, record.Paper_Snellen_OS);
    const smartRefer = smartPureAcuityRefer6_12(record.Smart_Snellen_OD, record.Smart_Snellen_OS);
    const paperUsable = paperRefer !== null
      && (paperSnellenToLogmar(record.Paper_Snellen_OD) !== undefined
        || paperSnellenToLogmar(record.Paper_Snellen_OS) !== undefined);
    const smartUsable = smartRefer !== null
      && (record.Smart_Snellen_OD?.trim() || record.Smart_Snellen_OS?.trim());
    if (!paperUsable || !smartUsable) continue;
    pairedN += 1;
    if (paperRefer === 1 && smartRefer === 1) table.tp += 1;
    else if (paperRefer === 1 && smartRefer === 0) table.fp += 1;
    else if (paperRefer === 0 && smartRefer === 1) table.fn += 1;
    else table.tn += 1;
    iccPairs.push([
      worseEyeLogMAR(paperSnellenToLogmar(record.Paper_Snellen_OD) ?? null, paperSnellenToLogmar(record.Paper_Snellen_OS) ?? null),
      worseEyeLogMAR(snellenLabelToLogmar(record.Smart_Snellen_OD), snellenLabelToLogmar(record.Smart_Snellen_OS)),
    ]);
    if (finite(record.Snellen6m_Time_Sec) && (record.Snellen6m_Time_Sec ?? 0) > 0
      && finite(record.Smart_Acuity_Time_Sec) && (record.Smart_Acuity_Time_Sec ?? 0) > 0) {
      deltaT.push((record.Snellen6m_Time_Sec ?? 0) - (record.Smart_Acuity_Time_Sec ?? 0));
    }
    if (finite(record.Smart_Total_Time_Sec)) smartTotal.push(record.Smart_Total_Time_Sec ?? 0);
  }

  const { kappa, po } = cohensKappa(table);
  const mcnemar = mcnemarP(table.fp, table.fn);
  return {
    pairedN, table, kappa, observedAgreement: po,
    mcnemar: { b: table.fp, c: table.fn, p: mcnemar.p, method: mcnemar.method },
    icc: iccAbsoluteSingle(iccPairs),
    blandAltman: blandAltman(iccPairs),
    ladderOffsetNote: LADDER_OFFSET_NOTE,
    deltaT: { n: deltaT.length, median: medianOf(deltaT), mean: meanOf(deltaT) },
    smartTotalTime: { n: smartTotal.length, median: medianOf(smartTotal), p90: percentileOf(smartTotal, 90) },
  };
}
function buildPathway(records: StudentScreeningRecord[]): ReferralPathway {
  const attendanceCounts: Record<string, number> = {};
  for (const code of [0, 1, 2, 3, 4, 5]) attendanceCounts[String(code)] = 0;
  for (const record of records) {
    const code = record.FollowUp_Attendance_Status;
    if (code !== undefined && code !== null && code >= 0 && code <= 5) attendanceCounts[String(code)] += 1;
  }
  const prescribedN = records.filter((r) => r.Spectacles_Prescribed === 1).length;
  const dispensedGovN = records.filter(
    (r) => r.Spectacles_Dispensed_Source === 1 || r.Spectacles_Dispensed_Source === 2,
  ).length;
  const days = records.map((r) => r.Days_to_Dispensing).filter(finite) as number[];
  return {
    screenedN: records.length,
    referredN: records.filter((r) => r.AlBasar_Composite_Refer_6_12 === 1 || r.Snellen6m_Refer_6_12 === 1).length,
    attendanceCounts,
    attendedN: attendanceCounts['1'] ?? 0,
    prescribedN,
    dispensedGovN,
    dispensingRate: prescribedN > 0 ? dispensedGovN / prescribedN : null,
    medianDaysToDispensing: medianOf(days),
    transferN: records.filter((r) => r.FollowUp_Transfer_Dropout_Flag === 1).length,
    dropoutN: records.filter((r) => r.FollowUp_Transfer_Dropout_Flag === 2).length,
    trueLossN: records.filter((r) => r.FollowUp_Attendance_Status === 5).length,
  };
}
function buildSusSummary(evaluations: SUSEvaluationRecord[]): SusSummary {
  const scores = evaluations.map((e) => e.susScore).filter(finite);
  const { q1, q3, iqr } = iqrOf(scores);
  return { n: scores.length, mean: meanOf(scores), sd: sdOf(scores), median: medianOf(scores), q1, q3, iqr };
}
function buildQaSummary(
  records: StudentScreeningRecord[],
  qaDuplicates: SpecialistQADuplicateRecord[],
): QaSummary {
  if (qaDuplicates.length === 0) return { duplicates: 0, agreeingN: 0, agreementRate: null };
  const byChild = new Map(records.map((r) => [r.Child_ID, r]));
  let agreeingN = 0;
  for (const qa of qaDuplicates) {
    const primary = byChild.get(qa.Child_ID);
    if (!primary) continue;
    if (primary.Ref_Target_Acuity_Refractive === qa.QA_Ref_Target_Acuity_Refractive
      && primary.Ref_Target_Strabismus === qa.QA_Ref_Target_Strabismus
      && primary.Ref_Target_Ptosis === qa.QA_Ref_Target_Ptosis
      && primary.Ref_Target_External_Eye === qa.QA_Ref_Target_External_Eye) agreeingN += 1;
  }
  // Exact code-for-code agreement between the primary and QA specialist.
  return { duplicates: qaDuplicates.length, agreeingN, agreementRate: agreeingN / qaDuplicates.length };
}
export function buildBiostatisticsReport(
  records: StudentScreeningRecord[],
  options?: { susEvaluations?: SUSEvaluationRecord[]; qaDuplicates?: SpecialistQADuplicateRecord[] },
): BiostatisticsReport {
  // Domain 1: primary acuity/refractive (composite #46 incl. IOD).
  const acuity = buildDomain(
    'acuity',
    records,
    (r) => (r.Smart_Acuity_Refer_6_12 === 0 || r.Smart_Acuity_Refer_6_12 === 1
      ? r.Smart_Acuity_Refer_6_12 === 1
      : smartAcuityRefer6_12(r.Smart_Snellen_OD, r.Smart_Snellen_OS, r.Smart_IOD_LogMAR) === 1),
    (r) => r.Ref_Target_Acuity_Refractive,
  );

  // Parallel sensitivity analyses (pure acuity / no-IOD / no-untestable).
  const pureParallel = (excludeUntestable: boolean): DomainAccuracy => buildDomain(
    'acuity',
    excludeUntestable ? records.filter((r) => r.Smart_Untestable_Flag !== 1) : records,
    (r) => smartPureAcuityRefer6_12(r.Smart_Snellen_OD, r.Smart_Snellen_OS) === 1,
    (r) => r.Ref_Target_Acuity_Refractive,
  );

  const refPositiveScores: number[] = [];
  const refNegativeScores: number[] = [];
  for (const record of records) {
    if (record.Ref_Target_Acuity_Refractive !== 0 && record.Ref_Target_Acuity_Refractive !== 1) continue;
    const worse = worseEyeLogMAR(snellenLabelToLogmar(record.Smart_Snellen_OD), snellenLabelToLogmar(record.Smart_Snellen_OS));
    if (worse === null) continue;
    if (record.Ref_Target_Acuity_Refractive === 1) refPositiveScores.push(worse);
    else refNegativeScores.push(worse);
  }

  const externalEyeDomain = buildDomain(
    'external_eye',
    records,
    (r) => (externalEyePositive(r) ? true
      : (r.Ext_Eyelid_Crust_Pus !== undefined || r.Ext_Watery_Discharge !== undefined
        || r.Ext_Conjunctival_Redness !== undefined || r.Ext_Corneal_Haziness !== undefined
        || r.WHO_Screening?.externalEyeScreenCompleted) ? false : null),
    (r) => r.Ref_Target_External_Eye,
  );

  const cvDomain = (flag: 'CV_Strabismus_Flag' | 'CV_Ptosis_Flag', ref: (r: StudentScreeningRecord) => number | null | undefined) =>
    buildCaptureStratification(records, (r) => (r[flag] === 0 || r[flag] === 1 ? r[flag] === 1 : null), ref);

  return {
    screenedN: records.length,
    domains: {
      acuity,
      strabismus: cvDomain('CV_Strabismus_Flag', (r) => r.Ref_Target_Strabismus),
      ptosis: cvDomain('CV_Ptosis_Flag', (r) => r.Ref_Target_Ptosis),
      externalEye: externalEyeDomain,
    },
    acuityParallel: {
      pureWithIod: acuity,
      pureExcludingIod: pureParallel(false),
      pureExcludingUntestable: pureParallel(true),
      roc: rocAuc(refPositiveScores, refNegativeScores),
    },
    agreement: buildAgreement(records),
    pathway: buildPathway(records),
    sus: buildSusSummary(options?.susEvaluations ?? []),
    qa: buildQaSummary(records, options?.qaDuplicates ?? []),
  };
}
