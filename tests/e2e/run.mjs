// Drives the built app in a real browser against a temporary server. Run `npm run build` first.
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const port = 4399,
  base = `http://127.0.0.1:${port}`;
const dataDir = mkdtempSync(join(tmpdir(), 'liveloom-e2e-'));
const shots = 'test-results';
mkdirSync(shots, { recursive: true });
const server = spawn(process.execPath, ['--import', 'tsx', 'src/server/index.ts'], {
  env: { ...process.env, LIVELOOM_PORT: String(port), LIVELOOM_DATA_DIR: dataDir },
  stdio: ['ignore', 'pipe', 'inherit'],
});
await new Promise((resolve, reject) => {
  server.stdout.on('data', (d) => String(d).includes('running') && resolve());
  server.on('exit', () => reject(new Error('server exited')));
});

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 960 } });
const page = await context.newPage();
const problems = [];
const watch = (p) => {
  p.on('pageerror', (e) => problems.push(e.message));
  p.on('console', (m) => m.type() === 'error' && !m.text().includes('404') && problems.push(m.text()));
};
watch(page);
let passed = 0,
  failed = 0;
const step = async (name, fn) => {
  try {
    await fn();
    passed++;
    console.log(`ok   ${name}`);
  } catch (e) {
    failed++;
    console.log(`FAIL ${name}\n     ${e.message.split('\n').slice(0, 6).join('\n     ')}`);
    await page.screenshot({ path: join(shots, `fail-${failed}.png`) });
  }
};
const button = (name, exact = true) => page.getByRole('button', { name, exact });
const see = (text) => page.getByText(text).first().waitFor({ timeout: 5000 });
/** Waits for a field to settle on a value, since the screen updates asynchronously. */
const becomes = async (field, value) => {
  for (let i = 0; i < 100; i++) {
    if (Number(await field.inputValue()) === value) return;
    await page.waitForTimeout(20);
  }
  assert.equal(Number(await field.inputValue()), value);
};
const shot = (name) => page.screenshot({ path: join(shots, `${name}.png`) });

await step('homepage renders and every internal link resolves', async () => {
  await page.goto(base);
  await page.getByRole('heading', { name: 'Everything Behind Your Stream.' }).waitFor();
  await page.waitForTimeout(900);
  await shot('home');
  const seen = new Set();
  for (const path of [
    '/',
    '/platforms',
    '/obs',
    '/app',
    '/app/studio',
    '/app/automations',
    '/app/overlays',
    '/app/games',
    '/app/simulator',
    '/app/tools',
    '/app/analytics',
  ]) {
    const res = await page.goto(base + path);
    assert.equal(res.status(), 200, path);
    await page.locator('main h1').first().waitFor({ timeout: 5000 });
    for (const href of await page
      .locator('a[href^="/"]')
      .evaluateAll((as) => as.map((a) => a.getAttribute('href'))))
      seen.add(href);
  }
  for (const href of seen) {
    const res = await page.request.get(base + href);
    assert.equal(res.status(), 200, href);
  }
  assert.equal((await page.goto(`${base}/nope`)).status(), 404);
});

await step('light and dark mode switch and persist', async () => {
  await page.goto(base);
  await button('Switch to light mode').click();
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'light');
  await page.reload();
  await button('Switch to dark mode').waitFor();
  await page.waitForTimeout(900);
  await shot('home-light');
  await button('Switch to dark mode').click();
});

await step('studio: demo events appear, filter, pause and clear', async () => {
  await page.goto(`${base}/app/studio`);
  await see('Server connected');
  await page.getByLabel('Viewer name (optional)').fill('demo_e2e');
  for (const name of ['Gift', 'Comment', 'Likes', 'Follow', 'Share', 'Subscription', 'Custom event'])
    await button(name).click();
  const feed = page.locator('section', { hasText: 'Live event feed' });
  await feed.getByText('shared the stream').waitFor();
  await page.waitForTimeout(300);
  assert.equal(await feed.locator('li').count(), 7);
  await shot('studio');
  await page.getByLabel('Event type').selectOption('follow');
  assert.equal(await feed.locator('li').count(), 1);
  await page.getByLabel('Event type').selectOption('all');
  await button('Pause').click();
  await button('Follow').click();
  await page.waitForTimeout(400);
  assert.equal(await feed.locator('li').count(), 7);
  await button('Resume').click();
  assert.equal(await feed.locator('li').count(), 8);
  await button('Clear view').click();
  assert.equal(await feed.locator('li').count(), 0);
});

