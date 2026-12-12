import { generateSPSS_CSV, SPSS_VARIABLE_COUNT } from '../src/utils/acuityMath.ts';

const record = {
  Child_ID: 'BAB-SPS-101',
  Child_Age_Months: 72,
  Child_Gender: 'M',
  School_ID: 'SCH-001',
  Chart_Mode: 'Standard',
  Wears_Glasses: 1,
  OD_Visual_Acuity: '6/6',
  OS_Visual_Acuity: '6/6',
  OD_LogMAR: 0,
  OS_LogMAR: 0,
  Composite_LogMAR: 0,
  Referral_Target: 0,
};

const csv = generateSPSS_CSV([record]);
const lines = csv.replace(/^\uFEFF/, '').split(/\r?\n/).filter((line) => line.length > 0);
const header = lines[0].split(',');
const values = lines[1].split(',');

const forbidden = ['Child_Name', 'Eye_Photo_URL', 'School_Name', 'Paper_Untestable_Reason', 'AI_Quality_Flag', 'Referral_PHCC', 'FollowUp_Status', 'Spectacles_Prescribed_Fitted'];
const leaked = forbidden.filter((name) => header.includes(name));

const result = {
  declaredCount: SPSS_VARIABLE_COUNT,
  headerCount: header.length,
  valueCount: values.length,
  hasBom: csv.charCodeAt(0) === 0xfeff,
  leaked,
  firstHeaders: header.slice(0, 4),
  lastHeaders: header.slice(-4),
};

console.log(JSON.stringify(result, null, 2));
if (result.declaredCount !== 79 || result.headerCount !== 79 || result.valueCount !== 79 || leaked.length || !result.hasBom) {
  console.error('SPSS CHECK FAILED');
  process.exitCode = 1;
} else {
  console.log('SPSS 79-VARIABLE CHECK PASSED');
}
