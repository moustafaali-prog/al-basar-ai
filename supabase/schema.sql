-- =========================================================
-- Al-Basar AI v3 · Supabase schema (SPSS 35+ variable mirror)
-- Idempotent: safe to re-run inside Supabase → SQL Editor.
-- Local storage remains the primary source during offline screening.
--
-- Field sync requires a real, signed-in Supabase session.
-- The `anon` role is no longer granted any privilege on the records table:
-- RLS scopes every row to `owner_id = auth.uid()` (or a supervisor whose
-- JWT carries `app_metadata.role = 'admin'`). A publishable key can never
-- pull the children's dataset. Offline work stays in the device's local
-- store until the examiner signs in.
-- =========================================================

create table if not exists public.student_screening_records (
  child_id text primary key,
  child_name text,
  examiner_id text not null,
  paper_examiner_id text,
  paper_started_at timestamptz,
  paper_completed_at timestamptz,
  smart_examiner_id text,
  smart_started_at timestamptz,
  smart_completed_at timestamptz,
  parental_consent integer,
  consent_flash_photo integer,
  child_assent text,
  school_name text,
  school_sector text,
  school_id text,
  school_coverage_mode text,
  examiner_full_name text,
  device_id text,
  device_model text,
  os_version text,
  browser_version text,
  app_build_version text,
  cv_engine_version text,
  calibration_date_operator text,
  calib_session_valid integer,
  calib_px_per_mm numeric(6, 3),
  testing_dist_m numeric(6, 3),
  ambient_lux numeric(10, 2),
  screen_luminance_cd_m2 numeric(10, 2),
  grade_level integer,
  age_years integer,
  age_months integer,
  gender text,
  wears_glasses integer,
  baseline_spectacle_source text,
  random_block_seq text,
  exam_period_ai text,
  optotype_chart_agerule text,
  who_pre_screen jsonb,
  who_screening jsonb,
  who_referral_flag integer,
  crossover_sequence text,
  paper_snellen_od text,
  paper_logmar_od numeric(6, 3),
  paper_snellen_os text,
  paper_logmar_os numeric(6, 3),
  paper_logmar_worse numeric(6, 3),
  -- Stopwatch duration in seconds with one decimal (e.g. 74.5).
  -- MUST stay numeric: an `integer` column rejects "74.5" with SQLSTATE 22P02
  -- (`invalid input syntax for type integer`) and truncates the precision the
  -- SPSS time-comparison analysis needs.
  paper_time_sec numeric,
  paper_referral integer,
  paper_untestable_flag integer,
  paper_untestable_reason integer,
  snellen6m_refer_6_9_5 integer,
  smart_snellen_od text,
  smart_acuity_od_below_test_range boolean,
  smart_logmar_od numeric(6, 3),
  smart_snellen_os text,
  smart_acuity_os_below_test_range boolean,
  smart_logmar_os numeric(6, 3),
  smart_logmar_worse numeric(6, 3),
  smart_iod_logmar numeric(6, 3),
  -- Stopwatch duration in seconds with one decimal — same rule as paper_time_sec.
  smart_time_sec numeric,
  smart_acuity_time_sec numeric,
  smart_total_time_sec numeric,
  smart_acuity_refer_6_12 integer,
  smart_acuity_refer_6_9_5 integer,
  smart_untestable_flag integer,
  smart_untestable_reason integer,
  hirschberg_asym_mm numeric(6, 3),
  hirschberg_prism_diopters integer,
  mrd1_min_mm numeric(6, 3),
  triage_ocular_flag integer,
  ai_quality_flag integer,
  cv_capture_method integer,
  cv_strabismus_flag integer,
  cv_ptosis_flag integer,
  cv_failure_retry_count integer,
  blur_card_tier integer,
  asthenopia_score integer,
  final_triage_referral integer,
  al_basar_composite_refer_6_12 integer,
  actual_referral_issued integer,
  referral_urgency text,
  referral_phcc text,
  follow_up_status integer,
  followup_attendance_status integer,
  followup_provider_type integer,
  followup_diagnostic_done integer,
  followup_transfer_dropout_flag integer,
  followup_phone_attempts integer,
  tier2_cycloplegic_done integer,
  spectacles_prescribed integer,
  spectacles_prescribed_fitted integer,
  spectacles_dispensed_source integer,
  days_to_dispensing integer,
  -- Protocol v6.4: 0=Regular, 1=Repeating, 2=Dropout (converted from legacy text).
  academic_status_note integer,
  ref_specialist_id text,
  ref_target_acuity_refractive integer,
  ref_target_strabismus integer,
  ref_target_ptosis integer,
  ref_target_external_eye integer,
  gold_standard_confirmed integer,
  gold_standard_method text,
  gold_standard_examiner_id text,
  gold_standard_date text,
  gold_standard_criteria text,
  gold_standard_masked text,
  eye_photo_url text,
  external_eye_findings jsonb default '[]'::jsonb,
  -- Protocol v6.4 (Table 8 #30-32, #57-61): WHO pre-screen history flags,
  -- the four Sec 3.4 external-eye flags and the exploratory asthenopia score.
  pre_has_diabetes integer,
  pre_eye_pain_itching integer,
  pre_parent_teacher_concern integer,
  ext_eyelid_crust_pus integer,
  ext_watery_discharge integer,
  ext_conjunctival_redness integer,
  ext_corneal_haziness integer,
  local_asthenopia_score integer,
  examination_date timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Internal row owner for optional supervisor RLS. Not part of the SPSS export.
  owner_id uuid default auth.uid()
);

-- Safe migration for older pilot tables: add every column if missing.
alter table public.student_screening_records
  add column if not exists paper_examiner_id text,
  add column if not exists paper_started_at timestamptz,
  add column if not exists paper_completed_at timestamptz,
  add column if not exists smart_examiner_id text,
  add column if not exists smart_started_at timestamptz,
  add column if not exists smart_completed_at timestamptz,
  add column if not exists parental_consent integer,
  add column if not exists consent_flash_photo integer,
  add column if not exists child_assent text,
  add column if not exists school_name text,
  add column if not exists school_sector text,
  add column if not exists school_id text,
  add column if not exists school_coverage_mode text,
  add column if not exists examiner_full_name text,
  add column if not exists device_id text,
  add column if not exists device_model text,
  add column if not exists os_version text,
  add column if not exists browser_version text,
  add column if not exists app_build_version text,
  add column if not exists cv_engine_version text,
  add column if not exists calibration_date_operator text,
  add column if not exists calib_session_valid integer,
  add column if not exists calib_px_per_mm numeric(6, 3),
  add column if not exists testing_dist_m numeric(6, 3),
  add column if not exists ambient_lux numeric(10, 2),
  add column if not exists screen_luminance_cd_m2 numeric(10, 2),
  add column if not exists grade_level integer,
  add column if not exists age_years integer,
  add column if not exists age_months integer,
  add column if not exists gender text,
  add column if not exists wears_glasses integer,
  add column if not exists baseline_spectacle_source text,
  add column if not exists random_block_seq text,
  add column if not exists exam_period_ai text,
  add column if not exists optotype_chart_agerule text,
  add column if not exists who_pre_screen jsonb,
  add column if not exists who_screening jsonb,
  add column if not exists external_eye_findings jsonb default '[]'::jsonb,
  add column if not exists who_referral_flag integer,
  add column if not exists crossover_sequence text,
  add column if not exists paper_snellen_od text,
  add column if not exists paper_logmar_od numeric(6, 3),
  add column if not exists paper_snellen_os text,
  add column if not exists paper_logmar_os numeric(6, 3),
  add column if not exists paper_logmar_worse numeric(6, 3),
  add column if not exists paper_time_sec numeric,
  add column if not exists paper_referral integer,
  add column if not exists paper_untestable_flag integer,
  add column if not exists paper_untestable_reason integer,
  add column if not exists snellen6m_refer_6_9_5 integer,
  add column if not exists smart_snellen_od text,
  add column if not exists smart_acuity_od_below_test_range boolean,
  add column if not exists smart_logmar_od numeric(6, 3),
  add column if not exists smart_snellen_os text,
  add column if not exists smart_acuity_os_below_test_range boolean,
  add column if not exists smart_logmar_os numeric(6, 3),
  add column if not exists smart_logmar_worse numeric(6, 3),
  add column if not exists smart_iod_logmar numeric(6, 3),
  add column if not exists smart_time_sec numeric,
  add column if not exists smart_acuity_time_sec numeric,
  add column if not exists smart_total_time_sec numeric,
  add column if not exists smart_acuity_refer_6_12 integer,
  add column if not exists smart_acuity_refer_6_9_5 integer,
  add column if not exists smart_untestable_flag integer,
  add column if not exists smart_untestable_reason integer,
  add column if not exists hirschberg_asym_mm numeric(6, 3),
  add column if not exists hirschberg_prism_diopters integer,
  add column if not exists mrd1_min_mm numeric(6, 3),
  add column if not exists triage_ocular_flag integer,
  add column if not exists ai_quality_flag integer,
  add column if not exists cv_capture_method integer,
  add column if not exists cv_strabismus_flag integer,
  add column if not exists cv_ptosis_flag integer,
  add column if not exists cv_failure_retry_count integer,
  add column if not exists blur_card_tier integer,
  add column if not exists asthenopia_score integer,
  add column if not exists final_triage_referral integer,
  add column if not exists al_basar_composite_refer_6_12 integer,
  add column if not exists actual_referral_issued integer,
  add column if not exists referral_urgency text,
  add column if not exists referral_phcc text,
  add column if not exists follow_up_status integer,
  add column if not exists followup_attendance_status integer,
  add column if not exists followup_provider_type integer,
  add column if not exists followup_diagnostic_done integer,
  add column if not exists followup_transfer_dropout_flag integer,
  add column if not exists followup_phone_attempts integer,
  add column if not exists tier2_cycloplegic_done integer,
  add column if not exists spectacles_prescribed integer,
  add column if not exists spectacles_prescribed_fitted integer,
  add column if not exists spectacles_dispensed_source integer,
  add column if not exists days_to_dispensing integer,
  add column if not exists academic_status_note integer,
  add column if not exists ref_specialist_id text,
  add column if not exists ref_target_acuity_refractive integer,
  add column if not exists ref_target_strabismus integer,
  add column if not exists ref_target_ptosis integer,
  add column if not exists ref_target_external_eye integer,
  add column if not exists gold_standard_confirmed integer,
  add column if not exists gold_standard_method text,
  add column if not exists gold_standard_examiner_id text,
  add column if not exists gold_standard_date text,
  add column if not exists gold_standard_criteria text,
  add column if not exists gold_standard_masked text,
  add column if not exists eye_photo_url text,
  -- Protocol v6.4 (Table 8 #30-32, #57-61)
  add column if not exists pre_has_diabetes integer,
  add column if not exists pre_eye_pain_itching integer,
  add column if not exists pre_parent_teacher_concern integer,
  add column if not exists ext_eyelid_crust_pus integer,
  add column if not exists ext_watery_discharge integer,
  add column if not exists ext_conjunctival_redness integer,
  add column if not exists ext_corneal_haziness integer,
  add column if not exists local_asthenopia_score integer,
  add column if not exists examination_date timestamptz,
  add column if not exists owner_id uuid default auth.uid(),
  add column if not exists updated_at timestamptz not null default now(),
  add column if not exists child_name text;

-- ---------------------------------------------------------------------------
-- 🔧 تصحيح نوع عمودَي الزمن (SQLSTATE 22P02)
--
-- `add column if not exists` هو no-op إذا كان العمود موجوداً، لذا لا يكفي
-- تغيير النوع في قائمة الإضافة: يجب تغيير نوع العمود القائم صراحةً.
--
-- السبب: المؤقتان يسجّلان الزمن بعُشر الثانية
-- (`setPaperTimeSec(+elapsed.toFixed(1))` / `setSmartTimeSec(+elapsed.toFixed(1))`)،
-- فتكتب قيمة مثل 74.5 بينما العمود كان `integer` — فيرفضه PostgreSQL بـ
--   400 (22P02): invalid input syntax for type integer: "74.5"
-- والتحويل إلى `numeric` يحفظ دقة الأجزاء العشرية التي يحتاجها تحليل
-- المقارنة الزمنية في SPSS.
--
-- ⚠️ هذا البيان يُعيد كتابة الجدول (ACCESS EXCLUSIVE lock) — على جدول
--   صغير فوري، وعلى جدول كبير نفّذه في نافذة صيانة.
-- ---------------------------------------------------------------------------
alter table public.student_screening_records
  alter column paper_time_sec type numeric using paper_time_sec::numeric,
  alter column smart_time_sec type numeric using smart_time_sec::numeric;

-- ---------------------------------------------------------------------------
-- Protocol v6.4 (Phase 3): safe legacy conversions + domain CHECK constraints
-- ---------------------------------------------------------------------------

-- Every stopwatch duration column MUST be `numeric` (22P02 guard).
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'student_screening_records'
      and column_name in ('smart_acuity_time_sec', 'smart_total_time_sec')
      and data_type = 'integer'
  ) then
    alter table public.student_screening_records
      alter column smart_acuity_time_sec type numeric using smart_acuity_time_sec::numeric,
      alter column smart_total_time_sec type numeric using smart_total_time_sec::numeric;
  end if;
end $$;

-- `academic_status_note` becomes the v6.4 integer code (0/1/2). Legacy Arabic
-- free-text and digit strings map onto the codes; anything else is SQL NULL.
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'student_screening_records'
      and column_name = 'academic_status_note' and data_type = 'text'
  ) then
    alter table public.student_screening_records
      alter column academic_status_note type integer
      using case
        when academic_status_note is null then null
        when academic_status_note in ('0', '1', '2') then academic_status_note::integer
        when academic_status_note = 'منتظم' then 0
        when academic_status_note in ('راسب', 'مكرر') then 1
        when academic_status_note in ('ترك', 'منقطع') then 2
        else null
      end;
  end if;
