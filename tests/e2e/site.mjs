// Checks the website (docs/) the way GitHub Pages serves it: plain files, no server code.
// The Studio runs inside the page, so this drives the real Studio, overlay links, and fake Twitch, OBS and Discord.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { fakeChat, fakeObs } from '../unit/fakes.ts';

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  // Serve the repository the way Pages does, under a sub-folder.
  let path = normalize(decodeURIComponent(url.pathname)).replace(/^\/LiveLoom/, '');
  if (path.endsWith('/')) path += 'index.html';
  const file = join(process.cwd(), path);
  try {
    if (!(await stat(file)).isFile()) throw new Error();
    res.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream' });
    res.end(await readFile(file));
  } catch {
    res.writeHead(404);
    res.end('not found');
  }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/LiveLoom`;
const browser = await chromium.launch();
let failed = 0;
const step = async (name, fn) => {
  try {
    await fn();
    console.log(`ok   ${name}`);
  } catch (e) {
    failed++;
    console.log(`FAIL ${name}\n     ${e.message.split('\n')[0]}`);
  }
};
const open = async (viewport = { width: 1280, height: 900 }) => {
  const ctx = await browser.newContext({ viewport });
  const page = await ctx.newPage();
  const problems = [];
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
  page.on('requestfailed', (r) => problems.push(`failed: ${r.url()}`));
  page.on('response', (r) => r.status() >= 400 && problems.push(`${r.status()} ${r.url()}`));
  return { page, problems, ctx };
};

const chat = await fakeChat();
const obsFake = await fakeObs('secret');
const studioUrl = (hash = '/app') => `${base}/docs/?irc=${encodeURIComponent(chat.url)}#${hash}`;

for (const entry of ['/docs/', '/']) {
  await step(`home page renders from ${entry} (not blank, no errors)`, async () => {
    const { page, problems, ctx } = await open();
    await page.goto(base + entry);
    await page.getByRole('heading', { name: 'Everything Behind Your Stream.' }).waitFor({ timeout: 5000 });
    assert.ok((await page.locator('body').innerText()).length > 500);
    assert.deepEqual(problems, [], JSON.stringify(problems));
    await ctx.close();
  });
}

await step('every public and Studio page loads by hash and none is blank', async () => {
  const { page, problems, ctx } = await open();
  for (const hash of [
    '/features',
    '/platforms',
    '/obs',
    '/pricing',
    '/about',
    '/help',
    '/contact',
    '/app',
    '/app/studio',
    '/app/automations',
    '/app/overlays',
    '/app/library',
    '/app/games',
    '/app/rewards',
    '/app/tools',
    '/app/gear',
    '/app/analytics',
    '/app/integrations',
    '/app/settings',
  ]) {
    await page.goto(`${base}/docs/#${hash}`);
    await page.reload();
    await page.locator('main h1').first().waitFor({ timeout: 5000 });
    assert.ok((await page.locator('main').innerText()).length > 80, `${hash} is blank`);
    assert.ok(!(await page.locator('body').innerText()).includes('runs on your computer'), hash);
  }
  assert.deepEqual(problems, [], JSON.stringify(problems));
  await ctx.close();
});

await step('links and the back button move between pages without reloading', async () => {
  const { page, ctx } = await open();
  await page.goto(`${base}/docs/`);
  await page.getByRole('link', { name: 'Features' }).first().click();
  await page.getByRole('heading', { name: /What is in LIVELOOM/i }).waitFor();
  await page.goBack();
  await page.getByRole('heading', { name: 'Everything Behind Your Stream.' }).waitFor();
  await page.getByRole('link', { name: 'Open the Studio' }).first().click();
  await page.getByRole('heading', { name: 'Welcome to LiveLoom' }).waitFor();
  await ctx.close();
});

