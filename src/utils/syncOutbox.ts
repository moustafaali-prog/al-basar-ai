/**
 * ============================================================
 * Protocol v6.4 — Offline sync outbox (Phase 3)
 * ============================================================
 *
 * Durable, idempotent queue for the four synced entities:
 *   `record`            → `student_screening_records` (mapped row on flush)
 *   `sus`               → `sus_evaluations`
 *   `specialist_qa`     → `specialist_qa_duplicates`
 *   `phcc_verification` → `submit_phcc_verification` RPC (blinded reference
 *                         + Visit-2 update; carries NO school scores)
 *
 * Storage decision (Gate-approved): the outbox lives in **IndexedDB**
 * (`albasar_sync_outbox_db`), NOT in `localStorage` — the 5 MB quota is too
 * small for a full school morning and `localStorage` must never receive a
 * `Child_Name`. If IndexedDB is unavailable the queue degrades to a
 * non-persistent in-memory store so the clinical workflow is never blocked.
 *
 * Retry policy: exponential backoff 30s → 60s → 120s … capped at 16 minutes.
 * Entries are keyed by `kind:payloadKey`, so re-enqueueing the same child /
 * evaluation replaces the payload in place (idempotent, no duplicates).
 *
 * This module is storage-only: it never imports the Supabase SDK, so Node
 * tests can drive it through `createMemoryOutboxStore()`.
 */

export type OutboxKind = 'record' | 'sus' | 'specialist_qa' | 'phcc_verification';

