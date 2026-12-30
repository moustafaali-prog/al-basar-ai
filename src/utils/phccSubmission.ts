/**
 * ============================================================
 * Protocol v6.4 — PHCC blinded submission helpers (Phase 4)
 * ============================================================
 *
 * Pure, testable glue between the blinded PHCC UI and the
 * `submit_phcc_verification` RPC / the sync outbox:
 *  - masked roster view-models (Station B/C scores can NEVER appear),
 *  - optional AAPOS (2022) suggestions from the raw clinical entry,
 *  - the Visit-2 skip rule (attendance 0 → dependents zeroed, days NULL),
 *  - the 10% QA duplicate identity/format validation (SPEC-01..05).
 */

import { paperSnellenToLogmar } from './acuityMath';
import type { StudentScreeningRecord } from '../types';

/* ------------------------------------------------------------------ *
 * Masked roster view-model
 * ------------------------------------------------------------------ */

export interface PhccVisit2State {
  attendance: number | null;
  provider: number | null;
  diagnostic: number | null;
  transfer: number | null;
  phone: number | null;
  tier2: number | null;
  prescribed: number | null;
  dispensed: number | null;
  days: number | null;
  academic: number | null;
}

export interface PhccRosterItem {
  childId: string;
  childName: string;
  schoolId: string;
  schoolName: string;
  ageMonths: number | null;
  gradeLevel: number | null;
  biologicalSex: string;
  examDate: string;
  refSpecialistId: string;
  goldStandardConfirmed: number;
  goldStandardDate: string;
  targets: {
    acuity: number;
    strabismus: number;
    ptosis: number;
    externalEye: number;
  };
  /** True only AFTER the Visit-1 result (gold_standard_confirmed 0/1). */
  visit2Eligible: boolean;
  visit2: PhccVisit2State;
}

const numOrNull = (value: unknown): number | null => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

const strOr = (value: unknown, fallback = ''): string =>
  value === null || value === undefined ? fallback : String(value);

/**
 * Masked projection from a LOCAL record. Station B/C scores, LogMAR values,
 * Hirschberg/MRD₁ measurements, `Actual_Referral_Issued` and `Blur_Card_Tier`
 * are deliberately NOT part of the shape — the blinding is structural.
 */
export function rosterItemFromLocalRecord(record: StudentScreeningRecord): PhccRosterItem {
  const gold = record.Gold_Standard_Confirmed;
  return {
    childId: record.Child_ID,
    childName: record.Child_Name ?? '',
    schoolId: record.School_ID ?? '',
    schoolName: record.School_Name ?? '',
    ageMonths: record.Age_Months ?? null,
    gradeLevel: record.Grade_Level ?? null,
    biologicalSex: record.Gender ?? '',
    examDate: record.Examination_Date ?? '',
    refSpecialistId: record.Ref_Specialist_ID ?? '',
    goldStandardConfirmed: gold === 0 || gold === 1 ? gold : 99,
    goldStandardDate: record.Gold_Standard_Date ?? '',
    targets: {
      acuity: record.Ref_Target_Acuity_Refractive ?? 9,
      strabismus: record.Ref_Target_Strabismus ?? 9,
      ptosis: record.Ref_Target_Ptosis ?? 9,
      externalEye: record.Ref_Target_External_Eye ?? 9,
    },
    visit2Eligible: gold === 0 || gold === 1,
    visit2: {
      attendance: record.FollowUp_Attendance_Status ?? null,
      provider: record.FollowUp_Provider_Type ?? null,
      diagnostic: record.FollowUp_Diagnostic_Done ?? null,
      transfer: record.FollowUp_Transfer_Dropout_Flag ?? null,
      phone: record.FollowUp_Phone_Attempts ?? null,
      tier2: record.Tier2_Cycloplegic_Done ?? null,
      prescribed: record.Spectacles_Prescribed ?? null,
      dispensed: record.Spectacles_Dispensed_Source ?? null,
      days: record.Days_to_Dispensing ?? null,
      academic: typeof record.Academic_Status_Note === 'number'
        ? record.Academic_Status_Note
        : null,
    },
  };
}

/** Masked projection from a `get_phcc_blinded_roster` RPC row. */
export function rosterItemFromRpcRow(row: Record<string, unknown>): PhccRosterItem {
  const gold = numOrNull(row.gold_standard_confirmed);
  return {
    childId: strOr(row.child_id),
    childName: strOr(row.child_name),
    schoolId: strOr(row.school_id),
    schoolName: strOr(row.school_name),
    ageMonths: numOrNull(row.age_months),
    gradeLevel: numOrNull(row.grade_level),
    biologicalSex: strOr(row.biological_sex),
    examDate: strOr(row.examination_date),
    refSpecialistId: strOr(row.ref_specialist_id),
    goldStandardConfirmed: gold === 0 || gold === 1 ? gold : 99,
    goldStandardDate: strOr(row.gold_standard_date),
    targets: {
      acuity: numOrNull(row.ref_target_acuity_refractive) ?? 9,
      strabismus: numOrNull(row.ref_target_strabismus) ?? 9,
      ptosis: numOrNull(row.ref_target_ptosis) ?? 9,
      externalEye: numOrNull(row.ref_target_external_eye) ?? 9,
    },
    visit2Eligible: row.visit2_eligible === true,
    visit2: {
      attendance: numOrNull(row.followup_attendance_status),
      provider: numOrNull(row.followup_provider_type),
      diagnostic: numOrNull(row.followup_diagnostic_done),
      transfer: numOrNull(row.followup_transfer_dropout_flag),
      phone: numOrNull(row.followup_phone_attempts),
      tier2: numOrNull(row.tier2_cycloplegic_done),
      prescribed: numOrNull(row.spectacles_prescribed),
      dispensed: numOrNull(row.spectacles_dispensed_source),
      days: numOrNull(row.days_to_dispensing),
      academic: numOrNull(row.academic_status_note),
    },
  };
}

