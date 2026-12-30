/**
 * ============================================================
 * Protocol v6.4 — Official SPSS export engine (Table 8)
 * ============================================================
 *
 * `albasar_child_dataset.csv` — the primary analytical export — carries the
 * EXACT 79 Protocol v6.4 variables, in order, with:
 *  - zero `Child_Name` and zero `Eye_Photo_URL` (IRB Option A-RLS),
 *  - a UTF-8 BOM (Excel/SPSS Arabic support),
 *  - `null`, `undefined`, `NaN`/`Infinity` and the WHO untestable sentinel
 *    (`88`) exported as an empty cell = SPSS system-missing (SysMis). A raw
 *    `88` must never be imported as a numeric LogMAR value.
 *
 * Supervisors additionally get:
 *  - `generateSPSS_CSV(records, { includeChildName: true })` → the PHCC
 *    linking/matching sheet (80 columns, `Child_Name` first), and
 *  - `generateSpecialistQA_CSV()` → the 9-column blinded 10% duplicate QA file.
 */

import type {
  SpecialistQADuplicateRecord,
  StudentScreeningRecord,
  SUSEvaluationRecord,
} from '../types';
import {
  ACADEMIC_STATUS_CODES,
  FOLLOWUP_ATTENDANCE_CODES,
  LEGACY_ACADEMIC_STATUS_TEXT,
  WHO_UNTESTABLE_CODE,
  canonicalizeExternalEyeFlag,
} from '../constants/protocolV64';
import { isValidLogmar } from './acuityMath';

/**
 * Worse-eye value for export: computed ONLY when both eyes carry valid
 * numeric LogMAR scores. When either eye is untestable (code 88) or missing,
 * the worse-eye column stays system-missing — never a one-eyed surrogate.
 */
const worseEyeBothValid = (
  od: number | null | undefined,
  os: number | null | undefined,
): number | null =>
  isValidLogmar(od) && isValidLogmar(os) ? Math.max(od, os) : null;

type SpssCellKind = 'text' | 'num' | 'binary' | 'code';

interface SpssVariable {
  name: string;
  kind: SpssCellKind;
  get: (record: StudentScreeningRecord) => string | number | null | undefined;
}

/* ------------------------------------------------------------------ *
 * Legacy → official value adapters
 * ------------------------------------------------------------------ */

const firstDefined = <T,>(...values: Array<T | null | undefined>): T | null | undefined => {
  for (const value of values) {
    if (value !== null && value !== undefined) return value;
  }
  return values[values.length - 1];
};

/** WHO pre-screen YES/NO → 1/0; anything else (UNKNOWN/'') → system-missing. */
const preScreenCode = (answer: string | undefined): number | null =>
  answer === 'YES' ? 1 : answer === 'NO' ? 0 : null;

/** Official `Ext_*` cell: stored flag, else derived from Step-3 findings. */
const externalEyeFlagCell = (
  record: StudentScreeningRecord,
  officialField: 'Ext_Eyelid_Crust_Pus' | 'Ext_Watery_Discharge' | 'Ext_Conjunctival_Redness' | 'Ext_Corneal_Haziness',
  flagId: string,
): number | null => {
  const stored = record[officialField];
  if (stored === 0 || stored === 1) return stored;
  const findings = record.WHO_Screening?.externalEyeFindings;
  if (!Array.isArray(findings)) return null;
  const canonical = findings.map(canonicalizeExternalEyeFlag);
  if (canonical.includes(flagId)) return 1;
  // A completed external-eye exam without the flag is a true negative;
  // an exam that never happened stays system-missing.
  return record.WHO_Screening?.externalEyeScreenCompleted ? 0 : null;
};

/**
 * `Academic_Status_Note` (0=Regular, 1=Repeating, 2=Dropout). Legacy records
 * may still carry Arabic free-text notes — they map onto the official codes
 * where unambiguous, otherwise the cell stays system-missing.
 */
export function academicStatusToCode(value: unknown): number | null {
  if (typeof value === 'number' && Number.isInteger(value)) {
    return (ACADEMIC_STATUS_CODES as readonly number[]).includes(value) ? value : null;
  }
  if (typeof value === 'string') {
    const text = value.trim();
    if (!text) return null;
    if (/^[0-2]$/.test(text)) return Number(text);
    return LEGACY_ACADEMIC_STATUS_TEXT[text] ?? null;
  }
  return null;
}

