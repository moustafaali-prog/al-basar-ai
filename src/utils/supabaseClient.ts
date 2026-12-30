import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import type {
  SpecialistQADuplicateRecord,
  StudentScreeningRecord,
  SUSEvaluationRecord,
} from '../types';
import { normalizeClinicalRecordInvariants } from './clinicalRecordInvariants';
import { academicStatusToCode, attendanceStatusToCode } from './spssExport';
import {
  clearOutbox,
  enqueueOutboxEntry,
  listOutboxEntries,
  markOutboxFailed,
  markOutboxSucceeded,
  outboxPendingCount,
  takeDueOutboxEntries,
} from './syncOutbox';
import {
  isSupabaseConfigured,
  SUPABASE_ANON_KEY_VALUE,
  SUPABASE_URL_VALUE,
} from './supabaseConfig';

/**
 * Supabase client for Al-Basar AI v3.
 * Returns null when config is missing or still placeholders, so the app
 * remains 100% offline-first and the localStorage fallback is never disrupted.
 *
 * This module is dynamically imported only when the examiner taps the sync
 * action, keeping the Supabase SDK out of the initial PWA bundle.
 */
let _client: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  if (_client) return _client;
  if (!isSupabaseConfigured()) return null;
  try {
    _client = createClient(SUPABASE_URL_VALUE, SUPABASE_ANON_KEY_VALUE, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
        storageKey: 'albasar_cloud_auth_v1',
      },
      global: { headers: { 'X-Client-Info': 'albasar-ai-v3' } },
    });
    return _client;
  } catch {
    return null;
  }
}

/**
 * Ensure an active Supabase session is fresh; if refresh fails or no session
 * exists, return false so callers can fall back to the public anon key.
 */