end $$;

-- Neutralise pre-v6.4 out-of-domain sentinels (8/9 attendance, binary
-- transfer flag overflow, >3 phone attempts, …) BEFORE the CHECKs land, so
-- re-running this schema on a legacy project never fails.
update public.student_screening_records
  set followup_attendance_status = null
  where followup_attendance_status is not null
    and followup_attendance_status not between 0 and 5;
update public.student_screening_records
  set followup_transfer_dropout_flag = null
  where followup_transfer_dropout_flag is not null
    and followup_transfer_dropout_flag not between 0 and 2;
update public.student_screening_records
  set followup_phone_attempts = null
  where followup_phone_attempts is not null
    and followup_phone_attempts not between 0 and 3;
update public.student_screening_records
  set spectacles_dispensed_source = null
  where spectacles_dispensed_source is not null
    and spectacles_dispensed_source not between 0 and 3;
update public.student_screening_records
  set blur_card_tier = null
  where blur_card_tier is not null
    and blur_card_tier not between 0 and 3;

-- IRB Option A-RLS: the eye-photo column is retired. The value is ALWAYS
-- SQL NULL; the CHECK makes a photo URL physically unwritable.
alter table public.student_screening_records
  drop constraint if exists chk_ssr_eye_photo_url_null;
alter table public.student_screening_records
  add constraint chk_ssr_eye_photo_url_null
  check (eye_photo_url is null);

