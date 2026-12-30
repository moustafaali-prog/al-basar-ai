/**
 * Phase 3 (v6.4) verification tests: Supabase schema v6.4, RLS blinding,
 * blinded RPCs, IndexedDB sync outbox, and the SUS/QA sync layer.
 * Invoked from `scripts/.unit-probe.ts` via `npm run test:unit`.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import {
  mapRecordToSupabaseRow,
  mapSupabaseRowToRecord,
  mapSpecialistQaToRow,
  mapSusEvaluationToRow,
} from '../src/utils/supabaseClient';
import {
  OUTBOX_BACKOFF_BASE_MS,
  OUTBOX_BACKOFF_MAX_MS,
  clearOutbox,
  createMemoryOutboxStore,
  enqueueOutboxEntry,
  listOutboxEntries,
  markOutboxFailed,
  markOutboxSucceeded,
  outboxBackoffDelayMs,
  outboxPendingCount,
  setOutboxStore,
  takeDueOutboxEntries,
} from '../src/utils/syncOutbox';
import { isPhccVerifierUser, roleFromAppMetadata } from '../src/utils/supabaseAuth';
import type {
  SpecialistQADuplicateRecord,
  StudentScreeningRecord,
  SUSEvaluationRecord,
} from '../src/types';

type Assert = (condition: boolean, message: string) => void;

const read = (relativePath: string): string => readFileSync(resolve(process.cwd(), relativePath), 'utf-8');

const V64_COLUMNS = [
  'pre_has_diabetes',
  'pre_eye_pain_itching',
  'pre_parent_teacher_concern',
  'ext_eyelid_crust_pus',
  'ext_watery_discharge',
  'ext_conjunctival_redness',
  'ext_corneal_haziness',
  'local_asthenopia_score',
];

const baseRecord = {
  Child_ID: 'BAB-P3-001',
  Child_Name: 'Phase Three Test Child',
  Examiner_ID: 'EX-01',
  Parental_Consent: 1,
  Consent_Flash_Photo: 1,
  Examination_Date: '2026-12-28T08:00:00.000Z',
  School_Name: 'الأقصى للبنات',
  School_Sector: 'حكومي حضري',
  School_ID: 'SCH-01',
  Grade_Level: 3,
  Age_Years: 8,
  Age_Months: 96,
  Gender: 'أنثى',
  Wears_Glasses: 0,
  Crossover_Sequence: 'ورقي (6m) ← رقمي (2m)',
  Paper_Snellen_OD: '6/6',
  Paper_LogMAR_OD: 0,
  Paper_Snellen_OS: '6/6',
  Paper_LogMAR_OS: 0,
  Paper_LogMAR_Worse: 0,
  Paper_Time_Sec: 40,
  Paper_Referral: 0,
  Smart_Snellen_OD: '6/6',
  Smart_LogMAR_OD: 0,
  Smart_Snellen_OS: '6/6',
  Smart_LogMAR_OS: 0,
  Smart_LogMAR_Worse: 0,
  Smart_IOD_LogMAR: 0,
  Smart_Time_Sec: 30,
  Hirschberg_Asym_mm: 0.2,
  Hirschberg_Prism_Diopters: 3,
  MRD1_Min_mm: 4.1,
  Triage_Ocular_Flag: 0,
  Asthenopia_Score: 0,
  Final_Triage_Referral: 0,
  Referral_Urgency: 'MODEL_NO_FLAG',
  Referral_PHCC: 'مركز الصحة',
  FollowUp_Status: 0,
  Spectacles_Prescribed_Fitted: 0,
  Gold_Standard_Confirmed: 99,
  _syncStatus: 'pending',
} as unknown as StudentScreeningRecord;

export async function runPhase3V64Tests(assert: Assert): Promise<void> {
  console.log('\n=== Phase 3 v6.4: schema.sql — v6.4 columns & duration types ===');
  const schema = read('supabase/schema.sql');
  for (const column of V64_COLUMNS) {
    assert(schema.includes(`add column if not exists ${column}`), `schema.sql adds ${column} if missing`);
  }
  // The existing paper_examiner_id / smart_examiner_id columns are reused —
  // examiner_id_paper / examiner_id_ai must never be created as duplicates.
  assert(!schema.includes('examiner_id_paper') && !schema.includes('examiner_id_ai'),
    'schema.sql does not duplicate examiner columns (reuses paper_examiner_id / smart_examiner_id)');
  assert(/paper_time_sec numeric/.test(schema) && /smart_time_sec numeric/.test(schema)
    && /smart_acuity_time_sec numeric/.test(schema) && /smart_total_time_sec numeric/.test(schema),
    'All four *_time_sec columns are numeric in schema.sql');
  assert(schema.includes('smart_acuity_time_sec type numeric'), 'Legacy smart_acuity_time_sec is converted to numeric');
  assert(schema.includes('smart_total_time_sec type numeric'), 'Legacy smart_total_time_sec is converted to numeric');

  console.log('\n=== Phase 3 v6.4: schema.sql — eye photo retirement (Option A-RLS) ===');
  assert(/chk_ssr_eye_photo_url_null/i.test(schema), 'eye_photo_url NULL constraint exists');
  assert(/check\s*\(eye_photo_url is null\)/i.test(schema), 'CHECK (eye_photo_url IS NULL) is enforced');
  assert(!schema.includes("values ('screening-photos'"), 'schema.sql no longer creates the screening-photos bucket');
  assert(schema.includes("delete from storage.buckets where id = 'screening-photos'"), 'schema.sql deletes the screening-photos bucket');
  assert(schema.includes("delete from storage.objects where bucket_id = 'screening-photos'"), 'schema.sql purges any orphan photo objects');
  assert(!schema.includes('create policy "albasar_photo_select_own_or_admin"'), 'Photo storage policies are not recreated');

  console.log('\n=== Phase 3 v6.4: schema.sql — v6.4 domain CHECK constraints ===');
  assert(/chk_ssr_followup_attendance[\s\S]*?between 0 and 5/i.test(schema), 'followup_attendance_status CHECK 0..5');
  assert(/chk_ssr_followup_transfer_dropout[\s\S]*?between 0 and 2/i.test(schema), 'followup_transfer_dropout_flag CHECK 0..2');
  assert(/chk_ssr_followup_phone_attempts[\s\S]*?between 0 and 3/i.test(schema), 'followup_phone_attempts CHECK 0..3');
  assert(/chk_ssr_spectacles_dispensed_source[\s\S]*?between 0 and 3/i.test(schema), 'spectacles_dispensed_source CHECK 0..3');
  assert(/chk_ssr_blur_card_tier[\s\S]*?between 0 and 3/i.test(schema), 'blur_card_tier CHECK 0..3');
  assert(/chk_ssr_academic_status_note[\s\S]*?in \(0, 1, 2\)/i.test(schema), 'academic_status_note CHECK 0..2');
  assert(/chk_ssr_local_asthenopia[\s\S]*?between 0 and 5/i.test(schema), 'local_asthenopia_score CHECK 0..5');
  assert(/chk_ssr_pre_ext_binary_flags[\s\S]*?pre_has_diabetes[\s\S]*?ext_corneal_haziness[\s\S]*?in \(0, 1\)/i.test(schema),
    'Pre_*/Ext_* binary CHECK constraint exists');
  assert(schema.includes('alter column academic_status_note type integer'), 'Legacy academic_status_note text converts to integer codes');
  assert(schema.includes("when academic_status_note = 'منتظم' then 0"), 'Legacy Arabic academic notes map to 0 in the conversion');

  console.log('\n=== Phase 3 v6.4: schema.sql — phcc_verifier blinding & SECURITY DEFINER RPCs ===');
  assert(/create or replace function public\.is_phcc_verifier\(\)[\s\S]*?app_metadata[\s\S]*?'phcc_verifier'/.test(schema),
    'is_phcc_verifier() reads the role from app_metadata only');
  assert(schema.includes('is_albasar_reference_official'), 'is_albasar_reference_official() helper exists');
  const policyCount = (schema.match(/not public\.is_phcc_verifier\(\)/g) ?? []).length;
  // schema.sql: select-using + update-using + update-with-check = 3 guards.
  assert(policyCount >= 3, `Select/update RLS policies explicitly exclude phcc_verifier (got ${policyCount} guards)`);
  const rosterStart = schema.indexOf('get_phcc_blinded_roster');
  const submitStart = schema.indexOf('submit_phcc_verification');
  assert(rosterStart > 0 && submitStart > rosterStart, 'Both blinded RPCs are declared');
  const rosterBody = schema.slice(rosterStart, submitStart);
  assert(/security definer/i.test(rosterBody), 'get_phcc_blinded_roster is SECURITY DEFINER');
  assert(/set search_path = public/i.test(rosterBody), 'get_phcc_blinded_roster pins search_path = public');
  assert(!rosterBody.includes('actual_referral_issued'), 'Roster never exposes actual_referral_issued');
  assert(!rosterBody.includes('blur_card_tier'), 'Roster never exposes blur_card_tier');
  assert(!rosterBody.includes('smart_logmar_od') && !rosterBody.includes('paper_logmar_od'),
    'Roster never exposes Station B/C LogMAR scores');
  assert(rosterBody.includes('visit2_eligible'), 'Roster exposes the Visit-2 eligibility flag');
  assert(rosterBody.includes('gold_standard_confirmed in (0, 1)'), 'Visit-2 eligibility requires a recorded Visit-1 result');
  const submitBody = schema.slice(submitStart, schema.indexOf('revoke all on function public.get_phcc_blinded_roster', submitStart) > 0
    ? schema.indexOf('revoke all on function public.get_phcc_blinded_roster', submitStart)
    : submitStart + 9000);
  assert(/security definer/i.test(submitBody), 'submit_phcc_verification is SECURITY DEFINER');
  assert(/set search_path = public/i.test(submitBody), 'submit_phcc_verification pins search_path = public');
  assert(submitBody.includes('not between 0 and 5'), 'submit_phcc_verification guards the attendance domain 0..5');
  assert(submitBody.includes('not between 0 and 3'), 'submit_phcc_verification guards phone attempts / dispensing domains');
  assert(!/set\s+\w*\s*=?\s*.*(smart_logmar|hirschberg|paper_referral)/i.test(submitBody),
    'submit_phcc_verification never writes a school screening measurement');

  console.log('\n=== Phase 3 v6.4: schema.sql — sus_evaluations & specialist_qa_duplicates ===');
  assert(/create table if not exists public\.sus_evaluations/.test(schema), 'sus_evaluations table exists');
  assert(/create table if not exists public\.specialist_qa_duplicates/.test(schema), 'specialist_qa_duplicates table exists');
  const susSection = schema.slice(schema.indexOf('sus_evaluations'));
  assert(/alter table public\.sus_evaluations enable row level security/i.test(susSection), 'sus_evaluations enables RLS');
  assert(/albasar sus select own or admin/.test(susSection) && /albasar sus delete admin only/.test(susSection),
    'sus_evaluations has owner/admin policies');
  const qaSection = schema.slice(schema.indexOf('specialist_qa_duplicates'));
  assert(/alter table public\.specialist_qa_duplicates enable row level security/i.test(qaSection), 'specialist_qa_duplicates enables RLS');
  assert(/is_albasar_reference_official\(\)/.test(qaSection), 'specialist_qa_duplicates policies are reference-officials only');
  assert(/chk_qa_target_codes/i.test(qaSection), 'QA duplicate target codes are CHECK-guarded (0/1/2/8/9)');
  assert(schema.includes('revoke all on public.sus_evaluations from anon'), 'anon has zero privileges on sus_evaluations');
  assert(schema.includes('revoke all on public.specialist_qa_duplicates from anon'), 'anon has zero privileges on specialist_qa_duplicates');

  console.log('\n=== Phase 3 v6.4: quick-migration.sql — safe upgrade path ===');
  const quick = read('supabase/quick-migration.sql');
  for (const column of V64_COLUMNS) {
    assert(quick.includes(`add column if not exists ${column}`), `quick-migration adds ${column}`);
  }
  const scrubIdx = quick.indexOf('set eye_photo_url = null');
  const checkIdx = quick.indexOf('chk_ssr_eye_photo_url_null');
  assert(scrubIdx >= 0 && checkIdx > scrubIdx, 'quick-migration NULLs eye_photo_url BEFORE adding the CHECK');
  assert(quick.includes('alter column academic_status_note type integer'), 'quick-migration converts academic_status_note text → integer');
  assert(quick.includes("delete from storage.buckets where id = 'screening-photos'"), 'quick-migration retires the screening-photos bucket');
  assert(quick.includes('not public.is_phcc_verifier()'), 'quick-migration re-creates the blinded record policies');

  console.log('\n=== Phase 3 v6.4: mapper — v6.4 columns & domain guards ===');
  const record: StudentScreeningRecord = {
    ...baseRecord,
    Pre_Has_Diabetes: 1,
    Pre_Eye_Pain_Itching: 0,
    Pre_Parent_Teacher_Concern: 1,
    Ext_Corneal_Haziness: 1,
    Local_Asthenopia_Score: 3,
    Blur_Card_Tier: 5, // out of domain → null
    FollowUp_Attendance_Status: 9, // legacy sentinel → null
    Spectacles_Dispensed_Source: 2,
    FollowUp_Phone_Attempts: 4, // out of domain → null
    Academic_Status_Note: 'منتظم', // legacy text → 0
  } as unknown as StudentScreeningRecord;
  const row = mapRecordToSupabaseRow(record, 'owner-uuid-1234');
  assert(row.pre_has_diabetes === 1 && row.pre_eye_pain_itching === 0, 'Pre_* flags map onto the row');
  assert(row.pre_parent_teacher_concern === 1 && row.ext_corneal_haziness === 1, 'Ext_* flags map onto the row');
  assert(row.local_asthenopia_score === 3, 'local_asthenopia_score maps onto the row');
  assert(row.blur_card_tier === null, 'Out-of-domain blur_card_tier becomes SQL NULL (CHECK-safe)');
  assert(row.followup_attendance_status === null, 'Legacy attendance sentinel 9 becomes SQL NULL (CHECK-safe)');
  assert(row.followup_phone_attempts === null, 'Out-of-domain phone attempts become SQL NULL (CHECK-safe)');
  assert(row.spectacles_dispensed_source === 2, 'In-domain dispensing code passes through');
  assert(row.academic_status_note === 0, 'Legacy Arabic academic note converts to the v6.4 integer code');
  const rowEmpty = mapRecordToSupabaseRow(baseRecord, 'owner-uuid-1234');
  assert(rowEmpty.pre_has_diabetes === null && rowEmpty.ext_corneal_haziness === null, 'Absent v6.4 fields emit SQL NULL, never undefined');
  assert(rowEmpty.academic_status_note === null, 'Absent academic note emits SQL NULL');
  for (const [key, value] of Object.entries(row)) {
    if (value === undefined) {
      assert(false, `Mapper emitted undefined for ${key}`);
      break;
    }
  }

  console.log('\n=== Phase 3 v6.4: reverse mapper — SQL NULL preserved, invariants applied ===');
  const pulled = mapSupabaseRowToRecord({
    ...row,
    pre_has_diabetes: 1,
    ext_corneal_haziness: null,
    local_asthenopia_score: 2,
    academic_status_note: 1,
    smart_logmar_od: null,
    smart_logmar_os: null,
    consent_flash_photo: 0,
    hirschberg_asym_mm: 5.0,
  } as Record<string, unknown>);
  assert(pulled.Pre_Has_Diabetes === 1 && pulled.Ext_Corneal_Haziness === null, 'Reverse mapper reads the v6.4 columns');
  assert(pulled.Local_Asthenopia_Score === 2, 'Reverse mapper reads local_asthenopia_score');
  assert(pulled.Academic_Status_Note === 1, 'Reverse mapper reads the integer academic code');
  assert(pulled.Hirschberg_Asym_mm === null, 'Reverse mapper re-applies the consent-0 NULL invariants on read');

  console.log('\n=== Phase 3 v6.4: SUS & QA sync layer ===');
  const sus: SUSEvaluationRecord = {
    id: 'SUS-P3-001',
    examinerId: 'EX-01',
    examinerName: 'فاحص الاختبار',
    phccOrHospital: 'مركز الصحة',
    role: 'ممرض',
    evaluationDate: '2026-12-28T09:00:00.000Z',
    answers: [5, 4, 3, 2, 1, 5, 4, 3, 2, 1],
    susScore: 72.5,
    grade: 'درجة وصفية',
    acceptability: 'مقبول',
    notes: 'ملاحظة',
  };
  const susRow = mapSusEvaluationToRow(sus);
  assert(susRow.id === 'SUS-P3-001' && susRow.examiner_id === 'EX-01', 'SUS row keeps its idempotency key');
  assert(susRow.q1 === 5 && susRow.q10 === 1, 'SUS answers map onto q1..q10');
  assert(susRow.sus_total_score === 73, 'SUS total score maps onto the integer row column (72.5 → 73)');
  assert(!('owner_id' in susRow), 'SUS row omits owner_id so the server default auth.uid() fills it (RLS-safe)');
  const susRowOwned = mapSusEvaluationToRow(sus, 'owner-uuid-1234');
  assert(susRowOwned.owner_id === 'owner-uuid-1234', 'SUS row keeps the explicit owner when provided');
  const qa: SpecialistQADuplicateRecord = {
    School_ID: 'SCH-01',
    Child_ID: 'BAB-P3-001',
    Primary_Specialist_ID: 'SPEC-01',
    QA_Specialist_ID: 'SPEC-03',
    QA_Exam_Date: '2026-12-28',
    QA_Ref_Target_Acuity_Refractive: 1,
    QA_Ref_Target_Strabismus: 0,
    QA_Ref_Target_Ptosis: 12, // invalid → null
    QA_Ref_Target_External_Eye: 9,
  };
  const qaRow = mapSpecialistQaToRow(qa);
  assert(qaRow.child_id === 'BAB-P3-001' && qaRow.qa_specialist_id === 'SPEC-03', 'QA row keeps its idempotency key');
  assert(qaRow.qa_ref_target_acuity_refractive === 1 && qaRow.qa_ref_target_strabismus === 0, 'Valid QA target codes pass through');
  assert(qaRow.qa_ref_target_ptosis === null, 'Invalid QA target code becomes SQL NULL (CHECK-safe)');

  console.log('\n=== Phase 3 v6.4: server-trusted roles ===');
  assert(roleFromAppMetadata({ role: 'admin' }) === 'admin', 'app_metadata admin → admin');
  assert(roleFromAppMetadata({ role: 'phcc_verifier' }) === 'phcc_verifier', 'app_metadata phcc_verifier → phcc_verifier');
  assert(roleFromAppMetadata({ role: 'examiner' }) === 'examiner', 'app_metadata examiner → examiner');
  assert(roleFromAppMetadata({}) === 'examiner' && roleFromAppMetadata(null) === 'examiner', 'Unknown/missing role degrades to examiner');
  assert(isPhccVerifierUser({ id: 'u', email: null, fullName: null, role: 'phcc_verifier' }), 'isPhccVerifierUser detects the blinded role');
  assert(!isPhccVerifierUser({ id: 'u', email: null, fullName: null, role: 'admin' }), 'isPhccVerifierUser rejects other roles');

  console.log('\n=== Phase 3 v6.4: sync outbox (IndexedDB semantics, memory store) ===');
  const memory = createMemoryOutboxStore();
  setOutboxStore(memory);
  await clearOutbox();
  assert(outboxBackoffDelayMs(1) === OUTBOX_BACKOFF_BASE_MS, 'First retry waits the 30s base');
  assert(outboxBackoffDelayMs(2) === 60_000, 'Second retry doubles to 60s');
  assert(outboxBackoffDelayMs(6) === OUTBOX_BACKOFF_MAX_MS, 'Backoff caps at 16 minutes');
  const now = 1_700_000_000_000;
  await enqueueOutboxEntry({ kind: 'record', payloadKey: 'BAB-P3-001', payload: { Child_ID: 'BAB-P3-001' }, now });
  await enqueueOutboxEntry({ kind: 'sus', payloadKey: 'SUS-P3-001', payload: { id: 'SUS-P3-001' }, now });
  await enqueueOutboxEntry({ kind: 'specialist_qa', payloadKey: 'BAB-P3-001', payload: { Child_ID: 'BAB-P3-001' }, now });
  assert(await outboxPendingCount() === 3, 'Outbox queues all three entity kinds');
  const due = await takeDueOutboxEntries(now);
  assert(due.length === 3, 'Fresh entries are immediately due');
  await markOutboxFailed(due[0].id, 'network unreachable', now);
  const entries = await listOutboxEntries();
  const failedEntry = entries.find((entry) => entry.id === 'record:BAB-P3-001');
  assert(failedEntry?.attempts === 1, 'Failure increments the attempt counter');
  assert(failedEntry?.nextAttemptAt === now + OUTBOX_BACKOFF_BASE_MS, 'Failure schedules the 30s backoff');
  assert((await takeDueOutboxEntries(now + OUTBOX_BACKOFF_BASE_MS - 1)).every((entry) => entry.id !== 'record:BAB-P3-001'),
    'Backed-off entry is not due before its backoff elapses');
  assert((await takeDueOutboxEntries(now + OUTBOX_BACKOFF_BASE_MS)).some((entry) => entry.id === 'record:BAB-P3-001'),
    'Backed-off entry becomes due after the backoff');
  // Idempotent re-enqueue: payload refreshed, attempt history preserved.
  await enqueueOutboxEntry({ kind: 'record', payloadKey: 'BAB-P3-001', payload: { Child_ID: 'BAB-P3-001', v: 2 }, now: now + 1 });
  const afterRequeue = (await listOutboxEntries()).find((entry) => entry.id === 'record:BAB-P3-001');
  assert((afterRequeue?.payload as { v?: number }).v === 2, 'Re-enqueue replaces the payload in place');
  assert(afterRequeue?.attempts === 1, 'Re-enqueue preserves the backoff history (no retry-loop reset)');
  assert(await outboxPendingCount() === 3, 'Re-enqueue never duplicates the entry');
  await markOutboxSucceeded('sus:SUS-P3-001');
  assert(await outboxPendingCount() === 2, 'Success removes the entry from the queue');
  await clearOutbox();
  assert(await outboxPendingCount() === 0, 'clearOutbox empties the queue');
  const outboxSource = read('src/utils/syncOutbox.ts');
  assert(!/localStorage\.(get|set|remove)Item/.test(outboxSource), 'Outbox storage never touches localStorage (no Child_Name leak path)');

  console.log('\n=== Phase 3 v6.4: source-level sync wiring ===');
  const clientSource = read('src/utils/supabaseClient.ts');
  assert(clientSource.includes("from './syncOutbox'"), 'supabaseClient drains the shared outbox module');
  assert(clientSource.includes('flushSyncOutbox') && clientSource.includes('enqueueRecordSync'), 'supabaseClient exposes the outbox flush/enqueue API');
  assert(clientSource.includes("rpc('get_phcc_blinded_roster'") && clientSource.includes("rpc('submit_phcc_verification'"),
    'supabaseClient wraps both blinded RPCs');
  assert(clientSource.includes('normalizeClinicalRecordInvariants(mapped)'), 'Cloud reads re-apply the SQL-NULL invariants');
  const appSource = read('src/App.tsx');
  assert(appSource.includes('flushSyncOutbox'), 'App drains the outbox after sync and on reconnect');
  assert(appSource.includes('outboxPending'), 'App surfaces the outbox pending count');
  assert(read('src/components/CloudSettingsPanel.tsx').includes('سجل قيد الانتظار'), 'Cloud panel shows the calm «X سجل قيد الانتظار» indicator');
  assert(read('src/components/NurseSUSScale.tsx').includes('enqueueSusSync'), 'SUS evaluations queue into the outbox');
  assert(read('src/components/PHCCVerificationPage.tsx').includes('enqueuePhccVerificationSync'),
    'PHCC submissions queue into the outbox when the RPC push fails (Phase 4 path)');
  assert(read('src/components/AdminDashboard.tsx').includes('enqueueRecordSync'), 'Supervisor edits queue into the outbox on push failure');
}
