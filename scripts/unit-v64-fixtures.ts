/**
 * Protocol v6.4 — Gate 2 fixed-value unit fixtures (Phase 6).
 *
 * Deterministic, dependency-free clinical/statistical fixtures used by BOTH
 * `npm run test:unit` and `npm run verify:v64` (the CI-friendly static gate).
 * Every expected value is an exact hand-computed reference — never a snapshot
 * of the implementation's own output.
 */
import {
  OFFICIAL_SPSS_COLUMNS,
  SPSS_VARIABLE_COUNT,
  generateSPSS_CSV,
} from '../src/utils/spssExport';
import {
  computeBlurCardTier,
  isReferLogmarStrict,
} from '../src/utils/clinicalDecision';
import {
  paperReferral6_12,
  paperSnellenToLogmar,
  smartAcuityRefer6_12,
  smartAcuityRefer6_9_5,
  smartPureAcuityRefer6_12,
  snellenLabelToLogmar,
  snellenToLogmar,
} from '../src/utils/acuityMath';
import {
  accuracyOf,
  blandAltman,
  clopperPearsonCI,
  cohensKappa,
  iccAbsoluteSingle,
  lrMinus,
  lrPlus,
  mcnemarP,
  npvOf,
  ppvOf,
  rocAuc,
  sensitivityOf,
  specificityOf,
} from '../src/utils/biostatisticsMath';
import {
  HANDOFF_TOKEN_PREFIX,
  buildHandoffToken,
  parseHandoffToken,
} from '../src/utils/handoffToken';
import type { StudentScreeningRecord } from '../src/types';

type Assert = (condition: boolean, message: string) => void;

const EPS = 1e-6;
const near = (actual: number | null | undefined, expected: number, tol = EPS): boolean =>
  typeof actual === 'number' && Number.isFinite(actual) && Math.abs(actual - expected) <= tol;

const OFFICIAL_79 = [
  'School_ID', 'Child_ID', 'Examiner_ID_Paper', 'Examiner_ID_AI', 'Device_ID',
  'Device_Model', 'OS_Version', 'Browser_Version', 'App_Build_Version', 'CV_Engine_Version',
  'Exam_Date_Time', 'Calibration_Date_Operator', 'Calib_Session_Valid', 'Calib_pxPerMM', 'Testing_Dist_m',
  'Ambient_Lux', 'Screen_Luminance_cd_m2', 'School_Sector', 'School_Coverage_Mode', 'Consent_Vision',
  'Consent_Flash_Photo', 'Grade_Level', 'Age_Months', 'Biological_Sex', 'Baseline_Spectacle_Use',
  'Baseline_Spectacle_Source', 'Random_Block_Seq', 'Exam_Period_AI', 'Optotype_Chart_AgeRule',
  'Pre_Has_Diabetes', 'Pre_Eye_Pain_Itching', 'Pre_Parent_Teacher_Concern',
  'Snellen6m_LogMAR_OD', 'Snellen6m_LogMAR_OS', 'Snellen6m_LogMAR_Worse', 'Snellen6m_Untestable_Flag',
  'Snellen6m_Refer_6_12', 'Snellen6m_Refer_6_9_5', 'Snellen6m_Time_Sec',
  'Smart_LogMAR_OD', 'Smart_LogMAR_OS', 'Smart_LogMAR_Worse', 'Smart_IOD_LogMAR',
  'Smart_Untestable_Flag', 'Smart_Untestable_Reason', 'Smart_Acuity_Refer_6_12', 'Smart_Acuity_Refer_6_9_5',
  'Smart_Acuity_Time_Sec',
  'Hirschberg_Nasal_Asym_mm', 'Hirschberg_Prism_Delta', 'CV_Strabismus_Flag', 'MRD1_Min_mm',
  'CV_Ptosis_Flag', 'CV_Capture_Method', 'CV_Failure_Retry_Count', 'Smart_Total_Time_Sec',
  'Ext_Eyelid_Crust_Pus', 'Ext_Watery_Discharge', 'Ext_Conjunctival_Redness', 'Ext_Corneal_Haziness',
  'Local_Asthenopia_Score', 'AlBasar_Composite_Refer_6_12', 'Actual_Referral_Issued', 'Blur_Card_Tier',
  'Ref_Specialist_ID', 'Ref_Target_Acuity_Refractive', 'Ref_Target_Strabismus', 'Ref_Target_Ptosis',
  'Ref_Target_External_Eye', 'FollowUp_Attendance_Status', 'FollowUp_Provider_Type',
  'FollowUp_Diagnostic_Done', 'FollowUp_Transfer_Dropout_Flag', 'FollowUp_Phone_Attempts',
  'Tier2_Cycloplegic_Done', 'Spectacles_Prescribed', 'Spectacles_Dispensed_Source',
  'Days_to_Dispensing', 'Academic_Status_Note',
];