await step('automations: create, test, run on a chat command, and persist', async () => {
  await page.goto(`${base}/app/automations`);
  await button('New rule').click();
  await page.getByLabel('Rule name').fill('Hello rule');
  await page.locator('form fieldset').first().getByLabel('Type').selectOption('chat_command');
  await page.getByLabel('Command', { exact: true }).fill('!wave');
  await button('Save rule').click();
  await see('Rule saved');
  await page.request.post(`${base}/api/demo`, {
    data: { type: 'comment', message: '!wave', user: 'demo_waver' },
  });
  await page.getByRole('cell', { name: 'demo_waver' }).waitFor();
  await page.locator('article', { hasText: 'Hello rule' }).getByRole('button', { name: 'Test' }).click();
  await see('Test sent');
  await shot('automations');
  await page.reload();
  await see('Hello rule');
});

await step('overlay editor: create, add, drag, resize, undo, redo, autosave', async () => {
  await page.goto(`${base}/app/overlays`);
  await button('Blank canvas 1920×1080', false).click();
  await page.getByTestId('canvas').waitFor();
  await button('+ Goal bar').click();
  await button('+ Alert box').click();
  assert.equal(await page.getByTestId('element').count(), 2);
  const goal = page.getByTestId('element').first();
  await button('Goal bar').click();
  const x = page.getByLabel('X', { exact: true });
  await button('Hide Alert box').click();
  const before = Number(await x.inputValue());
  const box = await goal.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 - 120, box.y + box.height / 2 + 90, { steps: 8 });
  await page.mouse.up();
  const after = Number(await x.inputValue());
  assert.ok(after < before, `drag moved ${before} -> ${after}`);
  const width = page.getByLabel('Width', { exact: true }).last();
  const w0 = Number(await width.inputValue());
  const handle = await page.getByTestId('resize').boundingBox();
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
  await page.mouse.down();
  await page.mouse.move(handle.x + 100, handle.y + 20, { steps: 6 });
  await page.mouse.up();
  assert.ok(Number(await width.inputValue()) > w0);
  const w1 = Number(await width.inputValue());
  await button('Undo').click();
  await becomes(width, w0);
  await button('Redo').click();
  await becomes(width, w1);
  await width.fill('');
  await width.pressSequentially('500');
  assert.equal(await width.inputValue(), '500');
  await button('Show Alert box').click();
  await page.getByLabel('Overlay name').fill('E2E overlay');
  await page.getByText('Saved', { exact: true }).waitFor();
  await shot('editor');
  await page.reload();
  await page.getByTestId('element').first().waitFor();
  assert.equal(await page.getByLabel('Overlay name').inputValue(), 'E2E overlay');
});

await step('browser source: transparent, receives alerts and live data', async () => {
  const state = await (await page.request.get(`${base}/api/state`)).json();
  const overlay = state.overlays.find((o) => o.name === 'E2E overlay');
  const source = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  watch(source);
  await source.goto(`${base}/o/${overlay.token}`);
  await source.getByText('Follower goal').waitFor();
  assert.equal(
    await source.evaluate(() => getComputedStyle(document.body).backgroundColor),
    'rgba(0, 0, 0, 0)',
  );
  await page.request.post(`${base}/api/demo`, { data: { type: 'gift', user: 'demo_source', giftCount: 3 } });
  await source.getByText('demo_source sent a gift').waitFor();
  await source.waitForTimeout(700);
  await source.screenshot({ path: join(shots, 'browser-source.png') });
  await source.close();
});

