/**
 * Unit probe for v6.4 release verification (v5.2 clinical data contracts +
 * Phase 1 v6.4 cleanup/PWA/privacy/security invariants)
 * Run with: npx tsx scripts/.unit-probe.ts
 *
 * Verifies:
 * 1. generateSPSS_CSV() exports 79 columns (NO Child_Name), NO Eye_Photo_URL
 * 2. generateLinkingMatchingCSV() exports 80 columns INCLUDING Child_Name
 * 3. mapRecordToSupabaseRow() preserves child_name, keeps eye_photo_url: null
 * 4. Smart_Snellen_OD='88...' → Smart_LogMAR_OD=null, Smart_Untestable_Flag=1
 * 5. classifyClinicalDecision() paper independence
 * 9. parseRecordBackup() / analyzeRecordMerge() round-trip with null clinical fields
 * 10. mapRecordToSupabaseRow() never emits undefined / NaN / Infinity (22P02 · 22003)
 * 11. mapSupabaseRowToRecord() preserves SQL NULL as null (no fabricated 0)
 * 12. SPSS CSV carries the UTF-8 BOM and stays at exactly 79 columns
 * 13. AdminDashboard supervisor updates (4 Reference domains + Visit 2) reach the CSV
 */

import {
  generateSPSS_CSV,
  generateLinkingMatchingCSV,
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
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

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

// Test 1: SPSS CSV has 79 columns (NO Child_Name), no Eye_Photo_URL
console.log('\n=== Test 1: SPSS CSV column count and privacy ===');
const stripBom = (line: string) => line.replace(/^\uFEFF/, '');
const csv = generateSPSS_CSV([testRecord]);
const lines = csv.split('\n');
const headers = stripBom(lines[0]).split(',');
assert(headers.length === 79, `SPSS CSV has ${headers.length} columns (expected 79)`);
assert(!headers.some(h => h === 'Child_Name'), 'SPSS CSV does NOT contain Child_Name column (IRB compliant)');
assert(!headers.some(h => h === 'Eye_Photo_URL'), 'SPSS CSV contains no Eye_Photo_URL column');
console.log(`✓ SPSS CSV has 79 IRB-compliant columns (no PII)`);

// Test 1b: Linking CSV has 80 columns INCLUDING Child_Name
console.log('\n=== Test 1b: Linking CSV for PHCC matching ===');
const linkingCsv = generateLinkingMatchingCSV([testRecord]);
const linkingLines = linkingCsv.split('\n');
const linkingHeaders = stripBom(linkingLines[0]).split(',');
assert(linkingHeaders.length === 80, `Linking CSV has ${linkingHeaders.length} columns (expected 80)`);
assert(linkingHeaders[0] === 'Child_Name', `Linking CSV first column is Child_Name (got "${linkingHeaders[0]}")`);
console.log(`✓ Linking CSV has 80 columns including Child_Name`);

// Test 1c: Supabase row mapping preserves child_name and never syncs photos
console.log('\n=== Test 1c: Supabase row mapping ===');
const { mapRecordToSupabaseRow } = await import('../src/utils/supabaseClient');
const mappedRow = mapRecordToSupabaseRow(testRecord as unknown as Parameters<typeof mapRecordToSupabaseRow>[0]);
assert(mappedRow.child_name === 'Test Child', `mapRecordToSupabaseRow preserves child_name (got ${JSON.stringify(mappedRow.child_name)})`);
assert(mappedRow.eye_photo_url === null, 'mapRecordToSupabaseRow keeps eye_photo_url: null (RAM-only photos)');
console.log('✓ Supabase mapping: child_name preserved, eye_photo_url null');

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
const headers88Test5 = stripBom(lines88Test5[0]).split(',');
assert(headers88Test5.length === 79, `CSV with 88 has ${headers88Test5.length} columns`);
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
const headersC0 = stripBom(linesC0[0]).split(',');
assert(headersC0.includes('Consent_Flash_Photo'), 'CSV includes Consent_Flash_Photo column');
assert(headersC0.includes('Smart_IOD_LogMAR'), 'CSV includes Smart_IOD_LogMAR column');
assert(!headersC0.includes('Child_Name'), 'CSV excludes Child_Name (IRB compliant)');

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
const headers88Test7 = stripBom(lines88Test7[0]).split(',');
assert(headers88Test7.length === 79, `CSV has 79 columns (pseudonymized)`);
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

/* ================================================================== *
 * PROMPT 4 — end-to-end sync audit (IndexedDB · Supabase · SPSS)    *
 * ================================================================== */

const { parseRecordBackup, analyzeRecordMerge, createRecordBackup } =
  await import('../src/utils/recordMerge');
const { mapSupabaseRowToRecord } = await import('../src/utils/supabaseClient');

/**
 * The hardest record the protocol can produce:
 *  - consent_flash_photo = 0  → Hirschberg / MRD₁ are NULL (no photo consent)
 *  - Smart_Snellen_OD = '88 …' → LogMAR / IOD are NULL (WHO untestable sentinel)
 * Every layer (IndexedDB payload → Supabase row → SPSS CSV → backup re-import)
 * must carry those NULLs through unchanged.
 */
const auditRecord = {
  ...testRecord,
  Child_ID: 'AUDIT-CONSENT0-88',
  Child_Name: 'طالب اختبار التدقيق',
  Consent_Flash_Photo: 0 as const,
  Smart_Snellen_OD: '88 (غير قابل للفحص - إحالة وجوبية)',
  Smart_LogMAR_OD: null,
  Smart_LogMAR_Worse: null,
  Smart_IOD_LogMAR: null,
  Smart_Untestable_Flag: 1,
  Smart_Untestable_Reason: 2,
  Hirschberg_Asym_mm: null,
  Hirschberg_Prism_Diopters: null,
  MRD1_Min_mm: null,
  Triage_Ocular_Flag: 0,
  AI_Quality_Flag: 0,
  CV_Capture_Method: 0,
  Final_Triage_Referral: 1,
  AlBasar_Composite_Refer_6_12: 0,
  Actual_Referral_Issued: 1,
  Referral_Urgency: 'MODEL_REVIEW' as const,
} as unknown as StudentScreeningRecord;

// Test 9: backup round-trip + merge with null clinical fields
console.log('\n=== Test 9: parseRecordBackup() / analyzeRecordMerge() with NULL clinical fields ===');
const backupJson = JSON.stringify(createRecordBackup([auditRecord]));
const reimported = parseRecordBackup(backupJson);
assert(reimported.length === 1, `parseRecordBackup() re-imported ${reimported.length} record (expected 1)`);
assert(reimported[0].Child_ID === auditRecord.Child_ID, 'Re-imported record keeps the same Child_ID');
assert(reimported[0].Hirschberg_Asym_mm === null, 'Re-imported Hirschberg stays null (not 0)');
assert(reimported[0].MRD1_Min_mm === null, 'Re-imported MRD₁ stays null (not 0)');
assert(reimported[0].Smart_LogMAR_OD === null, 'Re-imported Smart_LogMAR_OD stays null (code 88)');
assert(reimported[0].Smart_IOD_LogMAR === null, 'Re-imported Smart_IOD_LogMAR stays null');
assert(reimported[0].Consent_Flash_Photo === 0, 'Re-imported Consent_Flash_Photo stays 0');

const mergeAnalysis = analyzeRecordMerge([], reimported);
assert(mergeAnalysis.conflicts.length === 0, `Merge reports no conflicts for a NULL-clinical record (got ${mergeAnalysis.conflicts.length})`);
assert(mergeAnalysis.additions.length === 1, `Merge adds the NULL-clinical record (got ${mergeAnalysis.additions.length})`);

// An identical re-import must be recognised as an exact duplicate, not a conflict.
const duplicateAnalysis = analyzeRecordMerge(reimported, reimported);
assert(duplicateAnalysis.conflicts.length === 0, 'Identical re-import produces no conflict');
assert(duplicateAnalysis.exactDuplicates === 1, `Identical re-import counted as duplicate (got ${duplicateAnalysis.exactDuplicates})`);

// A malformed record must be rejected wholesale (no partial import).
let rejectedMalformed = false;
try {
  parseRecordBackup(JSON.stringify({ records: [{ ...auditRecord, Smart_LogMAR_OD: 'NaN' }] }));
} catch {
  rejectedMalformed = true;
}
assert(rejectedMalformed, 'parseRecordBackup() rejects a record with a non-numeric LogMAR');

// Test 10: Supabase payload never carries undefined / NaN / Infinity (22P02 · 22003)
console.log('\n=== Test 10: Supabase payload type safety (22P02 / 22003) ===');
const auditRow = mapRecordToSupabaseRow(auditRecord, 'owner-uuid-1234');
const badValues: string[] = [];
for (const [key, value] of Object.entries(auditRow)) {
  if (value === undefined) { badValues.push(`${key}=undefined`); continue; }
  if (typeof value === 'number' && !Number.isFinite(value)) { badValues.push(`${key}=${value}`); continue; }
  if (typeof value === 'string' && /^\s*(nan|infinity|-infinity)\s*$/i.test(value)) {
    badValues.push(`${key}="${value}"`);
  }
}
assert(badValues.length === 0, `Supabase payload has no undefined/NaN/Infinity (offenders: ${badValues.join(', ') || 'none'})`);

// Every integer column must carry an integral value (no "74.5" for an integer).
const integerColumns = [
  'parental_consent', 'consent_flash_photo', 'grade_level', 'age_years',
  'wears_glasses', 'paper_referral', 'smart_untestable_flag', 'hirschberg_prism_diopters',
  'triage_ocular_flag', 'ai_quality_flag', 'final_triage_referral',
  'follow_up_status', 'gold_standard_confirmed',
];
const nonIntegral: string[] = [];
for (const column of integerColumns) {
  const value = auditRow[column];
  if (value === null || value === undefined) continue;
  if (!Number.isInteger(value)) nonIntegral.push(`${column}=${value}`);
}
assert(nonIntegral.length === 0, `All integer columns are integral (offenders: ${nonIntegral.join(', ') || 'none'})`);

// numeric(6,3) columns must stay inside ±999.999 (22003 guard).
const numeric63Columns = [
  'paper_logmar_od', 'paper_logmar_os', 'smart_logmar_od', 'smart_logmar_os',
  'smart_iod_logmar', 'hirschberg_asym_mm', 'mrd1_min_mm', 'calib_px_per_mm',
];
const overflow: string[] = [];
for (const column of numeric63Columns) {
  const value = auditRow[column];
  if (value === null || value === undefined) continue;
  if (Math.abs(value as number) > 999.999) overflow.push(`${column}=${value}`);
}
assert(overflow.length === 0, `No numeric(6,3) column can overflow (offenders: ${overflow.join(', ') || 'none'})`);

// The decimal stopwatch must survive as a decimal (the column is `numeric`).
const decimalStopwatchRow = mapRecordToSupabaseRow(
  { ...auditRecord, Paper_Time_Sec: 74.5, Smart_Time_Sec: 12.3 } as unknown as StudentScreeningRecord,
  'owner-uuid-1234',
);
assert(decimalStopwatchRow.paper_time_sec === 74.5, `paper_time_sec keeps its decimal (got ${decimalStopwatchRow.paper_time_sec})`);
assert(decimalStopwatchRow.smart_time_sec === 12.3, `smart_time_sec keeps its decimal (got ${decimalStopwatchRow.smart_time_sec})`);

// The NULL clinical fields must reach Postgres as explicit SQL NULL.
assert(auditRow.hirschberg_asym_mm === null, 'hirschberg_asym_mm is SQL NULL (consent=0)');
assert(auditRow.mrd1_min_mm === null, 'mrd1_min_mm is SQL NULL (consent=0)');
assert(auditRow.smart_logmar_od === null, 'smart_logmar_od is SQL NULL (code 88)');
assert(auditRow.smart_iod_logmar === null, 'smart_iod_logmar is SQL NULL (code 88)');
assert(auditRow.cv_capture_method === 0, 'cv_capture_method is 0 when the camera was skipped');

// Test 11: reverse mapping keeps SQL NULL as null (no fabricated 0)
console.log('\n=== Test 11: mapSupabaseRowToRecord() preserves SQL NULL ===');
const roundTripped = mapSupabaseRowToRecord(auditRow as Record<string, unknown>);
assert(roundTripped.Hirschberg_Asym_mm === null, 'Reverse map keeps Hirschberg null');
assert(roundTripped.MRD1_Min_mm === null, 'Reverse map keeps MRD₁ null');
assert(roundTripped.Smart_LogMAR_OD === null, 'Reverse map keeps Smart_LogMAR_OD null');
assert(roundTripped.Smart_IOD_LogMAR === null, 'Reverse map keeps Smart_IOD_LogMAR null');
assert(roundTripped.Consent_Flash_Photo === 0, 'Reverse map keeps Consent_Flash_Photo = 0');
assert(roundTripped.Child_Name === 'طالب اختبار التدقيق', 'Reverse map keeps Child_Name for PHCC matching');
assert(roundTripped._syncStatus === 'synced', 'Reverse map marks the row as synced');

// Test 12: SPSS CSV integrity (BOM + 79 columns) for the audited record
console.log('\n=== Test 12: SPSS CSV integrity for the audited record ===');
const auditCsv = generateSPSS_CSV([auditRecord]);
assert(auditCsv.charCodeAt(0) === 0xFEFF, 'SPSS CSV starts with the UTF-8 BOM');
const auditHeaders = stripBom(auditCsv.split('\n')[0]).split(',');
assert(auditHeaders.length === 79, `Audited SPSS CSV has ${auditHeaders.length} columns (expected 79)`);
const auditRowCells = auditCsv.split('\n')[1].split(',');
const cellFor = (name: string) => auditRowCells[auditHeaders.indexOf(name)];
assert(cellFor('Hirschberg_Nasal_Asym_mm') === '', `Hirschberg cell is empty for NULL (got "${cellFor('Hirschberg_Nasal_Asym_mm')}")`);
assert(cellFor('MRD1_Min_mm') === '', `MRD₁ cell is empty for NULL (got "${cellFor('MRD1_Min_mm')}")`);
assert(cellFor('Smart_LogMAR_OD') === '', `Smart_LogMAR_OD cell is empty for code 88 (got "${cellFor('Smart_LogMAR_OD')}")`);
assert(cellFor('Smart_IOD_LogMAR') === '', `Smart_IOD_LogMAR cell is empty for code 88 (got "${cellFor('Smart_IOD_LogMAR')}")`);
assert(cellFor('Consent_Flash_Photo') === '0', `Consent_Flash_Photo cell is 0 (got "${cellFor('Consent_Flash_Photo')}")`);

// Test 13: AdminDashboard supervisor updates reach the SPSS export
console.log('\n=== Test 13: Supervisor (Reference Standard + Visit 2) updates reach the CSV ===');
const supervisorUpdated = {
  ...auditRecord,
  Gold_Standard_Confirmed: 1,
  Gold_Standard_Method: 'OPHTHALMOLOGY_EXAM',
  Gold_Standard_Criteria: 'CRIT_01',
  Gold_Standard_Examiner_ID: 'GS-EXAMINER-01',
  Gold_Standard_Date: '2026-01-15',
  Gold_Standard_Masked: 'NO',
  FollowUp_Status: 2,
  FollowUp_Attendance_Status: 1,
  FollowUp_Provider_Type: 1,
  FollowUp_Diagnostic_Done: 1,
  FollowUp_Transfer_Dropout_Flag: 0,
  FollowUp_Phone_Attempts: 2,
  // The 4 Reference Standard target domains.
  Ref_Target_Acuity_Refractive: 1,
  Ref_Target_Strabismus: 1,
  Ref_Target_Ptosis: 0,
  Ref_Target_External_Eye: 1,
  Ref_Specialist_ID: 'PHCC-01',
} as unknown as StudentScreeningRecord;

const supervisorCsv = generateSPSS_CSV([supervisorUpdated]);
const supervisorHeaders = stripBom(supervisorCsv.split('\n')[0]).split(',');
const supervisorCells = supervisorCsv.split('\n')[1].split(',');
const supervisorCell = (name: string) => supervisorCells[supervisorHeaders.indexOf(name)];

assert(supervisorHeaders.length === 79, `Supervisor CSV still has ${supervisorHeaders.length} columns (expected 79)`);
assert(supervisorCell('Ref_Target_Acuity_Refractive') === '1', `Ref_Target_Acuity_Refractive exported (got "${supervisorCell('Ref_Target_Acuity_Refractive')}")`);
assert(supervisorCell('Ref_Target_Strabismus') === '1', `Ref_Target_Strabismus exported (got "${supervisorCell('Ref_Target_Strabismus')}")`);
assert(supervisorCell('Ref_Target_Ptosis') === '0', `Ref_Target_Ptosis exported (got "${supervisorCell('Ref_Target_Ptosis')}")`);
assert(supervisorCell('Ref_Target_External_Eye') === '1', `Ref_Target_External_Eye exported (got "${supervisorCell('Ref_Target_External_Eye')}")`);
assert(supervisorCell('Ref_Specialist_ID').replace(/^"|"$/g, '') === 'PHCC-01', `Ref_Specialist_ID exported (got "${supervisorCell('Ref_Specialist_ID')}")`);
// The 9 Visit-2 follow-up columns defined by the protocol.
assert(supervisorCell('FollowUp_Attendance_Status') === '1', `FollowUp_Attendance_Status exported (got "${supervisorCell('FollowUp_Attendance_Status')}")`);
assert(supervisorCell('FollowUp_Provider_Type') === '1', `FollowUp_Provider_Type exported (got "${supervisorCell('FollowUp_Provider_Type')}")`);
assert(supervisorCell('FollowUp_Diagnostic_Done') === '1', `FollowUp_Diagnostic_Done exported (got "${supervisorCell('FollowUp_Diagnostic_Done')}")`);
assert(supervisorCell('FollowUp_Transfer_Dropout_Flag') === '0', `FollowUp_Transfer_Dropout_Flag exported (got "${supervisorCell('FollowUp_Transfer_Dropout_Flag')}")`);
assert(supervisorCell('FollowUp_Phone_Attempts') === '2', `FollowUp_Phone_Attempts exported (got "${supervisorCell('FollowUp_Phone_Attempts')}")`);
assert(supervisorCell('Spectacles_Prescribed') === '0', `Spectacles_Prescribed exported (got "${supervisorCell('Spectacles_Prescribed')}")`);
assert(!supervisorHeaders.includes('Child_Name'), 'Supervisor CSV still excludes Child_Name (IRB)');
assert(!supervisorHeaders.includes('Eye_Photo_URL'), 'Supervisor CSV still excludes Eye_Photo_URL (IRB)');
// The masked reference standard and the overall follow-up status stay OUT of the
// 79-column analysis export (blinding + exact column contract); they live in
// the encrypted-by-RLS Supabase row and in the PHCC linking sheet instead.
assert(!supervisorHeaders.includes('Gold_Standard_Confirmed'), 'Gold_Standard_Confirmed stays out of the analysis CSV (blinding)');
assert(!supervisorHeaders.includes('FollowUp_Status'), 'FollowUp_Status stays out of the analysis CSV (79-column contract)');
const supervisorLinkingCsv = generateLinkingMatchingCSV([supervisorUpdated]);
const supervisorLinkingHeaders = stripBom(supervisorLinkingCsv.split('\n')[0]).split(',');
assert(supervisorLinkingHeaders.length === 80, `Linking CSV still has ${supervisorLinkingHeaders.length} columns (expected 80)`);
assert(supervisorLinkingHeaders.includes('Child_Name'), 'Linking CSV carries Child_Name for PHCC matching');

// The supervisor write path must reach the same mapping layer as the student path.
const supervisorRow = mapRecordToSupabaseRow(supervisorUpdated, 'owner-uuid-1234');
assert(supervisorRow.gold_standard_confirmed === 1, 'Gold_Standard_Confirmed reaches the Supabase row');
assert(supervisorRow.ref_target_acuity_refractive === 1, 'Ref_Target_Acuity_Refractive reaches the Supabase row');
assert(supervisorRow.ref_target_ptosis === 0, 'Ref_Target_Ptosis reaches the Supabase row');
assert(supervisorRow.followup_diagnostic_done === 1, 'FollowUp_Diagnostic_Done reaches the Supabase row');
assert(supervisorRow.follow_up_status === 2, 'FollowUp_Status reaches the Supabase row');

// Test 14: every column the mapper emits must exist in supabase/schema.sql
console.log('\n=== Test 14: mapper columns exist in supabase/schema.sql ===');
const schemaSql = readFileSync(resolve(process.cwd(), 'supabase', 'schema.sql'), 'utf-8');
const schemaColumns = new Set<string>();
for (const match of schemaSql.matchAll(/^\s{2,4}([a-z][a-z0-9_]*)\s+(?:integer|bigint|text|numeric|date|timestamp|boolean|real|double precision)\b/gim)) {
  schemaColumns.add(match[1]);
}
for (const match of schemaSql.matchAll(/add column if not exists\s+([a-z][a-z0-9_]*)\s+/gi)) {
  schemaColumns.add(match[1]);
}
const emittedColumns = Object.keys(mapRecordToSupabaseRow(auditRecord, 'owner-uuid-1234'));
const unknownColumns = emittedColumns.filter((column) => !schemaColumns.has(column));
assert(unknownColumns.length === 0, `Every emitted column exists in schema.sql (unknown: ${unknownColumns.join(', ') || 'none'})`);
assert(schemaColumns.size > 80, `schema.sql exposes ${schemaColumns.size} columns (parsed)`);

// Phase 1 (v6.4): cleanup, offline PWA, Option A-RLS, encrypted handoff QR, hashed PIN
const { runPhase1V64Tests } = await import('./phase1-v64-tests');
await runPhase1V64Tests(assert);

// Phase 2 (v6.4): clinical math, 79-column SPSS engine, blur tiers, randomization, Visit-2 enums
const { runPhase2V64Tests } = await import('./phase2-v64-tests');
await runPhase2V64Tests(assert);

// Phase 3 (v6.4): Supabase schema v6.4, RLS blinding, blinded RPCs, IndexedDB sync outbox
const { runPhase3V64Tests } = await import('./phase3-v64-tests');
await runPhase3V64Tests(assert);

// Phase 4 (v6.4): biostatistics engine, blinded PHCC submission path, SUS/QA exports
const { runPhase4V64Tests } = await import('./phase4-v64-tests');
await runPhase4V64Tests(assert);

// Phase 5 (v6.4): Step 3 camera fallback ladder, Station A controls, washout card, guide sync
const { runPhase5V64Tests } = await import('./phase5-v64-tests');
await runPhase5V64Tests(assert);

// Phase 6 (v6.4): Gate 2 fixed-value clinical & statistical fixtures
const { runV64Fixtures } = await import('./unit-v64-fixtures');
await runV64Fixtures(assert);

console.log('\n✅ All unit tests passed!\n');