const BASE_RECORD = {
  Child_ID: 'BAB-FIX-001',
  Child_Name: 'اسم-اختباري-محجوب',
  Examiner_ID: 'EX-01',
  Paper_Examiner_ID: 'PAPER-01',
  Smart_Examiner_ID: 'AI-01',
  Device_ID: 'DEV-01',
  Parental_Consent: 1,
  Consent_Flash_Photo: 0,
  Examination_Date: '2026-12-29T08:00:00.000Z',
  School_Name: 'مدرسة تجريبية',
  School_Sector: 'حكومي حضري',
  School_ID: 'SCH-01',
  School_Coverage_Mode: 'URBAN',
  Grade_Level: 2,
  Age_Years: 7,
  Age_Months: 84,
  Gender: 'ذكر',
  Wears_Glasses: 0,
  Snellen6m_LogMAR_OD: 0,
  Snellen6m_LogMAR_OS: 0,
  Snellen6m_LogMAR_Worse: 0,
  Snellen6m_Untestable_Flag: 0,
  Snellen6m_Refer_6_12: 0,
  Snellen6m_Refer_6_9_5: 0,
  Smart_LogMAR_OD: 0,
  Smart_LogMAR_OS: 0,
  Smart_LogMAR_Worse: 0,
  Smart_IOD_LogMAR: 0,
  Smart_Untestable_Flag: 0,
  Smart_Acuity_Refer_6_12: 0,
  Smart_Acuity_Refer_6_9_5: 0,
  Hirschberg_Asym_mm: null,
  Hirschberg_Prism_Diopters: null,
  MRD1_Min_mm: null,
  Asthenopia_Score: 0,
  Blur_Card_Tier: 0,
  Ext_Eyelid_Crust_Pus: 0,
  Ext_Watery_Discharge: 0,
  Ext_Conjunctival_Redness: 0,
  Ext_Corneal_Haziness: 0,
} as unknown as StudentScreeningRecord;

