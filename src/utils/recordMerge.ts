import { StudentScreeningRecord } from '../types';
import { normalizeParticipantId } from './recordIdentity';
import { normalizeClinicalRecordInvariants } from './clinicalRecordInvariants';

export interface RecordMergeAnalysis {
  additions: StudentScreeningRecord[];
  exactDuplicates: number;
  conflicts: string[];
  importedCount: number;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** Clinical numbers may legitimately be `null`/absent (untestable / photo consent refused), but never strings or objects. */
function isNullableFiniteNumber(value: unknown): boolean {
  return value === undefined || value === null || isFiniteNumber(value);
}

function isValidRecord(value: unknown): value is StudentScreeningRecord {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const record = value as Partial<StudentScreeningRecord>;
  const requiredStrings: (keyof StudentScreeningRecord)[] = [
    'Child_ID', 'Examiner_ID', 'Examination_Date', 'School_Name', 'School_Sector',
    'Gender', 'Crossover_Sequence', 'Paper_Snellen_OD', 'Paper_Snellen_OS',
    'Smart_Snellen_OD', 'Smart_Snellen_OS',
  ];
  if (requiredStrings.some((key) => typeof record[key] !== 'string' || String(record[key]).length > 300)) return false;
  if (!normalizeParticipantId(record.Child_ID)) return false;

  const requiredNumbers: (keyof StudentScreeningRecord)[] = [
    'Parental_Consent', 'Grade_Level', 'Age_Years', 'Wears_Glasses',
    'Paper_Time_Sec', 'Paper_Referral', 'Smart_Time_Sec',
    'Triage_Ocular_Flag', 'Asthenopia_Score', 'Final_Triage_Referral', 'FollowUp_Status',
  ];
  if (requiredNumbers.some((key) => !isFiniteNumber(record[key]))) return false;

  // Clinical measurements may be null (World Health Organization code 88 / photo
  // consent refused) but must never be text or an object.
  const clinicalNumbers: (keyof StudentScreeningRecord)[] = [
    'Paper_LogMAR_OD', 'Paper_LogMAR_OS', 'Paper_LogMAR_Worse',
    'Smart_LogMAR_OD', 'Smart_LogMAR_OS', 'Smart_LogMAR_Worse', 'Smart_IOD_LogMAR',
    'Hirschberg_Asym_mm', 'Hirschberg_Prism_Diopters', 'MRD1_Min_mm',
    // Official Protocol v6.4 mirror columns (optional on legacy records).
    'Snellen6m_LogMAR_OD', 'Snellen6m_LogMAR_OS', 'Snellen6m_LogMAR_Worse',
    'Hirschberg_Nasal_Asym_mm', 'Hirschberg_Prism_Delta',
  ];
  if (clinicalNumbers.some((key) => !isNullableFiniteNumber(record[key]))) return false;

  if (record.Gold_Standard_Confirmed !== undefined && ![0, 1, 99].includes(Number(record.Gold_Standard_Confirmed))) return false;
  if (record.Consent_Flash_Photo !== undefined && ![0, 1].includes(Number(record.Consent_Flash_Photo))) return false;
  return true;
}

export function parseRecordBackup(text: string): StudentScreeningRecord[] {
  if (text.length > 25_000_000) throw new Error('حجم النسخة الاحتياطية يتجاوز 25 ميغابايت.');
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('الملف ليس JSON صالحاً. استخدم نسخة JSON الاحتياطية الصادرة من النظام.');
  }

  const rows = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object' && Array.isArray((parsed as { records?: unknown }).records)
      ? (parsed as { records: unknown[] }).records
      : null;
  if (!rows) throw new Error('لم يُعثر على مصفوفة سجلات في الملف.');
  if (rows.some((record) => !isValidRecord(record))) {
    throw new Error('تحتوي النسخة على سجل ناقص أو غير متوافق؛ لم يُستورد أي سجل.');
  }
  return (rows as StudentScreeningRecord[]).map(normalizeClinicalRecordInvariants);
}

function stableSerialize(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableSerialize).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .sort(([left], [right]) => left.localeCompare(right));
    return `{${entries.map(([key, child]) => `${JSON.stringify(key)}:${stableSerialize(child)}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

export function analyzeRecordMerge(
  existing: StudentScreeningRecord[],
  incoming: StudentScreeningRecord[]
): RecordMergeAnalysis {
  const existingById = new Map<string, StudentScreeningRecord>();
  const conflicts = new Set<string>();
  const normalizedExisting = existing.map(normalizeClinicalRecordInvariants);
  const normalizedIncoming = incoming.map(normalizeClinicalRecordInvariants);
  for (const record of normalizedExisting) {
    const key = normalizeParticipantId(record.Child_ID);
    const prior = existingById.get(key);
    if (prior && stableSerialize(prior) !== stableSerialize(record)) conflicts.add(record.Child_ID.trim());
    else if (!prior) existingById.set(key, record);
  }

  const seenIncoming = new Map<string, StudentScreeningRecord>();
  const additions: StudentScreeningRecord[] = [];
  let exactDuplicates = 0;
  for (const record of normalizedIncoming) {
    const key = normalizeParticipantId(record.Child_ID);
    const previousImport = seenIncoming.get(key);
    if (previousImport) {
      if (stableSerialize(previousImport) === stableSerialize(record)) exactDuplicates++;
      else conflicts.add(record.Child_ID.trim());
      continue;
    }
    seenIncoming.set(key, record);

    const previousLocal = existingById.get(key);
    if (!previousLocal) additions.push(record);
    else if (stableSerialize(previousLocal) === stableSerialize(record)) exactDuplicates++;
    else conflicts.add(record.Child_ID.trim());
  }

  return { additions, exactDuplicates, conflicts: Array.from(conflicts), importedCount: incoming.length };
}

export function createRecordBackup(records: StudentScreeningRecord[]) {
  return {
    application: 'Al-Basar AI',
    schemaVersion: 3,
    exportedAt: new Date().toISOString(),
    records,
  };
}
