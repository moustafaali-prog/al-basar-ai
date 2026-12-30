/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * PHCC & Eyewear Workshop Verification Page.
 *
 * Dedicated, zero-clutter page for a blinded PHCC / government eyewear
 * workshop specialist to look up referred students (by Child_Name, Child_ID,
 * or School_Name) and record the official Reference Standard exam plus Visit-2
 * follow-up outcomes. Writes go to IndexedDB immediately and sync to Supabase
 * the blinded `submit_phcc_verification` RPC (or the IndexedDB outbox when
 * offline). School screening rows are never written directly from this page.
 */
import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronRight,
  EyeOff,
  Hospital,
  Loader2,
  Maximize,
  Minimize,
  QrCode,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Stethoscope,
  Users,
} from 'lucide-react';

import type {
  SpecialistQADuplicateRecord,
  StudentScreeningRecord,
} from '../types';
import type { PhccVerificationSubmission } from '../utils/supabaseClient';
import { saveRecord } from '../utils/recordStore';
import { academicStatusToCode } from '../utils/spssExport';
import {
  applyVisit2SkipRule,
  emptyClinicalEntry,
  qaEntryError,
  rosterItemFromRpcRow,
  sphericalEquivalent,
  suggestAaposCodes,
  type PhccClinicalEntry,
} from '../utils/phccSubmission';
import { useFeedback } from './FeedbackProvider';

type DomainScore = 0 | 1 | 2 | 8 | 9;

const GOLD_PENDING = 99;
const GOLD_NEGATIVE = 0;
const GOLD_POSITIVE = 1;

const SPECIALIST_ID_STORAGE_KEY = 'phcc_specialist_id_v1';
const SESSION_TODAY = new Date().toISOString().slice(0, 10);

const DOMAIN_LABELS: Record<string, string> = {
  Ref_Target_Acuity_Refractive: 'حدة البصر / الخطأ الانكساري',
  Ref_Target_Strabismus: 'الحَوَل الظاهر (> 8Δ)',
  Ref_Target_Ptosis: 'إطراق الجفن (MRD₁ < 2.5 مم)',
  Ref_Target_External_Eye: 'صحة العين الخارجية',
};
const SCORE_LABELS: Record<DomainScore, string> = {
  0: 'سليم',
  1: 'مصاب',
  2: 'غير حاسم',
  8: 'لا ينطبق',
  9: 'لم يُفحص',
};
const SCORE_COLORS: Record<DomainScore, string> = {
  0: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  1: 'border-rose-200 bg-rose-50 text-rose-800',
  2: 'border-amber-200 bg-amber-50 text-amber-800',
  8: 'border-slate-200 bg-slate-50 text-slate-600',
  9: 'border-blue-200 bg-blue-50 text-blue-800',
};

const GOLD_METHOD_PRESETS = [
  'Autorefraction + Trial Lens',
  'Retinoscopy + Cover Test',
  'Ophthalmologist Cycloplegic',
] as const;

/** Protocol v6.4 Visit-2 code sets (value, label) — AGENTS.md Law 6. */
const FOLLOWUP_ATTENDANCE: [string, string][] = [
  ['0', 'لم يُحال'],
  ['1', 'حضر'],
  ['2', 'رفض'],
  ['3', 'تعذر الاتصال'],
  ['4', 'قيد الانتظار'],
  ['5', 'لم يحضر (تسرب)'],
];
const FOLLOWUP_PROVIDER: [string, string][] = [
  ['0', 'لا مقدم'],
  ['1', 'مركز صحي حكومي'],
  ['2', 'عيادة خاصة'],
  ['3', 'ممرض المدرسة'],
];
const TRANSFER_DROPOUT: [string, string][] = [
  ['0', 'منتظم'],
  ['1', 'نقل'],
  ['2', 'ترك'],
];
const SPECTACLES_SOURCE: [string, string][] = [
  ['0', 'لم يستلم'],
  ['1', 'ورشة النظارات الحكومية'],
  ['2', 'قيد التصنيع'],
  ['3', 'حساب خاص'],
];
const ACADEMIC_STATUS: [string, string][] = [
  ['0', 'منتظم'],
  ['1', 'راسب / مكرر'],
  ['2', 'منقطع'],
];

const isReferencePending = (record: StudentScreeningRecord): boolean => {
  const v = record.Gold_Standard_Confirmed;
  return v === undefined || v === null || v === GOLD_PENDING;
};

/**
 * Converts a blinded `get_phcc_blinded_roster` row into a minimal display
 * record. The projection carries NO Station B/C measurement — the conversion
 * is structural, and these children are never written to the local store.
 */
function cloudRowToDisplayRecord(row: Record<string, unknown>): StudentScreeningRecord {
  const item = rosterItemFromRpcRow(row);
  return {
    Child_ID: item.childId,
    Child_Name: item.childName,
    Examiner_ID: 'PHCC-ROSTER',
    Parental_Consent: 1,
    Examination_Date: item.examDate,
    School_Name: item.schoolName,
    School_ID: item.schoolId,
    School_Sector: '',
    Grade_Level: item.gradeLevel ?? 0,
    Age_Years: item.ageMonths !== null ? Math.floor(item.ageMonths / 12) : 0,
    Age_Months: item.ageMonths ?? undefined,
    Gender: item.biologicalSex,
    Wears_Glasses: 0,
    Crossover_Sequence: '',
    Paper_Snellen_OD: '',
    Paper_LogMAR_OD: null,
    Paper_Snellen_OS: '',
    Paper_LogMAR_OS: null,
    Paper_Time_Sec: 0,
    Paper_Referral: 0,
    Smart_Snellen_OD: '',
    Smart_LogMAR_OD: null,
    Smart_Snellen_OS: '',
    Smart_LogMAR_OS: null,
    Smart_IOD_LogMAR: null,
    Smart_Time_Sec: 0,
    Hirschberg_Asym_mm: null,
    Hirschberg_Prism_Diopters: null,
    MRD1_Min_mm: null,
    Triage_Ocular_Flag: 0,
    Asthenopia_Score: 0,
    Final_Triage_Referral: 0,
    Referral_Urgency: 'MODEL_NO_FLAG',
    Referral_PHCC: '',
    FollowUp_Status: 0,
    Gold_Standard_Confirmed: item.goldStandardConfirmed,
    Gold_Standard_Date: item.goldStandardDate,
    Ref_Specialist_ID: item.refSpecialistId,
    Ref_Target_Acuity_Refractive: item.targets.acuity,
    Ref_Target_Strabismus: item.targets.strabismus,
    Ref_Target_Ptosis: item.targets.ptosis,
    Ref_Target_External_Eye: item.targets.externalEye,
    FollowUp_Attendance_Status: item.visit2.attendance ?? undefined,
    FollowUp_Provider_Type: item.visit2.provider ?? 0,
    FollowUp_Diagnostic_Done: item.visit2.diagnostic ?? 0,
    FollowUp_Transfer_Dropout_Flag: item.visit2.transfer ?? 0,
    FollowUp_Phone_Attempts: item.visit2.phone ?? 0,
    Tier2_Cycloplegic_Done: item.visit2.tier2 ?? 0,
    Spectacles_Prescribed: item.visit2.prescribed ?? 0,
    Spectacles_Dispensed_Source: item.visit2.dispensed ?? 0,
    Days_to_Dispensing: item.visit2.days,
    Academic_Status_Note: item.visit2.academic ?? undefined,
  };
}

