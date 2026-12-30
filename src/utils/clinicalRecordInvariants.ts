import type { StudentScreeningRecord } from '../types';

/**
 * WHO code 88 is an administrative sentinel, not a LogMAR measurement.
 * It must never be persisted in a numeric LogMAR/iod column.
 */
export const UNTESTABLE_NUMERIC_SENTINEL = 88;

const isUntestableNumber = (value: unknown): boolean =>
  typeof value === 'number' && Number.isFinite(value) && value === UNTESTABLE_NUMERIC_SENTINEL;

const nullableLogmar = (value: number | null | undefined): number | null =>
  isUntestableNumber(value) ? null : value ?? null;

/**
 * Applies the protocol's SQL-NULL invariants to a local, imported, or legacy
 * record without mutating the caller's object.
 *
 * Rules:
 *  - flash-photo consent `0` means no ocular photograph/measurement was
 *    obtained, so Hirschberg, prism, and MRD₁ remain SQL NULL;
 *  - code `88` remains only in the Snellen/sentinel fields and becomes SQL
 *    NULL in every LogMAR/iod column (legacy and official v6.4 mirrors);
 *  - if either smart eye is untestable, the derived worse-eye and inter-ocular
 *    difference are also NULL.
 */
export function normalizeClinicalRecordInvariants(
  record: StudentScreeningRecord,
): StudentScreeningRecord {
  const normalized: StudentScreeningRecord = { ...record };

  const paperOd = nullableLogmar(normalized.Paper_LogMAR_OD);
  const paperOs = nullableLogmar(normalized.Paper_LogMAR_OS);
  const smartOd = nullableLogmar(normalized.Smart_LogMAR_OD);
  const smartOs = nullableLogmar(normalized.Smart_LogMAR_OS);

  normalized.Paper_LogMAR_OD = paperOd;
  normalized.Paper_LogMAR_OS = paperOs;
  normalized.Paper_LogMAR_Worse = nullableLogmar(normalized.Paper_LogMAR_Worse);
  normalized.Smart_LogMAR_OD = smartOd;
  normalized.Smart_LogMAR_OS = smartOs;
  normalized.Smart_LogMAR_Worse = nullableLogmar(normalized.Smart_LogMAR_Worse);
  normalized.Smart_IOD_LogMAR = nullableLogmar(normalized.Smart_IOD_LogMAR);

  // Official v6.4 mirror columns obey the same sentinel rules.
  normalized.Snellen6m_LogMAR_OD = nullableLogmar(normalized.Snellen6m_LogMAR_OD);
  normalized.Snellen6m_LogMAR_OS = nullableLogmar(normalized.Snellen6m_LogMAR_OS);
  normalized.Snellen6m_LogMAR_Worse = nullableLogmar(normalized.Snellen6m_LogMAR_Worse);

  if (paperOd === null || paperOs === null) {
    normalized.Paper_LogMAR_Worse = null;
    normalized.Snellen6m_LogMAR_Worse = null;
  }
  if (smartOd === null || smartOs === null) {
    normalized.Smart_LogMAR_Worse = null;
    normalized.Smart_IOD_LogMAR = null;
  }

  if (normalized.Consent_Flash_Photo === 0) {
    normalized.Hirschberg_Asym_mm = null;
    normalized.Hirschberg_Prism_Diopters = null;
    normalized.Hirschberg_Nasal_Asym_mm = null;
    normalized.Hirschberg_Prism_Delta = null;
    normalized.MRD1_Min_mm = null;
    normalized.Triage_Ocular_Flag = 0;
    normalized.AI_Quality_Flag = 0;
    normalized.CV_Capture_Method = 0;
    normalized.CV_Strabismus_Flag = 0;
    normalized.CV_Ptosis_Flag = 0;
  }

  return normalized;
}
