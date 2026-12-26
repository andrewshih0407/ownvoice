// Calls the OwnVoice backend (backend/app.py). Audio goes up as a WAV file.
import { File } from 'expo-file-system';
import { SpeechLang } from './store';

export type ApiError = { kind: 'unreachable'; detail?: string } | { kind: 'server'; message: string };

const TIMEOUT_MS = 60000; // first call loads the model on the server and can be slow

export const cleanUrl = (url: string): string => url.trim().replace(/\/+$/, '');

async function call(url: string, init: RequestInit): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } catch (e) {
    throw { kind: 'unreachable', detail: e instanceof Error ? e.message : String(e) } as ApiError;
  } finally {
    clearTimeout(timer);
  }
}

async function errorFrom(res: Response): Promise<ApiError> {
  let message = `HTTP ${res.status}`;
  try {
    const body = await res.json();
    if (typeof body?.detail === 'string') message = body.detail;
  } catch {
    // keep the status line
  }
  return { kind: 'server', message };
}

export async function health(server: string): Promise<void> {
  const res = await call(`${cleanUrl(server)}/health`, { method: 'GET' });
  if (!res.ok) throw await errorFrom(res);
}

/** Model ids the server offers (GET /models). Older servers without it return []. */
export async function listModels(server: string): Promise<string[]> {
  try {
    const res = await call(`${cleanUrl(server)}/models`, { method: 'GET' });
    if (!res.ok) return [];
    const body = await res.json();
    return Array.isArray(body?.models) ? body.models.map((m: { id?: string }) => String(m.id ?? '')) : [];
  } catch {
    return [];
  }
}

export async function transcribe(server: string, fileUri: string, lang: SpeechLang, model: string): Promise<string> {
  const form = new FormData();
  // Expo's fetch takes an expo-file-system File (a Blob) as the multipart file part.
  form.append('file', new File(fileUri), 'speech.wav');
  form.append('language', lang);
  form.append('models', model);
  form.append('baseline', 'false');
  const res = await call(`${cleanUrl(server)}/transcribe`, { method: 'POST', body: form });
  if (!res.ok) throw await errorFrom(res);
  const body = await res.json();
  return String(body?.transcript ?? '').trim();
}

export const isApiError = (e: unknown): e is ApiError =>
  typeof e === 'object' && e !== null && 'kind' in e;
