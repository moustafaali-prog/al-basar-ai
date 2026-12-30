/**
 * IRB Option A-RLS (`RAM-Only` eye photos) — Protocol v6.4 / Law 3.
 *
 * Eye photographs must never be written to IndexedDB, localStorage, Cache
 * Storage, QR codes or Supabase Storage. Earlier builds kept a legacy
 * `albasar_eye_photos` database; this module exposes no write/read API and only
 * removes that legacy database once on application boot.
 */
const LEGACY_DB_NAME = 'albasar_eye_photos';

/** Permanently deletes the retired `albasar_eye_photos` IndexedDB database. */
export async function purgeLegacyEyePhotoStore(): Promise<void> {
  try {
    if (typeof indexedDB === 'undefined' || typeof indexedDB.deleteDatabase !== 'function') return;
    await new Promise<void>((resolve) => {
      let request: IDBOpenDBRequest;
      try {
        request = indexedDB.deleteDatabase(LEGACY_DB_NAME);
      } catch {
        resolve();
        return;
      }
      request.onsuccess = () => resolve();
      request.onerror = () => resolve();
      request.onblocked = () => resolve();
    });
  } catch {
    // Best-effort privacy cleanup; never block the offline screening workflow.
  }
}

/** True when the browser exposes IndexedDB (kept for compatibility checks). */
export function isEyePhotoStoreAvailable(): boolean {
  return typeof indexedDB !== 'undefined';
}