/**
 * `FollowUp_Attendance_Status` (0..5). Legacy pre-v6.4 records used 8/9 as
 * N/A / not-verified sentinels; those are not part of the official domain and
 * are exported as system-missing rather than fabricated into 0..5.
 */
export function attendanceStatusToCode(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isInteger(value)) return null;
  return (FOLLOWUP_ATTENDANCE_CODES as readonly number[]).includes(value) ? value : null;
}

/* ------------------------------------------------------------------ *
 * The EXACT 79 Protocol v6.4 Table 8 variables, in export order
 * ------------------------------------------------------------------ */

const SPSS_VARIABLES: SpssVariable[] = [
  // ---- 01–17 Provenance / environment ----
  { name: 'School_ID', kind: 'text', get: (r) => r.School_ID },
  { name: 'Child_ID', kind: 'text', get: (r) => r.Child_ID },
  { name: 'Examiner_ID_Paper', kind: 'text', get: (r) => firstDefined(r.Examiner_ID_Paper, r.Paper_Examiner_ID, r.Examiner_ID) },
  { name: 'Examiner_ID_AI', kind: 'text', get: (r) => firstDefined(r.Examiner_ID_AI, r.Smart_Examiner_ID, r.Examiner_ID) },
  { name: 'Device_ID', kind: 'text', get: (r) => r.Device_ID },
  { name: 'Device_Model', kind: 'text', get: (r) => r.Device_Model },
  { name: 'OS_Version', kind: 'text', get: (r) => r.OS_Version },
  { name: 'Browser_Version', kind: 'text', get: (r) => r.Browser_Version },
  { name: 'App_Build_Version', kind: 'text', get: (r) => r.App_Build_Version },
  { name: 'CV_Engine_Version', kind: 'text', get: (r) => r.CV_Engine_Version },
  { name: 'Exam_Date_Time', kind: 'text', get: (r) => firstDefined(r.Exam_Date_Time, r.Examination_Date) },
  { name: 'Calibration_Date_Operator', kind: 'text', get: (r) => r.Calibration_Date_Operator },
  { name: 'Calib_Session_Valid', kind: 'binary', get: (r) => r.Calib_Session_Valid },
  { name: 'Calib_pxPerMM', kind: 'num', get: (r) => r.Calib_pxPerMM },
  { name: 'Testing_Dist_m', kind: 'num', get: (r) => r.Testing_Dist_m },
  { name: 'Ambient_Lux', kind: 'num', get: (r) => r.Ambient_Lux },
  { name: 'Screen_Luminance_cd_m2', kind: 'num', get: (r) => r.Screen_Luminance_cd_m2 },

  // ---- 18–29 School / consent / demographics / randomization ----
  { name: 'School_Sector', kind: 'text', get: (r) => r.School_Sector },
  { name: 'School_Coverage_Mode', kind: 'text', get: (r) => r.School_Coverage_Mode },
  { name: 'Consent_Vision', kind: 'binary', get: (r) => firstDefined(r.Consent_Vision, r.Parental_Consent) },
  { name: 'Consent_Flash_Photo', kind: 'binary', get: (r) => r.Consent_Flash_Photo },
  { name: 'Grade_Level', kind: 'num', get: (r) => r.Grade_Level },
  { name: 'Age_Months', kind: 'num', get: (r) => r.Age_Months },
  { name: 'Biological_Sex', kind: 'text', get: (r) => firstDefined(r.Biological_Sex, r.Gender) },
  { name: 'Baseline_Spectacle_Use', kind: 'binary', get: (r) => firstDefined(r.Baseline_Spectacle_Use, r.Wears_Glasses) },
  { name: 'Baseline_Spectacle_Source', kind: 'text', get: (r) => r.Baseline_Spectacle_Source },
  { name: 'Random_Block_Seq', kind: 'text', get: (r) => r.Random_Block_Seq },
  { name: 'Exam_Period_AI', kind: 'text', get: (r) => r.Exam_Period_AI },
  { name: 'Optotype_Chart_AgeRule', kind: 'text', get: (r) => r.Optotype_Chart_AgeRule },

  // ---- 30–32 WHO pre-screen history flags ----
  { name: 'Pre_Has_Diabetes', kind: 'code', get: (r) => firstDefined(r.Pre_Has_Diabetes, preScreenCode(r.WHO_PreScreen?.diabetes)) },
  { name: 'Pre_Eye_Pain_Itching', kind: 'code', get: (r) => firstDefined(r.Pre_Eye_Pain_Itching, preScreenCode(r.WHO_PreScreen?.eyePainOrSevereItch)) },
  {
    name: 'Pre_Parent_Teacher_Concern',
    kind: 'code',
    get: (r) => {
      if (typeof r.Pre_Parent_Teacher_Concern === 'number') return r.Pre_Parent_Teacher_Concern;
      const parent = r.WHO_PreScreen?.parentVisionConcern;
      const teacher = r.WHO_PreScreen?.teacherVisionConcern;
      if (parent === 'YES' || teacher === 'YES') return 1;
      if (parent === 'NO' && teacher === 'NO') return 0;
      return null;
    },
  },

  // ---- 33–39 Station B: paper 6 m wall Snellen ----
  { name: 'Snellen6m_LogMAR_OD', kind: 'num', get: (r) => firstDefined(r.Snellen6m_LogMAR_OD, r.Paper_LogMAR_OD) },
  { name: 'Snellen6m_LogMAR_OS', kind: 'num', get: (r) => firstDefined(r.Snellen6m_LogMAR_OS, r.Paper_LogMAR_OS) },
  {
    name: 'Snellen6m_LogMAR_Worse',
    kind: 'num',
    get: (r) => firstDefined(r.Snellen6m_LogMAR_Worse, r.Paper_LogMAR_Worse, worseEyeBothValid(r.Paper_LogMAR_OD, r.Paper_LogMAR_OS)),
  },
  { name: 'Snellen6m_Untestable_Flag', kind: 'binary', get: (r) => firstDefined(r.Snellen6m_Untestable_Flag, r.Paper_Untestable_Flag) },
  { name: 'Snellen6m_Refer_6_12', kind: 'binary', get: (r) => firstDefined(r.Snellen6m_Refer_6_12, r.Paper_Referral) },
  { name: 'Snellen6m_Refer_6_9_5', kind: 'binary', get: (r) => r.Snellen6m_Refer_6_9_5 },
  { name: 'Snellen6m_Time_Sec', kind: 'num', get: (r) => firstDefined(r.Snellen6m_Time_Sec, r.Paper_Time_Sec) },

  // ---- 40–48 Station C: smart 2 m ladder ----
  { name: 'Smart_LogMAR_OD', kind: 'num', get: (r) => r.Smart_LogMAR_OD },
  { name: 'Smart_LogMAR_OS', kind: 'num', get: (r) => r.Smart_LogMAR_OS },
  {
    name: 'Smart_LogMAR_Worse',
    kind: 'num',
    get: (r) => firstDefined(r.Smart_LogMAR_Worse, worseEyeBothValid(r.Smart_LogMAR_OD, r.Smart_LogMAR_OS)),
  },
  { name: 'Smart_IOD_LogMAR', kind: 'num', get: (r) => r.Smart_IOD_LogMAR },
  { name: 'Smart_Untestable_Flag', kind: 'binary', get: (r) => r.Smart_Untestable_Flag },
  { name: 'Smart_Untestable_Reason', kind: 'code', get: (r) => r.Smart_Untestable_Reason },
  { name: 'Smart_Acuity_Refer_6_12', kind: 'binary', get: (r) => r.Smart_Acuity_Refer_6_12 },
  { name: 'Smart_Acuity_Refer_6_9_5', kind: 'binary', get: (r) => r.Smart_Acuity_Refer_6_9_5 },
  { name: 'Smart_Acuity_Time_Sec', kind: 'num', get: (r) => r.Smart_Acuity_Time_Sec },

  // ---- 49–55 Classical CV ocular biometry / triage ----
  { name: 'Hirschberg_Nasal_Asym_mm', kind: 'num', get: (r) => firstDefined(r.Hirschberg_Nasal_Asym_mm, r.Hirschberg_Asym_mm) },
  { name: 'Hirschberg_Prism_Delta', kind: 'num', get: (r) => firstDefined(r.Hirschberg_Prism_Delta, r.Hirschberg_Prism_Diopters) },
  { name: 'CV_Strabismus_Flag', kind: 'binary', get: (r) => r.CV_Strabismus_Flag },
  { name: 'MRD1_Min_mm', kind: 'num', get: (r) => r.MRD1_Min_mm },
  { name: 'CV_Ptosis_Flag', kind: 'binary', get: (r) => r.CV_Ptosis_Flag },
  { name: 'CV_Capture_Method', kind: 'code', get: (r) => r.CV_Capture_Method },
  { name: 'CV_Failure_Retry_Count', kind: 'num', get: (r) => r.CV_Failure_Retry_Count },
  // 56
  { name: 'Smart_Total_Time_Sec', kind: 'num', get: (r) => r.Smart_Total_Time_Sec },

  // ---- 57–61 WHO Sec 3.4 external eye + local asthenopia ----
  { name: 'Ext_Eyelid_Crust_Pus', kind: 'binary', get: (r) => externalEyeFlagCell(r, 'Ext_Eyelid_Crust_Pus', 'EXT_EYELID_CRUST_PUS') },
  { name: 'Ext_Watery_Discharge', kind: 'binary', get: (r) => externalEyeFlagCell(r, 'Ext_Watery_Discharge', 'EXT_WATERY_DISCHARGE') },
  { name: 'Ext_Conjunctival_Redness', kind: 'binary', get: (r) => externalEyeFlagCell(r, 'Ext_Conjunctival_Redness', 'EXT_CONJUNCTIVAL_REDNESS') },
  { name: 'Ext_Corneal_Haziness', kind: 'binary', get: (r) => externalEyeFlagCell(r, 'Ext_Corneal_Haziness', 'EXT_CORNEAL_HAZINESS') },
  { name: 'Local_Asthenopia_Score', kind: 'num', get: (r) => firstDefined(r.Local_Asthenopia_Score, r.Asthenopia_Score) },

  // ---- 62–64 Decision ----
  { name: 'AlBasar_Composite_Refer_6_12', kind: 'binary', get: (r) => r.AlBasar_Composite_Refer_6_12 },
  { name: 'Actual_Referral_Issued', kind: 'binary', get: (r) => r.Actual_Referral_Issued },
  { name: 'Blur_Card_Tier', kind: 'code', get: (r) => r.Blur_Card_Tier },

  // ---- 65–69 Reference standard (Visit 1) ----
  { name: 'Ref_Specialist_ID', kind: 'text', get: (r) => r.Ref_Specialist_ID },
  { name: 'Ref_Target_Acuity_Refractive', kind: 'code', get: (r) => r.Ref_Target_Acuity_Refractive },
  { name: 'Ref_Target_Strabismus', kind: 'code', get: (r) => r.Ref_Target_Strabismus },
  { name: 'Ref_Target_Ptosis', kind: 'code', get: (r) => r.Ref_Target_Ptosis },
  { name: 'Ref_Target_External_Eye', kind: 'code', get: (r) => r.Ref_Target_External_Eye },

  // ---- 70–79 Visit-2 follow-up ----
  { name: 'FollowUp_Attendance_Status', kind: 'code', get: (r) => attendanceStatusToCode(r.FollowUp_Attendance_Status) },
  { name: 'FollowUp_Provider_Type', kind: 'code', get: (r) => r.FollowUp_Provider_Type },
  { name: 'FollowUp_Diagnostic_Done', kind: 'binary', get: (r) => r.FollowUp_Diagnostic_Done },
  { name: 'FollowUp_Transfer_Dropout_Flag', kind: 'code', get: (r) => r.FollowUp_Transfer_Dropout_Flag },
  { name: 'FollowUp_Phone_Attempts', kind: 'num', get: (r) => r.FollowUp_Phone_Attempts },
  { name: 'Tier2_Cycloplegic_Done', kind: 'binary', get: (r) => r.Tier2_Cycloplegic_Done },
  { name: 'Spectacles_Prescribed', kind: 'binary', get: (r) => r.Spectacles_Prescribed },
  { name: 'Spectacles_Dispensed_Source', kind: 'code', get: (r) => r.Spectacles_Dispensed_Source },
  { name: 'Days_to_Dispensing', kind: 'num', get: (r) => r.Days_to_Dispensing },
  { name: 'Academic_Status_Note', kind: 'code', get: (r) => academicStatusToCode(r.Academic_Status_Note) },
];