alter table public.student_screening_records
  drop constraint if exists chk_ssr_followup_attendance;
alter table public.student_screening_records
  add constraint chk_ssr_followup_attendance
  check (followup_attendance_status is null or followup_attendance_status between 0 and 5);

alter table public.student_screening_records
  drop constraint if exists chk_ssr_followup_transfer_dropout;
alter table public.student_screening_records
  add constraint chk_ssr_followup_transfer_dropout
  check (followup_transfer_dropout_flag is null or followup_transfer_dropout_flag between 0 and 2);

alter table public.student_screening_records
  drop constraint if exists chk_ssr_followup_phone_attempts;
alter table public.student_screening_records
  add constraint chk_ssr_followup_phone_attempts
  check (followup_phone_attempts is null or followup_phone_attempts between 0 and 3);

alter table public.student_screening_records
  drop constraint if exists chk_ssr_spectacles_dispensed_source;
alter table public.student_screening_records
  add constraint chk_ssr_spectacles_dispensed_source
  check (spectacles_dispensed_source is null or spectacles_dispensed_source between 0 and 3);

alter table public.student_screening_records
  drop constraint if exists chk_ssr_blur_card_tier;
alter table public.student_screening_records
  add constraint chk_ssr_blur_card_tier
  check (blur_card_tier is null or blur_card_tier between 0 and 3);

