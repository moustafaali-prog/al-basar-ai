-- ============================================================
-- Al-Basar AI · الأعمدة الناقصة + حاوية صور العين (خاصة)
-- (بدون المساس بالبيانات الحالية — آمن للتشغيل المتكرر)
--
-- ⚠️ اسم الجدول الصحيح هو public.student_screening_records
--    (وليس public.screening_records — وهو غير موجود وسيُتخطى بصمت)
--
-- ✅ لا يحتوي هذا الملف على "grant all on storage.objects to anon, authenticated":
--    - على Supabase Cloud، storage.objects مملوك لحساب postgres (storage.super_user)
--      وقد منحه Supabase أصلاً كل الصلاحيات لـ anon/authenticated
--      (migration 0046)؛ فالسطر كان تكراراً بلا فائدة.
--    - grant all يمنح DELETE غير مبرّر، ويجعل السكريبت يفشل بـ 42501
--      "must be owner of table objects" في أي مشروع غيّر فيه storage.super_user.
--    - الوصول للصور يُدار بالكامل عبر سياسات RLS أدناه.
--
-- ✅ سياسات جدول السجلات الآن مقيّدة بـ owner_id = auth.uid():
--    كل فاحص يرى سجلاته فقط، والمشرف (app_metadata.role = 'admin') يرى الكل.
--    الحذف متاح للمشرف فقط عبر albasar_delete_admin_only.
--
-- ✅ حاوية الصور private (public = false) — أخلاقيات البحث (IRB):
--    صور عيون الأطفال بيانات بيومترية حساسة؛ لا تُقرأ إلا عبر Signed URL
--    صالحة ساعة واحدة، ويصعدها الفاحص داخل مجلده {auth.uid()}/… فقط.
--
-- ✅ سياسة UPDATE تحتوي USING و WITH CHECK معاً (شرط PostgreSQL)،
--    فيُسمح بإعادة تصوير نفس التلميذ عبر upsert.
-- ============================================================

-- ---------- 1) دالة الصلاحية (تقرأ app_metadata حصراً) ----------
-- app_metadata محفوظ في auth.users.raw_app_meta_data ولا يعدّله المستخدم
-- (updateUser يعدّل user_metadata فقط). لذلك هي المصدر الوحيد الموثوق.
create or replace function public.is_albasar_admin()
returns boolean
language sql
stable
as $$
  select coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin', false);
$$;

