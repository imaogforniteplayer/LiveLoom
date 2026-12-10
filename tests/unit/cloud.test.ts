import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Cloud, CloudError, readConfig, pkceChallenge } from '../../src/web/cloud/supabase.ts';
import { fakeSupabase } from './fakeSupabase.ts';

const memory = (): Storage => {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, String(v)),
    removeItem: (k) => void m.delete(k),
    clear: () => m.clear(),
  };
};
const KEY = 'a'.repeat(30);
const make = (url: string, o: Partial<ConstructorParameters<typeof Cloud>[1]> = {}) =>
  new Cloud(
    { url, anonKey: KEY, tiktok: true },
    { storage: memory(), redirectTo: () => 'https://app.example/liveloom/docs/', ...o },
  );
(globalThis as any).history ??= { replaceState: () => {} };

test('config: only a safe, public configuration is accepted', () => {
  assert.equal(readConfig(undefined), null);
  assert.equal(readConfig({}), null);
  assert.equal(readConfig({ supabaseUrl: 'http://evil.example', supabaseAnonKey: KEY }), null);
  assert.equal(readConfig({ supabaseUrl: 'https://abc.supabase.co', supabaseAnonKey: 'short' }), null);
  assert.equal(readConfig({ supabaseUrl: 'not a url', supabaseAnonKey: KEY }), null);
  assert.deepEqual(readConfig({ supabaseUrl: 'https://abc.supabase.co/', supabaseAnonKey: KEY }), {
    url: 'https://abc.supabase.co',
    anonKey: KEY,
    tiktok: false,
  });
  assert.equal(
    readConfig({ supabaseUrl: 'http://127.0.0.1:5000', supabaseAnonKey: KEY, tiktok: true })?.tiktok,
    true,
  );
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const serviceRole = `${b64({ alg: 'HS256' })}.${b64({ role: 'service_role' })}.sig-sig-sig-sig`;
  assert.equal(
    readConfig({ supabaseUrl: 'https://abc.supabase.co', supabaseAnonKey: serviceRole }),
    null,
    'service_role key refused',
  );
  assert.equal(
    readConfig({ supabaseUrl: 'https://abc.supabase.co', supabaseAnonKey: 'sb_secret_aaaaaaaaaaaaaaaaaaaa' }),
    null,
  );
  const anon = `${b64({ alg: 'HS256' })}.${b64({ role: 'anon' })}.sig-sig-sig-sig`;
  assert.ok(readConfig({ supabaseUrl: 'https://abc.supabase.co', supabaseAnonKey: anon }));
});

test('email accounts: sign up, wrong password, sign in, refresh, sign out', async () => {
  const fake = await fakeSupabase();
  const c = make(fake.url);
  await assert.rejects(c.signUp('a@example.test', 'short'), /at least 8/);
  assert.deepEqual(await c.signUp('a@example.test', 'long-enough-1'), { needsConfirm: false });
  assert.ok(c.session()?.access_token);
  await assert.rejects(c.signUp('a@example.test', 'long-enough-1'), /already has an account/);
  await c.signOut();
  assert.equal(c.session(), null);
  await assert.rejects(c.signIn('a@example.test', 'wrong-password'), /do not match/);
  await c.signIn('a@example.test', 'long-enough-1');
  assert.equal(c.session()?.user.email, 'a@example.test');
  // A saved session survives a reload of the page (same storage).
  const storage = memory();
  const one = make(fake.url, { storage });
  await one.signIn('a@example.test', 'long-enough-1');
  assert.equal(make(fake.url, { storage }).session()?.user.email, 'a@example.test');
  // Near expiry the token is refreshed on its own.
  const first = one.session()!.access_token;
  let t = Math.floor(Date.now() / 1000);
  const aging = make(fake.url, { storage, now: () => t });
  t += 3590;
  const fresh = await aging.accessToken();
  assert.notEqual(fresh, first);
  assert.ok(fake.log.some((l) => l.includes('grant_type=refresh_token')));
  await one.signOut();
  await fake.close();
});

