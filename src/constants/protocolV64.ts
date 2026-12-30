/**
 * ============================================================
 * Protocol v6.4 — FROZEN SINGLE SOURCE OF TRUTH (AGENTS.md Law 5)
 * ============================================================
 *
 * Every clinical threshold, acuity ladder, school code, Visit-2 enum and
 * randomization constant used by the application is imported from this file.
 * NOTHING here may be duplicated or hardcoded anywhere else, and NOTHING in
 * this file may change without an explicit Protocol v6.4 amendment.
 *
 * Key frozen facts (AGENTS.md Law 5):
 *  - WHO (2025) primary 6/12 failure cutoff is STRICTLY `LogMAR > 0.30`
 *    (passing 6/12 = 0.30 is PASS = 0; 6/18 or worse is REFER = 1).
 *  - Exploratory app 6/9.5 failure: `> 0.20`; wall Snellen 6/9 failure: `> 0.18`
 *    (exact logarithmic mapping: 6/36 = 0.78, 6/18 = 0.48, 6/9 = 0.18).
 *  - Urgent red-flag acuity: `>= 0.80 LogMAR` (6/36 or worse).
 *  - IOD flag: `|OD - OS| >= 0.20 LogMAR` (amblyopia-risk indicator only).
 *  - Strabismus flag: signed nasal-positive Hirschberg asymmetry `>= 1.0 mm`
 *    (`>= 15 prism Δ`, HVID = 11.7 mm); ptosis flag: `MRD1 < 2.5 mm`.
 *  - WHO code 88 (untestable) exports as blank (SysMis) in every continuous
 *    LogMAR/IOD column and never enters numeric calculations.
 */

/* ------------------------------------------------------------------ *
 * Frozen clinical thresholds
 * ------------------------------------------------------------------ */

/** WHO (2025) primary 6/12 failure cutoff — STRICTLY greater-than. */
export const WHO_6_12_FAIL_GT = 0.30;

/** Exploratory app 6/9.5 failure cutoff — strictly greater-than. */
export const APP_6_95_FAIL_GT = 0.20;

/** Wall Snellen (paper 6 m) 6/9 failure cutoff — strictly greater-than. */
export const PAPER_6_9_FAIL_GT = 0.18;

/** Urgent red-flag acuity threshold: 6/36 or worse (>= 0.80 LogMAR). */
export const URGENT_LOGMAR_GTE = 0.80;

/** Inter-ocular difference (amblyopia-risk indicator) — greater-or-equal. */
export const IOD_GTE = 0.20;

/** Hirschberg strabismus flag (signed nasal-positive asymmetry, HVID 11.7 mm). */
export const STRABISMUS_MM_GTE = 1.0;

/** Blepharoptosis flag (MRD1 below this value). */
export const PTOSIS_MRD1_LT = 2.5;

/** Local asthenopia checklist exploratory review threshold (0–5 scale). */
export const ASTHENOPIA_GTE = 3;

/** WHO (2025) "Untestable Child" sentinel code — never a measured acuity. */
export const WHO_UNTESTABLE_CODE = 88;

/** Human-readable label for the WHO untestable code used across stations. */
export const UNTESTABLE_ACUITY_LABEL = '88 (غير قابل للفحص - إحالة وجوبية)';

/**
 * Approved parent-facing urgent wording. A guaranteed "48 hours" promise is
 * FORBIDDEN on parent-facing cards before Gate 4 Babylon Health Directorate
 * approval (AGENTS.md Law 5).
 */
export const URGENT_REVIEW_WORDING_AR =
  'أولوية مراجعة عاجلة بأقرب وقت ممكن وفق مسار دائرة صحة بابل';

/* ------------------------------------------------------------------ *
 * Station B — matte wall Snellen (6 m) LogMAR map (Table 8 / Law 5)
 * ------------------------------------------------------------------ */
export const PAPER_LOGMAR_MAP: Record<string, number> = {
  // Censored result at the chart floor. 1.00 is a lower bound, not an exact acuity.
  'أقل من 6/60': 1.00,
  '6/60': 1.00,
  '6/36': 0.78,
  '6/24': 0.60,
  '6/18': 0.48,
  '6/12': 0.30,
  '6/9': 0.18,
  '6/6': 0.00,
};

