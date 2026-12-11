/**
 * IndexedDB-backed store for the local master dataset.
 *
 * Rationale: the master records (one JSON object per child) used to live in
 * `localStorage`, whose quota is ~5 MB per origin. A busy school morning can
 * produce hundreds of records, and the moment the quota is hit the exam
 * silently stops saving — the worst possible failure for a clinical study.
 * IndexedDB has no practical size limit, stores structured clones natively
 * (no JSON round-trip), and survives an app reload.
 *
 * Design rules:
 *  - **Never lose a record.** Writes are transactional per batch and the
 *    caller is told whether the write actually landed.
 *  - **Self-healing.** If the database file exists but the object store does
 *    not (older build, another tool opened the name first), the connection is
 *    closed and reopened one version higher so the store is created.
 *  - **Graceful degradation.** Every public function resolves to a safe value
 *    when IndexedDB is unavailable (iOS private browsing, blocked storage),
 *    so the caller can fall back to the `localStorage` mirror.
 *
 * The `localStorage` mirror (`albasar_master_records_v3`) is kept as a
 * lightweight secondary copy: it holds the small subset of fields needed to
 * recover a session after a browser restart and is the fallback store when
 * IndexedDB cannot be opened.
 */

import type { StudentScreeningRecord } from '../types';

const DB_NAME = 'albasar_master_db';
const DB_VERSION = 1;
const STORE_NAME = 'records';

let dbPromise: Promise<IDBDatabase | null> | null = null;

/** Runtime guard for a value that TypeScript types as `string`. */
const normalizeKey = (value: unknown): string =>
  typeof value === 'string' ? value.trim() : '';

/**
 * Opens the master database and guarantees that the `records` object store
 * exists (keyed by `Child_ID`).
 */
const openDatabase = (): Promise<IDBDatabase | null> => {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    const tryOpen = (version: number) => {
      let request: IDBOpenDBRequest;
      try {
        request = indexedDB.open(DB_NAME, version);
      } catch {
        resolve(null);
        return;
      }
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'Child_ID' });
        }
      };
      request.onsuccess = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.close();
          if (version < DB_VERSION + 8) {
            tryOpen(version + 1);
            return;
          }
          resolve(null);
          return;
        }
        resolve(db);
      };
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    };

    tryOpen(DB_VERSION);
  });

  return dbPromise;
};

/** True when the browser exposes IndexedDB (Safari private mode may not). */
export function isRecordStoreAvailable(): boolean {
  return typeof indexedDB !== 'undefined';
}

/**
 * Reads every stored record.
 *
 * @returns the records, or `null` when IndexedDB is unavailable (the caller
 *          must then use the `localStorage` mirror).
 */
export async function loadAllRecords(): Promise<StudentScreeningRecord[] | null> {
  const db = await openDatabase();
  if (!db) return null;

  return new Promise<StudentScreeningRecord[] | null>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const request = tx.objectStore(STORE_NAME).getAll();
      request.onsuccess = () => {
        const rows = (request.result ?? []) as StudentScreeningRecord[];
        resolve(rows.filter((row) => row && typeof row === 'object' && normalizeKey(row.Child_ID)));
      };
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/**
 * Stores (or replaces) one record.
 */
export async function saveRecord(record: StudentScreeningRecord): Promise<boolean> {
  const key = normalizeKey(record?.Child_ID);
  if (!key) return false;
  const db = await openDatabase();
  if (!db) return false;

  return new Promise<boolean>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put({ ...record, Child_ID: key });
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

/**
 * Stores a whole batch of records in a single transaction.
 *
 * A failed batch leaves the previous state untouched — the caller keeps
 * working from the in-memory list and can retry.
 */
export async function saveRecords(records: StudentScreeningRecord[]): Promise<boolean> {
  const rows = (records ?? []).filter((row) => row && normalizeKey(row?.Child_ID));
  if (rows.length === 0) return true;
  const db = await openDatabase();
  if (!db) return false;

  return new Promise<boolean>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      rows.forEach((row) => store.put({ ...row, Child_ID: normalizeKey(row.Child_ID) }));
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

/** Removes one record (used when a child is deleted from the local dataset). */
export async function deleteRecord(childId: string): Promise<void> {
  const key = normalizeKey(childId);
  if (!key) return;
  const db = await openDatabase();
  if (!db) return;
  try {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(key);
  } catch {
    // Non-fatal: the record simply stays in the store.
  }
}

/** Removes every record (used by the explicit "clear local data" action). */
export async function clearRecords(): Promise<void> {
  const db = await openDatabase();
  if (!db) return;
  try {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).clear();
  } catch {
    // Non-fatal.
  }
}
