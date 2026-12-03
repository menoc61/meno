import type { RealTimeClient } from '@decartai/sdk';
import { api } from './account';
export const desktop = '__TAURI_INTERNALS__' in window;
export async function command<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import('@tauri-apps/api/core'); return invoke<T>(name, args);
}
export type Session = { stop: () => void; update: (prompt: string, image?: File, enhance?: boolean) => Promise<void> };
export async function connectLucy(input: MediaStream, prompt: string, fast: boolean, token: string,
  onStream: (s: MediaStream) => void, onState: (s: string) => void, onQuality: (q: { metrics: { g2gMs: number | null; rttMs: number | null; fps: number | null }; quality: string }) => void,
  onEnd: (reason: string) => void, signal: AbortSignal, image?: File, enhance = true, admin = false): Promise<Session> {
  const { createDecartClient, models } = await import('@decartai/sdk');
  const client = createDecartClient({
    telemetry: false, logger: { debug: () => { }, info: () => { }, warn: () => { }, error: () => { } }, apiKeyProvider: async () => {
      if (signal.aborted) throw new Error('Session cancelled');
      if (token.trim()) return token.trim();
      if (admin) return (await api<{ apiKey: string }>('/api/v1/realtime-token', 'POST')).apiKey;
      if (desktop) return (await command<{ apiKey: string }>('create_realtime_token')).apiKey;
      const response = await fetch('/api/realtime-token', { method: 'POST', signal, headers: { 'Content-Type': 'application/json' } });
      if (!response.ok) throw new Error(response.status === 503 ? 'Token service is not configured. Add a temporary Decart client token in Settings.' : 'Could not obtain a temporary token. Check the token service.');
      return (await response.json()).apiKey;
    }
  });
  let realtime: RealTimeClient | undefined;
  let disconnected = false;
  const disconnect = () => {
    if (!realtime || disconnected) return;
    disconnected = true;
    realtime.disconnect();
  };
  signal.addEventListener('abort', disconnect, { once: true });
  try {
    realtime = await client.realtime.connect(input, {
      model: models.realtime('lucy-2.6'), mirror: 'auto', ...(fast ? { speed: 'fast' as const } : {}), retries: 1, capacityRetryBudgetMs: 5000,
      initialState: { prompt: { text: prompt, enhance }, ...(image ? { image } : {}) }, onRemoteStream: onStream, onConnectionChange: onState, onConnectionQuality: onQuality
    });
    if (signal.aborted) { disconnect(); throw new Error('Session cancelled'); }
    realtime.on('sessionEnded', e => onEnd(e.reason));
    realtime.on('error', () => onEnd('Connection interrupted. Please reconnect.'));
    const active = realtime;
    return { stop: () => { signal.removeEventListener('abort', disconnect); disconnect(); }, update: async (text, image, enhance = true) => { await active.set({ prompt: text, enhance, image: image ?? null }); } };
  } catch (e) { signal.removeEventListener('abort', disconnect); disconnect(); throw e; }
}