/* ------------------------------------------------------------------ *
 * Optional raw clinical entry → AAPOS (2022) suggestions
 * ------------------------------------------------------------------ */

export interface PhccClinicalEntry {
  odSph: string;
  odCyl: string;
  odAxis: string;
  osSph: string;
  osCyl: string;
  osAxis: string;
  /** Best-corrected visual acuity labels (e.g. '6/6', '6/12'). */
  odBcva: string;
  osBcva: string;
  /** Cover–uncover prism Δ (> 8Δ suggests strabismus). */
  coverDelta: number | null;
  /** Clinical MRD₁ in mm (< 2.5 suggests ptosis). */
  clinicalMrd1: number | null;
  /** Anterior segment + red reflex normal? (null = not assessed). */
  anteriorNormal: boolean | null;
}

export const emptyClinicalEntry: PhccClinicalEntry = {
  odSph: '', odCyl: '', odAxis: '',
  osSph: '', osCyl: '', osAxis: '',
  odBcva: '', osBcva: '',
  coverDelta: null,
  clinicalMrd1: null,
  anteriorNormal: null,
};

/** Spherical equivalent = Sph + Cyl/2 (rounded to 2dp); null when incomplete. */
export function sphericalEquivalent(sph: string, cyl: string): number | null {
  const sphValue = Number.parseFloat(sph);
  const cylValue = Number.parseFloat(cyl);
  if (!Number.isFinite(sphValue) || !Number.isFinite(cylValue)) return null;
  return Math.round((sphValue + cylValue / 2) * 100) / 100;
}

export interface AaposSuggestions {
  acuity: 0 | 1 | null;
  strabismus: 0 | 1 | null;
  ptosis: 0 | 1 | null;
  externalEye: 0 | 1 | null;
}

/**
 * AAPOS (2022) code suggestions. They are advisory only — the specialist
 * always confirms the final codes, and saving from the direct code entry is
 * never blocked by a missing clinical field.
 */
export function suggestAaposCodes(clinical: PhccClinicalEntry): AaposSuggestions {
  return {
    acuity: suggestAcuityCode(clinical),
    strabismus: clinical.coverDelta === null ? null : (clinical.coverDelta > 8 ? 1 : 0),
    ptosis: clinical.clinicalMrd1 === null ? null : (clinical.clinicalMrd1 < 2.5 ? 1 : 0),
    externalEye: clinical.anteriorNormal === null ? null : (clinical.anteriorNormal ? 0 : 1),
  };
}

function suggestAcuityCode(clinical: PhccClinicalEntry): 0 | 1 | null {
  const values = [clinical.odBcva, clinical.osBcva]
    .map((label) => label.trim())
    .filter((label) => label.length > 0);
  if (values.length === 0) return null;
  const logmarValues = values
    .map((label) => paperSnellenToLogmar(label))
    .filter((value): value is number => value !== undefined);
  if (logmarValues.length === 0) return null;
  return Math.max(...logmarValues) > 0.30 ? 1 : 0;
}

/* ------------------------------------------------------------------ *
 * Visit-2 skip rule + submission assembly
 * ------------------------------------------------------------------ */

/** Visit-2 follow-up fields as raw entry values (string states from the UI). */
export interface Visit2Draft {
  attendance: number | null;
  provider: number | null;
  diagnostic: number | null;
  transfer: number | null;
  phone: number | null;
  tier2: number | null;
  prescribed: number | null;
  dispensed: number | null;
  days: number | null;
  academic: number | null;
}

/**
 * Visit-2 skip rule (Protocol v6.4): `FollowUp_Attendance_Status = 0`
 * (child not referred) zeroes every dependent field and keeps
 * `Days_to_Dispensing = null`. Any other attendance passes through.
 */
export function applyVisit2SkipRule(draft: Visit2Draft): Visit2Draft {
  if (draft.attendance !== 0) return draft;
  return {
    attendance: 0,
    provider: 0,
    diagnostic: 0,
    transfer: 0,
    phone: 0,
    tier2: 0,
    prescribed: 0,
    dispensed: 0,
    days: null,
    academic: 0,
  };
}

/**
 * 10% QA duplicate validation: both ids must match the SPEC-01..05 format
 * and the QA specialist must differ from the primary specialist.
 */
export function qaEntryError(
  primarySpecialistId: string,
  qaSpecialistId: string,
): string | null {
  const primary = primarySpecialistId.trim().toUpperCase();
  const qa = qaSpecialistId.trim().toUpperCase();
  if (!qa) return 'أدخل معرّف أخصائي الفحص المكرر (SPEC-01..05).';
  if (!/^SPEC-0[1-5]$/.test(primary)) return 'معرّف الأخصائي الأساسي يجب أن يطابق الصيغة SPEC-01..05.';
  if (!/^SPEC-0[1-5]$/.test(qa)) return 'معرّف أخصائي الـQA يجب أن يطابق الصيغة SPEC-01..05.';
  if (qa === primary) return 'لا يجوز أن يكون الفاحص المكرر هو نفسه الأخصائي الأساسي.';
  return null;
}

/** True when the two masked target rows are identical code-for-code. */
export function targetsMatch(
  a: { acuity: number; strabismus: number; ptosis: number; externalEye: number },
  b: { acuity: number; strabismus: number; ptosis: number; externalEye: number },
): boolean {
  return a.acuity === b.acuity
    && a.strabismus === b.strabismus
    && a.ptosis === b.ptosis
    && a.externalEye === b.externalEye;
}