await step(
  'gifting simulator on the server: a balance overlay link updates live and the wallet is saved',
  async () => {
    const made = await (
      await page.request.post(`${base}/api/overlays`, { data: { template: 'sim-balance' } })
    ).json();
    const source = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    watch(source);
    await source.goto(`${base}/o/${made.token}`);
    await source.getByText('50,000').first().waitFor({ timeout: 8000 });
    const game = (data) => page.request.post(`${base}/api/games`, { data });
    await game({ type: 'shop.buy', name: 'Sample Outfit' });
    await source.getByText('48,500').first().waitFor({ timeout: 8000 });
    await game({ type: 'shop.balance', mode: 'add', amount: 1500 });
    await source.getByText('50,000').first().waitFor({ timeout: 8000 });
    const state = await (await page.request.get(`${base}/api/state`)).json();
    assert.deepEqual(
      state.shopAdmin.history.map((t) => t.kind),
      ['add', 'purchase'],
    );
    await page.goto(`${base}/app/simulator`);
    await page.getByRole('heading', { name: 'Fortnite Live Gifting Simulator' }).waitFor();
    await page.getByRole('tab', { name: 'Wallet', exact: true }).click();
    await page.getByText('Bought Sample Outfit').waitFor();
    await source.close();
  },
);

await step('games: wheel, giveaway, subathon and likeathon', async () => {
  await page.goto(`${base}/app/games`);
  await button('Spin').click();
  await see('Spinning…');
  await button('Open entries').click();
  await button('Add demo entry').click();
  await button('Draw winner').click({ timeout: 5000 });
  await page.getByText(/holding 1 of 1 entries/).waitFor();
  await button('Start').click();
  await button('Demo subscription').click();
  await page.getByText(/^1[01]:\d\d$/).waitFor();
  await button('Send 50 demo likes').click();
  await page.getByText(/Next:/).waitFor();
  await page.getByText(/Result:/).waitFor({ timeout: 8000 });
  await shot('games');
});

await step('tools and analytics reflect events; CSV downloads', async () => {
  await page.goto(`${base}/app/tools`);
  await page.getByLabel('Command', { exact: true }).fill('!hey');
  await button('Save commands').click();
  await see('Commands saved');
  await button('Test saved command').click();
  await page
    .getByText(/from demo_/)
    .first()
    .waitFor();
  await page.goto(`${base}/app/analytics`);
  await see('Events by platform');
  await shot('analytics');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('link', { name: 'Export recent events (CSV)' }).click(),
  ]);
  assert.match(download.suggestedFilename(), /\.csv$/);
  await page.goto(`${base}/app`);
  await see('Recent events');
  await shot('dashboard');
});

const api = async (path, body) => {
  const r =
    body === undefined
      ? await page.request.get(base + path)
      : await page.request.post(base + path, { data: body });
  return { status: r.status(), json: await r.json().catch(() => null) };
};

await step('rewards: points are earned on the server and spending them needs enough points', async () => {
  await api('/api/demo', { type: 'subscription', user: 'Rewarder' });
  await page.goto(`${base}/app/rewards`);
  await page.getByRole('heading', { name: 'Points and rewards' }).waitFor();
  const row = page.getByRole('row', { name: /Rewarder/ });
  await row.waitFor();
  await page.getByLabel('Redeem for').selectOption({ label: 'Song request (200)' });
  await row.getByRole('button', { name: 'Redeem' }).click();
  await see('Waiting to be fulfilled (1)');
  const { json } = await api('/api/state');
  assert.equal(json.redemptions.length, 1);
  assert.equal(json.standings.demo.find((v) => v.name === 'Rewarder').balance, 0);
  assert.equal((await api('/api/redeem', { key: 'demo:twitch:nobody', rewardId: 'song' })).json.ok, false);
  await button('Refund').click();
  await page.waitForFunction(() => document.body.innerText.includes('Waiting to be fulfilled (0)'));
  assert.equal((await api('/api/state')).json.standings.demo.find((v) => v.name === 'Rewarder').balance, 200);
  await shot('rewards');
});

await step('library: search, favourite and add a decoration to an overlay', async () => {
  const before = (await api('/api/state')).json.overlays[0].elements.length;
  await page.goto(`${base}/app/library`);
  await page.getByRole('heading', { name: 'Decoration library' }).waitFor();
  await page.getByLabel('Search').fill('aurora');
  await see('Aurora backdrop');
  await button('Favourite').first().click();
  await button('Add to overlay').first().click();
  await page.waitForFunction(
    async () => (await (await fetch('/api/state')).json()).overlays[0].elements.length > 0,
  );
  const after = (await api('/api/state')).json;
  assert.equal(after.overlays[0].elements.length, before + 1);
  assert.equal(after.library.favourites.length, 1);
  assert.equal((await api('/api/library/file/not-real')).status, 404);
  await shot('library');
});

