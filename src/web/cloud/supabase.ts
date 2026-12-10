/**
 * A small Supabase client written against the public REST interfaces (GoTrue for accounts, PostgREST
 * for tables). The official client library could not be installed in the environment this was written
 * in, and this build only needs sign-up, sign-in, OAuth with PKCE, table reads and writes, and one
 * function call. Every call is checked against a fake server in the tests; none was run against a real
 * Supabase project yet.
 */
export interface CloudConfig {
  url: string;
  anonKey: string;
  /** Show TikTok sign-in. Needs a TikTok developer app and a custom provider named "tiktok" in Supabase. */
  tiktok: boolean;
}
export interface Identity {
  provider: string;
}
export interface Session {
  access_token: string;
  refresh_token: string;
  /** Seconds since 1970. */
  expires_at: number;
  user: {
    id: string;
    email?: string;
    identities?: Identity[];
    user_metadata?: Record<string, unknown>;
  };
  /** The platform's own token. Supabase gives it once, at sign-in, and it is not refreshed. */
  provider_token?: string;
}
export type Provider = 'twitch' | 'google' | 'custom:tiktok';
export const PROVIDER_LABEL: Record<Provider, string> = {
  twitch: 'Twitch',
  google: 'YouTube (Google)',
  'custom:tiktok': 'TikTok',
};
/** Asked for at sign-in. YouTube needs the live-chat read scope; the others need nothing extra. */
export const PROVIDER_SCOPES: Partial<Record<Provider, string>> = {
  google: 'https://www.googleapis.com/auth/youtube.readonly',
};

export class CloudError extends Error {
  constructor(
    message: string,
    readonly status = 0,
  ) {
    super(message);
  }
}

export function readConfig(
  raw: unknown = (globalThis as { LIVELOOM_CONFIG?: unknown }).LIVELOOM_CONFIG,
): CloudConfig | null {
  if (!raw || typeof raw !== 'object') return null;
  const { supabaseUrl, supabaseAnonKey, tiktok } = raw as Record<string, unknown>;
  if (typeof supabaseUrl !== 'string' || typeof supabaseAnonKey !== 'string') return null;
  let u: URL;
  try {
    u = new URL(supabaseUrl);
  } catch {
    return null;
  }
  const local = ['localhost', '127.0.0.1'].includes(u.hostname);
  if (u.protocol !== 'https:' && !(local && u.protocol === 'http:')) return null;
  if (supabaseAnonKey.trim().length < 20) return null;
  // The service_role key bypasses every protection. It must never be put in a web page.
  try {
    const payload = JSON.parse(atob(supabaseAnonKey.split('.')[1]!.replace(/-/g, '+').replace(/_/g, '/')));
    if (payload?.role === 'service_role') return null;
  } catch {
    /* new-style keys are not JWTs */
  }
  if (supabaseAnonKey.startsWith('sb_secret_')) return null;
  return { url: u.origin, anonKey: supabaseAnonKey.trim(), tiktok: tiktok === true };
}

