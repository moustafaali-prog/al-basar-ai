/**
 * Protocol v6.4 — Cloud sync orchestration hook (Phase 5 decomposition).
 *
 * Owns the sync in-flight guard, the syncing flag, the offline-outbox pending
 * count, and the push/pull orchestration (records → Supabase, then drain the
 * IndexedDB outbox). This is a verbatim move of the former inline `App.tsx`
 * logic — no behaviour change (Law 1).
 *
 * `recordsRef` is read instead of closing over `records`, so the sync/pull
 * callbacks always see the latest dataset without re-creating on every edit.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import type { StudentScreeningRecord } from '../types';
import type { CloudAuthUser } from '../utils/supabaseAuth';
import { isSupabaseConfigured } from '../utils/supabaseConfig';
import { normalizeParticipantId } from '../utils/recordIdentity';
import { outboxPendingCount } from '../utils/syncOutbox';

type Notify = (message: string, tone?: 'info' | 'success' | 'error') => void;

export interface UseCloudSyncDeps {
  isOnline: boolean;
  cloudUser: CloudAuthUser | null;
  isAdminSession: boolean;
  recordsRef: React.MutableRefObject<StudentScreeningRecord[]>;
  setRecords: React.Dispatch<React.SetStateAction<StudentScreeningRecord[]>>;
  persistRecords: (next: StudentScreeningRecord[]) => Promise<boolean>;
  notify: Notify;
}

export interface CloudSync {
  isSyncing: boolean;
  outboxPending: number;
  refreshOutboxCount: () => Promise<void>;
  syncLocalRecordsToCloud: (compact?: boolean, sourceRecords?: StudentScreeningRecord[]) => Promise<void>;
  pullLatestFromCloud: () => Promise<void>;
}

const isAuthError = (message: string): boolean => /jwt|401|403|token|expired|session|صلاحية/i.test(message);

export function useCloudSync({
  isOnline,
  cloudUser,
  isAdminSession,
  recordsRef,
  setRecords,
  persistRecords,
  notify,
}: UseCloudSyncDeps): CloudSync {
  const [isSyncing, setIsSyncing] = useState(false);
  const [outboxPending, setOutboxPending] = useState(0);
  const syncInFlightRef = useRef(false);

  const refreshOutboxCount = useCallback(async () => {
    try {
      setOutboxPending(await outboxPendingCount());
    } catch {
      setOutboxPending(0);
    }
  }, []);

  const pullLatestFromCloud = useCallback(async () => {
    if (!isOnline) {
      notify('وضع العمل بدون إنترنت. لا يمكن سحب أحدث السجلات.', 'info');
      return;
    }
    if (!isSupabaseConfigured()) {
      notify('سحابة المشرف غير مُعدة.', 'info');
      return;
    }
    setIsSyncing(true);
    try {
      const { fetchScreeningRecords } = await import('../utils/supabaseClient');
      const incoming = await fetchScreeningRecords();
      if (incoming.length === 0) {
        notify('لا توجد سجلات في السحابة.', 'info');
        return;
      }
      const incomingById = new Map(
        incoming.map((record) => [normalizeParticipantId(record.Child_ID), record]),
      );
      const localIds = new Set<string>();
      const merged = recordsRef.current.map((localRecord) => {
        const key = normalizeParticipantId(localRecord.Child_ID);
        localIds.add(key);
        const cloudRecord = incomingById.get(key);
        // Pending local work always wins over an older cloud snapshot.
        if (localRecord._syncStatus !== 'synced') return localRecord;
        return cloudRecord ?? localRecord;
      });
      for (const cloudRecord of incoming) {
        const key = normalizeParticipantId(cloudRecord.Child_ID);
        if (!localIds.has(key)) merged.push(cloudRecord);
      }
      if (await persistRecords(merged)) setRecords(merged);
      notify(`تم سحب ${incoming.length} سجل من السحابة ودمجها محلياً.`, 'success');
    } catch (e) {
      console.error(e);
      notify(`فشل سحب السجلات من السحابة: ${e instanceof Error ? e.message : String(e)}`, 'error');
    } finally {
      setIsSyncing(false);
    }
  }, [isOnline, notify, persistRecords, recordsRef, setRecords]);

  const syncLocalRecordsToCloud = useCallback(async (
    compact = false,
    sourceRecords?: StudentScreeningRecord[],
  ) => {
    if (!isOnline) {
      notify(compact ? '⚠️ لا يوجد اتصال بالإنترنت.' : 'وضع العمل بدون إنترنت. المزامنة متاحة عند الاتصال.', 'info');
      return;
    }
    if (!isSupabaseConfigured()) {
      notify('سحابة المشرف غير مُعدة. راجع إعدادات Supabase في لوحة المشرف.', 'info');
      return;
    }
    if (syncInFlightRef.current) {
      if (!compact) notify('المزامنة قيد التنفيذ بالفعل.', 'info');
      return;
    }
    if (!cloudUser || cloudUser.id.startsWith('local-')) {
      notify(
        compact
          ? '⚠️ سجّل الدخول إلى حساب مشرف قبل المزامنة السحابية.'
          : 'المزامنة السحابية تتطلب حساباً موثقاً: سجل الدخول لمزامنة سجلاتك مع سحابة المشرف، أو واصل الفحص محلياً.',
        'info',
      );
      return;
    }

    const { getSupabaseClient, upsertScreeningRecord, enqueueRecordSync, flushSyncOutbox } =
      await import('../utils/supabaseClient');
    const client = getSupabaseClient();
    if (!client) {
      notify('تعذر تهيئة عميل Supabase.', 'error');
      return;
    }

    setIsSyncing(true);
    syncInFlightRef.current = true;
    try {
      const pending = (sourceRecords ?? recordsRef.current).filter((r) => r._syncStatus !== 'synced');
      if (pending.length === 0) {
        if (isAdminSession) {
          await pullLatestFromCloud();
        } else {
          notify(compact ? '✅ تمت المزامنة — لا توجد سجلات معلّقة.' : 'لا توجد سجلات بانتظار المزامنة.', 'success');
        }
        setIsSyncing(false);
        return;
      }
      let syncedCount = 0;
      const syncedIds = new Set<string>();
      const droppedColumns = new Set<string>();
      let lastError = '';

      // IRB Option A: the eye photo is never uploaded; eye_photo_url stays null.
      for (const rec of pending) {
        const ownerId = rec.Owner_ID || cloudUser.id;
        try {
          const diag = await upsertScreeningRecord(rec, ownerId);
          diag.droppedColumns?.forEach((column) => droppedColumns.add(column));
          if ((diag.droppedColumns?.length ?? 0) > 0) {
            lastError = `أعمدة غير موجودة في Supabase: ${diag.droppedColumns?.join('، ')}`;
            console.error('Supabase schema mismatch', rec.Child_ID, lastError);
            continue;
          }
          syncedIds.add(rec.Child_ID);
          syncedCount++;
        } catch (error) {
          lastError = error instanceof Error ? error.message : String(error);
          console.error('Supabase upsert error', rec.Child_ID, lastError);
          if (!isAuthError(lastError)) {
            try {
              await enqueueRecordSync(rec, ownerId);
            } catch {
              // The local record stays `pending` — nothing is ever dropped.
            }
          }
        }
      }

      if (syncedCount > 0) {
        const next = (sourceRecords ?? recordsRef.current).map((r) =>
          syncedIds.has(r.Child_ID) ? { ...r, _syncStatus: 'synced' as const } : r,
        );
        if (await persistRecords(next)) setRecords(next);
        const failedCount = pending.length - syncedCount;
        const droppedNote = droppedColumns.size > 0
          ? ` حقول غير موجودة في جدول Supabase وتم تجاوزها: ${Array.from(droppedColumns).join('، ')}. نفّذ supabase/schema.sql لتفعيلها.`
          : '';
        if (compact) {
          const authExpired = isAuthError(lastError);
          notify(
            failedCount > 0
              ? (authExpired
                  ? `⚠️ تمت مزامنة ${syncedCount} سجل — توقفت ${failedCount} بسبب انتهاء جلسة الدخول (JWT). أعد تسجيل الدخول.`
                  : `⚠️ تمت مزامنة ${syncedCount} سجل — تعذر مزامنة ${failedCount}.`)
              : '✅ تمت المزامنة',
            failedCount > 0 || droppedColumns.size > 0 ? 'info' : 'success',
          );
        } else {
          notify(
            `تمت مزامنة ${syncedCount} سجل مع سحابة المشرف.${failedCount > 0 ? ` تعذر مزامنة ${failedCount} سجل: ${lastError}` : ''}${droppedNote}`,
            failedCount > 0 || droppedColumns.size > 0 ? 'info' : 'success',
          );
        }
      } else {
        const authExpired = isAuthError(lastError);
        notify(
          authExpired
            ? 'انتهت صلاحية جلسة الدخول (JWT). أعد تسجيل الدخول من زر الحساب ثم أعد المزامنة — سجلاتك محفوظة محلياً.'
            : `فشلت المزامنة: ${lastError || 'تحقق من الاتصال وإعدادات Supabase.'}`,
          'error',
        );
      }

      if (isAdminSession) {
        await pullLatestFromCloud();
      }

      // Phase 3: drain the offline outbox (records / SUS / QA duplicates).
      try {
        const outbox = await flushSyncOutbox();
        if (outbox.flushed > 0) {
          notify(`تمت مزامنة ${outbox.flushed} عنصر مؤجل من صندوق المزامنة.`, 'success');
        }
      } catch {
        // The queue keeps its backoff state; retried on the next sync.
      }
      void refreshOutboxCount();
    } catch (e) {
      console.error(e);
      notify(`خطأ أثناء المزامنة: ${e instanceof Error ? e.message : String(e)}`, 'error');
    } finally {
      syncInFlightRef.current = false;
      setIsSyncing(false);
    }
  }, [cloudUser, isAdminSession, isOnline, notify, persistRecords, pullLatestFromCloud, recordsRef, refreshOutboxCount, setRecords]);

  // Keep the pending count fresh whenever the dataset or online state changes.
  useEffect(() => {
    void refreshOutboxCount();
  }, [isOnline, refreshOutboxCount]);

  return { isSyncing, outboxPending, refreshOutboxCount, syncLocalRecordsToCloud, pullLatestFromCloud };
}