await step('library: uploads are checked by content, not by name', async () => {
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64',
  );
  const good = await api('/api/library/upload', {
    name: 'Pixel',
    category: 'sticker',
    tags: ['test'],
    data: png.toString('base64'),
  });
  assert.equal(good.status, 200);
  const bad = await api('/api/library/upload', {
    name: 'Evil',
    category: 'sticker',
    tags: [],
    data: Buffer.from('<html><script>alert(1)</script></html>').toString('base64'),
  });
  assert.equal(bad.status, 400);
  const file = await page.request.get(`${base}/api/library/file/${good.json.id}`);
  assert.equal(file.headers()['content-type'], 'image/png');
  assert.match(file.headers()['content-security-policy'], /sandbox/);
  assert.equal((await api('/api/library/delete', { id: good.json.id })).status, 200);
});

await step('gear: sample items are labelled, edits save and persist', async () => {
  await page.goto(`${base}/app/gear`);
  await page.getByRole('heading', { name: 'Gear list' }).waitFor();
  await see('Sample, not real gear');
  await button('Add gear').click();
  await page.getByLabel('Name').last().fill('My own microphone');
  await button('Save gear').click();
  await see('Gear saved');
  await page.reload();
  await see('My own microphone');
  await shot('gear');
});

await step('integrations: nothing shows as connected, and bad addresses are refused', async () => {
  await page.goto(`${base}/app/integrations`);
  await page.getByRole('heading', { name: 'Integrations' }).waitFor();
  await see('Not yet tested with a real channel');
  assert.equal(await page.getByText('Connected', { exact: true }).count(), 0);
  const bad = await api('/api/destinations', {
    destinations: [{ kind: 'webhook', name: 'Local', url: 'https://127.0.0.1/x' }],
  });
  assert.equal(bad.status, 400);
  const bad2 = await api('/api/destinations', {
    destinations: [{ kind: 'discord', name: 'Wrong', url: 'https://example.com/api/webhooks/1/a' }],
  });
  assert.equal(bad2.status, 400);
  const good = await api('/api/destinations', {
    destinations: [{ kind: 'webhook', name: 'Mine', url: 'https://example.com/hook?token=TOPSECRET' }],
  });
  assert.equal(good.status, 200);
  const state = JSON.stringify((await api('/api/state')).json);
  assert.ok(!state.includes('TOPSECRET'), 'the address must never be sent back to the browser');
  assert.equal((await api('/api/obs/connect', {})).status, 400);
  await api('/api/destinations', { destinations: [] });
  await shot('integrations');
});

await step('incoming webhook: only the secret address works, and it is a live custom event', async () => {
  const { json } = await api('/api/state');
  const ok = await page.request.post(base + json.hookPath, {
    data: { user: 'Deck', message: 'Scene button' },
  });
  assert.equal(ok.status(), 200);
  assert.equal(
    (await page.request.post(`${base}/hooks/wrong-token-value-1234567890`, { data: {} })).status(),
    404,
  );
  const events = (await api('/api/state')).json.events;
  const e = events.find((x) => x.user?.name === 'Deck');
  assert.equal(e.source, 'live');
  assert.equal(e.platform, 'custom');
});

await step('settings: chat safety masks words in the feed, and health shows real numbers', async () => {
  await page.goto(`${base}/app/settings`);
  await page.getByRole('heading', { name: 'Chat safety' }).waitFor();
  await see('Health');
  await see('Recent problems');
  await page.getByLabel('Turn on chat safety').check();
  await page.getByLabel('Blocked words (one per line)').fill('heck');
  await button('Save chat safety').click();
  await see('Chat safety saved');
  await api('/api/demo', { type: 'comment', message: 'what the heck http://x.example' });
  const { json } = await api('/api/state');
  assert.equal(json.moderation.enabled, true);
  assert.ok(json.events.some((e) => e.message === 'what the **** [link]'));
  assert.ok(json.health.uptimeSec >= 0 && json.health.dataBytes >= 0);
  await api('/api/games', {
    type: 'moderation.set',
    moderation: { enabled: false, hideLinks: true, blockedWords: [] },
  });
  await shot('settings');
});

