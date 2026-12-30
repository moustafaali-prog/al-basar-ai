/**
 * Protocol v6.4 — Biostatistics PURE MATH (Phase 4, Law 9).
 * Dependency-free, deterministic, null-safe primitives (never NaN).
 * Clopper–Pearson exact CI (Beta inverse), McNemar exact/Edwards, ICC(A,1),
 * Bland–Altman, ROC AUC + Hanley–McNeil SE. Unit-tested in phase4 tests.
 */

/** Lanczos log-Gamma (g=7, n=9). */
export function logGamma(x: number): number {
  const cof = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028,
    771.32342877765313, -176.61502916214059, 12.507343278686905,
    -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
  ];
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - logGamma(1 - x);
  const z = x - 1;
  let a = cof[0];
  const t = z + 7.5;
  for (let i = 1; i < cof.length; i += 1) a += cof[i] / (z + i);
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(a);
}

/** Continued-fraction complement of the incomplete Beta (Numerical Recipes). */
function betaContFrac(a: number, b: number, x: number): number {
  const tiny = 1e-30;
  let qab = a + b;
  let qap = a + 1;
  let qam = a - 1;
  let c = 1;
  let d = 1 - qab * x / qap;
  if (Math.abs(d) < tiny) d = tiny;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= 300; m += 1) {
    const m2 = 2 * m;
    let aa = m * (b - m) * x / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < tiny) d = tiny;
    c = 1 + aa / c;
    if (Math.abs(c) < tiny) c = tiny;
    d = 1 / d;
    h *= d * c;
    aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < tiny) d = tiny;
    c = 1 + aa / c;
    if (Math.abs(c) < tiny) c = tiny;
    d = 1 / d;
    const delta = d * c;
    h *= delta;
    if (Math.abs(delta - 1) < 3e-12) break;
  }
  return h;
}

/** Regularised incomplete Beta I_x(a, b) in [0, 1]. */
export function betaInc(a: number, b: number, x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const factor = Math.exp(
    logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x),
  );
  if (x < (a + 1) / (a + b + 2)) return (factor * betaContFrac(a, b, x)) / a;
  return 1 - (factor * betaContFrac(b, a, 1 - x)) / b;
}

/** Inverse of I_x(a, b) via robust bisection (80 iterations). */
export function betaIncInv(a: number, b: number, p: number): number {
  if (p <= 0) return 0;
  if (p >= 1) return 1;
  let low = 0;
  let high = 1;
  for (let i = 0; i < 80; i += 1) {
    const mid = (low + high) / 2;
    if (betaInc(a, b, mid) < p) low = mid;
    else high = mid;
  }
  return (low + high) / 2;
}

/**
 * EXACT Clopper–Pearson two-sided 100(1−α)% CI:
 * lower = I⁻¹_{α/2}(k, n−k+1), upper = I⁻¹_{1−α/2}(k+1, n−k).
 */
export function clopperPearsonCI(
  successes: number,
  total: number,
  alpha = 0.05,
): [number, number] | null {
  if (!Number.isInteger(successes) || !Number.isInteger(total)) return null;
  if (total <= 0 || successes < 0 || successes > total) return null;
  const lower = successes === 0 ? 0 : betaIncInv(successes, total - successes + 1, alpha / 2);
  const upper = successes === total ? 1 : betaIncInv(successes + 1, total - successes, 1 - alpha / 2);
  return [lower, upper];
}

/** log(n!) via logGamma — stable binomial coefficients without overflow. */
function logBinomial(n: number, k: number): number {
  return logGamma(n + 1) - logGamma(k + 1) - logGamma(n - k + 1);
}

/** erfc via Abramowitz & Stegun 7.1.26 (|ε| ≤ 1.5e-7). */
export function erfc(x: number): number {
  const z = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * z);
  const poly = t * (0.254829592
    + t * (-0.284496736
      + t * (1.421413741
        + t * (-1.453152027
          + t * 1.061405429))));
  const result = poly * Math.exp(-z * z);
  return x >= 0 ? result : 2 - result;
}

/** Survival function of chi-square with 1 degree of freedom. */
export function chiSquare1DfSurvival(chi2: number): number | null {
  if (!Number.isFinite(chi2) || chi2 < 0) return null;
  return erfc(Math.sqrt(chi2 / 2));
}

export interface TwoByTwo { tp: number; fp: number; fn: number; tn: number }

const ratio = (num: number, den: number): number | null => (den > 0 ? num / den : null);