-- ---------- 2 + 3) الأعمدة الناقصة + RLS الصارم على جدول السجلات ----------
-- كل ما يخص جدول السجلات داخل كتلة DO واحدة: إن كان الجدول غير موجود
-- (مشروع جديد) تُتخطى هذه الخطوات برسالة واضحة بدل أن يفشل السكربت
-- بالكامل ويلغي إنشاء الحاوية والسياسات (SQL Editor يعمل داخل معاملة).
do $$
begin
  if to_regclass('public.student_screening_records') is null then
    raise notice 'الجدول public.student_screening_records غير موجود — تُتخطى خطوات الجدول. شغّل schema.sql أولاً (Bootstrap كامل).';
    return;
  end if;

  alter table public.student_screening_records
    add column if not exists child_name text,
    add column if not exists consent_flash_photo integer,
    add column if not exists paper_untestable_flag integer,
    add column if not exists paper_untestable_reason integer,
    add column if not exists snellen6m_refer_6_9_5 integer,
    add column if not exists smart_acuity_refer_6_12 integer,
    add column if not exists smart_acuity_refer_6_9_5 integer,
    add column if not exists smart_untestable_flag integer,
    add column if not exists smart_untestable_reason integer,
    add column if not exists al_basar_composite_refer_6_12 integer,
    add column if not exists actual_referral_issued integer,
    add column if not exists external_eye_findings jsonb default '[]'::jsonb,
    add column if not exists eye_photo_url text,
    add column if not exists owner_id uuid default auth.uid(),
    add column if not exists examiner_full_name text,
    add column if not exists device_id text,
    add column if not exists examination_date timestamptz,
    -- Protocol v5.2 — provenance / environment
    add column if not exists school_id text,
    add column if not exists school_coverage_mode text,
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
    -- Protocol v5.2 — consent / demographics / randomization
    add column if not exists age_months integer,
    add column if not exists baseline_spectacle_source text,
    add column if not exists random_block_seq text,
    add column if not exists exam_period_ai text,
    add column if not exists optotype_chart_agerule text,
    -- Protocol v5.2 — acuity / timers
    add column if not exists smart_acuity_time_sec numeric,
    add column if not exists smart_total_time_sec numeric,
    -- Protocol v5.2 — CV / triage
    add column if not exists cv_capture_method integer,
    add column if not exists cv_strabismus_flag integer,
    add column if not exists cv_ptosis_flag integer,
    add column if not exists cv_failure_retry_count integer,
    add column if not exists blur_card_tier integer,
    -- Protocol v5.2 — reference standard domains
    add column if not exists ref_specialist_id text,
    add column if not exists ref_target_acuity_refractive integer,
    add column if not exists ref_target_strabismus integer,
    add column if not exists ref_target_ptosis integer,
    add column if not exists ref_target_external_eye integer,
    -- Protocol v5.2 — granular Visit-2 follow-up
    add column if not exists followup_attendance_status integer,
    add column if not exists followup_provider_type integer,
    add column if not exists followup_diagnostic_done integer,
    add column if not exists followup_transfer_dropout_flag integer,
    add column if not exists followup_phone_attempts integer,
    add column if not exists tier2_cycloplegic_done integer,
    add column if not exists spectacles_prescribed integer,
    add column if not exists spectacles_dispensed_source integer,
    add column if not exists days_to_dispensing integer,
    add column if not exists academic_status_note text;

  alter table public.student_screening_records enable row level security;

  -- 🔧 تصحيح نوع عمودَي الزمن (SQLSTATE 22P02):
  --    المؤقتان يسجّلان الزمن بعُشر الثانية (74.5 مثلاً)، والعمود كان integer
  --    فيرفضه PostgreSQL بـ «invalid input syntax for type integer: "74.5"».
  --    `add column if not exists` لا يغيّر نوع عمود موجود، لذا التحويل صريح.
  alter table public.student_screening_records
    alter column paper_time_sec type numeric using paper_time_sec::numeric,
    alter column smart_time_sec type numeric using smart_time_sec::numeric;

  -- إسقاط أي سياسة مفتوحة سابقة (تمنع تسريب بيانات التلاميذ عبر anon).
  drop policy if exists "albasar open select" on public.student_screening_records;
  drop policy if exists "albasar open insert" on public.student_screening_records;
  drop policy if exists "albasar open update" on public.student_screening_records;
  drop policy if exists "allow_anon_all" on public.student_screening_records;
  -- أسماء anon قديمة وُجدت فعلاً على الخادم الحي (إصدارات أقدم من المخطط).
  drop policy if exists "albasar anon select" on public.student_screening_records;
  drop policy if exists "albasar anon insert" on public.student_screening_records;
  drop policy if exists "albasar anon update" on public.student_screening_records;
  drop policy if exists "albasar anon delete" on public.student_screening_records;
  drop policy if exists "albasar_select_own_or_admin" on public.student_screening_records;
  drop policy if exists "albasar_insert_own_or_admin" on public.student_screening_records;
  drop policy if exists "albasar_update_own_or_admin" on public.student_screening_records;
  drop policy if exists "albasar_delete_admin_only" on public.student_screening_records;

  -- الفاحص يرى/يضيف/يحدث سجلاته فقط، والمشرف يرى ويدير كل سجلات الطلبة.
  create policy "albasar_select_own_or_admin"
    on public.student_screening_records for select
    to authenticated
    using (owner_id = auth.uid() or public.is_albasar_admin());

  create policy "albasar_insert_own_or_admin"
    on public.student_screening_records for insert
    to authenticated
    with check (owner_id = auth.uid() or public.is_albasar_admin());

  create policy "albasar_update_own_or_admin"
    on public.student_screening_records for update
    to authenticated
    using (owner_id = auth.uid() or public.is_albasar_admin())
    with check (owner_id = auth.uid() or public.is_albasar_admin());

  -- سياسة حذف للإداريين فقط
  create policy "albasar_delete_admin_only"
    on public.student_screening_records for delete
    to authenticated
    using (public.is_albasar_admin());

  -- 🔒 سحب صلاحيات anon من جدول السجلات (دفاع في العمق):
  --    RLS هي الحاجز الحقيقي (لا توجد أي سياسة لـ anon)، لكن سحب GRANT
  --    يجعل التبويق واضحاً: المفتاح المنشور لا يفتح جدول التلاميذ إطلاقاً.
  --    `revoke all` يشمل TRUNCATE/REFERENCES/TRIGGER وليس الأربع الأساسية فقط.
  revoke all on public.student_screening_records from anon;
end $$;

-- سياسة DELETE موجودة الآن للإداريين فقط عبر "albasar_delete_admin_only".
-- الحذف ممنوع على غير الإداريين؛ RLS يمنع الوصول افتراضياً.

