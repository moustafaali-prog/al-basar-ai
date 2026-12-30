/**
 * Purified station hand-off token (Protocol v6.4 / Law 4).
 *
 * When two phones work the same morning (Station A/B on one device, Station C
 * on another), the next examiner needs only identity and demographics:
 *
 *   { childId, schoolId, ageMonths, gender, chartMode, wearsGlasses }
 *
 * The token contains no acuity result, no red-flag answer, no consent flag and
 * no personal name. The QR payload is always AES-GCM-256 encrypted and
 * authenticated (confidentiality + tamper detection), using a key derived via
 * HKDF-SHA256 from `VITE_HANDOFF_TOKEN_SECRET` and the local calendar date
 * (`YYYY-MM-DD`). Verification accepts the local date and its immediate
 * neighbours (`today ± 1 day`) to survive offline clocks across midnight and
 * minor clock drift. A deterministic build fallback keeps the field workflow
 * operational while warning in development when the env secret is unset.
 */

export type HandoffChartMode = 'HOTV' | 'TUMBLING_E';
export type HandoffGender = 'M' | 'F';

export interface StudentHandoffToken {
  childId: string;
  schoolId: string;
  ageMonths: number;
  gender: HandoffGender;
  chartMode: HandoffChartMode;
  wearsGlasses: 0 | 1;
  /** AES-GCM-256 envelope (`ALB64.v1.<iv>.<ciphertext>`); this is what the QR encodes. */
  sealed: string;
}

export interface HandoffTokenOptions {
  /** Override for deterministic tests; defaults to the current local time. */
  now?: Date;
  /** Override for tests; defaults to the build-time environment secret. */
  secret?: string;
}

/** The only keys a hand-off token payload may ever contain. */
export const HANDOFF_TOKEN_KEYS = [
  'childId',
  'schoolId',
  'ageMonths',
  'gender',
  'chartMode',
  'wearsGlasses',
] as const;

export const HANDOFF_TOKEN_PREFIX = 'ALB64.v1.';
const HANDOFF_WINDOW_DAYS = 1;
const HANDOFF_FALLBACK_SECRET = 'al-basar-v6.4-offline-handoff-fallback-v1';

type HandoffPayload = Omit<StudentHandoffToken, 'sealed'>;

let warnedAboutFallback = false;

const clean = (value: unknown, maxLength: number): string =>
  typeof value === 'string' ? value.trim().slice(0, maxLength) : '';

const readEnvSecret = (): { value: string; isDev: boolean } => {
  try {
    const viteEnv = (import.meta as ImportMeta & { env?: Record<string, string | boolean | undefined> }).env;
    const value = typeof viteEnv?.VITE_HANDOFF_TOKEN_SECRET === 'string'
      ? viteEnv.VITE_HANDOFF_TOKEN_SECRET.trim()
      : '';
    return { value, isDev: viteEnv?.DEV === true };
  } catch {
    return { value: '', isDev: false };
  }
};

const resolveSecret = (override?: string): string => {
  if (typeof override === 'string' && override.trim()) return override.trim();
  const env = readEnvSecret();
  if (env.value) return env.value;
  try {
    const nodeEnv = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
    const nodeValue = nodeEnv?.VITE_HANDOFF_TOKEN_SECRET?.trim();
    if (nodeValue) return nodeValue;
  } catch {
    // Browser environment without process.
  }
  if (!warnedAboutFallback && env.isDev) {
    warnedAboutFallback = true;
    console.warn(
      '[Al-Basar v6.4] VITE_HANDOFF_TOKEN_SECRET is not set; using the deterministic offline build fallback key. Configure the secret before multi-school deployment.',
    );
  }
  return HANDOFF_FALLBACK_SECRET;
};

/** Local calendar date as YYYY-MM-DD (never UTC, so field timezone stays stable). */
export function formatLocalDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function candidateLocalDates(now: Date): string[] {
  const dates = new Set<string>();
  for (let offset = -HANDOFF_WINDOW_DAYS; offset <= HANDOFF_WINDOW_DAYS; offset += 1) {
    // Local noon avoids DST edge shifting the calendar day.
    const candidate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, 12, 0, 0, 0);
    dates.add(formatLocalDate(candidate));
  }
  return [...dates];
}

async function deriveDailyKey(secret: string, localDate: string): Promise<CryptoKey> {
  if (!globalThis.crypto?.subtle) throw new Error('WebCrypto unavailable');
  const enc = new TextEncoder();
  const baseKey = await globalThis.crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    'HKDF',
    false,
    ['deriveKey'],
  );
  return globalThis.crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: enc.encode('al-basar-handoff-v1'),
      info: enc.encode(`al-basar-handoff-key:${localDate}`),
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

const bytesToBase64Url = (bytes: Uint8Array): string => {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
};

