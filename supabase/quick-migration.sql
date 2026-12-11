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
-- (migration 0046). هذا المقطع يضمن الـ SELECT/INSERT/UPDATE فقط إن اختلفت
-- إعدادات المشروع، ولا يقوّي DELETE أبداً. أي فشل هنا لا يوقف التنفيذ.
-- ⚠️ ملاحظة أمنية: منح جدول storage لـ anon يبقى غير ضروري بعد تطبيق
--    السياسات أعلاه، لأن RLS يمنع anon من المرور بها (لا توجد سياسات لـ anon).
do $$
begin
  grant select, insert, update on storage.objects to anon, authenticated;
exception
  when insufficient_privilege then
    raise notice 'تعذّر منح صلاحيات storage.objects (غير مالك للجدول) — سياسات RLS أعلاه تكفي.';
end $$;

-- ---------- 7) تحديث ذاكرة PostgREST فوراً حتى لا تُرجع الواجهة خطأ PGRST204 ----------
NOTIFY pgrst, 'reload schema';
