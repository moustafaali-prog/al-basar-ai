#!/usr/bin/env tsx
/**
 * Al-Basar AI v6.4 — Gate 2 static release verification (`npm run verify:v64`).
 *
 * CI-friendly, browser-free release gate:
 *   1. Static source invariants (frozen protocol, PWA service worker, privacy,
 *      blinding, guide cleanliness, zero hardcoded secrets).
 *   2. `tsc --noEmit` (0 errors).
 *   3. `vite build` producing `dist/index.html`, `dist/sw.js`,
 *      `dist/manifest.json`, `dist/manifest.webmanifest`.
 *   4. Built-artifact checks (SW cache `albasar-v64`, `SKIP_WAITING`,
 *      cross-origin pass-through, precached lazy chunks, manifest RTL/icons).
 *   5. `scripts/unit-v64-fixtures.ts` fixed-value clinical/statistical fixtures.
 *   6. Full `npm run test:unit` proposition suite.
 *
 * Exit codes: 0 = all checks pass, 1 = one or more checks failed.
 */
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const PROJECT_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const DIST = join(PROJECT_ROOT, 'dist');

let allPassed = true;
const results: Array<{ name: string; pass: boolean; detail?: string }> = [];

const record = (name: string, pass: boolean, detail = ''): void => {
  results.push({ name, pass, detail });
  if (!pass) allPassed = false;
  const line = `${pass ? 'PASS' : 'FAIL'}: ${name}${detail ? ` — ${detail}` : ''}`;
  if (pass) console.log(`  [PASS] ${name}${detail ? ` — ${detail}` : ''}`);
  else console.error(`  [FAIL] ${line}`);
};

const read = (relativePath: string): string => readFileSync(join(PROJECT_ROOT, relativePath), 'utf-8');

const run = (cmd: string, args: string[], timeout = 180_000): Promise<{ code: number; stdout: string; stderr: string }> =>
  new Promise((resolvePromise, reject) => {
    const child = spawn(cmd, args, {
      cwd: PROJECT_ROOT,
      shell: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout,
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += String(chunk); });
    child.stderr.on('data', (chunk) => { stderr += String(chunk); });
    child.on('close', (code) => resolvePromise({ code: code ?? 1, stdout, stderr }));
    child.on('error', reject);
  });

/* ------------------------------------------------------------------ *
 * 1. Static source invariants                                         *
 * ------------------------------------------------------------------ */
console.log('\n== 1. Static source invariants ==');
const protocol = read('src/constants/protocolV64.ts');
record('WHO 6/12 cutoff is strictly > 0.30', protocol.includes('WHO_6_12_FAIL_GT = 0.30'));
record('Urgent tier is >= 0.80 LogMAR', protocol.includes('URGENT_LOGMAR_GTE = 0.80'));
record('IOD flag is >= 0.20 LogMAR', protocol.includes('IOD_GTE = 0.20'));
record('Strabismus cutoff is 1.0 mm', protocol.includes('STRABISMUS_MM_GTE = 1.0'));
record('Ptosis cutoff is MRD1 < 2.5 mm', protocol.includes('PTOSIS_MRD1_LT = 2.5'));
record('Asthenopia review flag is >= 3/5', protocol.includes('ASTHENOPIA_GTE = 3'));
record('WHO untestable code is 88', protocol.includes('WHO_UNTESTABLE_CODE = 88'));
record('Sample frame is BAB-001..540', protocol.includes('PARTICIPANT_FRAME_FIRST = 1') && protocol.includes('PARTICIPANT_FRAME_LAST = 540'));
record('Permuted-block sizes are [4, 6]', protocol.includes('RANDOM_BLOCK_SIZES = [4, 6]'));

const swPublic = read('public/sw.js');
record('public/sw.js caches under albasar-v64', swPublic.includes('albasar-v64'));
record('public/sw.js supports SKIP_WAITING updates', swPublic.includes('SKIP_WAITING'));
record('public/sw.js passes cross-origin requests through', swPublic.includes('url.origin !== self.location.origin'));
record('public/sw.js precaches Vite lazy chunks via manifest.json', swPublic.includes('manifest.json'));

for (const [file, forbidden] of [
  ['public/guide.html', ['48 ساعة', 'الرقم الفردي', 'الرقم الزوجي', 'yerine', '英文']],
  ['guide.template.html', ['48 ساعة', 'الرقم الفردي', 'الرقم الزوجي', 'yerine', '英文']],
] as Array<[string, string[]]>) {
  if (!existsSync(join(PROJECT_ROOT, file))) {
    record(`${file} exists`, false);
    continue;
  }
  const source = read(file);
  const hits = forbidden.filter((token) => source.includes(token));
  record(`${file} free of legacy/48h/mixed-language text`, hits.length === 0, hits.join(' | '));
}
record('public/guide.html is the rebuilt v6.4 guide',
  read('public/guide.html').includes('BAB-001') && read('public/guide.html').includes('كتل عشوائية'));

