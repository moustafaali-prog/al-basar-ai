/**
 * ============================================================
 * Protocol v6.4 — Step 3 camera fallback ladder (Phase 5, Law 7)
 * ============================================================
 *
 * Pure, dependency-free camera-resilience primitives:
 *  - the frozen 4-tier constraint ladder (1280×960@30 → 1280×720 →
 *    { facingMode } → { video: true }),
 *  - the 350 ms Android Camera2 HAL release cooldown,
 *  - `window.isSecureContext` gating,
 *  - a calm Arabic translator for every `DOMException` (zero raw English
 *    strings such as "Could not start video source" / "Server could not run"),
 *  - transient-canvas / object-URL disposal helpers (RAM-only eye frames).
 */

/** Minimum gap between `track.stop()` and the next `startCamera()` (ms). */
export const CAMERA_RELEASE_COOLDOWN_MS = 350;

/** The frozen constraint ladder, tried top-to-bottom. */
export const CAMERA_CONSTRAINT_TIERS: MediaStreamConstraints[] = [
  { video: { width: { ideal: 1280 }, height: { ideal: 960 }, frameRate: { ideal: 30 }, facingMode: { ideal: 'environment' } } },
  { video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: { ideal: 'environment' } } },
  { video: { facingMode: { ideal: 'environment' } } },
  { video: true },
];

/** Same ladder with an explicit facing mode (front/back toggle). */
export function cameraConstraintsForFacing(facing: 'user' | 'environment'): MediaStreamConstraints[] {
  return [
    { video: { width: { ideal: 1280 }, height: { ideal: 960 }, frameRate: { ideal: 30 }, facingMode: { ideal: facing } } },
    { video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: { ideal: facing } } },
    { video: { facingMode: { ideal: facing } } },
    { video: true },
  ];
}

/** True when `getUserMedia` is even allowed (secure context + API present). */
export function isCameraAvailable(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  if (window.isSecureContext === false) return false;
  return Boolean(navigator.mediaDevices?.getUserMedia);
}

/** Calm Arabic message for any camera failure — never the raw DOMException. */
export function describeCameraError(error: unknown): string {
  const name = error instanceof DOMException ? error.name : '';
  switch (name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
      return 'تم رفض إذن الكاميرا. افتح إعدادات المتصفح وفعّل الكاميرا لهذا الموقع ثم أعد المحاولة.';
    case 'NotFoundError':
    case 'DevicesNotFoundError':
    case 'OverconstrainedError':
      return 'لا توجد كاميرا متاحة بهذه المواصفات على هذا الجهاز.';
    case 'NotReadableError':
      return 'الكاميرا مشغولة بتطبيق آخر. أغلق أي تطبيق يستخدم الكاميرا ثم أعد المحاولة.';
    case 'TrackStartError':
    case 'AbortError':
      return 'تعذّر تشغيل الكاميرا. انتظر لحظات ثم أعد المحاولة.';
    case 'SecurityError':
      return 'الكاميرا تتطلب اتصالاً آمناً (HTTPS). أعد المحاولة من رابط آمن.';
    default:
      return 'تعذّر تشغيل الكاميرا على هذا الجهاز. استخدم زر «كاميرا الهاتف» لالتقاط الصورة بدلاً من ذلك.';
  }
}

/** Sleep helper with an injectable clock (tests use a fake timer). */
export type SleepFn = (ms: number) => Promise<void>;
export const defaultSleep: SleepFn = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Android Camera2 HAL release cooldown: after `track.stop()` the hardware
 * needs ~350 ms before the next `getUserMedia` can reopen it, otherwise the
 * second start fails with NotReadableError on many budget handsets.
 */
export async function releaseCameraCooldown(
  sleep: SleepFn = defaultSleep,
  cooldownMs: number = CAMERA_RELEASE_COOLDOWN_MS,
): Promise<void> {
  await sleep(cooldownMs);
}

/** Zero out a transient canvas so the decoded frame leaves GPU/RAM memory. */
export function releaseCanvas(canvas: HTMLCanvasElement | null | undefined): void {
  if (!canvas) return;
  canvas.width = 0;
  canvas.height = 0;
}

/** Revoke a blob/object URL the moment its image is no longer needed. */
export function releaseObjectUrl(url: string | null | undefined): void {
  if (!url) return;
  try {
    URL.revokeObjectURL(url);
  } catch {
    // Some WebViews throw on already-released URLs; nothing to do.
  }
}