const b64url = (bytes: Uint8Array) => {
  let s = '';
  bytes.forEach((b) => (s += String.fromCharCode(b)));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const randomString = (n: number) => b64url(crypto.getRandomValues(new Uint8Array(n)));
export async function pkceChallenge(verifier: string) {
  return b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
}

const SESSION_KEY = 'liveloom.auth.v1';
const PKCE_KEY = 'liveloom.pkce.v1';

export interface CloudOptions {
  storage?: Storage | null;
  fetch?: typeof fetch;
  /** Where Supabase sends the person back to after a platform sign-in. */
  redirectTo?: () => string;
  /** Moves the browser to a platform's sign-in page. */
  navigate?: (url: string) => void;
  now?: () => number;
}

export class Cloud {
  private s: Session | null = null;
  private readonly listeners = new Set<() => void>();
  private refreshing: Promise<Session | null> | null = null;
  private readonly storage: Storage | null;
  private readonly doFetch: typeof fetch;
  private readonly now: () => number;
  constructor(
    readonly config: CloudConfig,
    private readonly opts: CloudOptions = {},
  ) {
    this.storage = opts.storage === undefined ? safeStorage() : opts.storage;
    this.doFetch = opts.fetch ?? ((...a) => fetch(...a));
    this.now = opts.now ?? (() => Math.floor(Date.now() / 1000));
    try {
      const raw = this.storage?.getItem(SESSION_KEY);
      if (raw) this.s = JSON.parse(raw) as Session;
    } catch {
      this.s = null;
    }
  }

  // ---- session ---------------------------------------------------------------------
  session() {
    return this.s;
  }
  onChange(fn: () => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  private set(s: Session | null) {
    this.s = s;
    try {
      if (s) this.storage?.setItem(SESSION_KEY, JSON.stringify(s));
      else this.storage?.removeItem(SESSION_KEY);
    } catch {
      /* storage unavailable: the session lasts until the tab closes */
    }
    this.listeners.forEach((l) => l());
  }
  private async call(path: string, init: RequestInit & { bearer?: string | null } = {}) {
    const { bearer, ...rest } = init;
    let res: Response;
    try {
      res = await this.doFetch(`${this.config.url}${path}`, {
        ...rest,
        headers: {
          apikey: this.config.anonKey,
          Authorization: `Bearer ${bearer ?? this.config.anonKey}`,
          ...(rest.body ? { 'Content-Type': 'application/json' } : {}),
          ...(rest.headers as Record<string, string> | undefined),
        },
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
      });
    } catch {
      throw new CloudError('Cannot reach the account service. Check your connection and try again.');
    }
    const text = await res.text();
    let data: any = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    if (!res.ok)
      throw new CloudError(
        friendly(data?.msg ?? data?.error_description ?? data?.message ?? data?.error ?? '', res.status),
        res.status,
      );
    return data;
  }
  private adopt(data: any, keepProviderToken?: string): Session {
    if (!data?.access_token || !data?.refresh_token || !data?.user?.id)
      throw new CloudError('The account service sent an unexpected answer.');
    const s: Session = {
      access_token: data.access_token,
      refresh_token: data.refresh_token,
      expires_at: Number(data.expires_at) || this.now() + Number(data.expires_in || 3600),
      user: data.user,
      provider_token: data.provider_token ?? keepProviderToken,
    };
    this.set(s);
    return s;
  }

  // ---- email and password ------------------------------------------------------------
  async signUp(email: string, password: string): Promise<{ needsConfirm: boolean }> {
    const data = await this.call('/auth/v1/signup', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    if (data?.access_token) {
      this.adopt(data);
      return { needsConfirm: false };
    }
    return { needsConfirm: true };
  }
  async signIn(email: string, password: string) {
    const data = await this.call('/auth/v1/token?grant_type=password', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    return this.adopt(data);
  }
  async signOut() {
    const token = this.s?.access_token;
    this.set(null);
    if (token) await this.call('/auth/v1/logout', { method: 'POST', bearer: token }).catch(() => {});
  }

  // ---- platform sign-in (OAuth with PKCE) ---------------------------------------------
  private async pkceStart() {
    const verifier = randomString(48);
    try {
      this.storage?.setItem(PKCE_KEY, JSON.stringify({ verifier, at: Date.now() }));
    } catch {
      throw new CloudError('This browser blocks storage, which sign-in needs.');
    }
    return { challenge: await pkceChallenge(verifier) };
  }
  private authorizeParams(provider: Provider, challenge: string) {
    const p = new URLSearchParams({
      provider,
      redirect_to: this.opts.redirectTo?.() ?? location.origin + location.pathname,
      code_challenge: challenge,
      code_challenge_method: 's256',
    });
    const scopes = PROVIDER_SCOPES[provider];
    if (scopes) p.set('scopes', scopes);
    return p;
  }
  /** Sends the person to the platform's own sign-in page. LiveLoom never sees their platform password. */
  async signInWith(provider: Provider) {
    const { challenge } = await this.pkceStart();
    const url = `${this.config.url}/auth/v1/authorize?${this.authorizeParams(provider, challenge)}`;
    (this.opts.navigate ?? ((u: string) => location.assign(u)))(url);
  }
  /** Adds a platform to the signed-in account. Needs "manual linking" switched on in Supabase. */
  async linkPlatform(provider: Provider) {
    const token = await this.accessToken();
    if (!token) throw new CloudError('Sign in first.');
    const { challenge } = await this.pkceStart();
    const params = this.authorizeParams(provider, challenge);
    params.set('skip_http_redirect', 'true');
    const data = await this.call(`/auth/v1/user/identities/authorize?${params}`, { bearer: token });
    if (typeof data?.url !== 'string' || !data.url.startsWith(`${this.config.url}/`))
      throw new CloudError('The account service sent an unexpected answer.');
    (this.opts.navigate ?? ((u: string) => location.assign(u)))(data.url);
  }
  /** Call once on page load. Finishes a platform sign-in if the page was opened by one. */
  async completeFromUrl(
    loc: { search: string; pathname: string; hash: string } = location,
  ): Promise<'none' | 'signed-in' | string> {
    const q = new URLSearchParams(loc.search);
    const err =
      q.get('error_description') ??
      new URLSearchParams(loc.hash.replace(/^#\/?[^?]*\??/, '')).get('error_description');
    const code = q.get('code');
    if (!code && !err) return 'none';
    const clean = () => history.replaceState(null, '', `${loc.pathname}#/app`);
    if (err && !code) {
      clean();
      return friendly(err, 400);
    }
    let verifier = '';
    try {
      const saved = JSON.parse(this.storage?.getItem(PKCE_KEY) ?? 'null');
      if (saved && Date.now() - saved.at < 15 * 60_000) verifier = saved.verifier;
      this.storage?.removeItem(PKCE_KEY);
    } catch {
      /* missing */
    }
    clean();
    if (!verifier) return 'That sign-in link expired. Start again.';
    try {
      const data = await this.call('/auth/v1/token?grant_type=pkce', {
        method: 'POST',
        body: JSON.stringify({ auth_code: code, code_verifier: verifier }),
      });
      this.adopt(data);
      return 'signed-in';
    } catch (e) {
      return (e as Error).message;
    }
  }

  // ---- tokens ---------------------------------------------------------------------------
  /** A valid access token, refreshed when it is about to expire. Null when signed out. */
  async accessToken(): Promise<string | null> {
    const s = this.s;
    if (!s) return null;
    if (s.expires_at - this.now() > 60) return s.access_token;
    this.refreshing ??= (async () => {
      try {
        const data = await this.call('/auth/v1/token?grant_type=refresh_token', {
          method: 'POST',
          body: JSON.stringify({ refresh_token: s.refresh_token }),
        });
        return this.adopt(data, s.provider_token);
      } catch (e) {
        if ((e as CloudError).status >= 400 && (e as CloudError).status < 500) this.set(null);
        return null;
      } finally {
        this.refreshing = null;
      }
    })();
    return (await this.refreshing)?.access_token ?? null;
  }
  async user() {
    const token = await this.accessToken();
    if (!token) return null;
    const user = await this.call('/auth/v1/user', { bearer: token });
    if (this.s && user?.id === this.s.user.id) this.set({ ...this.s, user });
    return user;
  }

  // ---- tables ---------------------------------------------------------------------------
  async rest<T = unknown>(
    method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
    path: string,
    body?: unknown,
    prefer?: string,
  ): Promise<T> {
    const token = await this.accessToken();
    if (!token) throw new CloudError('Sign in to continue.', 401);
    return this.call(`/rest/v1/${path}`, {
      method,
      bearer: token,
      body: body === undefined ? undefined : JSON.stringify(body),
      headers: prefer ? { Prefer: prefer } : undefined,
    });
  }
  /** Calls a database function without signing in (used by overlay links). */
  async rpcPublic<T = unknown>(name: string, args: unknown): Promise<T> {
    return this.call(`/rest/v1/rpc/${name}`, { method: 'POST', body: JSON.stringify(args) });
  }
  async rpc<T = unknown>(name: string, args: unknown = {}): Promise<T> {
    const token = await this.accessToken();
    if (!token) throw new CloudError('Sign in to continue.', 401);
    return this.call(`/rest/v1/rpc/${name}`, { method: 'POST', bearer: token, body: JSON.stringify(args) });
  }
}

function friendly(raw: unknown, status: number): string {
  const m = String(raw ?? '');
  if (/invalid login/i.test(m)) return 'That email and password do not match.';
  if (/already registered|already been registered/i.test(m))
    return 'That email already has an account. Sign in instead.';
  if (/email not confirmed/i.test(m)) return 'Confirm your email first. Check your inbox for the link.';
  if (/password/i.test(m) && /(short|least|weak|characters)/i.test(m))
    return 'Choose a longer password (at least 8 characters).';
  if (/rate|too many/i.test(m) || status === 429) return 'Too many tries. Wait a minute and try again.';
  if (/overlay limit/i.test(m))
    return 'You have reached your overlay limit. Connect Twitch, YouTube or TikTok to raise it.';
  if (/rule limit/i.test(m))
    return 'You have reached your rule limit. Connect Twitch, YouTube or TikTok to raise it.';
  if (/custom css/i.test(m)) return 'Custom CSS needs an account connected to Twitch, YouTube or TikTok.';
  if (status === 401 || status === 403) return 'You are signed out. Sign in again.';
  if (m && m.length < 160) return m;
  return `The account service refused that (error ${status || 'unknown'}).`;
}
function safeStorage(): Storage | null {
  try {
    const s = localStorage;
    s.setItem('liveloom.probe', '1');
    s.removeItem('liveloom.probe');
    return s;
  } catch {
    return null;
  }
}