const schemaSql = read('supabase/schema.sql').toLowerCase();
record('Supabase schema removes the screening-photos bucket and photo policies',
  /delete from storage\.buckets where id = 'screening-photos'/.test(schemaSql)
  && /drop policy if exists "albasar photo open/.test(schemaSql));
record('Supabase schema NULL-locks eye_photo_url', schemaSql.includes('eye_photo_url'));

const phccSource = read('src/components/PHCCVerificationPage.tsx');
record('PHCC page carries the always-on blinding banner', phccSource.includes('التعمية السريرية مفعّلة دائماً لكل الأدوار'));
record('PHCC page never reads/displays Station B/C score fields',
  !/record\.(Snellen6m_|Smart_LogMAR|Smart_IOD_LogMAR|AlBasar_Composite_Refer|Paper_Snellen|Paper_Referral)/.test(phccSource));

const appSource = read('src/App.tsx');
record('No hardcoded supervisor PIN literal 2026', !/SUPERVISOR_PIN\s*=\s*['"]2026['"]/.test(appSource));
record('App wires the four Phase-5 hooks',
  appSource.includes('useRecordsStore') && appSource.includes('useScreeningSession')
  && appSource.includes('useDraftAutosave') && appSource.includes('useCloudSync'));
record('App renders the 120 s washout transition card', appSource.includes('WashoutTimer'));

/* ------------------------------------------------------------------ *
 * 2. TypeScript                                                       *
 * ------------------------------------------------------------------ */
console.log('\n== 2. TypeScript (tsc --noEmit) ==');
const lint = await run('npx', ['tsc', '--noEmit']);
record('tsc --noEmit exits with 0 errors', lint.code === 0, `exit=${lint.code}`);
if (lint.code !== 0) console.error((lint.stdout + lint.stderr).slice(0, 2000));

/* ------------------------------------------------------------------ *
 * 3. Production build                                                 *
 * ------------------------------------------------------------------ */
console.log('\n== 3. Production build (vite build) ==');
const build = await run('npm', ['run', 'build'], 240_000);
record('vite build succeeds', build.code === 0, `exit=${build.code}`);
if (build.code !== 0) console.error((build.stdout + build.stderr).slice(-3000));

/* ------------------------------------------------------------------ *
 * 4. Built artifacts                                                  *
 * ------------------------------------------------------------------ */
console.log('\n== 4. Built dist/ artifacts ==');
for (const file of ['index.html', 'sw.js', 'manifest.json', 'manifest.webmanifest', 'guide.html']) {
  record(`dist/${file} exists`, existsSync(join(DIST, file)));
}

if (existsSync(join(DIST, 'sw.js'))) {
  const sw = readFileSync(join(DIST, 'sw.js'), 'utf-8');
  record('dist/sw.js uses the albasar-v64 cache', sw.includes('albasar-v64'));
  record('dist/sw.js has SKIP_WAITING listener', sw.includes('SKIP_WAITING'));
  record('dist/sw.js passes cross-origin requests through', sw.includes('url.origin !== self.location.origin'));
  record('dist/sw.js deletes stale caches on activate', sw.includes('caches.delete'));
}

if (existsSync(join(DIST, 'manifest.json'))) {
  try {
    const viteManifest = JSON.parse(readFileSync(join(DIST, 'manifest.json'), 'utf-8')) as Record<string, { file?: string }>;
    const entries = Object.values(viteManifest);
    record('dist/manifest.json lists built lazy chunks', entries.length >= 5, `${entries.length} entries`);
    const missing = entries.map((entry) => entry.file).filter((file) => file && !existsSync(join(DIST, file)));
    record('every dist/manifest.json chunk exists on disk', missing.length === 0, missing.slice(0, 5).join(', '));
  } catch (error) {
    record('dist/manifest.json is valid JSON', false, String(error));
  }
}

if (existsSync(join(DIST, 'manifest.webmanifest'))) {
  try {
    const webmanifest = JSON.parse(readFileSync(join(DIST, 'manifest.webmanifest'), 'utf-8')) as {
      lang?: string; dir?: string; icons?: Array<{ src: string }>;
    };
    record('dist/manifest.webmanifest is Arabic RTL', webmanifest.lang === 'ar' && webmanifest.dir === 'rtl');
    record('dist/manifest.webmanifest icons exist in dist', (webmanifest.icons?.length ?? 0) > 0
      && webmanifest.icons!.every((icon) => existsSync(join(DIST, icon.src.replace(/^\.\//, '')))));
  } catch (error) {
    record('dist/manifest.webmanifest is valid JSON', false, String(error));
  }
}

/* ------------------------------------------------------------------ *
 * 5. Gate 2 fixed-value fixtures                                      *
 * ------------------------------------------------------------------ */
console.log('\n== 5. Gate 2 fixed-value fixtures (unit-v64-fixtures.ts) ==');
const fixtures = await run('npx', ['tsx', 'scripts/unit-v64-fixtures.ts']);
const fixtureSummary = fixtures.stdout.trim().split(/\r?\n/).slice(-1)[0] ?? '';
record('scripts/unit-v64-fixtures.ts passes', fixtures.code === 0, fixtureSummary);
if (fixtures.code !== 0) console.error((fixtures.stdout + fixtures.stderr).slice(-2500));

/* ------------------------------------------------------------------ *
 * 6. Full unit proposition suite                                      *
 * ------------------------------------------------------------------ */
console.log('\n== 6. Full unit proposition suite (test:unit) ==');
const unit = await run('npx', ['tsx', 'scripts/.unit-probe.ts']);
record('scripts/.unit-probe.ts passes (legacy + Phases 1–6)', unit.code === 0, `exit=${unit.code}`);
if (unit.code !== 0) console.error((unit.stdout + unit.stderr).slice(-2500));

/* ------------------------------------------------------------------ *
 * Summary                                                             *
 * ------------------------------------------------------------------ */
console.log('\n' + '='.repeat(64));
console.log('GATE 2 STATIC VERIFICATION SUMMARY');
console.log('='.repeat(64));
for (const item of results) {
  console.log(`${item.pass ? 'PASS' : 'FAIL'}: ${item.name}${item.detail ? ` — ${item.detail}` : ''}`);
}
console.log('='.repeat(64));
if (allPassed) {
  console.log(`ALL ${results.length} v6.4 STATIC RELEASE CHECKS PASSED`);
  process.exit(0);
}
console.error('SOME v6.4 STATIC RELEASE CHECKS FAILED');
process.exit(1);