-- ---------- 4) حاوية صور العين (خاصة تماماً) ----------
-- المسار المعتمد في imageCompress.ts هو: {authUserId}/{childId}/{timestamp}.jpg
insert into storage.buckets (id, name, public)
values ('screening-photos', 'screening-photos', false)
on conflict (id) do update set public = false;

-- ---------- 5) سياسات RLS على كائنات التخزين ----------
drop policy if exists "albasar photo open read" on storage.objects;
drop policy if exists "albasar photo open insert" on storage.objects;
drop policy if exists "albasar photo open update" on storage.objects;
drop policy if exists "albasar_photo_select_own_or_admin" on storage.objects;
drop policy if exists "albasar_photo_insert_own_or_admin" on storage.objects;
drop policy if exists "albasar_photo_update_own_or_admin" on storage.objects;

create policy "albasar_photo_select_own_or_admin"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'screening-photos'
    and ((storage.foldername(name))[1] = auth.uid()::text or public.is_albasar_admin())
  );

create policy "albasar_photo_insert_own_or_admin"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'screening-photos'
    and ((storage.foldername(name))[1] = auth.uid()::text or public.is_albasar_admin())
  );

create policy "albasar_photo_update_own_or_admin"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'screening-photos'
    and ((storage.foldername(name))[1] = auth.uid()::text or public.is_albasar_admin())
  )
  with check (
    bucket_id = 'screening-photos'
    and ((storage.foldername(name))[1] = auth.uid()::text or public.is_albasar_admin())
  );

-- ملاحظة: لا توجد سياسة DELETE على storage.objects إطلاقاً.

-- ---------- 6) صلاحيات جدول storage (اختيارية + لا تُفشل السكريبت) ----------
-- Supabase منح anon/authenticated صلاحيات SELECT/INSERT/UPDATE/DELETE أصلاً
-- (migration 0046). هذا المقطع يضمن الـ SELECT/INSERT/UPDATE **للمصادقين فقط**،
-- ولا يقوّي DELETE أبداً، ولا يمنح anon أي صلاحية على storage.objects.
-- ⚠️ أمني: anon لا يحتاج storage.objects إطلاقاً؛ RLS أعلاه لا يملك سياسات لـ anon.
do $$
begin
  grant select, insert, update on storage.objects to authenticated;
exception
  when insufficient_privilege then
    raise notice 'تعذّر منح صلاحيات storage.objects (غير مالك للجدول) — سياسات RLS أعلاه تكفي.';
end $$;

-- ---------- 7) تحديث ذاكرة PostgREST فوراً حتى لا تُرجع الواجهة خطأ PGRST204 ----------
NOTIFY pgrst, 'reload schema';


-- ============================================================
-- Phase 3 (Protocol v6.4) — Sync layer upgrade for EXISTING projects
-- ============================================================
-- Safe to re-run. Companion to the Phase 3 section of supabase/schema.sql.
--  * retires the `screening-photos` bucket + policies (IRB Option A-RLS)
--  * adds the v6.4 columns (pre_* / ext_* / local_asthenopia_score)
--  * converts `academic_status_note` text → integer codes (0/1/2) safely
--  * neutralises out-of-domain Visit-2 sentinels, then adds CHECK constraints
--  * locks `eye_photo_url` to SQL NULL (UPDATE first, then the CHECK)
--  * creates the blinded `phcc_verifier` RPC pair + the two v6.4 tables
-- ============================================================

do $$
declare
  has_records boolean := to_regclass('public.student_screening_records') is not null;