alter table public.student_screening_records
  drop constraint if exists chk_ssr_academic_status_note;
alter table public.student_screening_records
  add constraint chk_ssr_academic_status_note
  check (academic_status_note is null or academic_status_note in (0, 1, 2));

alter table public.student_screening_records
  drop constraint if exists chk_ssr_pre_ext_binary_flags;
alter table public.student_screening_records
  add constraint chk_ssr_pre_ext_binary_flags
  check (
    (pre_has_diabetes is null or pre_has_diabetes in (0, 1))
    and (pre_eye_pain_itching is null or pre_eye_pain_itching in (0, 1))
    and (pre_parent_teacher_concern is null or pre_parent_teacher_concern in (0, 1))
    and (ext_eyelid_crust_pus is null or ext_eyelid_crust_pus in (0, 1))
    and (ext_watery_discharge is null or ext_watery_discharge in (0, 1))
    and (ext_conjunctival_redness is null or ext_conjunctival_redness in (0, 1))
    and (ext_corneal_haziness is null or ext_corneal_haziness in (0, 1))
  );

alter table public.student_screening_records
  drop constraint if exists chk_ssr_local_asthenopia;
alter table public.student_screening_records
  add constraint chk_ssr_local_asthenopia
  check (local_asthenopia_score is null or local_asthenopia_score between 0 and 5);

create index if not exists idx_ssr_school_name on public.student_screening_records (school_name);
create index if not exists idx_ssr_examination_date on public.student_screening_records (examination_date desc);
create index if not exists idx_ssr_examiner on public.student_screening_records (examiner_id);
create index if not exists idx_ssr_owner on public.student_screening_records (owner_id);

-- Keep updated_at accurate for supervisor aggregation.
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_ssr_updated_at on public.student_screening_records;
create trigger trg_ssr_updated_at
before update on public.student_screening_records
for each row execute function public.set_updated_at();

-- =========================================================
-- Examiner accounts and roles (optional authenticated features)
-- =========================================================
create table if not exists public.examiner_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'examiner' check (role in ('examiner', 'supervisor', 'admin')),
  display_name text,
  examiner_code text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.examiner_profiles enable row level security;

-- Security-definer helper: avoids recursive RLS lookups on examiner_profiles.
-- The role is accepted from EITHER source:
--   * `app_metadata.role` in the JWT  — the authoritative, server-only source.
--   * the mirrored `examiner_profiles.role` row — kept in sync by the trigger
--     below so the table stays useful for reporting.
create or replace function public.is_supervisor()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin', false)
    or exists (
      select 1
      from public.examiner_profiles
      where user_id = auth.uid()
        and role in ('supervisor', 'admin')
    );
$$;

revoke all on function public.is_supervisor() from public;
grant execute on function public.is_supervisor() to authenticated;

-- Every new Auth user receives an examiner profile automatically.
-- The role is copied from `raw_app_meta_data`, which the user cannot modify.
create or replace function public.handle_new_examiner()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.examiner_profiles (user_id, display_name, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'display_name', new.email),
    case when new.raw_app_meta_data ->> 'role' = 'admin' then 'admin' else 'examiner' end
  )
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_examiner();

drop policy if exists "albasar profile self read" on public.examiner_profiles;
create policy "albasar profile self read"
  on public.examiner_profiles
  for select
  to authenticated
  using (user_id = auth.uid() or public.is_supervisor());

grant usage on schema public to authenticated;
grant usage on schema public to anon;
grant select on public.examiner_profiles to authenticated;
revoke all on public.examiner_profiles from anon;

-- =========================================================
-- Server-trusted RBAC helper
-- =========================================================
-- app_metadata lives in auth.users.raw_app_meta_data and is writable ONLY by
-- the Supabase dashboard / a service_role key. `user_metadata` is writable by
-- the user through auth.updateUser(), so it is never consulted for a role.
create or replace function public.is_albasar_admin()
returns boolean
language sql
stable
as $$
  select coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin', false);
$$;

-- =========================================================
-- Row Level Security for screening records (owner-scoped)
-- =========================================================
alter table public.student_screening_records enable row level security;

