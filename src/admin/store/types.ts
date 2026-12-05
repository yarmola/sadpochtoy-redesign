// Хранилище контента — единственная точка, где админка трогает бэкенд.
// Сейчас две реализации: GitHub (Contents/Git Data API, файлы в репозитории) и Local (Vite dev-сервер, файлы на диске).
// Будущие: D1+R2 (Cloudflare) или Supabase/Postgres — см. README, раздел «Переезд на базу данных».

export interface StoredFile {
  path: string;          // от корня репозитория: content/products/7085.json
  sha: string;           // git blob sha — для проверки конфликтов
  text?: string;         // для текстовых файлов
  size?: number;
}

export interface Change {
  path: string;
  text?: string;         // новый текст файла
  base64?: string;       // или двоичное содержимое (картинки)
  delete?: boolean;
}

export interface CommitResult {
  sha?: string;          // коммит (GitHub)
  url?: string;          // ссылка на коммит
  note?: string;         // что сделано (Local: вывод build-content)
}

export interface DeployRun {
  id: number | string;
  status: 'queued' | 'in_progress' | 'completed' | string;
  conclusion: string | null;
  title: string;
  sha: string;
  created: string;       // ISO
  url: string;
}

export interface ListOpts { text?: boolean; depth?: number }

export interface ContentStore {
  readonly kind: 'github' | 'local';
  readonly label: string;               // для шапки: «GitHub · yarmola/sadpochtoy-redesign»
  readonly liveUrl: string;             // публичный сайт
  /** Файлы папки (по умолчанию рекурсивно, с текстом). text: false — только пути и sha (быстро); depth: 1 — без вложенных папок. head — версия, от которой считаем изменения. */
  list(dir: string, opts?: ListOpts): Promise<{ head: string; files: StoredFile[] }>;
  get(path: string): Promise<StoredFile | null>;
  /** Несколько файлов с текстом за один-два запроса (пачками). Отсутствующих в ответе нет. */
  getMany(paths: string[]): Promise<StoredFile[]>;
  /** Атомарно применить пачку изменений одним коммитом. base — ожидаемые sha (null = файла не было). */
  commit(changes: Change[], message: string, base: Record<string, string | null>): Promise<CommitResult>;
  /** Одиночные операции — обёртки над commit. */
  put(path: string, text: string, message: string, baseSha: string | null): Promise<CommitResult>;
  delete(path: string, message: string, baseSha: string): Promise<CommitResult>;
  uploadImage(path: string, base64: string, message: string): Promise<CommitResult>;
  /** URL для <img> уже сохранённой картинки (public/img/... → img/...). */
  imageUrl(sitePath: string): string;
  imageFallback?(sitePath: string): string;
  /** Последние деплои (GitHub Actions). */
  deploys?(): Promise<DeployRun[] | null>;
}

export class ConflictError extends Error {
  constructor(public paths: string[]) { super('Файлы изменились с момента загрузки: ' + paths.join(', ')); }
}

/** Базовые одиночные операции через commit. */
export abstract class BaseStore implements Partial<ContentStore> {
  abstract commit(changes: Change[], message: string, base: Record<string, string | null>): Promise<CommitResult>;
  put(path: string, text: string, message: string, baseSha: string | null) { return this.commit([{ path, text }], message, { [path]: baseSha }); }
  delete(path: string, message: string, baseSha: string) { return this.commit([{ path, delete: true }], message, { [path]: baseSha }); }
  uploadImage(path: string, base64: string, message: string) { return this.commit([{ path, base64 }], message, {}); }
}