const base64UrlToBytes = (text: string): Uint8Array<ArrayBuffer> => {
  if (!/^[A-Za-z0-9_-]+$/.test(text)) throw new Error('Invalid base64url');
  const padded = text.replace(/-/g, '+').replace(/_/g, '/')
    + '='.repeat((4 - (text.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
};

async function sealPayload(payload: HandoffPayload, secret: string, now: Date): Promise<string> {
  const key = await deriveDailyKey(secret, formatLocalDate(now));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const enc = new TextEncoder();
  const ciphertext = await globalThis.crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv,
      additionalData: enc.encode(HANDOFF_TOKEN_PREFIX),
    },
    key,
    enc.encode(JSON.stringify(payload)),
  );
  return `${HANDOFF_TOKEN_PREFIX}${bytesToBase64Url(iv)}.${bytesToBase64Url(new Uint8Array(ciphertext))}`;
}

async function openPayload(sealed: string, secret: string, now: Date): Promise<HandoffPayload | null> {
  if (!sealed.startsWith(HANDOFF_TOKEN_PREFIX)) return null;
  const parts = sealed.slice(HANDOFF_TOKEN_PREFIX.length).split('.');
  if (parts.length !== 2) return null;
  let iv: Uint8Array<ArrayBuffer>;
  let ciphertext: Uint8Array<ArrayBuffer>;
  try {
    iv = base64UrlToBytes(parts[0]);
    ciphertext = base64UrlToBytes(parts[1]);
  } catch {
    return null;
  }
  if (iv.length !== 12 || ciphertext.length < 16) return null;

  const enc = new TextEncoder();
  const decoder = new TextDecoder();
  for (const localDate of candidateLocalDates(now)) {
    try {
      const key = await deriveDailyKey(secret, localDate);
      const plaintext = await globalThis.crypto.subtle.decrypt(
        {
          name: 'AES-GCM',
          iv,
          additionalData: enc.encode(HANDOFF_TOKEN_PREFIX),
        },
        key,
        ciphertext,
      );
      const parsed: unknown = JSON.parse(decoder.decode(plaintext));
      const payload = validatePayload(parsed);
      if (payload) return payload;
    } catch {
      // Wrong daily key or tampered ciphertext: try the next neighbour date.
    }
  }
  return null;
}

function isSafeCode(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 64 || /[\u0000-\u001f\u007f]/.test(trimmed)) return null;
  return trimmed;
}

/** Strict allowlist + value validation on the decrypted object. */
function validatePayload(parsed: unknown): HandoffPayload | null {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const record = parsed as Record<string, unknown>;
  const keys = Object.keys(record);
  if (keys.length !== HANDOFF_TOKEN_KEYS.length) return null;
  if (!HANDOFF_TOKEN_KEYS.every((key) => Object.prototype.hasOwnProperty.call(record, key))) return null;

  const childId = isSafeCode(record.childId);
  const schoolId = isSafeCode(record.schoolId);
  const ageMonths = Number(record.ageMonths);
  const gender = record.gender === 'F' ? 'F' : record.gender === 'M' ? 'M' : null;
  const chartMode = record.chartMode === 'HOTV'
    ? 'HOTV'
    : record.chartMode === 'TUMBLING_E'
      ? 'TUMBLING_E'
      : null;
  const wearsGlasses = record.wearsGlasses;

  if (!childId || !schoolId || !gender || !chartMode) return null;
  if (!Number.isInteger(ageMonths) || ageMonths < 0 || ageMonths > 240) return null;
  if (wearsGlasses !== 0 && wearsGlasses !== 1) return null;

  return { childId, schoolId, ageMonths, gender, chartMode, wearsGlasses };
}

/**
 * Build the token from the registration form values. Only the six allowed
 * fields are constructed before encryption, so no extra input can leak.
 */
export async function buildHandoffToken(input: {
  childId: string;
  schoolId: string;
  ageYears: number;
  ageMonths?: number;
  gender: string;
  chartMode: string;
  wearsGlasses: number;
}, options: HandoffTokenOptions = {}): Promise<StudentHandoffToken> {
  const ageMonths = Number.isFinite(input.ageMonths)
    ? Math.round(input.ageMonths as number)
    : Math.round((Number(input.ageYears) || 0) * 12);
  const gender: HandoffGender = input.gender === 'أنثى' || input.gender === 'F' ? 'F' : 'M';
  const chartMode: HandoffChartMode = input.chartMode === 'HOTV' ? 'HOTV' : 'TUMBLING_E';
  const wearsGlasses: 0 | 1 = Number(input.wearsGlasses) === 1 ? 1 : 0;

  const payload: HandoffPayload = {
    childId: clean(input.childId, 64),
    schoolId: clean(input.schoolId, 64),
    ageMonths: Math.max(0, Math.min(240, ageMonths)),
    gender,
    chartMode,
    wearsGlasses,
  };
  const sealed = await sealPayload(payload, resolveSecret(options.secret), options.now ?? new Date());
  return { ...payload, sealed };
}

/** Returns the encrypted QR string (`ALB64.v1.<iv>.<ciphertext>`). */
export function serializeHandoffToken(token: StudentHandoffToken): string {
  return token.sealed;
}

/**
 * Parse and authenticate an AES-GCM hand-off token.
 * Returns `null` for plaintext JSON, malformed envelopes, tampered ciphertext,
 * wrong secrets, expiry outside `today ± 1 day`, or any payload that is not
 * exactly the six allowlisted keys.
 */
export async function parseHandoffToken(
  text: string,
  options: HandoffTokenOptions = {},
): Promise<StudentHandoffToken | null> {
  const trimmed = (text ?? '').trim();
  if (!trimmed || trimmed.length > 4096) return null;
  const payload = await openPayload(trimmed, resolveSecret(options.secret), options.now ?? new Date());
  if (!payload) return null;
  return { ...payload, sealed: trimmed };
}

/** Arabic label for the gender code used in the token. */
export const handoffGenderLabel = (gender: HandoffGender): string =>
  gender === 'F' ? 'أنثى' : 'ذكر';