export const sensitivityOf = (t: TwoByTwo): number | null => ratio(t.tp, t.tp + t.fn);
export const specificityOf = (t: TwoByTwo): number | null => ratio(t.tn, t.tn + t.fp);
export const ppvOf = (t: TwoByTwo): number | null => ratio(t.tp, t.tp + t.fp);
export const npvOf = (t: TwoByTwo): number | null => ratio(t.tn, t.tn + t.fn);
export const accuracyOf = (t: TwoByTwo): number | null => {
  const total = t.tp + t.fp + t.fn + t.tn;
  return total > 0 ? (t.tp + t.tn) / total : null;
};

/** LR+ = Se / (1 − Sp); null when Sp = 1 (undefined) or inputs missing. */
export function lrPlus(t: TwoByTwo): number | null {
  const se = sensitivityOf(t);
  const sp = specificityOf(t);
  if (se === null || sp === null || sp >= 1) return null;
  return se / (1 - sp);
}

/** LR− = (1 − Se) / Sp; null when Se = 1 (undefined) or inputs missing. */
export function lrMinus(t: TwoByTwo): number | null {
  const se = sensitivityOf(t);
  const sp = specificityOf(t);
  if (se === null || sp === null || se >= 1) return null;
  return (1 - se) / sp;
}

/** Exact two-sided binomial p for the McNemar discordant pair counts. */
export function mcnemarExactP(b: number, c: number): number | null {
  if (!Number.isInteger(b) || !Number.isInteger(c) || b < 0 || c < 0) return null;
  const n = b + c;
  if (n === 0) return null;
  let cumulative = 0;
  for (let i = 0; i <= Math.min(b, c); i += 1) {
    cumulative += Math.exp(logBinomial(n, i)) * 0.5 ** n;
  }
  return Math.min(1, 2 * cumulative);
}

/** Edwards continuity-corrected chi-square p for the discordant pair counts. */
export function mcnemarEdwardsP(b: number, c: number): number | null {
  if (!Number.isInteger(b) || !Number.isInteger(c) || b < 0 || c < 0) return null;
  const n = b + c;
  if (n === 0) return null;
  return chiSquare1DfSurvival((Math.abs(b - c) - 1) ** 2 / n);
}

/** McNemar p: exact binomial below 25 discordant pairs, Edwards at/above. */
export function mcnemarP(b: number, c: number): { p: number | null; method: 'exact' | 'edwards' } {
  const n = b + c;
  if (n === 0) return { p: null, method: 'exact' };
  if (n < 25) return { p: mcnemarExactP(b, c), method: 'exact' };
  return { p: mcnemarEdwardsP(b, c), method: 'edwards' };
}

/** Cohen's κ for a paired binary 2×2 (zero-safe). */
export function cohensKappa(t: TwoByTwo): { kappa: number | null; po: number | null; pe: number | null } {
  const n = t.tp + t.fp + t.fn + t.tn;
  if (n === 0) return { kappa: null, po: null, pe: null };
  const po = (t.tp + t.tn) / n;
  const p1 = (t.tp + t.fp) / n;
  const g1 = (t.tp + t.fn) / n;
  const pe = p1 * g1 + (1 - p1) * (1 - g1);
  const kappa = pe >= 1 ? null : (po - pe) / (1 - pe);
  return { kappa, po, pe };
}

export interface IccResult { icc: number | null; n: number }

/**
 * ICC(A,1) — two-way mixed, SINGLE measures, ABSOLUTE agreement — on paired
 * values. Rows with a null (88/SysMis) side are excluded entirely.
 */
export function iccAbsoluteSingle(pairs: Array<[number | null, number | null]>): IccResult {
  const clean = pairs.filter(
    (pair): pair is [number, number] =>
      pair[0] !== null && pair[1] !== null
      && Number.isFinite(pair[0]) && Number.isFinite(pair[1]),
  );
  const n = clean.length;
  if (n < 2) return { icc: null, n };
  const k = 2;
  const grandMean = clean.reduce((sum, [a, b]) => sum + a + b, 0) / (n * k);
  const rowMeans = clean.map(([a, b]) => (a + b) / 2);
  const colMeans = [
    clean.reduce((sum, [a]) => sum + a, 0) / n,
    clean.reduce((sum, [, b]) => sum + b, 0) / n,
  ];
  let ssRows = 0;
  let ssCols = 0;
  let ssError = 0;
  clean.forEach(([a, b], i) => {
    ssRows += 2 * (rowMeans[i] - grandMean) ** 2;
    ssError += (a - rowMeans[i] - colMeans[0] + grandMean) ** 2
      + (b - rowMeans[i] - colMeans[1] + grandMean) ** 2;
  });
  ssCols = (colMeans[0] - grandMean) ** 2 + (colMeans[1] - grandMean) ** 2;
  const msRows = ssRows / (n - 1);
  const msCols = ssCols / (k - 1);
  const msError = ssError / ((n - 1) * (k - 1));
  const denominator = msRows + (k - 1) * msError + (k * (msCols - msError)) / n;
  const icc = denominator !== 0 ? (msRows - msError) / denominator : null;
  return { icc, n };
}