export async function ensureSessionValid(): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client) return false;
  try {
    const { data: { session } } = await client.auth.getSession();
    if (!session?.user) return false;
    const expiresAt = session.expires_at ? session.expires_at * 1000 : 0;
    if (expiresAt && expiresAt - Date.now() < 5 * 60 * 1000) {
      const { error } = await client.auth.refreshSession();
      if (error) return false;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Returns a valid JWT for the signed-in examiner, or `null` when there is no
 * session.
 *
 * ⚠️ The public anon key is deliberately **never** returned here. The cloud
 * dataset is protected by `owner_id = auth.uid()` RLS policies, so an
 * anonymous write would either be rejected by the database or — worse —
 * require the very table-wide SELECT/UPDATE grants that expose every
 * child's record. Offline work stays in the device's local store until the
 * examiner signs in.
 */
export async function getAuthAccessToken(): Promise<string | null> {
  const client = getSupabaseClient();
  if (!client) return null;

  try {
    const { data } = await client.auth.getSession();
    const session = data.session;
    if (!session?.access_token) return null;

    const expiresAt = session.expires_at ? session.expires_at * 1000 : 0;
    if (expiresAt && expiresAt - Date.now() < 5 * 60 * 1000) {
      try {
        const { data: refreshed, error } = await client.auth.refreshSession();
        if (!error && refreshed.session?.access_token) {
          return refreshed.session.access_token;
        }
      } catch {
        // fall through to the (possibly expired) cached token
      }
    }

    return session.access_token;
  } catch {
    return null;
  }
}

/**
 * Backwards-compatible alias. Kept as a named export so older call sites
 * fail loudly rather than silently downgrading to the anon key.
 */
export async function getBearerToken(): Promise<string | null> {
  return getAuthAccessToken();
}

/** Convert undefined to null so PostgREST receives explicit SQL NULL values. */
const n = <T>(value: T | undefined): T | null => (value === undefined ? null : value);

/**
 * Coerce a value to a finite number, or `null`.
 *
 * PostgreSQL rejects the string `"74.5"` for an `integer` column with
 * SQLSTATE `22P02` (`invalid input syntax for type integer`). Both stopwatches
 * report one decimal (`elapsed.toFixed(1)`), so every numeric column is
 * funnelled through one of the helpers below and a stray decimal or a
 * non-numeric string can never reach the database as a type error.
 *
 * Empty strings and `null`/`undefined` map to SQL `NULL` rather than `0`,
 * because `Number(null)` and `Number('')` are both `0` and would silently
 * fabricate a measurement.
 */
const toSafeNum = (value: unknown): number | null => {
  if (value === null || value === undefined || value === '') return null;
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

/**
 * Coerce a value to a finite integer, or `null`.
 *
 * Used for every `integer` column (`grade_level`, `parental_consent`,
 * `wears_glasses`, `paper_referral`, `hirschberg_prism_diopters`,
 * `triage_ocular_flag`, `ai_quality_flag`, `asthenopia_score`,
 * `final_triage_referral`, `follow_up_status`, …).
 *
 * `Math.round` keeps 0/1 flags and small counts exact while guaranteeing the
 * value satisfies the column's integer type.
 */
const toSafeInt = (value: unknown): number | null => {
  const parsed = toSafeNum(value);
  return parsed === null ? null : Math.round(parsed);
};

/**
 * Coerce a value to a number that fits PostgreSQL `numeric(6,3)`, or `null`.
 *
 * `numeric(6,3)` accepts at most `999.999`; a larger value fails with
 * SQLSTATE `22003` (`numeric field overflow`). Clamping keeps the sync alive
 * instead of aborting the whole record.
 */
const toSafeNum63 = (value: unknown): number | null => {
  const parsed = toSafeNum(value);
  if (parsed === null) return null;
  return Math.min(999.999, Math.max(-999.999, parsed));
};

/**
 * Coerce a value to an integer inside the closed domain `[min, max]`, or
 * `null`. Protocol v6.4 code domains are enforced at the trust boundary so a
 * legacy sentinel (e.g. Visit-2 attendance `9`) or an out-of-range value can
 * never violate the schema CHECK constraints — it becomes SQL NULL instead.
 */
const toSafeDomainInt = (value: unknown, min: number, max: number): number | null => {
  const parsed = toSafeInt(value);
  if (parsed === null) return null;
  return parsed >= min && parsed <= max ? parsed : null;
};

/** Row cell → trimmed string, or `null` for SQL NULL. */
const rowStr = (value: unknown): string | null =>
  value === null || value === undefined ? null : String(value);

/** Row cell → finite number, or `null` for SQL NULL / non-numeric text. */
const rowNum = (value: unknown): number | null => toSafeNum(value);

/**
 * Explicit 1:1 mapper between the local `StudentScreeningRecord` shape and the
 * exact lowercase PostgreSQL columns declared in `supabase/schema.sql`.
 * Local-only fields such as `_syncStatus` are intentionally omitted.
 *
 * Every numeric column goes through a type-safe coercion:
 * - `toSafeInt` for the `integer` columns (flags, counts, grade/age),
 * - `toSafeNum` for the duration columns (`paper_time_sec`, `smart_time_sec`),
 *   which are `numeric` in PostgreSQL so the stopwatch's tenth-of-a-second
 *   precision survives the round trip for the SPSS time-comparison analysis,
 * - `toSafeNum63` for the `numeric(6,3)` clinical columns.
 *
 * This is what prevents SQLSTATE `22P02` (`invalid input syntax for type
 * integer: "74.5"`) from ever reaching the database.
 *
 * @param ownerId The signed-in Supabase account id. It is written to the
 *   `owner_id` column, which the RLS policies match against `auth.uid()` —
 *   this is what keeps one examiner's rows invisible to another.
 */
export function mapRecordToSupabaseRow(
  record: StudentScreeningRecord,
  ownerId?: string | null,
): Record<string, unknown> {
  // Normalize legacy/imported rows at the trust boundary. Code 88 is a
  // sentinel, not a LogMAR value, and photo-consent 0 means that all ocular
  // measurements are SQL NULL.
  record = normalizeClinicalRecordInvariants(record);
  return {
    child_id: record.Child_ID,
    // Child_Name syncs to Supabase for supervisor/PHCC matching, but is NOT exported in SPSS CSV.
    child_name: n(record.Child_Name?.trim()),
    owner_id: ownerId ?? n(record.Owner_ID),
    examiner_id: record.Examiner_ID,
    examiner_full_name: n(record.Examiner_Full_Name),
    device_id: n(record.Device_ID),
    paper_examiner_id: n(record.Paper_Examiner_ID),
    paper_started_at: n(record.Paper_Started_At),
    paper_completed_at: n(record.Paper_Completed_At),
    smart_examiner_id: n(record.Smart_Examiner_ID),
    smart_started_at: n(record.Smart_Started_At),
    smart_completed_at: n(record.Smart_Completed_At),
    parental_consent: toSafeInt(record.Parental_Consent),
    consent_flash_photo: toSafeInt(record.Consent_Flash_Photo),
    child_assent: n(record.Child_Assent),
    school_name: record.School_Name,
    school_sector: record.School_Sector,
    school_id: n(record.School_ID),
    school_coverage_mode: n(record.School_Coverage_Mode),
    grade_level: toSafeInt(record.Grade_Level),
    age_years: toSafeInt(record.Age_Years),
    age_months: toSafeInt(record.Age_Months),
    gender: record.Gender,
    wears_glasses: toSafeInt(record.Wears_Glasses),
    baseline_spectacle_source: n(record.Baseline_Spectacle_Source),
    random_block_seq: n(record.Random_Block_Seq),
    exam_period_ai: n(record.Exam_Period_AI),
    optotype_chart_agerule: n(record.Optotype_Chart_AgeRule),
    device_model: n(record.Device_Model),
    os_version: n(record.OS_Version),
    browser_version: n(record.Browser_Version),
    app_build_version: n(record.App_Build_Version),
    cv_engine_version: n(record.CV_Engine_Version),
    calibration_date_operator: n(record.Calibration_Date_Operator),
    calib_session_valid: toSafeInt(record.Calib_Session_Valid),
    calib_px_per_mm: toSafeNum63(record.Calib_pxPerMM),
    testing_dist_m: toSafeNum(record.Testing_Dist_m),
    ambient_lux: toSafeNum(record.Ambient_Lux),
    screen_luminance_cd_m2: toSafeNum(record.Screen_Luminance_cd_m2),
    who_pre_screen: n(record.WHO_PreScreen),
    who_screening: n(record.WHO_Screening),
    external_eye_findings: n(record.WHO_Screening?.externalEyeFindings),
    who_referral_flag: toSafeInt(record.WHO_Referral_Flag),
    // Protocol v6.4 (Table 8 #30-32, #57-61): WHO pre-screen history flags,
    // the four Sec 3.4 external-eye flags and the exploratory asthenopia
    // score — all domain-guarded (0/1 and 0..5) at the trust boundary.
    pre_has_diabetes: toSafeDomainInt(record.Pre_Has_Diabetes, 0, 1),
    pre_eye_pain_itching: toSafeDomainInt(record.Pre_Eye_Pain_Itching, 0, 1),
    pre_parent_teacher_concern: toSafeDomainInt(record.Pre_Parent_Teacher_Concern, 0, 1),
    ext_eyelid_crust_pus: toSafeDomainInt(record.Ext_Eyelid_Crust_Pus, 0, 1),
    ext_watery_discharge: toSafeDomainInt(record.Ext_Watery_Discharge, 0, 1),
    ext_conjunctival_redness: toSafeDomainInt(record.Ext_Conjunctival_Redness, 0, 1),
    ext_corneal_haziness: toSafeDomainInt(record.Ext_Corneal_Haziness, 0, 1),
    local_asthenopia_score: toSafeDomainInt(record.Local_Asthenopia_Score, 0, 5),
    crossover_sequence: record.Crossover_Sequence,
    paper_snellen_od: record.Paper_Snellen_OD,
    paper_logmar_od: toSafeNum63(record.Paper_LogMAR_OD),
    paper_snellen_os: record.Paper_Snellen_OS,
    paper_logmar_os: toSafeNum63(record.Paper_LogMAR_OS),
    paper_logmar_worse: toSafeNum63(record.Paper_LogMAR_Worse),
    // Duration in seconds with one decimal (the stopwatch reports 74.5, …).
    // The column is `numeric`, NOT `integer` — see `supabase/schema.sql`.
    paper_time_sec: toSafeNum(record.Paper_Time_Sec),
    paper_referral: toSafeInt(record.Paper_Referral),
    paper_untestable_flag: toSafeInt(record.Paper_Untestable_Flag),
    paper_untestable_reason: toSafeInt(record.Paper_Untestable_Reason),
    snellen6m_refer_6_9_5: toSafeInt(record.Snellen6m_Refer_6_9_5),
    smart_snellen_od: record.Smart_Snellen_OD,
    smart_acuity_od_below_test_range: n(record.Smart_Acuity_OD_Below_Test_Range),
    smart_logmar_od: toSafeNum63(record.Smart_LogMAR_OD),
    smart_snellen_os: record.Smart_Snellen_OS,
    smart_acuity_os_below_test_range: n(record.Smart_Acuity_OS_Below_Test_Range),
    smart_logmar_os: toSafeNum63(record.Smart_LogMAR_OS),
    smart_logmar_worse: toSafeNum63(record.Smart_LogMAR_Worse),
    smart_iod_logmar: toSafeNum63(record.Smart_IOD_LogMAR),
    // Duration in seconds with one decimal — same rule as `paper_time_sec`.
    smart_time_sec: toSafeNum(record.Smart_Time_Sec),
    smart_acuity_time_sec: toSafeNum(record.Smart_Acuity_Time_Sec),
    smart_total_time_sec: toSafeNum(record.Smart_Total_Time_Sec),
    smart_acuity_refer_6_12: toSafeInt(record.Smart_Acuity_Refer_6_12),
    smart_acuity_refer_6_9_5: toSafeInt(record.Smart_Acuity_Refer_6_9_5),
    smart_untestable_flag: toSafeInt(record.Smart_Untestable_Flag),
    smart_untestable_reason: toSafeInt(record.Smart_Untestable_Reason),
    hirschberg_asym_mm: toSafeNum63(record.Hirschberg_Asym_mm),
    hirschberg_prism_diopters: toSafeInt(record.Hirschberg_Prism_Diopters),
    mrd1_min_mm: toSafeNum63(record.MRD1_Min_mm),
    triage_ocular_flag: toSafeInt(record.Triage_Ocular_Flag),
    ai_quality_flag: toSafeInt(record.AI_Quality_Flag),
    cv_capture_method: toSafeInt(record.CV_Capture_Method),
    cv_strabismus_flag: toSafeInt(record.CV_Strabismus_Flag),
    cv_ptosis_flag: toSafeInt(record.CV_Ptosis_Flag),
    cv_failure_retry_count: toSafeInt(record.CV_Failure_Retry_Count),
    blur_card_tier: toSafeDomainInt(record.Blur_Card_Tier, 0, 3),
    asthenopia_score: toSafeDomainInt(record.Asthenopia_Score, 0, 5),
    final_triage_referral: toSafeInt(record.Final_Triage_Referral),
    al_basar_composite_refer_6_12: toSafeInt(record.AlBasar_Composite_Refer_6_12),
    actual_referral_issued: toSafeInt(record.Actual_Referral_Issued),
    referral_urgency: record.Referral_Urgency,
    referral_phcc: record.Referral_PHCC,
    follow_up_status: toSafeInt(record.FollowUp_Status),
    // Protocol v6.4 Visit-2 code domains are enforced here: legacy 8/9
    // attendance sentinels and out-of-range values become SQL NULL so the
    // schema CHECK constraints (0..5 / 0..2 / 0..3) can never reject a sync.
    followup_attendance_status: attendanceStatusToCode(record.FollowUp_Attendance_Status),
    followup_provider_type: toSafeDomainInt(record.FollowUp_Provider_Type, 0, 3),
    followup_diagnostic_done: toSafeDomainInt(record.FollowUp_Diagnostic_Done, 0, 1),
    followup_transfer_dropout_flag: toSafeDomainInt(record.FollowUp_Transfer_Dropout_Flag, 0, 2),
    followup_phone_attempts: toSafeDomainInt(record.FollowUp_Phone_Attempts, 0, 3),
    tier2_cycloplegic_done: toSafeDomainInt(record.Tier2_Cycloplegic_Done, 0, 1),
    spectacles_prescribed: toSafeDomainInt(record.Spectacles_Prescribed, 0, 1),
    spectacles_prescribed_fitted: toSafeDomainInt(record.Spectacles_Prescribed_Fitted, 0, 1),
    spectacles_dispensed_source: toSafeDomainInt(record.Spectacles_Dispensed_Source, 0, 3),
    days_to_dispensing: toSafeInt(record.Days_to_Dispensing),
    // v6.4 integer code (0=Regular, 1=Repeating, 2=Dropout); legacy Arabic
    // free-text maps onto the codes, anything ambiguous becomes SQL NULL.
    academic_status_note: academicStatusToCode(record.Academic_Status_Note),
    ref_specialist_id: n(record.Ref_Specialist_ID),
    ref_target_acuity_refractive: toSafeInt(record.Ref_Target_Acuity_Refractive),
    ref_target_strabismus: toSafeInt(record.Ref_Target_Strabismus),
    ref_target_ptosis: toSafeInt(record.Ref_Target_Ptosis),
    ref_target_external_eye: toSafeInt(record.Ref_Target_External_Eye),
    gold_standard_confirmed: toSafeInt(record.Gold_Standard_Confirmed),
    gold_standard_method: n(record.Gold_Standard_Method),
    gold_standard_examiner_id: n(record.Gold_Standard_Examiner_ID),
    gold_standard_date: n(record.Gold_Standard_Date),
    gold_standard_criteria: n(record.Gold_Standard_Criteria),
    gold_standard_masked: n(record.Gold_Standard_Masked),
    // IRB Option A: no eye photo object path is ever persisted to Supabase.
    eye_photo_url: null,
    examination_date: record.Examination_Date,
  };
}

/**
 * Reverse mapper: Supabase lowercase row -> local `StudentScreeningRecord`.
 * Mirrors `mapRecordToSupabaseRow` so pulled records keep the exact same
 * 1:1 field contract used when pushing them.
 */
export function mapSupabaseRowToRecord(row: Record<string, unknown>): StudentScreeningRecord {
  const str = (value: unknown): string | undefined =>
    value === null || value === undefined ? undefined : String(value);
  const num = (value: unknown): number | undefined =>
    value === null || value === undefined ? undefined : Number(value);
  const bool = (value: unknown): boolean | undefined =>
    value === null || value === undefined ? undefined : Boolean(value);
  const binary = (value: unknown): 0 | 1 | undefined => {
    const parsed = num(value);
    return parsed === 0 || parsed === 1 ? parsed : undefined;
  };

  const whoScreening = (row.who_screening ?? null) as StudentScreeningRecord['WHO_Screening'];
  const externalFindings = row.external_eye_findings;

  const mapped: StudentScreeningRecord = {
    Child_ID: String(row.child_id ?? ''),
    Child_Name: str(row.child_name),
    Examiner_ID: String(row.examiner_id ?? ''),
    Examiner_Full_Name: str(row.examiner_full_name),
    Device_ID: str(row.device_id),
    Owner_ID: str(row.owner_id),
    _syncStatus: 'synced',
    Paper_Examiner_ID: str(row.paper_examiner_id),
    Paper_Started_At: str(row.paper_started_at),
    Paper_Completed_At: str(row.paper_completed_at),
    Smart_Examiner_ID: str(row.smart_examiner_id),
    Smart_Started_At: str(row.smart_started_at),
    Smart_Completed_At: str(row.smart_completed_at),
    Parental_Consent: num(row.parental_consent) ?? 0,
    Consent_Flash_Photo: binary(row.consent_flash_photo),
    Child_Assent: str(row.child_assent) as StudentScreeningRecord['Child_Assent'],
    Examination_Date: str(row.examination_date) ?? new Date().toISOString(),
    School_Name: str(row.school_name) ?? '',
    School_Sector: str(row.school_sector) ?? '',
    School_ID: str(row.school_id),
    School_Coverage_Mode: str(row.school_coverage_mode),
    Grade_Level: num(row.grade_level) ?? 0,
    Age_Years: num(row.age_years) ?? 0,
    Age_Months: num(row.age_months),
    Gender: str(row.gender) ?? '',
    Wears_Glasses: num(row.wears_glasses) ?? 0,
    Baseline_Spectacle_Source: str(row.baseline_spectacle_source),
    Random_Block_Seq: str(row.random_block_seq),
    Exam_Period_AI: str(row.exam_period_ai),
    Optotype_Chart_AgeRule: str(row.optotype_chart_agerule),
    Device_Model: str(row.device_model),
    OS_Version: str(row.os_version),
    Browser_Version: str(row.browser_version),
    App_Build_Version: str(row.app_build_version),
    CV_Engine_Version: str(row.cv_engine_version),
    Calibration_Date_Operator: str(row.calibration_date_operator),
    Calib_Session_Valid: num(row.calib_session_valid),
    Calib_pxPerMM: num(row.calib_px_per_mm) ?? null,
    Testing_Dist_m: num(row.testing_dist_m) ?? null,
    Ambient_Lux: num(row.ambient_lux) ?? null,
    Screen_Luminance_cd_m2: num(row.screen_luminance_cd_m2) ?? null,
    WHO_PreScreen: (row.who_pre_screen ?? undefined) as StudentScreeningRecord['WHO_PreScreen'],
    WHO_Screening: whoScreening ?? undefined,
    WHO_Referral_Flag: num(row.who_referral_flag),
    // Protocol v6.4 mirror columns (Table 8 #30-32, #57-61). SQL NULL stays
    // null on the record — never a fabricated 0.
    Pre_Has_Diabetes: num(row.pre_has_diabetes) ?? null,
    Pre_Eye_Pain_Itching: num(row.pre_eye_pain_itching) ?? null,
    Pre_Parent_Teacher_Concern: num(row.pre_parent_teacher_concern) ?? null,
    Ext_Eyelid_Crust_Pus: num(row.ext_eyelid_crust_pus) ?? null,
    Ext_Watery_Discharge: num(row.ext_watery_discharge) ?? null,
    Ext_Conjunctival_Redness: num(row.ext_conjunctival_redness) ?? null,
    Ext_Corneal_Haziness: num(row.ext_corneal_haziness) ?? null,
    Local_Asthenopia_Score: num(row.local_asthenopia_score) ?? null,
    Crossover_Sequence: str(row.crossover_sequence) ?? '',
    Paper_Snellen_OD: str(row.paper_snellen_od) ?? '',
    Paper_LogMAR_OD: num(row.paper_logmar_od) ?? null,
    Paper_Snellen_OS: str(row.paper_snellen_os) ?? '',
    Paper_LogMAR_OS: num(row.paper_logmar_os) ?? null,
    Paper_LogMAR_Worse: num(row.paper_logmar_worse) ?? null,
    Paper_Time_Sec: num(row.paper_time_sec) ?? 0,
    Paper_Referral: num(row.paper_referral) ?? 0,
    Paper_Untestable_Flag: num(row.paper_untestable_flag),
    Paper_Untestable_Reason: num(row.paper_untestable_reason),
    Snellen6m_Refer_6_9_5: num(row.snellen6m_refer_6_9_5),
    Smart_Snellen_OD: str(row.smart_snellen_od) ?? '',
    Smart_Acuity_OD_Below_Test_Range: bool(row.smart_acuity_od_below_test_range),
    Smart_LogMAR_OD: num(row.smart_logmar_od) ?? null,
    Smart_Snellen_OS: str(row.smart_snellen_os) ?? '',
    Smart_Acuity_OS_Below_Test_Range: bool(row.smart_acuity_os_below_test_range),
    Smart_LogMAR_OS: num(row.smart_logmar_os) ?? null,
    Smart_LogMAR_Worse: num(row.smart_logmar_worse) ?? null,
    Smart_IOD_LogMAR: num(row.smart_iod_logmar) ?? null,
    Smart_Time_Sec: num(row.smart_time_sec) ?? 0,
    Smart_Acuity_Time_Sec: num(row.smart_acuity_time_sec),
    Smart_Total_Time_Sec: num(row.smart_total_time_sec),
    Smart_Acuity_Refer_6_12: num(row.smart_acuity_refer_6_12),
    Smart_Acuity_Refer_6_9_5: num(row.smart_acuity_refer_6_9_5),
    Smart_Untestable_Flag: num(row.smart_untestable_flag),
    Smart_Untestable_Reason: num(row.smart_untestable_reason),
    Hirschberg_Asym_mm: num(row.hirschberg_asym_mm) ?? null,
    Hirschberg_Prism_Diopters: num(row.hirschberg_prism_diopters) ?? null,
    MRD1_Min_mm: num(row.mrd1_min_mm) ?? null,
    Triage_Ocular_Flag: num(row.triage_ocular_flag) ?? 0,
    AI_Quality_Flag: num(row.ai_quality_flag),
    CV_Capture_Method: num(row.cv_capture_method),
    CV_Strabismus_Flag: num(row.cv_strabismus_flag),
    CV_Ptosis_Flag: num(row.cv_ptosis_flag),
    CV_Failure_Retry_Count: num(row.cv_failure_retry_count),
    Blur_Card_Tier: num(row.blur_card_tier),
    Asthenopia_Score: num(row.asthenopia_score) ?? 0,
    Final_Triage_Referral: num(row.final_triage_referral) ?? 0,
    AlBasar_Composite_Refer_6_12: num(row.al_basar_composite_refer_6_12),
    Actual_Referral_Issued: num(row.actual_referral_issued),
    Referral_Urgency: (str(row.referral_urgency) ?? 'ROUTINE') as StudentScreeningRecord['Referral_Urgency'],
    Referral_PHCC: str(row.referral_phcc) ?? '',
    FollowUp_Status: num(row.follow_up_status) ?? 0,
    FollowUp_Attendance_Status: num(row.followup_attendance_status),
    FollowUp_Provider_Type: num(row.followup_provider_type),
    FollowUp_Diagnostic_Done: num(row.followup_diagnostic_done),
    FollowUp_Transfer_Dropout_Flag: num(row.followup_transfer_dropout_flag),
    FollowUp_Phone_Attempts: num(row.followup_phone_attempts),
    Tier2_Cycloplegic_Done: num(row.tier2_cycloplegic_done),
    Spectacles_Prescribed: num(row.spectacles_prescribed),
    Spectacles_Prescribed_Fitted: num(row.spectacles_prescribed_fitted),
    Spectacles_Dispensed_Source: num(row.spectacles_dispensed_source),
    Days_to_Dispensing: num(row.days_to_dispensing) ?? null,
    Academic_Status_Note: num(row.academic_status_note),
    Ref_Specialist_ID: str(row.ref_specialist_id),
    Ref_Target_Acuity_Refractive: num(row.ref_target_acuity_refractive),
    Ref_Target_Strabismus: num(row.ref_target_strabismus),
    Ref_Target_Ptosis: num(row.ref_target_ptosis),
    Ref_Target_External_Eye: num(row.ref_target_external_eye),
    Gold_Standard_Confirmed: num(row.gold_standard_confirmed),
    Gold_Standard_Method: str(row.gold_standard_method),
    Gold_Standard_Examiner_ID: str(row.gold_standard_examiner_id),
    Gold_Standard_Date: str(row.gold_standard_date),
    Gold_Standard_Criteria: str(row.gold_standard_criteria),
    Gold_Standard_Masked: str(row.gold_standard_masked) as StudentScreeningRecord['Gold_Standard_Masked'],
    Eye_Photo_URL: str(row.eye_photo_url),
    // The dedicated column mirrors WHO_Screening.externalEyeFindings for the
    // supervisor review workflow; keep both in sync when reading a row.
    ...(Array.isArray(externalFindings) && whoScreening
      ? { WHO_Screening: { ...whoScreening, externalEyeFindings: externalFindings as string[] } }
      : {}),
  };
  // Re-apply the SQL-NULL invariants on the way IN: code 88 must never leak
  // out of a numeric column and consent-0 rows keep their ocular NULLs.
  return normalizeClinicalRecordInvariants(mapped);
}

/**
 * Fetch every screening row the current role may read. Uses the Supabase
 * client so PostgreSQL RLS decides visibility:
 *   * an examiner sees only the rows whose `owner_id` matches their `auth.uid()`
 *   * an admin (`app_metadata.role = 'admin'`) sees every row
 *
 * Rows are fetched in 1,000-row pages via `.range()` and ordered by
 * `examination_date desc` with `child_id` as a deterministic tiebreaker, so a
 * study that grows past Supabase's default 1,000-row response cap is **never**
 * silently truncated.
 *
 * There is no anon fallback: an unauthenticated call is rejected by the
 * database rather than silently widening the blast radius.
 */
export const FETCH_PAGE_SIZE = 1000;

export async function fetchScreeningRecords(): Promise<StudentScreeningRecord[]> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not available.');

  const token = await getAuthAccessToken();
  if (!token) {
    throw new Error('تسجيل الدخول مطلوب لقراءة السجلات السحابية.');
  }

  const rows: Record<string, unknown>[] = [];
  let from = 0;
  for (;;) {
    const { data, error } = await client
      .from(TABLE)
      .select('*')
      .order('examination_date', { ascending: false, nullsFirst: false })
      .order('child_id', { ascending: true })
      .range(from, from + FETCH_PAGE_SIZE - 1);

    if (error) {
      const status = (error as { status?: number }).status;
      if (status === 401 || status === 403) {
        throw new Error(
          'انتهت صلاحية جلسة الدخول (JWT) أو لا تملك صلاحية القراءة. أعد تسجيل الدخول ثم أعد المحاولة.',
        );
      }
      throw new Error(`HTTP ${status ?? ''}: ${error.message}`);
    }

    const page = (data ?? []) as Record<string, unknown>[];
    rows.push(...page);
    // A short page is the last page (fewer than 1,000 rows returned).
    if (page.length < FETCH_PAGE_SIZE) break;
    from += FETCH_PAGE_SIZE;
    // Safety guard: 200 pages = 200,000 records. Stop rather than loop forever
    // if a misconfigured server ignores `.range()`.
    if (from >= FETCH_PAGE_SIZE * 200) break;
  }

  return rows.map(mapSupabaseRowToRecord);
}

/**
 * Resolve a stored eye-photo path into a temporary, signed URL.
 *
 * The `screening-photos` bucket is **private** (IRB): the object path is the
 * only thing persisted in `eye_photo_url`, and every view resolves it through
 * a short-lived signed URL. `path` may also be a legacy public URL, in which
 * case it is returned unchanged.
 */
export async function createSignedPhotoUrl(
  path: string | undefined | null,
  expiresInSeconds = 3600,
): Promise<string | null> {
  const value = (path ?? '').trim();
  if (!value) return null;
  if (/^https?:\/\//i.test(value)) return value; // legacy public URL

  const client = getSupabaseClient();
  if (!client) return null;
  const token = await getAuthAccessToken();
  if (!token) return null;

  try {
    const { data, error } = await client.storage
      .from('screening-photos')
      .createSignedUrl(value, expiresInSeconds);
    if (error) return null;
    return data?.signedUrl ?? null;
  } catch {
    return null;
  }
}

export interface SupabaseDiagnostic {
  ok: boolean;
  status?: number;
  code?: string;
  message: string;
  details?: string;
  hint?: string;
  droppedColumns?: string[];
}

interface PgErrorBody {
  code?: string;
  message?: string;
  details?: string;
  hint?: string;
}

function parsePgError(text: string): PgErrorBody {
  try {
    const parsed = JSON.parse(text) as PgErrorBody;
    return {
      code: parsed.code,
      message: parsed.message ?? text,
      details: parsed.details ?? undefined,
      hint: parsed.hint ?? undefined,
    };
  } catch {
    return { message: text };
  }
}

function extractMissingColumn(message: string): string | null {
  const patterns = [
    /Could not find the '([^']+)' column/i,
    /column\s+[a-zA-Z0-9_]+\.([a-zA-Z0-9_]+)\s+does not exist/i,
    /column\s+"([^"]+)"\s+does not exist/i,
  ];
  for (const pattern of patterns) {
    const match = message.match(pattern);
    if (match?.[1]) return match[1];
  }
  return null;
}

