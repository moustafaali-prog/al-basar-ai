/**
 * Protocol v6.4 — Local master-dataset hook (Phase 5 decomposition).
 *
 * Owns the `records` state plus the IndexedDB-primary / localStorage-mirror
 * persistence helpers and the on-mount hydration migration. Behaviour is a
 * verbatim move of the former inline `App.tsx` logic (Law 1: no clinical or
 * workflow change) — extracted so `App.tsx` stays a thin orchestrator.
 */
import { useCallback, useEffect, useState } from 'react';

import type { StudentScreeningRecord } from '../types';
import { loadAllRecords, saveRecords } from '../utils/recordStore';

const MIRROR_KEY = 'albasar_master_records_v3';

type Notify = (message: string, tone?: 'info' | 'success' | 'error') => void;

const readLocalMirror = (): StudentScreeningRecord[] => {
  try {
    const saved = localStorage.getItem(MIRROR_KEY);
    if (!saved) return [];
    const parsed = JSON.parse(saved);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((row) => row && typeof row === 'object' && typeof row.Child_ID === 'string');
  } catch {
    return [];
  }
};

const writeLocalMirror = (next: StudentScreeningRecord[]): boolean => {
  try {
    localStorage.setItem(MIRROR_KEY, JSON.stringify(next));
    return true;
  } catch {
    // Quota exceeded (5 MB) — IndexedDB still holds the full dataset.
    return false;
  }
};

/**
 * Merge two record lists by `Child_ID`. A record that is still `pending`
 * always wins over a `synced` copy, so an offline edit can never be
 * overwritten by an older cloud snapshot.
 */
export const mergeRecordLists = (
  primary: StudentScreeningRecord[],
  secondary: StudentScreeningRecord[],
): StudentScreeningRecord[] => {
  const merged = new Map<string, StudentScreeningRecord>();
  for (const record of [...primary, ...secondary]) {
    if (!record || typeof record.Child_ID !== 'string') continue;
    const key = record.Child_ID.trim();
    if (!key) continue;
    const existing = merged.get(key);
    if (!existing) {
      merged.set(key, record);
      continue;
    }
    const existingPending = existing._syncStatus !== 'synced';
    const incomingPending = record._syncStatus !== 'synced';
    merged.set(key, incomingPending && !existingPending ? record : existing);
  }
  return Array.from(merged.values());
};

export interface RecordsStore {
  records: StudentScreeningRecord[];
  setRecords: React.Dispatch<React.SetStateAction<StudentScreeningRecord[]>>;
  recordsReady: boolean;
  persistRecords: (next: StudentScreeningRecord[]) => Promise<boolean>;
}

export function useRecordsStore(notify: Notify): RecordsStore {
  const [records, setRecords] = useState<StudentScreeningRecord[]>([]);
  const [recordsReady, setRecordsReady] = useState<boolean>(false);

  const persistRecords = useCallback(async (next: StudentScreeningRecord[]): Promise<boolean> => {
    const mirrored = writeLocalMirror(next);
    const indexed = await saveRecords(next).catch(() => false);
    if (!indexed && !mirrored) {
      notify('تعذر حفظ البيانات محلياً؛ لم تُعتمد التغييرات. تحقق من مساحة التخزين وصدّر نسخة احتياطية.', 'error');
      return false;
    }
    return true;
  }, [notify]);

  // Hydrate on mount: read IndexedDB, merge the legacy localStorage mirror
  // (migration) and write the union back. Nothing is deleted from the legacy
  // key, so a crash mid-migration cannot lose data.
  useEffect(() => {
    let cancelled = false;
    const hydrate = async () => {
      const localRows = readLocalMirror();
      const indexedRows = await loadAllRecords().catch(() => null);
      if (cancelled) return;
      if (indexedRows === null) {
        setRecords(localRows);
        setRecordsReady(true);
        return;
      }
      const merged = mergeRecordLists(indexedRows, localRows);
      setRecords(merged);
      await persistRecords(merged).catch(() => false);
      if (!cancelled) setRecordsReady(true);
    };
    void hydrate();
    return () => {
      cancelled = true;
    };
  }, [persistRecords]);

  return { records, setRecords, recordsReady, persistRecords };
}
