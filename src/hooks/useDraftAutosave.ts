/**
 * Protocol v6.4 — Active-screening draft autosave hook (Phase 5 decomposition).
 *
 * Owns the three draft refs, the on-mount hydration, the field-change autosave
 * and the mobile visibility/pagehide synchronous flush. This is a verbatim move
 * of the former inline `App.tsx` logic — no behaviour change (Law 1).
 *
 * IRB Option A-RLS: the draft payload never carries `Child_Name` or any eye
 * photo; `buildDraft()` is supplied by the host so the hook stays storage-only.
 */
import { useCallback, useEffect, useRef } from 'react';

import {
  clearScreeningDraft,
  loadScreeningDraft,
  saveScreeningDraft,
  type ActiveScreeningDraft,
} from '../utils/screeningDraft';

type Notify = (message: string, tone?: 'info' | 'success' | 'error') => void;

export interface UseDraftAutosaveOptions {
  /** Builds the current draft from host state; `null` when there is no user work. */
  buildDraft: () => ActiveScreeningDraft | null;
  /** Applies a restored draft to the host state fields. */
  applyDraft: (draft: ActiveScreeningDraft) => void;
  notify: Notify;
}

export interface DraftAutosave {
  /** Drop the active draft (called after a successful record commit). */
  clearDraft: () => void;
  /** True while a non-empty draft is held in memory. */
  hasLiveDraft: () => boolean;
  /**
   * Synchronously persist the live draft (used before a PWA reload). Returns
   * `true` when there was nothing to save or the write succeeded.
   */
  flushDraft: () => boolean;
}

export function useDraftAutosave({
  buildDraft,
  applyDraft,
  notify,
}: UseDraftAutosaveOptions): DraftAutosave {
  const liveDraftRef = useRef<ActiveScreeningDraft | null>(null);
  // The first auto-save pass still sees pre-hydration state; skipping it
  // prevents a freshly loaded draft from being overwritten with empty fields.
  const skipInitialDraftSaveRef = useRef(true);
  const hydratedRef = useRef(false);

  // Hydrate the active draft on first mount before any user interaction.
  useEffect(() => {
    const draft = loadScreeningDraft();
    hydratedRef.current = true;
    if (!draft) return;
    applyDraft(draft);
    notify('💾 تم استعادة بيانات التلميذ الحالي', 'info');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Auto-save on any persistable field change (RAM-only photos).
  useEffect(() => {
    if (!hydratedRef.current) return;
    if (skipInitialDraftSaveRef.current) {
      skipInitialDraftSaveRef.current = false;
      return;
    }
    const draft = buildDraft();
    if (!draft) {
      liveDraftRef.current = null;
      clearScreeningDraft();
      return;
    }
    liveDraftRef.current = draft;
    saveScreeningDraft(draft);
  }, [buildDraft]);

  // Force a synchronous flush on mobile app switch / lock.
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden' && liveDraftRef.current) {
        saveScreeningDraft(liveDraftRef.current);
      }
    };
    const handlePageHide = () => {
      if (liveDraftRef.current) saveScreeningDraft(liveDraftRef.current);
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, []);

  const clearDraft = useCallback(() => {
    liveDraftRef.current = null;
    clearScreeningDraft();
  }, []);

  const hasLiveDraft = useCallback(() => liveDraftRef.current !== null, []);

  const flushDraft = useCallback((): boolean => {
    if (!liveDraftRef.current) return true;
    return saveScreeningDraft(liveDraftRef.current);
  }, []);

  return { clearDraft, hasLiveDraft, flushDraft };
}
