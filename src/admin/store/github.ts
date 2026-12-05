// Хранилище в репозитории GitHub. Чтение — один GraphQL-запрос на папку (тексты и oid файлов),
// запись — Git Data API: блобы → дерево → коммит → сдвиг ветки. Один коммит на публикацию, атомарно.
// После коммита GitHub Actions пересобирает и выкладывает сайт (1–2 минуты).
import { BaseStore, ConflictError, type ListOpts, type Change, type CommitResult, type ContentStore, type DeployRun, type StoredFile } from './types';

export interface RepoRef { owner: string; repo: string; branch: string }
export const DEFAULT_REPO: RepoRef = { owner: 'yarmola', repo: 'sadpochtoy-redesign', branch: 'main' };

export class GitHubError extends Error { constructor(public status: number, msg: string) { super(msg); } }

export class GitHubStore extends BaseStore implements ContentStore {
  readonly kind = 'github' as const;
  constructor(private ref: RepoRef, private token: () => string) { super(); }
  get label() { return `GitHub · ${this.ref.owner}/${this.ref.repo}`; }
  get liveUrl() { return `https://${this.ref.owner}.github.io/${this.ref.repo}/`; }

  private async rest<T>(path: string, init: RequestInit = {}): Promise<T> {
    const r = await fetch(`https://api.github.com/repos/${this.ref.owner}/${this.ref.repo}${path}`, {
      ...init, cache: 'no-store',
      headers: { Authorization: `Bearer ${this.token()}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(init.body ? { 'Content-Type': 'application/json' } : {}) },
    });
    if (!r.ok) {
      const d = await r.json().catch(() => ({}));
      throw new GitHubError(r.status, `GitHub ${r.status}: ${d.message || r.statusText}`);
    }
    return r.status === 204 ? (undefined as T) : r.json();
  }
  private async gql<T>(query: string, variables: Record<string, unknown>): Promise<T> {
    const r = await fetch('https://api.github.com/graphql', { method: 'POST', cache: 'no-store',
      headers: { Authorization: `Bearer ${this.token()}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ query, variables }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || d.errors) throw new GitHubError(r.status, `GitHub GraphQL: ${d.errors?.[0]?.message || d.message || r.status}`);
    return d.data;
  }

  /** Проверка токена: есть ли право записи в репозиторий. */
  async check(): Promise<{ login: string; canPush: boolean }> {
    const repo = await this.rest<any>('');
    let login = '';
    try { const r = await fetch('https://api.github.com/user', { headers: { Authorization: `Bearer ${this.token()}` } }); if (r.ok) login = (await r.json()).login; } catch { /* не обязательно */ }
    return { login, canPush: !!repo.permissions?.push };
  }

  async head(): Promise<string> {
    const r = await this.rest<{ object: { sha: string } }>(`/git/ref/heads/${this.ref.branch}`);
    return r.object.sha;
  }

  async list(dir: string, o: ListOpts = {}): Promise<{ head: string; files: StoredFile[] }> {
    // Дерево до 4 уровней вложенности: content/slides/generated/*.json и т. п. text: false — без содержимого (список товаров: пути и oid).
    // Без текста объекты файлов вообще не запрашиваем: путь и oid лежат в самом дереве, а чтение 750 блобов занимало ~7 секунд.
    const blob = o.text === false ? '' : '... on Blob { text isBinary byteSize }';
    const level = (inner: string) => `entries { path oid type ${blob || inner ? `object { ${blob} ${inner ? `... on Tree { ${inner} }` : ''} }` : ''} }`;
    const q = `query($o:String!,$n:String!,$e:String!,$b:String!){ repository(owner:$o,name:$n){
      ref(qualifiedName:$b){ target { oid } }
      object(expression:$e){ ... on Tree { ${[1, 2, 3, 4].slice(0, o.depth ?? 4).reduce((inner) => level(inner), '')} } } } }`;
    const d = await this.gql<any>(q, { o: this.ref.owner, n: this.ref.repo, e: `${this.ref.branch}:${dir}`, b: `refs/heads/${this.ref.branch}` });
    const files: StoredFile[] = [];
    const visit = (entries: any[]) => {
      for (const e of entries || []) {
        if (e.type === 'tree') visit(e.object?.entries);
        else if (e.type === 'blob') files.push({ path: e.path, sha: e.oid, size: e.object?.byteSize, ...(e.object && !e.object.isBinary && e.object.text != null ? { text: e.object.text } : {}) });
      }
    };
    visit(d.repository?.object?.entries);
    return { head: d.repository?.ref?.target?.oid ?? '', files };
  }

  async get(path: string): Promise<StoredFile | null> {
    const d = await this.gql<any>(`query($o:String!,$n:String!,$e:String!){ repository(owner:$o,name:$n){ object(expression:$e){ oid ... on Blob { text } } } }`,
      { o: this.ref.owner, n: this.ref.repo, e: `${this.ref.branch}:${path}` });
    const o = d.repository?.object;
    return o ? { path, sha: o.oid, text: o.text ?? undefined } : null;
  }

  /** Пачка файлов с текстом: алиасы в одном запросе, по 40 штук. */
  async getMany(paths: string[]): Promise<StoredFile[]> {
    const out: StoredFile[] = [];
    for (let i = 0; i < paths.length; i += 40) {
      const part = paths.slice(i, i + 40);
      const fields = part.map((p, j) => `f${j}: object(expression: ${JSON.stringify(`${this.ref.branch}:${p}`)}) { oid ... on Blob { text } }`).join('\n');
      const d = await this.gql<any>(`query($o:String!,$n:String!){ repository(owner:$o,name:$n){ ${fields} } }`, { o: this.ref.owner, n: this.ref.repo });
      part.forEach((p, j) => { const o = d.repository?.[`f${j}`]; if (o) out.push({ path: p, sha: o.oid, text: o.text ?? undefined }); });
    }
    return out;
  }

  /** Текущие oid файлов в ветке — одним запросом с алиасами. */
  private async currentShas(paths: string[]): Promise<Record<string, string | null>> {
    if (!paths.length) return {};
    const fields = paths.map((p, i) => `f${i}: object(expression: ${JSON.stringify(`${this.ref.branch}:${p}`)}) { oid }`).join('\n');
    const d = await this.gql<any>(`query($o:String!,$n:String!){ repository(owner:$o,name:$n){ ${fields} } }`, { o: this.ref.owner, n: this.ref.repo });
    return Object.fromEntries(paths.map((p, i) => [p, d.repository?.[`f${i}`]?.oid ?? null]));
  }

  async commit(changes: Change[], message: string, base: Record<string, string | null>): Promise<CommitResult> {
    if (!changes.length) throw new Error('Нет изменений');
    const cur = await this.currentShas(Object.keys(base));
    const conflicts = Object.keys(base).filter((p) => cur[p] !== base[p]);
    if (conflicts.length) throw new ConflictError(conflicts);

    const headSha = await this.head();
    const headCommit = await this.rest<{ tree: { sha: string } }>(`/git/commits/${headSha}`);
    const tree: { path: string; mode: '100644'; type: 'blob'; sha?: string | null; content?: string }[] = [];
    for (const ch of changes) {
      if (ch.delete) {
        // Удаление несуществующего файла GitHub отвергает — пропускаем такие.
        if (cur[ch.path] === null) continue;
        tree.push({ path: ch.path, mode: '100644', type: 'blob', sha: null });
      } else if (ch.base64 != null) {
        const b = await this.rest<{ sha: string }>('/git/blobs', { method: 'POST', body: JSON.stringify({ content: ch.base64, encoding: 'base64' }) });
        tree.push({ path: ch.path, mode: '100644', type: 'blob', sha: b.sha });
      } else {
        tree.push({ path: ch.path, mode: '100644', type: 'blob', content: ch.text ?? '' });
      }
    }
    if (!tree.length) throw new Error('Нет изменений');
    const newTree = await this.rest<{ sha: string }>('/git/trees', { method: 'POST', body: JSON.stringify({ base_tree: headCommit.tree.sha, tree }) });
    const commit = await this.rest<{ sha: string; html_url: string }>('/git/commits', { method: 'POST', body: JSON.stringify({ message, tree: newTree.sha, parents: [headSha] }) });
    try {
      await this.rest(`/git/refs/heads/${this.ref.branch}`, { method: 'PATCH', body: JSON.stringify({ sha: commit.sha, force: false }) });
    } catch (e) {
      // Ветка ушла вперёд между чтением и записью — кто-то опубликовал параллельно.
      if (e instanceof GitHubError && e.status === 422) throw new ConflictError(['ветка изменилась, обновите данные']);
      throw e;
    }
    return { sha: commit.sha, url: commit.html_url };
  }

  imageUrl(p: string) { return '../' + p.replace(/^public\//, ''); }
  imageFallback(p: string) {
    const rel = p.startsWith('public/') ? p : 'public/' + p;
    return `https://raw.githubusercontent.com/${this.ref.owner}/${this.ref.repo}/${this.ref.branch}/${rel}`;
  }

  async deploys(): Promise<DeployRun[] | null> {
    try {
      const d = await this.rest<any>(`/actions/runs?per_page=8&branch=${this.ref.branch}`);
      return d.workflow_runs.map((r: any) => ({ id: r.id, status: r.status, conclusion: r.conclusion, title: `${r.name}: ${r.display_title}`,
        sha: r.head_sha, created: r.created_at, url: r.html_url }));
    } catch { return null; } // у токена нет доступа к Actions (необязательное право)
  }
}