begin
  if not has_records then
    raise notice 'جدول public.student_screening_records غير موجود — شغّل schema.sql أولاً (Bootstrap فقط).';
    return;
  end if;

  -- ---- 1) Protocol v6.4 columns (Table 8 #30-32, #57-61) ----
  alter table public.student_screening_records
    add column if not exists pre_has_diabetes integer,
    add column if not exists pre_eye_pain_itching integer,
    add column if not exists pre_parent_teacher_concern integer,
    add column if not exists ext_eyelid_crust_pus integer,
    add column if not exists ext_watery_discharge integer,
    add column if not exists ext_conjunctival_redness integer,
    add column if not exists ext_corneal_haziness integer,
    add column if not exists local_asthenopia_score integer;

  -- ---- 2) Stopwatch duration columns stay `numeric` (22P02 guard) ----
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'student_screening_records'
      and column_name = 'smart_acuity_time_sec' and data_type = 'integer'
  ) then
    alter table public.student_screening_records
      alter column smart_acuity_time_sec type numeric using smart_acuity_time_sec::numeric;
  end if;
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'student_screening_records'
      and column_name = 'smart_total_time_sec' and data_type = 'integer'
  ) then
    alter table public.student_screening_records
      alter column smart_total_time_sec type numeric using smart_total_time_sec::numeric;
  end if;

  -- ---- 3) `academic_status_note` text → integer codes (0=Regular, 1=Repeating, 2=Dropout) ----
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

  -- ---- 4) Neutralise pre-v6.4 out-of-domain sentinels BEFORE the CHECKs ----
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

  -- ---- 5) Retire `eye_photo_url`: scrub legacy values, then lock to NULL ----
  update public.student_screening_records
    set eye_photo_url = null
    where eye_photo_url is not null;

  alter table public.student_screening_records
    drop constraint if exists chk_ssr_eye_photo_url_null;
  alter table public.student_screening_records
    add constraint chk_ssr_eye_photo_url_null
    check (eye_photo_url is null);

  -- ---- 6) v6.4 domain CHECK constraints ----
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

  -- ---- 7) Blinding: phcc_verifier never touches school rows directly ----
  drop policy if exists "albasar_select_own_or_admin" on public.student_screening_records;
  create policy "albasar_select_own_or_admin"
    on public.student_screening_records for select
    to authenticated
    using (
      (owner_id = auth.uid() or public.is_albasar_admin())
      and not public.is_phcc_verifier()
    );

  drop policy if exists "albasar_update_own_or_admin" on public.student_screening_records;
  create policy "albasar_update_own_or_admin"
    on public.student_screening_records for update
    to authenticated
    using (
      (owner_id = auth.uid() or public.is_albasar_admin())
      and not public.is_phcc_verifier()
    )
    with check (
      (owner_id = auth.uid() or public.is_albasar_admin())
      and not public.is_phcc_verifier()
    );
end $$;

-- ---- 8) Retire the `screening-photos` bucket + every related policy ----
delete from storage.objects where bucket_id = 'screening-photos';
delete from storage.buckets where id = 'screening-photos';

drop policy if exists "albasar photo open read" on storage.objects;
drop policy if exists "albasar photo open insert" on storage.objects;
drop policy if exists "albasar photo open update" on storage.objects;
drop policy if exists "albasar_photo_select_own_or_admin" on storage.objects;
drop policy if exists "albasar_photo_insert_own_or_admin" on storage.objects;
drop policy if exists "albasar_photo_update_own_or_admin" on storage.objects;

-- ---- 9) Reference roles + blinded RPCs + the two v6.4 tables ----
-- Defined once in supabase/schema.sql (Phase 3 section) and repeated here so
-- an existing project can be upgraded with this single file.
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

create policy "albasar sus select own or admin"
  on public.sus_evaluations for select to authenticated
  using (owner_id = auth.uid() or public.is_albasar_admin());
create policy "albasar sus insert own or admin"
  on public.sus_evaluations for insert to authenticated
  with check (owner_id = auth.uid() or public.is_albasar_admin());
create policy "albasar sus update own or admin"
  on public.sus_evaluations for update to authenticated
  using (owner_id = auth.uid() or public.is_albasar_admin())
  with check (owner_id = auth.uid() or public.is_albasar_admin());
create policy "albasar sus delete admin only"
  on public.sus_evaluations for delete to authenticated
  using (public.is_albasar_admin());

grant select, insert, update, delete on public.sus_evaluations to authenticated;
revoke all on public.sus_evaluations from anon;

drop trigger if exists trg_sus_updated_at on public.sus_evaluations;
create trigger trg_sus_updated_at
before update on public.sus_evaluations
for each row execute function public.set_updated_at();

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
  on public.specialist_qa_duplicates for select to authenticated
  using (public.is_albasar_reference_official());
create policy "albasar qa insert reference officials"
  on public.specialist_qa_duplicates for insert to authenticated
  with check (public.is_albasar_reference_official());
create policy "albasar qa update reference officials"
  on public.specialist_qa_duplicates for update to authenticated
  using (public.is_albasar_reference_official())
  with check (public.is_albasar_reference_official());

grant select, insert, update on public.specialist_qa_duplicates to authenticated;
revoke all on public.specialist_qa_duplicates from anon;

create index if not exists idx_qa_school on public.specialist_qa_duplicates (school_id);
create index if not exists idx_qa_specialist on public.specialist_qa_duplicates (qa_specialist_id);

-- The SECURITY DEFINER RPC bodies (`get_phcc_blinded_roster` /
-- `submit_phcc_verification`) live verbatim in supabase/schema.sql (Phase 3
-- section). Run that file once afterwards — it is fully idempotent — or copy
-- the two CREATE OR REPLACE FUNCTION blocks from it.

NOTIFY pgrst, 'reload schema';
