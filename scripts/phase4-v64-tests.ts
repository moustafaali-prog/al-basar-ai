/**
 * Phase 4 (v6.4) verification tests: biostatistics math (Clopper–Pearson
 * exact CI, LR±, McNemar exact/Edwards, ICC(A,1), Bland–Altman, ROC AUC),
 * the four-domain engine, the SUS examiner CSV, and the PHCC blinded
 * submission helpers. Invoked from `scripts/.unit-probe.ts`.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import {
  blandAltman,
  chiSquare1DfSurvival,
  clopperPearsonCI,
  erfc,
  iccAbsoluteSingle,
  iqrOf,
  lrMinus,
  lrPlus,
  mcnemarEdwardsP,
  mcnemarExactP,
  mcnemarP,
  medianOf,
  percentileOf,
  rocAuc,
  type TwoByTwo,
} from '../src/utils/biostatisticsMath';
import { buildBiostatisticsReport } from '../src/utils/biostatisticsEngine';
import { generateSUS_Examiner_CSV } from '../src/utils/spssExport';
import {
  applyVisit2SkipRule,
  emptyClinicalEntry,
  qaEntryError,
  rosterItemFromLocalRecord,
  rosterItemFromRpcRow,
  sphericalEquivalent,
  suggestAaposCodes,
} from '../src/utils/phccSubmission';
import type { SpecialistQADuplicateRecord, StudentScreeningRecord, SUSEvaluationRecord } from '../src/types';

type Assert = (condition: boolean, message: string) => void;
const read = (relativePath: string): string => readFileSync(resolve(process.cwd(), relativePath), 'utf-8');
const close = (a: number | null, b: number, tolerance = 1e-3): boolean =>
  a !== null && Math.abs(a - b) <= tolerance;

const TABLE: TwoByTwo = { tp: 88, fp: 6, fn: 12, tn: 94 };

const baseRecord = {
  Child_ID: 'BAB-P4-001',
  Examiner_ID: 'EX-01',
  Parental_Consent: 1,
  Examination_Date: '2026-12-28T08:00:00.000Z',
  School_Name: 'الأقصى للبنات',
  School_Sector: 'U',
  School_ID: 'SCH-01',
  Grade_Level: 3,
  Age_Years: 8,
  Age_Months: 96,
  Gender: 'F',
  Wears_Glasses: 0,
  Crossover_Sequence: 'X',
  Paper_Snellen_OD: '6/6',
  Paper_LogMAR_OD: 0,
  Paper_Snellen_OS: '6/6',
  Paper_LogMAR_OS: 0,
  Paper_Time_Sec: 40,
  Paper_Referral: 0,
  Smart_Snellen_OD: '6/6',
  Smart_LogMAR_OD: 0,
  Smart_Snellen_OS: '6/6',
  Smart_LogMAR_OS: 0,
  Smart_IOD_LogMAR: 0,
  Smart_Time_Sec: 30,
  Hirschberg_Asym_mm: 0.2,
  Hirschberg_Prism_Diopters: 3,
  MRD1_Min_mm: 4.1,
  Triage_Ocular_Flag: 0,
  Asthenopia_Score: 0,
  Final_Triage_Referral: 0,
  Referral_Urgency: 'MODEL_NO_FLAG',
  Referral_PHCC: '',
  FollowUp_Status: 0,
  Spectacles_Prescribed_Fitted: 0,
  Gold_Standard_Confirmed: 99,
  // Official mirrors used by the agreement block (ΔT + Smart total time).
  Snellen6m_Time_Sec: 40,
  Smart_Acuity_Time_Sec: 30,
  Smart_Total_Time_Sec: 55,
} as unknown as StudentScreeningRecord;

export async function runPhase4V64Tests(assert: Assert): Promise<void> {
  console.log('\n=== Phase 4 v6.4: Clopper–Pearson EXACT CI (Beta inverse, not Wilson) ===');
  // Closed-form edges: 0/20 upper = 1 − (α/2)^(1/n); 20/20 lower = (α/2)^(1/n).
  const zeroEdge = 1 - 0.025 ** (1 / 20); // ≈ 0.168480
  const fullEdge = 0.025 ** (1 / 20);     // ≈ 0.831520
  const ci0 = clopperPearsonCI(0, 20);
  const ciFull = clopperPearsonCI(20, 20);
  assert(ci0 !== null && close(ci0[0], 0) && close(ci0[1], zeroEdge, 1e-4), 'CP 0/20 → [0, 1−0.025^(1/20)] closed form');
  assert(ciFull !== null && close(ciFull[1], 1) && close(ciFull[0], fullEdge, 1e-4), 'CP 20/20 → [0.025^(1/20), 1] closed form');
  const ci88 = clopperPearsonCI(88, 100);
  // Exact reference: I⁻¹₀.₀₂₅(88,13) ≈ 0.7998, I⁻¹₀.₉₇₅(89,12) ≈ 0.9364.
  assert(ci88 !== null && close(ci88[0], 0.7998, 5e-4) && close(ci88[1], 0.9364, 5e-4),
    'CP 88/100 → [0.7998, 0.9364] within ±0.0005 of the exact Beta-inverse reference');
  // CP is wider than the Wilson approximation (sanity vs a wrong method).
  const wilsonWidth = (() => {
    const z = 1.959963984540054;
    const p = 0.88;
    const n = 100;
    const d = 1 + z * z / n;
    const m = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n));
    return (2 * m) / d;
  })();
  assert(ci88 !== null && (ci88[1] - ci88[0]) > wilsonWidth, 'CP interval is strictly wider than the Wilson approximation');
  assert(clopperPearsonCI(0, 0) === null && clopperPearsonCI(5, 4) === null, 'CP rejects invalid (n, k) inputs');

  console.log('\n=== Phase 4 v6.4: LR± zero-safe + descriptive helpers ===');
  assert(close(lrPlus(TABLE)!, 0.88 / 0.06, 1e-3) && close(lrMinus(TABLE)!, 0.12 / 0.94, 1e-3),
    'LR+/LR− match hand-computed values');
  assert(lrPlus({ tp: 5, fp: 0, fn: 1, tn: 4 }) === null, 'LR+ is null (never NaN) when Sp = 1');
  assert(lrMinus({ tp: 5, fp: 1, fn: 0, tn: 4 }) === null, 'LR− is null (never NaN) when Se = 1');
  assert(close(medianOf([3, 1, 2]), 2) && close(percentileOf([1, 2, 3, 4], 90), 3.7), 'median/p90 helpers');
  const iqr = iqrOf([1, 2, 3, 4, 5]);
  assert(close(iqr.q1!, 2) && close(iqr.q3!, 4) && close(iqr.iqr!, 2), 'IQR helper');
  assert(close(erfc(0), 1, 1e-9) && close(erfc(1), 0.1573, 1e-3), 'erfc reference values');
  assert(close(chiSquare1DfSurvival(1.62)!, 0.203, 0.01), 'chi²(1) survival matches the reference value');

  console.log('\n=== Phase 4 v6.4: McNemar exact / Edwards switch ===');
  assert(mcnemarP(10, 2).method === 'exact', 'b + c = 12 < 25 → exact binomial');
  assert(mcnemarP(30, 20).method === 'edwards', 'b + c = 50 ≥ 25 → Edwards chi-square');
  // Exact two-sided p for (10, 2): 2·(1+12+66)/2^12 ≈ 0.03857.
  assert(close(mcnemarExactP(10, 2)!, 0.03857, 1e-4), 'McNemar exact p matches the combinatorial reference');
  // Edwards (30, 20): χ² = (10−1)²/50 = 1.62 → p ≈ 0.203.
  assert(close(mcnemarEdwardsP(30, 20)!, 0.203, 0.01), 'McNemar Edwards p matches the continuity-corrected reference');

  console.log('\n=== Phase 4 v6.4: ICC(A,1) absolute agreement + Bland–Altman ===');
  const iccPerfect = iccAbsoluteSingle([[1.0, 1.0], [0.5, 0.5], [0.0, 0.0]]);
  assert(iccPerfect.n === 3 && iccPerfect.icc !== null && iccPerfect.icc > 0.99, 'ICC ≈ 1 on perfect agreement');
  const iccNulls = iccAbsoluteSingle([[1.0, null], [null, 0.5], [0.4, 0.4]]);
  assert(iccNulls.n === 1 && iccNulls.icc === null, 'null/88 pairs are excluded from ICC (n counts valid pairs only)');
  const ba = blandAltman([[1.0, 0.98], [2.0, 1.98], [3.0, 2.98], [null, 0.1]]);
  assert(ba.n === 3 && close(ba.meanBias!, 0.02) && close(ba.sd!, 0, 1e-9), 'Bland–Altman bias/sd on constant difference');
  assert(ba.loaLower !== null && close(ba.loaLower, 0.02) && close(ba.loaUpper!, 0.02), 'LoA ±1.96 SD collapses to the bias');

  console.log('\n=== Phase 4 v6.4: ROC AUC ===');
  assert(rocAuc([3, 2, 1], [0.5, 0.2]).auc === 1, 'AUC = 1 on perfect separation');
  assert(rocAuc([0.1], [0.5]).auc === 0, 'AUC = 0 on reversed scores');
  assert(rocAuc([1], [1]).auc === 0.5, 'AUC = 0.5 on a tie');
  // 10 of 16 pairs ordered correctly (4+3+2+1) → AUC = 0.625.
  const roc = rocAuc([0.8, 0.6, 0.4, 0.2], [0.7, 0.5, 0.3, 0.1]);
  assert(close(roc.auc!, 0.625, 1e-9) && roc.se !== null, 'AUC 0.625 with a Hanley–McNeil SE');

  console.log('\n=== Phase 4 v6.4: four-domain engine (stratification + 88 exclusion) ===');
  const records = [
    { ...baseRecord, Child_ID: 'T1', Smart_Snellen_OD: '6/18', Smart_Snellen_OS: '6/6', Smart_Acuity_Refer_6_12: 1,
      Ref_Target_Acuity_Refractive: 1, Ref_Target_Strabismus: 0, Ref_Target_Ptosis: 0, Ref_Target_External_Eye: 0,
      CV_Capture_Method: 1, CV_Strabismus_Flag: 0, CV_Ptosis_Flag: 0,
      Ext_Eyelid_Crust_Pus: 0, Ext_Watery_Discharge: 0, Ext_Conjunctival_Redness: 0, Ext_Corneal_Haziness: 0,
      Paper_Snellen_OD: '6/18', Paper_LogMAR_OD: 0.48, Paper_Referral: 1, Snellen6m_Refer_6_12: 1,
      Smart_Untestable_Flag: 0, Smart_Total_Time_Sec: 55, Smart_Acuity_Time_Sec: 30 },
    { ...baseRecord, Child_ID: 'T2', Smart_Snellen_OD: '6/6', Smart_Acuity_Refer_6_12: 0,
      Ref_Target_Acuity_Refractive: 0, Ref_Target_Strabismus: 1, Ref_Target_Ptosis: 1, Ref_Target_External_Eye: 1,
      CV_Capture_Method: 3, CV_Strabismus_Flag: 1, CV_Ptosis_Flag: 1,
      Ext_Eyelid_Crust_Pus: 0, Ext_Watery_Discharge: 0, Ext_Conjunctival_Redness: 1, Ext_Corneal_Haziness: 0,
      Smart_Untestable_Flag: 0 },
    { ...baseRecord, Child_ID: 'T3', Smart_Snellen_OD: '88 (غير قابل للفحص - إحالة وجوبية)', Smart_LogMAR_OD: null,
      Smart_Snellen_OS: '88 (غير قابل للفحص - إحالة وجوبية)', Smart_LogMAR_OS: null,
      Smart_Acuity_Refer_6_12: 1, Smart_Untestable_Flag: 1, Ref_Target_Acuity_Refractive: 1,
      Ref_Target_Strabismus: 0, Ref_Target_Ptosis: 0, Ref_Target_External_Eye: 0,
      CV_Capture_Method: 0, CV_Strabismus_Flag: 0, CV_Ptosis_Flag: 0,
      // An untestable child (88) is referred operationally as well.
      Snellen6m_Refer_6_12: 1,
      Ext_Eyelid_Crust_Pus: 0, Ext_Watery_Discharge: 0, Ext_Conjunctival_Redness: 0, Ext_Corneal_Haziness: 0 },
    { ...baseRecord, Child_ID: 'T4', Smart_Acuity_Refer_6_12: 0, Ref_Target_Acuity_Refractive: 2,
      Ref_Target_Strabismus: 1, Ref_Target_Ptosis: 0, Ref_Target_External_Eye: 9, CV_Capture_Method: 4 },
  ] as unknown as StudentScreeningRecord[];
  const report = buildBiostatisticsReport(records);
  const acuity = report.domains.acuity;
  assert(acuity.table.tp === 2 && acuity.table.fn === 0 && acuity.table.tn === 1 && acuity.table.fp === 0,
    'Domain 1 (composite incl. IOD) 2×2 counts');
  assert(acuity.indeterminateN === 1 && acuity.notVerifiedN === 0, 'Domain 1 counts indeterminate reference code 2');
  assert(report.acuityParallel.pureExcludingUntestable.evaluableN === 2, 'Untestable (88) records are excluded from the parallel analysis');
  assert(report.acuityParallel.roc.auc !== null, 'ROC AUC computes over valid worse-eye LogMAR values');
  const strab = report.domains.strabismus;
  assert(strab.refusedN === 1 && strab.failedN === 1, 'Capture methods 0 (refused) and 4 (failed) are excluded and reported');
  assert(strab.auto !== null && strab.auto.evaluableN === 1 && strab.auto.table.tn === 1, 'Auto-CV (1/2) stratum scored');
  assert(strab.tap !== null && strab.tap.table.tp === 1 && strab.tap.evaluableN === 1, 'Tap-Caliper (3) stratum scored separately');
  assert(report.domains.ptosis.tap !== null && report.domains.ptosis.tap.table.tp === 1, 'Ptosis tap stratum scored');
  const ext = report.domains.externalEye;
  assert(ext.table.tp === 1 && ext.table.tn === 2 && ext.notVerifiedN === 1, 'Domain 4 derives positives from the Ext_* flags');
  assert(report.agreement.icc.n === 3 && report.agreement.blandAltman.n === 3,
    'Both-eyes-88 pair is excluded from ICC/Bland–Altman (SysMis never imputed)');
  assert(report.agreement.ladderOffsetNote.includes('+0.02 LogMAR'), 'Ladder-rounding offset note is displayed');
  assert(report.agreement.deltaT.n === 4 && report.agreement.smartTotalTime.n === 4, 'ΔT and Smart total-time samples counted');
  // T1 + T3 carry Snellen6m_Refer_6_12 = 1; T2/T4 are not referred.
  assert(report.pathway.referredN === 2 && report.pathway.screenedN === 4, 'Referral pathway counts');

  console.log('\n=== Phase 4 v6.4: SUS examiner CSV (12 official variables) ===');
  const sus: SUSEvaluationRecord = {
    id: 'SUS-001', examinerId: 'EX-01', examinerName: 'فاحص', phccOrHospital: 'مركز',
    role: 'ممرض', evaluationDate: '2026-12-28T09:00:00.000Z',
    answers: [5, 4, 3, 2, 1, 5, 4, 3, 2, 9], susScore: 72.5, grade: 'g', acceptability: 'a', notes: 'n',
  };
  const susCsv = generateSUS_Examiner_CSV([sus]);
  assert(susCsv.charCodeAt(0) === 0xFEFF, 'SUS CSV starts with the UTF-8 BOM');
  const susHeaders = susCsv.split('\n')[0].replace(/^\uFEFF/, '').split(',');
  assert(susHeaders.length === 12, `SUS CSV has ${susHeaders.length} columns (expected 12)`);
  assert(susHeaders.join(',') === 'Examiner_ID,Q1,Q2,Q3,Q4,Q5,Q6,Q7,Q8,Q9,Q10,SUS_Total_Score',
    'SUS CSV header matches the official 12-variable contract exactly');
  const susCells = susCsv.split('\n')[1].split(',');
  assert(susCells[0] === '"EX-01"', 'Examiner_ID exported');
  assert(susCells[10] === '', 'Out-of-range answer (9) becomes blank (guarded)');
  assert(susCells[11] === '72.5', 'SUS_Total_Score exported');

  console.log('\n=== Phase 4 v6.4: PHCC helpers (QA validation, skip rule, AAPOS) ===');
  assert(qaEntryError('SPEC-01', 'SPEC-02') === null, 'Valid distinct QA ids pass');
  assert(qaEntryError('SPEC-01', 'SPEC-01') !== null, 'Self-match is rejected');
  assert(qaEntryError('SPEC-01', 'SPEC-06') !== null, 'Invalid SPEC format is rejected');
  assert(qaEntryError('SPEC-01', '') !== null, 'Missing QA id is rejected');
  const skip = applyVisit2SkipRule({
    attendance: 0, provider: 2, diagnostic: 1, transfer: 1, phone: 3,
    tier2: 1, prescribed: 1, dispensed: 3, days: 14, academic: 1,
  });
  assert(skip.provider === 0 && skip.diagnostic === 0 && skip.transfer === 0 && skip.phone === 0
    && skip.tier2 === 0 && skip.prescribed === 0 && skip.dispensed === 0 && skip.days === null,
    'Visit-2 skip rule zeroes the dependents and keeps Days NULL');
  assert(applyVisit2SkipRule({ ...skip, attendance: 1 }).provider === 0, 'Non-zero attendance passes through untouched');
  assert(close(sphericalEquivalent('-3.00', '-1.00'), -3.5), 'SE = Sph + Cyl/2');
  const sugg = suggestAaposCodes({
    ...emptyClinicalEntry, odBcva: '6/6', osBcva: '6/18', coverDelta: 10, clinicalMrd1: 2.4, anteriorNormal: false,
  });
  assert(sugg.acuity === 1 && sugg.strabismus === 1 && sugg.ptosis === 1 && sugg.externalEye === 1,
    'AAPOS suggestions derive from the raw clinical entry');
  assert(suggestAaposCodes({ ...emptyClinicalEntry, odBcva: '6/6' }).acuity === 0, 'Passing BCVA suggests 0');
  const item = rosterItemFromRpcRow({
    child_id: 'C1', child_name: 'ن', school_id: 'SCH-01', school_name: 'م',
    age_months: 96, grade_level: 3, biological_sex: 'F', examination_date: 'd',
    ref_specialist_id: 'SPEC-01', gold_standard_confirmed: 1, gold_standard_date: 'd',
    ref_target_acuity_refractive: 1, ref_target_strabismus: 0, ref_target_ptosis: 0, ref_target_external_eye: 0,
    visit2_eligible: true,
    followup_attendance_status: 1, followup_provider_type: 0, followup_diagnostic_done: 1,
    followup_transfer_dropout_flag: 0, followup_phone_attempts: 0, tier2_cycloplegic_done: 0,
    spectacles_prescribed: 0, spectacles_dispensed_source: 0, days_to_dispensing: null, academic_status_note: 0,
  });
  assert(item.visit2Eligible && !('smart_logmar_od' in (item as object)) && !('paper_logmar_od' in (item as object)),
    'Roster view-model carries no Station B/C fields');
  const localItem = rosterItemFromLocalRecord({ ...baseRecord, Child_ID: 'C2', Gold_Standard_Confirmed: 0 });
  assert(localItem.visit2Eligible === true, 'Local roster eligibility follows gold_standard_confirmed');

  console.log('\n=== Phase 4 v6.4: source-level controls ===');
  const phccSource = read('src/components/PHCCVerificationPage.tsx');
  assert(phccSource.includes('submit_phcc_verification') && phccSource.includes('fetchPhccBlindedRoster'),
    'PHCC page uses the blinded RPC pair');
  assert(!phccSource.includes('upsertScreeningRecord'), 'PHCC page never writes records directly');
  assert(!phccSource.includes('PVA/UVA: {blindingOn'), 'No blinding toggle that could reveal Station B/C scores');
  assert(!phccSource.includes('masked؟') && phccSource.includes('هل الفحص المرجعي معمّى عن نتائج المدرسة؟'),
    'Mixed-language blinding label fixed');
  assert(phccSource.includes('qaEntryError') && phccSource.includes('applyVisit2SkipRule'),
    'QA validation + Visit-2 skip rule wired into the page');
  const masterSource = read('src/components/MasterDatabaseAndStatistics.tsx');
  assert(masterSource.includes('buildBiostatisticsReport') && masterSource.includes('generateSUS_Examiner_CSV')
    && masterSource.includes('generateSpecialistQA_CSV'), 'Statistics dashboard uses the engine + both new CSVs');
  const adminSource = read('src/components/AdminDashboard.tsx');
  assert(adminSource.includes('handleExportSusExaminer') && adminSource.includes('handleExportQa'),
    'Admin dashboard offers the SUS + QA exports');
  for (const file of ['src/utils/biostatisticsMath.ts', 'src/utils/biostatisticsEngine.ts', 'src/utils/phccSubmission.ts']) {
    assert(read(file).split(/\r?\n/).length <= 350, `${file} respects the Law-9 350-line budget`);
  }
}