-- Remove every earlier pilot policy if this schema is re-run.
drop policy if exists "albasar anon insert" on public.student_screening_records;
drop policy if exists "albasar anon update" on public.student_screening_records;
drop policy if exists "albasar anon select" on public.student_screening_records;
drop policy if exists "albasar examiner insert" on public.student_screening_records;
drop policy if exists "albasar record read" on public.student_screening_records;
drop policy if exists "albasar record update" on public.student_screening_records;
drop policy if exists "albasar open insert" on public.student_screening_records;
drop policy if exists "albasar open select" on public.student_screening_records;
drop policy if exists "albasar open update" on public.student_screening_records;
drop policy if exists "allow_anon_all" on public.student_screening_records;
-- Legacy `anon` policy names found on the live project (older schema versions).
drop policy if exists "albasar anon select" on public.student_screening_records;
drop policy if exists "albasar anon insert" on public.student_screening_records;
drop policy if exists "albasar anon update" on public.student_screening_records;
drop policy if exists "albasar anon delete" on public.student_screening_records;
drop policy if exists "albasar_select_own_or_admin" on public.student_screening_records;
drop policy if exists "albasar_insert_own_or_admin" on public.student_screening_records;
drop policy if exists "albasar_update_own_or_admin" on public.student_screening_records;

-- An examiner reads/writes ONLY the rows they own (`owner_id = auth.uid()`).
-- A supervisor (app_metadata.role = 'admin') reads and manages every row.
-- There is no `anon` policy at all: an unauthenticated client is rejected by
-- the database, so the publishable key can never pull the children's dataset.
-- Protocol v6.4 blinding: `phcc_verifier` NEVER reads or writes the school
-- screening rows directly — not even rows they might own. The only sanctioned
-- pathway is the SECURITY DEFINER RPC pair below (blinded roster + submit).
create policy "albasar_select_own_or_admin"
  on public.student_screening_records
  for select
  to authenticated
  using (
    (owner_id = auth.uid() or public.is_albasar_admin())
    and not public.is_phcc_verifier()
  );

create policy "albasar_insert_own_or_admin"
  on public.student_screening_records
  for insert
  to authenticated
  with check (owner_id = auth.uid() or public.is_albasar_admin());

create policy "albasar_update_own_or_admin"
  on public.student_screening_records
  for update
  to authenticated
  using (
    (owner_id = auth.uid() or public.is_albasar_admin())
    and not public.is_phcc_verifier()
  )
  with check (
    (owner_id = auth.uid() or public.is_albasar_admin())
    and not public.is_phcc_verifier()
  );

-- Admin-only DELETE policy (ALCOA+ audit trail allows admin correction only).
-- RLS denies by default for non-admins, preserving audit trail.
drop policy if exists "albasar_delete_admin_only" on public.student_screening_records;
create policy "albasar_delete_admin_only"
  on public.student_screening_records
  for delete
  to authenticated
  using (public.is_albasar_admin());

-- Table privileges are separate from RLS policies. Without these GRANTs the
-- Data API returns "permission denied for table" even when policies exist.
-- Only `authenticated` is granted here; `anon` is intentionally left out.
grant select, insert, update, delete on public.student_screening_records to authenticated;
revoke all on public.student_screening_records from anon;

-- =========================================================
-- IRB Option A-RLS (Phase 3): the ocular photo store is RETIRED
-- =========================================================
-- The `screening-photos` bucket and every storage.objects policy that served
-- it are deleted. Eye frames exist strictly in transient RAM on the device
-- (Protocol v6.4 / AGENTS.md Law 3): no bucket, no object path, no signed
-- URLs. `eye_photo_url` stays as a retired column locked to SQL NULL by the
-- `chk_ssr_eye_photo_url_null` CHECK above.
delete from storage.objects where bucket_id = 'screening-photos';
delete from storage.buckets where id = 'screening-photos';

drop policy if exists "albasar photo open read" on storage.objects;
drop policy if exists "albasar photo open insert" on storage.objects;
drop policy if exists "albasar photo open update" on storage.objects;
drop policy if exists "albasar_photo_select_own_or_admin" on storage.objects;
drop policy if exists "albasar_photo_insert_own_or_admin" on storage.objects;
drop policy if exists "albasar_photo_update_own_or_admin" on storage.objects;

create index if not exists idx_ssr_school_id on public.student_screening_records (school_id);

-- =========================================================
-- Server-trusted reference roles (Protocol v6.4 / Law 8)
-- =========================================================
-- Roles are read EXCLUSIVELY from the JWT `app_metadata`, which only the
-- Supabase dashboard or a service_role key can write. `user_metadata` is
-- client-writable and is never consulted (AGENTS.md Law 8).
create or replace function public.is_phcc_verifier()
returns boolean
language sql
stable
as $$
  select coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'phcc_verifier', false);
$$;

create or replace function public.is_albasar_reference_official()
returns boolean
language sql
stable
as $$
  select public.is_phcc_verifier() or public.is_albasar_admin();
$$;

revoke all on function public.is_phcc_verifier() from public;
revoke all on function public.is_albasar_reference_official() from public;
grant execute on function public.is_phcc_verifier() to authenticated;
grant execute on function public.is_albasar_reference_official() to authenticated;

