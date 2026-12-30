import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Download,
  Eye,
  Filter,
  ImageOff,
  Loader2,
  QrCode,
  RefreshCw,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';

import { QRScannerModal } from './QRScannerModal';
import { createSignedPhotoUrl, getSupabaseClient, upsertScreeningRecord } from '../utils/supabaseClient';

import type { StudentScreeningRecord } from '../types';
import { generateSPSS_CSV, generateLinkingMatchingCSV } from '../utils/acuityMath';
import { academicStatusToCode } from '../utils/spssExport';
import { useFeedback } from './FeedbackProvider';

interface AdminDashboardProps {
  /** Every row the current (admin) session is allowed to read. */
  records: StudentScreeningRecord[];
  /** True while the live pull from Supabase is in flight. */
  isLoading?: boolean;
  /** Re-pull the whole dataset from Supabase. */
  onRefresh?: () => Promise<void> | void;
}

type PhotoMap = Record<string, string | null>;

const URGENCY_LABELS: Record<string, string> = {
  MODEL_NO_FLAG: 'لا توجد إشارة',
  MODEL_REVIEW: 'مراجعة البروتوكول',
  MODEL_PRIORITY: 'أولوية مراجعة عاجلة',
  ROUTINE: 'متابعة روتينية',
  PHCC_2WEEKS: 'خلال أسبوعين',
  // Legacy pre-v6.4 records only — the 48-hour promise wording is retired.
  URGENT_48H: 'أولوية عاجلة (سجل قديم)',
};

/** Referral urgency that counts as "urgent" for the KPI strip. */
const isUrgent = (record: StudentScreeningRecord): boolean =>
  record.Referral_Urgency === 'URGENT_48H' ||
  record.Referral_Urgency === 'MODEL_PRIORITY';

/**
 * Protocol v5.2 reference-standard code set:
 * 0 = Negative, 1 = Positive, 2 = Indeterminate, 8 = N/A, 9 = Not verified.
 */
const REFERENCE_CODES: [string, string][] = [
  ['0', 'سالب'],
  ['1', 'موجب'],
  ['2', 'غير حاسم'],
  ['8', 'لا ينطبق'],
  ['9', 'غير موثق'],
];

/**
 * Protocol v6.4 Visit-2 code sets (AGENTS.md Law 6).
 */
const V64_ATTENDANCE_CODES: [string, string][] = [
  ['0', 'لم يُحال'],
  ['1', 'حضر'],
  ['2', 'رفض الحضور'],
  ['3', 'تعذر الاتصال'],
  ['4', 'قيد الانتظار'],
  ['5', 'فقد حقيقي'],
];
const V64_TRANSFER_DROPOUT_CODES: [string, string][] = [
  ['0', 'منتظم'],
  ['1', 'منقول'],
  ['2', 'منسحب'],
];
const V64_ACADEMIC_STATUS_CODES: [string, string][] = [
  ['0', 'منتظم'],
  ['1', 'راسب / مكرر'],
  ['2', 'منقطع'],
];

/**
 * Live supervisor dashboard.
 *
 * Everything shown here is scoped by PostgreSQL RLS: an admin session reads
 * every row, an examiner session only its own. Eye images are resolved
 * through short-lived signed URLs because the `screening-photos` bucket is
 * private (IRB).
 */