export interface BlandAltmanResult {
  n: number;
  meanBias: number | null;
  sd: number | null;
  loaLower: number | null;
  loaUpper: number | null;
}

/** Bland–Altman on paired differences (test − reference); null/88 excluded. */
export function blandAltman(pairs: Array<[number | null, number | null]>): BlandAltmanResult {
  const diffs = pairs
    .map(([test, ref]) => (test !== null && ref !== null ? test - ref : null))
    .filter((value): value is number => value !== null && Number.isFinite(value));
  const n = diffs.length;
  if (n < 2) return { n, meanBias: null, sd: null, loaLower: null, loaUpper: null };
  const mean = diffs.reduce((sum, v) => sum + v, 0) / n;
  const sd = Math.sqrt(diffs.reduce((sum, v) => sum + (v - mean) ** 2, 0) / (n - 1));
  return { n, meanBias: mean, sd, loaLower: mean - 1.96 * sd, loaUpper: mean + 1.96 * sd };
}

export interface RocResult { auc: number | null; se: number | null; nPositive: number; nNegative: number }

/** ROC AUC (Mann–Whitney, ties ½) with the Hanley–McNeil (1982) SE. */
export function rocAuc(positiveScores: number[], negativeScores: number[]): RocResult {
  const pos = positiveScores.filter((v) => Number.isFinite(v));
  const neg = negativeScores.filter((v) => Number.isFinite(v));
  if (pos.length === 0 || neg.length === 0) {
    return { auc: null, se: null, nPositive: pos.length, nNegative: neg.length };
  }
  let rankSum = 0;
  for (const p of pos) {
    for (const nv of neg) rankSum += p > nv ? 1 : p === nv ? 0.5 : 0;
  }
  const auc = rankSum / (pos.length * neg.length);
  const q1 = auc / (2 - auc);
  const q2 = (2 * auc * auc) / (1 + auc);
  const n1 = pos.length;
  const n2 = neg.length;
  const variance = (auc * (1 - auc) + (n1 - 1) * (q1 - auc * auc) + (n2 - 1) * (q2 - auc * auc))
    / (n1 * n2);
  return { auc, se: variance > 0 ? Math.sqrt(variance) : null, nPositive: n1, nNegative: n2 };
}

export function meanOf(values: number[]): number | null {
  const clean = values.filter((v) => Number.isFinite(v));
  return clean.length > 0 ? clean.reduce((sum, v) => sum + v, 0) / clean.length : null;
}

export function sdOf(values: number[]): number | null {
  const clean = values.filter((v) => Number.isFinite(v));
  if (clean.length < 2) return null;
  const mean = clean.reduce((sum, v) => sum + v, 0) / clean.length;
  return Math.sqrt(clean.reduce((sum, v) => sum + (v - mean) ** 2, 0) / (clean.length - 1));
}

export function medianOf(values: number[]): number | null {
  const clean = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (clean.length === 0) return null;
  const mid = Math.floor(clean.length / 2);
  return clean.length % 2 === 1 ? clean[mid] : (clean[mid - 1] + clean[mid]) / 2;
}

export function percentileOf(values: number[], p: number): number | null {
  const clean = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (clean.length === 0) return null;
  const index = Math.min(clean.length - 1, Math.max(0, (p / 100) * (clean.length - 1)));
  const lower = Math.floor(index);
  const upper = Math.ceil(index);
  return lower === upper ? clean[lower] : clean[lower] + (clean[upper] - clean[lower]) * (index - lower);
}

export function iqrOf(values: number[]): { q1: number | null; q3: number | null; iqr: number | null } {
  const q1 = percentileOf(values, 25);
  const q3 = percentileOf(values, 75);
  return { q1, q3, iqr: q1 !== null && q3 !== null ? q3 - q1 : null };
}