await step('video layer: appears in a browser source as a muted, looping video', async () => {
  const base0 = (await api('/api/state')).json.overlays[0];
  const { token: _t, id: _i, ...doc } = base0;
  const el = {
    ...base0.elements[0],
    id: 'vid1',
    kind: 'video',
    name: 'Loop',
    props: { ...base0.elements[0].props, src: 'https://example.com/loop.mp4' },
  };
  const made = await api('/api/overlays/import', { overlay: { ...doc, name: 'Video test', elements: [el] } });
  assert.equal(made.status, 200);
  await page.goto(`${base}/o/${made.json.token}`);
  const v = page.locator('video');
  await v.waitFor({ state: 'attached' });
  assert.equal(await v.evaluate((n) => n.muted && n.loop), true);
  await api(`/api/overlays/${made.json.id}/delete`, {});
});

await step('public pages: pricing sells nothing, contact invents nothing', async () => {
  for (const path of ['/features', '/pricing', '/about', '/help', '/contact']) {
    const res = await page.goto(base + path);
    assert.equal(res.status(), 200, path);
    await page.locator('main h1').first().waitFor();
    const text = await page.locator('main').innerText();
    assert.ok(
      !/(trusted by|as seen (in|on)|loved by|\d+\s*(k|\+)?\s*(creators|streamers) (use|trust))/i.test(text),
      `${path} makes an unsupported claim`,
    );
    assert.ok(!/VYBORA|StreamForge/i.test(text), path);
  }
  await page.goto(`${base}/pricing`);
  assert.ok(
    /not (on sale|for sale|available)|nothing (is )?(on sale|for sale)|free/i.test(
      await page.locator('main').innerText(),
    ),
  );
  await shot('pricing');
});

await step(
  'password lock: asks for a password, rejects a wrong one, overlay sources keep working',
  async () => {
    const ctx2 = await browser.newContext();
    const p2 = await ctx2.newPage();
    const overlay = (await api('/api/state')).json.overlays[0];
    await page.goto(`${base}/app/settings`);
    await page.getByRole('heading', { name: 'Settings' }).waitFor();
    await page.getByLabel(/^Password/).fill('correct horse battery');
    await page.getByLabel('Repeat password').fill('correct horse battery');
    await button('Turn on lock').click();
    await see('Lock is on');
    // Another browser has no session: the API refuses it.
    assert.equal((await ctx2.request.get(base + '/api/state')).status(), 401);
    await p2.goto(`${base}/app`);
    await p2.getByLabel('Password').fill('wrong password here');
    await p2.getByRole('button', { name: 'Unlock' }).click();
    await p2.getByRole('alert').waitFor();
    assert.equal((await ctx2.request.get(base + '/api/state')).status(), 401);
    // The browser source for OBS still works with its own private address.
    const res = await ctx2.request.get(`${base}/o/${overlay.token}`);
    assert.equal(res.status(), 200);
    await p2.getByLabel('Password').fill('correct horse battery');
    await p2.getByRole('button', { name: 'Unlock' }).click();
    await p2.getByRole('heading', { name: 'Welcome to LiveLoom' }).waitFor();
    assert.equal((await ctx2.request.get(base + '/api/state')).status(), 200);
    await page.getByLabel('Current password').fill('correct horse battery');
    await button('Turn off lock').click();
    await see('Lock is off');
    assert.equal((await ctx2.request.get(base + '/api/state')).status(), 200);
    await ctx2.close();
  },
);

await step('mobile layouts have no sideways scrolling and the menu works', async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const path of [
    '/',
    '/platforms',
    '/obs',
    '/app',
    '/app/studio',
    '/app/automations',
    '/app/overlays',
    '/app/games',
    '/app/simulator',
    '/app/tools',
    '/app/analytics',
    '/app/rewards',
    '/app/library',
    '/app/gear',
    '/app/integrations',
    '/app/settings',
    '/features',
    '/pricing',
    '/about',
    '/help',
    '/contact',
  ]) {
    await page.goto(base + path);
    await page.locator('main h1').first().waitFor();
    const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.ok(over <= 0, `${path} overflows by ${over}px`);
  }
  await page.goto(`${base}/app`);
  await button('Menu').click();
  await page.getByRole('link', { name: 'Studio', exact: true }).click();
  await see('Live event feed');
  await shot('mobile-studio');
});

await step('no browser errors', async () => assert.deepEqual(problems, []));

await browser.close();
await new Promise((resolve) => {
  server.on('exit', resolve);
  server.kill('SIGTERM');
});
rmSync(dataDir, { recursive: true, force: true });
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