-- =========================================================
-- Blinded PHCC verification RPCs (SECURITY DEFINER)
-- =========================================================
-- `phcc_verifier` has NO direct SELECT/UPDATE on student_screening_records
-- (the RLS policies above explicitly exclude the role). These two SECURITY
-- DEFINER functions are the ONLY sanctioned pathway, and they:
--   * return identity + Visit 1/2 reference fields ONLY,
--   * never expose any Station B/C score, `actual_referral_issued` or
--     `blur_card_tier`,
--   * surface the Visit-2 eligibility flag only AFTER the Visit 1 result
--     (`gold_standard_confirmed` 0/1) has been recorded,
--   * never modify any school screening measurement.
create or replace function public.get_phcc_blinded_roster(p_school_id text default null)
returns table (
  child_id text,
  child_name text,
  school_id text,
  school_name text,
  age_months integer,
  biological_sex text,
  grade_level integer,
  examination_date timestamptz,
  ref_specialist_id text,
  gold_standard_confirmed integer,
  gold_standard_date text,
  ref_target_acuity_refractive integer,
  ref_target_strabismus integer,
  ref_target_ptosis integer,
  ref_target_external_eye integer,
  visit2_eligible boolean,
  followup_attendance_status integer,
  followup_provider_type integer,
  followup_diagnostic_done integer,
  followup_transfer_dropout_flag integer,
  followup_phone_attempts integer,
  tier2_cycloplegic_done integer,
  spectacles_prescribed integer,
  spectacles_dispensed_source integer,
  days_to_dispensing integer,
  academic_status_note integer
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not (public.is_phcc_verifier() or public.is_albasar_admin()) then
    raise exception 'غير مصرح: هذه الواجهة مخصصة لفاحصي المركز الصحي المعتمدين.' using errcode = '42501';
  end if;

  return query
  select
    r.child_id,
    r.child_name,
    r.school_id,
    r.school_name,
    r.age_months,
    r.gender as biological_sex,
    r.grade_level,
    r.examination_date,
    r.ref_specialist_id,
    r.gold_standard_confirmed,
    r.gold_standard_date,
    r.ref_target_acuity_refractive,
    r.ref_target_strabismus,
    r.ref_target_ptosis,
    r.ref_target_external_eye,
    (r.gold_standard_confirmed in (0, 1)) as visit2_eligible,
    r.followup_attendance_status,
    r.followup_provider_type,
    r.followup_diagnostic_done,
    r.followup_transfer_dropout_flag,
    r.followup_phone_attempts,
    r.tier2_cycloplegic_done,
    r.spectacles_prescribed,
    r.spectacles_dispensed_source,
    r.days_to_dispensing,
    r.academic_status_note
  from public.student_screening_records r
  where (p_school_id is null or r.school_id = p_school_id)
  order by r.school_id asc nulls last, r.child_id asc;
end;
$$;

create or replace function public.submit_phcc_verification(
  p_child_id text,
  p_ref_specialist_id text,
  p_gold_standard_method text default null,
  p_gold_standard_date text default null,
  p_gold_standard_masked text default 'YES',
  p_ref_target_acuity_refractive integer default null,
  p_ref_target_strabismus integer default null,
  p_ref_target_ptosis integer default null,
  p_ref_target_external_eye integer default null,
  p_followup_attendance_status integer default null,
  p_followup_provider_type integer default null,
  p_followup_diagnostic_done integer default null,
  p_followup_transfer_dropout_flag integer default null,
  p_followup_phone_attempts integer default null,
  p_tier2_cycloplegic_done integer default null,
  p_spectacles_prescribed integer default null,
  p_spectacles_dispensed_source integer default null,
  p_days_to_dispensing integer default null,
  p_academic_status_note integer default null
)
returns integer
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  updated_rows integer := 0;
  computed_gold integer;
  visit1_complete boolean;
begin
  if not (public.is_phcc_verifier() or public.is_albasar_admin()) then
    raise exception 'غير مصرح: هذه الواجهة مخصصة لفاحصي المركز الصحي المعتمدين.' using errcode = '42501';
  end if;

  -- ---- Domain guards (Protocol v6.4 / AGENTS.md Law 6) ----
  if p_ref_target_acuity_refractive is not null
    and p_ref_target_acuity_refractive not in (0, 1, 2, 8, 9) then
    raise exception 'قيمة مجال الانكسار/الحدة خارج النطاق (0، 1، 2، 8، 9).';
  end if;
  if p_ref_target_strabismus is not null
    and p_ref_target_strabismus not in (0, 1, 2, 8, 9) then
    raise exception 'قيمة مجال الحول خارج النطاق (0، 1، 2، 8، 9).';
  end if;
  if p_ref_target_ptosis is not null
    and p_ref_target_ptosis not in (0, 1, 2, 8, 9) then
    raise exception 'قيمة مجال تدلي الجفن خارج النطاق (0، 1، 2، 8، 9).';
  end if;
  if p_ref_target_external_eye is not null
    and p_ref_target_external_eye not in (0, 1, 2, 8, 9) then
    raise exception 'قيمة مجال العين الخارجية خارج النطاق (0، 1، 2، 8، 9).';
  end if;
  if p_followup_attendance_status is not null
    and p_followup_attendance_status not between 0 and 5 then
    raise exception 'قيمة حضور المتابعة خارج النطاق (0-5).';
  end if;
  if p_followup_provider_type is not null
    and p_followup_provider_type not between 0 and 3 then
    raise exception 'قيمة مقدم الخدمة خارج النطاق (0-3).';
  end if;
  if p_followup_transfer_dropout_flag is not null
    and p_followup_transfer_dropout_flag not between 0 and 2 then
    raise exception 'قيمة النقل/التسرب خارج النطاق (0-2).';
  end if;
  if p_followup_phone_attempts is not null
    and p_followup_phone_attempts not between 0 and 3 then
    raise exception 'عدد محاولات الاتصال خارج النطاق (0-3).';
  end if;
  if p_spectacles_dispensed_source is not null
    and p_spectacles_dispensed_source not between 0 and 3 then
    raise exception 'قيمة مصدر صرف النظارة خارج النطاق (0-3).';
  end if;
  if p_academic_status_note is not null
    and p_academic_status_note not in (0, 1, 2) then
    raise exception 'قيمة الحالة الدراسية خارج النطاق (0-2).';
  end if;
  if p_gold_standard_masked is not null
    and p_gold_standard_masked not in ('YES', 'NO') then
    raise exception 'قيمة التعمية المرجعية غير صالحة.';
  end if;

  -- Replicates the blinded reference-standard computation: any positive
  -- domain → 1; all four evaluated negative → 0; incomplete exam keeps the
  -- stored value (the client-side `computeGoldStandardConfirmed` logic).
  visit1_complete :=
    p_ref_target_acuity_refractive is not null
    and p_ref_target_strabismus is not null
    and p_ref_target_ptosis is not null
    and p_ref_target_external_eye is not null;
  if not visit1_complete then
    computed_gold := null;
  elsif 1 in (p_ref_target_acuity_refractive, p_ref_target_strabismus, p_ref_target_ptosis, p_ref_target_external_eye) then
    computed_gold := 1;
  elsif 0 in (p_ref_target_acuity_refractive, p_ref_target_strabismus, p_ref_target_ptosis, p_ref_target_external_eye)
    and 2 not in (p_ref_target_acuity_refractive, p_ref_target_strabismus, p_ref_target_ptosis, p_ref_target_external_eye)
    and 8 not in (p_ref_target_acuity_refractive, p_ref_target_strabismus, p_ref_target_ptosis, p_ref_target_external_eye)
    and 9 not in (p_ref_target_acuity_refractive, p_ref_target_strabismus, p_ref_target_ptosis, p_ref_target_external_eye) then
    computed_gold := 0;
  else
    computed_gold := null;
  end if;

  -- The UPDATE touches reference/Visit-2 columns ONLY: no Station B/C score,
  -- no blur tier and no triage flag can ever be modified through this RPC.
  update public.student_screening_records r set
    ref_specialist_id = coalesce(nullif(p_ref_specialist_id, ''), r.ref_specialist_id),
    gold_standard_method = coalesce(nullif(p_gold_standard_method, ''), r.gold_standard_method),
    gold_standard_date = coalesce(nullif(p_gold_standard_date, ''), r.gold_standard_date),
    gold_standard_masked = coalesce(p_gold_standard_masked, r.gold_standard_masked),
    gold_standard_confirmed = coalesce(computed_gold, r.gold_standard_confirmed),
    ref_target_acuity_refractive = coalesce(p_ref_target_acuity_refractive, r.ref_target_acuity_refractive),
    ref_target_strabismus = coalesce(p_ref_target_strabismus, r.ref_target_strabismus),
    ref_target_ptosis = coalesce(p_ref_target_ptosis, r.ref_target_ptosis),
    ref_target_external_eye = coalesce(p_ref_target_external_eye, r.ref_target_external_eye),
    followup_attendance_status = coalesce(p_followup_attendance_status, r.followup_attendance_status),
    followup_provider_type = coalesce(p_followup_provider_type, r.followup_provider_type),
    followup_diagnostic_done = coalesce(p_followup_diagnostic_done, r.followup_diagnostic_done),
    followup_transfer_dropout_flag = coalesce(p_followup_transfer_dropout_flag, r.followup_transfer_dropout_flag),
    followup_phone_attempts = coalesce(p_followup_phone_attempts, r.followup_phone_attempts),
    tier2_cycloplegic_done = coalesce(p_tier2_cycloplegic_done, r.tier2_cycloplegic_done),
    spectacles_prescribed = coalesce(p_spectacles_prescribed, r.spectacles_prescribed),
    spectacles_dispensed_source = coalesce(p_spectacles_dispensed_source, r.spectacles_dispensed_source),
    days_to_dispensing = coalesce(p_days_to_dispensing, r.days_to_dispensing),
    academic_status_note = coalesce(p_academic_status_note, r.academic_status_note)
  where r.child_id = p_child_id;

  get diagnostics updated_rows = row_count;
  if updated_rows = 0 then
    raise exception 'لم يُعثر على سجل التلميذ المطلوب تحديثه.';
  end if;
  return updated_rows;
end;
$$;

revoke all on function public.get_phcc_blinded_roster(text) from public;
revoke all on function public.get_phcc_blinded_roster(text) from anon;
revoke all on function public.submit_phcc_verification(text, text, text, text, text, integer, integer, integer, integer, integer, integer, integer, integer, integer, integer, integer, integer, integer, integer) from public;
revoke all on function public.submit_phcc_verification(text, text, text, text, text, integer, integer, integer, integer, integer, integer, integer, integer, integer, integer, integer, integer, integer, integer) from anon;
grant execute on function public.get_phcc_blinded_roster(text) to authenticated;
grant execute on function public.submit_phcc_verification(text, text, text, text, text, integer, integer, integer, integer, integer, integer, integer, integer, integer, integer, integer, integer, integer, integer) to authenticated;

-- =========================================================
-- `sus_evaluations` — cloud mirror of the 12-variable SUS engine
-- =========================================================
create table if not exists public.sus_evaluations (
  id text primary key,
  owner_id uuid default auth.uid(),
  examiner_id text not null,
  examiner_name text,
  phcc_or_hospital text,
  examiner_role text,
  evaluation_date timestamptz,
  q1 integer,
  q2 integer,
  q3 integer,
  q4 integer,
  q5 integer,
  q6 integer,
  q7 integer,
  q8 integer,
  q9 integer,
  q10 integer,
  sus_raw_sum integer,
  sus_total_score integer,
  grade text,
  acceptability text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_sus_answers_1_5 check (
    (q1 is null or q1 between 1 and 5)
    and (q2 is null or q2 between 1 and 5)
    and (q3 is null or q3 between 1 and 5)
    and (q4 is null or q4 between 1 and 5)
    and (q5 is null or q5 between 1 and 5)
    and (q6 is null or q6 between 1 and 5)
    and (q7 is null or q7 between 1 and 5)
    and (q8 is null or q8 between 1 and 5)
    and (q9 is null or q9 between 1 and 5)
    and (q10 is null or q10 between 1 and 5)
  ),
  constraint chk_sus_total check (sus_total_score is null or sus_total_score between 0 and 100)
);

alter table public.sus_evaluations enable row level security;

drop policy if exists "albasar sus select own or admin" on public.sus_evaluations;
drop policy if exists "albasar sus insert own or admin" on public.sus_evaluations;
drop policy if exists "albasar sus update own or admin" on public.sus_evaluations;
drop policy if exists "albasar sus delete admin only" on public.sus_evaluations;

-- An examiner reads/writes ONLY their own SUS forms; the supervisor (admin)
-- reads every form for the descriptive usability dashboard (Phase 4).
create policy "albasar sus select own or admin"
  on public.sus_evaluations
  for select
  to authenticated
  using (owner_id = auth.uid() or public.is_albasar_admin());

create policy "albasar sus insert own or admin"
  on public.sus_evaluations
  for insert
  to authenticated
  with check (owner_id = auth.uid() or public.is_albasar_admin());

create policy "albasar sus update own or admin"
  on public.sus_evaluations
  for update
  to authenticated
  using (owner_id = auth.uid() or public.is_albasar_admin())
  with check (owner_id = auth.uid() or public.is_albasar_admin());

create policy "albasar sus delete admin only"
  on public.sus_evaluations
  for delete
  to authenticated
  using (public.is_albasar_admin());

grant select, insert, update, delete on public.sus_evaluations to authenticated;
revoke all on public.sus_evaluations from anon;

drop trigger if exists trg_sus_updated_at on public.sus_evaluations;
create trigger trg_sus_updated_at
before update on public.sus_evaluations
for each row execute function public.set_updated_at();

-- =========================================================
-- `specialist_qa_duplicates` — 10% blinded duplicate QA exams
-- =========================================================
-- One blinded duplicate per child (child_id is the natural idempotency key).
-- Only reference officials (`phcc_verifier` / `admin`) insert and read.
create table if not exists public.specialist_qa_duplicates (
  child_id text primary key,
  school_id text,
  primary_specialist_id text not null,
  qa_specialist_id text not null,
  qa_exam_date date,
  qa_ref_target_acuity_refractive integer,
  qa_ref_target_strabismus integer,
  qa_ref_target_ptosis integer,
  qa_ref_target_external_eye integer,
  owner_id uuid default auth.uid(),
  created_at timestamptz not null default now(),
  constraint chk_qa_target_codes check (
    (qa_ref_target_acuity_refractive is null or qa_ref_target_acuity_refractive in (0, 1, 2, 8, 9))
    and (qa_ref_target_strabismus is null or qa_ref_target_strabismus in (0, 1, 2, 8, 9))
    and (qa_ref_target_ptosis is null or qa_ref_target_ptosis in (0, 1, 2, 8, 9))
    and (qa_ref_target_external_eye is null or qa_ref_target_external_eye in (0, 1, 2, 8, 9))
  )
);

alter table public.specialist_qa_duplicates enable row level security;

drop policy if exists "albasar qa select reference officials" on public.specialist_qa_duplicates;
drop policy if exists "albasar qa insert reference officials" on public.specialist_qa_duplicates;
drop policy if exists "albasar qa update reference officials" on public.specialist_qa_duplicates;

create policy "albasar qa select reference officials"
  on public.specialist_qa_duplicates
  for select
  to authenticated
  using (public.is_albasar_reference_official());

create policy "albasar qa insert reference officials"
  on public.specialist_qa_duplicates
  for insert
  to authenticated
  with check (public.is_albasar_reference_official());

create policy "albasar qa update reference officials"
  on public.specialist_qa_duplicates
  for update
  to authenticated
  using (public.is_albasar_reference_official())
  with check (public.is_albasar_reference_official());

grant select, insert, update on public.specialist_qa_duplicates to authenticated;
revoke all on public.specialist_qa_duplicates from anon;

create index if not exists idx_qa_school on public.specialist_qa_duplicates (school_id);
create index if not exists idx_qa_specialist on public.specialist_qa_duplicates (qa_specialist_id);

NOTIFY pgrst, 'reload schema';
