/**
 * Purified station hand-off token.
 *
 * When two phones work the same morning (Station A/B on one device, Station C
 * on another), the next examiner needs the *identity and demographics* of the
 * child — nothing else. The token therefore carries exactly six fields:
 *
 *   { childId, schoolId, ageMonths, gender, chartMode, wearsGlasses }
 *
 * It deliberately contains **no** acuity result, no red-flag answer, no
 * consent flag and no personal name: scanning a hand-off QR can never leak a
 * clinical finding, and the receiving station still records its own results.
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
}

/** The only keys a hand-off token may ever contain. */
export const HANDOFF_TOKEN_KEYS = [
  'childId',
  'schoolId',
  'ageMonths',
  'gender',
  'chartMode',
  'wearsGlasses',
] as const;

const clean = (value: unknown, maxLength: number): string =>
  typeof value === 'string' ? value.trim().slice(0, maxLength) : '';

/**
 * Build the token from the registration form values.
 *
 * The returned object is constructed key by key, so no extra field can leak
 * into the encoded payload.
 */
export function buildHandoffToken(input: {
  childId: string;
  schoolId: string;
  ageYears: number;
  ageMonths?: number;
  gender: string;
  chartMode: string;
  wearsGlasses: number;
}): StudentHandoffToken {
  const ageMonths = Number.isFinite(input.ageMonths)
    ? Math.round(input.ageMonths as number)
    : Math.round((Number(input.ageYears) || 0) * 12);
  const gender: HandoffGender = input.gender === 'أنثى' || input.gender === 'F' ? 'F' : 'M';
  const chartMode: HandoffChartMode = input.chartMode === 'HOTV' ? 'HOTV' : 'TUMBLING_E';
  const wearsGlasses: 0 | 1 = Number(input.wearsGlasses) === 1 ? 1 : 0;

  return {
    childId: clean(input.childId, 64),
    schoolId: clean(input.schoolId, 64),
    ageMonths: Math.max(0, Math.min(240, ageMonths)),
    gender,
    chartMode,
    wearsGlasses,
  };
}

/** Serialize the token to the exact JSON string that is encoded in the QR. */
export function serializeHandoffToken(token: StudentHandoffToken): string {
  return JSON.stringify({
    childId: token.childId,
    schoolId: token.schoolId,
    ageMonths: token.ageMonths,
    gender: token.gender,
    chartMode: token.chartMode,
    wearsGlasses: token.wearsGlasses,
  });
}

/**
 * Parse a scanned hand-off token.
 *
 * @returns the token, or `null` when the payload is not a valid hand-off
 *          (the caller then falls back to the regular scanner behaviour).
 */
export function parseHandoffToken(text: string): StudentHandoffToken | null {
  const trimmed = (text ?? '').trim();
  if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) return null;
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(trimmed) as Record<string, unknown>;
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') return null;

  // A hand-off token must not carry clinical data.
  const forbidden = ['Paper_LogMAR_OD', 'Smart_LogMAR_OD', 'Paper_Snellen_OD', 'Smart_Snellen_OS', 'whoPreScreen', 'Child_Name'];
  if (forbidden.some((key) => key in parsed)) return null;

  const childId = clean(parsed.childId, 64);
  const schoolId = clean(parsed.schoolId, 64);
  const ageMonths = Number(parsed.ageMonths);
  const gender = parsed.gender === 'F' || parsed.gender === 'أنثى' ? 'F' : parsed.gender === 'M' || parsed.gender === 'ذكر' ? 'M' : null;
  const chartMode = parsed.chartMode === 'HOTV' ? 'HOTV' : parsed.chartMode === 'TUMBLING_E' ? 'TUMBLING_E' : null;
  const wearsGlasses = Number(parsed.wearsGlasses);

  if (!childId || !gender || !chartMode) return null;
  if (!Number.isFinite(ageMonths) || ageMonths < 0 || ageMonths > 240) return null;
  if (wearsGlasses !== 0 && wearsGlasses !== 1) return null;

  return { childId, schoolId, ageMonths, gender, chartMode, wearsGlasses };
}

/** Arabic label for the gender code used in the token. */
export const handoffGenderLabel = (gender: HandoffGender): string =>
  gender === 'F' ? 'أنثى' : 'ذكر';