/** The official column names in exact export order (79 columns). */
export const OFFICIAL_SPSS_COLUMNS: readonly string[] = SPSS_VARIABLES.map((variable) => variable.name);

/** Number of variables in the Protocol v6.4 analysis schema (79, pseudonymized). */
export const SPSS_VARIABLE_COUNT = SPSS_VARIABLES.length;

/* ------------------------------------------------------------------ *
 * CSV serialisation (UTF-8 BOM + SysMis rules)
 * ------------------------------------------------------------------ */

/** Quote a CSV text cell (RFC 4180) and neutralise embedded quotes. */
const quoteCsvCell = (value: string | number | null | undefined) =>
  `"${String(value ?? '').replace(/"/g, '""')}"`;

/** SPSS system-missing: null, non-finite values and the WHO 88 sentinel become `''`. */
const numCsvCell = (value: number | null | undefined): string => {
  if (value === null || value === undefined) return '';
  if (!Number.isFinite(value)) return '';
  if (value === WHO_UNTESTABLE_CODE) return '';
  return String(value);
};

/** Binary (0/1) variable; anything else is unknown → system-missing. */
const binaryCsvCell = (value: number | null | undefined): string =>
  value === 0 || value === 1 ? String(value) : '';

/** Coded variable (integer code); anything else is unknown → system-missing. */
const codeCsvCell = (value: number | null | undefined): string => {
  if (value === null || value === undefined) return '';
  if (!Number.isFinite(value)) return '';
  if (!Number.isInteger(value)) return '';
  if (value === WHO_UNTESTABLE_CODE) return '';
  return String(value);
};