function formatError(status: number, body: PgErrorBody): string {
  const code = body.code ? ` (${body.code})` : '';
  const details = body.details ? ` — ${body.details}` : '';
  const hint = body.hint ? ` — hint: ${body.hint}` : '';
  return `HTTP ${status}${code}: ${body.message ?? 'Unknown Supabase error'}${details}${hint}`;
}

const TABLE = 'student_screening_records';

/**
 * Upsert one screening record through the PostgREST endpoint. The function
 * surfaces the exact Supabase error text and, when PostgREST reports a stale
 * schema cache for an optional column, removes that column and retries instead
 * of silently swallowing the failure.
 *
 * ⚠️ A real, signed-in session is **required**. The previous implementation
 * silently downgraded to the public anon key on a 401/403, which combined
 * with table-wide SELECT/UPDATE grants made the whole children's dataset
 * readable by anyone holding the publishable key. Records created offline stay
 * queued in the device's local store until the examiner signs in.
 *
 * @param ownerId The signed-in Supabase account id written to `owner_id`.
 */
export async function upsertScreeningRecord(
  record: StudentScreeningRecord,
  ownerId?: string | null,
): Promise<SupabaseDiagnostic> {
  if (!isSupabaseConfigured()) {
    throw new Error('Supabase is not configured: missing project URL or anon key.');
  }

  const token = await getAuthAccessToken();
  if (!token) {
    throw new Error('يلزم تسجيل الدخول قبل مزامنة السجلات — السجلات محفوظة محلياً بأمان.');
  }

  const payload = mapRecordToSupabaseRow(record, ownerId);
  const droppedColumns: string[] = [];
  const url = `${SUPABASE_URL_VALUE}/rest/v1/${TABLE}?on_conflict=child_id`;

  /**
   * Retry budget for the "column does not exist" recovery loop.
   *
   * The Protocol v5.2 migration adds ~45 new columns. When the supervisor has
   * not run the SQL yet, PostgREST rejects the insert one column at a time and
   * the mapper drops the offending column and retries. 45 attempts guarantee
   * that even a completely un-migrated table syncs cleanly instead of failing
   * with "too many schema mismatches".
   */
  for (let attempt = 0; attempt < 45; attempt += 1) {
    let response: Response;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30000);
    try {
      response = await fetch(url, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          apikey: SUPABASE_ANON_KEY_VALUE,
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates,return=minimal',
        },
        body: JSON.stringify(payload),
      });
    } catch (networkError) {
      const aborted = networkError instanceof DOMException && networkError.name === 'AbortError';
      throw new Error(
        aborted
          ? 'Network error while contacting Supabase: request timed out after 30 seconds.'
          : `Network error while contacting Supabase: ${networkError instanceof Error ? networkError.message : String(networkError)}`,
      );
    } finally {
      clearTimeout(timeout);
    }

    if (response.ok) {
      return { ok: true, status: response.status, message: 'Upsert succeeded.', droppedColumns };
    }

    const text = await response.text();
    const body = parsePgError(text);

    // A stale or revoked JWT is a hard stop: it is never retried with the
    // public anon key, because that would defeat the `owner_id` policies.
    if (response.status === 401 || response.status === 403) {
      const error = new Error(
        `HTTP ${response.status}${body.code ? ` (${body.code})` : ''}: ${
          response.status === 401
            ? 'انتهت صلاحية الجلسة. سجّل الدخول مجدداً ثم أعد المزامنة — السجلات محفوظة محلياً.'
            : 'رفضت الخادم عملية الكتابة. تحقّق من سياسات RLS أو من صلاحية حسابك.'
        }`,
      );
      (error as Error & { status?: number; code?: string }).status = response.status;
      (error as Error & { status?: number; code?: string }).code = body.code;
      throw error;
    }

    const missingColumn = extractMissingColumn(body.message ?? '');
    if (missingColumn && Object.prototype.hasOwnProperty.call(payload, missingColumn)) {
      delete payload[missingColumn];
      droppedColumns.push(missingColumn);
      continue;
    }

    const error = new Error(formatError(response.status, body));
    (error as Error & { status?: number; code?: string }).status = response.status;
    (error as Error & { status?: number; code?: string }).code = body.code;
    throw error;
  }

  throw new Error(
    `HTTP 400: Too many schema mismatches while syncing. Dropped columns: ${droppedColumns.join(', ') || 'none'}`,
  );
}

