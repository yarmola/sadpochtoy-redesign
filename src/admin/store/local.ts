// Локальное хранилище: middleware Vite dev-сервера (scripts/vite-admin-api.ts) пишет прямо в content/ и public/img/.
import { BaseStore, ConflictError, type ListOpts, type Change, type CommitResult, type ContentStore, type StoredFile } from './types';

const API = '/__admin/api';
async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const r = await fetch(API + path, { ...init, headers: { 'X-Admin': '1', 'Content-Type': 'application/json', ...(init.headers || {}) } });
  const data = await r.json().catch(() => ({}));
  if (r.status === 409) throw new ConflictError(data.conflicts || []);
  if (!r.ok) throw new Error(data.error || `HTTP ${r.status}`);
  return data as T;
}

export async function localAvailable(): Promise<boolean> {
  try { const r = await fetch(API + '/ping', { headers: { 'X-Admin': '1' } }); return r.ok && (await r.json()).ok === true; } catch { return false; }
}

export class LocalStore extends BaseStore implements ContentStore {
  readonly kind = 'local' as const;
  readonly label = 'Локально · файлы на диске';
  readonly liveUrl = '../';
  list(dir: string, o: ListOpts = {}) {
    return call<{ head: string; files: StoredFile[] }>(`/tree?dir=${encodeURIComponent(dir)}${o.text === false ? '&text=0' : ''}${o.depth ? `&depth=${o.depth}` : ''}`);
  }
  async getMany(paths: string[]) { return (await Promise.all(paths.map((p) => this.get(p)))).filter((f) => f != null) as StoredFile[]; }
  async get(path: string) {
    try { const f = await call<{ sha: string; text: string }>(`/file?path=${encodeURIComponent(path)}`); return { path, ...f }; } catch { return null; }
  }
  async commit(changes: Change[], message: string, base: Record<string, string | null>): Promise<CommitResult> {
    const r = await call<{ written: number; build: string }>('/commit', { method: 'POST', body: JSON.stringify({ changes, message, base }) });
    return { note: `Записано файлов: ${r.written}. ${r.build}` };
  }
  imageUrl(p: string) { return '../' + p.replace(/^public\//, ''); }
}
