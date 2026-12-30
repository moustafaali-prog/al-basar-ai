import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Database,
  Download,
  Trash2,
  Search,
  Filter,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Users,
  Award,
  Activity,
  ShieldCheck,
  TrendingUp,
  FileCheck2,
  Upload,
  X,
  Save,
} from 'lucide-react';
import type { SpecialistQADuplicateRecord, StudentScreeningRecord, SUSEvaluationRecord } from '../types';
import { generateSPSS_CSV, generateLinkingMatchingCSV, calculateDiagnosticMetrics, hasDocumentedReference } from '../utils/acuityMath';
import { academicStatusToCode, generateSUS_Examiner_CSV, generateSpecialistQA_CSV } from '../utils/spssExport';
import { buildBiostatisticsReport } from '../utils/biostatisticsEngine';
import { analyzeRecordMerge, createRecordBackup, parseRecordBackup } from '../utils/recordMerge';
import { loadLocalSusEvaluations } from './NurseSUSScale';
import { useFeedback } from './FeedbackProvider';

/**
 * Protocol v5.2 reference-standard code set:
 * 0 = Negative, 1 = Positive, 2 = Indeterminate, 8 = N/A, 9 = Not verified.
 */
const V52_REFERENCE_CODES: [string, string][] = [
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

interface DatabaseProps {
  records: StudentScreeningRecord[];
  onUpdateRecord: (updated: StudentScreeningRecord) => void;
  onImportRecords: (incoming: StudentScreeningRecord[]) => void;
  onClearRecords: () => void;
  onPullLatest?: () => Promise<void>;
}

export const MasterDatabaseAndStatistics: React.FC<DatabaseProps> = ({
  records,
  onUpdateRecord,
  onImportRecords,
  onClearRecords,
  onPullLatest,
}) => {
  const { notify, confirmAction } = useFeedback();
  const importInputRef = useRef<HTMLInputElement>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterUrgency, setFilterUrgency] = useState<string>('ALL');
  const [filterSync, setFilterSync] = useState<'ALL' | 'pending' | 'synced'>('ALL');
  const [showMatrices, setShowMatrices] = useState(false);
  const [editingGoldRecord, setEditingGoldRecord] = useState<StudentScreeningRecord | null>(null);
  const [goldStatus, setGoldStatus] = useState<'99' | '1' | '0'>('99');
  const [goldMethod, setGoldMethod] = useState('');
  const [goldExaminer, setGoldExaminer] = useState('');
  const [goldDate, setGoldDate] = useState('');
  const [goldCriteria, setGoldCriteria] = useState('');
  const [goldMasked, setGoldMasked] = useState<'YES' | 'NO' | 'UNKNOWN'>('UNKNOWN');
  // Visit-2 audit fields (one-tap selectors)
  const [followUpStatus, setFollowUpStatus] = useState<'0' | '1' | '2' | '3'>('0');
  const [spectaclesFitted, setSpectaclesFitted] = useState<'0' | '1'>('0');

  /**
   * Protocol v5.2 audit controls (reference-standard domains + granular
   * Visit-2 follow-up). Kept in one object so the supervisor drawer stays a
   * single, compact form.
   */
  const [v52Form, setV52Form] = useState({
    Ref_Specialist_ID: '',
    Ref_Target_Acuity_Refractive: '9',
    Ref_Target_Strabismus: '9',
    Ref_Target_Ptosis: '9',
    Ref_Target_External_Eye: '9',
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

  // Filtered records
  const filtered = records.filter((r) => {
    const matchSearch =
      (r.Child_ID ?? '').toLowerCase().includes(searchTerm.toLowerCase()) ||
      (r.Child_Name ?? '').toLowerCase().includes(searchTerm.toLowerCase()) ||
      (r.School_Name ?? '').toLowerCase().includes(searchTerm.toLowerCase()) ||
      (r.Examiner_ID ?? '').toLowerCase().includes(searchTerm.toLowerCase());
    const matchUrgency =
      filterUrgency === 'ALL' || r.Referral_Urgency === filterUrgency;
    const matchSync =
      filterSync === 'ALL' || (r._syncStatus ?? 'pending') === filterSync;
    return matchSearch && matchUrgency && matchSync;
  });

  // Calculate live statistical & diagnostic indicators
  const metrics = calculateDiagnosticMetrics(records);
  const pendingSyncCount = records.filter((r) => (r._syncStatus ?? 'pending') === 'pending').length;

  /* ---------------- Phase 4: biostatistics engine inputs ---------------- */
  const localSus = useMemo(() => loadLocalSusEvaluations(), [records.length]);
  const [cloudSus, setCloudSus] = useState<SUSEvaluationRecord[]>([]);
  const [cloudQa, setCloudQa] = useState<SpecialistQADuplicateRecord[]>([]);

  // Optional cloud enrichment: when a cloud session exists, pull the SUS
  // evaluations and the 10% QA duplicates. Offline-first — failure is silent.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const ready = typeof window !== 'undefined'
          && Boolean(localStorage.getItem('albasar_cloud_auth_v1'));
        if (!ready) return;
        const { fetchSusEvaluations, fetchSpecialistQaDuplicates } = await import('../utils/supabaseClient');
        const [sus, qa] = await Promise.allSettled([fetchSusEvaluations(), fetchSpecialistQaDuplicates()]);
        if (cancelled) return;
        if (sus.status === 'fulfilled') setCloudSus(sus.value);
        if (qa.status === 'fulfilled') setCloudQa(qa.value);
      } catch {
        // Offline-first: the dashboard simply skips the cloud enrichment.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const mergedSus = useMemo(() => {
    const byId = new Map<string, SUSEvaluationRecord>();
    for (const evaluation of cloudSus) byId.set(evaluation.id, evaluation);
    for (const evaluation of localSus) if (!byId.has(evaluation.id)) byId.set(evaluation.id, evaluation);
    return Array.from(byId.values());
  }, [cloudSus, localSus]);

  const report = useMemo(
    () => buildBiostatisticsReport(records, { susEvaluations: mergedSus, qaDuplicates: cloudQa }),
    [records, mergedSus, cloudQa],
  );
  const pct = (value: number | null) => (value === null ? '—' : `${(value * 100).toFixed(1)}%`);
  const num2 = (value: number | null) => (value === null ? '—' : value.toFixed(2));
  const syncedCount = records.length - pendingSyncCount;
  const referredCount = records.filter((r) => r.Final_Triage_Referral === 1 || String(r.Final_Triage_Referral) === '1').length;
  const referralRate = metrics.totalN > 0 ? Math.round((referredCount / metrics.totalN) * 100) : 0;

  // WHO (2025) Table 1 M&E indicators (Visit-2 audit)
  const formatRate = (rate: number | null) => (rate === null ? 'N/A' : `${rate.toFixed(1)}%`);
  const screeningReferralRate = metrics.totalN > 0 ? (referredCount / metrics.totalN) * 100 : null;
  const phccAttended = records.filter((r) => r.FollowUp_Status === 1);
  const phccConfirmed = phccAttended.filter((r) => r.Gold_Standard_Confirmed === 1).length;
  const phccConfirmedRate = phccAttended.length > 0 ? (phccConfirmed / phccAttended.length) * 100 : null;
  const confirmedPositive = records.filter((r) => r.Gold_Standard_Confirmed === 1).length;
  const spectaclesFittedCount = records.filter((r) => r.Spectacles_Prescribed_Fitted === 1).length;
  const spectacleFittingRate = confirmedPositive > 0 ? (spectaclesFittedCount / confirmedPositive) * 100 : null;
  const followUpDocumented = records.filter(
    (r) => r.Final_Triage_Referral === 1 && (r.FollowUp_Status === 1 || r.FollowUp_Status === 2 || r.FollowUp_Status === 3)
  );
  const trueLossCount = followUpDocumented.filter((r) => r.FollowUp_Status === 3).length;
  const referralLossRate = followUpDocumented.length > 0 ? (trueLossCount / followUpDocumented.length) * 100 : null;

  const FOLLOW_UP_LABELS: Record<number, string> = {
    0: 'غير محال',
    1: 'راجع مركز حكومي',
    2: 'راجع عيادة خاصة',
    3: 'متسرب حقيقي',
  };
  const followUpLabel = (value: number) => FOLLOW_UP_LABELS[value] ?? '—';

  const handleDownloadCSV = (includeChildName = false) => {
    if (records.length === 0) {
      notify('لا توجد سجلات لتصديرها بعد.', 'info');
      return;
    }
    const csvContent = generateSPSS_CSV(records, { includeChildName });
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const suffix = includeChildName ? '_with_names' : '';
    link.download = `AlBasar_MasterRecords_${new Date().toISOString().slice(0, 10)}${suffix}.csv`;
    link.href = url;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify(`بدأ تنزيل ملف CSV${includeChildName ? ' (مع الأسماء)' : ''}.`, 'success');
  };

  /** PHCC linking sheet (80 columns incl. Child_Name) — matching only, never analysis. */
  const handleDownloadLinkingCSV = () => handleDownloadCSV(true);

  /** Phase 4: `albasar_sus_examiner.csv` (12 official variables, UTF-8 BOM). */
  const handleDownloadSusExaminerCSV = () => {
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
    notify('بدأ تنزيل ملف albasar_sus_examiner.csv (12 متغيراً).', 'success');
  };

  /** Phase 4: `albasar_specialist_qa.csv` (10% blinded duplicates, 9 columns). */
  const handleDownloadQaCSV = () => {
    if (cloudQa.length === 0) {
      notify('لا توجد فحوص QA مكررة (تُخزَّن في سحابة المشرف).', 'info');
      return;
    }
    const blob = new Blob([generateSpecialistQA_CSV(cloudQa)], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `albasar_specialist_qa_${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify('بدأ تنزيل ملف albasar_specialist_qa.csv (9 أعمدة).', 'success');
  };

  const handleDownloadBackup = () => {
    if (!records.length) {
      notify('لا توجد سجلات لنسخها احتياطياً.', 'info');
      return;
    }
    const blob = new Blob([JSON.stringify(createRecordBackup(records), null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `AlBasar_Backup_${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleImportBackup = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const incoming = parseRecordBackup(await file.text());
      const analysis = analyzeRecordMerge(records, incoming);
      if (analysis.conflicts.length) {
        notify(`أُلغي الدمج لوجود تعارض في معرفات: ${analysis.conflicts.slice(0, 5).join('، ')}${analysis.conflicts.length > 5 ? '…' : ''}. لم تُعدّل أي بيانات.`, 'error');
        return;
      }
      if (!analysis.additions.length) {
        notify(`لا توجد سجلات جديدة. تم التعرف على ${analysis.exactDuplicates} نسخة مطابقة.`, 'info');
        return;
      }
      const accepted = await confirmAction({
        title: 'مراجعة دمج النسخة الاحتياطية',
        message: `ستُضاف ${analysis.additions.length} سجلات جديدة، وستُتجاوز ${analysis.exactDuplicates} سجلات مطابقة. لم يظهر تعارض في معرفات المشاركين. هل تريد المتابعة؟`,
        confirmLabel: 'دمج السجلات',
      });
      if (accepted) onImportRecords(analysis.additions);
    } catch (error) {
      notify(error instanceof Error ? error.message : 'تعذر قراءة ملف النسخة الاحتياطية.', 'error');
    }
  };

  const openGoldEditor = (record: StudentScreeningRecord) => {
    setEditingGoldRecord(record);
    setGoldStatus(record.Gold_Standard_Confirmed === 0 || record.Gold_Standard_Confirmed === 1 ? String(record.Gold_Standard_Confirmed) as '0' | '1' : '99');
    setGoldMethod(record.Gold_Standard_Method ?? '');
    setGoldExaminer(record.Gold_Standard_Examiner_ID ?? '');
    setGoldDate(record.Gold_Standard_Date ?? '');
    setGoldCriteria(record.Gold_Standard_Criteria ?? '');
    setGoldMasked(record.Gold_Standard_Masked ?? 'UNKNOWN');
    setFollowUpStatus(
      [0, 1, 2, 3].includes(record.FollowUp_Status) ? String(record.FollowUp_Status) as '0' | '1' | '2' | '3' : '0'
    );
    setSpectaclesFitted(record.Spectacles_Prescribed_Fitted === 1 ? '1' : '0');
    setV52Form({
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

  const handleSaveGoldStandard = () => {
    if (!editingGoldRecord) return;
    if (goldStatus !== '99' && (!goldMethod.trim() || !goldExaminer.trim() || !goldDate || !goldCriteria.trim())) {
      notify('أدخل طريقة المرجع ومعياره والفاحص وتاريخ التحقق قبل تسجيل النتيجة.', 'error');
      return;
    }
    if (goldDate && Number.isNaN(Date.parse(goldDate))) {
      notify('تحقق من تاريخ التحقق المرجعي.', 'error');
      return;
    }
    onUpdateRecord({
      ...editingGoldRecord,
      Gold_Standard_Confirmed: Number(goldStatus),
      Gold_Standard_Method: goldStatus === '99' ? '' : goldMethod.trim(),
      Gold_Standard_Examiner_ID: goldStatus === '99' ? '' : goldExaminer.trim(),
      Gold_Standard_Date: goldStatus === '99' ? '' : goldDate,
      Gold_Standard_Criteria: goldStatus === '99' ? '' : goldCriteria.trim(),
      Gold_Standard_Masked: goldStatus === '99' ? 'UNKNOWN' : goldMasked,
      FollowUp_Status: Number(followUpStatus),
      Spectacles_Prescribed_Fitted: Number(spectaclesFitted),
      Ref_Specialist_ID: v52Form.Ref_Specialist_ID.trim(),
      Ref_Target_Acuity_Refractive: Number(v52Form.Ref_Target_Acuity_Refractive),
      Ref_Target_Strabismus: Number(v52Form.Ref_Target_Strabismus),
      Ref_Target_Ptosis: Number(v52Form.Ref_Target_Ptosis),
      Ref_Target_External_Eye: Number(v52Form.Ref_Target_External_Eye),
      FollowUp_Attendance_Status: v52Form.FollowUp_Attendance_Status === ''
        ? undefined
        : Number(v52Form.FollowUp_Attendance_Status),
      FollowUp_Provider_Type: Number(v52Form.FollowUp_Provider_Type),
      FollowUp_Diagnostic_Done: Number(v52Form.FollowUp_Diagnostic_Done),
      FollowUp_Transfer_Dropout_Flag: Number(v52Form.FollowUp_Transfer_Dropout_Flag),
      FollowUp_Phone_Attempts: Number(v52Form.FollowUp_Phone_Attempts),
      Tier2_Cycloplegic_Done: Number(v52Form.Tier2_Cycloplegic_Done),
      Spectacles_Prescribed: Number(v52Form.Spectacles_Prescribed),
      Spectacles_Dispensed_Source: Number(v52Form.Spectacles_Dispensed_Source),
      Days_to_Dispensing: v52Form.Days_to_Dispensing.trim() === ''
        ? null
        : Number(v52Form.Days_to_Dispensing),
      Academic_Status_Note: v52Form.Academic_Status_Note === ''
        ? undefined
        : Number(v52Form.Academic_Status_Note),
    });
    setEditingGoldRecord(null);
    notify('حُفظت نتيجة المرجع وحقول تدقيق الزيارة الثانية مع بيانات مصدرها.', 'success');
  };

  return (
    <div className="space-y-6">
      <div className="m3-card card-pad">
        {/* Title Bar */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-slate-100 pb-4 mb-5">
          <div>
            <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2">
              <Database className="w-5 h-5 text-blue-600" />
              السجل والملخص الإحصائي
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              كابا يقيس اتفاق الاختبارين عند حد WHO 2025: 6/12 (LogMAR ≥ 0.30). مؤشرات الدقة تقارن حدة البصر الرقمية وحدها بالمرجع الموثق، مع فواصل ثقة 95%.
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <input
              ref={importInputRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={handleImportBackup}
            />
            <button
              onClick={handleDownloadBackup}
              className="bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold px-3 py-2 rounded-xl flex items-center gap-1.5 border border-slate-300 transition"
            >
              <Download className="w-3.5 h-3.5" />
              نسخة احتياطية JSON
            </button>
            <button
              onClick={() => importInputRef.current?.click()}
              className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-3 py-2 rounded-xl flex items-center gap-1.5 transition"
            >
              <Upload className="w-3.5 h-3.5" />
              استيراد ودمج
            </button>
            <button
              onClick={() => setShowMatrices(!showMatrices)}
              className="bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold px-3 py-2 rounded-xl flex items-center gap-1.5 transition border border-slate-300"
            >
              <Activity className="w-3.5 h-3.5 text-indigo-600" />
              <span>{showMatrices ? 'إخفاء مصفوفات التوافق' : 'عرض مصفوفات التوافق 2×2'}</span>
            </button>

            <button
              onClick={() => handleDownloadCSV(false)}
              className="bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold px-4 py-2 rounded-xl flex items-center gap-1.5 shadow-sm transition"
              title="ملف SPSS التحليلي: 79 عموداً بدون أسماء (متوافق مع IRB)"
            >
              <Download className="w-3.5 h-3.5" />
              تصدير SPSS (بدون أسماء)
            </button>

            <button
              onClick={() => handleDownloadCSV(true)}
              className="bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-bold px-4 py-2 rounded-xl flex items-center gap-1.5 border border-amber-300 transition"
              title="كشف مطابقة المركز: 80 عموداً تشمل اسم الطالب (للمطابقة فقط)"
            >
              <Download className="w-3.5 h-3.5" />
              كشف مطابقة المركز (بالأسماء)
            </button>

            <button
              onClick={handleDownloadSusExaminerCSV}
              className="bg-teal-50 hover:bg-teal-100 text-teal-900 text-xs font-bold px-4 py-2 rounded-xl flex items-center gap-1.5 border border-teal-300 transition"
              title="albasar_sus_examiner.csv — 12 متغيراً رسمياً (UTF-8 BOM)"
            >
              <Download className="w-3.5 h-3.5" />
              SUS الفاحصين (12)
            </button>

            <button
              onClick={handleDownloadQaCSV}
              className="bg-violet-50 hover:bg-violet-100 text-violet-900 text-xs font-bold px-4 py-2 rounded-xl flex items-center gap-1.5 border border-violet-300 transition"
              title="albasar_specialist_qa.csv — فحص الـ10% المكرر المعمّى (9 أعمدة)"
            >
              <Download className="w-3.5 h-3.5" />
              QA المكرر (9)
            </button>

            {onPullLatest && (
              <button
                onClick={onPullLatest}
                className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold px-4 py-2 rounded-xl flex items-center gap-1.5 shadow-sm transition"
              >
                <Download className="w-3.5 h-3.5" />
                سحب أحدث السجلات
              </button>
            )}

            <button
              onClick={onClearRecords}
              className="text-xs text-red-600 hover:bg-red-50 font-bold px-3 py-2 rounded-xl border border-red-200 transition flex items-center gap-1"
            >
              <Trash2 className="w-3.5 h-3.5" />
              مسح السجلات
            </button>
          </div>
        </div>

        {/* ---- Phase 4: biostatistics engine summary (4 domains + agreement) ---- */}
        <div className="grid gap-3 mb-6 md:grid-cols-2">
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
            <h4 className="text-[12px] font-black text-slate-800 mb-2">المجالات التشخيصية الأربعة مقابل المعيار المرجعي</h4>
            <div className="space-y-2 text-[11px]">
              {([
                ['حدة البصر / الانكسار', report.domains.acuity],
                ['الحول', report.domains.strabismus.auto],
                ['الإطراق', report.domains.ptosis.auto],
                ['العين الخارجية', report.domains.externalEye],
              ] as const).map(([label, domain]) => (
                <div key={label} className="rounded-lg border border-slate-200 bg-white p-2">
                  <div className="flex flex-wrap justify-between gap-1 font-bold text-slate-700">
                    <span>{label}</span>
                    <span className="font-mono">TP {domain?.table.tp ?? 0} · FP {domain?.table.fp ?? 0} · FN {domain?.table.fn ?? 0} · TN {domain?.table.tn ?? 0}</span>
                  </div>
                  <div className="mt-1 grid grid-cols-2 gap-1 text-slate-600 font-mono">
                    <span>Se {pct(domain?.sensitivity ?? null)} [{pct(domain?.ci?.sensitivity?.[0] ?? null)}–{pct(domain?.ci?.sensitivity?.[1] ?? null)}]</span>
                    <span>Sp {pct(domain?.specificity ?? null)} [{pct(domain?.ci?.specificity?.[0] ?? null)}–{pct(domain?.ci?.specificity?.[1] ?? null)}]</span>
                    <span>LR+ {num2(domain?.lrPlus ?? null)}</span>
                    <span>LR− {num2(domain?.lrMinus ?? null)}</span>
                  </div>
                  <div className="mt-1 text-[10px] text-slate-500">
                    غير حاسم {domain?.indeterminateN ?? 0} · لا ينطبق {domain?.notApplicableN ?? 0} · غير موثق {domain?.notVerifiedN ?? 0}
                  </div>
                </div>
              ))}
              <div className="rounded-lg border border-slate-200 bg-white p-2 text-[10px] text-slate-600">
                <div className="font-bold text-slate-700">الطريقة الالتقاط (الحول/الإطراق — Auto-CV مقابل Tap Caliper)</div>
                <div className="mt-1 font-mono">
                  رفض التصوير (0): {report.domains.strabismus.refusedN} · فشل الالتقاط (4): {report.domains.strabismus.failedN}
                </div>
                <div className="mt-1 font-mono">
                  Auto-CV (1/2): Se {pct(report.domains.strabismus.auto?.sensitivity ?? null)} / Sp {pct(report.domains.strabismus.auto?.specificity ?? null)} ·
                  Tap (3): Se {pct(report.domains.strabismus.tap?.sensitivity ?? null)} / Sp {pct(report.domains.strabismus.tap?.specificity ?? null)}
                </div>
                <div className="mt-1 font-mono">
                  رفض (0): {report.domains.ptosis.refusedN} · فشل (4): {report.domains.ptosis.failedN} ·
                  Auto: Se {pct(report.domains.ptosis.auto?.sensitivity ?? null)} / Tap: Se {pct(report.domains.ptosis.tap?.sensitivity ?? null)}
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-3">
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
              <h4 className="text-[12px] font-black text-slate-800 mb-2">الاتساق مع المحطة الورقية (حدة صرفة متناظرة)</h4>
              <div className="grid grid-cols-2 gap-1 text-[11px] text-slate-600 font-mono">
                <span>الأزواج: {report.agreement.pairedN}</span>
                <span>κ {num2(report.agreement.kappa)}</span>
                <span>McNemar p {report.agreement.mcnemar.p === null ? '—' : report.agreement.mcnemar.p.toFixed(3)} ({report.agreement.mcnemar.method === 'exact' ? 'دقيق' : 'Edwards'})</span>
                <span>ICC(A,1) {num2(report.agreement.icc.icc)} (n={report.agreement.icc.n})</span>
                <span>Bias {num2(report.agreement.blandAltman.meanBias)}</span>
                <span>LoA [{num2(report.agreement.blandAltman.loaLower)}, {num2(report.agreement.blandAltman.loaUpper)}]</span>
                <span>ΔT ميديان {num2(report.agreement.deltaT.median)} ث</span>
                <span>زمن Smart p90 {num2(report.agreement.smartTotalTime.p90)} ث</span>
              </div>
              <p className="mt-2 text-[10px] text-amber-800">{report.agreement.ladderOffsetNote}</p>
              <p className="mt-1 text-[10px] text-slate-500">
                ROC AUC على الحدة الأسوأ: {num2(report.acuityParallel.roc.auc)} (SE {num2(report.acuityParallel.roc.se)}) ·
                تحليل الحدة الصرفة بدون استبعاد غير القابلين: Se {pct(report.acuityParallel.pureExcludingIod.sensitivity)}
              </p>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
              <h4 className="text-[12px] font-black text-slate-800 mb-2">مسار الإحالة والزيارة الثانية · SUS · QA</h4>
              <div className="grid grid-cols-2 gap-1 text-[11px] text-slate-600 font-mono">
                <span>مُحالون: {report.pathway.referredN}/{report.pathway.screenedN}</span>
                <span>حضور: {report.pathway.attendedN}</span>
                <span>فقد حقيقي: {report.pathway.trueLossN}</span>
                <span>نقل/انقطاع: {report.pathway.transferN}/{report.pathway.dropoutN}</span>
                <span>صرف حكومي: {report.pathway.dispensedGovN}/{report.pathway.prescribedN}</span>
                <span>ميديان أيام الصرف: {num2(report.pathway.medianDaysToDispensing)}</span>
                <span>SUS n={report.sus.n} · Mean {num2(report.sus.mean)} · SD {num2(report.sus.sd)}</span>
                <span>SUS Median {num2(report.sus.median)} · IQR {num2(report.sus.iqr)}</span>
                <span>QA مكرر: {report.qa.duplicates}</span>
                <span>توافق المختصين: {pct(report.qa.agreementRate)} ({report.qa.agreeingN}/{report.qa.duplicates})</span>
              </div>
            </div>
          </div>
        </div>

        {/* Diagnostic KPI Primary Dashboard Cards */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 mb-6">
          {/* Card 1: Sample Size & Referral Rate */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-center">
            <div className="flex items-center justify-center gap-1 text-slate-500 text-[11px] font-semibold mb-1">
              <Users className="w-3.5 h-3.5 text-blue-600" />
              إجمالي العينة (N)
            </div>
            <div className="text-2xl font-black text-slate-800 font-mono">{metrics.totalN}</div>
            <span className="text-[10px] text-amber-700 font-semibold block mt-0.5">
              إشارة مراجعة من النموذج: {referralRate}% ({referredCount})
            </span>
          </div>

          {/* Card 2: Cohen's Kappa κ */}
          <div className="bg-blue-50/70 border border-blue-200 rounded-xl p-3 text-center">
            <div className="flex items-center justify-center gap-1 text-blue-800 text-[11px] font-semibold mb-1">
              <Award className="w-3.5 h-3.5 text-blue-600" />
              كابا كوهين الثنائي (Cohen's κ)
            </div>
            <div className="text-2xl font-black text-blue-900 font-mono">
              {metrics.kappa !== null ? metrics.kappa.toFixed(3) : 'N/A'}
            </div>
            <span className="text-[10px] text-blue-700 font-medium block truncate mt-0.5" title={metrics.kappaInterpretation}>
              {metrics.kappaInterpretation.split('(')[0]}
            </span>
            <span className="text-[10px] text-slate-500 block">الأزواج المكتملة: {metrics.pairedN}</span>
          </div>

          {/* Card 3: Sensitivity against Gold Standard */}
          <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-3 text-center">
            <div className="flex items-center justify-center gap-1 text-emerald-800 text-[11px] font-semibold mb-1">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              الحساسية مقابل المرجع
            </div>
            <div className="text-2xl font-black text-emerald-900 font-mono">
              {metrics.sensitivity !== null ? `${metrics.sensitivity}%` : 'N/A'}
            </div>
            <span className="text-[10px] text-emerald-700 block mt-0.5">
              TP/(TP+FN): {metrics.contingencySmartGold.tp}/{metrics.contingencySmartGold.tp + metrics.contingencySmartGold.fn}
            </span>
            <span className="text-[10px] text-slate-600 block">95% CI: {metrics.sensitivityCI95 ? `${metrics.sensitivityCI95[0]}–${metrics.sensitivityCI95[1]}%` : 'غير متاح'}</span>
          </div>

          {/* Card 4: Specificity against Gold Standard */}
          <div className="bg-teal-50/70 border border-teal-200 rounded-xl p-3 text-center">
            <div className="flex items-center justify-center gap-1 text-teal-800 text-[11px] font-semibold mb-1">
              <CheckCircle2 className="w-3.5 h-3.5 text-teal-600" />
              النوعية مقابل المرجع
            </div>
            <div className="text-2xl font-black text-teal-900 font-mono">
              {metrics.specificity !== null ? `${metrics.specificity}%` : 'N/A'}
            </div>
            <span className="text-[10px] text-teal-700 block mt-0.5">
              TN/(TN+FP): {metrics.contingencySmartGold.tn}/{metrics.contingencySmartGold.tn + metrics.contingencySmartGold.fp}
            </span>
            <span className="text-[10px] text-slate-600 block">95% CI: {metrics.specificityCI95 ? `${metrics.specificityCI95[0]}–${metrics.specificityCI95[1]}%` : 'غير متاح'}</span>
          </div>

          {/* Card 5: Predictive Values (PPV / NPV) */}
          <div className="bg-purple-50/70 border border-purple-200 rounded-xl p-3 text-center">
            <div className="flex items-center justify-center gap-1 text-purple-800 text-[11px] font-semibold mb-1">
              <TrendingUp className="w-3.5 h-3.5 text-purple-600" />
              القيم التنبؤية (PPV / NPV)
            </div>
            <div className="text-sm font-black text-purple-950 font-mono pt-1">
              PPV: {metrics.ppv !== null ? `${metrics.ppv}%` : 'N/A'} ({metrics.contingencySmartGold.tp}/{metrics.contingencySmartGold.tp + metrics.contingencySmartGold.fp})
            </div>
            <div className="text-[11px] font-black text-purple-800 font-mono">
              NPV: {metrics.npv !== null ? `${metrics.npv}%` : 'N/A'} ({metrics.contingencySmartGold.tn}/{metrics.contingencySmartGold.tn + metrics.contingencySmartGold.fn})
            </div>
            <span className="text-[9px] text-purple-600 block mt-0.5">
              PPV 95% CI: {metrics.ppvCI95 ? `${metrics.ppvCI95[0]}–${metrics.ppvCI95[1]}%` : 'غير متاح'}
              <br />NPV 95% CI: {metrics.npvCI95 ? `${metrics.npvCI95[0]}–${metrics.npvCI95[1]}%` : 'غير متاح'}
              <br />دقة كلية: {metrics.accuracy !== null ? `${metrics.accuracy}%` : 'N/A'}
            </span>
          </div>

          {/* Card 6: Mean Time Saved */}
          <div className="bg-indigo-50/70 border border-indigo-200 rounded-xl p-3 text-center">
            <div className="flex items-center justify-center gap-1 text-indigo-800 text-[11px] font-semibold mb-1">
              <Clock className="w-3.5 h-3.5 text-indigo-600" />
              متوسط الوفر الزمني
            </div>
            <div className="text-2xl font-black text-indigo-900 font-mono">
              {metrics.meanTimeSavedSec !== null ? `${metrics.meanTimeSavedSec} ث` : 'N/A'}
            </div>
            <span className="text-[10px] text-indigo-600 block mt-0.5">
              {metrics.timedN} زوجاً زمنياً؛ الموجب يعني أن الرقمي أسرع
            </span>
          </div>
        </div>

        {/* WHO (2025) Table 1 Monitoring & Evaluation indicators (Visit-2 audit) */}
        <div className="border border-emerald-200 bg-emerald-50/50 rounded-2xl p-4 mb-6">
          <div className="flex items-center gap-2 mb-1">
            <FileCheck2 className="w-4 h-4 text-emerald-700" />
            <h3 className="text-sm font-bold text-emerald-900">مؤشرات الموقع الرسمية — WHO (2025) الجدول 1 · تدقيق الزيارة الثانية</h3>
          </div>
          <p className="text-[10px] text-emerald-800/80 mb-3">
            تُحدَّث مباشرة من حقول تدقيق الزيارة الثانية في محرر المرجع (حالة المتابعة، نتيجة المرجع، تجهيز النظارة).
          </p>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white border border-emerald-200 rounded-xl p-3 text-center">
              <div className="text-[11px] font-semibold text-slate-600 mb-1">1. معدل الإحالة من الفرز</div>
              <div className="text-xl font-black text-blue-900 font-mono">{formatRate(screeningReferralRate)}</div>
              <div className="text-[10px] text-slate-500 mt-1">{referredCount} محال من {metrics.totalN}</div>
              <div className="text-[9px] text-slate-400 mt-0.5">المحالون (إشارة النموذج = 1) ÷ إجمالي المفحوصين</div>
            </div>
            <div className="bg-white border border-emerald-200 rounded-xl p-3 text-center">
              <div className="text-[11px] font-semibold text-slate-600 mb-1">2. معدل التشخيص المؤكد في المركز الصحي الحكومي</div>
              <div className="text-xl font-black text-emerald-900 font-mono">{formatRate(phccConfirmedRate)}</div>
              <div className="text-[10px] text-slate-500 mt-1">{phccConfirmed} مؤكد من {phccAttended.length} مراجع</div>
              <div className="text-[9px] text-slate-400 mt-0.5">مرجع إيجابي موثق ÷ المراجعون للمركز الحكومي (حالة المتابعة = 1)</div>
            </div>
            <div className="bg-white border border-emerald-200 rounded-xl p-3 text-center">
              <div className="text-[11px] font-semibold text-slate-600 mb-1">3. معدل تجهيز النظارة من مركز النظارات الحكومي</div>
              <div className="text-xl font-black text-indigo-900 font-mono">{formatRate(spectacleFittingRate)}</div>
              <div className="text-[10px] text-slate-500 mt-1">{spectaclesFittedCount} نظارة من {confirmedPositive} حالة مؤكدة</div>
              <div className="text-[9px] text-slate-400 mt-0.5">نظارة مجهزة (Spectacles = 1) ÷ الحالات المؤكدة إيجابياً (مرجع = 1)</div>
            </div>
            <div className="bg-white border border-emerald-200 rounded-xl p-3 text-center">
              <div className="text-[11px] font-semibold text-slate-600 mb-1">4. معدل التسرب الحقيقي بعد شهر</div>
              <div className="text-xl font-black text-rose-900 font-mono">{formatRate(referralLossRate)}</div>
              <div className="text-[10px] text-slate-500 mt-1">{trueLossCount} متسرب من {followUpDocumented.length} موثق المتابعة</div>
              <div className="text-[9px] text-slate-400 mt-0.5">متسرب (حالة المتابعة = 3) ÷ المحالون الذين وُثّقت متابعتهم (1/2/3)</div>
            </div>
          </div>
        </div>

        <p className="text-[11px] text-slate-600 -mt-3 mb-5">
          مكتمل الورقي: {metrics.paperCompleteN} • مكتمل الرقمي: {metrics.smartCompleteN} • مكتمل التحقق المرجعي الموثق: {metrics.goldEvaluatedN} ({metrics.verifiedRate ?? 0}%). لا تدخل القيم المرجعية القديمة التي تفتقد بيانات المصدر في حساب الدقة.
        </p>

        {/* Collapsible 2x2 Contingency & Diagnostic Validation Matrices */}
        {showMatrices && (
          <div className="bg-slate-900 text-white rounded-2xl p-5 mb-6 shadow-inner space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="font-bold text-sm flex items-center gap-2 text-cyan-300">
                <Activity className="w-4 h-4" />
                مصفوفتا الاتفاق والتحقق المرجعي (2×2)
              </h3>
              <span className="text-xs text-slate-400 font-mono">
                سجلات ذات نتيجة مرجعية مدخلة: {metrics.goldEvaluatedN} من أصل {metrics.totalN}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              {/* Matrix 1: Paper (6m) vs Smart Mobile (2m) */}
              <div className="bg-slate-800/80 rounded-xl p-3.5 border border-slate-700">
                <div className="flex justify-between items-center mb-2 font-bold text-slate-200">
                <span>1. الاتفاق: الورقي (6m) × الرقمي (2m)</span>
                  <span className="text-emerald-400 font-mono">κ = {metrics.kappa !== null ? metrics.kappa.toFixed(3) : 'N/A'}</span>
                </div>
                <table className="w-full text-center border-collapse font-mono text-[11px]">
                  <thead>
                    <tr className="border-b border-slate-700 text-slate-400">
                      <th className="p-1"></th>
                      <th className="p-1 bg-slate-800/50">إشارة بالنموذج (1)</th>
                      <th className="p-1 bg-slate-800/50">دون إشارة (0)</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="border-b border-slate-700/50">
                      <td className="p-1.5 font-sans font-semibold text-slate-300 text-right">الورقي: إشارة بالنموذج (1)</td>
                      <td className="p-1.5 text-emerald-400 font-bold bg-emerald-950/30">{metrics.contingencyPaperSmart.bothRefer} (a)</td>
                      <td className="p-1.5 text-amber-300 bg-amber-950/20">{metrics.contingencyPaperSmart.paperOnly} (b)</td>
                    </tr>
                    <tr>
                      <td className="p-1.5 font-sans font-semibold text-slate-300 text-right">الورقي: دون إشارة (0)</td>
                      <td className="p-1.5 text-cyan-300 bg-cyan-950/20">{metrics.contingencyPaperSmart.smartOnly} (c)</td>
                      <td className="p-1.5 text-emerald-400 font-bold bg-emerald-950/30">{metrics.contingencyPaperSmart.bothNormal} (d)</td>
                    </tr>
                  </tbody>
                </table>
                <div className="mt-2 text-[10px] text-slate-400 flex justify-between">
                  <span>التطابق الملاحظ Po: {metrics.observedAgreement}%</span>
                  <span>التوافق بالصدفة Pe: {metrics.expectedAgreement}%</span>
                </div>
              </div>

              {/* Matrix 2: Smart Mobile (2m) vs Gold Standard */}
              <div className="bg-slate-800/80 rounded-xl p-3.5 border border-slate-700">
                <div className="flex justify-between items-center mb-2 font-bold text-slate-200">
                <span>2. تصنيف النموذج مقابل النتيجة المرجعية المدخلة</span>
                  <span className="text-cyan-300 font-mono">
                    Acc: {metrics.accuracy !== null ? `${metrics.accuracy}%` : '--'}
                  </span>
                </div>
                <table className="w-full text-center border-collapse font-mono text-[11px]">
                  <thead>
                    <tr className="border-b border-slate-700 text-slate-400">
                      <th className="p-1"></th>
                      <th className="p-1 bg-slate-800/50">المرجع: إيجابي (1)</th>
                      <th className="p-1 bg-slate-800/50">المرجع: سلبي (0)</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="border-b border-slate-700/50">
                      <td className="p-1.5 font-sans font-semibold text-slate-300 text-right">إشارة النموذج: مراجعة (1)</td>
                      <td className="p-1.5 text-emerald-400 font-bold bg-emerald-950/30">{metrics.contingencySmartGold.tp} (TP)</td>
                      <td className="p-1.5 text-rose-300 bg-rose-950/20">{metrics.contingencySmartGold.fp} (FP)</td>
                    </tr>
                    <tr>
                      <td className="p-1.5 font-sans font-semibold text-slate-300 text-right">إشارة النموذج: لا مراجعة (0)</td>
                      <td className="p-1.5 text-rose-300 bg-rose-950/20">{metrics.contingencySmartGold.fn} (FN)</td>
                      <td className="p-1.5 text-emerald-400 font-bold bg-emerald-950/30">{metrics.contingencySmartGold.tn} (TN)</td>
                    </tr>
                  </tbody>
                </table>
                <div className="mt-2 text-[10px] text-slate-400 flex justify-between">
                  <span>حساسية: {metrics.sensitivity !== null ? `${metrics.sensitivity}%` : '--'}</span>
                  <span>نوعية: {metrics.specificity !== null ? `${metrics.specificity}%` : '--'}</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Filter and Search Bar */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 mb-4">
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-2.5" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="بحث بالاسم، الكود، المدرسة، أو الفاحص..."
              className="w-full text-xs pr-9 pl-3 py-2 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <Filter className="w-4 h-4 text-slate-400" />
            <select
              value={filterUrgency}
              onChange={(e) => setFilterUrgency(e.target.value)}
              className="text-xs px-3 py-2 border border-slate-300 rounded-xl bg-white focus:outline-none min-w-0 flex-1 sm:flex-none"
            >
              <option value="ALL">كافة مستويات الإحالة</option>
              <option value="MODEL_NO_FLAG">لا توجد إشارة (النموذج)</option>
              <option value="MODEL_REVIEW">مراجعة البروتوكول (النموذج)</option>
              <option value="MODEL_PRIORITY">أولوية أعلى (النموذج)</option>
              <option value="ROUTINE">سجل سابق: ROUTINE</option>
              <option value="PHCC_2WEEKS">سجل سابق: PHCC_2WEEKS</option>
              <option value="URGENT_48H">سجل سابق: URGENT_48H</option>
            </select>
            <select
              value={filterSync}
              onChange={(e) => setFilterSync(e.target.value as 'ALL' | 'pending' | 'synced')}
              className="text-xs px-3 py-2 border border-slate-300 rounded-xl bg-white focus:outline-none min-w-0 flex-1 sm:flex-none"
              aria-label="تصفية حسب حالة المزامنة"
            >
              <option value="ALL">كل حالات المزامنة</option>
              <option value="pending">بانتظار المزامنة</option>
              <option value="synced">تمت مزامنتها</option>
            </select>
          </div>
        </div>

        {/* Master Data Table */}
        <div className="border border-slate-200 rounded-xl overflow-hidden shadow-sm">
          <div className="overflow-x-auto max-h-96">
            <table className="w-full text-xs text-center border-collapse">
              <thead className="bg-slate-100 text-slate-700 sticky top-0 z-10 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-3 font-bold">كود التلميذ</th>
                  <th className="py-2.5 px-3 font-bold">اسم الطالب</th>
                  <th className="py-2.5 px-3 font-bold">المزامنة</th>
                  <th className="py-2.5 px-3 font-bold">الفاحص</th>
                  <th className="py-2.5 px-3 font-bold">الموافقة</th>
                  <th className="py-2.5 px-3 font-bold">التسلسل</th>
                  <th className="py-2.5 px-3 font-bold">ورقي (OD/OS)</th>
                  <th className="py-2.5 px-3 font-bold">زمن الورقي</th>
                  <th className="py-2.5 px-3 font-bold">رقمي (OD/OS)</th>
                  <th className="py-2.5 px-3 font-bold">تفاوت IOD</th>
                  <th className="py-2.5 px-3 font-bold">زمن الرقمي</th>
                  <th className="py-2.5 px-3 font-bold">الحول (Δ)</th>
                  <th className="py-2.5 px-3 font-bold">إشارة النموذج</th>
                  <th className="py-2.5 px-3 font-bold">متابعة الزيارة 2</th>
                  <th className="py-2.5 px-3 font-bold">نتيجة التحقق المرجعي</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700 font-mono">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={15} className="py-8 text-center text-slate-400 font-sans">
                      لا توجد سجلات مطابقة للبحث حالياً.
                    </td>
                  </tr>
                ) : (
                  filtered.map((record) => (
                    <tr key={record.Child_ID} className="hover:bg-blue-50/40 transition">
                      <td className="py-2 px-3 font-bold text-blue-900">{record.Child_ID}</td>
                      <td className="py-2 px-3 font-sans">{record.Child_Name || '—'}</td>
                      <td className="py-2 px-3">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-sans font-bold ${
                            (record._syncStatus ?? 'pending') === 'synced'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                          title={(record._syncStatus ?? 'pending') === 'synced' ? 'تمت المزامنة مع سحابة المشرف' : 'بانتظار المزامنة'}
                        >
                          {(record._syncStatus ?? 'pending') === 'synced' ? '☁️ تمت' : '⏳ بانتظار'}
                        </span>
                      </td>
                      <td className="py-2 px-3" title={record.Device_ID ? `الجهاز: ${record.Device_ID}` : undefined}>
                        {record.Examiner_Full_Name || record.Examiner_ID}
                      </td>
                      <td className="py-2 px-3">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-sans font-bold ${
                            record.Parental_Consent === 1
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-red-100 text-red-800'
                          }`}
                        >
                          {record.Parental_Consent === 1 ? 'موقعة' : 'مرفوضة'}
                        </span>
                      </td>
                      <td className="py-2 px-3 font-sans text-[11px] text-slate-500">
                        {record.Crossover_Sequence.includes('ورقي') ? 'ورقي←رقمي' : 'رقمي←ورقي'}
                      </td>
                      <td className="py-2 px-3 font-semibold text-slate-800">
                        {record.Paper_Snellen_OD} / {record.Paper_Snellen_OS}
                      </td>
                      <td className="py-2 px-3 text-slate-500">{record.Paper_Time_Sec} ث</td>
                      <td className="py-2 px-3 font-bold text-blue-800">
                        {record.Smart_Snellen_OD} / {record.Smart_Snellen_OS}
                      </td>
                      <td className="py-2 px-3">
                        <span
                          className={
                            (record.Smart_IOD_LogMAR ?? 0) >= 0.20 ? 'text-amber-600 font-bold' : ''
                          }
                        >
                          {record.Smart_IOD_LogMAR === null || record.Smart_IOD_LogMAR === undefined
                            ? '—'
                            : record.Smart_IOD_LogMAR.toFixed(2)}
                        </span>
                      </td>
                      <td className="py-2 px-3 text-emerald-700 font-bold">
                        {record.Smart_Time_Sec} ث
                      </td>
                      <td className="py-2 px-3">
                        {record.Hirschberg_Prism_Diopters}Δ
                      </td>
                      <td className="py-2 px-3">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-sans font-bold ${
                            record.Final_Triage_Referral === 1
                              ? record.Referral_Urgency === 'URGENT_48H' || record.Referral_Urgency === 'MODEL_PRIORITY'
                                ? 'bg-red-100 text-red-800'
                                : 'bg-amber-100 text-amber-800'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {record.Final_Triage_Referral === 1 ? 'مراجعة (1)' : 'لا إشارة (0)'}
                        </span>
                      </td>
                      <td className="py-2 px-3 font-sans text-[10px]">
                        <span
                          className={`px-1.5 py-0.5 rounded font-bold ${
                            record.FollowUp_Status === 3
                              ? 'bg-rose-100 text-rose-800'
                              : record.FollowUp_Status === 1 || record.FollowUp_Status === 2
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {followUpLabel(record.FollowUp_Status)}
                          {record.Spectacles_Prescribed_Fitted === 1 ? ' 👓' : ''}
                        </span>
                      </td>
                      <td className="py-2 px-3 font-sans">
                        <button
                          onClick={() => openGoldEditor(record)}
                          className={`text-[10px] font-bold px-2 py-0.5 rounded border transition ${
                            record.Gold_Standard_Confirmed === 1
                              ? 'bg-red-50 text-red-700 border-red-200'
                              : record.Gold_Standard_Confirmed === 0
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100'
                          }`}
                          title="أدخل حقول تدقيق الزيارة الثانية والنتيجة المرجعية مع طريقة الفحص ومعياره والفاحص والتاريخ وحالة التعمية"
                        >
                          {record.Gold_Standard_Confirmed === 1 && (hasDocumentedReference(record) ? 'إيجابي موثق' : 'إيجابي قديم؛ بيانات المرجع ناقصة')}
                          {record.Gold_Standard_Confirmed === 0 && (hasDocumentedReference(record) ? 'سلبي موثق' : 'سلبي قديم؛ بيانات المرجع ناقصة')}
                          {(record.Gold_Standard_Confirmed === undefined ||
                            record.Gold_Standard_Confirmed === 99) &&
                            'غير متحقق (99) — إدخال التفاصيل'}
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="mt-4 flex flex-col sm:flex-row items-center justify-between text-xs text-slate-400 gap-2">
          <span>ملف CSV مرمّز بـ UTF-8 (BOM)؛ راجع قاموس المتغيرات وإعدادات الاستيراد قبل التحليل.</span>
          <span className="flex flex-wrap items-center justify-center gap-3">
            <span>إجمالي السجلات: {records.length}</span>
            <span className="text-amber-700">⏳ بانتظار المزامنة: {pendingSyncCount}</span>
            <span className="text-emerald-700">☁️ تمت مزامنتها: {syncedCount}</span>
          </span>
        </div>
      </div>

      {editingGoldRecord && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/60 p-4" role="presentation">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="gold-standard-title"
            className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl"
          >
            <div className="mb-4 flex items-start justify-between gap-4 border-b border-slate-200 pb-3">
              <div>
                <h3 id="gold-standard-title" className="text-base font-bold text-slate-900">تدقيق الزيارة الثانية وتوثيق المرجع التشخيصي</h3>
                <p className="mt-1 text-xs text-slate-600">المشارك: <span className="font-bold">{editingGoldRecord.Child_Name || 'بدون اسم'}</span> <span className="font-mono font-bold">({editingGoldRecord.Child_ID})</span>. سجّل حقول الزيارة الثانية بأزرار الاختيار السريع، ثم وثّق المرجع ببيانات البروتوكول المعتمد؛ لا يُفترض معيار تلقائي.</p>
              </div>
              <button type="button" onClick={() => setEditingGoldRecord(null)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" aria-label="إغلاق">
                <X size={18} />
              </button>
            </div>

            <div className="space-y-3 text-sm">
              <fieldset className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3">
                <legend className="px-1 text-xs font-bold text-emerald-900">حقول تدقيق الزيارة الثانية (أزرار سريعة)</legend>

                <span className="block text-xs font-bold text-slate-700 mb-1.5">حالة المتابعة بعد الإحالة (FollowUp_Status)</span>
                <div className="grid grid-cols-2 gap-2 mb-3" role="group" aria-label="حالة المتابعة">
                  {([
                    { value: '0', label: '0 · غير محال' },
                    { value: '1', label: '1 · راجع المركز الصحي الحكومي' },
                    { value: '2', label: '2 · راجع عيادة خاصة' },
                    { value: '3', label: '3 · متسرب حقيقي بعد شهر' },
                  ] as const).map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={followUpStatus === option.value}
                      onClick={() => setFollowUpStatus(option.value)}
                      className={`rounded-lg border px-2 py-2 text-[11px] font-bold transition ${
                        followUpStatus === option.value
                          ? 'border-blue-700 bg-blue-700 text-white'
                          : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>

                <span className="block text-xs font-bold text-slate-700 mb-1.5">نتيجة المرجع (Gold_Standard_Confirmed)</span>
                <div className="grid grid-cols-3 gap-2 mb-3" role="group" aria-label="نتيجة المرجع">
                  {([
                    { value: '99', label: '99 · لم يُجرَ' },
                    { value: '1', label: '1 · إيجابي' },
                    { value: '0', label: '0 · سلبي' },
                  ] as const).map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={goldStatus === option.value}
                      onClick={() => setGoldStatus(option.value)}
                      className={`rounded-lg border px-2 py-2 text-[11px] font-bold transition ${
                        goldStatus === option.value
                          ? 'border-blue-700 bg-blue-700 text-white'
                          : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>

                <span className="block text-xs font-bold text-slate-700 mb-1.5">تجهيز النظارة من المركز الحكومي (Spectacles_Prescribed_Fitted)</span>
                <div className="grid grid-cols-2 gap-2" role="group" aria-label="تجهيز النظارة">
                  {([
                    { value: '0', label: '0 · لم يستلم نظارة' },
                    { value: '1', label: '1 · تم وصف وتجهيز النظارة من المركز الحكومي' },
                  ] as const).map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={spectaclesFitted === option.value}
                      onClick={() => setSpectaclesFitted(option.value)}
                      className={`rounded-lg border px-2 py-2 text-[11px] font-bold transition ${
                        spectaclesFitted === option.value
                          ? 'border-indigo-700 bg-indigo-700 text-white'
                          : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </fieldset>

              {/* ---- Protocol v5.2 audit controls ---- */}
              <fieldset className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                <legend className="px-1 text-xs font-bold text-slate-700">بروتوكول v5.2 · المرجع والمتابعة</legend>

                <label className="block text-xs font-bold text-slate-700">معرّف طبيب العيون المرجعي
                  <input
                    value={v52Form.Ref_Specialist_ID}
                    onChange={(event) => setV52Form((f) => ({ ...f, Ref_Specialist_ID: event.target.value }))}
                    maxLength={64}
                    placeholder="REF-OPH-001"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono"
                  />
                </label>

                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {([
                    ['Ref_Target_Acuity_Refractive', 'الانكسار / الحدة'],
                    ['Ref_Target_Strabismus', 'الحول'],
                    ['Ref_Target_Ptosis', 'تدلي الجفن'],
                    ['Ref_Target_External_Eye', 'العين الخارجية'],
                  ] as const).map(([field, label]) => (
                    <div key={field}>
                      <span className="block text-xs font-bold text-slate-700 mb-1.5">{label}</span>
                      <div className="grid grid-cols-5 gap-1" role="group" aria-label={label}>
                        {V52_REFERENCE_CODES.map(([value, codeLabel]) => (
                          <button
                            key={value}
                            type="button"
                            aria-pressed={v52Form[field] === value}
                            onClick={() => setV52Form((f) => ({ ...f, [field]: value }))}
                            className={`rounded-lg border px-1 py-2 text-[10px] font-bold transition ${
                              v52Form[field] === value
                                ? 'border-blue-700 bg-blue-700 text-white'
                                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                            }`}
                            aria-label={`${label}: ${codeLabel}`}
                          >
                            {value}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block text-xs font-bold text-slate-700">حضور المتابعة (0–5)
                    <select
                      value={v52Form.FollowUp_Attendance_Status}
                      onChange={(event) => setV52Form((f) => ({ ...f, FollowUp_Attendance_Status: event.target.value }))}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                    >
                      <option value="">— غير موثق —</option>
                      {V64_ATTENDANCE_CODES.map(([value, codeLabel]) => (
                        <option key={value} value={value}>{value} · {codeLabel}</option>
                      ))}
                    </select>
                  </label>
                  <label className="block text-xs font-bold text-slate-700">مقدم الخدمة
                    <select
                      value={v52Form.FollowUp_Provider_Type}
                      onChange={(event) => setV52Form((f) => ({ ...f, FollowUp_Provider_Type: event.target.value }))}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                    >
                      <option value="0">0 · لا مقدم</option>
                      <option value="1">1 · مركز صحي حكومي</option>
                      <option value="2">2 · طبيب عيون خاص</option>
                      <option value="3">3 · ممرض المدرسة</option>
                    </select>
                  </label>
                  <label className="block text-xs font-bold text-slate-700">مصدر صرف النظارة (0–3)
                    <select
                      value={v52Form.Spectacles_Dispensed_Source}
                      onChange={(event) => setV52Form((f) => ({ ...f, Spectacles_Dispensed_Source: event.target.value }))}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                    >
                      <option value="0">0 · لم تُصرف</option>
                      <option value="1">1 · ورشة النظارات الحكومية</option>
                      <option value="2">2 · قيد التصنيع (الورشة الحكومية)</option>
                      <option value="3">3 · حساب خاص</option>
                    </select>
                  </label>
                  <label className="block text-xs font-bold text-slate-700">محاولات الاتصال (0–3)
                    <input
                      type="number"
                      min={0}
                      max={3}
                      inputMode="numeric"
                      value={v52Form.FollowUp_Phone_Attempts}
                      onChange={(event) => setV52Form((f) => ({ ...f, FollowUp_Phone_Attempts: event.target.value }))}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                    />
                  </label>
                  <label className="block text-xs font-bold text-slate-700">أيام صرف النظارة
                    <input
                      type="number"
                      min={0}
                      max={365}
                      inputMode="numeric"
                      value={v52Form.Days_to_Dispensing}
                      onChange={(event) => setV52Form((f) => ({ ...f, Days_to_Dispensing: event.target.value }))}
                      placeholder="—"
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                    />
                  </label>
                  <label className="block text-xs font-bold text-slate-700">الحالة الدراسية (0–2)
                    <select
                      value={v52Form.Academic_Status_Note}
                      onChange={(event) => setV52Form((f) => ({ ...f, Academic_Status_Note: event.target.value }))}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                    >
                      <option value="">— غير موثق —</option>
                      {V64_ACADEMIC_STATUS_CODES.map(([value, codeLabel]) => (
                        <option key={value} value={value}>{value} · {codeLabel}</option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <span className="block text-xs font-bold text-slate-700 mb-1.5">النقل / التسرب (0–2)</span>
                    <div className="grid grid-cols-3 gap-1" role="group" aria-label="النقل / التسرب">
                      {V64_TRANSFER_DROPOUT_CODES.map(([value, codeLabel]) => (
                        <button
                          key={value}
                          type="button"
                          aria-pressed={v52Form.FollowUp_Transfer_Dropout_Flag === value}
                          onClick={() => setV52Form((f) => ({ ...f, FollowUp_Transfer_Dropout_Flag: value }))}
                          className={`rounded-lg border px-2 py-2 text-[11px] font-bold transition ${
                            v52Form.FollowUp_Transfer_Dropout_Flag === value
                              ? 'border-blue-700 bg-blue-700 text-white'
                              : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                          aria-label={`النقل / التسرب: ${codeLabel}`}
                        >
                          {value} · {codeLabel}
                        </button>
                      ))}
                    </div>
                  </div>
                  {([
                    ['FollowUp_Diagnostic_Done', 'الفحص التشخيصي مُنجز'],
                    ['Tier2_Cycloplegic_Done', 'فحص سيكولوجيكي'],
                    ['Spectacles_Prescribed', 'وصفت نظارة'],
                  ] as const).map(([field, label]) => (
                    <div key={field}>
                      <span className="block text-xs font-bold text-slate-700 mb-1.5">{label}</span>
                      <div className="grid grid-cols-2 gap-1" role="group" aria-label={label}>
                        {([['0', 'لا'], ['1', 'نعم']] as const).map(([value, codeLabel]) => (
                          <button
                            key={value}
                            type="button"
                            aria-pressed={v52Form[field] === value}
                            onClick={() => setV52Form((f) => ({ ...f, [field]: value }))}
                            className={`rounded-lg border px-2 py-2 text-[11px] font-bold transition ${
                              v52Form[field] === value
                                ? 'border-blue-700 bg-blue-700 text-white'
                                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                            }`}
                            aria-label={`${label}: ${codeLabel}`}
                          >
                            {codeLabel}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </fieldset>

              {goldStatus !== '99' && (
                <>
                  <label className="block text-xs font-bold text-slate-700">طريقة الفحص المرجعي *
                    <input value={goldMethod} onChange={(event) => setGoldMethod(event.target.value)} maxLength={300} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" placeholder="اكتب الطريقة كما وردت في البروتوكول" />
                  </label>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="block text-xs font-bold text-slate-700">معرف فاحص المرجع *
                      <input value={goldExaminer} onChange={(event) => setGoldExaminer(event.target.value)} maxLength={64} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono" />
                    </label>
                    <label className="block text-xs font-bold text-slate-700">تاريخ التحقق *
                      <input type="date" value={goldDate} onChange={(event) => setGoldDate(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
                    </label>
                  </div>
                  <label className="block text-xs font-bold text-slate-700">معيار تصنيف الحالة من البروتوكول *
                    <textarea value={goldCriteria} onChange={(event) => setGoldCriteria(event.target.value)} maxLength={1000} rows={3} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" placeholder="دوّن المعيار المعتمد دون إنشاء عتبة جديدة" />
                  </label>
                  <label className="block text-xs font-bold text-slate-700">هل كان فاحص المرجع محجوباً عن نتائج الفحص؟
                    <select value={goldMasked} onChange={(event) => setGoldMasked(event.target.value as 'YES' | 'NO' | 'UNKNOWN')} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2">
                      <option value="YES">نعم</option>
                      <option value="NO">لا</option>
                      <option value="UNKNOWN">غير معروف / غير موثق</option>
                    </select>
                  </label>
                </>
              )}
            </div>

            <div className="mt-5 flex justify-end gap-2 border-t border-slate-200 pt-4">
              <button type="button" onClick={() => setEditingGoldRecord(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50">إلغاء</button>
              <button type="button" onClick={handleSaveGoldStandard} className="flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-xs font-bold text-white hover:bg-blue-800">
                <Save size={15} /> حفظ التوثيق
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
