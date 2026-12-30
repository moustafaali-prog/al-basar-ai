import type { StudentScreeningRecord } from '../types';
import {
  ACADEMIC_STATUS_CODES,
  FOLLOWUP_ATTENDANCE_CODES,
  FOLLOWUP_PHONE_ATTEMPTS_MAX,
  FOLLOWUP_PROVIDER_CODES,
  FOLLOWUP_TRANSFER_DROPOUT_CODES,
  REF_TARGET_CODES,
  SPECTACLES_DISPENSED_SOURCE_CODES,
} from '../constants/protocolV64';

export {
  ACADEMIC_STATUS_CODES,
  FOLLOWUP_ATTENDANCE_CODES,
  FOLLOWUP_PHONE_ATTEMPTS_MAX,
  FOLLOWUP_PROVIDER_CODES,
  FOLLOWUP_TRANSFER_DROPOUT_CODES,
  REF_TARGET_CODES,
  SPECTACLES_DISPENSED_SOURCE_CODES,
};

export const SUPERVISOR_PROTOCOL_COLUMNS = [
  'follow_up_status',
  'followup_attendance_status',
  'followup_provider_type',
  'followup_diagnostic_done',
  'followup_transfer_dropout_flag',
  'followup_phone_attempts',
  'tier2_cycloplegic_done',
  'spectacles_prescribed',
  'spectacles_prescribed_fitted',
  'spectacles_dispensed_source',
  'days_to_dispensing',
  'academic_status_note',
  'ref_specialist_id',
  'ref_target_acuity_refractive',
  'ref_target_strabismus',
  'ref_target_ptosis',
  'ref_target_external_eye',
  'gold_standard_confirmed',
  'gold_standard_method',
  'gold_standard_examiner_id',
  'gold_standard_date',
  'gold_standard_criteria',
  'gold_standard_masked',
] as const;

const isOneOf = <T extends number>(value: unknown, allowed: readonly T[]): boolean =>
  typeof value === 'number' && Number.isInteger(value) && allowed.includes(value as T);

const isBinary = (value: unknown): boolean => value === 0 || value === 1;

/**
 * Shared validation for both supervisor entry screens. It returns an Arabic
 * error message when the record violates the Protocol v6.4 code domains
 * (Attendance 0..5 · Transfer/Dropout 0..2 · Dispensed Source 0..3 ·
 * Phone Attempts 0..3 · Academic Status 0..2 · Ref_Target 0/1/2/8/9).
 */
