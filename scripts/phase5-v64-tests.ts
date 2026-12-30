/**
 * Phase 5 (v6.4) verification tests: Step 3 camera fallback ladder + Arabic
 * error translation + RAM disposal, Station A registry/block/consent controls,
 * the 120 s washout transition card, and the v6.4 training guide sync.
 * Invoked from `scripts/.unit-probe.ts` via `npm run test:unit`.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import {
  CAMERA_CONSTRAINT_TIERS,
  CAMERA_RELEASE_COOLDOWN_MS,
  cameraConstraintsForFacing,
  describeCameraError,
  isCameraAvailable,
  releaseCameraCooldown,
  releaseCanvas,
  releaseObjectUrl,
} from '../src/utils/cameraFallback';

type Assert = (condition: boolean, message: string) => void;
const read = (relativePath: string): string => readFileSync(resolve(process.cwd(), relativePath), 'utf-8');

/** A bare object that quacks like a canvas for the disposal helper. */
const fakeCanvas = () => ({ width: 640, height: 480 }) as unknown as HTMLCanvasElement;

export async function runPhase5V64Tests(assert: Assert): Promise<void> {
  console.log('\n=== Phase 5 v6.4: camera constraint ladder + HAL cooldown ===');
  assert(CAMERA_RELEASE_COOLDOWN_MS === 350, 'Camera2 HAL release cooldown is exactly 350 ms');
  assert(CAMERA_CONSTRAINT_TIERS.length === 4, 'Constraint ladder has exactly 4 tiers');
  // Tier order: 1280×960@30 → 1280×720 → { facingMode } → { video: true }.
  const t0 = CAMERA_CONSTRAINT_TIERS[0].video as Record<string, unknown>;
  const t1 = CAMERA_CONSTRAINT_TIERS[1].video as Record<string, unknown>;
  const t2 = CAMERA_CONSTRAINT_TIERS[2].video as Record<string, unknown>;
  const t3 = CAMERA_CONSTRAINT_TIERS[3].video;
  assert((t0.width as { ideal: number }).ideal === 1280 && (t0.height as { ideal: number }).ideal === 960
    && (t0.frameRate as { ideal: number }).ideal === 30, 'Tier 1 is 1280×960@30');
  assert((t1.width as { ideal: number }).ideal === 1280 && (t1.height as { ideal: number }).ideal === 720, 'Tier 2 is 1280×720');
  assert('facingMode' in t2 && !('width' in t2), 'Tier 3 relaxes to facingMode only');
  assert(t3 === true, 'Tier 4 is the universal { video: true }');
  const front = cameraConstraintsForFacing('user');
  assert(((front[0].video as { facingMode: { ideal: string } }).facingMode.ideal) === 'user',
    'Facing-aware ladder honours the requested camera');

  console.log('\n=== Phase 5 v6.4: calm Arabic camera errors (zero raw English) ===');
  const cases: Array<[string, string]> = [
    ['NotAllowedError', 'إذن'],
    ['NotFoundError', 'كاميرا'],
    ['NotReadableError', 'مشغولة'],
    ['TrackStartError', 'تعذّر'],
    ['SecurityError', 'HTTPS'],
  ];
  for (const [name, expectedFragment] of cases) {
    const message = describeCameraError(new DOMException('Could not start video source', name));
    assert(message.includes(expectedFragment), `${name} → calm Arabic message`);
    assert(!/Could not start video source|Server could not run|undefined|NaN/.test(message),
      `${name} → no raw English / placeholder leakage`);
  }
  assert(describeCameraError(new Error('Server could not run')).includes('كاميرا الهاتف'),
    'Unknown errors fall back to the native-camera suggestion');

  console.log('\n=== Phase 5 v6.4: cooldown + secure-context + RAM disposal ===');
  let slept = 0;
  await releaseCameraCooldown(async (ms) => { slept = ms; }, 350);
  assert(slept === 350, 'releaseCameraCooldown sleeps exactly the cooldown window');
  assert(typeof isCameraAvailable() === 'boolean', 'isCameraAvailable returns a boolean (safe off-device)');
  const canvas = fakeCanvas();
  releaseCanvas(canvas);
  assert(canvas.width === 0 && canvas.height === 0, 'releaseCanvas zeroes width/height (RAM-only frames)');
  let revoked = '';
  const realRevoke = URL.revokeObjectURL;
  URL.revokeObjectURL = ((url: string) => { revoked = url; }) as typeof URL.revokeObjectURL;
  releaseObjectUrl('blob:albasar-test');
  URL.revokeObjectURL = realRevoke;
  assert(revoked === 'blob:albasar-test', 'releaseObjectUrl revokes the object URL');
  releaseObjectUrl(null); // must not throw

  console.log('\n=== Phase 5 v6.4: Station A registry + block + consent controls ===');
  const registration = read('src/components/RegistrationAndPaperStation.tsx');
  assert(registration.includes('SCHOOL_REGISTRY'), 'Station A lists the frozen school registry');
  assert(registration.includes('randomBlockSeqLabel'), 'Station A displays the permuted-block label');
  assert(registration.includes('assentDeclinedCount'), 'Station A tracks a name-free verbal-assent decline counter');
  assert(registration.includes('SCH-01') || registration.includes('school.id'), 'Station A school selector is registry-driven');
  const ocular = read('src/components/OcularBiometryStation.tsx');
  assert(ocular.includes('useOcularCamera'), 'Step 3 uses the dedicated camera hook');
  assert(ocular.includes('releaseCanvas'), 'Step 3 disposes transient canvases (RAM-only)');
  assert(!ocular.includes('Could not start video source'), 'Step 3 never surfaces raw English camera errors');

  console.log('\n=== Phase 5 v6.4: 120 s washout transition card ===');
  const washout = read('src/components/WashoutTimer.tsx');
  assert(washout.includes('const WASHOUT_SECONDS = 120;'), 'Washout window is 120 seconds');
  const app = read('src/App.tsx');
  assert(app.includes('<WashoutTimer') || app.includes('WashoutTimer'), 'App renders the washout timer');
  assert(app.includes('راحة بصرية إلزامية'), 'App shows the mandatory washout transition card (B → C)');
  assert(app.includes('paperCompletedAt && !smartCompletedAt'), 'Washout card gates the paper → smart transition');

  console.log('\n=== Phase 5 v6.4: v6.4 training guide sync (no legacy / no 48h) ===');
  for (const file of ['guide.template.html', 'public/guide.html', 'src/components/trainingContent.ts', 'src/components/InteractiveStudentTrainingModal.tsx']) {
    const source = read(file);
    assert(!source.includes('48 ساعة'), `${file} has no 48-hour promise`);
    assert(!source.includes('الرقم الفردي') && !source.includes('الرقم الزوجي'), `${file} has no ID-parity crossover text`);
    assert(!/yerine|英文|masked؟/.test(source), `${file} has no mixed-language / placeholder artifacts`);
  }
  const guide = read('public/guide.html');
  assert(guide.includes('BAB-001') && guide.includes('BAB-540'), 'Guide states the BAB-001..540 frame');
  assert(guide.includes('كتل عشوائية'), 'Guide describes permuted-block randomization');
  assert(guide.includes('أولوية مراجعة عاجلة بأقرب وقت'), 'Guide uses the approved urgent wording');
}
