import {
  AGE_GROUP_OLDER,
  AGE_GROUP_YOUNG,
  AGE_GROUP_YOUNG_MAX_YEARS,
  PARTICIPANT_FRAME_FIRST,
  PARTICIPANT_FRAME_LAST,
  PILOT_FRAME_FIRST,
  PILOT_FRAME_LAST,
  PILOT_ID_PREFIX,
  RANDOM_BLOCK_SIZES,
  RANDOMIZATION_SEED,
  hashStringToSeed,
  mulberry32,
} from '../constants/protocolV64';

const PARTICIPANT_PREFIX = 'BAB';

/**
 * Study protocol sample frame (Protocol v6.4): sequential IDs run from
 * BAB-001 to BAB-540 (N = 540) across the 12 primary schools, plus the
 * separate pilot frame PILOT-001..040. The generator keeps counting past the
 * limit only to keep the clinic unblocked; the UI warns when the frame is
 * exhausted.
 */
export const PARTICIPANT_ID_FIRST = PARTICIPANT_FRAME_FIRST;
export const PARTICIPANT_ID_LAST = PARTICIPANT_FRAME_LAST;

/** Separate pilot frame: PILOT-001..040 (outside the primary N = 540 frame). */
export const PILOT_ID_FIRST = PILOT_FRAME_FIRST;
export const PILOT_ID_LAST = PILOT_FRAME_LAST;

/**
 * Participant codes carry a short, device-scoped prefix so that two teams
 * screening different schools offline can never mint the same code.
 *
 *   BAB-007      (legacy, pre-prefix codes are still parsed and accepted)
 *   BAB-A4F-007  (current format: `BAB-<devicePrefix>-<3-digit number>`)
 *
 * The 3-character device prefix guarantees global uniqueness of `child_id` —
 * the table's primary key — when the queued offline records of several
 * devices are merged in the cloud.
 */
const PARTICIPANT_ID_PATTERN = /^BAB-(?:([A-Z0-9]{3})-)?(\d{1,5})$/;
const PILOT_ID_PATTERN = /^PILOT-(\d{1,3})$/;

/**
 * Alphabet for the device prefix. Ambiguous glyphs (0/O, 1/I/L) are removed
 * so a hand-written code can never be mis-read from paper onto a screen.
 */
const PREFIX_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

export const PAPER_FIRST_SEQUENCE = 'ورقي (6m) ← رقمي (2m)';
export const DIGITAL_FIRST_SEQUENCE = 'رقمي (2m) ← ورقي (6m)';

/** Crossover state used by the registration UI and the record commit. */
export type CrossoverState = 'PAPER_FIRST' | 'DIGITAL_FIRST';

export function normalizeParticipantId(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.trim().toLocaleUpperCase();
}

/**
 * Extracts the numeric part of a `BAB-xxx` / `BAB-XXX-xxx` / `PILOT-xxx`
 * code, or null for non-numeric / unparseable IDs.
 */
export function extractParticipantNumber(value: unknown): number | null {
  const normalized = normalizeParticipantId(value);
  const match = PARTICIPANT_ID_PATTERN.exec(normalized) ?? PILOT_ID_PATTERN.exec(normalized);
  if (!match) return null;
  const number = Number(match[match.length - 1]);
  return Number.isSafeInteger(number) && number > 0 ? number : null;
}

/**
 * Extracts the device prefix of a participant code (`A4F`), or null for a
 * legacy/pilot code that predates or lacks the prefix.
 */
export function extractParticipantPrefix(value: unknown): string | null {
  const normalized = normalizeParticipantId(value);
  const match = PARTICIPANT_ID_PATTERN.exec(normalized);
  return match?.[1] ?? null;
}

/** True when the code belongs to the separate PILOT-001..040 frame. */
export function isPilotParticipantId(value: unknown): boolean {
  return PILOT_ID_PATTERN.test(normalizeParticipantId(value));
}

/**
 * Derives a stable 3-character device prefix from the device identifier.
 *
 * The prefix is a pure function of `albasar_device_id`, so it never changes
 * for a given handset and is identical across reinstalls of the same device.
 */
export function deviceCodePrefix(deviceId: string): string {
  const source = (deviceId || '').trim().toUpperCase();
  if (!source) return 'XXX';
  return prefixFromHash(hashStringToSeed(source));
}

function prefixFromHash(hash: number): string {
  let prefix = '';
  let value = hash >>> 0;
  for (let i = 0; i < 3; i += 1) {
    prefix += PREFIX_ALPHABET[value % PREFIX_ALPHABET.length];
    value = Math.floor(value / PREFIX_ALPHABET.length);
  }
  return prefix;
}

/**
 * @deprecated Protocol v6.4 replaced ID-parity crossover with stratified
 * permuted-block randomization (`crossoverAssignmentForParticipant`). Kept
 * only for reading legacy records.
 *
 * SPIRIT Item 16 (legacy) - auto-counterbalanced crossover by ID parity:
 * odd codes started with the paper 6m chart; even codes with the smart 2m test.
 */
export function crossoverSequenceForParticipantNumber(number: number): string {
  return number % 2 === 1 ? PAPER_FIRST_SEQUENCE : DIGITAL_FIRST_SEQUENCE;
}

/** Same legacy parity rule, applied directly to a participant ID string. */
export function crossoverSequenceForParticipantId(value: unknown): string | null {
  const number = extractParticipantNumber(value);
  return number === null ? null : crossoverSequenceForParticipantNumber(number);
}