/** Paper station ladder labels in examiner-chip order (no smart-only rows). */
export const PAPER_LADDER = ['6/6', '6/9', '6/12', '6/18', '6/24', '6/36', '6/60'] as const;

/* ------------------------------------------------------------------ *
 * Station C — Al-Basar AI ladder (2 m) LogMAR map
 * ------------------------------------------------------------------ */

/** Physical optotype height (mm) at the 2.0 m smart-station viewing distance. */
export interface ProtocolAcuityStep {
  snellen: string;
  logmar: number;
  mm: number;
}

/**
 * Smart-station ladder. Values are geometric targets at 2.0 m:
 * h = 2 * d * tan(5' / 2) * 10^(LogMAR); 6/6 → 2.91 mm.
 */
export const SMART_ACUITY_LADDER: ProtocolAcuityStep[] = [
  { snellen: '6/60',  logmar: 1.00, mm: 29.09 },
  { snellen: '6/36',  logmar: 0.80, mm: 18.35 },
  { snellen: '6/24',  logmar: 0.60, mm: 11.58 },
  { snellen: '6/18',  logmar: 0.50, mm: 9.20 },
  { snellen: '6/12',  logmar: 0.30, mm: 5.80 },
  { snellen: '6/9.5', logmar: 0.20, mm: 4.61 },
  { snellen: '6/7.5', logmar: 0.10, mm: 3.66 },
  { snellen: '6/6',   logmar: 0.00, mm: 2.91 },
];

export const SMART_LOGMAR_MAP: Record<string, number> = {
  'أقل من 6/60': 1.00,
  '6/60': 1.00,
  '6/36': 0.80,
  '6/24': 0.60,
  '6/18': 0.50,
  '6/12': 0.30,
  '6/9.5': 0.20,
  '6/7.5': 0.10,
  '6/6': 0.00,
  // Legacy compatibility: early smart records captured a 6/9 row (0.20 LogMAR).
  '6/9': 0.20,
  [UNTESTABLE_ACUITY_LABEL]: WHO_UNTESTABLE_CODE,
};

/* ------------------------------------------------------------------ *
 * External eye — WHO (2025) Section 3.4: exactly 4 binary flags
 * ------------------------------------------------------------------ */

export const EXT_EYELID_CRUST_PUS = 'EXT_EYELID_CRUST_PUS';
export const EXT_WATERY_DISCHARGE = 'EXT_WATERY_DISCHARGE';
export const EXT_CONJUNCTIVAL_REDNESS = 'EXT_CONJUNCTIVAL_REDNESS';
export const EXT_CORNEAL_HAZINESS = 'EXT_CORNEAL_HAZINESS';

/** The four official WHO Sec 3.4 external-eye flag ids, in export order 57–60. */
export const EXTERNAL_EYE_FLAGS = [
  EXT_EYELID_CRUST_PUS,
  EXT_WATERY_DISCHARGE,
  EXT_CONJUNCTIVAL_REDNESS,
  EXT_CORNEAL_HAZINESS,
] as const;

export type ExternalEyeFlagId = (typeof EXTERNAL_EYE_FLAGS)[number];

/** Arabic examiner-facing labels for the four flags (Step 3 chips). */
export const EXTERNAL_EYE_FLAG_LABELS_AR: Record<ExternalEyeFlagId, string> = {
  [EXT_EYELID_CRUST_PUS]: 'قشور أو إفرازات قيحية على الجفن',
  [EXT_WATERY_DISCHARGE]: 'إفرازات دمعية مائية مستمرة',
  [EXT_CONJUNCTIVAL_REDNESS]: 'احمرار ملتحمة',
  [EXT_CORNEAL_HAZINESS]: 'عتامة أو تندب القرنية',
};

/** Corneal haziness is the only external-eye URGENT red flag (Tier 3). */
export const EXTERNAL_EYE_URGENT_FLAGS = [EXT_CORNEAL_HAZINESS] as const;

/** Non-urgent external-eye review flags (Tier 1 / standard PHCC review). */
export const EXTERNAL_EYE_REVIEW_FLAGS = [
  EXT_EYELID_CRUST_PUS,
  EXT_WATERY_DISCHARGE,
  EXT_CONJUNCTIVAL_REDNESS,
] as const;