/**
 * Lightweight GET diagnostic used by the connection tester.
 *
 * The probe runs with the signed-in JWT when a session exists. Without a
 * session it deliberately uses the public anon key so the supervisor can still
 * confirm that the project endpoint and the table are reachable — an anon
 * `401` here is the **expected, healthy** state of a protected dataset, and
 * is reported as "protected" rather than as a failure.
 */
export async function testSupabaseConnection(
  overrideUrl?: string,
  overrideKey?: string,
): Promise<SupabaseDiagnostic> {
  const baseUrl = (overrideUrl || SUPABASE_URL_VALUE).trim().replace(/\/+$/, '');
  const anonKey = (overrideKey || SUPABASE_ANON_KEY_VALUE).trim();
  if (!baseUrl || !anonKey) {
    return { ok: false, message: 'Supabase URL or anon key is empty.' };
  }

  const sessionToken = overrideKey ? null : await getAuthAccessToken();
  const token = sessionToken ?? anonKey;
  const url = `${baseUrl}/rest/v1/${TABLE}?select=child_id&limit=1`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30000);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${token}`,
      },
    });
    const text = await response.text();
    if (response.ok) {
      return {
        ok: true,
        status: response.status,
        message: sessionToken
          ? 'GET succeeded and the table is reachable.'
          : 'GET succeeded (anonymous read allowed).',
      };
    }
    const body = parsePgError(text);

    // The dataset is owner-scoped: an anonymous read is rejected on purpose.
    if (!sessionToken && (response.status === 401 || response.status === 403)) {
      return {
        ok: true,
        status: response.status,
        code: body.code,
        message: '✅ الخادم متصل والجدول محمي بسياسات RLS (رفض القراءةAnon — الوضع الصحيح). سجّل الدخول لقراءة سجلاتك.',
      };
    }

    return {
      ok: false,
      status: response.status,
      code: body.code,
      message: body.message ?? text,
      details: body.details,
      hint: body.hint,
    };
  } catch (error) {
    const aborted = error instanceof DOMException && error.name === 'AbortError';
    return {
      ok: false,
      message: aborted
        ? 'Network error: request timed out after 30 seconds — check your internet connection and try again.'
        : `Network error: ${error instanceof Error ? error.message : String(error)}`,
    };
  } finally {
    clearTimeout(timeout);
  }
}

/** Live UPSERT diagnostic; inserts a clearly labelled DIAG row. */
export async function testSupabaseUpsert(): Promise<SupabaseDiagnostic> {
  const now = new Date().toISOString();
  const client = getSupabaseClient();
  const ownerId = client ? (await client.auth.getUser()).data.user?.id ?? null : null;
  const testRecord: StudentScreeningRecord = {
    Child_ID: 'DIAG-CONNECTION-TEST',
    Examiner_ID: 'DIAGNOSTIC',
    Parental_Consent: 1,
    Examination_Date: now,
    School_Name: 'DIAGNOSTIC',
    School_Sector: 'DIAGNOSTIC',
    Grade_Level: 1,
    Age_Years: 7,
    Gender: 'DIAGNOSTIC',
    Wears_Glasses: 0,
    Crossover_Sequence: 'DIAGNOSTIC',
    Paper_Snellen_OD: '6/6',
    Paper_LogMAR_OD: 0,
    Paper_Snellen_OS: '6/6',
    Paper_LogMAR_OS: 0,
    Paper_Time_Sec: 1,
    Paper_Referral: 0,
    Smart_Snellen_OD: '6/6',
    Smart_LogMAR_OD: 0,
    Smart_Snellen_OS: '6/6',
    Smart_LogMAR_OS: 0,
    Smart_IOD_LogMAR: 0,
    Smart_Time_Sec: 1,
    Hirschberg_Asym_mm: 0,
    Hirschberg_Prism_Diopters: 0,
    MRD1_Min_mm: 0,
    Triage_Ocular_Flag: 0,
    Asthenopia_Score: 0,
    Final_Triage_Referral: 0,
    Referral_Urgency: 'ROUTINE',
    Referral_PHCC: 'DIAGNOSTIC',
    FollowUp_Status: 0,
    _syncStatus: 'pending',
  };

  try {
    return await upsertScreeningRecord(testRecord, ownerId);
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : String(error),
    };
  }
}

/* ================================================================== *
 * Phase 3 (Protocol v6.4) — SUS + specialist QA sync + blinded RPCs
 * ================================================================== */

const SUS_TABLE = 'sus_evaluations';
const QA_TABLE = 'specialist_qa_duplicates';
const REF_TARGET_ALLOWED = [0, 1, 2, 8, 9];

const toRefTargetCode = (value: unknown): number | null => {
  const parsed = toSafeInt(value);
  return parsed !== null && REF_TARGET_ALLOWED.includes(parsed) ? parsed : null;
};

/** SUS evaluation → `sus_evaluations` row (answers domain-guarded 1..5). */
export function mapSusEvaluationToRow(
  evaluation: SUSEvaluationRecord,
  ownerId?: string | null,
): Record<string, unknown> {
  const answer = (index: number): number | null => {
    const value = evaluation.answers?.[index];
    return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 5
      ? value
      : null;
  };
  return {
    id: evaluation.id,
    // owner_id is omitted when unknown so the column default `auth.uid()`
    // fills it in server-side (required by the RLS insert policy).
    ...(ownerId ? { owner_id: ownerId } : {}),
    examiner_id: evaluation.examinerId,
    examiner_name: n(evaluation.examinerName),
    phcc_or_hospital: n(evaluation.phccOrHospital),
    examiner_role: n(evaluation.role),
    evaluation_date: n(evaluation.evaluationDate),
    q1: answer(0),
    q2: answer(1),
    q3: answer(2),
    q4: answer(3),
    q5: answer(4),
    q6: answer(5),
    q7: answer(6),
    q8: answer(7),
    q9: answer(8),
    q10: answer(9),
    sus_total_score: toSafeDomainInt(evaluation.susScore, 0, 100),
    grade: n(evaluation.grade),
    acceptability: n(evaluation.acceptability),
    notes: n(evaluation.notes),
  };
}

function mapSusRowToEvaluation(row: Record<string, unknown>): SUSEvaluationRecord {
  const answer = (key: string): number => {
    const value = Number(row[key]);
    return Number.isInteger(value) && value >= 1 && value <= 5 ? value : 0;
  };
  return {
    id: String(row.id ?? ''),
    examinerId: String(row.examiner_id ?? ''),
    examinerName: rowStr(row.examiner_name) ?? '',
    phccOrHospital: rowStr(row.phcc_or_hospital) ?? '',
    role: rowStr(row.examiner_role) ?? '',
    evaluationDate: rowStr(row.evaluation_date) ?? '',
    answers: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((index) => answer(`q${index}`)),
    susScore: rowNum(row.sus_total_score) ?? 0,
    grade: rowStr(row.grade) ?? '',
    acceptability: rowStr(row.acceptability) ?? '',
    notes: rowStr(row.notes) ?? '',
  };
}

/** Specialist QA duplicate → `specialist_qa_duplicates` row. */
export function mapSpecialistQaToRow(
  qa: SpecialistQADuplicateRecord,
  ownerId?: string | null,
): Record<string, unknown> {
  return {
    child_id: qa.Child_ID,
    school_id: n(qa.School_ID),
    primary_specialist_id: qa.Primary_Specialist_ID,
    qa_specialist_id: qa.QA_Specialist_ID,
    qa_exam_date: n(qa.QA_Exam_Date),
    qa_ref_target_acuity_refractive: toRefTargetCode(qa.QA_Ref_Target_Acuity_Refractive),
    qa_ref_target_strabismus: toRefTargetCode(qa.QA_Ref_Target_Strabismus),
    qa_ref_target_ptosis: toRefTargetCode(qa.QA_Ref_Target_Ptosis),
    qa_ref_target_external_eye: toRefTargetCode(qa.QA_Ref_Target_External_Eye),
    ...(ownerId ? { owner_id: ownerId } : {}),
  };
}

async function requireSignedClient(): Promise<SupabaseClient> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase is not configured: missing project URL or anon key.');
  const token = await getAuthAccessToken();
  if (!token) {
    throw new Error('لا توجد جلسة سحابية موقعة - سجّل الدخول قبل المزامنة.');
  }
  return client;
}

/** Upserts one SUS evaluation (RLS: examiner's own rows / admin). */
export async function upsertSusEvaluation(
  evaluation: SUSEvaluationRecord,
  ownerId?: string | null,
): Promise<void> {
  const client = await requireSignedClient();
  const { error } = await client
    .from(SUS_TABLE)
    .upsert(mapSusEvaluationToRow(evaluation, ownerId), { onConflict: 'id' });
  if (error) throw new Error(error.message);
}

/** Pulls every SUS evaluation the current role may read (RLS-decided). */
export async function fetchSusEvaluations(): Promise<SUSEvaluationRecord[]> {
  const client = await requireSignedClient();
  const { data, error } = await client
    .from(SUS_TABLE)
    .select('*')
    .order('evaluation_date', { ascending: false, nullsFirst: false });
  if (error) throw new Error(error.message);
  return ((data ?? []) as Record<string, unknown>[]).map(mapSusRowToEvaluation);
}

/**
 * Upserts one blinded 10% duplicate QA exam. `child_id` is the primary key,
 * so a repeated QA exam for the same child replaces the previous duplicate
 * (the outbox relies on the same idempotency key).
 */
export async function upsertSpecialistQaDuplicate(
  qa: SpecialistQADuplicateRecord,
  ownerId?: string | null,
): Promise<void> {
  const client = await requireSignedClient();
  const { error } = await client
    .from(QA_TABLE)
    .upsert(mapSpecialistQaToRow(qa, ownerId), { onConflict: 'child_id' });
  if (error) throw new Error(error.message);
}

/** Pulls every QA duplicate the current reference role may read (RLS). */
export async function fetchSpecialistQaDuplicates(): Promise<SpecialistQADuplicateRecord[]> {
  const client = await requireSignedClient();
  const { data, error } = await client
    .from(QA_TABLE)
    .select('*')
    .order('created_at', { ascending: false, nullsFirst: false });
  if (error) throw new Error(error.message);
  return ((data ?? []) as Record<string, unknown>[]).map((row) => ({
    School_ID: rowStr(row.school_id) ?? '',
    Child_ID: String(row.child_id ?? ''),
    Primary_Specialist_ID: String(row.primary_specialist_id ?? ''),
    QA_Specialist_ID: String(row.qa_specialist_id ?? ''),
    QA_Exam_Date: rowStr(row.qa_exam_date) ?? '',
    QA_Ref_Target_Acuity_Refractive: rowNum(row.qa_ref_target_acuity_refractive) ?? 9,
    QA_Ref_Target_Strabismus: rowNum(row.qa_ref_target_strabismus) ?? 9,
    QA_Ref_Target_Ptosis: rowNum(row.qa_ref_target_ptosis) ?? 9,
    QA_Ref_Target_External_Eye: rowNum(row.qa_ref_target_external_eye) ?? 9,
  }));
}

/* ------------------------------------------------------------------ *
 * Blinded PHCC verification RPCs (the ONLY phcc_verifier pathway)
 * ------------------------------------------------------------------ */

/** One row of `get_phcc_blinded_roster` — Station B/C fields never appear. */
export type PhccBlindedRosterRow = Record<string, unknown>;

/**
 * Calls the SECURITY DEFINER RPC that returns the blinded roster: identity +
 * Visit 1/2 reference fields only. Zero Station B/C scores, zero
 * `actual_referral_issued`, zero `blur_card_tier`.
 */
export async function fetchPhccBlindedRoster(
  schoolId?: string | null,
): Promise<PhccBlindedRosterRow[]> {
  const client = await requireSignedClient();
  const { data, error } = await client.rpc('get_phcc_blinded_roster', {
    p_school_id: schoolId ?? null,
  });
  if (error) throw new Error(error.message);
  return (data ?? []) as PhccBlindedRosterRow[];
}

export interface PhccVerificationSubmission {
  childId: string;
  refSpecialistId: string;
  goldStandardMethod?: string;
  goldStandardDate?: string;
  goldStandardMasked?: 'YES' | 'NO';
  refTargetAcuityRefractive?: number | null;
  refTargetStrabismus?: number | null;
  refTargetPtosis?: number | null;
  refTargetExternalEye?: number | null;
  followUpAttendanceStatus?: number | null;
  followUpProviderType?: number | null;
  followUpDiagnosticDone?: number | null;
  followUpTransferDropoutFlag?: number | null;
  followUpPhoneAttempts?: number | null;
  tier2CycloplegicDone?: number | null;
  spectaclesPrescribed?: number | null;
  spectaclesDispensedSource?: number | null;
  daysToDispensing?: number | null;
  academicStatusNote?: number | null;
}

/**
 * Calls the SECURITY DEFINER RPC that updates ONLY the reference/Visit-2
 * columns of one child. School screening measurements are untouchable here.
 */
export async function submitPhccVerification(submission: PhccVerificationSubmission): Promise<number> {
  const client = await requireSignedClient();
  const { data, error } = await client.rpc('submit_phcc_verification', {
    p_child_id: submission.childId,
    p_ref_specialist_id: submission.refSpecialistId,
    p_gold_standard_method: submission.goldStandardMethod ?? null,
    p_gold_standard_date: submission.goldStandardDate ?? null,
    p_gold_standard_masked: submission.goldStandardMasked ?? 'YES',
    p_ref_target_acuity_refractive: submission.refTargetAcuityRefractive ?? null,
    p_ref_target_strabismus: submission.refTargetStrabismus ?? null,
    p_ref_target_ptosis: submission.refTargetPtosis ?? null,
    p_ref_target_external_eye: submission.refTargetExternalEye ?? null,
    p_followup_attendance_status: submission.followUpAttendanceStatus ?? null,
    p_followup_provider_type: submission.followUpProviderType ?? null,
    p_followup_diagnostic_done: submission.followUpDiagnosticDone ?? null,
    p_followup_transfer_dropout_flag: submission.followUpTransferDropoutFlag ?? null,
    p_followup_phone_attempts: submission.followUpPhoneAttempts ?? null,
    p_tier2_cycloplegic_done: submission.tier2CycloplegicDone ?? null,
    p_spectacles_prescribed: submission.spectaclesPrescribed ?? null,
    p_spectacles_dispensed_source: submission.spectaclesDispensedSource ?? null,
    p_days_to_dispensing: submission.daysToDispensing ?? null,
    p_academic_status_note: submission.academicStatusNote ?? null,
  });
  if (error) throw new Error(error.message);
  return typeof data === 'number' ? data : 0;
}

/* ------------------------------------------------------------------ *
 * Offline sync outbox (IndexedDB) — record / sus / specialist_qa
 * ------------------------------------------------------------------ */

/**
 * Queues one screening record for the cloud. The RAW record is stored in the
 * IndexedDB outbox (`albasar_sync_outbox_db`) and mapped at flush time, so
 * the mapping layer can evolve without invalidating queued rows.
 */
export async function enqueueRecordSync(
  record: StudentScreeningRecord,
  ownerId?: string | null,
): Promise<void> {
  if (!record.Child_ID?.trim()) return;
  await enqueueOutboxEntry({
    kind: 'record',
    payloadKey: normalizeClinicalRecordInvariants(record).Child_ID.trim(),
    payload: record,
    ownerId: ownerId ?? null,
  });
}

/** Queues one SUS evaluation for the cloud (idempotent by evaluation id). */
export async function enqueueSusSync(
  evaluation: SUSEvaluationRecord,
  ownerId?: string | null,
): Promise<void> {
  if (!evaluation.id?.trim()) return;
  await enqueueOutboxEntry({
    kind: 'sus',
    payloadKey: evaluation.id.trim(),
    payload: evaluation,
    ownerId: ownerId ?? null,
  });
}

/** Queues one blinded QA duplicate (idempotent by Child_ID). */
export async function enqueueSpecialistQaSync(qa: SpecialistQADuplicateRecord): Promise<void> {
  if (!qa.Child_ID?.trim()) return;
  await enqueueOutboxEntry({
    kind: 'specialist_qa',
    payloadKey: qa.Child_ID.trim(),
    payload: qa,
    ownerId: null,
  });
}

/**
 * Queues one blinded PHCC verification submission (reference + Visit-2
 * columns ONLY — no school scores). Idempotent by Child_ID, so a specialist
 * re-submitting the same child offline replaces the pending payload.
 */
export async function enqueuePhccVerificationSync(submission: PhccVerificationSubmission): Promise<void> {
  if (!submission.childId?.trim()) return;
  await enqueueOutboxEntry({
    kind: 'phcc_verification',
    payloadKey: submission.childId.trim(),
    payload: submission,
    ownerId: null,
  });
}

/** Number of cloud-bound entries still waiting (due + backing off). */
export async function getOutboxPendingCount(): Promise<number> {
  return outboxPendingCount();
}

/** Snapshot of the queue for diagnostics UIs. */
export async function listSyncOutbox() {
  return listOutboxEntries();
}

/** Supervisor reset hook: drops every queued entry. */
export async function clearSyncOutbox(): Promise<void> {
  await clearOutbox();
}

/** True for JWT/session errors — retrying those needs a fresh sign-in. */
const isAuthError = (message: string): boolean =>
  /jwt|401|403|token|expired|session/i.test(message);

export interface SyncOutboxFlushResult {
  flushed: number;
  failed: number;
  remaining: number;
}

/**
 * Drains every due outbox entry into Supabase. Network/JWT failures are left
 * queued with exponential backoff (30s → 16min); a genuine HTTP error from a
 * target table also retries (the schema migration may simply lag behind).
 */
export async function flushSyncOutbox(now = Date.now()): Promise<SyncOutboxFlushResult> {
  const due = await takeDueOutboxEntries(now);
  let flushed = 0;
  let failed = 0;

  for (const entry of due) {
    try {
      if (entry.kind === 'record') {
        const diag = await upsertScreeningRecord(
          entry.payload as StudentScreeningRecord,
          entry.ownerId,
        );
        // A schema mismatch (dropped columns) is a genuine server error the
        // migration must fix — keep the entry queued instead of dropping data.
        if ((diag.droppedColumns?.length ?? 0) > 0) {
          throw new Error(`schema mismatch: ${diag.droppedColumns?.join(', ')}`);
        }
      } else if (entry.kind === 'sus') {
        await upsertSusEvaluation(entry.payload as SUSEvaluationRecord, entry.ownerId);
      } else if (entry.kind === 'phcc_verification') {
        await submitPhccVerification(entry.payload as PhccVerificationSubmission);
      } else {
        await upsertSpecialistQaDuplicate(entry.payload as SpecialistQADuplicateRecord);
      }
      await markOutboxSucceeded(entry.id);
      flushed += 1;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await markOutboxFailed(entry.id, message, now);
      failed += 1;
      // Auth failures would loop forever — surface them loudly in the console
      // while the calm UI keeps showing the pending count.
      if (isAuthError(message)) console.error('Outbox auth failure:', message);
    }
  }

  return { flushed, failed, remaining: await outboxPendingCount() };
}