export interface OutboxEntry {
  /** `${kind}:${payloadKey}` — the idempotency key. */
  id: string;
  kind: OutboxKind;
  /** Stable entity key: `Child_ID` / SUS evaluation id / QA `Child_ID`. */
  payloadKey: string;
  /** Raw entity (record / SUS evaluation / QA duplicate), mapped at flush time. */
  payload: unknown;
  /** Supabase account that owns the row (`auth.uid()`); null = server default. */
  ownerId?: string | null;
  /** Completed failed attempts (drives the backoff). */
  attempts: number;
  /** Epoch ms when the entry becomes eligible for the next attempt. */
  nextAttemptAt: number;
  lastError: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface OutboxStore {
  getAll(): Promise<OutboxEntry[]>;
  put(entry: OutboxEntry): Promise<void>;
  delete(id: string): Promise<void>;
  clear(): Promise<void>;
}

const OUTBOX_DB_NAME = 'albasar_sync_outbox_db';
const OUTBOX_STORE_NAME = 'outbox';
const OUTBOX_DB_VERSION = 1;

/** First retry after 30 seconds; doubles each failure… */
export const OUTBOX_BACKOFF_BASE_MS = 30_000;
/** …capped at 16 minutes so a dead endpoint is retried ~4×/hour, not hammered. */
export const OUTBOX_BACKOFF_MAX_MS = 960_000;

/** Exponential backoff for the Nth failed attempt (N >= 1). */
export function outboxBackoffDelayMs(attempts: number): number {
  const safeAttempts = Number.isFinite(attempts) && attempts >= 1 ? Math.floor(attempts) : 1;
  return Math.min(OUTBOX_BACKOFF_MAX_MS, OUTBOX_BACKOFF_BASE_MS * 2 ** (safeAttempts - 1));
}

export function outboxEntryId(kind: OutboxKind, payloadKey: string): string {
  return `${kind}:${payloadKey}`;
}

/* ------------------------------------------------------------------ *
 * Pluggable store (IndexedDB default, memory for tests/fallback)
 * ------------------------------------------------------------------ */

let activeStore: OutboxStore | null = null;

/** Swaps the backing store (used by Node tests with the memory store). */
export function setOutboxStore(store: OutboxStore): void {
  activeStore = store;
}

async function getStore(): Promise<OutboxStore> {
  if (activeStore) return activeStore;
  activeStore = await openIndexedDbOutboxStore().catch(() => createMemoryOutboxStore());
  return activeStore;
}

function openIndexedDbOutboxStore(): Promise<OutboxStore> {
  return new Promise<OutboxStore>((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const request = indexedDB.open(OUTBOX_DB_NAME, OUTBOX_DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(OUTBOX_STORE_NAME)) {
        db.createObjectStore(OUTBOX_STORE_NAME, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      const runWrite = (mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest): Promise<void> =>
        new Promise((resolveWrite, rejectWrite) => {
          const tx = db.transaction(OUTBOX_STORE_NAME, mode);
          const request = run(tx.objectStore(OUTBOX_STORE_NAME));
          request.onsuccess = () => resolveWrite();
          request.onerror = () => rejectWrite(request.error ?? new Error('Outbox write failed'));
        });
      resolve({
        getAll: () =>
          new Promise<OutboxEntry[]>((resolveGet, rejectGet) => {
            const tx = db.transaction(OUTBOX_STORE_NAME, 'readonly');
            const request = tx.objectStore(OUTBOX_STORE_NAME).getAll();
            request.onsuccess = () => resolveGet((request.result ?? []) as OutboxEntry[]);
            request.onerror = () => rejectGet(request.error ?? new Error('Outbox read failed'));
          }),
        put: (entry) => runWrite('readwrite', (store) => store.put(entry)),
        delete: (id) => runWrite('readwrite', (store) => store.delete(id)),
        clear: () => runWrite('readwrite', (store) => store.clear()),
      });
    };
    request.onerror = () => reject(request.error ?? new Error('Outbox open failed'));
    request.onblocked = () => reject(new Error('Outbox database blocked'));
  });
}

/** Pure in-memory store — Node tests and the no-IndexedDB fallback. */
export function createMemoryOutboxStore(): OutboxStore {
  const memory = new Map<string, OutboxEntry>();
  return {
    getAll: async () => Array.from(memory.values()),
    put: async (entry) => {
      memory.set(entry.id, entry);
    },
    delete: async (id) => {
      memory.delete(id);
    },
    clear: async () => {
      memory.clear();
    },
  };
}

/* ------------------------------------------------------------------ *
 * Queue operations
 * ------------------------------------------------------------------ */

export interface OutboxEnqueueInput {
  kind: OutboxKind;
  payloadKey: string;
  payload: unknown;
  ownerId?: string | null;
  now?: number;
}

/**
 * Enqueues (or replaces) one entry. Idempotent by `kind:payloadKey`: the
 * payload and timestamp are refreshed while the backoff history is kept, so
 * an examiner editing the same child twice offline can never duplicate rows.
 */
export async function enqueueOutboxEntry(input: OutboxEnqueueInput): Promise<OutboxEntry> {
  const store = await getStore();
  const now = input.now ?? Date.now();
  const id = outboxEntryId(input.kind, input.payloadKey);
  const existing = (await store.getAll()).find((entry) => entry.id === id) ?? null;
  const entry: OutboxEntry = {
    id,
    kind: input.kind,
    payloadKey: input.payloadKey,
    payload: input.payload,
    ownerId: input.ownerId ?? null,
    attempts: existing?.attempts ?? 0,
    nextAttemptAt: existing?.nextAttemptAt ?? now,
    lastError: existing?.lastError ?? null,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
  await store.put(entry);
  return entry;
}

/** All queued entries (due or still backing off), oldest attempt first. */
export async function listOutboxEntries(): Promise<OutboxEntry[]> {
  const store = await getStore();
  const all = await store.getAll();
  return all.sort((a, b) => a.nextAttemptAt - b.nextAttemptAt || a.createdAt - b.createdAt);
}

/** Number of entries still waiting for the cloud (due + backing off). */
export async function outboxPendingCount(): Promise<number> {
  const store = await getStore();
  return (await store.getAll()).length;
}

/** Returns up to `limit` entries whose backoff has elapsed. */
export async function takeDueOutboxEntries(now = Date.now(), limit = 25): Promise<OutboxEntry[]> {
  const all = await listOutboxEntries();
  return all.filter((entry) => entry.nextAttemptAt <= now).slice(0, Math.max(1, limit));
}

/** A successful flush removes the entry from the queue. */
export async function markOutboxSucceeded(id: string): Promise<void> {
  const store = await getStore();
  await store.delete(id);
}

/** A failed flush schedules the next attempt with exponential backoff. */
export async function markOutboxFailed(id: string, error: string, now = Date.now()): Promise<void> {
  const store = await getStore();
  const entry = (await store.getAll()).find((item) => item.id === id) ?? null;
  if (!entry) return;
  const attempts = entry.attempts + 1;
  await store.put({
    ...entry,
    attempts,
    nextAttemptAt: now + outboxBackoffDelayMs(attempts),
    lastError: error.slice(0, 500),
    updatedAt: now,
  });
}

/** Clears the whole queue (used on supervisor dataset reset). */
export async function clearOutbox(): Promise<void> {
  const store = await getStore();
  await store.clear();
}
