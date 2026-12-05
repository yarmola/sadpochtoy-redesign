// Локальный бэкенд админки для `npm run dev`: читает и пишет content/ и public/img/ прямо на диск.
// Только для разработки: принимает запросы лишь с этой машины (loopback) и с заголовком X-Admin.
// После каждой записи перезапускает scripts/build-content.ts — публичный сайт в dev сразу видит изменения.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import type { Plugin, Connect } from 'vite';

const ROOTS = ['content/', 'public/img/'];
const TEXT = /\.(json|md|txt|svg)$/i;
/** sha как у git-объекта blob — совпадает с oid в GitHub, поэтому проверка конфликтов одинакова для обоих хранилищ. */
export const blobSha = (buf: Buffer) => crypto.createHash('sha1').update(`blob ${buf.length}\0`).update(buf).digest('hex');

function safe(root: string, rel: string): string {
  const norm = path.posix.normalize(String(rel || '').replace(/\\/g, '/'));
  if (norm.startsWith('/') || norm.includes('..') || !ROOTS.some((r) => norm.startsWith(r))) throw new Error(`путь вне разрешённых папок: ${rel}`);
  return path.join(root, norm);
}
const loopback = (a = '') => a === '127.0.0.1' || a === '::1' || a === '::ffff:127.0.0.1';

function walk(root: string, dir: string, withText: boolean, depth = 9, out: { path: string; sha: string; text?: string; size: number }[] = []) {
  const abs = path.join(root, dir);
  if (!fs.existsSync(abs)) return out;
  for (const e of fs.readdirSync(abs, { withFileTypes: true })) {
    if (e.name.startsWith('.')) continue;
    const rel = `${dir}/${e.name}`;
    if (e.isDirectory()) { if (depth > 1) walk(root, rel, withText, depth - 1, out); }
    else {
      const buf = fs.readFileSync(path.join(root, rel));
      out.push({ path: rel, sha: blobSha(buf), size: buf.length, ...(withText && TEXT.test(e.name) ? { text: buf.toString('utf8') } : {}) });
    }
  }
  return out;
}

const body = (req: Connect.IncomingMessage) => new Promise<any>((res, rej) => {
  const chunks: Buffer[] = [];
  let size = 0;
  req.on('data', (c: Buffer) => { size += c.length; if (size > 200e6) { rej(new Error('слишком большой запрос')); req.destroy(); } else chunks.push(c); });
  req.on('end', () => { try { res(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch (e) { rej(e); } });
  req.on('error', rej);
});

export function adminApi(root: string): Plugin {
  return {
    name: 'sadpochtoy-admin-api',
    apply: 'serve',
    // Записи админки не должны перезагружать саму админку посреди публикации: эти папки dev-сервер не отслеживает,
    // а после записи шлёт событие sadpochtoy:content — по нему перезагружается только публичный сайт (src/main.ts).
    config: () => ({ server: { watch: { ignored: ['**/content/**', '**/public/img/**', '**/public/data/**', '**/src/generated/**'] } } }),
    configureServer(server) {
      server.middlewares.use('/__admin/api', async (req, res) => {
        const send = (code: number, data: unknown) => { res.statusCode = code; res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(data)); };
        try {
          if (!loopback(req.socket.remoteAddress)) return send(403, { error: 'локальная админка доступна только с этой машины' });
          if (req.headers['x-admin'] !== '1') return send(403, { error: 'нет заголовка X-Admin' });
          const url = new URL(req.url || '/', 'http://x');
          if (url.pathname === '/ping') return send(200, { ok: true, root: path.basename(root) });
          if (url.pathname === '/tree' && req.method === 'GET') {
            const dir = url.searchParams.get('dir') || 'content';
            safe(root, dir + '/');
            return send(200, { head: headOf(root), files: walk(root, dir, url.searchParams.get('text') !== '0', Number(url.searchParams.get('depth')) || 9) });
          }
          if (url.pathname === '/file' && req.method === 'GET') {
            const abs = safe(root, url.searchParams.get('path') || '');
            if (!fs.existsSync(abs)) return send(404, { error: 'нет файла' });
            const buf = fs.readFileSync(abs);
            return send(200, { sha: blobSha(buf), text: buf.toString('utf8') });
          }
          if (url.pathname === '/commit' && req.method === 'POST') {
            const { changes = [], base = {}, message = '' } = await body(req);
            // Конфликты: файл изменился на диске после того, как админка его прочитала.
            const conflicts: string[] = [];
            for (const [p, sha] of Object.entries(base as Record<string, string | null>)) {
              const abs = safe(root, p);
              const cur = fs.existsSync(abs) ? blobSha(fs.readFileSync(abs)) : null;
              if (cur !== sha) conflicts.push(p);
            }
            if (conflicts.length) return send(409, { error: 'файлы изменились с момента загрузки', conflicts });
            for (const ch of changes as { path: string; text?: string; base64?: string; delete?: boolean }[]) {
              const abs = safe(root, ch.path);
              if (ch.delete) { if (fs.existsSync(abs)) fs.unlinkSync(abs); continue; }
              fs.mkdirSync(path.dirname(abs), { recursive: true });
              fs.writeFileSync(abs, ch.base64 != null ? Buffer.from(ch.base64, 'base64') : String(ch.text ?? ''));
            }
            let build = '';
            try { build = execFileSync(process.execPath, ['scripts/build-content.ts'], { cwd: root, encoding: 'utf8' }).trim(); }
            catch (e: any) { build = 'ошибка build-content: ' + (e.stderr || e.message); }
            server.config.logger.info(`[admin] ${changes.length} файлов: ${message}`);
            // src/generated не отслеживается — сбрасываем кэш модулей вручную, чтобы сайт получил свежие JSON.
            const graphs = [server.moduleGraph, ...Object.values((server as any).environments ?? {}).map((e: any) => e.moduleGraph)].filter(Boolean);
            for (const f of ['products.json', 'site.json', 'slides.json']) {
              const abs = path.join(root, 'src/generated', f);
              for (const g of graphs) for (const m of g.getModulesByFile?.(abs) ?? []) g.invalidateModule(m);
            }
            server.ws.send({ type: 'custom', event: 'sadpochtoy:content', data: { files: changes.length } });
            return send(200, { ok: true, written: changes.length, build });
          }
          send(404, { error: 'нет такого метода' });
        } catch (e: any) {
          send(400, { error: String(e?.message || e) });
        }
      });
    },
  };
}

function headOf(root: string): string {
  try { return execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(); } catch { return 'local'; }
}