test('email sign-up that needs confirmation does not pretend to be signed in', async () => {
  const fake = await fakeSupabase({ confirmEmail: true });
  const c = make(fake.url);
  assert.deepEqual(await c.signUp('b@example.test', 'long-enough-1'), { needsConfirm: true });
  assert.equal(c.session(), null);
  await fake.close();
});

test('a bad refresh token signs the person out instead of looping', async () => {
  const fake = await fakeSupabase();
  const storage = memory();
  storage.setItem(
    'liveloom.auth.v1',
    JSON.stringify({ access_token: 'x', refresh_token: 'ref-nope', expires_at: 1, user: { id: 'u' } }),
  );
  const c = make(fake.url, { storage });
  assert.equal(await c.accessToken(), null);
  assert.equal(c.session(), null);
  await fake.close();
});

test('platform sign-in uses PKCE: the verifier never leaves the browser, and a wrong one is refused', async () => {
  const fake = await fakeSupabase();
  let nav = '';
  const storage = memory();
  const c = make(fake.url, { storage, navigate: (u) => (nav = u) });
  await c.signInWith('twitch');
  const q = new URL(nav).searchParams;
  assert.equal(q.get('provider'), 'twitch');
  assert.equal(q.get('code_challenge_method'), 's256');
  assert.equal(q.get('redirect_to'), 'https://app.example/liveloom/docs/');
  const verifier = JSON.parse(storage.getItem('liveloom.pkce.v1')!).verifier as string;
  assert.ok(!nav.includes(verifier));
  assert.equal(q.get('code_challenge'), await pkceChallenge(verifier));
  const back = new URL(fake.approve(nav, 'twitch'));
  const done = await c.completeFromUrl({ search: back.search, pathname: '/liveloom/docs/', hash: '' });
  assert.equal(done, 'signed-in');
  assert.ok(c.session()?.user.identities?.some((i) => i.provider === 'twitch'));
  assert.equal(c.session()?.provider_token, 'prov-twitch');
  assert.equal(storage.getItem('liveloom.pkce.v1'), null, 'verifier is single use');
  // Replaying the same code fails.
  const again = await c.completeFromUrl({ search: back.search, pathname: '/', hash: '' });
  assert.match(again, /expired/);
  // A code from somebody else's sign-in (different verifier) is refused.
  await c.signInWith('google');
  const other = new URL(fake.approve(nav, 'google'));
  const tampered = make(fake.url, { storage: memory() });
  storage.setItem('liveloom.pkce.v1', JSON.stringify({ verifier: 'attacker-verifier', at: Date.now() }));
  const bad = await c.completeFromUrl({ search: other.search, pathname: '/', hash: '' });
  assert.match(bad, /invalid flow state/);
  assert.equal(await tampered.completeFromUrl({ search: '', pathname: '/', hash: '' }), 'none');
  assert.match(
    await tampered.completeFromUrl({
      search: '?error=access_denied&error_description=User+denied',
      pathname: '/',
      hash: '',
    }),
    /User denied/,
  );
  await fake.close();
});

test('YouTube sign-in asks only for read-only YouTube access; Twitch and TikTok ask for nothing extra', async () => {
  const fake = await fakeSupabase();
  let nav = '';
  const c = make(fake.url, { navigate: (u) => (nav = u) });
  await c.signInWith('google');
  assert.equal(new URL(nav).searchParams.get('scopes'), 'https://www.googleapis.com/auth/youtube.readonly');
  await c.signInWith('custom:tiktok');
  assert.equal(new URL(nav).searchParams.get('provider'), 'custom:tiktok');
  assert.equal(new URL(nav).searchParams.get('scopes'), null);
  await fake.close();
});

