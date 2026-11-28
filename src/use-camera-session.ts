import { useCallback, useEffect, useRef, useState } from 'react';
import { connectLucy, type Session } from './realtime';
import { api } from './account';

type CameraRequest = {
  camera: string;
  cloud?: { prompt: string; fast: boolean; token: string; image?: File; enhance: boolean; admin?: boolean };
};

type Capture = {
  controller: AbortController;
  input?: MediaStream;
  remote?: MediaStream;
  session?: Session;
  bypass: boolean;
  startedAt?: number;
};

const idleQuality = { latency: null, fps: null, quality: 'Not connected' };

function stopTracks(stream?: MediaStream) {
  stream?.getTracks().forEach(track => track.stop());
}

async function listCameras() {
  if (!navigator.mediaDevices?.enumerateDevices) return null;
  try {
    return (await navigator.mediaDevices.enumerateDevices()).filter(device => device.kind === 'videoinput');
  } catch {
    return null;
  }
}

function cameraAccessMessage(error: unknown) {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return 'Camera access is blocked. Allow camera access for Meno in your app or browser settings, then try again.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'No camera was found. Connect or enable a webcam, then refresh the camera list.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'The camera is busy or unavailable. Close other apps using it, then try again.';
  }
  if (name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError') {
    return 'That camera is no longer available. Choose another camera or reconnect it.';
  }
  if (name === 'SecurityError') {
    return 'Camera access is blocked by this app’s security settings.';
  }
  return error instanceof Error ? error.message : 'Could not start camera.';
}

export function useCameraSession(onStop: () => void, onError: (message: string) => void) {
  const local = useRef<HTMLVideoElement>(null);
  const output = useRef<HTMLVideoElement>(null);
  const current = useRef<Capture | null>(null);
  const [startupStep, setStartupStep] = useState(0);
  const [state, setState] = useState('idle');
  const [cameras, setCameras] = useState<MediaDeviceInfo[] | null>(null);
  const [bypass, setBypass] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [quality, setQuality] = useState<{
    latency: number | null;
    fps: number | null;
    quality: string;
  }>(idleQuality);
  const active = state === 'connected' || state === 'generating' || state === 'demo';
  const reportFailure = (category: 'provider_connect' | 'provider_session' | 'camera_access') => {
    if (typeof crypto === 'undefined' || !crypto.randomUUID) return;
    void api('/api/v1/me/session-failures', 'POST', {
      diagnostic_id: crypto.randomUUID(), category,
    }).catch(() => { });
  };

  const stop = useCallback(() => {
    const capture = current.current;
    current.current = null;
    capture?.controller.abort();
    capture?.session?.stop();
    stopTracks(capture?.input);
    if (capture?.remote !== capture?.input) stopTracks(capture?.remote);
    if (local.current) local.current.srcObject = null;
    if (output.current) output.current.srcObject = null;
    onStop();
    setState('idle');
    setBypass(false);
  }, [onStop]);

  useEffect(() => () => stop(), [stop]);
  const refreshCameras = useCallback(async () => {
    const devices = await listCameras();
    setCameras(devices);
  }, []);

  useEffect(() => {
    let mounted = true;
    const mediaDevices = navigator.mediaDevices;
    const refresh = () => {
      void listCameras().then(devices => {
        if (mounted) setCameras(devices);
      });
    };
    refresh();
    mediaDevices?.addEventListener?.('devicechange', refresh);
    return () => {
      mounted = false;
      mediaDevices?.removeEventListener?.('devicechange', refresh);
    };
  }, []);

  useEffect(() => {
    const capture = current.current;
    if (!active || !capture) return;
    const started = capture.startedAt ??= performance.now();
    const timer = window.setInterval(() => setSeconds(Math.floor((performance.now() - started) / 1000)), 1000);
    return () => window.clearInterval(timer);
  }, [active]);

  async function start({ camera, cloud }: CameraRequest) {
    if (current.current) return;
    const capture: Capture = { controller: new AbortController(), bypass: false };
    current.current = capture;
    const { signal } = capture.controller;
    setStartupStep(0);
    setState('connecting');
    setSeconds(0);
    setQuality({ ...idleQuality, quality: 'Connecting' });

    try {
      const model = cloud
        ? (await import('@decartai/sdk')).models.realtime('lucy-2.6')
        : { width: 1280, height: 720, fps: 30 };
      const targetFps = typeof model.fps === 'number'
        ? model.fps
        : model.fps.ideal ?? model.fps.max ?? 30;
      if (signal.aborted) return;
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera access requires a secure app window, HTTPS, or localhost.');
      const input = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          ...(camera ? { deviceId: { exact: camera } } : {}),
          width: { ideal: model.width },
          height: { ideal: model.height },
          frameRate: { ideal: targetFps, max: Math.max(30, targetFps) },
        },
      });
      if (signal.aborted) {
        stopTracks(input);
        return;
      }
      setStartupStep(1);
      capture.input = input;
      if (local.current) local.current.srcObject = input;

      const devices = await listCameras();
      if (signal.aborted) return;
      setCameras(devices);
      input.getVideoTracks()[0]?.addEventListener('ended', () => {
        if (signal.aborted) return;
        reportFailure('camera_access');
        stop();
        onError('The camera disconnected. Reconnect it and start a new session.');
      }, { once: true });
      if (!cloud) {
        if (output.current) output.current.srcObject = input;
        setState('demo');
        return;
      }

      setStartupStep(2);
      const session = await connectLucy(input, cloud.prompt, cloud.fast, cloud.token,
        stream => {
          if (signal.aborted) {
            stopTracks(stream);
            return;
          }
          const previous = capture.remote;
          capture.remote = stream;
          if (previous && previous !== stream && previous !== input) stopTracks(previous);
          if (output.current && !capture.bypass) output.current.srcObject = stream;
        },
        next => { if (!signal.aborted) setState(next); },
        quality => {
          if (!signal.aborted) setQuality({
            latency: quality.metrics.g2gMs, fps: quality.metrics.fps, quality: quality.quality,
          });
        },
        reason => {
          if (signal.aborted) return;
          reportFailure('provider_session');
          stop();
          onError(reason === 'insufficient_credits'
            ? 'Provider credits are exhausted. Your camera has been stopped.'
            : `Session ended: ${reason}`);
        }, signal, cloud.image, cloud.enhance, cloud.admin);
      if (signal.aborted) session.stop();
      else capture.session = session;
    } catch (error) {
      if (signal.aborted) return;
      reportFailure(cloud ? 'provider_connect' : 'camera_access');
      stop();
      onError(cloud
        ? 'Could not start MenoSwap. Check your connection and session access, then try again.'
        : cameraAccessMessage(error));
    }
  }

  function toggleBypass() {
    const capture = current.current;
    if (!capture?.input) return false;
    capture.bypass = !capture.bypass;
    if (output.current) output.current.srcObject = capture.bypass ? capture.input : capture.remote ?? capture.input;
    setBypass(capture.bypass);
    return true;
  }

  return {
    local, output, cameras, seconds, quality, state, startupStep, active, running: state !== 'idle', bypass,
    start, stop, toggleBypass, refreshCameras,
    update: (prompt: string, image: File | undefined, enhance: boolean) =>
      current.current?.session?.update(prompt, image, enhance),
  };
}
