#!/usr/bin/env tsx
/**
 * Al-Basar v5.2 Release Verification Script
 *
 * Usage: npx tsx scripts/verify-v52-release.ts
 *
 * Exit codes:
 *   0 - All checks passed
 *   1 - One or more checks failed
 */

import { spawn } from 'child_process';
import { readFileSync, existsSync, readdirSync } from 'fs';
import { join, resolve } from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = resolve(__filename, '..');
const PROJECT_ROOT = resolve(__dirname, '..');

let allPassed = true;
const results: Array<{ name: string; pass: boolean; output?: string }> = [];

const runCommand = (cmd: string, args: string[] = [], cwd = PROJECT_ROOT, timeout = 60000): Promise<{ code: number; stdout: string; stderr: string }> => {
  return new Promise((resolve, reject) => {
    const proc = spawn(cmd, args, { cwd, shell: true, stdio: ['pipe', 'pipe', 'pipe'], timeout });
    let stdout = '';
    let stderr = '';

    proc.stdout.on('data', (data) => stdout += data);
    proc.stderr.on('data', (data) => stderr += data);

    proc.on('close', (code) => {
      resolve({ code: code ?? 0, stdout, stderr });
    });

    proc.on('error', (err) => reject(err));
    proc.on('timeout', () => {
      proc.kill();
      resolve({ code: 124, stdout, stderr: 'Process timed out' });
    });
  });
};

const assert = (cond: boolean, msg: string): boolean => {
  if (!cond) {
    console.error(`❌ FAIL: ${msg}`);
    allPassed = false;
    return false;
  }
  console.log(`✓ ${msg}`);
  return true;
};

console.log('='.repeat(60));
console.log('Al-Basar v5.2 Release Verification');
console.log('='.repeat(60));

// ===========================================
// PHASE 1: TypeScript + Build
// ===========================================
console.log('\n## Phase 1: TypeScript & Build Checks ##\n');

console.log('Running `npm run lint` (tsc --noEmit)...');
const lintResult = await runCommand('npx', ['tsc', '--noEmit'], PROJECT_ROOT);
const lintPass = lintResult.code === 0;
results.push({ name: 'TypeScript lint (tsc --noEmit)', pass: lintPass, output: lintResult.stdout + lintResult.stderr });
assert(lintPass, 'TypeScript pass');

console.log('\nRunning `npm run build` (vite build)...');
const buildResult = await runCommand('npm', ['run', 'build'], PROJECT_ROOT, 120000);
const buildPass = buildResult.code === 0;
results.push({ name: 'Production build (vite build)', pass: buildPass, output: buildResult.stdout + buildResult.stderr });
assert(buildPass, 'Production build passed');

// Check dist files exist (after build)
const distDir = join(PROJECT_ROOT, 'dist');
const distFilesToCheck = ['index.html', 'manifest.json', 'manifest.webmanifest', 'sw.js'];
for (const file of distFilesToCheck) {
  const filePath = join(distDir, file);
  const exists = existsSync(filePath);
  results.push({ name: `dist/${file} exists`, pass: exists });
  assert(exists, `dist/${file} exists`);
}

// Check dist/screenshots exists
const distScreenshots = join(distDir, 'screenshots');
if (existsSync(distScreenshots)) {
  const files = readdirSync(distScreenshots);
  results.push({ name: `dist/screenshots has ${files.length} files`, pass: files.length > 0 });
  console.log(`✓ dist/screenshots has ${files.length} files`);
}

// Check sw.js has the v6.4 cache name
if (existsSync(join(distDir, 'sw.js'))) {
  const swContent = readFileSync(join(distDir, 'sw.js'), 'utf-8');
  const hasV64Cache = swContent.includes('albasar-v64');
  results.push({ name: 'SW cache albasar-v64', pass: hasV64Cache });
  assert(hasV64Cache, 'SW cache is albasar-v64');
  const hasCrossOriginPassThrough = swContent.includes('url.origin !== self.location.origin');
  results.push({ name: 'SW cross-origin pass-through', pass: hasCrossOriginPassThrough });
  assert(hasCrossOriginPassThrough, 'SW lets cross-origin (Supabase) requests pass through without caching');
}

// Check public/sw.js has SKIP_WAITING message listener
if (existsSync(join(PROJECT_ROOT, 'public', 'sw.js'))) {
  const swContent = readFileSync(join(PROJECT_ROOT, 'public', 'sw.js'), 'utf-8');
  const hasSkipWaitingListener = swContent.includes('SKIP_WAITING');
  results.push({ name: 'SW has SKIP_WAITING listener', pass: hasSkipWaitingListener });
  assert(hasSkipWaitingListener, 'SW has SKIP_WAITING message listener');
}

// ===========================================
// PHASE 2: Unit Tests (tsx)
// ===========================================
console.log('\n## Phase 2: Unit Probes ##\n');

const unitResult = await runCommand('npx', ['tsx', 'scripts/.unit-probe.ts'], PROJECT_ROOT);
const unitPass = unitResult.code === 0;
results.push({ name: 'Unit proposition tests', pass: unitPass, output: unitResult.stdout + unitResult.stderr });

if (!unitPass) {
  console.error(unitResult.stdout + ' ' + unitResult.stderr);
} else {
  console.log(unitResult.stdout);
}
assert(unitPass, 'Unit proposition tests passed');

// ===========================================
// PHASE 3: Additional verifications
// ===========================================
console.log('\n## Phase 3: Additional Checks ##\n');

// Check .gitignore has tmp-* and .env.local
if (existsSync(join(PROJECT_ROOT, '.gitignore'))) {
  const gitignore = readFileSync(join(PROJECT_ROOT, '.gitignore'), 'utf-8');
  const hasTmpIgnore = gitignore.includes('tmp-*');
  const hasEnvLocal = gitignore.includes('.env.local');
  results.push({ name: '.gitignore has tmp-*', pass: hasTmpIgnore });
  results.push({ name: '.gitignore has .env.local', pass: hasEnvLocal });
  assert(hasTmpIgnore, '.gitignore ignores tmp-*');
  assert(hasEnvLocal, '.gitignore ignores .env.local');
}

// Check public/screenshots/ exists
const publicScreenshots = join(PROJECT_ROOT, 'public', 'screenshots');
const publicScreenshotsExists = existsSync(publicScreenshots);
results.push({ name: 'public/screenshots directory exists', pass: publicScreenshotsExists });
assert(publicScreenshotsExists, 'public/screenshots directory exists');

// Check root screenshots/ was deleted (should not exist or be empty)
const rootScreenshots = join(PROJECT_ROOT, 'screenshots');
const rootScreenshotsExists = existsSync(rootScreenshots);
if (rootScreenshotsExists) {
  results.push({ name: 'root screenshots/ was deleted', pass: false });
  assert(false, 'root screenshots/ directory should have been deleted');
} else {
  results.push({ name: 'root screenshots/ was deleted', pass: true });
  assert(true, 'root screenshots/ was deleted');
}

// ===========================================
// Summary
// ===========================================
console.log('\n' + '='.repeat(60));
console.log('VERIFICATION SUMMARY');
console.log('='.repeat(60));

for (const r of results) {
  const status = r.pass ? '✅ PASS' : '❌ FAIL';
  console.log(`${status}: ${r.name}`);
}

console.log('\n' + '='.repeat(60));
if (allPassed) {
  console.log('✅ All verification checks passed!');
  process.exit(0);
} else {
  console.log('❌ Some checks failed. Review output above.');
  process.exit(1);
}