export function validateSupervisorUpdate(record: StudentScreeningRecord): string | null {
  const goldStatus = record.Gold_Standard_Confirmed ?? 99;
  if (![0, 1, 99].includes(goldStatus)) {
    return 'قيمة نتيجة المعيار المرجعي غير صالحة.';
  }

  if (goldStatus === 0 || goldStatus === 1) {
    if (!record.Gold_Standard_Method?.trim()
      || !record.Gold_Standard_Examiner_ID?.trim()
      || !record.Gold_Standard_Date?.trim()
      || !record.Gold_Standard_Criteria?.trim()) {
      return 'أدخل طريقة المرجع ومعياره والفاحص وتاريخ التحقق قبل تسجيل النتيجة.';
    }
    if (Number.isNaN(Date.parse(record.Gold_Standard_Date))) {
      return 'تحقق من تاريخ التحقق المرجعي.';
    }
  }

  if (!isOneOf(record.FollowUp_Status, [0, 1, 2, 3] as const)) {
    return 'قيمة حالة المتابعة خارج نطاق البروتوكول (0–3).';
  }
  if (record.Spectacles_Prescribed_Fitted !== undefined
    && !isOneOf(record.Spectacles_Prescribed_Fitted, [0, 1] as const)) {
    return 'قيمة تجهيز النظارة يجب أن تكون 0 أو 1.';
  }
  if (!isOneOf(record.Ref_Target_Acuity_Refractive ?? 9, REF_TARGET_CODES)
    || !isOneOf(record.Ref_Target_Strabismus ?? 9, REF_TARGET_CODES)
    || !isOneOf(record.Ref_Target_Ptosis ?? 9, REF_TARGET_CODES)
    || !isOneOf(record.Ref_Target_External_Eye ?? 9, REF_TARGET_CODES)) {
    return 'أحد مجالات المعيار المرجعي خارج نطاق البروتوكول (0، 1، 2، 8، 9).';
  }
  // Protocol v6.4: 0=Not Referred, 1=Attended, 2=Refused, 3=Unable to Contact,
  // 4=Pending, 5=True Loss. Legacy 8/9 sentinels are no longer valid.
  if (record.FollowUp_Attendance_Status !== undefined
    && !isOneOf(record.FollowUp_Attendance_Status, FOLLOWUP_ATTENDANCE_CODES)) {
    return 'قيمة حضور المتابعة خارج نطاق البروتوكول v6.4 (0–5).';
  }
  if (record.FollowUp_Provider_Type !== undefined
    && !isOneOf(record.FollowUp_Provider_Type, FOLLOWUP_PROVIDER_CODES)) {
    return 'قيمة مقدم المتابعة خارج نطاق البروتوكول (0–3).';
  }
  if (!isBinary(record.FollowUp_Diagnostic_Done ?? 0)
    || !isBinary(record.Tier2_Cycloplegic_Done ?? 0)
    || !isBinary(record.Spectacles_Prescribed ?? 0)) {
    return 'إحدى حقول المتابعة الثنائية يجب أن تكون 0 أو 1.';
  }
  // Protocol v6.4: 0=Enrolled, 1=Transferred, 2=Dropped out.
  if (record.FollowUp_Transfer_Dropout_Flag !== undefined
    && !isOneOf(record.FollowUp_Transfer_Dropout_Flag, FOLLOWUP_TRANSFER_DROPOUT_CODES)) {
    return 'قيمة النقل/التسرب خارج نطاق البروتوكول v6.4 (0–2).';
  }
  // Protocol v6.4: 0=No, 1=Gov Workshop, 2=Workshop In-Production, 3=Private.
  if (record.Spectacles_Dispensed_Source !== undefined
    && !isOneOf(record.Spectacles_Dispensed_Source, SPECTACLES_DISPENSED_SOURCE_CODES)) {
    return 'قيمة مصدر صرف النظارة خارج نطاق البروتوكول v6.4 (0–3).';
  }
  const phoneAttempts = record.FollowUp_Phone_Attempts;
  if (phoneAttempts !== undefined && phoneAttempts !== null
    && (!Number.isInteger(phoneAttempts) || phoneAttempts < 0 || phoneAttempts > FOLLOWUP_PHONE_ATTEMPTS_MAX)) {
    return `عدد محاولات الاتصال يجب أن يكون عدداً صحيحاً بين 0 و${FOLLOWUP_PHONE_ATTEMPTS_MAX}.`;
  }
  // Protocol v6.4: 0=Regular, 1=Repeating, 2=Dropout. Legacy Arabic free-text
  // notes from pre-v6.4 records remain readable and are not rejected here.
  const academicNote = record.Academic_Status_Note;
  if (academicNote !== undefined && academicNote !== null
    && !isOneOf(academicNote, ACADEMIC_STATUS_CODES)) {
    if (typeof academicNote === 'number') {
      return 'قيمة الحالة الدراسية خارج نطاق البروتوكول v6.4 (0–2).';
    }
  }
  const daysToDispensing = record.Days_to_Dispensing;
  if (daysToDispensing !== null && daysToDispensing !== undefined
    && (!Number.isInteger(daysToDispensing) || daysToDispensing < 0 || daysToDispensing > 3650)) {
    return 'عدد أيام الصرف يجب أن يكون عدداً صحيحاً بين 0 و3650.';
  }
  if (record.Gold_Standard_Masked
    && !['YES', 'NO', 'UNKNOWN'].includes(record.Gold_Standard_Masked)) {
    return 'قيمة التعمية المرجعية غير صالحة.';
  }

  return null;
}
