// Слой авторизации. Сейчас — личный fine-grained токен GitHub, введённый на экране входа и сохранённый в localStorage этого браузера.
// Заменяемо: другой провайдер (OAuth через Cloudflare Worker, Supabase Auth, Basic Auth перед D1 API) реализует тот же интерфейс.
export interface AuthProvider {
  readonly id: string;
  token(): string;
  signedIn(): boolean;
  signIn(secret: string): void;
  signOut(): void;
}

const KEY = 'sadpochtoy-admin:github-token';
export class PatAuth implements AuthProvider {
  readonly id = 'github-pat';
  token() { return localStorage.getItem(KEY) || ''; }
  signedIn() { return !!this.token(); }
  signIn(secret: string) { localStorage.setItem(KEY, secret.trim()); }
  signOut() { localStorage.removeItem(KEY); }
}