test('linking a platform to a signed-in account raises it to "connected"', async () => {
  const fake = await fakeSupabase();
  let nav = '';
  const storage = memory();
  const c = make(fake.url, { storage, navigate: (u) => (nav = u) });
  await c.signUp('c@example.test', 'long-enough-1');
  assert.equal((await c.rpc<{ level: string }>('my_level')).level, 'basic');
  await c.linkPlatform('twitch');
  assert.ok(nav.startsWith(fake.url));
  const back = new URL(fake.approve(nav));
  await c.completeFromUrl({ search: back.search, pathname: '/', hash: '' });
  const level = await c.rpc<{ level: string; overlayLimit: number }>('my_level');
  assert.equal(level.level, 'connected');
  assert.equal(level.overlayLimit, 25);
  await assert.rejects(
    make(fake.url).linkPlatform('twitch'),
    (e: Error) => e instanceof CloudError && /Sign in first/.test(e.message),
  );
  await fake.close();
});

test('tables: owner rows work, limits and errors are explained, other accounts see nothing', async () => {
  const fake = await fakeSupabase();
  const a = make(fake.url);
  await a.signUp('d@example.test', 'long-enough-1');
  const uid = a.session()!.user.id;
  const row = (n: number) => ({
    id: `00000000-0000-4000-8000-00000000000${n}`,
    owner_id: uid,
    name: `O${n}`,
    document: {},
    link_key: `abcdefghijklmnop000${n}`,
  });
  for (const n of [1, 2, 3])
    await a.rest('POST', 'overlays?on_conflict=id', row(n), 'resolution=merge-duplicates');
  await assert.rejects(
    a.rest('POST', 'overlays?on_conflict=id', row(4), 'resolution=merge-duplicates'),
    /overlay limit/i,
  );
  await a.rest(
    'POST',
    'overlays?on_conflict=id',
    { ...row(1), name: 'Renamed' },
    'resolution=merge-duplicates',
  ); // update is not blocked
  assert.equal((await a.rest<any[]>('GET', 'overlays')).length, 3);
  await assert.rejects(
    a.rest(
      'POST',
      'overlays?on_conflict=id',
      { ...row(1), document: { css: 'a{}' } },
      'resolution=merge-duplicates',
    ),
    /Custom CSS needs an account connected/,
  );
  const b = make(fake.url);
  await b.signUp('e@example.test', 'long-enough-1');
  assert.equal((await b.rest<any[]>('GET', 'overlays')).length, 0);
  await assert.rejects(b.rest('POST', 'overlays', row(1)), /row-level|Sign in|security/i);
  await assert.rejects(make(fake.url).rest('GET', 'overlays'), /Sign in/);
  await fake.close();
});

test('overlay links: anyone with id and key can read one design; wrong keys get nothing', async () => {
  const fake = await fakeSupabase();
  const a = make(fake.url);
  await a.signUp('f@example.test', 'long-enough-1');
  const id = '00000000-0000-4000-8000-000000000009';
  await a.rest('POST', 'overlays', {
    id,
    owner_id: a.session()!.user.id,
    name: 'X',
    document: { w: 1 },
    bundle: { rules: [] },
    link_key: 'abcdefghijklmnop1234',
  });
  const anon = make(fake.url);
  const ok = await anon.rpcPublic<any>('get_overlay', { p_id: id, p_key: 'abcdefghijklmnop1234' });
  assert.deepEqual(ok.document, { w: 1 });
  assert.equal(await anon.rpcPublic('get_overlay', { p_id: id, p_key: 'wrongkeywrongkey1234' }), null);
  assert.equal(await anon.rpcPublic('get_overlay', { p_id: id, p_key: 'x' }), null);
  await fake.close();
});

test('an unreachable account service gives a plain message', async () => {
  const c = make('http://127.0.0.1:1');
  await assert.rejects(c.signIn('a@example.test', 'long-enough-1'), /Cannot reach the account service/);
});