/** Render one variable cell according to its declared SPSS kind. */
const cellFor = (variable: SpssVariable, record: StudentScreeningRecord): string => {
  const value = variable.get(record);
  switch (variable.kind) {
    case 'num':
      return numCsvCell(typeof value === 'number' ? value : Number.NaN);
    case 'binary':
      return binaryCsvCell(typeof value === 'number' ? value : Number.NaN);
    case 'code':
      return codeCsvCell(typeof value === 'number' ? value : Number.NaN);
    default:
      return quoteCsvCell(
        typeof value === 'string'
          ? value
          : value === null || value === undefined
            ? ''
            : String(value),
      );
  }
};

/** Shared CSV serialiser: header row + one row per record, with a UTF-8 BOM. */
const buildCsv = (variables: SpssVariable[], records: StudentScreeningRecord[]): string => {
  const headers = variables.map((variable) => variable.name);
  const rows = records.map((record) =>
    variables.map((variable) => cellFor(variable, record)).join(','),
  );
  // UTF-8 BOM: \uFEFF (Excel/SPSS Arabic support)
  return '\uFEFF' + headers.join(',') + '\n' + rows.join('\n');
};

/**
 * Generate the Protocol v6.4 pseudonymized CSV (79 columns) with a UTF-8 BOM.
 *
 * This is the IRB / STARD-AI compliant analytical export: it contains **no**
 * `Child_Name` and no photo URLs. `null`, `undefined`, `NaN`/`Infinity` and
 * the WHO untestable sentinel (`88`) are all exported as an empty cell (SPSS
 * system-missing).
 *
 * @param options.includeChildName - SUPERVISOR-ONLY linking mode: prepends
 *   `Child_Name` as column 1 (80 columns total) for PHCC matching. Never use
 *   this output in the SPSS analysis pipeline.
 */