/**
 * Legacy Step-3 finding codes (pre-v6.4 records). They stay readable for
 * clinical decision continuity but are never exported as the four official
 * Ext_* columns; only the aliases below map onto them.
 */
export const LEGACY_EXTERNAL_EYE_ALIASES: Record<string, string> = {
  CORNEAL_HAZINESS: EXT_CORNEAL_HAZINESS,
  SCLERAL_REDNESS: EXT_CONJUNCTIVAL_REDNESS,
};

/** Maps any finding id (legacy or official) onto its official v6.4 flag id. */
export function canonicalizeExternalEyeFlag(id: string): string {
  return LEGACY_EXTERNAL_EYE_ALIASES[id] ?? id;
}

/* ------------------------------------------------------------------ *
 * Reference-target codes (Visit 1 specialist exam): 0,1,2,8,9
 * ------------------------------------------------------------------ */
export const REF_TARGET_CODES = [0, 1, 2, 8, 9] as const;

/* ------------------------------------------------------------------ *
 * Visit 2 code enums (Protocol v6.4 / AGENTS.md Law 6)
 * ------------------------------------------------------------------ */

/** 0=Not Referred, 1=Attended, 2=Refused, 3=Unable to Contact, 4=Pending, 5=True Loss. */
export const FOLLOWUP_ATTENDANCE_CODES = [0, 1, 2, 3, 4, 5] as const;
export const FOLLOWUP_ATTENDANCE_LABELS_AR: Record<number, string> = {
  0: 'لم يُحال',
  1: 'حضر',
  2: 'رفض الحضور',
  3: 'تعذر الاتصال',
  4: 'قيد الانتظار',
  5: 'فقد حقيقي للمتابعة',
};

/** 0=Enrolled, 1=Transferred, 2=Dropped out. */
export const FOLLOWUP_TRANSFER_DROPOUT_CODES = [0, 1, 2] as const;
export const FOLLOWUP_TRANSFER_DROPOUT_LABELS_AR: Record<number, string> = {
  0: 'منتظم / مسجل',
  1: 'منقول',
  2: 'منسحب',
};

/** 0=No, 1=Government Workshop, 2=Workshop In-Production, 3=Private. */
export const SPECTACLES_DISPENSED_SOURCE_CODES = [0, 1, 2, 3] as const;
export const SPECTACLES_DISPENSED_SOURCE_LABELS_AR: Record<number, string> = {
  0: 'لم تُصرف',
  1: 'ورشة النظارات الحكومية',
  2: 'قيد التصنيع (الورشة الحكومية)',
  3: 'حساب خاص',
};

/** Documented phone contact attempts: 0..3. */
export const FOLLOWUP_PHONE_ATTEMPTS_MAX = 3;

/** 0=Regular, 1=Repeating, 2=Dropout. */
export const ACADEMIC_STATUS_CODES = [0, 1, 2] as const;
export const ACADEMIC_STATUS_LABELS_AR: Record<number, string> = {
  0: 'منتظم',
  1: 'راسب / مكرر',
  2: 'منقطع عن الدراسة',
};

/** Legacy Arabic free-text notes (pre-v6.4 records) mapped onto the codes. */
export const LEGACY_ACADEMIC_STATUS_TEXT: Record<string, number> = {
  'منتظم': 0,
  'راسب': 1,
  'مكرر': 1,
  'ترك': 2,
  'منقطع': 2,
};

/** 0=No, 1=Public PHCC, 2=Private ophthalmologist, 3=School nurse. */
export const FOLLOWUP_PROVIDER_CODES = [0, 1, 2, 3] as const;

/* ------------------------------------------------------------------ *
 * Participant frame & stratified permuted-block randomization
 * ------------------------------------------------------------------ */

/** Main study frame: BAB-001 .. BAB-540 (N = 540) across SCH-01..12. */
export const PARTICIPANT_FRAME_FIRST = 1;
export const PARTICIPANT_FRAME_LAST = 540;

/** Separate pilot frame: PILOT-001 .. PILOT-040 (25 school + 15 clinic cases). */
export const PILOT_ID_PREFIX = 'PILOT';
export const PILOT_FRAME_FIRST = 1;
export const PILOT_FRAME_LAST = 40;