export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  records,
  isLoading = false,
  onRefresh,
}) => {
  const { notify } = useFeedback();
  const [searchTerm, setSearchTerm] = useState('');
  const [schoolFilter, setSchoolFilter] = useState('ALL');
  const [examinerFilter, setExaminerFilter] = useState('ALL');
  const [urgencyFilter, setUrgencyFilter] = useState('ALL');
  const [photoUrls, setPhotoUrls] = useState<PhotoMap>({});
  const [previewPath, setPreviewPath] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<'dashboard' | 'gold'>('dashboard');
  const [goldSearch, setGoldSearch] = useState('');
  const [goldSchoolFilter, setGoldSchoolFilter] = useState('ALL');
  const [goldPendingOnly, setGoldPendingOnly] = useState(false);
  const [selectedGoldRecord, setSelectedGoldRecord] = useState<StudentScreeningRecord | null>(null);
  const [isQRScannerOpen, setIsQRScannerOpen] = useState(false);
  const [goldRevealed, setGoldRevealed] = useState(false);
  const [goldForm, setGoldForm] = useState({
    Gold_Standard_Confirmed: '99' as '0' | '1' | '99',
    Gold_Standard_Method: '',
    Gold_Standard_Criteria: '',
    Gold_Standard_Examiner_ID: '',
    Gold_Standard_Date: new Date().toISOString().slice(0,10),
    FollowUp_Status: '0' as '0' | '1' | '2',
    Spectacles_Prescribed_Fitted: '0' as '0' | '1' | '2',
    // --- Protocol v5.2 reference-standard domains (0/1/2/8/9) ---
    Ref_Specialist_ID: '',
    Ref_Target_Acuity_Refractive: '9',
    Ref_Target_Strabismus: '9',
    Ref_Target_Ptosis: '9',
    Ref_Target_External_Eye: '9',
    // --- Protocol v5.2 granular Visit-2 follow-up ---
    FollowUp_Attendance_Status: '',
    FollowUp_Provider_Type: '0',
    FollowUp_Diagnostic_Done: '0',
    FollowUp_Transfer_Dropout_Flag: '0',
    FollowUp_Phone_Attempts: '0',
    Tier2_Cycloplegic_Done: '0',
    Spectacles_Prescribed: '0',
    Spectacles_Dispensed_Source: '0',
    Days_to_Dispensing: '',
    Academic_Status_Note: '',
  });

  // Pull the cloud dataset every time the supervisor opens the dashboard, so
  // records synced by examiner devices appear without a manual refresh.
  useEffect(() => {
    if (onRefresh) void onRefresh();
  }, []);

  const schools = useMemo(
    () => Array.from(new Set(records.map((r) => (r.School_Name ?? '').trim()).filter(Boolean))).sort(),
    [records],
  );
  const examiners = useMemo(
    () => Array.from(new Set(records.map((r) => (r.Examiner_Full_Name || r.Examiner_ID || '').trim()).filter(Boolean))).sort(),
    [records],
  );

  const filtered = useMemo(
    () =>
      records.filter((r) => {
        const needle = searchTerm.trim().toLowerCase();
        const matchSearch =
          !needle ||
          (r.Child_ID ?? '').toLowerCase().includes(needle) ||
          (r.Child_Name ?? '').toLowerCase().includes(needle) ||
          (r.School_Name ?? '').toLowerCase().includes(needle) ||
          (r.Examiner_ID ?? '').toLowerCase().includes(needle) ||
          (r.Examiner_Full_Name ?? '').toLowerCase().includes(needle);
        const matchSchool = schoolFilter === 'ALL' || (r.School_Name ?? '') === schoolFilter;
        const examinerLabel = (r.Examiner_Full_Name || r.Examiner_ID || '').trim();
        const matchExaminer = examinerFilter === 'ALL' || examinerLabel === examinerFilter;
        const matchUrgency =
          urgencyFilter === 'ALL' ||
          (urgencyFilter === 'REFERRED'
            ? r.Final_Triage_Referral === 1
            : r.Referral_Urgency === urgencyFilter);
        return matchSearch && matchSchool && matchExaminer && matchUrgency;
      }),
    [records, searchTerm, schoolFilter, examinerFilter, urgencyFilter],
  );

  const totalStudents = records.length;
  const examinerCount = new Set(
    records.map((r) => (r.Examiner_Full_Name || r.Examiner_ID || '').trim()).filter(Boolean),
  ).size;
  const urgentCount = records.filter(isUrgent).length;

  const goldFiltered = useMemo(() => {
    const needle = goldSearch.trim().toLowerCase();
    return records.filter((r) => {
      const matchSearch = !needle ||
        (r.Child_ID ?? '').toLowerCase().includes(needle) ||
        (r.Child_Name ?? '').toLowerCase().includes(needle);
      const matchSchool = goldSchoolFilter === 'ALL' || (r.School_Name ?? '') === goldSchoolFilter;
      const pending = r.Gold_Standard_Confirmed === undefined || r.Gold_Standard_Confirmed === null || r.Gold_Standard_Confirmed === 99;
      const matchPending = !goldPendingOnly || pending;
      return matchSearch && matchSchool && matchPending;
    });
  }, [records, goldSearch, goldSchoolFilter, goldPendingOnly]);

  /**
   * Resolve the private-bucket image paths into short-lived signed URLs.
   * Only the rows currently visible in the table are resolved, so opening the
   * dashboard never issues hundreds of storage requests.
   */
  useEffect(() => {
    let cancelled = false;
    const paths = filtered
      .map((r) => (r.Eye_Photo_URL ?? '').trim())
      .filter((value) => value && !value.startsWith('data:') && !value.startsWith('http'));
    if (paths.length === 0) {
      setPhotoUrls({});
      return;
    }

    const resolve = async () => {
      const next: PhotoMap = {};
      for (const path of paths) {
        if (cancelled) return;
        next[path] = await createSignedPhotoUrl(path, 3600);
      }
      if (!cancelled) setPhotoUrls(next);
    };

    void resolve().catch(() => {
      if (!cancelled) setPhotoUrls({});
    });
    return () => {
      cancelled = true;
    };
  }, [filtered]);

  const photoSrcFor = (record: StudentScreeningRecord): string | null => {
    const value = (record.Eye_Photo_URL ?? '').trim();
    if (!value) return null;
    if (value.startsWith('data:')) return value;
    if (value.startsWith('http')) return value;
    return photoUrls[value] ?? null;
  };

  const handleExport = (subset: StudentScreeningRecord[], label: string, includeChildName = false) => {
    if (subset.length === 0) {
      notify('لا توجد سجلات لتصديرها.', 'info');
      return;
    }
    const csv = generateSPSS_CSV(subset, { includeChildName });
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `AlBasar_${label}_${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify(`تم تصدير ${subset.length} سجل إلى ملف CSV (UTF-8 BOM).`, 'success');
  };

  /**
   * PHCC linking sheet: identical 79 protocol columns plus `Child_Name`
   * (80 columns). For blinded clinic/school matching only — never for the
   * SPSS analysis pipeline.
   */
  const handleExportLinking = (subset: StudentScreeningRecord[]) => {
    handleExport(subset, 'PHCC_Linking', true);
  };

  /** Phase 4: `albasar_sus_examiner.csv` (12 official variables, UTF-8 BOM). */
  const handleExportSusExaminer = async () => {
    try {
      const { generateSUS_Examiner_CSV } = await import('../utils/spssExport');
      const { loadLocalSusEvaluations } = await import('./NurseSUSScale');
      const evaluations = loadLocalSusEvaluations();
      if (evaluations.length === 0) {
        notify('لا توجد تقييمات SUS لتصديرها.', 'info');
        return;
      }
      const blob = new Blob([generateSUS_Examiner_CSV(evaluations)], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `albasar_sus_examiner_${new Date().toISOString().slice(0, 10)}.csv`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      notify('بدأ تنزيل albasar_sus_examiner.csv (12 متغيراً).', 'success');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'تعذر تصدير SUS.', 'error');
    }
  };

  /** Phase 4: `albasar_specialist_qa.csv` (10% blinded duplicates, 9 columns). */
  const handleExportQa = async () => {
    try {
      const { generateSpecialistQA_CSV } = await import('../utils/spssExport');
      const { fetchSpecialistQaDuplicates } = await import('../utils/supabaseClient');
      const duplicates = await fetchSpecialistQaDuplicates();
      if (duplicates.length === 0) {
        notify('لا توجد فحوص QA مكررة.', 'info');
        return;
      }
      const blob = new Blob([generateSpecialistQA_CSV(duplicates)], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `albasar_specialist_qa_${new Date().toISOString().slice(0, 10)}.csv`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      notify('بدأ تنزيل albasar_specialist_qa.csv (9 أعمدة).', 'success');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'تعذر تصدير QA.', 'error');
    }
  };

  const handleSelectGoldRecord = (record: StudentScreeningRecord) => {
    setSelectedGoldRecord(record);
    setGoldRevealed(false);
    setGoldForm({
      Gold_Standard_Confirmed: (record.Gold_Standard_Confirmed ?? 99).toString() as '0' | '1' | '99',
      Gold_Standard_Method: record.Gold_Standard_Method ?? '',
      Gold_Standard_Criteria: record.Gold_Standard_Criteria ?? '',
      Gold_Standard_Examiner_ID: record.Gold_Standard_Examiner_ID ?? '',
      Gold_Standard_Date: record.Gold_Standard_Date ?? new Date().toISOString().slice(0,10),
      FollowUp_Status: (record.FollowUp_Status ?? 0).toString() as '0' | '1' | '2',
      Spectacles_Prescribed_Fitted: (record.Spectacles_Prescribed_Fitted ?? 0).toString() as '0' | '1' | '2',
      Ref_Specialist_ID: record.Ref_Specialist_ID ?? '',
      Ref_Target_Acuity_Refractive: (record.Ref_Target_Acuity_Refractive ?? 9).toString(),
      Ref_Target_Strabismus: (record.Ref_Target_Strabismus ?? 9).toString(),
      Ref_Target_Ptosis: (record.Ref_Target_Ptosis ?? 9).toString(),
      Ref_Target_External_Eye: (record.Ref_Target_External_Eye ?? 9).toString(),
      // Protocol v6.4 domains: attendance 0..5, transfer/dropout 0..2, academic 0..2.
      FollowUp_Attendance_Status: academicStatusToCode(record.FollowUp_Attendance_Status) === null
        ? ''
        : String(academicStatusToCode(record.FollowUp_Attendance_Status)),
      FollowUp_Provider_Type: (record.FollowUp_Provider_Type ?? 0).toString(),
      FollowUp_Diagnostic_Done: (record.FollowUp_Diagnostic_Done ?? 0).toString(),
      FollowUp_Transfer_Dropout_Flag: (record.FollowUp_Transfer_Dropout_Flag ?? 0).toString(),
      FollowUp_Phone_Attempts: (record.FollowUp_Phone_Attempts ?? 0).toString(),
      Tier2_Cycloplegic_Done: (record.Tier2_Cycloplegic_Done ?? 0).toString(),
      Spectacles_Prescribed: (record.Spectacles_Prescribed ?? 0).toString(),
      Spectacles_Dispensed_Source: (record.Spectacles_Dispensed_Source ?? 0).toString(),
      Days_to_Dispensing: record.Days_to_Dispensing === null || record.Days_to_Dispensing === undefined
        ? ''
        : String(record.Days_to_Dispensing),
      Academic_Status_Note: academicStatusToCode(record.Academic_Status_Note) === null
        ? ''
        : String(academicStatusToCode(record.Academic_Status_Note)),
    });
  };

  const handleGoldQRScanSuccess = (data: any, rawText: string) => {
    const childId = data.childId || rawText;
    const found = records.find(r => (r.Child_ID ?? '').toLowerCase() === String(childId).toLowerCase());
    if (found) {
      setGoldSearch(childId);
      handleSelectGoldRecord(found);
      notify('تم العثور على التلميذ عبر QR.', 'success');
    } else {
      notify('لم يتم العثور على سجل بهذا الكود.', 'error');
    }
  };

  const handleGoldSave = async () => {
    if (!selectedGoldRecord) return;
    const updated: StudentScreeningRecord = {
      ...selectedGoldRecord,
      Gold_Standard_Confirmed: Number(goldForm.Gold_Standard_Confirmed),
      Gold_Standard_Method: goldForm.Gold_Standard_Method,
      Gold_Standard_Criteria: goldForm.Gold_Standard_Criteria,
      Gold_Standard_Examiner_ID: goldForm.Gold_Standard_Examiner_ID,
      Gold_Standard_Date: goldForm.Gold_Standard_Date,
      Gold_Standard_Masked: goldRevealed ? 'NO' : 'YES',
      FollowUp_Status: Number(goldForm.FollowUp_Status),
      Spectacles_Prescribed_Fitted: Number(goldForm.Spectacles_Prescribed_Fitted),
      Ref_Specialist_ID: goldForm.Ref_Specialist_ID.trim(),
      Ref_Target_Acuity_Refractive: Number(goldForm.Ref_Target_Acuity_Refractive),
      Ref_Target_Strabismus: Number(goldForm.Ref_Target_Strabismus),
      Ref_Target_Ptosis: Number(goldForm.Ref_Target_Ptosis),
      Ref_Target_External_Eye: Number(goldForm.Ref_Target_External_Eye),
      FollowUp_Attendance_Status: goldForm.FollowUp_Attendance_Status === ''
        ? undefined
        : Number(goldForm.FollowUp_Attendance_Status),
      FollowUp_Provider_Type: Number(goldForm.FollowUp_Provider_Type),
      FollowUp_Diagnostic_Done: Number(goldForm.FollowUp_Diagnostic_Done),
      FollowUp_Transfer_Dropout_Flag: Number(goldForm.FollowUp_Transfer_Dropout_Flag),
      FollowUp_Phone_Attempts: Number(goldForm.FollowUp_Phone_Attempts),
      Tier2_Cycloplegic_Done: Number(goldForm.Tier2_Cycloplegic_Done),
      Spectacles_Prescribed: Number(goldForm.Spectacles_Prescribed),
      Spectacles_Dispensed_Source: Number(goldForm.Spectacles_Dispensed_Source),
      Days_to_Dispensing: goldForm.Days_to_Dispensing.trim() === ''
        ? null
        : Number(goldForm.Days_to_Dispensing),
      Academic_Status_Note: goldForm.Academic_Status_Note === ''
        ? undefined
        : Number(goldForm.Academic_Status_Note),
    };
    try {
      await upsertScreeningRecord(updated, selectedGoldRecord.Owner_ID);
      notify('تم حفظ بيانات المعيار الذهبي وال متابعة الزيارة الثانية بنجاح.', 'success');
      setSelectedGoldRecord(updated);
      if (onRefresh) await onRefresh();
    } catch (err: any) {
      // Phase 3: queue the failed push in the IndexedDB outbox (backoff retry)
      // so the supervisor edit is never lost to a transient network error.
      try {
        const { enqueueRecordSync } = await import('../utils/supabaseClient');
        await enqueueRecordSync(updated, selectedGoldRecord.Owner_ID);
        notify('أُضيف التعديل إلى صندوق المزامنة المؤجل — ستتم المزامنة تلقائياً.', 'info');
      } catch {
        notify(err?.message ?? 'تعذر الحفظ.', 'error');
      }
    }
  };

  const handleDeleteDiagRecords = async () => {
    if (!confirm('هل أنت متأكد من حذف جميع السجلات الاختبارية DIAG-*؟ لا يمكن التراجع عن هذا الإجراء.')) return;
    try {
      const client = getSupabaseClient();
      if (!client) throw new Error('Supabase غير متصل.');
      const { error } = await client.from('student_screening_records').delete().like('child_id', 'DIAG-%');
      if (error) throw error;
      notify('تم حذف السجلات الاختبارية.', 'success');
      if (onRefresh) await onRefresh();
    } catch (err: any) {
      notify(err?.message ?? 'تعذر الحذف.', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
        <button
          type="button"
          onClick={() => setActiveTab('dashboard')}
          className={`rounded-xl px-4 py-2 text-xs font-bold transition ${activeTab === 'dashboard' ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}
        >
          📊 لوحة المتابعة
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('gold')}
          className={`rounded-xl px-4 py-2 text-xs font-bold transition ${activeTab === 'gold' ? 'bg-teal-700 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}
        >
          🩺 المعيار الذهبي والمتابعة (مُعمّى)
        </button>
        <button
          type="button"
          onClick={handleDeleteDiagRecords}
          className="mr-auto inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100"
          title="حذف السجلات الاختبارية DIAG-*"
        >
          <Trash2 size={14} aria-hidden="true" />
          حذف سجلات الاختبار
        </button>
      </div>

      {activeTab === 'dashboard' && (
        <>
      {/* ---- KPI strip ---- */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-2xl border border-blue-200 bg-blue-50/70 p-4">
          <div className="flex items-center gap-2 text-xs font-bold text-blue-800">
            <Users size={15} aria-hidden="true" />
            إجمالي التلاميذ
          </div>
          <div className="mt-1 text-3xl font-black font-mono text-blue-950">{totalStudents}</div>
        </div>
        <div className="rounded-2xl border border-teal-200 bg-teal-50/70 p-4">
          <div className="flex items-center gap-2 text-xs font-bold text-teal-800">
            <BarChart3 size={15} aria-hidden="true" />
            عدد الفاحصين
          </div>
          <div className="mt-1 text-3xl font-black font-mono text-teal-950">{examinerCount}</div>
        </div>
        <div className="rounded-2xl border border-rose-200 bg-rose-50/70 p-4">
          <div className="flex items-center gap-2 text-xs font-bold text-rose-800">
            <AlertTriangle size={15} aria-hidden="true" />
            الإحالات العاجلة
          </div>
          <div className="mt-1 text-3xl font-black font-mono text-rose-950">{urgentCount}</div>
        </div>
      </div>

      {/* ---- Toolbar ---- */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative w-full sm:w-64">
          <Search size={16} className="w-4 h-4 text-slate-400 absolute right-3 top-2.5" aria-hidden="true" />
          <input
            type="search"
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
            placeholder="بحث بالاسم أو الكود أو المدرسة أو الفاحص…"
            aria-label="بحث في السجلات"
            className="w-full text-xs pr-9 pl-3 py-2 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Filter size={16} className="w-4 h-4 text-slate-400" aria-hidden="true" />
          <select
            value={schoolFilter}
            onChange={(event) => setSchoolFilter(event.target.value)}
            aria-label="تصفية حسب المدرسة"
            className="text-xs px-3 py-2 border border-slate-300 rounded-xl bg-white focus:outline-none"
          >
            <option value="ALL">كل المدارس</option>
            {schools.map((school) => (
              <option key={school} value={school}>{school}</option>
            ))}
          </select>
          <select
            value={examinerFilter}
            onChange={(event) => setExaminerFilter(event.target.value)}
            aria-label="تصفية حسب الفاحص"
            className="text-xs px-3 py-2 border border-slate-300 rounded-xl bg-white focus:outline-none"
          >
            <option value="ALL">كل الفاحصين</option>
            {examiners.map((examiner) => (
              <option key={examiner} value={examiner}>{examiner}</option>
            ))}
          </select>
          <select
            value={urgencyFilter}
            onChange={(event) => setUrgencyFilter(event.target.value)}
            aria-label="تصفية حسب حالة الإحالة"
            className="text-xs px-3 py-2 border border-slate-300 rounded-xl bg-white focus:outline-none"
          >
            <option value="ALL">كل حالات الإحالة</option>
            <option value="REFERRED">مُحال فقط</option>
            {Object.entries(URGENCY_LABELS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void onRefresh?.()}
          disabled={isLoading}
          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-60 transition"
        >
          {isLoading ? <Loader2 size={14} className="spin" aria-hidden="true" /> : <RefreshCw size={14} aria-hidden="true" />}
          {isLoading ? 'جارٍ السحب…' : 'تحديث البيانات الحية'}
        </button>
        <button
          type="button"
          onClick={() => handleExport(filtered, 'Filtered')}
          className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2 text-xs font-bold text-white hover:bg-blue-800 transition"
          title="ملف SPSS التحليلي: 79 عموداً بدون أسماء (متوافق مع IRB)"
        >
          <Download size={14} aria-hidden="true" />
          تصدير SPSS (بدون أسماء)
        </button>
        <button
          type="button"
          onClick={() => handleExportLinking(filtered)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2 text-xs font-bold text-amber-900 hover:bg-amber-100 transition"
          title="كشف مطابقة المركز: 80 عموداً تشمل اسم الطالب (للمطابقة فقط)"
        >
          <Download size={14} aria-hidden="true" />
          كشف مطابقة المركز (بالأسماء)
        </button>
        <button
          type="button"
          onClick={() => handleExport(records, 'AllRecords')}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 transition"
        >
          <Download size={14} aria-hidden="true" />
          تصدير كل السجلات (CSV)
        </button>
        <button
          type="button"
          onClick={() => void handleExportSusExaminer()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-teal-300 bg-teal-50 px-4 py-2 text-xs font-bold text-teal-900 hover:bg-teal-100 transition"
          title="albasar_sus_examiner.csv — 12 متغيراً رسمياً (UTF-8 BOM)"
        >
          <Download size={14} aria-hidden="true" />
          SUS الفاحصين (12)
        </button>
        <button
          type="button"
          onClick={() => void handleExportQa()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-violet-300 bg-violet-50 px-4 py-2 text-xs font-bold text-violet-900 hover:bg-violet-100 transition"
          title="albasar_specialist_qa.csv — فحص الـ10% المكرر المعمّى (9 أعمدة)"
        >
          <Download size={14} aria-hidden="true" />
          QA المكرر (9)
        </button>
      </div>

      {/* ---- Records table ---- */}
      <div className="rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
        <div className="overflow-x-auto max-h-[60vh]">
          <table className="w-full text-xs text-center border-collapse">
            <thead className="bg-slate-100 text-slate-700 sticky top-0 z-10 border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-3 font-bold">كود التلميذ</th>
                <th className="py-2.5 px-3 font-bold">اسم الطالب</th>
                <th className="py-2.5 px-3 font-bold">المدرسة</th>
                <th className="py-2.5 px-3 font-bold">الفاحص</th>
                <th className="py-2.5 px-3 font-bold">حالة الإحالة</th>
                <th className="py-2.5 px-3 font-bold">صورة العين</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400 font-sans">
                    {records.length === 0
                      ? 'لا توجد سجلات في السحابة بعد. ابدأ الفحص ثم اضغط «تحديث البيانات الحية».'
                      : 'لا توجد سجلات مطابقة للمرشحات الحالية.'}
                  </td>
                </tr>
              ) : (
                filtered.map((record) => {
                  const src = photoSrcFor(record);
                  return (
                    <tr key={record.Child_ID} className="hover:bg-blue-50/40 transition">
                      <td className="py-2 px-3 font-bold font-mono text-blue-900">{record.Child_ID}</td>
                      <td className="py-2 px-3 font-sans">{record.Child_Name || '—'}</td>
                      <td className="py-2 px-3 font-sans">{record.School_Name || '—'}</td>
                      <td className="py-2 px-3 font-sans">
                        {record.Examiner_Full_Name || record.Examiner_ID || '—'}
                      </td>
                      <td className="py-2 px-3 font-sans">
                        <span
                          className={`inline-block rounded px-2 py-0.5 text-[10px] font-bold ${
                            isUrgent(record)
                              ? 'bg-rose-100 text-rose-800'
                              : record.Final_Triage_Referral === 1
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {record.Final_Triage_Referral === 1
                            ? (URGENCY_LABELS[record.Referral_Urgency] ?? record.Referral_Urgency)
                            : 'لا توجد إحالة'}
                        </span>
                      </td>
                      <td className="py-2 px-3">
                        {src ? (
                          <button
                            type="button"
                            onClick={() => setPreviewPath(record.Eye_Photo_URL ?? null)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-[10px] font-bold text-slate-700 hover:bg-slate-50"
                            title="عرض صورة العين (رابط موقّع صالح ساعة)"
                          >
                            <Eye size={13} aria-hidden="true" />
                            معاينة
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[10px] text-slate-400">
                            <ImageOff size={13} aria-hidden="true" />
                            غير متاحة
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <p className="text-[11px] text-slate-500">
        المعروض {filtered.length} من {totalStudents} سجل. ملف CSV مُرمّز بـ UTF-8 (BOM) وجاهز للاستيراد في SPSS.
        صور العيون تُعرض عبر روابط موقّعة صالحة لمدة ساعة واحدة، والحاوية خاصة بالكامل.
      </p>

      {/* ---- Signed-image preview ---- */}
      {previewPath && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/80 p-4"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setPreviewPath(null);
          }}
        >
          <div className="w-full max-w-lg rounded-2xl bg-white p-4 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">صورة العين</h3>
              <button
                type="button"
                onClick={() => setPreviewPath(null)}
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
                aria-label="إغلاق المعاينة"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            {(() => {
              const record = filtered.find((r) => (r.Eye_Photo_URL ?? '') === previewPath);
              const src = record ? photoSrcFor(record) : photoUrls[previewPath] ?? null;
              return src ? (
                <img
                  src={src}
                  alt={`صورة عين التلميذ ${record?.Child_ID ?? ''}`}
                  className="max-h-[65vh] w-full rounded-xl object-contain"
                />
              ) : (
                <p className="py-6 text-center text-xs text-slate-500">
                  تعذّر إنشاء رابط موقّع لهذه الصورة.
                </p>
              );
            })()}
          </div>
        </div>
      )}
        </>
      )}

      {activeTab === 'gold' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <h3 className="text-sm font-black text-slate-900">🩺 المعيار الذهبي والمتابعة (مُعمّى)</h3>
            <p className="mt-1 text-[11px] text-slate-500">
              سجّل نتيجة الفحص المرجعي مباشرة في نفس سجل التلميذ. الحقول السريرية للفحص الميداني مخفية تلقائياً للحفاظ على التعمية.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <div className="relative min-w-[180px] flex-1">
                <Search size={16} className="absolute right-3 top-2.5 text-slate-400" aria-hidden="true" />
                <input
                  type="search"
                  value={goldSearch}
                  onChange={(e) => setGoldSearch(e.target.value)}
                  placeholder="ابحث بكود التلميذ…"
                  className="w-full rounded-xl border border-slate-300 py-2 pr-9 pl-3 text-xs focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
              </div>
              <select
                value={goldSchoolFilter}
                onChange={(e) => setGoldSchoolFilter(e.target.value)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
              >
                <option value="ALL">كل المدارس</option>
                {schools.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              <label className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700">
                <input
                  type="checkbox"
                  checked={goldPendingOnly}
                  onChange={(e) => setGoldPendingOnly(e.target.checked)}
                />
                بانتظار المعيار فقط
              </label>
              <button
                type="button"
                onClick={() => setIsQRScannerOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3 py-2 text-xs font-bold text-white hover:bg-teal-800"
              >
                <QrCode size={15} aria-hidden="true" />
                مسح QR
              </button>
            </div>
          </div>

          {!selectedGoldRecord ? (
            <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="border-b border-slate-100 px-4 py-3 text-xs font-bold text-slate-700">
                {goldFiltered.length} سجل مطابق
              </div>
              <div className="max-h-[55vh] divide-y divide-slate-100 overflow-y-auto">
                {goldFiltered.length === 0 ? (
                  <p className="p-6 text-center text-xs text-slate-400">لا توجد سجلات مطابقة. عدّل البحث أو ألغِ فلتر الانتظار.</p>
                ) : (
                  goldFiltered.map((r) => {
                    const pending = r.Gold_Standard_Confirmed === undefined || r.Gold_Standard_Confirmed === null || r.Gold_Standard_Confirmed === 99;
                    return (
                      <button
                        key={r.Child_ID}
                        type="button"
                        onClick={() => handleSelectGoldRecord(r)}
                        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-right hover:bg-teal-50/50"
                      >
                        <span className="font-mono text-xs font-bold text-teal-900">{r.Child_ID}</span>
                        <span className="flex-1 truncate text-[11px] text-slate-500">{r.Child_Name || r.School_Name || '—'}</span>
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${pending ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'}`}>
                          {pending ? 'بانتظار المعيار' : 'مكتمل'}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h4 className="text-sm font-black text-slate-900">
                    {selectedGoldRecord.Child_Name || 'بدون اسم'}
                    <span className="mr-2 font-mono text-xs font-bold text-slate-500">{selectedGoldRecord.Child_ID}</span>
                  </h4>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {selectedGoldRecord.School_Name || '—'} · الصف {selectedGoldRecord.Grade_Level ?? '—'} · العمر {selectedGoldRecord.Age_Years ?? '—'} · {selectedGoldRecord.Gender || '—'} · نظارة: {selectedGoldRecord.Wears_Glasses ? 'نعم' : 'لا'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => { setSelectedGoldRecord(null); setGoldRevealed(false); }}
                  className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
                  aria-label="إغلاق نموذج المعيار الذهبي"
                >
                  <X size={18} aria-hidden="true" />
                </button>
              </div>

              <div className={`mt-3 rounded-xl border p-3 ${goldRevealed ? 'border-amber-300 bg-amber-50' : 'border-slate-300 bg-slate-100'}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[11px] font-bold text-slate-700">
                    {goldRevealed ? '🔓 نتيجة الفحص الميداني مكشوفة لهذا السجل — سيُسجّل Gold_Standard_Masked = NO' : '🔒 الحقول السريرية مخفية للحفاظ على التعمية العلمية (Masked)'}
                  </p>
                  <button
                    type="button"
                    onClick={() => setGoldRevealed((v) => !v)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-50"
                  >
                    {goldRevealed ? 'إعادة الإخفاء' : 'كشف نتيجة الفحص الميداني'}
                  </button>
                </div>
                {goldRevealed ? (
                  <div className="mt-3 grid grid-cols-2 gap-2 text-[11px] text-slate-700 sm:grid-cols-4">
                    <div><span className="block text-slate-400">Paper OD/OS</span>{selectedGoldRecord.Paper_Snellen_OD || '—'} / {selectedGoldRecord.Paper_Snellen_OS || '—'}</div>
                    <div><span className="block text-slate-400">Smart OD/OS</span>{selectedGoldRecord.Smart_Snellen_OD || '—'} / {selectedGoldRecord.Smart_Snellen_OS || '—'}</div>
                    <div><span className="block text-slate-400">Hirschberg</span>{selectedGoldRecord.Hirschberg_Asym_mm ?? '—'} mm</div>
                    <div><span className="block text-slate-400">MRD1</span>{selectedGoldRecord.MRD1_Min_mm ?? '—'} mm</div>
                    <div className="col-span-2 sm:col-span-4"><span className="block text-slate-400">Final triage referral</span>{selectedGoldRecord.Final_Triage_Referral === 1 ? 'مُحال' : 'غير مُحال'} · {selectedGoldRecord.Referral_Urgency || '—'}</div>
                  </div>
                ) : (
                  <p className="mt-2 text-[10px] text-slate-500">لن تظهر أي قياسات بصرية أو إحالة إلا بعد الكشف الصريح.</p>
                )}
              </div>

              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <label className="block text-[11px] font-bold text-slate-700">
                  حالة المعيار الذهبي
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {[
                      ['0', '0 · سليم'],
                      ['1', '1 · مؤكد وجود خلل'],
                      ['99', '99 · بانتظار الفحص'],
                    ].map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setGoldForm((f) => ({ ...f, Gold_Standard_Confirmed: val as '0' | '1' | '99' }))}
                        className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-bold ${goldForm.Gold_Standard_Confirmed === val ? 'border-teal-600 bg-teal-50 text-teal-800' : 'border-slate-300 bg-white text-slate-600'}`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </label>

                <label className="block text-[11px] font-bold text-slate-700">
                  تاريخ الفحص المرجعي
                  <input
                    type="date"
                    value={goldForm.Gold_Standard_Date}
                    onChange={(e) => setGoldForm((f) => ({ ...f, Gold_Standard_Date: e.target.value }))}
                    className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                  />
                </label>

                <label className="block text-[11px] font-bold text-slate-700 sm:col-span-2">
                  طريقة الفحص المرجعي
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {['Cycloplegic Refraction', 'Autorefractometer + Retinoscopy', 'Cover Test + Slit-Lamp', 'Comprehensive Pediatric Ophth Exam'].map((method) => (
                      <button
                        key={method}
                        type="button"
                        onClick={() => setGoldForm((f) => ({ ...f, Gold_Standard_Method: method }))}
                        className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-bold ${goldForm.Gold_Standard_Method === method ? 'border-teal-600 bg-teal-50 text-teal-800' : 'border-slate-300 bg-white text-slate-600'}`}
                      >
                        {method}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    value={goldForm.Gold_Standard_Method}
                    onChange={(e) => setGoldForm((f) => ({ ...f, Gold_Standard_Method: e.target.value }))}
                    placeholder="أو اكتب طريقة أخرى…"
                    className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                  />
                </label>

                <label className="block text-[11px] font-bold text-slate-700 sm:col-span-2">
                  معيار التشخيص
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {['طبيعي', 'خطأ انكساري (قصر/طول/لابؤرية)', 'حول (Strabismus)', 'تدلي جفن (Ptosis)', 'غمش (Amblyopia)', 'آفة خارجية/قرنية'].map((criteria) => (
                      <button
                        key={criteria}
                        type="button"
                        onClick={() => setGoldForm((f) => ({ ...f, Gold_Standard_Criteria: criteria }))}
                        className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-bold ${goldForm.Gold_Standard_Criteria === criteria ? 'border-teal-600 bg-teal-50 text-teal-800' : 'border-slate-300 bg-white text-slate-600'}`}
                      >
                        {criteria}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    value={goldForm.Gold_Standard_Criteria}
                    onChange={(e) => setGoldForm((f) => ({ ...f, Gold_Standard_Criteria: e.target.value }))}
                    placeholder="أو اكتب معياراً آخر…"
                    className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                  />
                </label>

                <label className="block text-[11px] font-bold text-slate-700">
                  معرّف طبيب العيون المرجعي
                  <input
                    type="text"
                    value={goldForm.Gold_Standard_Examiner_ID}
                    onChange={(e) => setGoldForm((f) => ({ ...f, Gold_Standard_Examiner_ID: e.target.value }))}
                    placeholder="REF-OPH-001"
                    className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                  />
                </label>

                <label className="block text-[11px] font-bold text-slate-700">
                  حالة المتابعة
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {[['0', '0 · لم يراجع'], ['1', '1 · راجع المركز الصحي'], ['2', '2 · راجع طبيب عيون خاص']].map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setGoldForm((f) => ({ ...f, FollowUp_Status: val as '0' | '1' | '2' }))}
                        className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-bold ${goldForm.FollowUp_Status === val ? 'border-teal-600 bg-teal-50 text-teal-800' : 'border-slate-300 bg-white text-slate-600'}`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </label>

                <label className="block text-[11px] font-bold text-slate-700 sm:col-span-2">
                  النظارة
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {[['0', '0 · لا يحتاج'], ['1', '1 · وُصفت نظارة'], ['2', '2 · استلم وارتدى النظارة']].map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setGoldForm((f) => ({ ...f, Spectacles_Prescribed_Fitted: val as '0' | '1' | '2' }))}
                        className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-bold ${goldForm.Spectacles_Prescribed_Fitted === val ? 'border-teal-600 bg-teal-50 text-teal-800' : 'border-slate-300 bg-white text-slate-600'}`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </label>
              </div>

              {/* ---- Protocol v5.2: reference-standard domains ---- */}
              <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                <h4 className="mb-2 text-[11px] font-black text-slate-700">
                  مجالات المعيار المرجعي (Ref_Target)
                </h4>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block text-[11px] font-bold text-slate-700 sm:col-span-2">
                    معرّف طبيب العيون المرجعي
                    <input
                      type="text"
                      value={goldForm.Ref_Specialist_ID}
                      onChange={(e) => setGoldForm((f) => ({ ...f, Ref_Specialist_ID: e.target.value }))}
                      placeholder="REF-OPH-001"
                      className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                    />
                  </label>
                  {([
                    ['Ref_Target_Acuity_Refractive', 'الانكسار / الحدة'],
                    ['Ref_Target_Strabismus', 'الحول'],
                    ['Ref_Target_Ptosis', 'تدلي الجفن'],
                    ['Ref_Target_External_Eye', 'العين الخارجية'],
                  ] as const).map(([field, label]) => (
                    <label key={field} className="block text-[11px] font-bold text-slate-700">
                      {label}
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {REFERENCE_CODES.map(([val, codeLabel]) => (
                          <button
                            key={val}
                            type="button"
                            onClick={() => setGoldForm((f) => ({ ...f, [field]: val }))}
                            className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-bold ${goldForm[field] === val ? 'border-teal-600 bg-teal-50 text-teal-800' : 'border-slate-300 bg-white text-slate-600'}`}
                            aria-label={`${label}: ${codeLabel}`}
                          >
                            {val} · {codeLabel}
                          </button>
                        ))}
                      </div>
                    </label>
                  ))}
                </div>
              </div>

              {/* ---- Protocol v5.2: granular Visit-2 follow-up ---- */}
              <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                <h4 className="mb-2 text-[11px] font-black text-slate-700">
                  متابعة الزيارة الثانية (Visit 2)
                </h4>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block text-[11px] font-bold text-slate-700">
                    حضور المتابعة (0–5)
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {V64_ATTENDANCE_CODES.map(([val, codeLabel]) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => setGoldForm((f) => ({ ...f, FollowUp_Attendance_Status: val }))}
                          className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-bold ${goldForm.FollowUp_Attendance_Status === val ? 'border-teal-600 bg-teal-50 text-teal-800' : 'border-slate-300 bg-white text-slate-600'}`}
                          aria-label={`حضور المتابعة: ${codeLabel}`}
                        >
                          {val} · {codeLabel}
                        </button>
                      ))}
                    </div>
                  </label>

                  <label className="block text-[11px] font-bold text-slate-700">
                    مقدم الخدمة
                    <select
                      value={goldForm.FollowUp_Provider_Type}
                      onChange={(e) => setGoldForm((f) => ({ ...f, FollowUp_Provider_Type: e.target.value }))}
                      className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                    >
                      <option value="0">0 · لا مقدم</option>
                      <option value="1">1 · مركز صحي حكومي</option>
                      <option value="2">2 · طبيب عيون خاص</option>
                      <option value="3">3 · ممرض المدرسة</option>
                    </select>
                  </label>

                  <label className="block text-[11px] font-bold text-slate-700">
                    مصدر صرف النظارة (0–3)
                    <select
                      value={goldForm.Spectacles_Dispensed_Source}
                      onChange={(e) => setGoldForm((f) => ({ ...f, Spectacles_Dispensed_Source: e.target.value }))}
                      className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                    >
                      <option value="0">0 · لم تُصرف</option>
                      <option value="1">1 · ورشة النظارات الحكومية</option>
                      <option value="2">2 · قيد التصنيع (الورشة الحكومية)</option>
                      <option value="3">3 · حساب خاص</option>
                    </select>
                  </label>

                  <label className="block text-[11px] font-bold text-slate-700">
                    محاولات الاتصال (0–3)
                    <input
                      type="number"
                      min={0}
                      max={3}
                      inputMode="numeric"
                      value={goldForm.FollowUp_Phone_Attempts}
                      onChange={(e) => setGoldForm((f) => ({ ...f, FollowUp_Phone_Attempts: e.target.value }))}
                      className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                    />
                  </label>

                  <label className="block text-[11px] font-bold text-slate-700">
                    أيام صرف النظارة
                    <input
                      type="number"
                      min={0}
                      max={365}
                      inputMode="numeric"
                      value={goldForm.Days_to_Dispensing}
                      onChange={(e) => setGoldForm((f) => ({ ...f, Days_to_Dispensing: e.target.value }))}
                      placeholder="—"
                      className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                    />
                  </label>

                  <label className="block text-[11px] font-bold text-slate-700">
                    الحالة الدراسية (0–2)
                    <select
                      value={goldForm.Academic_Status_Note}
                      onChange={(e) => setGoldForm((f) => ({ ...f, Academic_Status_Note: e.target.value }))}
                      className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                    >
                      <option value="">— غير موثق —</option>
                      {V64_ACADEMIC_STATUS_CODES.map(([val, codeLabel]) => (
                        <option key={val} value={val}>{val} · {codeLabel}</option>
                      ))}
                    </select>
                  </label>

                  <label className="block text-[11px] font-bold text-slate-700 sm:col-span-2">
                    النقل / التسرب (0–2)
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {V64_TRANSFER_DROPOUT_CODES.map(([val, codeLabel]) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => setGoldForm((f) => ({ ...f, FollowUp_Transfer_Dropout_Flag: val }))}
                          className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-bold ${goldForm.FollowUp_Transfer_Dropout_Flag === val ? 'border-teal-600 bg-teal-50 text-teal-800' : 'border-slate-300 bg-white text-slate-600'}`}
                          aria-label={`النقل / التسرب: ${codeLabel}`}
                        >
                          {val} · {codeLabel}
                        </button>
                      ))}
                    </div>
                  </label>

                  {([
                    ['FollowUp_Diagnostic_Done', 'الفحص التشخيصي مُنجز'],
                    ['Tier2_Cycloplegic_Done', 'فحص سيكولوجيكي'],
                    ['Spectacles_Prescribed', 'وصفت نظارة'],
                  ] as const).map(([field, label]) => (
                    <label key={field} className="block text-[11px] font-bold text-slate-700">
                      {label}
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {[['0', 'لا'], ['1', 'نعم']].map(([val, codeLabel]) => (
                          <button
                            key={val}
                            type="button"
                            onClick={() => setGoldForm((f) => ({ ...f, [field]: val }))}
                            className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-bold ${goldForm[field] === val ? 'border-teal-600 bg-teal-50 text-teal-800' : 'border-slate-300 bg-white text-slate-600'}`}
                            aria-label={`${label}: ${codeLabel}`}
                          >
                            {codeLabel}
                          </button>
                        ))}
                      </div>
                    </label>
                  ))}
                </div>
              </div>

              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void handleGoldSave()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-bold text-white hover:bg-teal-800"
                >
                  <CheckCircle2 size={15} aria-hidden="true" />
                  ✅ حفظ نتيجة المعيار الذهبي ودمجها في السجل
                </button>
                <button
                  type="button"
                  onClick={() => { setSelectedGoldRecord(null); setGoldRevealed(false); }}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  رجوع للقائمة
                </button>
              </div>
            </div>
          )}

          <QRScannerModal
            isOpen={isQRScannerOpen}
            onClose={() => setIsQRScannerOpen(false)}
            onScanSuccess={(data, rawText) => {
              handleGoldQRScanSuccess(data, rawText);
              setIsQRScannerOpen(false);
            }}
          />
        </div>
      )}
    </div>
  );
};