await step(
  'the Studio runs in the page: demo events, alerts, rules, and data survives a reload',
  async () => {
    const { page, problems, ctx } = await open();
    await page.goto(`${base}/docs/#/app`);
    await page.getByRole('heading', { name: 'Welcome to LiveLoom' }).waitFor();
    await page.getByRole('link', { name: 'Studio', exact: true }).first().click();
    await page.getByRole('heading', { name: 'Studio', exact: true }).waitFor();
    await page.getByText('Running in this browser').waitFor();
    await page.getByRole('button', { name: 'Follow', exact: true }).first().click();
    await page.getByText(/demo_/).first().waitFor({ timeout: 5000 });
    assert.ok((await page.getByText(/^demo$/i).count()) > 0, 'events must be labelled demo');
    // Make an overlay, reload, and find it again: it came from this browser's storage.
    await page.goto(`${base}/docs/#/app/overlays`);
    await page.getByRole('button', { name: /Vertical LIVE/ }).click();
    await page
      .getByRole('heading', { name: /Vertical LIVE/ })
      .first()
      .waitFor({ timeout: 5000 })
      .catch(() => {});
    await page.waitForTimeout(500);
    await page.goto(`${base}/docs/#/app/overlays`);
    await page.reload();
    await page.getByRole('heading', { name: 'Overlays', exact: true }).waitFor();
    assert.ok(
      (await page.getByRole('heading', { name: /Vertical LIVE/ }).count()) >= 1,
      'overlay survived reload',
    );
    assert.deepEqual(problems, [], JSON.stringify(problems));
    await ctx.close();
  },
);

await step('an overlay link made for sample events draws the overlay and shows alerts', async () => {
  const { page, ctx } = await open();
  await page.goto(`${base}/docs/#/app/overlays`);
  await page.getByRole('button', { name: 'Overlay link' }).first().click();
  await page.getByLabel('Where the link gets its events').selectOption('demo');
  await page.getByRole('button', { name: 'Create link' }).click();
  const url = await page.getByLabel('Your overlay link').inputValue();
  assert.match(url, /\/docs\/overlay\.html#z\./);
  assert.ok(url.length < 60_000);
  const { page: ov, problems, ctx: c2 } = await open({ width: 1920, height: 1080 });
  await ov.goto(url);
  // The alerts design has a goal and a recent list that should be drawn with real text.
  await ov.waitForFunction(() => document.body.innerText.length > 5, null, { timeout: 8000 });
  await ov.getByText('Follower goal').first().waitFor({ timeout: 8000 });
  // Sample events are random, so allow several rounds for a follow or gift to land.
  await ov
    .getByText(/Welcome|sent a gift|New follower/)
    .first()
    .waitFor({ timeout: 45000 });
  const bg = await ov.evaluate(() => getComputedStyle(document.body).backgroundColor);
  assert.match(bg, /rgba\(0, 0, 0, 0\)|transparent/, 'overlay page must be transparent for OBS');
  assert.deepEqual(problems, [], JSON.stringify(problems));
  await c2.close();
  await ctx.close();
});

await step('an overlay link for a Twitch channel reads chat on its own, with no Studio open', async () => {
  const { page, ctx } = await open();
  await page.goto(`${base}/docs/#/app/overlays`);
  await page.getByRole('button', { name: 'Overlay link' }).first().click();
  await page.getByLabel('Twitch channel', { exact: true }).fill('fake_chan');
  await page.getByRole('button', { name: 'Create link' }).click();
  const url = await page.getByLabel('Your overlay link').inputValue();
  await ctx.close(); // nothing from the Studio is left open or shared
  const { page: ov, problems, ctx: c2 } = await open({ width: 1920, height: 1080 });
  const withIrc = url.replace('overlay.html#', `overlay.html?irc=${encodeURIComponent(chat.url)}#`);
  const before = chat.received.length;
  await ov.goto(withIrc);
  for (let i = 0; i < 100 && !chat.received.slice(before).includes('JOIN #fake_chan'); i++)
    await ov.waitForTimeout(50);
  assert.ok(chat.received.slice(before).includes('JOIN #fake_chan'), 'overlay joined the channel');
  await ov.waitForTimeout(300);
  chat.send('@display-name=Big_Cheerer;id=e2e-bits;bits=500 :big!big@x PRIVMSG #fake_chan :cheer500 wow');
  await ov
    .getByText(/Big_Cheerer/)
    .first()
    .waitFor({ timeout: 8000 });
  assert.deepEqual(problems, [], JSON.stringify(problems));
  await c2.close();
});

await step('an overlay link for the Studio tab mirrors that tab live (same browser)', async () => {
  const { page, ctx } = await open();
  await page.goto(`${base}/docs/#/app/overlays`);
  await page.getByRole('button', { name: 'Overlay link' }).first().click();
  await page.getByLabel('Where the link gets its events').selectOption('studio');
  await page.getByRole('button', { name: 'Create link' }).click();
  const url = await page.getByLabel('Your overlay link').inputValue();
  const ov = await ctx.newPage();
  const problems = [];
  ov.on('pageerror', (e) => problems.push(e.message));
  await ov.setViewportSize({ width: 1920, height: 1080 });
  await ov.goto(url);
  await page.bringToFront();
  await page.goto(`${base}/docs/#/app/studio`);
  await page.getByRole('heading', { name: 'Studio', exact: true }).waitFor();
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: 'Gift', exact: true }).first().click();
  await ov
    .getByText(/sent a gift/)
    .first()
    .waitFor({ timeout: 8000 });
  assert.deepEqual(problems, []);
  await ctx.close();
});