export async function runV64Fixtures(assert: Assert): Promise<void> {
  console.log('\n=== Gate 2 fixtures: WHO 6/12 cutoff (> 0.30, never >=) ===');
  assert(snellenToLogmar('6/12') === 0.30, 'Smart 6/12 maps to LogMAR 0.30');
  assert(snellenToLogmar('6/18') === 0.50, 'Smart 6/18 maps to LogMAR 0.50');
  assert(paperSnellenToLogmar('6/18') === 0.48, 'Paper 6/18 maps to LogMAR 0.48');
  assert(paperSnellenToLogmar('6/9') === 0.18, 'Paper 6/9 maps to LogMAR 0.18');
  assert(smartPureAcuityRefer6_12('6/12', '6/12') === 0, '6/12 (0.30) = PASS (0)');
  assert(smartPureAcuityRefer6_12('6/18', '6/6') === 1, '6/18 (0.50) = REFER (1)');
  assert(paperReferral6_12('6/12', '6/12') === 0, 'Paper 6/12 (0.30) = PASS (0)');
  assert(paperReferral6_12('6/18', '6/6') === 1, 'Paper 6/18 (0.48) = REFER (1)');
  assert(smartAcuityRefer6_9_5('6/9.5', '6/6') === 0, '6/9.5 (0.20) = PASS at the exploratory > 0.20 tier');
  assert(smartAcuityRefer6_9_5('6/12', '6/6') === 1, '6/12 (0.30) fails the exploratory 6/9.5 tier');
  assert(smartAcuityRefer6_12('6/9.5', '6/6', 0) === 0, '6/9.5 alone is NOT a 6/12 composite referral');
  assert(smartAcuityRefer6_12('6/6', '6/12', 0) === 0, '0.30 boundary is not a referral');
  assert(isReferLogmarStrict(0.30) === false && isReferLogmarStrict(0.31) === true,
    'Strict > 0.30 helper separates pass from referral');
  assert(snellenLabelToLogmar('88') === null, 'WHO code 88 never becomes a numeric LogMAR');
  assert(smartPureAcuityRefer6_12('88', '6/6') === 1, 'WHO code 88 always refers');

  console.log('\n=== Gate 2 fixtures: Blur_Card_Tier 0/1/2/3 ===');
  assert(computeBlurCardTier({ worstLogmar: 0.10, iod: 0 }) === 0, 'Fixture Tier 0: healthy pass');
  assert(computeBlurCardTier({ worstLogmar: 0.50 }) === 1, 'Fixture Tier 1: 6/18');
  assert(computeBlurCardTier({ worstLogmar: 0, iod: 0.20 }) === 1, 'Fixture Tier 1: IOD 0.20');
  assert(computeBlurCardTier({ worstLogmar: 0.60 }) === 2, 'Fixture Tier 2: 6/24');
  assert(computeBlurCardTier({ worstLogmar: 0.80 }) === 3, 'Fixture Tier 3: 6/36 (0.80)');
  assert(computeBlurCardTier({ worstLogmar: null, untestable: true }) === 3, 'Fixture Tier 3: untestable 88');
  assert(computeBlurCardTier({ worstLogmar: 0, externalEyeFindings: ['EXT_CORNEAL_HAZINESS'] }) === 3,
    'Fixture Tier 3: corneal haziness');
  assert(computeBlurCardTier({ worstLogmar: 0, hirschbergMM: 1.0 }) === 3, 'Fixture Tier 3: Hirschberg 1.0 mm');
  assert(computeBlurCardTier({ worstLogmar: 0, mrd1MM: 2.4 }) === 3, 'Fixture Tier 3: MRD1 2.4 mm');

  console.log('\n=== Gate 2 fixtures: WHO 88 -> SysMis + exact 79-column export ===');
  assert(SPSS_VARIABLE_COUNT === 79 && OFFICIAL_SPSS_COLUMNS.length === 79, 'Analytical schema is exactly 79 columns');
  assert(OFFICIAL_SPSS_COLUMNS.join('|') === OFFICIAL_79.join('|'), 'Header equals the frozen Table 8 order');
  assert(!OFFICIAL_SPSS_COLUMNS.includes('Child_Name'), 'Header has zero Child_Name column');

  const record88 = {
    ...BASE_RECORD,
    Child_ID: 'BAB-FIX-088',
    Paper_Snellen_OD: '88',
    Snellen6m_LogMAR_OD: null,
    Snellen6m_LogMAR_OS: 0,
    Snellen6m_LogMAR_Worse: null,
    Snellen6m_Untestable_Flag: 1,
    Snellen6m_Refer_6_12: 1,
    Smart_Snellen_OD: '88',
    Smart_LogMAR_OD: null,
    Smart_LogMAR_OS: 0,
    Smart_LogMAR_Worse: null,
    Smart_IOD_LogMAR: null,
    Smart_Untestable_Flag: 1,
    Smart_Acuity_Refer_6_12: 1,
  } as unknown as StudentScreeningRecord;

  const csv = generateSPSS_CSV([record88]);
  assert(csv.charCodeAt(0) === 0xfeff, 'CSV begins with the UTF-8 BOM');
  const lines = csv.split('\n');
  const headers = lines[0].replace(/^\uFEFF/, '').split(',');
  const row = lines[1].split(',');
  const cell = (name: string): string => row[headers.indexOf(name)];
  assert(headers.length === 79, 'CSV row has exactly 79 header columns');
  assert(!csv.includes('Child_Name'), 'Analytical CSV never mentions Child_Name');
  assert(!csv.includes('اسم-اختباري-محجوب'), 'Analytical CSV never leaks the Child_Name value');
  for (const column of [
    'Snellen6m_LogMAR_OD', 'Snellen6m_LogMAR_Worse',
    'Smart_LogMAR_OD', 'Smart_LogMAR_Worse', 'Smart_IOD_LogMAR',
  ]) {
    assert(cell(column) === '', `${column} is blank SysMis for WHO 88`);
  }
  assert(cell('Smart_Untestable_Flag') === '1' && cell('Smart_Acuity_Refer_6_12') === '1',
    'WHO 88 keeps Untestable=1 and Refer=1');

  console.log('\n=== Gate 2 fixtures: AES-GCM QR encryption + tamper rejection ===');
  const now = new Date(2026, 11, 29, 12, 0, 0);
  const secret = 'gate2-fixture-secret';
  const token = await buildHandoffToken({
    childId: 'BAB-007',
    schoolId: 'SCH-03',
    ageYears: 9,
    ageMonths: 108,
    gender: 'ذكر',
    chartMode: 'TUMBLING_E',
    wearsGlasses: 1,
  }, { now, secret });
  assert(token.sealed.startsWith(HANDOFF_TOKEN_PREFIX), 'QR envelope carries the ALB64.v1 prefix');
  assert(!token.sealed.includes('BAB-007') && !token.sealed.includes('SCH-03'),
    'Ciphertext hides childId/schoolId in plaintext');
  const opened = await parseHandoffToken(token.sealed, { now, secret });
  assert(opened?.childId === 'BAB-007' && opened.schoolId === 'SCH-03' && opened.ageMonths === 108
    && opened.gender === 'M' && opened.chartMode === 'TUMBLING_E' && opened.wearsGlasses === 1,
    'AES-GCM round-trip restores the six allowlisted fields');
  const parts = token.sealed.split('.');
  const mid = Math.floor(parts[2].length / 2);
  const flipped = parts[2][mid] === 'A' ? 'B' : 'A';
  const tampered = `${parts[0]}.${parts[1]}.${parts[2].slice(0, mid)}${flipped}${parts[2].slice(mid + 1)}`;
  assert(tampered !== token.sealed && await parseHandoffToken(tampered, { now, secret }) === null,
    'Tampered ciphertext is rejected by AES-GCM authentication');

  console.log('\n=== Gate 2 fixtures: fixed-value biostatistics ===');
  // 2x2 table: tp=44, fp=9, fn=6, tn=41 (n=100)
  const table = { tp: 44, fp: 9, fn: 6, tn: 41 };
  assert(near(sensitivityOf(table), 0.88), '2x2 sensitivity = 44/50 = 0.88');
  assert(near(specificityOf(table), 0.82), '2x2 specificity = 41/50 = 0.82');
  assert(near(ppvOf(table), 44 / 53), '2x2 PPV = 44/53');
  assert(near(npvOf(table), 41 / 47), '2x2 NPV = 41/47');
  assert(near(accuracyOf(table), 0.85), '2x2 accuracy = 85/100 = 0.85');
  assert(near(lrPlus(table), 0.88 / 0.18), '2x2 LR+ = 0.88 / 0.18');
  assert(near(lrMinus(table), 0.12 / 0.82), '2x2 LR- = 0.12 / 0.82');

  const cp88 = clopperPearsonCI(88, 100);
  assert(cp88 !== null && Math.abs(cp88[0] - 0.7998) <= 0.0005 && Math.abs(cp88[1] - 0.9364) <= 0.0005,
    'Clopper-Pearson 95% CI for 88/100 matches [0.7998, 0.9364] ±0.0005');
  const cpZero = clopperPearsonCI(0, 20);
  assert(cpZero !== null && cpZero[0] === 0 && Math.abs(cpZero[1] - 0.168433) <= 0.0005,
    'Clopper-Pearson 95% CI for 0/20 = [0, 0.1684]');
  const cpAll = clopperPearsonCI(20, 20);
  assert(cpAll !== null && Math.abs(cpAll[0] - 0.831567) <= 0.0005 && cpAll[1] === 1,
    'Clopper-Pearson 95% CI for 20/20 = [0.8316, 1]');

  const kappa = cohensKappa(table);
  assert(near(kappa.po, 0.85) && near(kappa.pe, 0.50) && near(kappa.kappa, 0.70),
    "Cohen's kappa fixture = 0.70 (po 0.85, pe 0.50)");

  const exact = mcnemarP(10, 2);
  assert(exact.method === 'exact' && near(exact.p, 158 / 4096),
    'McNemar exact p for (b=10, c=2) = 158/4096');
  const edwards = mcnemarP(30, 20);
  assert(edwards.method === 'edwards' && near(edwards.p, 0.203092, 1e-5),
    'McNemar Edwards p for (b=30, c=20) = 0.203092');

  const iccPerfect = iccAbsoluteSingle([[1, 1], [0.5, 0.5], [0, 0]]);
  assert(near(iccPerfect.icc, 1) && iccPerfect.n === 3, 'ICC(3,1) fixture = 1.000 for identical pairs');
  const iccShifted = iccAbsoluteSingle([[1, 2], [2, 3], [3, 4], [4, 5]]);
  assert(near(iccShifted.icc, 40 / 43) && iccShifted.n === 4, 'ICC(3,1) fixture = 40/43 for a +1 shift');
  const iccWithMiss = iccAbsoluteSingle([[1, 2], [null, 3], [3, 4], [4, 5]]);
  assert(iccWithMiss.n === 3 && iccWithMiss.icc !== null, 'ICC excludes SysMis (null) rows');

  const ba = blandAltman([[1.1, 1], [2.2, 2], [3.3, 3]]);
  assert(ba.n === 3 && near(ba.meanBias, 0.2) && near(ba.sd, 0.1)
    && near(ba.loaLower, 0.004) && near(ba.loaUpper, 0.396),
    'Bland-Altman fixture diff 0.1/0.2/0.3 => bias 0.2, LoA [0.004, 0.396]');

  const rocPerfect = rocAuc([3, 2], [1, 0]);
  assert(near(rocPerfect.auc, 1), 'ROC AUC fixture = 1.000 for perfect separation');
  const rocMixed = rocAuc([0.9, 0.8, 0.6], [0.7, 0.5]);
  assert(near(rocMixed.auc, 5 / 6), 'ROC AUC fixture = 5/6 for overlapping scores');
  const rocTie = rocAuc([1], [1]);
  assert(near(rocTie.auc, 0.5), 'ROC AUC fixture = 0.5 for a tied pair');
}

// Standalone entrypoint: `npx tsx scripts/unit-v64-fixtures.ts`
const invokedDirectly = Boolean(
  process.argv[1] && process.argv[1].replace(/\\/g, '/').endsWith('scripts/unit-v64-fixtures.ts'),
);
if (invokedDirectly) {
  let failures = 0;
  const results: Array<{ message: string; pass: boolean }> = [];
  await runV64Fixtures((condition, message) => {
    results.push({ message, pass: Boolean(condition) });
    if (!condition) failures += 1;
  });
  for (const result of results) {
    console.log(`${result.pass ? 'PASS' : 'FAIL'}: ${result.message}`);
  }
  console.log(`\nV6.4 fixtures summary: ${results.length - failures}/${results.length} passed`);
  process.exit(failures === 0 ? 0 : 1);
}