export function generateSPSS_CSV(
  records: StudentScreeningRecord[],
  options?: { includeChildName?: boolean },
): string {
  if (records.length === 0) return '';
  const variables = options?.includeChildName ? SPSS_LINKING_VARIABLES : SPSS_VARIABLES;
  return buildCsv(variables, records);
}

/**
 * PHCC linking / matching sheet: the same 79 protocol columns plus
 * `Child_Name` as the first column (80 columns total, UTF-8 BOM).
 *
 * This export is **not** for analysis. It exists so a supervisor or an
 * independent blinded PHCC staff member can match a school record to the
 * corresponding clinic record for the same student. Keep it out of the SPSS
 * analysis pipeline.
 */
const SPSS_LINKING_VARIABLES: SpssVariable[] = [
  { name: 'Child_Name', kind: 'text', get: (r) => r.Child_Name },
  ...SPSS_VARIABLES,
];

/** Number of columns in the PHCC linking export (79 protocol + Child_Name). */
export const LINKING_VARIABLE_COUNT = SPSS_LINKING_VARIABLES.length;

/** @deprecated Use generateSPSS_CSV(records, { includeChildName: true }) instead. */
export function generateLinkingMatchingCSV(records: StudentScreeningRecord[]): string {
  if (records.length === 0) return '';
  return buildCsv(SPSS_LINKING_VARIABLES, records);
}