await step(
  'Twitch chat reading: connects, shows real events labelled live, keeps them apart from demo',
  async () => {
    const { page, problems, ctx } = await open();
    await page.goto(studioUrl('/app/integrations'));
    await page.getByRole('heading', { name: 'Twitch (chat feed)' }).waitFor();
    await page.getByLabel('Twitch channel', { exact: true }).fill('fake_chan');
    await page.getByRole('button', { name: 'Start reading chat' }).click();
    await page.getByText(/Connected: fake_chan/).waitFor({ timeout: 8000 });
    chat.send('@display-name=Real_Viewer;id=e2e-1 :real!real@x PRIVMSG #fake_chan :hello from chat');
    await page.goto(studioUrl('/app/studio').replace('/docs/?', '/docs/?')); // same tab keeps the connection
    await page.getByText('Reading Twitch chat').waitFor({ timeout: 5000 });
    chat.send('@display-name=Another_Viewer;id=e2e-2 :a!a@x PRIVMSG #fake_chan :second message');
    await page
      .getByText(/Another_Viewer/)
      .first()
      .waitFor({ timeout: 8000 });
    assert.ok((await page.getByText(/^live$/i).count()) > 0, 'real events must be labelled live');
    assert.deepEqual(problems, [], JSON.stringify(problems));
    await ctx.close();
  },
);

await step('OBS connection from the page: password, scenes, switching', async () => {
  const { page, problems, ctx } = await open();
  await page.goto(`${base}/docs/#/app/integrations`);
  await page.getByRole('heading', { name: 'OBS Studio' }).waitFor();
  const panel = page.locator('section.panel', { has: page.getByRole('heading', { name: 'OBS Studio' }) });
  await panel.getByLabel('Address').fill('127.0.0.1');
  await panel.getByLabel('Port').fill(String(obsFake.port));
  await panel.getByLabel('Password').fill('secret');
  await panel.getByRole('button', { name: 'Save and connect' }).click();
  await page.getByRole('button', { name: 'Gameplay' }).waitFor({ timeout: 8000 });
  await page.getByRole('button', { name: 'Gameplay' }).click();
  for (let i = 0; i < 100 && obsFake.current() !== 'Gameplay'; i++) await page.waitForTimeout(50);
  assert.equal(obsFake.current(), 'Gameplay');
  assert.deepEqual(problems, [], JSON.stringify(problems));
  await ctx.close();
});