const computeGoldStandardConfirmed = (scores: Record<string, DomainScore>): number => {
  const values = Object.values(scores);
  if (values.length === 0) return GOLD_PENDING;
  const anyPositive = values.some((v) => v === GOLD_POSITIVE);
  const allEvaluated = values.every((v) => v === GOLD_POSITIVE || v === GOLD_NEGATIVE);
  if (anyPositive) return GOLD_POSITIVE;
  if (allEvaluated) return GOLD_NEGATIVE;
  return GOLD_PENDING;
};

interface PHCCVerificationPageProps {
  records: StudentScreeningRecord[];
  onRefresh?: () => Promise<void> | void;
}

export const PHCCVerificationPage: React.FC<PHCCVerificationPageProps> = ({
  records: allRecords,
  onRefresh,
}) => {
  const { notify } = useFeedback();

  const [loading, setLoading] = useState(false);
  const [savedSpecialistId, setSavedSpecialistId] = useState<string>('');
  const [selectedRecord, setSelectedRecord] = useState<StudentScreeningRecord | null>(null);
  const [syncBadge, setSyncBadge] = useState<'idle' | 'saving' | 'synced' | 'error'>('idle');

  const [blindingOn, setBlindingOn] = useState<boolean>(true);

  // ---- Phase 4: blinded submission path (RPC / outbox), never upsert ----
  /** Cloud-only roster children (never written into the local record store). */
  const cloudOnlyChildIds = useRef<Set<string>>(new Set());
  /** Local reference/Visit-2 edits applied over the prop list for display. */
  const localEditsRef = useRef<Map<string, StudentScreeningRecord>>(new Map());
  const [recordsVersion, setRecordsVersion] = useState(0);
  const [cloudRoster, setCloudRoster] = useState<StudentScreeningRecord[]>([]);
  const [followUpDiagnosticDone, setFollowUpDiagnosticDone] = useState<string>('0');

  // ---- Phase 4: 10% blinded QA duplicate controls ----
  const [qaMode, setQaMode] = useState(false);
  const [qaSpecialistId, setQaSpecialistId] = useState('');

  // ---- Phase 4: optional raw clinical entry (AAPOS suggestions) ----
  const [clinical, setClinical] = useState<PhccClinicalEntry>(emptyClinicalEntry);

  // Visit-2 skip rule (visual): attendance 0 zeroes the dependent fields.
  // (Effect lives after the Visit-2 state declarations below.)

  /**
   * Phase 4: masked display list = local dataset (with local edits applied)
   * + cloud-only children pulled from the blinded roster RPC. Station B/C
   * scores never appear in this projection — cloud rows are structurally
   * masked by `get_phcc_blinded_roster`'s return table.
   */
  const displayRecords = useMemo(() => {
    const merged = new Map<string, StudentScreeningRecord>();
    for (const record of allRecords) {
      merged.set(record.Child_ID, localEditsRef.current.get(record.Child_ID) ?? record);
    }
    for (const record of cloudRoster) {
      if (!merged.has(record.Child_ID)) merged.set(record.Child_ID, record);
    }
    return Array.from(merged.values());
    // recordsVersion bumps whenever a local edit is saved.
  }, [allRecords, cloudRoster, recordsVersion]);

  // Cloud roster (blinded RPC) — attempted only with an active cloud session.
  React.useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const ready = typeof window !== 'undefined'
          && Boolean(localStorage.getItem('albasar_cloud_auth_v1'));
        if (!ready) {
          setCloudRoster([]);
          return;
        }
        const { fetchPhccBlindedRoster } = await import('../utils/supabaseClient');
        const rows = await fetchPhccBlindedRoster(null);
        if (cancelled) return;
        cloudOnlyChildIds.current = new Set(rows.map((row) => String(row.child_id)));
        const localIds = new Set(allRecords.map((record) => record.Child_ID));
        setCloudRoster(
          rows
            .filter((row) => !localIds.has(String(row.child_id)))
            .map((row) => cloudRowToDisplayRecord(row)),
        );
      } catch {
        // Offline-first: the local list keeps working; the outbox drains later.
        if (!cancelled) setCloudRoster([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [allRecords, recordsVersion]);

  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'ALL' | 'PENDING' | 'REFERRED' | 'VERIFIED' | 'SPECTACLES'>('ALL');

  const [goldMethod, setGoldMethod] = useState<string>(GOLD_METHOD_PRESETS[0]);
  const [goldMasked, setGoldMasked] = useState<'YES' | 'NO'>('YES');
  const [specialistId, setSpecialistId] = useState<string>('');
  const [goldDate, setGoldDate] = useState<string>(SESSION_TODAY);

  const [editableScores, setEditableScores] = useState<Record<string, DomainScore>>({
    Ref_Target_Acuity_Refractive: 9,
    Ref_Target_Strabismus: 9,
    Ref_Target_Ptosis: 9,
    Ref_Target_External_Eye: 9,
  });

  const [attendance, setAttendance] = useState<string>('');
  const [providerType, setProviderType] = useState<string>('0');
  const [transferDropout, setTransferDropout] = useState<string>('0');
  const [phoneAttempts, setPhoneAttempts] = useState<string>('0');
  const [tier2Cycloplegic, setTier2Cycloplegic] = useState<string>('0');
  const [spectaclesPrescribed, setSpectaclesPrescribed] = useState<string>('0');
  const [spectaclesSource, setSpectaclesSource] = useState<string>('0');
  const [daysToDispensing, setDaysToDispensing] = useState<string>('');
  const [academicStatus, setAcademicStatus] = useState<string>('0');

  // Visit-2 skip rule (visual): attendance 0 zeroes the dependent fields;
  // Days_to_Dispensing stays empty (SQL NULL on save).
  React.useEffect(() => {
    if (attendance !== '0') return;
    setProviderType('0');
    setTransferDropout('0');
    setPhoneAttempts('0');
    setFollowUpDiagnosticDone('0');
    setTier2Cycloplegic('0');
    setSpectaclesPrescribed('0');
    setSpectaclesSource('0');
    setDaysToDispensing('');
    setAcademicStatus('0');
  }, [attendance]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return displayRecords.filter((r) => {
      const matchSearch =
        !needle ||
        (r.Child_ID ?? '').toLowerCase().includes(needle) ||
        (r.Child_Name ?? '').toLowerCase().includes(needle) ||
        (r.School_Name ?? '').toLowerCase().includes(needle);
      const gold = r.Gold_Standard_Confirmed;
      const pending = gold === undefined || gold === null || gold === GOLD_PENDING;
      const verified = gold === GOLD_POSITIVE || gold === GOLD_NEGATIVE;
      const referred =
        r.Ref_Target_Acuity_Refractive === 1 ||
        r.Ref_Target_Strabismus === 1 ||
        r.Ref_Target_Ptosis === 1 ||
        r.Ref_Target_External_Eye === 1;
      const spectacles = r.Spectacles_Prescribed === 1;
      switch (filter) {
        case 'PENDING':
          return matchSearch && pending;
        case 'REFERRED':
          return matchSearch && referred;
        case 'VERIFIED':
          return matchSearch && verified;
        case 'SPECTACLES':
          return matchSearch && spectacles;
        default:
          return matchSearch;
      }
    });
  }, [displayRecords, query, filter]);

  const resetForms = useCallback(() => {
    if (!selectedRecord) return;
    setGoldMethod(GOLD_METHOD_PRESETS[0]);
    setGoldMasked('YES');
    setGoldDate(SESSION_TODAY);
    setSpecialistId(savedSpecialistId);
    setEditableScores({
      Ref_Target_Acuity_Refractive: toScore(selectedRecord.Ref_Target_Acuity_Refractive),
      Ref_Target_Strabismus: toScore(selectedRecord.Ref_Target_Strabismus),
      Ref_Target_Ptosis: toScore(selectedRecord.Ref_Target_Ptosis),
      Ref_Target_External_Eye: toScore(selectedRecord.Ref_Target_External_Eye),
    });
    // Protocol v6.4 domains: attendance 0..5 and academic status 0..2; legacy
    // 8/9 sentinels and free-text notes coerce to "unspecified" ('').
    const attendanceCode = academicStatusToCode(selectedRecord.FollowUp_Attendance_Status);
    setAttendance(attendanceCode === null ? '' : String(attendanceCode));
    setProviderType(String(selectedRecord.FollowUp_Provider_Type ?? 0));
    setTransferDropout(String(selectedRecord.FollowUp_Transfer_Dropout_Flag ?? 0));
    setPhoneAttempts(String(selectedRecord.FollowUp_Phone_Attempts ?? 0));
    setFollowUpDiagnosticDone(String(selectedRecord.FollowUp_Diagnostic_Done ?? 0));
    setTier2Cycloplegic(String(selectedRecord.Tier2_Cycloplegic_Done ?? 0));
    setSpectaclesPrescribed(String(selectedRecord.Spectacles_Prescribed ?? 0));
    setSpectaclesSource(String(selectedRecord.Spectacles_Dispensed_Source ?? 0));
    setDaysToDispensing(
      selectedRecord.Days_to_Dispensing === null || selectedRecord.Days_to_Dispensing === undefined
        ? ''
        : String(selectedRecord.Days_to_Dispensing),
    );
    const academicCode = academicStatusToCode(selectedRecord.Academic_Status_Note);
    setAcademicStatus(academicCode === null ? '' : String(academicCode));
    // The optional raw clinical entry is per-child and never pre-filled.
    setClinical(emptyClinicalEntry);
  }, [selectedRecord, savedSpecialistId]);

  const toScore = (v: number | undefined): DomainScore =>
    v === 0 ? 0 : v === 1 ? 1 : v === 2 ? 2 : v === 8 ? 8 : 9;

  React.useEffect(() => {
    try {
      const stored = sessionStorage.getItem(SPECIALIST_ID_STORAGE_KEY);
      if (stored) setSavedSpecialistId(stored);
    } catch {
      // ignore
    }
  }, []);

  React.useEffect(() => {
    resetForms();
  }, [selectedRecord, resetForms]);

  const persistSpecialistId = useCallback((id: string) => {
    setSpecialistId(id);
    try {
      sessionStorage.setItem(SPECIALIST_ID_STORAGE_KEY, id);
    } catch {
      // ignore
    }
  }, []);

  const handleSaveAndNext = useCallback(async (andNext: boolean) => {
    if (!selectedRecord) return;
    setSyncBadge('saving');

    // ---- 10% blinded QA duplicate validation (SPEC-01..05, no self-match) ----
    if (qaMode) {
      const qaError = qaEntryError(specialistId, qaSpecialistId);
      if (qaError) {
        setSyncBadge('error');
        notify(qaError, 'error');
        return;
      }
    }

    const computedGold = computeGoldStandardConfirmed(editableScores);

    // ---- Visit-2 skip rule: attendance 0 zeroes the dependents ----
    const visit2 = applyVisit2SkipRule({
      attendance: attendance === '' ? null : Number(attendance),
      provider: providerType === '' ? 0 : Number(providerType),
      diagnostic: followUpDiagnosticDone === '' ? 0 : Number(followUpDiagnosticDone),
      transfer: transferDropout === '' ? 0 : Number(transferDropout),
      phone: phoneAttempts === '' ? 0 : Number(phoneAttempts),
      tier2: tier2Cycloplegic === '' ? 0 : Number(tier2Cycloplegic),
      prescribed: spectaclesPrescribed === '' ? 0 : Number(spectaclesPrescribed),
      dispensed: spectaclesSource === '' ? 0 : Number(spectaclesSource),
      days: daysToDispensing.trim() === '' ? null : Number(daysToDispensing),
      academic: academicStatus === '' ? null : Number(academicStatus),
    });

    // ---- The blinded submission: reference + Visit-2 columns ONLY ----
    const submission: PhccVerificationSubmission = {
      childId: selectedRecord.Child_ID,
      refSpecialistId: specialistId.trim(),
      goldStandardMethod: goldMethod.trim(),
      goldStandardDate: goldDate || SESSION_TODAY,
      goldStandardMasked: goldMasked,
      refTargetAcuityRefractive: editableScores.Ref_Target_Acuity_Refractive,
      refTargetStrabismus: editableScores.Ref_Target_Strabismus,
      refTargetPtosis: editableScores.Ref_Target_Ptosis,
      refTargetExternalEye: editableScores.Ref_Target_External_Eye,
      followUpAttendanceStatus: visit2.attendance,
      followUpProviderType: visit2.provider,
      followUpDiagnosticDone: visit2.diagnostic,
      followUpTransferDropoutFlag: visit2.transfer,
      followUpPhoneAttempts: visit2.phone,
      tier2CycloplegicDone: visit2.tier2,
      spectaclesPrescribed: visit2.prescribed,
      spectaclesDispensedSource: visit2.dispensed,
      daysToDispensing: visit2.days,
      academicStatusNote: visit2.academic,
    };
    void computedGold;

    // Cloud path: the SECURITY DEFINER RPC is the ONLY phcc_verifier pathway.
    // Offline path: the submission waits in the IndexedDB outbox.
    let cloudDone = false;
    let cloudMessage = '';
    try {
      const clientReady = typeof window !== 'undefined'
        && Boolean(localStorage.getItem('albasar_cloud_auth_v1'));
      if (clientReady) {
        const { submitPhccVerification } = await import('../utils/supabaseClient');
        const updatedRows = await submitPhccVerification(submission);
        cloudDone = updatedRows > 0;
        cloudMessage = 'تم إرسال نتيجة الفحص المرجعي إلى سحابة المشرف عبر المسار المعمّى.';
      } else {
        cloudMessage = 'لا توجد جلسة سحابية — أُضيفت النتيجة إلى صندوق المزامنة المؤجل.';
      }
    } catch (err) {
      try {
        const { enqueuePhccVerificationSync } = await import('../utils/supabaseClient');
        await enqueuePhccVerificationSync(submission);
        cloudDone = true;
        cloudMessage = 'تعذر الإرسال الآن — أُضيفت النتيجة إلى صندوق المزامنة المؤجل وستُرسل تلقائياً.';
      } catch {
        setSyncBadge('error');
        notify(`تعذر إرسال نتيجة الفحص المرجعي: ${err instanceof Error ? err.message : String(err)}`, 'error');
        return;
      }
    }

    // ---- 10% QA duplicate (cloud upsert now, or outbox when offline) ----
    if (qaMode) {
      const qaRecord: SpecialistQADuplicateRecord = {
        School_ID: selectedRecord.School_ID ?? '',
        Child_ID: selectedRecord.Child_ID,
        Primary_Specialist_ID: specialistId.trim(),
        QA_Specialist_ID: qaSpecialistId.trim(),
        QA_Exam_Date: goldDate || SESSION_TODAY,
        QA_Ref_Target_Acuity_Refractive: editableScores.Ref_Target_Acuity_Refractive,
        QA_Ref_Target_Strabismus: editableScores.Ref_Target_Strabismus,
        QA_Ref_Target_Ptosis: editableScores.Ref_Target_Ptosis,
        QA_Ref_Target_External_Eye: editableScores.Ref_Target_External_Eye,
      };
      try {
        if (cloudDone) {
          const { upsertSpecialistQaDuplicate } = await import('../utils/supabaseClient');
          await upsertSpecialistQaDuplicate(qaRecord);
        } else {
          const { enqueueSpecialistQaSync } = await import('../utils/supabaseClient');
          await enqueueSpecialistQaSync(qaRecord);
        }
      } catch (err) {
        notify(`تعذر حفظ فحص الـQA المكرر: ${err instanceof Error ? err.message : String(err)}`, 'error');
      }
    }

    // ---- Local persistence for children that exist in the local dataset ----
    // (Cloud-only roster rows are NEVER written locally.)
    if (!cloudOnlyChildIds.current.has(selectedRecord.Child_ID)) {
      const updated: StudentScreeningRecord = {
        ...selectedRecord,
        Ref_Specialist_ID: submission.refSpecialistId,
        Gold_Standard_Method: submission.goldStandardMethod ?? '',
        Gold_Standard_Date: submission.goldStandardDate ?? '',
        Gold_Standard_Masked: goldMasked,
        Gold_Standard_Confirmed: computeGoldStandardConfirmed(editableScores),
        Ref_Target_Acuity_Refractive: editableScores.Ref_Target_Acuity_Refractive,
        Ref_Target_Strabismus: editableScores.Ref_Target_Strabismus,
        Ref_Target_Ptosis: editableScores.Ref_Target_Ptosis,
        Ref_Target_External_Eye: editableScores.Ref_Target_External_Eye,
        FollowUp_Attendance_Status: visit2.attendance ?? undefined,
        FollowUp_Provider_Type: visit2.provider ?? 0,
        FollowUp_Diagnostic_Done: visit2.diagnostic ?? 0,
        FollowUp_Transfer_Dropout_Flag: visit2.transfer ?? 0,
        FollowUp_Phone_Attempts: visit2.phone ?? 0,
        Tier2_Cycloplegic_Done: visit2.tier2 ?? 0,
        Spectacles_Prescribed: visit2.prescribed ?? 0,
        Spectacles_Dispensed_Source: visit2.dispensed ?? 0,
        Days_to_Dispensing: visit2.days,
        Academic_Status_Note: visit2.academic ?? undefined,
        _syncStatus: cloudDone ? 'synced' : 'pending',
      };
      const saved = await saveRecord(updated);
      if (saved) {
        localEditsRef.current.set(updated.Child_ID, updated);
        setRecordsVersion((v) => v + 1);
      } else {
        setSyncBadge('error');
        notify('تعذر تحديث النسخة المحلية للسجل. تحقق من مساحة التخزين.', 'error');
      }
    }

    setSyncBadge('synced');
    notify(cloudMessage, cloudDone ? 'success' : 'info');

    if (andNext) {
      const next = filtered.find((r) => isReferencePending(r) && r.Child_ID !== selectedRecord.Child_ID);
      if (next) {
        setSelectedRecord(next);
        return;
      }
      notify('لم يتبقَّ تلاميذ بانتظار الفحص المرجعي.', 'info');
    }
  }, [
    selectedRecord,
    filtered,
    editableScores,
    goldMethod,
    goldMasked,
    goldDate,
    specialistId,
    attendance,
    providerType,
    transferDropout,
    phoneAttempts,
    tier2Cycloplegic,
    spectaclesPrescribed,
    spectaclesSource,
    daysToDispensing,
    academicStatus,
  ]);

  const pendingCount = filtered.filter(isReferencePending).length;
  const verifiedCount = filtered.length - pendingCount;

  const statusChip = (record: StudentScreeningRecord) => {
    const gold = record.Gold_Standard_Confirmed;
    if (gold === undefined || gold === null || gold === GOLD_PENDING) {
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[10px] font-bold text-amber-800">
          بانتظار الفحص المرجعي
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800">
        تم التحقق
      </span>
    );
  };

  return (
    <div className="phcc-page min-h-screen bg-slate-50 text-slate-900">
      <header className="phcc-header border-b border-slate-200 bg-white sticky top-0 z-20">
        <div className="phcc-header__inner flex items-center justify-between gap-3 px-4 py-3">
          <button
            type="button"
            onClick={() => setSelectedRecord(null)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
            aria-label="العودة إلى القائمة"
          >
            <ArrowLeft size={16} aria-hidden="true" />
            العودة
          </button>
          <div className="flex-1 min-w-0">
            <h2 className="text-sm font-black text-slate-900 leading-tight">إدخال بيانات المركز الصحي (PHCC)</h2>
            <p className="mt-0.5 text-[11px] text-slate-500">
              التلميذ المحال · الفحص المرجعي والمعايرة · زيارة المتابعة الثانية
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span
              className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold ${loading ? 'border-amber-200 bg-amber-50 text-amber-800' : 'border-emerald-200 bg-emerald-50 text-emerald-800'}`}
            >
              {loading ? <Loader2 size={13} className="spin animate-spin" aria-hidden="true" /> : <CheckCircle2 size={13} aria-hidden="true" />}
              {loading ? 'جارٍ المزامنة…' : 'متصل'}
            </span>
          </div>
        </div>
      </header>

      <main className="phcc-main max-w-4xl mx-auto px-4 py-6 space-y-5">
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 shadow-sm">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <EyeOff size={16} className="text-emerald-700" aria-hidden="true" />
              <span className="font-bold text-xs text-emerald-900">التعمية السريرية مفعّلة دائماً لكل الأدوار</span>
            </div>
            <span className="rounded-lg border border-emerald-600 bg-white px-3 py-1.5 text-xs font-bold text-emerald-800">
              إلزامية
            </span>
          </div>
          <p className="mt-2 text-[11px] text-emerald-900/80">
            درجات الفحص الميداني (الورقي والذكي) لا تظهر إطلاقاً في هذه الشاشة — لأي دور، بما فيه المشرف.
            تُقرأ نتائج المحطتين فقط داخل معادلات الإحصاء الحرفية، وتُسجّل نتائج الفحص المرجعي عبر مسار
            <span className="font-mono"> submit_phcc_verification </span>المعمّى حصراً (STARD-AI 2025).
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="relative">
            <Search size={16} className="absolute left-3 top-3 text-slate-400" aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="ابحث باسم التلميذ أو الكود أو المدرسة…"
              aria-label="بحث بالتلميذ أو الكود أو المدرسة"
              className="w-full pl-10 pr-4 py-2.5 border border-slate-300 rounded-xl text-sm font-sans focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {[
              { id: 'ALL', label: 'الكل' },
              { id: 'PENDING', label: 'بانتظار فحص المركز' },
              { id: 'REFERRED', label: 'المحالون فقط' },
              { id: 'VERIFIED', label: 'تم التحقق' },
              { id: 'SPECTACLES', label: 'بانتظار النظارة' },
            ].map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => setFilter(chip.id as any)}
                className={`rounded-full border px-3 py-1.5 text-xs font-bold transition ${filter === chip.id ? 'border-emerald-600 bg-emerald-50 text-emerald-800 shadow-sm' : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'}`}
              >
                {chip.label}
              </button>
            ))}
            <span className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-600">
              {filtered.length} سجل · {pendingCount} بانتظار · {verifiedCount} تم التحقق
            </span>
          </div>
        </div>

        {selectedRecord ? (
          <>
            {/* ---- Optional raw clinical entry → AAPOS (2022) suggestions ----
                Advisory only: the specialist always confirms the final codes
                and direct entry is never blocked by a missing field. */}
            <details className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <summary className="cursor-pointer text-[12px] font-black text-slate-800">
                قياسات سريرية خام (اختياري — مساعدة اقتراح لا إلزام)
              </summary>
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                {([
                  ['OD', 'od'],
                  ['OS', 'os'],
                ] as const).map(([eye, key]) => (
                  <div key={key} className="rounded-lg border border-slate-100 bg-slate-50 p-2.5">
                    <span className="block text-[11px] font-bold text-slate-600">عين {eye}</span>
                    <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                      <input type="number" step="0.25" inputMode="decimal" placeholder="Sph"
                        aria-label={`Sph ${eye}`} value={key === 'od' ? clinical.odSph : clinical.osSph}
                        onChange={(e) => setClinical((c) => ({ ...c, [key === 'od' ? 'odSph' : 'osSph']: e.target.value }))}
                        className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-[11px]" />
                      <input type="number" step="0.25" inputMode="decimal" placeholder="Cyl"
                        aria-label={`Cyl ${eye}`} value={key === 'od' ? clinical.odCyl : clinical.osCyl}
                        onChange={(e) => setClinical((c) => ({ ...c, [key === 'od' ? 'odCyl' : 'osCyl']: e.target.value }))}
                        className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-[11px]" />
                      <input type="number" step="1" inputMode="numeric" placeholder="Axis"
                        aria-label={`Axis ${eye}`} value={key === 'od' ? clinical.odAxis : clinical.osAxis}
                        onChange={(e) => setClinical((c) => ({ ...c, [key === 'od' ? 'odAxis' : 'osAxis']: e.target.value }))}
                        className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-[11px]" />
                    </div>
                    <span className="mt-1.5 block text-[10px] font-mono text-slate-500">
                      SE = {sphericalEquivalent(key === 'od' ? clinical.odSph : clinical.osSph, key === 'od' ? clinical.odCyl : clinical.osCyl) ?? '—'}
                    </span>
                    <input type="text" placeholder="BCVA (مثل 6/6)" aria-label={`BCVA ${eye}`}
                      value={key === 'od' ? clinical.odBcva : clinical.osBcva}
                      onChange={(e) => setClinical((c) => ({ ...c, [key === 'od' ? 'odBcva' : 'osBcva']: e.target.value }))}
                      className="mt-1.5 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-[11px]" />
                  </div>
                ))}
                <div className="rounded-lg border border-slate-100 bg-slate-50 p-2.5">
                  <span className="block text-[11px] font-bold text-slate-600">اختبارات إضافية</span>
                  <label className="mt-1.5 block text-[10px] text-slate-500">Cover Δ (مخروط)</label>
                  <input type="number" step="1" inputMode="numeric" placeholder="Δ"
                    aria-label="Cover delta" value={clinical.coverDelta ?? ''}
                    onChange={(e) => setClinical((c) => ({ ...c, coverDelta: e.target.value === '' ? null : Number(e.target.value) }))}
                    className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-[11px]" />
                  <label className="mt-1.5 block text-[10px] text-slate-500">MRD₁ سريري (مم)</label>
                  <input type="number" step="0.1" inputMode="decimal" placeholder="mm"
                    aria-label="Clinical MRD1" value={clinical.clinicalMrd1 ?? ''}
                    onChange={(e) => setClinical((c) => ({ ...c, clinicalMrd1: e.target.value === '' ? null : Number(e.target.value) }))}
                    className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-[11px]" />
                  <span className="mt-2 block text-[10px] text-slate-500">الجزء الأمامي + المنعكس الأحمر</span>
                  <div className="mt-1 flex gap-1.5">
                    {([
                      [true, 'سليم'],
                      [false, 'غير سليم'],
                      [null, '—'],
                    ] as const).map(([value, label]) => (
                      <button key={label} type="button"
                        onClick={() => setClinical((c) => ({ ...c, anteriorNormal: value }))}
                        className={`rounded-lg border px-2 py-1 text-[10px] font-bold ${clinical.anteriorNormal === value ? 'border-emerald-600 bg-emerald-50 text-emerald-800' : 'border-slate-300 bg-white text-slate-600'}`}>
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className="text-[10px] text-slate-500">
                  الاقتراحات: حدة {suggestAaposCodes(clinical).acuity ?? '—'} · حول {suggestAaposCodes(clinical).strabismus ?? '—'} · إطراق {suggestAaposCodes(clinical).ptosis ?? '—'} · خارجي {suggestAaposCodes(clinical).externalEye ?? '—'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const s = suggestAaposCodes(clinical);
                    setEditableScores((prev) => ({
                      ...prev,
                      ...(s.acuity !== null ? { Ref_Target_Acuity_Refractive: s.acuity } : {}),
                      ...(s.strabismus !== null ? { Ref_Target_Strabismus: s.strabismus } : {}),
                      ...(s.ptosis !== null ? { Ref_Target_Ptosis: s.ptosis } : {}),
                      ...(s.externalEye !== null ? { Ref_Target_External_Eye: s.externalEye } : {}),
                    }));
                  }}
                  className="rounded-lg border border-emerald-600 bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white"
                >
                  تطبيق الاقتراحات على الأكواد
                </button>
              </div>
            </details>

            {/* ---- 10% blinded QA duplicate controls ---- */}
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[12px] font-black text-slate-800">فحص مكرر معّمّى (10%)</span>
                <button
                  type="button"
                  aria-pressed={qaMode}
                  onClick={() => setQaMode((on) => !on)}
                  className={`rounded-lg border px-3 py-1.5 text-[11px] font-bold ${qaMode ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300 bg-white text-slate-600'}`}
                >
                  {qaMode ? 'مفعّل' : 'غير مفعّل'}
                </button>
              </div>
              {qaMode && (
                <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
                  <input
                    type="text"
                    value={qaSpecialistId}
                    onChange={(e) => setQaSpecialistId(e.target.value)}
                    placeholder="QA_Specialist_ID (SPEC-02)"
                    aria-label="معرّف أخصائي الفحص المكرر"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                  />
                  <span className={`text-[11px] font-bold ${qaEntryError(specialistId, qaSpecialistId) ? 'text-rose-600' : 'text-emerald-700'}`}>
                    {qaEntryError(specialistId, qaSpecialistId) ?? 'معرّف الفاحص المكرر صالح — يجب ألا يطابق الأساسي.'}
                  </span>
                </div>
              )}
            </div>

            <SelectedStudentView
              record={selectedRecord}
              blindingOn={blindingOn}
            domainScores={editableScores}
            onDomainScore={(field, value) => setEditableScores((prev) => ({ ...prev, [field]: value }))}
            goldMethod={goldMethod}
            setGoldMethod={setGoldMethod}
            goldMasked={goldMasked}
            setGoldMasked={setGoldMasked}
            specialistId={specialistId}
            setSpecialistId={persistSpecialistId}
            goldDate={goldDate}
            setGoldDate={setGoldDate}
            attendance={attendance}
            setAttendance={setAttendance}
            providerType={providerType}
            setProviderType={setProviderType}
            transferDropout={transferDropout}
            setTransferDropout={setTransferDropout}
            phoneAttempts={phoneAttempts}
            setPhoneAttempts={setPhoneAttempts}
            followUpDiagnosticDone={followUpDiagnosticDone}
            setFollowUpDiagnosticDone={setFollowUpDiagnosticDone}
            tier2Cycloplegic={tier2Cycloplegic}
            setTier2Cycloplegic={setTier2Cycloplegic}
            spectaclesPrescribed={spectaclesPrescribed}
            setSpectaclesPrescribed={setSpectaclesPrescribed}
            spectaclesSource={spectaclesSource}
            setSpectaclesSource={setSpectaclesSource}
            daysToDispensing={daysToDispensing}
            setDaysToDispensing={setDaysToDispensing}
            academicStatus={academicStatus}
            setAcademicStatus={setAcademicStatus}
          />
          </>
        ) : (
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm max-h-[60vh] overflow-y-auto">
            {filtered.length === 0 ? (
              <div className="p-12 text-center text-slate-400">
                <p>لا توجد سجلات مطابقة.</p>
                <p className="mt-1 text-[11px]">عدّل البحث أو ألغِ فلتر التصفية.</p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {filtered.map((r) => (
                  <button
                    key={r.Child_ID}
                    type="button"
                    onClick={() => setSelectedRecord(r)}
                    className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-right hover:bg-emerald-50/50 transition border border-transparent rounded-xl hover:border-emerald-100"
                  >
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-slate-900">{r.Child_ID}</span>
                        {statusChip(r)}
                      </div>
                      <div className="mt-0.5">
                        <span className="font-sans text-sm font-bold text-slate-800 truncate">{r.Child_Name || '—'}</span>
                        <span className="ml-2 inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[10px] text-slate-500">
                          {r.School_Name || '—'}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-slate-500">
                        الصف {r.Grade_Level ?? '—'} · العمر {r.Age_Years ?? '—'} · {r.Gender || '—'} · نظارة: {r.Wears_Glasses ? 'نعم' : 'لا'}
                      </p>
                    </div>
                    <ChevronRight size={14} className="text-slate-400" aria-hidden="true" />
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      <SaveBar
        onSave={handleSaveAndNext}
        badge={syncBadge}
        pending={pendingCount}
      />
    </div>
  );
};

/* ------------------------------------------------------------------ *
 * Selected-student detail view                                       *
 * ------------------------------------------------------------------ */
interface SelectedStudentViewProps {
  record: StudentScreeningRecord;
  blindingOn: boolean;
  domainScores: Record<string, DomainScore>;
  onDomainScore: (field: string, value: DomainScore) => void;
  goldMethod: string;
  setGoldMethod: (v: string) => void;
  goldMasked: 'YES' | 'NO';
  setGoldMasked: (v: 'YES' | 'NO') => void;
  specialistId: string;
  setSpecialistId: (id: string) => void;
  goldDate: string;
  setGoldDate: (v: string) => void;
  attendance: string;
  setAttendance: (v: string) => void;
  providerType: string;
  setProviderType: (v: string) => void;
  transferDropout: string;
  setTransferDropout: (v: string) => void;
  phoneAttempts: string;
  setPhoneAttempts: (v: string) => void;
  followUpDiagnosticDone: string;
  setFollowUpDiagnosticDone: (v: string) => void;
  tier2Cycloplegic: string;
  setTier2Cycloplegic: (v: string) => void;
  spectaclesPrescribed: string;
  setSpectaclesPrescribed: (v: string) => void;
  spectaclesSource: string;
  setSpectaclesSource: (v: string) => void;
  daysToDispensing: string;
  setDaysToDispensing: (v: string) => void;
  academicStatus: string;
  setAcademicStatus: (v: string) => void;
}

const SelectedStudentView: React.FC<SelectedStudentViewProps> = ({
  record,
  blindingOn,
  domainScores,
  onDomainScore,
  goldMethod,
  setGoldMethod,
  goldMasked,
  setGoldMasked,
  specialistId,
  setSpecialistId,
  goldDate,
  setGoldDate,
  attendance,
  setAttendance,
  providerType,
  setProviderType,
  transferDropout,
  setTransferDropout,
  phoneAttempts,
  setPhoneAttempts,
  followUpDiagnosticDone,
  setFollowUpDiagnosticDone,
  tier2Cycloplegic,
  setTier2Cycloplegic,
  spectaclesPrescribed,
  setSpectaclesPrescribed,
  spectaclesSource,
  setSpectaclesSource,
  daysToDispensing,
  setDaysToDispensing,
  academicStatus,
  setAcademicStatus,
}) => {
  // Phase 4 (blinding — ALL roles, including admin): Station B/C results are
  // never rendered on this page, under any blinding setting. The header chip
  // is a fixed "blinded" marker so the specialist can document the mask.
  const pvaUva = <span>معمّى عن نتائج المدرسة</span>;

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-black text-slate-900">
              {record.Child_Name || 'بدون اسم'}
              <span className="ml-2 font-mono text-xs font-bold text-slate-500">{record.Child_ID}</span>
            </h3>
            <p className="mt-0.5 text-[11px] text-slate-500">
              {record.School_Name || '—'} · الصف {record.Grade_Level ?? '—'} · العمر {record.Age_Years ?? '—'} ·
              {record.Gender || '—'} · نظارة: {record.Wears_Glasses ? 'نعم' : 'لا'}
            </p>
          </div>
          <div className="flex items-end gap-2">
            <span className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11px] font-bold text-emerald-800">
              PVA/UVA: {pvaUva}
            </span>
          </div>
        </div>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex items-center gap-2 mb-3">
          <Hospital size={17} className="text-slate-700" aria-hidden="true" />
          <h3 className="text-sm font-black text-slate-900">الفحص المرجعي — المركز الصحي (المحطة الرابعة)</h3>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="col-span-full sm:col-span-2">
            <label className="block text-[11px] font-bold text-slate-700 mb-1.5">معرّف طبيب العيون المرجعي</label>
            <input
              type="text"
              value={specialistId}
              onChange={(e) => setSpecialistId(e.target.value)}
              placeholder="REF-OPH-001"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
          <div className="col-span-full sm:col-span-2">
            <label className="block text-[11px] font-bold text-slate-700 mb-1.5">تاريخ الفحص المرجعي</label>
            <input
              type="date"
              value={goldDate || SESSION_TODAY}
              onChange={(e) => setGoldDate(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
          <div className="col-span-full">
            <label className="block text-[11px] font-bold text-slate-700 mb-1.5">طريقة الفحص المرجعي</label>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {GOLD_METHOD_PRESETS.map((method) => (
                <button
                  key={method}
                  type="button"
                  onClick={() => setGoldMethod(method)}
                  className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition ${goldMethod === method ? 'border-emerald-600 bg-emerald-50 text-emerald-800' : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'}`}
                >
                  {method}
                </button>
              ))}
            </div>
          </div>
          <div className="col-span-full">
            <label className="block text-[11px] font-bold text-slate-700 mb-1.5">هل الفحص المرجعي معمّى عن نتائج المدرسة؟</label>
            <div className="mt-1.5 flex gap-2">
              {(['YES', 'NO'] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setGoldMasked(v)}
                  className={`rounded-lg border px-3 py-1.5 text-[11px] font-bold transition ${goldMasked === v ? 'border-emerald-600 bg-emerald-50 text-emerald-800' : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'}`}
                >
                  {v === 'YES' ? 'نعم' : 'لا'}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-4 divide-y divide-slate-100">
          {[
            { field: 'Ref_Target_Acuity_Refractive', label: DOMAIN_LABELS.Ref_Target_Acuity_Refractive },
            { field: 'Ref_Target_Strabismus', label: DOMAIN_LABELS.Ref_Target_Strabismus },
            { field: 'Ref_Target_Ptosis', label: DOMAIN_LABELS.Ref_Target_Ptosis },
            { field: 'Ref_Target_External_Eye', label: DOMAIN_LABELS.Ref_Target_External_Eye },
          ].map(({ field, label }) => (
            <div key={field} className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-slate-100 bg-slate-50">
              <span className="text-[11px] font-bold text-slate-600">{label}</span>
              <div className="flex gap-1">
                {([0, 1, 2, 8, 9] as DomainScore[]).map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => onDomainScore(field, v)}
                    className={`rounded px-2 py-1 text-[10px] font-bold transition border ${domainScores[field] === v ? SCORE_COLORS[v] : 'border-slate-300 bg-white text-slate-600'}`}
                  >
                    {v}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
        <p className="mt-2 text-[11px] text-slate-500">
          المعيار الذهبي المركب:{' '}
          <span className="font-bold">
            {domainScores.Ref_Target_Acuity_Refractive === 1 || domainScores.Ref_Target_Strabismus === 1 || domainScores.Ref_Target_Ptosis === 1 || domainScores.Ref_Target_External_Eye === 1
              ? 'موجب'
              : domainScores.Ref_Target_Acuity_Refractive === 0 && domainScores.Ref_Target_Strabismus === 0 && domainScores.Ref_Target_Ptosis === 0 && domainScores.Ref_Target_External_Eye === 0
                ? 'سليم'
                : 'بانتظار'}
          </span>
        </p>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex items-center gap-2 mb-3">
          <Users size={17} className="text-slate-700" aria-hidden="true" />
          <h3 className="text-sm font-black text-slate-900">زيارة المتابعة الثانية ورشة النظارات الحكومية</h3>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div className="col-span-full">
            <label className="block text-[11px] font-bold text-slate-700 mb-1.5">حالة الحضور (المتابعة)</label>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {FOLLOWUP_ATTENDANCE.map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setAttendance(value)}
                  className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition ${attendance === value ? 'border-emerald-600 bg-emerald-50 text-emerald-800' : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'}`}
                >
                  {value} · {label}
                </button>
              ))}
            </div>
          </div>
          <div className="col-span-full sm:col-span-2">
            <label className="block text-[11px] font-bold text-slate-700 mb-1.5">نوع مقدم الخدمة</label>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {FOLLOWUP_PROVIDER.map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setProviderType(value)}
                  className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition ${providerType === value ? 'border-emerald-600 bg-emerald-50 text-emerald-800' : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'}`}
                >
                  {value} · {label}
                </button>
              ))}
            </div>
          </div>
          <div className="col-span-full sm:col-span-2">
            <label className="block text-[11px] font-bold text-slate-700 mb-1.5">نقل / تسرب / منتظم</label>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {TRANSFER_DROPOUT.map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setTransferDropout(value)}
                  className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition ${transferDropout === value ? 'border-emerald-600 bg-emerald-50 text-emerald-800' : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'}`}
                >
                  {value} · {label}
                </button>
              ))}
            </div>
          </div>
          <div className="col-span-full sm:col-span-2">
            <label className="block text-[11px] font-bold text-slate-700 mb-1.5">محاولات الهاتف (0–3)</label>
            <div className="mt-1.5 flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const n = Math.max(0, Number(phoneAttempts || 0) - 1);
                  setPhoneAttempts(String(n));
                }}
                className="flex items-center justify-center w-8 h-8 rounded-lg border border-slate-300 bg-white text-slate-600 hover:bg-slate-50"
              >
                −
              </button>
              <span className="w-8 text-center font-mono text-xs font-bold text-slate-900">{phoneAttempts}</span>
              <button
                type="button"
                onClick={() => {
                  const n = Math.min(3, Number(phoneAttempts || 0) + 1);
                  setPhoneAttempts(String(n));
                }}
                className="flex items-center justify-center w-8 h-8 rounded-lg border border-slate-300 bg-white text-slate-600 hover:bg-slate-50"
              >
                ＋
              </button>
            </div>
          </div>
          <div className="col-span-full sm:col-span-2">
            <label className="block text-[11px] font-bold text-slate-700 mb-1.5">الفحص التشخيصي مُنجز؟</label>
            <div className="mt-1.5 flex gap-2">
              {['لا', 'نعم'].map((label) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => setFollowUpDiagnosticDone(label === 'نعم' ? '1' : '0')}
                  className={`flex-1 rounded-lg border px-3 py-1.5 text-[11px] font-bold transition ${followUpDiagnosticDone === (label === 'نعم' ? '1' : '0') ? 'border-emerald-600 bg-emerald-50 text-emerald-800' : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'}`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="col-span-full sm:col-span-2">
            <label className="block text-[11px] font-bold text-slate-700 mb-1.5">الفحص الثلاثي (Tier2)</label>
            <div className="mt-1.5 flex gap-2">
              {['لا', 'نعم'].map((label) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => setTier2Cycloplegic(label === 'نعم' ? '1' : '0')}
                  className={`flex-1 rounded-lg border px-3 py-1.5 text-[11px] font-bold transition ${tier2Cycloplegic === (label === 'نعم' ? '1' : '0') ? 'border-emerald-600 bg-emerald-50 text-emerald-800' : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'}`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="col-span-full sm:col-span-2">
            <label className="block text-[11px] font-bold text-slate-700 mb-1.5">النظارة وُصفت؟</label>
            <div className="mt-1.5 flex gap-2">
              {['لا', 'نعم'].map((label) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => setSpectaclesPrescribed(label === 'نعم' ? '1' : '0')}
                  className={`flex-1 rounded-lg border px-3 py-1.5 text-[11px] font-bold transition ${spectaclesPrescribed === (label === 'نعم' ? '1' : '0') ? 'border-emerald-600 bg-emerald-50 text-emerald-800' : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'}`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="col-span-full sm:col-span-2">
            <label className="block text-[11px] font-bold text-slate-700 mb-1.5">مصدر التسليم</label>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {SPECTACLES_SOURCE.map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setSpectaclesSource(value)}
                  className={`rounded-lg border px-2 py-1 text-[10px] font-bold transition ${spectaclesSource === value ? 'border-emerald-600 bg-emerald-50 text-emerald-800' : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'}`}
                >
                  {value} · {label}
                </button>
              ))}
            </div>
          </div>
          <div className="col-span-full sm:col-span-2">
            <label className="block text-[11px] font-bold text-slate-700 mb-1.5">أيام حتى التسليم</label>
            <input
              type="number"
              value={daysToDispensing}
              onChange={(e) => setDaysToDispensing(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
          <div className="col-span-full sm:col-span-2">
            <label className="block text-[11px] font-bold text-slate-700 mb-1.5">الحالة الأكاديمية</label>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {ACADEMIC_STATUS.map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setAcademicStatus(value)}
                  className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition ${academicStatus === value ? 'border-emerald-600 bg-emerald-50 text-emerald-800' : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'}`}
                >
                  {value} · {label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};

/* ------------------------------------------------------------------ *
 * Sticky bottom save bar                                             *
 * ------------------------------------------------------------------ */
const SaveBar: React.FC<{ onSave: (andNext: boolean) => void; badge: 'idle' | 'saving' | 'synced' | 'error'; pending: number }> = ({
  onSave,
  badge,
  pending,
}) => {
  const label = badge === 'saving' ? 'جارٍ الحفظ…' : badge === 'synced' ? 'مزامَن ✓' : 'حفظ ومزامنة';
  return (
    <div className="sticky bottom-0 z-30 flex items-center justify-between gap-3 px-4 py-3.5 bg-white/90 backdrop-blur border-t border-slate-200 shadow-lg">
      <div className="text-[11px] text-slate-500">
        {pending} تلميذ بانتظار الفحص المرجعي
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onSave(false)}
          disabled={badge === 'saving'}
          className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60 transition"
        >
          <Save size={15} aria-hidden="true" />
          {label}
        </button>
        <button
          type="button"
          onClick={() => onSave(true)}
          disabled={badge === 'saving' || pending === 0}
          className={`inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 shadow-sm hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed transition ${badge === 'saving' ? 'opacity-60' : ''}`}
        >
          حفظ والانتقال للتالي
        </button>
      </div>
    </div>
  );
};

