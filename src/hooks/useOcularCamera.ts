/**
 * Protocol v6.4 — Step 3 live-camera hook (Phase 5).
 *
 * Owns the <video> MediaStream with the frozen 4-tier constraint ladder,
 * the 350 ms HAL release cooldown between stop→start, secure-context gating
 * and calm Arabic error messages. Three calm UI states are exposed so the
 * capture card can render: starting → live → error (plus the consent-off
 * state handled by the parent).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  cameraConstraintsForFacing,
  describeCameraError,
  isCameraAvailable,
  releaseCameraCooldown,
  type SleepFn,
} from '../utils/cameraFallback';

export type OcularCameraState = 'idle' | 'starting' | 'live' | 'error';

export interface UseOcularCameraOptions {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  /** Injected sleep for tests (fake timers). Defaults to setTimeout. */
  sleep?: SleepFn;
  /** Per-attempt permission timeout (ms). Default 12 s, like the field build. */
  startTimeoutMs?: number;
  onStreamReady?: (stream: MediaStream) => void;
}

/** Rejects a promise that has not settled within `ms` (permission prompt). */
function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new DOMException('timeout', 'AbortError')), ms);
    promise.then(
      (value) => { clearTimeout(timer); resolve(value); },
      (error) => { clearTimeout(timer); reject(error); },
    );
  });
}

export interface UseOcularCameraResult {
  state: OcularCameraState;
  errorMessage: string;
  facingMode: 'user' | 'environment';
  torchOn: boolean;
  zoomLevel: number;
  stream: MediaStream | null;
  /** Resolves `true` when a stream is live, `false` on a calm Arabic failure. */
  start: (facing?: 'user' | 'environment') => Promise<boolean>;
  stop: () => void;
  toggleFacing: () => Promise<void>;
  setTorchOn: (on: boolean) => void;
  setZoomLevel: (value: number) => void;
}

export function useOcularCamera({
  videoRef,
  sleep,
  startTimeoutMs = 12000,
  onStreamReady,
}: UseOcularCameraOptions): UseOcularCameraResult {
  const [state, setState] = useState<OcularCameraState>('idle');
  const [errorMessage, setErrorMessage] = useState('');
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('environment');
  const [torchOn, setTorchOnState] = useState(false);
  const [zoomLevel, setZoomLevel] = useState(1);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const startingRef = useRef(false);

  const stop = useCallback(() => {
    setStream((current) => {
      current?.getTracks().forEach((track) => track.stop());
      return null;
    });
    const video = videoRef.current;
    if (video?.srcObject) {
      (video.srcObject as MediaStream).getTracks().forEach((track) => track.stop());
      video.srcObject = null;
    }
    setTorchOnState(false);
    setState('idle');
  }, [videoRef]);

  const start = useCallback(async (facing: 'user' | 'environment' = facingMode) => {
    if (startingRef.current) return;
    startingRef.current = true;
    setErrorMessage('');

    if (!isCameraAvailable()) {
      setState('error');
      setErrorMessage(
        typeof window !== 'undefined' && window.isSecureContext === false
          ? 'الكاميرا تتطلب اتصالاً آمناً (HTTPS). أعد المحاولة من رابط آمن.'
          : 'متصفحك لا يدعم فتح الكاميرا. استخدم زر «كاميرا الهاتف» لالتقاط الصورة بدلاً من ذلك.',
      );
      startingRef.current = false;
      return false;
    }

    // Stop any previous session, then honour the Camera2 HAL cooldown.
    const previous = videoRef.current?.srcObject as MediaStream | null;
    previous?.getTracks().forEach((track) => track.stop());
    if (videoRef.current) videoRef.current.srcObject = null;
    await releaseCameraCooldown(sleep);

    setState('starting');
    setFacingMode(facing);
    const tiers = cameraConstraintsForFacing(facing);

    let lastError: unknown = null;
    for (const constraints of tiers) {
      try {
        const nextStream = await withTimeout(
          navigator.mediaDevices.getUserMedia(constraints),
          startTimeoutMs,
        );
        const video = videoRef.current;
        if (video) {
          video.srcObject = nextStream;
          await video.play().catch(() => undefined);
        }
        setStream(nextStream);
        setState('live');
        onStreamReady?.(nextStream);
        startingRef.current = false;
        return true;
      } catch (error) {
        lastError = error;
        // Try the next, more permissive tier; final failure shows Arabic UI.
      }
    }

    setState('error');
    setErrorMessage(describeCameraError(lastError));
    startingRef.current = false;
    return false;
  }, [facingMode, onStreamReady, sleep, startTimeoutMs, videoRef]);

  const toggleFacing = useCallback(async () => {
    const next = facingMode === 'environment' ? 'user' : 'environment';
    stop();
    await start(next);
  }, [facingMode, start, stop]);

  const setTorchOn = useCallback((on: boolean) => {
    setTorchOnState(on);
    const track = stream?.getVideoTracks()[0];
    if (!track) return;
    const capabilities = track.getCapabilities?.() as MediaTrackCapabilities & { torch?: boolean };
    if (capabilities?.torch) {
      void track.applyConstraints({ advanced: [{ torch: on } as MediaTrackConstraintSet] }).catch(() => setTorchOnState(false));
    } else {
      setTorchOnState(false);
    }
  }, [stream]);

  // Hard cleanup on unmount / step exit: never leave the HAL held.
  useEffect(() => stop, [stop]);

  return {
    state,
    errorMessage,
    facingMode,
    torchOn,
    zoomLevel,
    stream,
    start,
    stop,
    toggleFacing,
    setTorchOn,
    setZoomLevel,
  };
}
