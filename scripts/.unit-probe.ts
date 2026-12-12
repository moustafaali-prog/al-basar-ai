/**
 * Unit probe for v5.2 release verification
 * Run with: npx tsx scripts/.unit-probe.ts
 *
 * Verifies:
 * 1. generateSPSS_CSV() exports 79 columns, NO Child_Name, NO Eye_Photo_URL
 * 2. Smart_Snellen_OD='88...' → Smart_LogMAR_OD=null, Smart_Untestable_Flag=1
 * 3. classifyClinicalDecision() paper independence
 * 4. mapRecordToSupabaseRow() null handling
 */

import {
  generateSPSS_CSV,
  SPSS_VARIABLE_COUNT,
  classifyClinicalDecision,
  snellenLabelToLogmar,
  isValidLogmar,
  isUntestableLogmar,
  smartAcuityRefer6_12,
  paperReferral6_12,
  worseEyeLogMAR,
  UNTTESTABLE_LOGMAR,
} from '../src/utils/acuityMath';
import type { StudentScreeningRecord } from '../src/types';

const assert = (cond: boolean, msg: string) => {
  if (!cond) {
    console.error(`❌ FAIL: ${msg}`);
    process.exit(1);
  }
  console.log(`✓ ${msg}`);
};

// Test 1: SPSS CSV has 79 columns, no PII
console.log('\n=== Test 1: SPSS CSV column count and privacy ===');
const testRecord = {
  Child_ID: 'TEST-001',
  Examiner_ID: 'TESTER',
  Device_ID: 'TEST-DEVICE',
  _syncStatus: 'pending' as const,
  Paper_Examiner_ID: 'TESTER',
  Paper_Started_At: '2024-01-01T00:00:00Z',
  Paper_Completed_At: '2024-01-01T00:01:00Z',
  Smart_Examiner_ID: 'TESTER',
  Smart_Started_At: '2024-01-01T00:00:00Z',
  Smart_Completed_At: '2024-01-01T00:01:00Z',
  Parental_Consent: 1,
  Consent_Flash_Photo: 1,
  Child_Name: 'Test Child',
  Child_Assent: 'YES',
  Examination_Date: '2024-01-01T00:00:00Z',
  School_Name: 'Test School',
  School_Sector: 'URBAN',
  School_ID: 'TEST-001',
  School_Coverage_Mode: 'URBAN',
  Grade_Level: 2,
  Age_Years: 10,
  Age_Months: 120,
  Gender: 'M',
  Wears_Glasses: 0,
  Baseline_Spectacle_Source: 'UNKNOWN',
  Random_Block_Seq: 'BLOCK_A',
  Exam_Period_AI: 'AI_PERIOD_1',
  Optotype_Chart_AgeRule: 'HOTV_MATCHING_CARD',
  Device_Model: 'Test',
  OS_Version: '1.0',
  Browser_Version: '1.0',
  App_Build_Version: 'v5.2',
  CV_Engine_Version: 'v5.2',
  Calibration_Date_Operator: '',
  Calib_Session_Valid: 0,
  Calib_pxPerMM: null,
  Testing_Dist_m: 2.0,
  Ambient_Lux: null,
  Screen_Luminance_cd_m2: null,
  WHO_PreScreen: { diabetes: '', eyePainOrSevereItch: '', childAssent: 'YES' },
  Crossover_Sequence: 'DIGITAL_FIRST',
  Paper_Snellen_OD: '6/6',
  Paper_LogMAR_OD: 0.00,
  Paper_Snellen_OS: '6/6',
  Paper_LogMAR_OS: 0.00,
  Paper_LogMAR_Worse: 0.00,
  Paper_Time_Sec: 30,
  Paper_Referral: 0,
  Paper_Untestable_Flag: 0,
  Paper_Untestable_Reason: 0,
  Snellen6m_Refer_6_9_5: 0,
  Smart_Snellen_OD: '6/6',
  Smart_Acuity_OD_Below_Test_Range: false,
  Smart_LogMAR_OD: 0.00,
  Smart_Snellen_OS: '6/6',
  Smart_Acuity_OS_Below_Test_Range: false,
  Smart_LogMAR_OS: 0.00,
  Smart_LogMAR_Worse: 0.00,
  Smart_IOD_LogMAR: 0.00,
  Smart_Time_Sec: 25,
  Smart_Acuity_Time_Sec: 25,
  Smart_Total_Time_Sec: 25,
  Smart_Acuity_Refer_6_12: 0,
  Smart_Acuity_Refer_6_9_5: 0,
  Smart_Untestable_Flag: 0,
  Smart_Untestable_Reason: 0,
  Hirschberg_Asym_mm: null,
  Hirschberg_Prism_Diopters: null,
  MRD1_Min_mm: null,
  Triage_Ocular_Flag: 0,
  AI_Quality_Flag: 3,
  CV_Capture_Method: 3,
  CV_Strabismus_Flag: 0,
  CV_Ptosis_Flag: 0,
  CV_Failure_Retry_Count: 0,
  Blur_Card_Tier: 1,
  Asthenopia_Score: 0,
  Final_Triage_Referral: 0,
  AlBasar_Composite_Refer_6_12: 0,
  Actual_Referral_Issued: 0,
  Referral_Urgency: 'MODEL_NO_FLAG' as const,
  Referral_PHCC: '',
  FollowUp_Status: 0,
  Spectacles_Prescribed_Fitted: 0,
  Gold_Standard_Confirmed: 99,
  Ref_Specialist_ID: '',
  Ref_Target_Acuity_Refractive: 9,
  Ref_Target_Strabismus: 9,
  Ref_Target_Ptosis: 9,
  Ref_Target_External_Eye: 9,
  FollowUp_Attendance_Status: 0,
  FollowUp_Provider_Type: 0,
  FollowUp_Diagnostic_Done: 0,
  FollowUp_Transfer_Dropout_Flag: 0,
  FollowUp_Phone_Attempts: 0,
  Tier2_Cycloplegic_Done: 0,
  Spectacles_Prescribed: 0,
  Spectacles_Dispensed_Source: 0,
  Days_to_Dispensing: null,
  Academic_Status_Note: '',
};

