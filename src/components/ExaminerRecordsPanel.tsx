import React, { useMemo } from 'react';
import { Archive, Download, HardDriveDownload, Users } from 'lucide-react';

import type { StudentScreeningRecord } from '../types';
import { generateSPSS_CSV } from '../utils/acuityMath';
import { useFeedback } from './FeedbackProvider';

interface ExaminerRecordsPanelProps {
  /** Every record stored on this device (local + already-synced). */
  records: StudentScreeningRecord[];
  /** The signed-in Supabase account id, when there is one. */
  ownerId?: string | null;
  /** The stable device identifier of this handset. */
  deviceId?: string | null;
  /** ISO timestamp of the last local JSON backup export. */
  lastBackupAt?: string;
  /** Called right after a JSON backup is written, with its timestamp. */
  onBackupExported?: (timestamp: string) => void;
}

/**
 * The examiner's own dataset.
 *
 * An examiner only ever sees the rows this device produced (or the rows this
 * account owns). The cloud-side equivalent is enforced by PostgreSQL RLS —
 * this panel is only the client-side mirror of that rule.
 */
export const ExaminerRecordsPanel: React.FC<ExaminerRecordsPanelProps> = ({
  records,
  ownerId,
  deviceId,
  lastBackupAt,
  onBackupExported,
}) => {
  const { notify } = useFeedback();

  const ownRecords = useMemo(
    () =>
      records.filter((record) => {
        if (ownerId && record.Owner_ID) return record.Owner_ID === ownerId;
        if (deviceId && record.Device_ID) return record.Device_ID === deviceId;
        // A record with no attribution at all was produced on this device.
        return !record.Owner_ID && !record.Device_ID;
      }),
    [records, ownerId, deviceId],
  );

  /** Records that are still waiting for the next cloud sync. */
  const unsyncedCount = useMemo(
    () => ownRecords.filter((record) => (record._syncStatus ?? 'pending') !== 'synced').length,
    [ownRecords],
  );

  const handleDownload = (includeChildName = false) => {
    if (ownRecords.length === 0) {
      notify('لا توجد سجلات لتصديرها بعد.', 'info');
      return;
    }
    const csv = generateSPSS_CSV(ownRecords, { includeChildName });
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const suffix = includeChildName ? '_with_names' : '';
    const link = document.createElement('a');
    link.href = url;
    link.download = `AlBasar_MyRecords_${new Date().toISOString().slice(0, 10)}${suffix}.csv`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify(`تم تصدير ${ownRecords.length} سجل${includeChildName ? ' (مع الأسماء)' : ''} إلى ملف CSV (UTF-8 BOM).`, 'success');
  };

  /**
   * One-tap JSON backup.
   *
   * The backup is the examiner's own safety net: it stays on the phone (or in
   * any cloud drive the examiner chooses) and can be re-imported from the
   * master database screen at any time.
   */
  const handleBackup = () => {
    if (ownRecords.length === 0) {
      notify('لا توجد سجلات لنسخها احتياطياً بعد.', 'info');
      return;
    }
    const timestamp = new Date().toISOString();
    const payload = JSON.stringify(
      { format: 'albasar-backup-v5.2', exportedAt: timestamp, records: ownRecords },
      null,
      2,
    );
    const blob = new Blob([payload], { type: 'application/json;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `AlBasar_Backup_${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    onBackupExported?.(timestamp);
    notify(`تم إنشاء نسخة احتياطية (${ownRecords.length} سجل).`, 'success');
  };

  const backupLabel = lastBackupAt
    ? new Date(lastBackupAt).toLocaleString('ar-IQ', { dateStyle: 'short', timeStyle: 'short' })
    : 'لم تُنشأ بعد';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
          <Users size={16} className="text-blue-600" aria-hidden="true" />
          سجلاتي على هذا الجهاز
          <span className="rounded-lg bg-blue-50 px-2 py-0.5 text-xs font-mono text-blue-800">
            {ownRecords.length}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold ${
              unsyncedCount > 0 ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'
            }`}
            title={unsyncedCount > 0 ? 'سجلات بانتظار المزامنة السحابية' : 'كل السجلات مزامنة'}
          >
            <HardDriveDownload size={13} aria-hidden="true" />
            غير مزامن: {unsyncedCount}
          </span>
          <span
            className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-bold text-slate-600"
            title="تاريخ آخر نسخة احتياطية محلية"
          >
            <Archive size={13} aria-hidden="true" />
            آخر نسخة: {backupLabel}
          </span>
          <button
            type="button"
            onClick={handleBackup}
            disabled={ownRecords.length === 0}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition"
          >
            <Archive size={14} aria-hidden="true" />
            نسخة JSON
          </button>
          <button
            type="button"
            onClick={() => handleDownload(false)}
            disabled={ownRecords.length === 0}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2 text-xs font-bold text-white hover:bg-blue-800 disabled:opacity-50 transition"
            title="ملف SPSS التحليلي: 79 عموداً بدون أسماء (متوافق مع IRB)"
          >
            <Download size={14} aria-hidden="true" />
            تنزيل SPSS (بدون أسماء)
          </button>
          <button
            type="button"
            onClick={() => handleDownload(true)}
            disabled={ownRecords.length === 0}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-50 transition"
            title="كشف مطابقة المركز: 80 عموداً تشمل اسم الطالب (للمطابقة فقط)"
          >
            <Download size={14} aria-hidden="true" />
            تنزيل مطابقة (بالأسماء)
          </button>
        </div>
      </div>

      {ownRecords.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-xs text-slate-500">
          لا توجد سجلات بعد على هذا الجهاز. ابدأ الفحص من تبويب «تسجيل».
        </p>
      ) : (
        <div className="rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
          <div className="overflow-x-auto max-h-[55vh]">
            <table className="w-full text-xs text-center border-collapse">
              <thead className="bg-slate-100 text-slate-700 sticky top-0 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-3 font-bold">كود التلميذ</th>
                  <th className="py-2.5 px-3 font-bold">اسم الطالب</th>
                  <th className="py-2.5 px-3 font-bold">المدرسة</th>
                  <th className="py-2.5 px-3 font-bold">الفاحص</th>
                  <th className="py-2.5 px-3 font-bold">الإحالة</th>
                  <th className="py-2.5 px-3 font-bold">المزامنة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700 font-mono">
                {ownRecords.map((record) => (
                  <tr key={record.Child_ID} className="hover:bg-blue-50/40 transition">
                    <td className="py-2 px-3 font-bold text-blue-900">{record.Child_ID}</td>
                    <td className="py-2 px-3 font-sans">{record.Child_Name || '—'}</td>
                    <td className="py-2 px-3 font-sans">{record.School_Name || '—'}</td>
                    <td className="py-2 px-3 font-sans">
                      {record.Examiner_Full_Name || record.Examiner_ID || '—'}
                    </td>
                    <td className="py-2 px-3 font-sans">
                      <span
                        className={`inline-block rounded px-2 py-0.5 text-[10px] font-bold ${
                          record.Final_Triage_Referral === 1
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {record.Final_Triage_Referral === 1 ? 'مُحال' : 'لا توجد إحالة'}
                      </span>
                    </td>
                    <td className="py-2 px-3 font-sans text-[10px]">
                      <span
                        className={`rounded px-2 py-0.5 font-bold ${
                          (record._syncStatus ?? 'pending') === 'synced'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {(record._syncStatus ?? 'pending') === 'synced' ? '☁️ تمت' : '⏳ بانتظار'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <p className="text-[11px] text-slate-500">
        هذه السجلات تخصك أنت فقط. لا يستطيع أي فاحص آخر قراءتها من السحابة — الحماية مفروضة
        بسياسات RLS على مستوى قاعدة البيانات، لا في واجهة التطبيق.
      </p>
    </div>
  );
};
