/**
 * Versioned persistent draft engine for the active screening session.
 *
 * IRB Option A (`Law 3`): localStorage drafts never store `Child_Name` or eye
 * photos. The draft holds the pseudonymous `childId` and clinical workflow
 * fields only; the child name stays strictly in React session RAM until the
 * record is committed to the RLS-protected clinical table.
 */
import type { WHOPreScreenDraft } from '../types';

export interface ActiveScreeningDraft {
  version: number;
  updatedAt: number;
  activeStep: 1 | 2 | 3 | 4;
  childId: string;
  consentFlashPhoto: 0 | 1;
  gradeLevel: number;
  ageYears: number;
  gender: string;
  wearsGlasses: number;
  parentalConsent: number;
  whoPreScreen: WHOPreScreenDraft;
  paperOd: string;
  paperOs: string;
  paperTimeSec: number;
  paperStationStarted: boolean;
  smartOd: string;
  smartOs: string;
  smartTimeSec: number;
  smartStationStarted: boolean;
  chartMode: 'HOTV' | 'TUMBLING_E';
  hirschbergMM: number;
  hirschbergRecorded: boolean;
  mrd1MM: number;
  mrd1Recorded: boolean;
  aiQualityFlag: number;
  triageOcularFlag: number;
  asthenopiaScore: number;
  externalEyeFindings: string[];
  externalEyeOther: string;
  externalEyeScreened: boolean;
}

const STORAGE_PREFIX = 'albasar_active_draft_';
const STORAGE_KEY = `${STORAGE_PREFIX}v2`;
const DRAFT_VERSION = 2;

/** Explicit persistence allowlist — `childName`, photos and unknown keys can never be written. */
const DRAFT_STORAGE_FIELDS = [
  'activeStep',
  'childId',
  'consentFlashPhoto',
  'gradeLevel',
  'ageYears',
  'gender',
  'wearsGlasses',
  'parentalConsent',
  'whoPreScreen',
  'paperOd',
  'paperOs',
  'paperTimeSec',
  'paperStationStarted',
  'smartOd',
  'smartOs',
  'smartTimeSec',
  'smartStationStarted',
  'chartMode',
  'hirschbergMM',
  'hirschbergRecorded',
  'mrd1MM',
  'mrd1Recorded',
  'aiQualityFlag',
  'triageOcularFlag',
  'asthenopiaScore',
  'externalEyeFindings',
  'externalEyeOther',
  'externalEyeScreened',
] as const;

/** Returns a PII-free copy containing only the allowlisted draft fields. */
export function sanitizeDraftForStorage(draft: Partial<ActiveScreeningDraft> | Record<string, unknown>): Partial<ActiveScreeningDraft> {
  const source = draft as Record<string, unknown>;
  const clean: Record<string, unknown> = {};
  for (const field of DRAFT_STORAGE_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(source, field)) clean[field] = source[field];
  }
  return clean as Partial<ActiveScreeningDraft>;
}

/** Deletes legacy v1 drafts (which could contain `childName`) and stray draft keys. */
export function purgeLegacyScreeningDrafts(): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key && key.startsWith(STORAGE_PREFIX) && key !== STORAGE_KEY) keys.push(key);
    }
    keys.forEach((key) => localStorage.removeItem(key));
  } catch {
    // Storage unavailable (private mode): nothing to purge.
  }
}

export function saveScreeningDraft(draft: ActiveScreeningDraft): boolean {
  try {
    purgeLegacyScreeningDrafts();
    const payload = {
      ...sanitizeDraftForStorage(draft),
      version: DRAFT_VERSION,
      updatedAt: Date.now(),
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    // The caller must be able to block a PWA reload when the active draft
    // could not be persisted (quota exhausted or private-mode storage error).
    return false;
  }
}

export function loadScreeningDraft(): ActiveScreeningDraft | null {
  purgeLegacyScreeningDrafts();
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ActiveScreeningDraft> & { childName?: unknown };
    if (parsed.version !== DRAFT_VERSION) return null;
    // Backward compatibility: drafts written before `consentFlashPhoto` existed
    // (or with a corrupted value) resume with photo consent enabled. Even if a
    // tampered payload includes `childName`, the allowlist drops it on load.
    const consentFlashPhoto = parsed.consentFlashPhoto === 0 ? 0 : 1;
    const sanitized = sanitizeDraftForStorage(parsed);
    return {
      ...(sanitized as ActiveScreeningDraft),
      version: DRAFT_VERSION,
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
      consentFlashPhoto,
    };
  } catch {
    return null;
  }
}

export function clearScreeningDraft(): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem(STORAGE_KEY);
    purgeLegacyScreeningDrafts();
  } catch {
    // ignore
  }
}
