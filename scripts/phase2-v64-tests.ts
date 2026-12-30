/**
 * Phase 2 (v6.4) verification tests: clinical math, frozen protocol constants,
 * official 79-column SPSS engine, blur tiers, randomization, Visit-2 enums.
 * Invoked from `scripts/.unit-probe.ts` via `npm run test:unit`.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import {
  APP_6_95_FAIL_GT,
  ASTHENOPIA_GTE,
  EXTERNAL_EYE_FLAGS,
  IOD_GTE,
  PAPER_6_9_FAIL_GT,
  PAPER_LOGMAR_MAP,
  PTOSIS_MRD1_LT,
  RANDOMIZATION_SEED,
  RANDOM_BLOCK_SIZES,
  SCHOOL_REGISTRY,
  SMART_LOGMAR_MAP,
  STRABISMUS_MM_GTE,
  URGENT_LOGMAR_GTE,
  URGENT_REVIEW_WORDING_AR,
  WHO_6_12_FAIL_GT,
  resolveSchoolId,
} from '../src/constants/protocolV64';
import {
  LINKING_VARIABLE_COUNT,
  OFFICIAL_SPSS_COLUMNS,
  SPSS_VARIABLE_COUNT,
  generateLinkingMatchingCSV,
  generateSPSS_CSV,
  generateSpecialistQA_CSV,
  academicStatusToCode,
  attendanceStatusToCode,
} from '../src/utils/spssExport';
import {
  classifyClinicalDecision,
  computeBlurCardTier,
} from '../src/utils/clinicalDecision';
import {
  UNTTESTABLE_LOGMAR,
  paperReferral6_12,
  paperSnellenToLogmar,
  smartAcuityRefer6_12,
  smartAcuityRefer6_9_5,
  smartPureAcuityRefer6_12,
  snellen6mRefer6_9_5,
  snellenLabelToLogmar,
  snellenToLogmar,
} from '../src/utils/acuityMath';
import {
  FOLLOWUP_ATTENDANCE_CODES,
  FOLLOWUP_PHONE_ATTEMPTS_MAX,
  FOLLOWUP_TRANSFER_DROPOUT_CODES,
  SPECTACLES_DISPENSED_SOURCE_CODES,
  ACADEMIC_STATUS_CODES,
  validateSupervisorUpdate,
} from '../src/utils/supervisorProtocol';
import {
  PAPER_FIRST_SEQUENCE,
  PARTICIPANT_ID_FIRST,
  PARTICIPANT_ID_LAST,
  PILOT_ID_LAST,
  ageGroupForYears,
  crossoverAssignmentForParticipant,
  extractParticipantNumber,
  isWithinProtocolSampleFrame,
  permutedBlockSequence,
} from '../src/utils/recordIdentity';
import { schoolIdFromName } from '../src/utils/deviceEnvironment';
import type { StudentScreeningRecord } from '../src/types';

type Assert = (condition: boolean, message: string) => void;

const read = (relativePath: string): string => readFileSync(resolve(process.cwd(), relativePath), 'utf-8');

/** The exact 79 official column names, Protocol v6.4 Table 8 (frozen order). */
const OFFICIAL_79_COLUMNS = [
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

const baseRecord = {
  Child_ID: 'BAB-P2-001',
  Child_Name: 'Phase Two Test Child',
  Examiner_ID: 'EX-01',
  Paper_Examiner_ID: 'PAPER-EX-01',
  Smart_Examiner_ID: 'AI-EX-01',
  Device_ID: 'DEV-01',
  Parental_Consent: 1,
  Consent_Flash_Photo: 1 as const,
  Examination_Date: '2026-12-28T08:00:00.000Z',
  School_Name: 'الأقصى للبنات',
  School_Sector: 'حكومي حضري',
  School_ID: 'SCH-01',
  School_Coverage_Mode: 'URBAN',
  Grade_Level: 3,
  Age_Years: 8,
  Age_Months: 96,
  Gender: 'أنثى',
  Wears_Glasses: 0,
  Baseline_Spectacle_Source: 'NONE',
  Random_Block_Seq: 'SCH-01-6-8-B1',
  Exam_Period_AI: 'AI_PERIOD_1',
  Optotype_Chart_AgeRule: 'HOTV_MATCHING_CARD',
  Crossover_Sequence: PAPER_FIRST_SEQUENCE,
  Paper_Snellen_OD: '6/6',
  Paper_LogMAR_OD: 0,
  Paper_Snellen_OS: '6/6',
  Paper_LogMAR_OS: 0,
  Paper_LogMAR_Worse: 0,
  Paper_Time_Sec: 40,
  Paper_Referral: 0,
  Paper_Untestable_Flag: 0,
  Snellen6m_Refer_6_9_5: 0,
  Smart_Snellen_OD: '6/6',
  Smart_LogMAR_OD: 0,
  Smart_Snellen_OS: '6/6',
  Smart_LogMAR_OS: 0,
  Smart_LogMAR_Worse: 0,
  Smart_IOD_LogMAR: 0,
  Smart_Time_Sec: 30,
  Smart_Acuity_Time_Sec: 30,
  Smart_Total_Time_Sec: 55,
  Smart_Acuity_Refer_6_12: 0,
  Smart_Acuity_Refer_6_9_5: 0,
  Smart_Untestable_Flag: 0,
  Smart_Untestable_Reason: 0,
  Hirschberg_Asym_mm: 0.2,
  Hirschberg_Prism_Diopters: 3,
  MRD1_Min_mm: 4.1,
  Triage_Ocular_Flag: 0,
  AI_Quality_Flag: 1,
  CV_Capture_Method: 1,
  CV_Strabismus_Flag: 0,
  CV_Ptosis_Flag: 0,
  CV_Failure_Retry_Count: 0,
  Blur_Card_Tier: 0,
  Asthenopia_Score: 0,
  Final_Triage_Referral: 0,
  AlBasar_Composite_Refer_6_12: 0,
  Actual_Referral_Issued: 0,
  Referral_Urgency: 'MODEL_NO_FLAG' as const,
  Referral_PHCC: 'مركز الصحة',
  FollowUp_Status: 0,
  Spectacles_Prescribed_Fitted: 0,
  Gold_Standard_Confirmed: 99,
  Ref_Specialist_ID: '',
  Ref_Target_Acuity_Refractive: 9,
  Ref_Target_Strabismus: 9,
  Ref_Target_Ptosis: 9,
  Ref_Target_External_Eye: 9,
  FollowUp_Provider_Type: 0,
  FollowUp_Diagnostic_Done: 0,
  FollowUp_Transfer_Dropout_Flag: 0,
  FollowUp_Phone_Attempts: 0,
  Tier2_Cycloplegic_Done: 0,
  Spectacles_Prescribed: 0,
  Spectacles_Dispensed_Source: 0,
  Days_to_Dispensing: null,
} as unknown as StudentScreeningRecord;

const stripBom = (line: string) => line.replace(/^\uFEFF/, '');

export async function runPhase2V64Tests(assert: Assert): Promise<void> {
  console.log('\n=== Phase 2 v6.4: Frozen thresholds (single source of truth) ===');
  assert(WHO_6_12_FAIL_GT === 0.30, 'WHO_6_12_FAIL_GT is 0.30 (strict >)');
  assert(APP_6_95_FAIL_GT === 0.20, 'APP_6_95_FAIL_GT is 0.20 (strict >)');
  assert(PAPER_6_9_FAIL_GT === 0.18, 'PAPER_6_9_FAIL_GT is 0.18 (strict >)');
  assert(URGENT_LOGMAR_GTE === 0.80, 'URGENT_LOGMAR_GTE is 0.80 (>=)');
  assert(IOD_GTE === 0.20, 'IOD_GTE is 0.20 (>=)');
  assert(STRABISMUS_MM_GTE === 1.0, 'STRABISMUS_MM_GTE is 1.0 mm');
  assert(PTOSIS_MRD1_LT === 2.5, 'PTOSIS_MRD1_LT is 2.5 mm');
  assert(ASTHENOPIA_GTE === 3, 'ASTHENOPIA_GTE is 3/5 (exploratory)');
  assert(RANDOMIZATION_SEED === 20261227, 'Randomization seed is 20261227');
  assert(RANDOM_BLOCK_SIZES.join(',') === '4,6', 'Random block sizes are 4 and 6 only');

  console.log('\n=== Phase 2 v6.4: Station-separated LogMAR maps ===');
  assert(PAPER_LOGMAR_MAP['6/60'] === 1.00, 'Paper 6/60 = 1.00');
  assert(PAPER_LOGMAR_MAP['6/36'] === 0.78, 'Paper 6/36 = 0.78');
  assert(PAPER_LOGMAR_MAP['6/24'] === 0.60, 'Paper 6/24 = 0.60');
  assert(PAPER_LOGMAR_MAP['6/18'] === 0.48, 'Paper 6/18 = 0.48');
  assert(PAPER_LOGMAR_MAP['6/12'] === 0.30, 'Paper 6/12 = 0.30');
  assert(PAPER_LOGMAR_MAP['6/9'] === 0.18, 'Paper 6/9 = 0.18');
  assert(PAPER_LOGMAR_MAP['6/6'] === 0.00, 'Paper 6/6 = 0.00');
  assert(SMART_LOGMAR_MAP['6/9.5'] === 0.20, 'Smart 6/9.5 = 0.20');
  assert(SMART_LOGMAR_MAP['6/7.5'] === 0.10, 'Smart 6/7.5 = 0.10');
  assert(SMART_LOGMAR_MAP['6/18'] === 0.50, 'Smart 6/18 = 0.50');
  assert(SMART_LOGMAR_MAP['6/36'] === 0.80, 'Smart 6/36 = 0.80');
  assert(paperSnellenToLogmar('6/9') === 0.18, 'paperSnellenToLogmar resolves the paper map');
  assert(snellenToLogmar('6/9.5') === 0.20, 'snellenToLogmar resolves the smart map');

  console.log('\n=== Phase 2 v6.4: STRICT referral rules ===');
  // Smart 6/12 tier: 6/12 (0.30) = PASS; 6/18 = REFER.
  assert(smartAcuityRefer6_12('6/12', '6/6', null) === 0, 'smartAcuityRefer6_12: 6/12 = PASS (strict > 0.30)');
  assert(smartAcuityRefer6_12('6/18', '6/6', null) === 1, 'smartAcuityRefer6_12: 6/18 = REFER');
  // IOD >= 0.20 feeds the composite Smart_Acuity_Refer_6_12.
  assert(smartAcuityRefer6_12('6/6', '6/9.5', 0.20) === 1, 'smartAcuityRefer6_12: IOD 0.20 = REFER');
  assert(smartAcuityRefer6_12('6/6', '6/9.5', 0.10) === 0, 'smartAcuityRefer6_12: IOD 0.10 stays PASS');
  // Pure-acuity helper (symmetric κ / McNemar) excludes the IOD.
  assert(smartPureAcuityRefer6_12('6/6', '6/9.5') === 0, 'smartPureAcuityRefer6_12 ignores IOD');
  assert(smartPureAcuityRefer6_12('6/18', '6/6') === 1, 'smartPureAcuityRefer6_12: 6/18 = REFER');
  // Smart 6/9.5 tier: 6/9.5 (0.20) = PASS; 6/12 = REFER.
  assert(smartAcuityRefer6_9_5('6/9.5', '6/6') === 0, 'smartAcuityRefer6_9_5: 6/9.5 = PASS (strict > 0.20)');
  assert(smartAcuityRefer6_9_5('6/12', '6/6') === 1, 'smartAcuityRefer6_9_5: 6/12 = REFER');
  // Paper 6/12 tier with the paper map.
  assert(paperReferral6_12('6/12', '6/6') === 0, 'paperReferral6_12: 6/12 = PASS (strict > 0.30)');
  assert(paperReferral6_12('6/18', '6/6') === 1, 'paperReferral6_12: 6/18 (0.48) = REFER');
  // Paper 6/9 tier with the paper map.
  assert(snellen6mRefer6_9_5('6/9', '6/6') === 0, 'snellen6mRefer6_9_5: 6/9 (0.18) = PASS (strict > 0.18)');
  assert(snellen6mRefer6_9_5('6/12', '6/6') === 1, 'snellen6mRefer6_9_5: 6/12 (0.30) = REFER');
  // Code 88 always refers.
  assert(smartAcuityRefer6_12('88 (غير قابل للفحص - إحالة وجوبية)', '6/6', null) === 1, 'smartAcuityRefer6_12: code 88 = REFER');
  assert(paperReferral6_12(UNTESTABLE_LABEL_REF, '6/6') === 1, 'paperReferral6_12: code 88 = REFER');
  assert(snellenLabelToLogmar('88 (غير قابل للفحص - إحالة وجوبية)') === null, 'snellenLabelToLogmar maps 88 → null');
  assert(UNTTESTABLE_LOGMAR === 88, 'Untestable sentinel stays 88');

  console.log('\n=== Phase 2 v6.4: Blur card tiers 0–3 ===');
  assert(computeBlurCardTier({ worstLogmar: 0, iod: 0, untestable: false }) === 0, 'Tier 0: all checks pass');
  assert(computeBlurCardTier({ worstLogmar: 0.50 }) === 1, 'Tier 1: 6/18-band failure');
  assert(computeBlurCardTier({ worstLogmar: 0, iod: 0.20 }) === 1, 'Tier 1: IOD >= 0.20');
  assert(computeBlurCardTier({ worstLogmar: 0, externalEyeFindings: ['EXT_CONJUNCTIVAL_REDNESS'] }) === 1, 'Tier 1: non-urgent review flag');
  assert(computeBlurCardTier({ worstLogmar: 0, asthenopiaScore: 3 }) === 1, 'Tier 1: exploratory asthenopia >= 3/5');
  assert(computeBlurCardTier({ worstLogmar: 0.60 }) === 2, 'Tier 2: 6/24');
  assert(computeBlurCardTier({ worstLogmar: 0.80 }) === 3, 'Tier 3: <= 6/36 (0.80 LogMAR)');
  assert(computeBlurCardTier({ worstLogmar: 0, externalEyeFindings: ['EXT_CORNEAL_HAZINESS'] }) === 3, 'Tier 3: corneal haziness');
  assert(computeBlurCardTier({ worstLogmar: 0, diabetes: true }) === 3, 'Tier 3: known diabetes');
  assert(computeBlurCardTier({ worstLogmar: 0, eyePainOrSevereItch: true }) === 3, 'Tier 3: acute eye pain/severe itching');
  assert(computeBlurCardTier({ worstLogmar: 0, hirschbergMM: 1.0 }) === 3, 'Tier 3: strabismus >= 1.0 mm');
  assert(computeBlurCardTier({ worstLogmar: 0, mrd1MM: 2.4 }) === 3, 'Tier 3: ptosis MRD1 < 2.5 mm');
  assert(computeBlurCardTier({ worstLogmar: null, untestable: true }) === 3, 'Tier 3: untestable code 88');
  assert(computeBlurCardTier({ worstLogmar: 0.20 }) === 0, '6/9.5-band vision stays Tier 0');

  console.log('\n=== Phase 2 v6.4: CDSS decision engine ===');
  const asthenopiaOnly = classifyClinicalDecision('6/6', '6/6', 0, 4.1, 3, {});
  assert(asthenopiaOnly.urgency === 'MODEL_NO_FLAG', 'Asthenopia 3/5 alone NEVER triggers the standard referral');
  const iodOnly = classifyClinicalDecision('6/6', '6/9.5', 0, 4.1, 0, {});
  assert(iodOnly.urgency === 'MODEL_REVIEW', 'IOD 0.20 triggers MODEL_REVIEW');
  const sixTwelve = classifyClinicalDecision('6/12', '6/12', 0, 4.1, 0, {});
  assert(sixTwelve.urgency === 'MODEL_NO_FLAG', '6/12 (0.30) is a PASS under the strict cutoff');
  const urgent = classifyClinicalDecision('6/36', '6/6', 0, 4.1, 0, {});
  assert(urgent.urgency === 'MODEL_PRIORITY', '6/36 (0.80) triggers MODEL_PRIORITY');
  assert(!urgent.categoryAr.includes('48'), 'Urgent wording never promises 48 hours');
  assert(urgent.categoryAr.includes(URGENT_REVIEW_WORDING_AR), 'Urgent wording uses the approved Babylon-Directorate phrasing');
  // Paper independence (Phase 1 invariant preserved).
  const paperNeutral = classifyClinicalDecision('6/6', '6/6', 0, 4.1, 0, { paperOd: '6/6', paperOs: '6/6' });
  const paperWorse = classifyClinicalDecision('6/6', '6/6', 0, 4.1, 0, { paperOd: '6/60', paperOs: '6/60' });
  assert(paperNeutral.referralCode === paperWorse.referralCode, 'Paper station never contaminates the composite decision');

  console.log('\n=== Phase 2 v6.4: Official 79-column SPSS engine ===');
  assert(SPSS_VARIABLE_COUNT === 79, `SPSS_VARIABLE_COUNT is ${SPSS_VARIABLE_COUNT} (expected 79)`);
  assert(LINKING_VARIABLE_COUNT === 80, `LINKING_VARIABLE_COUNT is ${LINKING_VARIABLE_COUNT} (expected 80)`);
  assert(OFFICIAL_SPSS_COLUMNS.length === 79, 'OFFICIAL_SPSS_COLUMNS has 79 names');
  assert(OFFICIAL_SPSS_COLUMNS.join('|') === OFFICIAL_79_COLUMNS.join('|'), 'Official column names match Protocol v6.4 Table 8 exactly, in order');
  assert(!OFFICIAL_SPSS_COLUMNS.includes('Child_Name'), 'Analytical export contains no Child_Name column');
  assert(!OFFICIAL_SPSS_COLUMNS.includes('Eye_Photo_URL'), 'Analytical export contains no Eye_Photo_URL column');

  const csv = generateSPSS_CSV([baseRecord]);
  assert(csv.charCodeAt(0) === 0xFEFF, 'Analytical CSV starts with the UTF-8 BOM');
  const headers = stripBom(csv.split('\n')[0]).split(',');
  assert(headers.length === 79, `Analytical CSV header has ${headers.length} columns (expected 79)`);
  assert(headers.join('|') === OFFICIAL_79_COLUMNS.join('|'), 'CSV header equals the frozen 79-column contract');
  const cells = csv.split('\n')[1].split(',');
  const cellOf = (name: string) => cells[headers.indexOf(name)];
  // Legacy-field adapters populate the official columns.
  assert(cellOf('Examiner_ID_Paper') === '"PAPER-EX-01"', 'Examiner_ID_Paper adapts Paper_Examiner_ID');
  assert(cellOf('Examiner_ID_AI') === '"AI-EX-01"', 'Examiner_ID_AI adapts Smart_Examiner_ID');
  assert(cellOf('Exam_Date_Time') === '"2026-12-28T08:00:00.000Z"', 'Exam_Date_Time adapts Examination_Date');
  assert(cellOf('Consent_Vision') === '1', 'Consent_Vision adapts Parental_Consent');
  assert(cellOf('Biological_Sex') === '"أنثى"', 'Biological_Sex adapts Gender');
  assert(cellOf('Baseline_Spectacle_Use') === '0', 'Baseline_Spectacle_Use adapts Wears_Glasses');
  assert(cellOf('Snellen6m_LogMAR_OD') === '0', 'Snellen6m_LogMAR_OD adapts Paper_LogMAR_OD');
  assert(cellOf('Snellen6m_Refer_6_12') === '0', 'Snellen6m_Refer_6_12 adapts Paper_Referral');
  assert(cellOf('Snellen6m_Time_Sec') === '40', 'Snellen6m_Time_Sec adapts Paper_Time_Sec');
  assert(cellOf('Hirschberg_Nasal_Asym_mm') === '0.2', 'Hirschberg_Nasal_Asym_mm adapts Hirschberg_Asym_mm');
  assert(cellOf('Hirschberg_Prism_Delta') === '3', 'Hirschberg_Prism_Delta adapts Hirschberg_Prism_Diopters');
  assert(cellOf('Local_Asthenopia_Score') === '0', 'Local_Asthenopia_Score adapts Asthenopia_Score');
  // Official fields win when present.
  const officialRecord = {
    ...baseRecord,
    Examiner_ID_Paper: 'OFFICIAL-PAPER',
    Pre_Has_Diabetes: 1,
    Pre_Eye_Pain_Itching: 0,
    Pre_Parent_Teacher_Concern: 1,
    Ext_Eyelid_Crust_Pus: 0,
    Ext_Watery_Discharge: 0,
    Ext_Conjunctival_Redness: 1,
    Ext_Corneal_Haziness: 0,
  } as unknown as StudentScreeningRecord;
  const officialCsv = generateSPSS_CSV([officialRecord]);
  const officialCells = officialCsv.split('\n')[1].split(',');
  const officialCellOf = (name: string) => officialCells[headers.indexOf(name)];
  assert(officialCellOf('Examiner_ID_Paper') === '"OFFICIAL-PAPER"', 'Official fields take precedence over legacy mirrors');
  assert(officialCellOf('Pre_Has_Diabetes') === '1', 'Pre_Has_Diabetes exports its stored code');
  assert(officialCellOf('Pre_Parent_Teacher_Concern') === '1', 'Pre_Parent_Teacher_Concern exports its stored code');
  assert(officialCellOf('Ext_Conjunctival_Redness') === '1', 'Ext_Conjunctival_Redness exports its stored flag');

  console.log('\n=== Phase 2 v6.4: WHO code 88 → blank SysMis in every continuous column ===');
  const record88 = {
    ...baseRecord,
    Child_ID: 'BAB-P2-088',
    Paper_Snellen_OD: '88 (غير قابل للفحص - إحالة وجوبية)',
    Paper_LogMAR_OD: null,
    Paper_LogMAR_Worse: null,
    Snellen6m_LogMAR_OD: null,
    Snellen6m_LogMAR_Worse: null,
    Smart_Snellen_OD: '88 (غير قابل للفحص - إحالة وجوبية)',
    Smart_LogMAR_OD: null,
    Smart_LogMAR_Worse: null,
    Smart_IOD_LogMAR: null,
    Smart_Untestable_Flag: 1,
  } as unknown as StudentScreeningRecord;
  const csv88 = generateSPSS_CSV([record88]);
  const cells88 = csv88.split('\n')[1].split(',');
  const cell88 = (name: string) => cells88[headers.indexOf(name)];
  for (const column of [
    'Snellen6m_LogMAR_OD', 'Snellen6m_LogMAR_Worse',
    'Smart_LogMAR_OD', 'Smart_LogMAR_Worse', 'Smart_IOD_LogMAR',
  ]) {
    assert(cell88(column) === '', `${column} exports blank (SysMis) for code 88`);
  }
  assert(!cells88.includes('88'), 'No cell in the analytical row carries a raw 88');
  assert(cell88('Smart_Untestable_Flag') === '1', 'Smart_Untestable_Flag stays 1 for code 88');

  console.log('\n=== Phase 2 v6.4: Linking + specialist QA exports ===');
  const linkingCsv = generateLinkingMatchingCSV([baseRecord]);
  const linkingHeaders = stripBom(linkingCsv.split('\n')[0]).split(',');
  assert(linkingHeaders.length === 80, 'Linking CSV has 80 columns');
  assert(linkingHeaders[0] === 'Child_Name', 'Linking CSV starts with Child_Name (supervisor-only)');
  const qaCsv = generateSpecialistQA_CSV([{
    School_ID: 'SCH-01',
    Child_ID: 'BAB-P2-001',
    Primary_Specialist_ID: 'SPEC-01',
    QA_Specialist_ID: 'SPEC-03',
    QA_Exam_Date: '2026-12-28',
    QA_Ref_Target_Acuity_Refractive: 1,
    QA_Ref_Target_Strabismus: 0,
    QA_Ref_Target_Ptosis: 9,
    QA_Ref_Target_External_Eye: 8,
  }]);
  const qaHeaders = stripBom(qaCsv.split('\n')[0]).split(',');
  assert(qaHeaders.length === 9, 'Specialist QA CSV has exactly 9 columns');
  assert(qaHeaders.join(',') === 'School_ID,Child_ID,Primary_Specialist_ID,QA_Specialist_ID,QA_Exam_Date,QA_Ref_Target_Acuity_Refractive,QA_Ref_Target_Strabismus,QA_Ref_Target_Ptosis,QA_Ref_Target_External_Eye', 'Specialist QA header matches the frozen 9-column contract');
  assert(!qaHeaders.includes('Child_Name'), 'Specialist QA CSV contains no Child_Name');
  assert(qaCsv.charCodeAt(0) === 0xFEFF, 'Specialist QA CSV starts with the UTF-8 BOM');

  console.log('\n=== Phase 2 v6.4: Legacy value adapters ===');
  assert(academicStatusToCode('منتظم') === 0, 'Legacy "منتظم" maps to 0');
  assert(academicStatusToCode('راسب') === 1, 'Legacy "راسب" maps to 1');
  assert(academicStatusToCode('ترك') === 2, 'Legacy "ترك" maps to 2');
  assert(academicStatusToCode(2) === 2, 'Numeric academic codes pass through');
  assert(academicStatusToCode(5) === null, 'Out-of-domain academic codes export blank');
  assert(academicStatusToCode('') === null, 'Empty academic notes export blank');
  assert(attendanceStatusToCode(5) === 5, 'Attendance 0..5 passes through');
  assert(attendanceStatusToCode(9) === null, 'Legacy attendance sentinel 9 exports blank');
  assert(attendanceStatusToCode(7) === null, 'Out-of-domain attendance exports blank');

  console.log('\n=== Phase 2 v6.4: Visit-2 supervisor validators (v6.4 domains) ===');
  const okVisit2 = {
    ...baseRecord,
    FollowUp_Attendance_Status: 5,
    FollowUp_Transfer_Dropout_Flag: 2,
    Spectacles_Dispensed_Source: 3,
    FollowUp_Phone_Attempts: 3,
    Academic_Status_Note: 2,
  } as unknown as StudentScreeningRecord;
  assert(validateSupervisorUpdate(okVisit2) === null, 'v6.4 upper-bound codes validate cleanly');
  const badAttendance = { ...okVisit2, FollowUp_Attendance_Status: 9 } as unknown as StudentScreeningRecord;
  assert(validateSupervisorUpdate(badAttendance) !== null, 'Legacy attendance sentinel 9 is rejected');
  const badTransfer = { ...okVisit2, FollowUp_Transfer_Dropout_Flag: 3 } as unknown as StudentScreeningRecord;
  assert(validateSupervisorUpdate(badTransfer) !== null, 'Transfer/Dropout 3 is rejected');
  const badSource = { ...okVisit2, Spectacles_Dispensed_Source: 4 } as unknown as StudentScreeningRecord;
  assert(validateSupervisorUpdate(badSource) !== null, 'Dispensed source 4 is rejected');
  const badPhone = { ...okVisit2, FollowUp_Phone_Attempts: 4 } as unknown as StudentScreeningRecord;
  assert(validateSupervisorUpdate(badPhone) !== null, 'Phone attempts 4 is rejected');
  const badAcademic = { ...okVisit2, Academic_Status_Note: 3 } as unknown as StudentScreeningRecord;
  assert(validateSupervisorUpdate(badAcademic) !== null, 'Academic status 3 is rejected');
  const legacyAcademic = { ...okVisit2, Academic_Status_Note: 'منتظم' } as unknown as StudentScreeningRecord;
  assert(validateSupervisorUpdate(legacyAcademic) === null, 'Legacy Arabic academic notes stay readable');
  assert(FOLLOWUP_ATTENDANCE_CODES.join(',') === '0,1,2,3,4,5', 'Attendance domain is 0..5');
  assert(FOLLOWUP_TRANSFER_DROPOUT_CODES.join(',') === '0,1,2', 'Transfer/Dropout domain is 0..2');
  assert(SPECTACLES_DISPENSED_SOURCE_CODES.join(',') === '0,1,2,3', 'Dispensed-source domain is 0..3');
  assert(ACADEMIC_STATUS_CODES.join(',') === '0,1,2', 'Academic-status domain is 0..2');
  assert(FOLLOWUP_PHONE_ATTEMPTS_MAX === 3, 'Phone attempts cap is 3');

  console.log('\n=== Phase 2 v6.4: Participant frame & permuted-block randomization ===');
  assert(PARTICIPANT_ID_FIRST === 1 && PARTICIPANT_ID_LAST === 540, 'Primary frame is BAB-001..540');
  assert(PILOT_ID_LAST === 40, 'Pilot frame is PILOT-001..040');
  assert(isWithinProtocolSampleFrame(1) && isWithinProtocolSampleFrame(540) && !isWithinProtocolSampleFrame(541), 'Frame boundary checks match BAB-001..540');
  assert(extractParticipantNumber('BAB-007') === 7 && extractParticipantNumber('PILOT-012') === 12, 'BAB and PILOT codes both parse');
  assert(ageGroupForYears(8) === '6-8' && ageGroupForYears(9) === '9-12', 'Age strata split at 8/9 years');
  const assignmentA = crossoverAssignmentForParticipant({ schoolId: 'SCH-01', participantNumber: 12, ageYears: 9 });
  const assignmentB = crossoverAssignmentForParticipant({ schoolId: 'SCH-01', participantNumber: 12, ageYears: 9 });
  assert(assignmentA.sequence === assignmentB.sequence && assignmentA.blockLabel === assignmentB.blockLabel, 'Permuted-block assignment is deterministic for the same stratum');
  assert(assignmentA.sequence === 'PAPER_FIRST' || assignmentA.sequence === 'DIGITAL_FIRST', 'Assignment uses the registration-state vocabulary');
  assert(assignmentA.blockLabel.startsWith('SCH-01-9-12-B'), 'Random_Block_Seq label carries the stratum and block');
  const stratum = permutedBlockSequence('SCH-02', '6-8', 48);
  const paperCount = stratum.filter((a) => a.sequence === 'PAPER_FIRST').length;
  assert(paperCount === 24, `Permuted blocks stay balanced (got ${paperCount}/24 PAPER_FIRST)`);
  const young = crossoverAssignmentForParticipant({ schoolId: 'SCH-01', participantNumber: 5, ageYears: 7 });
  const older = crossoverAssignmentForParticipant({ schoolId: 'SCH-01', participantNumber: 5, ageYears: 10 });
  assert(young.blockLabel !== older.blockLabel, 'Randomization is stratified by age group');

  console.log('\n=== Phase 2 v6.4: School registry ===');
  assert(SCHOOL_REGISTRY.length === 13, 'Registry holds 12 primary schools + PILOT-01');
  assert(SCHOOL_REGISTRY.filter((s) => !s.pilot).length === 12, 'Exactly 12 primary schools');
  assert(SCHOOL_REGISTRY.filter((s) => s.pilot).length === 1 && SCHOOL_REGISTRY[12].id === 'PILOT-01', 'PILOT-01 closes the registry');
  assert(resolveSchoolId('الأقصى للبنات') === 'SCH-01', 'Registry resolves SCH-01 by name');
  assert(resolveSchoolId('الاقصى للبنات') === 'SCH-01', 'Registry matching normalizes alef forms');
  assert(resolveSchoolId('SCH-07') === 'SCH-07', 'Registry accepts direct codes');
  assert(resolveSchoolId('مدرسة غير مسجلة') === null, 'Unknown names do not fabricate registry ids');
  assert(schoolIdFromName('طه باقر للبنات') === 'SCH-03', 'schoolIdFromName resolves through the registry');
  assert(schoolIdFromName('مدرسة غير مسجلة').startsWith('SCH-'), 'Unregistered names keep the deterministic fallback code');

  console.log('\n=== Phase 2 v6.4: Source-level wording & flag invariants ===');
  const cdssSource = read('src/components/CDSSAndEmpathySimulator.tsx');
  assert(!cdssSource.includes('48 ساعة'), 'CDSS parent-facing copy has no 48-hour promise');
  assert(cdssSource.includes('computeBlurCardTier'), 'CDSS uses the shared blur-tier engine');
  const decisionSource = read('src/utils/clinicalDecision.ts');
  assert(!decisionSource.includes('48 ساعة'), 'Decision engine has no 48-hour promise');
  assert(decisionSource.includes('URGENT_REVIEW_WORDING_AR'), 'Decision engine uses the approved urgent wording');
  const ocularSource = read('src/components/OcularBiometryStation.tsx');
  for (const flag of EXTERNAL_EYE_FLAGS) {
    assert(ocularSource.includes(flag), `Step 3 offers the official flag ${flag}`);
  }
  const registrationSource = read('src/components/RegistrationAndPaperStation.tsx');
  assert(!registrationSource.includes("'6/7.5'") && !registrationSource.includes("'6/9.5'"), 'Paper chips no longer offer smart-only ladder rows');
  assert(registrationSource.includes("'6/9'"), 'Paper chips include 6/9 (0.18 LogMAR)');
  const trainingSource = read('src/components/trainingContent.ts');
  assert(!trainingSource.includes('48 ساعة'), 'Training content has no 48-hour promise');
  const modalSource = read('src/components/InteractiveStudentTrainingModal.tsx');
  assert(!modalSource.includes('48 ساعة'), 'Training modal has no 48-hour promise');
  const adminSource = read('src/components/AdminDashboard.tsx');
  assert(!adminSource.includes('48 ساعة'), 'Admin dashboard has no 48-hour promise');
  const appSource = read('src/App.tsx');
  assert(appSource.includes('computeBlurCardTier'), 'App commit uses the shared blur-tier engine');
  assert(appSource.includes('Examiner_ID_Paper') && appSource.includes('Snellen6m_LogMAR_OD'), 'App commit writes the official v6.4 mirrors');
  assert(appSource.includes('smartAcuityRefer6_12(smartOd, smartOs, iod)'), 'App commit feeds the IOD into Smart_Acuity_Refer_6_12');
  assert(!appSource.includes("FollowUp_Attendance_Status: 9"), 'App commit no longer seeds the legacy attendance sentinel 9');
  assert(appSource.includes('PAPER_FIRST_SEQUENCE') && appSource.includes('DIGITAL_FIRST_SEQUENCE'), 'App commit stores the Arabic crossover labels');
}

/** Local alias so the 88 test above reads naturally. */
const UNTESTABLE_LABEL_REF = '88 (غير قابل للفحص - إحالة وجوبية)';
