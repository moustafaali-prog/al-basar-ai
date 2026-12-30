/**
 * Phase 1 (v6.4) verification tests: cleanup/PWA/security/privacy invariants.
 * Invoked from `scripts/.unit-probe.ts` via `npm run test:unit`.
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import {
  HANDOFF_TOKEN_KEYS,
  HANDOFF_TOKEN_PREFIX,
  buildHandoffToken,
  formatLocalDate,
  parseHandoffToken,
  serializeHandoffToken,
} from '../src/utils/handoffToken';
import {
  clearScreeningDraft,
  loadScreeningDraft,
  sanitizeDraftForStorage,
  saveScreeningDraft,
} from '../src/utils/screeningDraft';
import {
  hashSupervisorPin,
  parseSupervisorPinHash,
  verifySupervisorPin,
} from '../src/utils/supervisorPin';
import { APP_BUILD_VERSION } from '../src/utils/deviceEnvironment';
import { CV_ENGINE_VERSION } from '../src/utils/ocularImageAnalysis';

type Assert = (condition: boolean, message: string) => void;

const read = (relativePath: string): string => readFileSync(resolve(process.cwd(), relativePath), 'utf-8');

export async function runPhase1V64Tests(assert: Assert): Promise<void> {
  console.log('\n=== Phase 1 v6.4: Offline PWA & repository hygiene ===');
  const sw = read('public/sw.js');
  assert(sw.includes("CACHE_NAME = 'albasar-v64'"), 'Service worker uses cache albasar-v64');
  assert(sw.includes('SKIP_WAITING'), 'Service worker handles SKIP_WAITING');
  assert(sw.includes('manifest.json') && sw.includes('manifestAssets'), 'Service worker precaches Vite manifest chunks/assets');
  assert(sw.includes('url.origin !== self.location.origin'), 'Service worker explicitly handles cross-origin requests');
  assert(sw.includes('network-only pass-through'), 'Cross-origin requests are network-only pass-through (Supabase never cached)');
  assert(sw.includes('woff2'), 'Service worker caches self-hosted font assets');

  const manifest = JSON.parse(read('public/manifest.webmanifest')) as {
    lang: string; dir: string; icons: Array<{ src: string }>;
  };
  assert(manifest.lang === 'ar' && manifest.dir === 'rtl', 'PWA manifest is Arabic RTL');
  assert(manifest.icons.length > 0 && manifest.icons.every((icon) => existsSync(resolve('public', icon.src.replace(/^\.\//, '')))),
    'Every manifest icon exists under public/');

  const gitignore = read('.gitignore');
  assert(gitignore.includes('.env.local') && gitignore.includes('.env*') && gitignore.includes('!.env.example'),
    '.gitignore ignores .env.local while keeping .env.example');
  assert(!existsSync(resolve('ai eye v9.zip')) && !existsSync(resolve('tmp-dev.log')) && !existsSync(resolve('guide.html')),
    'Root bloat files were removed');

  console.log('\n=== Phase 1 v6.4: AES-GCM-256 handoff token ===');
  assert(HANDOFF_TOKEN_KEYS.length === 6
    && HANDOFF_TOKEN_KEYS.join(',') === 'childId,schoolId,ageMonths,gender,chartMode,wearsGlasses',
    'Handoff allowlist is exactly the six permitted keys');
  assert(formatLocalDate(new Date(2026, 11, 28, 23, 45)) === '2026-12-28',
    'Handoff token date uses local calendar date YYYY-MM-DD');

  const localNoon = new Date(2026, 11, 28, 12, 0, 0);
  const baseInput = {
    childId: 'BAB-001',
    schoolId: 'SCH-01',
    ageYears: 8,
    ageMonths: 96,
    gender: 'أنثى',
    chartMode: 'HOTV',
    wearsGlasses: 0,
  };
  const secret = 'phase1-unit-test-secret';
  const built = await buildHandoffToken(baseInput, { now: localNoon, secret });
  assert(built.sealed.startsWith(HANDOFF_TOKEN_PREFIX), 'QR payload uses ALB64.v1 AES-GCM envelope');
  assert(!built.sealed.includes('BAB-001') && !built.sealed.includes('SCH-01') && !built.sealed.includes('Child_Name'),
    'Encrypted QR does not expose child/school codes or PII in plaintext');
  assert(serializeHandoffToken(built) === built.sealed, 'serializeHandoffToken returns the sealed envelope');

  const parsedSameDay = await parseHandoffToken(built.sealed, { now: localNoon, secret });
  assert(parsedSameDay?.childId === 'BAB-001' && parsedSameDay.schoolId === 'SCH-01'
    && parsedSameDay.ageMonths === 96 && parsedSameDay.gender === 'F' && parsedSameDay.wearsGlasses === 0,
    'AES-GCM round-trip restores the six allowed fields on the same day');
  assert((await parseHandoffToken(built.sealed, { now: new Date(2026, 11, 27, 1, 0, 0), secret }))?.childId === 'BAB-001',
    'Handoff token accepts yesterday (offline UTC midnight safety)');
  assert((await parseHandoffToken(built.sealed, { now: new Date(2026, 11, 29, 23, 0, 0), secret }))?.childId === 'BAB-001',
    'Handoff token accepts tomorrow (offline clock tolerance)');
  assert(await parseHandoffToken(built.sealed, { now: new Date(2026, 11, 30, 12, 0, 0), secret }) === null,
    'Handoff token rejects dates beyond the today ± 1 day window');
  assert(await parseHandoffToken(built.sealed, { now: localNoon, secret: 'different-secret' }) === null,
    'Handoff token rejects a wrong AES-GCM key');

  // Flip a character in the middle of the ciphertext (not the final base64url
  // character, whose low bits can be padding and decode to the same bytes).
  const sealedParts = built.sealed.split('.');
  const ciphertextPart = sealedParts[2];
  const tamperIndex = Math.floor(ciphertextPart.length / 2);
  const flipped = ciphertextPart[tamperIndex] === 'A' ? 'B' : 'A';
  const tamperedCiphertext = `${ciphertextPart.slice(0, tamperIndex)}${flipped}${ciphertextPart.slice(tamperIndex + 1)}`;
  const tampered = `${sealedParts[0]}.${sealedParts[1]}.${tamperedCiphertext}`;
  assert(tampered !== built.sealed, 'Tamper helper actually modifies the sealed envelope');
  assert(await parseHandoffToken(tampered, { now: localNoon, secret }) === null,
    'AES-GCM authentication rejects tampered ciphertext');
  assert(await parseHandoffToken(JSON.stringify({
    childId: 'BAB-001', schoolId: 'SCH-01', ageMonths: 96, gender: 'F',
    chartMode: 'HOTV', wearsGlasses: 0, Child_Name: 'Test Child',
  }), { now: localNoon, secret }) === null,
    'Plaintext JSON with PII/forbidden keys is never accepted as a handoff token');

  const fallbackBuilt = await buildHandoffToken(baseInput, { now: localNoon });
  assert((await parseHandoffToken(fallbackBuilt.sealed, { now: localNoon }))?.childId === 'BAB-001',
    'Deterministic offline fallback keeps QR generation functional without env secret');

  console.log('\n=== Phase 1 v6.4: Option A-RLS local draft & photo store ===');
  const memory = new Map<string, string>();
  const mockStorage = {
    get length() { return memory.size; },
    key: (index: number) => Array.from(memory.keys())[index] ?? null,
    getItem: (key: string) => memory.get(key) ?? null,
    setItem: (key: string, value: string) => { memory.set(key, String(value)); },
    removeItem: (key: string) => { memory.delete(key); },
    clear: () => { memory.clear(); },
  };
  (globalThis as unknown as { localStorage: typeof mockStorage }).localStorage = mockStorage;

  memory.set('albasar_active_draft_v1', JSON.stringify({ version: 1, childName: 'Legacy PII Child' }));
  memory.set('albasar_active_draft_tmp', JSON.stringify({ childName: 'Other Legacy PII' }));
  const draftWithPiI = {
    version: 1, updatedAt: 0, activeStep: 2, childId: 'BAB-001', childName: 'Should Never Persist',
    consentFlashPhoto: 1, gradeLevel: 2, ageYears: 8, gender: 'أنثى', wearsGlasses: 0,
    parentalConsent: 1, whoPreScreen: {}, paperOd: '6/6', paperOs: '6/6', paperTimeSec: 12,
    paperStationStarted: false, smartOd: '6/6', smartOs: '6/6', smartTimeSec: 10, smartStationStarted: true,
    chartMode: 'HOTV', hirschbergMM: 0.2, hirschbergRecorded: false, mrd1MM: 4.1, mrd1Recorded: false,
    aiQualityFlag: 0, triageOcularFlag: 0, asthenopiaScore: 0, externalEyeFindings: [],
    externalEyeOther: '', externalEyeScreened: false, hasDraftPhoto: true,
  };
  const sanitized = sanitizeDraftForStorage(draftWithPiI);
  assert(!('childName' in sanitized) && !('hasDraftPhoto' in sanitized),
    'sanitizeDraftForStorage strips childName and hasDraftPhoto');
  assert(saveScreeningDraft(draftWithPiI as never), 'Draft saves successfully to mocked localStorage');
  assert(!memory.has('albasar_active_draft_v1') && !memory.has('albasar_active_draft_tmp'),
    'Legacy v1/temp draft keys are purged from localStorage');
  const storedRaw = memory.get('albasar_active_draft_v2') ?? '';
  assert(storedRaw.length > 0 && !storedRaw.includes('Should Never Persist') && !storedRaw.includes('childName'),
    'Stored draft JSON contains zero Child_Name PII');
  const loaded = loadScreeningDraft();
  assert(loaded?.childId === 'BAB-001' && !('childName' in (loaded as object)),
    'Loaded draft restores pseudonymous fields without reviving childName');
  clearScreeningDraft();
  assert(!memory.has('albasar_active_draft_v2'), 'clearScreeningDraft removes the active draft');

  const eyePhotoModule = await import('../src/utils/eyePhotoStore') as Record<string, unknown>;
  assert(typeof eyePhotoModule.purgeLegacyEyePhotoStore === 'function', 'eyePhotoStore exposes legacy purge guard');
  assert(!('saveEyePhoto' in eyePhotoModule) && !('getEyePhoto' in eyePhotoModule) && !('deleteEyePhoto' in eyePhotoModule),
    'eyePhotoStore exposes no photo write/read API (Option A-RLS)');
  const eyePhotoSource = read('src/utils/eyePhotoStore.ts');
  assert(eyePhotoSource.includes("'albasar_eye_photos'") && eyePhotoSource.includes('deleteDatabase'),
    'Legacy albasar_eye_photos IndexedDB is deleted on boot');
  assert(!/\.put\s*\(/.test(eyePhotoSource), 'eyePhotoStore contains no IndexedDB put/write path');

  console.log('\n=== Phase 1 v6.4: Hashed supervisor PIN & admin bypass ===');
  const salt = 'phase1-unit-salt';
  const pin = '482913';
  const digest = await hashSupervisorPin(pin, salt);
  const expectedHash = `sha256:${salt}:${digest}`;
  assert(parseSupervisorPinHash(expectedHash)?.salt === salt, 'Salted SHA-256 hash format parses');
  assert(await verifySupervisorPin(pin, expectedHash) === 'ok', 'Correct PIN verifies against salted SHA-256 hash');
  assert(await verifySupervisorPin('000000', expectedHash) === 'invalid', 'Wrong PIN is rejected');
  assert(await verifySupervisorPin(pin, '') === 'unconfigured', 'Missing hash configuration fails closed');
  const calibrationSource = read('src/components/CalibrationModule.tsx');
  assert(!/const\s+SUPERVISOR_PIN\s*=\s*['"]/.test(calibrationSource), 'No hardcoded supervisor PIN remains in CalibrationModule');
  assert(calibrationSource.includes('verifySupervisorPin') && calibrationSource.includes('isAdmin'),
    'CalibrationModule uses hash verification and allows authenticated admin bypass');

  console.log('\n=== Phase 1 v6.4: Versions, typo & RAM-only references ===');
  assert(APP_BUILD_VERSION === 'v6.4', 'APP_BUILD_VERSION is v6.4');
  assert(CV_ENGINE_VERSION === 'ocularImageAnalysis-v6.4-classical', 'CV_ENGINE_VERSION is v6.4 classical');
  const appSource = read('src/App.tsx');
  assert(!appSource.includes('但'), 'Stray Chinese character was fixed in App.tsx');
  assert(!/saveEyePhoto|getEyePhoto|deleteEyePhoto/.test(appSource),
    'App.tsx has zero eye-photo persistence calls');
  assert(appSource.includes('purgeLegacyEyePhotoStore'), 'App boot purges legacy eye photo IndexedDB');
  assert(!/\bchildName\b\s*[,:]/.test(read('src/utils/screeningDraft.ts').replace(/\/\*[\s\S]*?\*\//g, '')),
    'screeningDraft storage module contains no childName field');
}