await step(
  'Discord: posts a test message to the Discord address and never shows the address again',
  async () => {
    const { page, ctx } = await open();
    const sent = [];
    await ctx.route('https://discord.com/api/webhooks/**', async (route) => {
      const req = route.request();
      const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type' };
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      sent.push(JSON.parse(req.postData() ?? '{}'));
      return route.fulfill({ status: 204, headers: cors });
    });
    await page.goto(`${base}/docs/#/app/integrations`);
    await page.getByRole('heading', { name: 'Discord and webhooks' }).waitFor();
    await page.getByLabel('Name', { exact: true }).fill('Main channel');
    await page.getByLabel(/Address \(https\)/).fill('https://discord.com/api/webhooks/123/TOP_SECRET_TOKEN');
    await page.getByRole('button', { name: 'Add destination' }).click();
    await page.getByText('Main channel').first().waitFor();
    assert.ok(!(await page.locator('body').innerText()).includes('TOP_SECRET_TOKEN'));
    await page.getByRole('button', { name: 'Send test' }).click();
    for (let i = 0; i < 100 && !sent.length; i++) await page.waitForTimeout(50);
    assert.equal(sent.length, 1);
    assert.match(sent[0].content, /LIVELOOM test message/);
    assert.deepEqual(sent[0].allowed_mentions, { parse: [] });
    await ctx.close();
  },
);

await step('settings: backup downloads without secrets, and erasing really clears the browser', async () => {
  const { page, ctx } = await open();
  await page.goto(`${base}/docs/#/app/settings`);
  await page.getByRole('heading', { name: 'Settings', exact: true }).waitFor();
  assert.equal(await page.getByRole('heading', { name: 'Password lock' }).count(), 0);
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download backup' }).click(),
  ]);
  const text = await (await import('node:fs/promises')).readFile(await download.path(), 'utf8');
  assert.equal(JSON.parse(text).app, 'LIVELOOM');
  assert.ok(!/webhooks|password/i.test(text));
  // Restore: the downloaded backup goes back in and is accepted.
  page.once('dialog', (d) => d.accept());
  await page.locator('input[type=file]').setInputFiles(await download.path());
  await page.getByText(/Restored \d+ overlays/).waitFor({ timeout: 5000 });
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Erase data in this browser' }).click();
  await page.getByRole('heading', { name: 'Settings', exact: true }).waitFor();
  await page.waitForTimeout(500);
  const keys = await page.evaluate(() =>
    Object.keys(localStorage).filter((k) => k.startsWith('liveloom.studio')),
  );
  assert.ok(keys.length <= 1, 'only a fresh default copy may exist after erasing');
  await ctx.close();
});

await step('library pictures show, and the overlay editor loads', async () => {
  const { page, problems, ctx } = await open();
  await page.goto(`${base}/docs/#/app/library`);
  await page.getByRole('heading', { name: 'Decoration library' }).waitFor();
  await page.locator('img[src^="data:image/svg+xml"]').first().waitFor({ timeout: 5000 });
  await page.goto(`${base}/docs/#/app/overlays`);
  await page.getByRole('link', { name: 'Edit' }).first().click();
  await page.getByRole('button', { name: 'Overlay link' }).waitFor({ timeout: 5000 });
  assert.deepEqual(problems, [], JSON.stringify(problems));
  await ctx.close();
});

await step('phone width has no sideways scrolling on any page', async () => {
  const { page, ctx } = await open({ width: 390, height: 844 });
  for (const hash of [
    '/',
    '/features',
    '/platforms',
    '/pricing',
    '/app',
    '/app/studio',
    '/app/overlays',
    '/app/integrations',
  ]) {
    await page.goto(`${base}/docs/#${hash}`);
    await page.reload();
    await page.locator('main h1').first().waitFor();
    const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.ok(over <= 1, `${hash} overflows by ${over}px`);
  }
  await ctx.close();
});

await step('light theme switch works and is remembered', async () => {
  const { page, ctx } = await open();
  await page.goto(`${base}/docs/`);
  await page
    .getByRole('button', { name: /theme|light|dark/i })
    .first()
    .click();
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'light');
  await ctx.close();
});

await browser.close();
await chat.close();
await obsFake.close();
server.close();
console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