/** Reproducible randomization seed (Protocol v6.4, Tables 8 & 10). */
export const RANDOMIZATION_SEED = 20261227;

/** Allowed permuted-block sizes (no other size is permitted). */
export const RANDOM_BLOCK_SIZES = [4, 6] as const;

/** Age strata for randomization: 6–8 years vs 9–12 years. */
export const AGE_GROUP_YOUNG = '6-8';
export const AGE_GROUP_OLDER = '9-12';
export const AGE_GROUP_YOUNG_MAX_YEARS = 8;

/* ------------------------------------------------------------------ *
 * School registry (Protocol v6.4 Table 10, Seed = 20261227)
 * SCH-08..12 names are provisional until Gate 4 approval.
 * ------------------------------------------------------------------ */

export interface SchoolRegistryEntry {
  id: string;
  name: string;
  sector: 'بنات' | 'بنين' | 'مختلط' | 'غير محدد';
  /** True until the Babylon Health Directorate gate fixes the final name. */
  provisional: boolean;
  /** True for the separate pilot school (outside the N = 540 primary frame). */
  pilot: boolean;
}

export const SCHOOL_REGISTRY: readonly SchoolRegistryEntry[] = [
  { id: 'SCH-01', name: 'الأقصى للبنات', sector: 'بنات', provisional: false, pilot: false },
  { id: 'SCH-02', name: 'التطبيقات للبنات', sector: 'بنات', provisional: false, pilot: false },
  { id: 'SCH-03', name: 'طه باقر للبنات', sector: 'بنات', provisional: false, pilot: false },
  { id: 'SCH-04', name: 'الإمام علي للبنين', sector: 'بنين', provisional: false, pilot: false },
  { id: 'SCH-05', name: 'ثغر العراق للبنين', sector: 'بنين', provisional: false, pilot: false },
  { id: 'SCH-06', name: 'طه باقر للبنين', sector: 'بنين', provisional: false, pilot: false },
  { id: 'SCH-07', name: 'الرسالة المختلطة', sector: 'مختلط', provisional: false, pilot: false },
  { id: 'SCH-08', name: 'البهـ... للبنات', sector: 'بنات', provisional: true, pilot: false },
  { id: 'SCH-09', name: 'طريق ...', sector: 'غير محدد', provisional: true, pilot: false },
  { id: 'SCH-10', name: 'الصالحـ...', sector: 'غير محدد', provisional: true, pilot: false },
  { id: 'SCH-11', name: 'أل...', sector: 'غير محدد', provisional: true, pilot: false },
  { id: 'SCH-12', name: 'مدرسة إضافية 12', sector: 'غير محدد', provisional: true, pilot: false },
  { id: 'PILOT-01', name: 'مدرسة التجربة الاستطلاعية المنفصلة', sector: 'مختلط', provisional: false, pilot: true },
];

/**
 * Conservative Arabic normalization for registry matching: trims, collapses
 * whitespace, removes tatweel/diacritics and unifies alef forms.
 */
export function normalizeSchoolName(name: string): string {
  return (name ?? '')
    .trim()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/\s+/g, ' ');
}

/** Resolves a typed school name (or code) to its registry id; null when unknown. */
export function resolveSchoolId(name: string): string | null {
  const raw = (name ?? '').trim();
  if (!raw) return null;
  const byCode = SCHOOL_REGISTRY.find(
    (entry) => entry.id.toLowerCase() === raw.toLowerCase(),
  );
  if (byCode) return byCode.id;
  const normalized = normalizeSchoolName(raw);
  if (!normalized) return null;
  const byName = SCHOOL_REGISTRY.find(
    (entry) => normalizeSchoolName(entry.name) === normalized,
  );
  return byName?.id ?? null;
}

/* ------------------------------------------------------------------ *
 * Deterministic PRNG primitives (dependency-free, reproducible)
 * ------------------------------------------------------------------ */

/** FNV-1a 32-bit string hash → unsigned 32-bit seed. */
export function hashStringToSeed(value: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

/** Mulberry32 PRNG — tiny, deterministic, reproducible across devices. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