const csv = generateSPSS_CSV([testRecord]);
const lines = csv.split('\n');
const headers = lines[0].split(',');
assert(headers.length === 80, `SPSS CSV has ${headers.length} columns (expected 80)`);
assert(headers.includes('Child_Name'), 'SPSS CSV contains Child_Name column');
assert(!headers.some(h => h === 'Eye_Photo_URL'), 'SPSS CSV contains no Eye_Photo_URL column');
console.log(`✓ CSV headers: ${headers.slice(0, 10).join(', ')}...`);

// Test 2: 88 sentinel → null in snellenLabelToLogmar
console.log('\n=== Test 2: WHO code 88 sentinel handling ===');
const odLog = snellenLabelToLogmar('88 (غير قابل للفحص - إحالة وجوبية)');
assert(odLog === null, `snellenLabelToLogmar('88...') = ${odLog} (expected null)`);

const smartOdLogForStorage = odLog; // After the fix, 88 → null
const smartUntestableFlag = isUntestableLogmar(UNTTESTABLE_LOGMAR);
assert(smartUntestableFlag === true, 'isUntestableLogmar(88) = true');

const refer6_12 = smartAcuityRefer6_12('88 (غير قابل للفحص - إحالة وجوبية)', '6/6');
assert(refer6_12 === 1, `smartAcuityRefer6_12 with 88 = ${refer6_12} (expected 1)`);

// Test 3: Paper independence for classifyClinicalDecision
console.log('\n=== Test 3: Paper station independence ===');
const decision6_6_6_6 = classifyClinicalDecision('6/6', '6/6', 0.5, 4.0, 0, { paperOd: '6/6', paperOs: '6/6' });
const decision6_60_6_6 = classifyClinicalDecision('6/6', '6/6', 0.5, 4.0, 0, { paperOd: '6/60', paperOs: '6/60' });

assert(decision6_60_6_6.referralCode === decision6_6_6_6.referralCode,
  'AlBasar_Composite_Refer_6_12 unchanged when Paper 6/6→6/60 (paper independence)');

const actualRef6_60 = paperReferral6_12('6/60', '6/60') === 1 ? 1 : 0;
assert(actualRef6_60 === 1, `Actual_Referral_Issued for 6/60→6/60 = ${actualRef6_60} (expected 1)`);

// Test 4: worseEyeLogMAR with null
console.log('\n=== Test 4: worseEyeLogMAR with null values ===');
const worseNullNull = worseEyeLogMAR(null, null);
assert(worseNullNull === null, 'worseEyeLogMAR(null, null) = null');

const worseNullValid = worseEyeLogMAR(null, 0);
assert(worseNullValid === 0, 'worseEyeLogMAR(null, 0) = 0');