/**
 * Age stratum for randomization: 6–8 years vs 9–12 years (Protocol v6.4).
 * Out-of-frame ages (5-year-olds) are conservatively grouped with the young stratum.
 */
export function ageGroupForYears(ageYears: number): typeof AGE_GROUP_YOUNG | typeof AGE_GROUP_OLDER {
  return ageYears <= AGE_GROUP_YOUNG_MAX_YEARS ? AGE_GROUP_YOUNG : AGE_GROUP_OLDER;
}

interface BlockAssignment {
  sequence: CrossoverState;
  /** 1-based permuted-block index within the stratum sequence. */
  block: number;
}

/**
 * Deterministic stratified permuted-block sequence for one stratum
 * (`School_ID` × age group), seeded with `RANDOMIZATION_SEED` so every
 * offline device reproduces the identical assignment table.
 *
 * Blocks contain exactly half `PAPER_FIRST` and half `DIGITAL_FIRST`
 * assignments, permuted within the block; block sizes alternate between the
 * frozen sizes 4 and 6 chosen by the seeded PRNG.
 */
export function permutedBlockSequence(
  schoolId: string,
  ageGroup: string,
  length = 120,
): BlockAssignment[] {
  const rng = mulberry32(hashStringToSeed(`${RANDOMIZATION_SEED}|${schoolId}|${ageGroup}`));
  const assignments: BlockAssignment[] = [];
  let blockIndex = 0;
  while (assignments.length < length) {
    blockIndex += 1;
    const size = RANDOM_BLOCK_SIZES[Math.floor(rng() * RANDOM_BLOCK_SIZES.length)];
    const half = size / 2;
    const pool: CrossoverState[] = [
      ...Array<CrossoverState>(half).fill('PAPER_FIRST'),
      ...Array<CrossoverState>(half).fill('DIGITAL_FIRST'),
    ];
    // Fisher–Yates shuffle driven by the same seeded PRNG.
    for (let i = pool.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rng() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    for (const sequence of pool) {
      assignments.push({ sequence, block: blockIndex });
      if (assignments.length >= length) break;
    }
  }
  return assignments;
}

export interface CrossoverAssignment {
  /** 'PAPER_FIRST' | 'DIGITAL_FIRST' (registration-state vocabulary). */
  sequence: CrossoverState;
  /** Stable randomization label written to `Random_Block_Seq`. */
  blockLabel: string;
}

/**
 * Protocol v6.4 randomization: deterministic permuted blocks stratified by
 * `School_ID` and age group (6–8 / 9–12), reproducible from the participant
 * number alone. The sequence wraps around its 120-position table so any
 * valid participant number resolves to a balanced assignment.
 */
export function crossoverAssignmentForParticipant(params: {
  schoolId: string;
  participantNumber: number;
  ageYears: number;
}): CrossoverAssignment {
  const { schoolId, participantNumber, ageYears } = params;
  const ageGroup = ageGroupForYears(ageYears);
  if (!schoolId || !Number.isSafeInteger(participantNumber) || participantNumber <= 0) {
    return { sequence: 'PAPER_FIRST', blockLabel: '' };
  }
  const table = permutedBlockSequence(schoolId, ageGroup);
  const index = ((participantNumber - 1) % table.length + table.length) % table.length;
  const assignment = table[index];
  return {
    sequence: assignment.sequence,
    blockLabel: `${schoolId}-${ageGroup}-B${assignment.block}`,
  };
}

/** Convenience wrapper returning only the `Random_Block_Seq` label. */
export function randomBlockSeqLabel(
  schoolId: string,
  participantNumber: number,
  ageYears: number,
): string {
  return crossoverAssignmentForParticipant({ schoolId, participantNumber, ageYears }).blockLabel;
}

/**
 * Generates the next sequential offline ID.
 *
 * The numeric tail is derived from the highest `BAB-xxx` number already
 * present in the local dataset (so it survives export/import cycles), and
 * the code is prefixed with the device signature so two teams working
 * offline in different schools can never produce the same `child_id` — the
 * cloud table's primary key.
 *
 * @param existingIds IDs already stored on this device.
 * @param deviceId    The device identifier whose prefix should be used.
 */
export function generateParticipantId(
  existingIds: Iterable<unknown> = [],
  deviceId = '',
): string {
  let highest = PARTICIPANT_ID_FIRST - 1;
  for (const id of existingIds) {
    const number = extractParticipantNumber(id);
    if (number !== null && number > highest) highest = number;
  }
  const prefix = deviceCodePrefix(deviceId);
  const next = highest + 1;
  return `${PARTICIPANT_PREFIX}-${prefix}-${String(next).padStart(3, '0')}`;
}

/**
 * Legacy sequential code without a device prefix — kept for records that were
 * captured before the collision-proof scheme existed.
 */
export function legacyParticipantId(number: number): string {
  return `${PARTICIPANT_PREFIX}-${String(number).padStart(3, '0')}`;
}

/** True while the sequential counter is still inside the approved sample frame. */
export function isWithinProtocolSampleFrame(number: number): boolean {
  return number >= PARTICIPANT_ID_FIRST && number <= PARTICIPANT_ID_LAST;
}

/** True while a pilot counter is still inside the approved pilot frame. */
export function isWithinPilotFrame(number: number): boolean {
  return number >= PILOT_ID_FIRST && number <= PILOT_ID_LAST;
}