/**
 * 10% blinded duplicate QA exam export (`albasar_specialist_qa.csv`).
 * Exactly 9 columns, UTF-8 BOM, no `Child_Name`:
 * School_ID, Child_ID, Primary_Specialist_ID, QA_Specialist_ID, QA_Exam_Date,
 * QA_Ref_Target_Acuity_Refractive, QA_Ref_Target_Strabismus,
 * QA_Ref_Target_Ptosis, QA_Ref_Target_External_Eye.
 */
export function generateSpecialistQA_CSV(records: SpecialistQADuplicateRecord[]): string {
  if (records.length === 0) return '';
  const headers = [
    'School_ID',
    'Child_ID',
    'Primary_Specialist_ID',
    'QA_Specialist_ID',
    'QA_Exam_Date',
    'QA_Ref_Target_Acuity_Refractive',
    'QA_Ref_Target_Strabismus',
    'QA_Ref_Target_Ptosis',
    'QA_Ref_Target_External_Eye',
  ];
  const rows = records.map((record) => [
    quoteCsvCell(record.School_ID),
    quoteCsvCell(record.Child_ID),
    quoteCsvCell(record.Primary_Specialist_ID),
    quoteCsvCell(record.QA_Specialist_ID),
    quoteCsvCell(record.QA_Exam_Date),
    codeCsvCell(record.QA_Ref_Target_Acuity_Refractive),
    codeCsvCell(record.QA_Ref_Target_Strabismus),
    codeCsvCell(record.QA_Ref_Target_Ptosis),
    codeCsvCell(record.QA_Ref_Target_External_Eye),
  ].join(','));
  return '\uFEFF' + headers.join(',') + '\n' + rows.join('\n');
}

/** Exported for invariant tests that need the sentinel value directly. */
export const UNTESTABLE_NUMERIC_SENTINEL = WHO_UNTESTABLE_CODE;

/** True when a numeric LogMAR cell must be exported as system-missing. */
export function isSystemMissingLogmar(value: number | null | undefined): boolean {
  return !isValidLogmar(value);
}

/**
 * Examiner SUS export (`albasar_sus_examiner.csv`) — the official 12-variable
 * header, UTF-8 BOM, one row per examiner evaluation:
 * `Examiner_ID, Q1..Q10, SUS_Total_Score`.
 */
export function generateSUS_Examiner_CSV(evaluations: SUSEvaluationRecord[]): string {
  if (evaluations.length === 0) return '';
  const headers = [
    'Examiner_ID',
    'Q1', 'Q2', 'Q3', 'Q4', 'Q5', 'Q6', 'Q7', 'Q8', 'Q9', 'Q10',
    'SUS_Total_Score',
  ];
  const answerCell = (value: number | undefined): string => {
    const parsed = typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 5
      ? value
      : null;
    return parsed === null ? '' : String(parsed);
  };
  const scoreCell = (value: number | undefined): string => {
    const parsed = typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100
      ? value
      : null;
    return parsed === null ? '' : String(parsed);
  };
  const rows = evaluations.map((evaluation) => [
    quoteCsvCell(evaluation.examinerId),
    ...[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((index) => answerCell(evaluation.answers?.[index])),
    scoreCell(evaluation.susScore),
  ].join(','));
  return '\uFEFF' + headers.join(',') + '\n' + rows.join('\n');
}