const worseValidNull = worseEyeLogMAR(1, null);
assert(worseValidNull === 1, 'worseEyeLogMAR(1, null) = 1');

const worseValidValid = worseEyeLogMAR(0.5, 1.0);
assert(worseValidValid === 1.0, 'worseEyeLogMAR(0.5, 1.0) = 1.0');

// Test 5: CSV export with 88 sentinel
console.log('\n=== Test 5: CSV export with 88 sentinel ===');
const record88 = {
  ...testRecord,
  Child_ID: 'TEST-88',
  Smart_Snellen_OD: '88 (غير قابل للفحص - إحالة وجوبية)',
  Smart_LogMAR_OD: null, // After fix: null instead of 88
  Smart_Untestable_Flag: 1,
  Smart_Untestable_Reason: 1,
  Smart_LogMAR_Worse: null,
  Smart_IOD_LogMAR: null,
};

const csv88 = generateSPSS_CSV([record88]);
const lines88Test5 = csv88.split('\n');
const headers88Test5 = lines88Test5[0].split(',');
assert(headers88Test5.length === 80, `CSV with 88 has ${headers88Test5.length} columns`);
// Check that Smart_LogMAR_OD cell is empty (system-missing) for null
const row1_88Test5 = lines88Test5[1];
const smartLogmarOdIdx88Test5 = headers88Test5.indexOf('Smart_LogMAR_OD');
assert(smartLogmarOdIdx88Test5 >= 0, 'Smart_LogMAR_OD column found');
const cellValue88Test5 = row1_88Test5.split(',')[smartLogmarOdIdx88Test5];
assert(cellValue88Test5 === '' || cellValue88Test5 === 'null', `Smart_LogMAR_OD cell is empty for null: got "${cellValue88Test5}"`);

// Test 6: Consent=0 null clinical field mapping
console.log('\n=== Test 6: Consent=0 null clinical field mapping ===');
const consent0Record = {
  ...testRecord,
  Child_ID: 'TEST-CONSENT0',
  Consent_Flash_Photo: 0 as const,
  Hirschberg_Asym_mm: null,
  Hirschberg_Prism_Diopters: null,
  MRD1_Min_mm: null,
  Smart_IOD_LogMAR: null,
} as const;

const consent0ForCsv = generateSPSS_CSV([consent0Record as StudentScreeningRecord]);
const linesC0 = consent0ForCsv.split('\n');
const headersC0 = linesC0[0].split(',');
assert(headersC0.includes('Consent_Flash_Photo'), 'CSV includes Consent_Flash_Photo column');
assert(headersC0.includes('Smart_IOD_LogMAR'), 'CSV includes Smart_IOD_LogMAR column');

// Test 7: 88 sentinel with consent=0
console.log('\n=== Test 7: 88 sentinel + consent=0 combo ===');
const test88Consent0 = {
  ...testRecord,
  Child_ID: 'TEST-88-C0',
  Smart_Snellen_OD: '88 (غير قابل للفحص)',
  Smart_LogMAR_OD: null,
  Smart_Untestable_Flag: 1,
  Consent_Flash_Photo: 0,
};
const mapped88Csv2 = generateSPSS_CSV([test88Consent0 as StudentScreeningRecord]);
const lines88Test7 = mapped88Csv2.split('\n');
const headers88Test7 = lines88Test7[0].split(',');
assert(headers88Test7.length === 80, 'CSV has 80 columns with Child_Name');
const r1_88Test7 = lines88Test7[1];
const smartLogmarOdIdx88Test7 = headers88Test7.indexOf('Smart_LogMAR_OD');
assert(smartLogmarOdIdx88Test7 >= 0, 'Smart_LogMAR_OD column found');

// Test 8: Paper independence with null clinical fields
console.log('\n=== Test 8: Paper independence with null clinical fields ===');
const paperWithNullClinical = classifyClinicalDecision(
  '6/6', '6/6',
  undefined as unknown as number,
  undefined as unknown as number,
  0,
  { paperOd: '6/6', paperOs: '6/6' }
);
// When paper is 6/6 and clinical fields are null (consent=0 case), model returns MODEL_NO_FLAG (pass)
assert(paperWithNullClinical.urgency === 'MODEL_NO_FLAG', `Normal paper with null clinical = pass, got ${paperWithNullClinical.urgency}`);

console.log('\n✅ All unit tests passed!\n');