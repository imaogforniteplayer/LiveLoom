import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LocalBackend } from '../../src/web/local/backend.ts';
import { Cloud } from '../../src/web/cloud/supabase.ts';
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
(globalThis as any).history ??= { replaceState: () => {} };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function boot(url: string, storage = memory(), cloudStorage = memory()) {
  const cloud = new Cloud(
    { url, anonKey: KEY, tiktok: true },
    { storage: cloudStorage, navigate: () => {}, redirectTo: () => 'https://x.test/' },
  );
  return { cloud, storage, cloudStorage };
}
const open = (cloud: Cloud, storage: Storage) =>
  new LocalBackend({ storage, cloud, base: () => 'https://x.test/liveloom/' });

test('cloud mode: a new account saves its starter overlay and gives it a link made of an id and a key', async () => {
  const fake = await fakeSupabase();
  try {
    const { cloud, storage } = await boot(fake.url);
    await cloud.signUp('a@example.test', 'password-1234');
    const b = open(cloud, storage);
    await b.ready;
    const snap = (await b.request('GET', '/api/state')).data;
    assert.equal(snap.account.mode, 'cloud');
    assert.equal(snap.account.state, 'ready');
    assert.equal(snap.account.level.level, 'basic');
    assert.equal(fake.overlays.size, 1, 'the starter overlay was saved to the account');
    const o = snap.overlays[0];
    const link = (await b.request('POST', `/api/overlays/${o.id}/link`, { mode: 'demo' })).data.url as string;
    assert.match(link, /overlay\.html#o=[\w-]+&k=[\w-]{20,}&m=demo$/);
    assert.ok(!link.includes('z.'), 'the design is not inside the link');
    assert.ok(!link.includes(cloud.session()!.access_token), 'no sign-in token in the link');
    b.close();
  } finally {
    await fake.close();
  }
});

test('cloud mode: basic accounts stop at 3 overlays with a clear message; connecting a platform raises it', async () => {
  const fake = await fakeSupabase();
  try {
    const { cloud, storage } = await boot(fake.url);
    await cloud.signUp('b@example.test', 'password-1234');
    const b = open(cloud, storage);
    await b.ready;
    for (let i = 0; i < 2; i++)
      assert.equal((await b.request('POST', '/api/overlays', { template: 'chatting' })).status, 200);
    const r = await b.request('POST', '/api/overlays', { template: 'chatting' });
    assert.equal(r.status, 403);
    assert.match(r.data.error, /limit of 3 overlays/);
    assert.equal(fake.overlays.size, 3, 'nothing extra was saved');
    b.close();

    // The same person connects Twitch, signs in again, and has room.
    await cloud.linkPlatform('twitch').catch(() => {});
    fake.users.get(cloud.session()!.user.id)!.identities.push({ provider: 'twitch' });
    await cloud.user();
    const c = open(cloud, storage);
    await c.ready;
    const snap = (await c.request('GET', '/api/state')).data;
    assert.equal(snap.account.level.level, 'connected');
    assert.equal(snap.overlays.length, 3, 'designs came back from the account');
    assert.equal((await c.request('POST', '/api/overlays', { template: 'chatting' })).status, 200);
    c.close();
  } finally {
    await fake.close();
  }
});

test('cloud mode: edits and deletes reach the account, and another browser sees them', async () => {
  const fake = await fakeSupabase();
  try {
    const { cloud, storage } = await boot(fake.url);
    await cloud.signUp('c@example.test', 'password-1234');
    const a = open(cloud, storage);
    await a.ready;
    const o = (await a.request('GET', '/api/state')).data.overlays[0];
    const key = o.token;
    const saved = await a.request('POST', `/api/overlays/${o.id}`, { ...o, name: 'Renamed' });
    assert.equal(saved.status, 200);
    assert.equal(saved.data.token, key, 'the link key stays the same when the design changes');
    assert.equal(fake.overlays.get(o.id).name, 'Renamed');
    assert.equal(fake.overlays.get(o.id).link_key, key);
    a.close();

    // A second browser with no local copy.
    const other = await boot(fake.url);
    await other.cloud.signIn('c@example.test', 'password-1234');
    const b = open(other.cloud, other.storage);
    await b.ready;
    const seen = (await b.request('GET', '/api/state')).data.overlays;
    assert.equal(seen.length, 1);
    assert.equal(seen[0].name, 'Renamed');
    assert.equal(seen[0].token, key);
    assert.equal((await b.request('POST', `/api/overlays/${o.id}/delete`, {})).status, 200);
    assert.equal(fake.overlays.size, 0);
    b.close();
  } finally {
    await fake.close();
  }
});

test('cloud mode: rules are saved to the account and the overlay bundle; basic accounts have a rule limit', async () => {
  const fake = await fakeSupabase();
  try {
    const { cloud, storage } = await boot(fake.url);
    await cloud.signUp('d@example.test', 'password-1234');
    const a = open(cloud, storage);
    await a.ready;
    const st = (await a.request('GET', '/api/state')).data;
    const rule = st.rules[0];
    const many = Array.from({ length: 11 }, (_, i) => ({ ...rule, id: `r${i}`, name: `Rule ${i}` }));
    const over = await a.request('POST', '/api/rules', { rules: many });
    assert.equal(over.status, 403);
    assert.match(over.data.error, /limit of 10 rules/);
    const ok = await a.request('POST', '/api/rules', { rules: many.slice(0, 5) });
    assert.equal(ok.status, 200);
    await wait(1900);
    const ws = [...fake.workspaces.values()][0];
    assert.equal(ws.data.rules.length, 5);
    assert.equal(
      [...fake.overlays.values()][0].bundle.rules.length,
      5,
      'links that read chat run the same rules',
    );
    a.close();
    const again = open(cloud, storage);
    await again.ready;
    assert.equal((await again.request('GET', '/api/state')).data.rules.length, 5);
    again.close();
  } finally {
    await fake.close();
  }
});

test('cloud mode: each account keeps its own copy in the browser, and an unreachable service is reported', async () => {
  const fake = await fakeSupabase();
  try {
    const shared = memory();
    const one = await boot(fake.url, shared);
    await one.cloud.signUp('e@example.test', 'password-1234');
    const a = open(one.cloud, shared);
    await a.ready;
    a.close();
    const two = await boot(fake.url, shared);
    await two.cloud.signUp('f@example.test', 'password-1234');
    const b = open(two.cloud, shared);
    await b.ready;
    b.close();
    const keys = [...Array(shared.length).keys()]
      .map((i) => shared.key(i)!)
      .filter((k) => k.startsWith('liveloom.studio.v1.'));
    assert.equal(keys.length, 2, 'one stored copy per account');

    const dead = await boot('http://127.0.0.1:1');
    // A saved session without a service behind it.
    (dead.cloud as any).s = one.cloud.session();
    const c = open(dead.cloud, shared);
    await c.ready;
    const acc = (await c.request('GET', '/api/state')).data.account;
    assert.equal(acc.state, 'error');
    assert.match(acc.error, /Cannot reach the account service/);
    c.close();
  } finally {
    await fake.close();
  }
});

test('local mode is unchanged without an account', async () => {
  const b = new LocalBackend({ storage: memory(), base: () => 'https://x.test/liveloom/' });
  await b.ready;
  const snap = (await b.request('GET', '/api/state')).data;
  assert.equal(snap.account.mode, 'local');
  const o = snap.overlays[0];
  const link = (await b.request('POST', `/api/overlays/${o.id}/link`, { mode: 'demo' })).data.url as string;
  assert.match(link, /overlay\.html#z\./);
  b.close();
});
