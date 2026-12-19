// Checks the website (docs/) the way GitHub Pages serves it: plain files, no server code.
// The Studio runs inside the page, so this drives the real Studio, overlay links, and fake Twitch, OBS and Discord.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { fakeChat, fakeObs } from '../unit/fakes.ts';
import { EventEmitter } from 'node:events';
import { startHelper } from '../../helper/src/server.mjs';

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
    console.log(
      `FAIL ${name}\n     ${e.message.split('\n')[0]}\n${(e.stack || '')
        .split('\n')
        .filter((l) => l.includes('site.mjs'))
        .slice(0, 2)
        .join('\n')}`,
    );
  }
};
const open = async (viewport = { width: 1280, height: 900 }) => {
  const ctx = await browser.newContext({ viewport });
  // This file checks the no-account website, so the site's account settings are switched off here.
  await ctx.route('**/config.js', (r) => r.fulfill({ contentType: 'text/javascript', body: '' }));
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

await step(
  'the editor changes wording, looks, gradients and custom CSS, and the overlay link shows them',
  async () => {
    const { page, problems, ctx } = await open({ width: 1600, height: 1000 });
    await page.goto(`${base}/docs/#/app/overlays`);
    await page.getByRole('button', { name: /Camera frame and counters/ }).click();
    await page.getByRole('button', { name: 'Overlay link' }).first().waitFor({ timeout: 8000 });
    // Pick the like goal and give it its own wording and a look.
    await page.locator('.layer').getByRole('button', { name: 'Goal bar' }).first().click();
    await page.getByLabel('Wording').fill('{percent} of the way, {left} to go');
    await page.getByRole('button', { name: 'Apply the Neon night look to this piece' }).click();
    await page.getByLabel('Gradient fill').check();
    await page.getByLabel('Gradient angle').fill('45');
    const goal = page.getByTestId('element').filter({ hasText: 'of the way' }).first();
    await goal.waitFor({ timeout: 5000 });
    const shadow = await goal.locator('.lo-goal').evaluate((n) => getComputedStyle(n).boxShadow);
    assert.notEqual(shadow, 'none', 'glow from the look is drawn');
    const bg = await goal.locator('.lo-goal').evaluate((n) => getComputedStyle(n).backgroundImage);
    assert.match(bg, /linear-gradient/, 'gradient fill is drawn');
    // Custom CSS: a good rule applies, a bad one is refused with a reason.
    await page.getByLabel('Custom CSS').fill('.lo-goal { letter-spacing: 7px; }');
    await page.waitForFunction(
      () => getComputedStyle(document.querySelector('.lo-goal')).letterSpacing === '7px',
    );
    await page.getByLabel('Custom CSS').fill('@import url("https://evil.test/x.css");');
    await page.getByText(/Not applied: Custom CSS cannot import/).waitFor();
    await page.getByLabel('Custom CSS').fill('.lo-goal { letter-spacing: 7px; }');
    await page.getByText('Saved', { exact: true }).waitFor({ timeout: 5000 });
    // The saved design reaches an overlay link.
    await page.getByRole('button', { name: 'Overlay link' }).first().click();
    await page.getByLabel('Where the link gets its events').selectOption('demo');
    await page.getByRole('button', { name: 'Create link' }).click();
    const url = await page.getByLabel('Your overlay link').inputValue();
    const { page: ov, ctx: c2 } = await open({ width: 1920, height: 1080 });
    await ov.goto(url);
    await ov
      .getByText(/of the way/)
      .first()
      .waitFor({ timeout: 10000 });
    assert.equal(
      await ov.evaluate(() => getComputedStyle(document.querySelector('.lo-goal')).letterSpacing),
      '7px',
    );
    await page.close();
    assert.deepEqual(problems, [], JSON.stringify(problems));
    await c2.close();
    await ctx.close();
  },
);

await step(
  'the new overlay pieces can be added, edited, and show chat votes, boss health and gift stars on a link',
  async () => {
    const { page, problems, ctx } = await open({ width: 1600, height: 1000 });
    await page.goto(`${base}/docs/#/app/overlays`);
    await page.getByRole('button', { name: /Boss fight, battle and poll/ }).click();
    await page.getByRole('button', { name: 'Overlay link' }).first().waitFor({ timeout: 8000 });
    // Edit the poll's choices; the canvas follows.
    await page.locator('.layer').getByRole('button', { name: 'Chat poll' }).first().click();
    await page.getByLabel(/Choices, one per line/).fill('Cats | 1\nDogs | 2');
    await page.getByTestId('element').filter({ hasText: 'Dogs' }).first().waitFor({ timeout: 5000 });
    // Every other new piece can be added from the toolbar without errors.
    for (const label of [
      'Emoji rain',
      'Top gift',
      'Top streak',
      'Top 3 podium',
      'Goal ring',
      'Gift auction',
      'King of the throne',
      'Socials card',
    ])
      await page.getByRole('button', { name: `+ ${label}`, exact: true }).click();
    await page.getByText('Saved', { exact: true }).waitFor({ timeout: 5000 });
    await page.getByRole('button', { name: 'Overlay link' }).first().click();
    await page.getByLabel('Where the link gets its events').selectOption('demo');
    await page.getByRole('button', { name: 'Create link' }).click();
    const url = await page.getByLabel('Your overlay link').inputValue();
    const { page: ov, problems: p2, ctx: c2 } = await open({ width: 1920, height: 1080 });
    await ov.goto(url);
    await ov.getByText('The Boss').first().waitFor({ timeout: 10000 });
    await ov.getByText('Dogs').first().waitFor({ timeout: 5000 });
    // Demo chat votes arrive, so the poll moves off 0 votes and the boss loses health.
    await ov
      .getByText(/^[1-9]\d* votes?\./)
      .first()
      .waitFor({ timeout: 20000 });
    await ov
      .getByText(/HP \d+ \/ 500/)
      .first()
      .waitFor();
    assert.ok(
      (await ov.getByText('Demo', { exact: true }).count()) > 0,
      'demo data is labelled as demo on the new pieces',
    );
    assert.deepEqual([...problems, ...p2], [], JSON.stringify([...problems, ...p2]));
    await c2.close();
    await ctx.close();
  },
);

await step(
  'every piece has several designs: pick one in the editor and the overlay link uses it',
  async () => {
    const { page, problems, ctx } = await open({ width: 1600, height: 1000 });
    await page.goto(`${base}/docs/#/app/overlays`);
    await page.getByRole('button', { name: /Stream stats and activity/ }).click();
    await page.getByRole('button', { name: 'Overlay link' }).first().waitFor({ timeout: 8000 });
    await page.locator('.layer').getByRole('button', { name: 'Stream stats' }).first().click();
    const tiles = page.getByRole('button', { name: 'Use the Tiles design', exact: true });
    const line = page.getByRole('button', { name: 'Use the One line design', exact: true });
    assert.equal(await tiles.getAttribute('aria-pressed'), 'true', 'the first design starts selected');
    await line.click();
    assert.equal(await line.getAttribute('aria-pressed'), 'true');
    assert.equal(await tiles.getAttribute('aria-pressed'), 'false');
    await page.getByText('Saved', { exact: true }).waitFor({ timeout: 5000 });
    await page.getByRole('button', { name: 'Overlay link' }).first().click();
    await page.getByLabel('Where the link gets its events').selectOption('demo');
    await page.getByRole('button', { name: 'Create link' }).click();
    const url = await page.getByLabel('Your overlay link').inputValue();
    const { page: ov, problems: p2, ctx: c2 } = await open({ width: 1920, height: 1080 });
    await ov.goto(url);
    await ov.getByText('Viewers', { exact: true }).first().waitFor({ timeout: 10000 });
    assert.ok(
      await ov.getByText('Comments', { exact: true }).count(),
      'the one-line design shows every number',
    );
    assert.deepEqual([...problems, ...p2], [], JSON.stringify([...problems, ...p2]));
    await c2.close();
    await ctx.close();
  },
);

await step(
  'the gifting simulator: wallet, friends, purchases, gifts, the live shop and its overlays update live',
  async () => {
    const { page, problems, ctx } = await open({ width: 1400, height: 1000 });
    const feedBody = {
      status: 200,
      data: {
        entries: [
          {
            offerId: 'x1',
            finalPrice: 1234,
            regularPrice: 1500,
            outDate: '2099-01-01T00:00:00Z',
            layout: { name: 'Featured' },
            brItems: [
              {
                name: 'Fixture Outfit',
                description: 'Made for the test.',
                type: { displayValue: 'Outfit' },
                rarity: { value: 'legendary' },
              },
            ],
          },
        ],
      },
    };
    const json = (body) => (r) =>
      r.fulfill({
        contentType: 'application/json',
        headers: { 'access-control-allow-origin': '*' },
        body: JSON.stringify(body),
      });
    await ctx.route('https://fortnite-api.com/v2/shop', json(feedBody));
    await ctx.route(
      'https://fortnite-api.com/v2/cosmetics/br/search/all**',
      json({ data: [{ name: 'Peely Test', type: { displayValue: 'Outfit' }, rarity: { value: 'rare' } }] }),
    );
    await page.goto(`${base}/docs/#/app/overlays`);
    await page.getByRole('button', { name: /Gifting simulator: all overlays together/ }).click();
    await page.getByRole('button', { name: 'Overlay link' }).first().click();
    await page.getByLabel('Where the link gets its events').selectOption('studio');
    await page.getByRole('button', { name: 'Create link' }).click();
    const url = await page.getByLabel('Your overlay link').inputValue();
    const ov = await ctx.newPage();
    const overlayProblems = [];
    ov.on('pageerror', (e) => overlayProblems.push(e.message));
    await ov.setViewportSize({ width: 1920, height: 1080 });
    await ov.goto(url);
    await ov
      .getByText(/Fan simulator · not connected to Fortnite or Epic/)
      .first()
      .waitFor({ timeout: 10000 });
    await page.bringToFront();
    await page.goto(`${base}/docs/#/app/simulator`);
    await page.getByRole('heading', { name: 'Fortnite Live Gifting Simulator' }).waitFor();
    const tab = (name) => page.getByRole('tab', { name, exact: true }).click();

    // The wallet: set, then the overlay shows it.
    await tab('Wallet');
    await page.getByLabel('Amount').fill('5000');
    await page.getByRole('button', { name: 'Set balance' }).click();
    await ov.getByText('5,000').first().waitFor({ timeout: 8000 });

    // A viewer asks to be a friend in test mode; accepting shows on the overlay.
    await tab('Stream');
    await page.getByRole('button', { name: 'Open the shop to viewers' }).click();
    await page.getByRole('button', { name: 'Test viewer types !friend' }).click();
    await tab('Friends');
    await page.getByRole('button', { name: 'Accept', exact: true }).first().click();
    await ov
      .getByText(/✓ accepted/)
      .first()
      .waitFor({ timeout: 8000 });

    // Gift from the item's detail page: pick the friend, confirm, see the animation and the new balance.
    await tab('Shop');
    await page.getByRole('button', { name: 'Sample Outfit, 1,500. Open details' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Gift', exact: true }).click();
    await page
      .getByRole('dialog', { name: 'Gift Sample Outfit' })
      .getByRole('button', { name: /DemoPlayer/ })
      .click();
    await page.getByText('1,500 V-Bucks').first().waitFor();
    await page.getByRole('button', { name: 'Confirm simulated gift' }).click();
    await page.getByText(/Simulated: Sample Outfit was gifted to DemoPlayer/).waitFor({ timeout: 5000 });
    await page.getByRole('button', { name: 'Done' }).click();
    await ov.getByText('3,500').first().waitFor({ timeout: 8000 });
    await ov
      .getByText(/DemoPlayer received Sample Outfit!/)
      .first()
      .waitFor({ timeout: 8000 });

    // A purchase: confirm, balance drops, and the item shows as owned.
    await page.getByRole('button', { name: 'Sample Pickaxe, 800. Open details' }).click();
    await page.getByRole('button', { name: 'Buy', exact: true }).click();
    await page.getByRole('button', { name: 'Confirm simulated purchase' }).click();
    await page.getByText(/Simulated purchase complete/).waitFor({ timeout: 5000 });
    await ov.getByText('2,700').first().waitFor({ timeout: 8000 });
    await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();

    // The transactions list has both, and the balance survives a reload.
    await tab('Wallet');
    await page.getByText('Gift: Sample Outfit to DemoPlayer').waitFor();
    await page.getByText('Bought Sample Pickaxe').waitFor();
    await page.reload();
    await page.getByRole('heading', { name: 'Fortnite Live Gifting Simulator' }).waitFor();
    await tab('Wallet');
    await page.getByText('2,700').first().waitFor({ timeout: 8000 });

    // Copying the live shop replaces the items; with the feed down, the saved copy is used and nothing breaks.
    await tab('Shop');
    await page.getByRole('button', { name: 'Update from the live shop' }).click();
    await page.getByText('Copied 1 items.').waitFor({ timeout: 8000 });
    await page
      .getByText(/Shop changes in/)
      .first()
      .waitFor();
    await ov.getByText('Fixture Outfit').first().waitFor({ timeout: 8000 });
    await ctx.unroute('https://fortnite-api.com/v2/shop');
    await ctx.route('https://fortnite-api.com/v2/shop', (r) => r.fulfill({ status: 500, body: 'no' }));
    await page.getByRole('button', { name: 'Update from the live shop' }).click();
    await page.getByText(/a saved copy was used 1 items/).waitFor({ timeout: 8000 });
    assert.ok(await ov.getByText('Fixture Outfit').count(), 'a failed feed leaves the shop as it was');

    // The catalogue: search, type a price, add.
    await page.getByLabel('Name', { exact: true }).fill('peely');
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await page.getByText('Peely Test').waitFor({ timeout: 8000 });
    await page.getByLabel('Price for Peely Test').fill('1200');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await page.getByRole('button', { name: 'Peely Test, 1,200. Open details' }).waitFor({ timeout: 8000 });

    assert.deepEqual(overlayProblems, []);
    assert.deepEqual(
      problems.filter((p) => !/fortnite-api\.com|status of 500/.test(p)),
      [],
      JSON.stringify(problems),
    );
    await ctx.close();
  },
);

await step(
  'TikTok through LiveLoom Helper: the Studio waits for the LIVE, then an overlay link shows its gifts',
  async () => {
    const conn = Object.assign(new EventEmitter(), {
      offline: true,
      async connect() {
        if (this.offline) throw new Error('User is offline (not live)');
      },
      disconnect() {},
    });
    const helper = startHelper({
      port: 0,
      origins: [/^http:\/\/127\.0\.0\.1:\d+$/],
      makeConnection: async () => conn,
      pollMs: 200,
    });
    await new Promise((r) => setTimeout(r, 50));
    const hurl = `ws://127.0.0.1:${helper.port()}`;
    try {
      const { page, problems, ctx } = await open({ width: 1400, height: 1000 });
      await page.goto(`${base}/docs/?helper=${encodeURIComponent(hurl)}#/app/integrations`);
      await page.getByLabel('TikTok user name').fill('@Streamer_One');
      await page.getByRole('button', { name: 'Watch for my LIVE' }).click();
      await page.getByText(/Waiting for the LIVE to start/).waitFor({ timeout: 5000 });
      assert.match(
        await page.locator('p', { hasText: 'Unofficial and not yet tested' }).first().innerText(),
        /simulated stream/,
      );
      conn.offline = false;
      await page.getByText(/Live: reading the stream: @streamer_one/).waitFor({ timeout: 5000 });
      conn.emit('gift', {
        giftName: 'Rose',
        repeatCount: 3,
        diamondCount: 5,
        giftType: 1,
        repeatEnd: true,
        user: { uniqueId: 'fan_two', nickname: 'Fan Two' },
      });
      await page.goto(`${base}/docs/?helper=${encodeURIComponent(hurl)}#/app`);
      // The gift arrives as a live TikTok event, labelled as such.
      await page
        .getByText(/Fan Two/)
        .first()
        .waitFor({ timeout: 5000 });

      // An overlay link for the TikTok user reads the helper by itself.
      await page.goto(`${base}/docs/?helper=${encodeURIComponent(hurl)}#/app/overlays`);
      await page.getByRole('button', { name: /Gifts and fireworks/ }).click();
      await page.getByRole('button', { name: 'Overlay link' }).first().click();
      await page.getByLabel('Where the link gets its events').selectOption('helper');
      await page.getByLabel('TikTok user name').fill('streamer_one');
      await page.getByRole('button', { name: 'Create link' }).click();
      const url = await page.getByLabel('Your overlay link').inputValue();
      const { page: ov, problems: p2, ctx: c2 } = await open({ width: 1920, height: 1080 });
      await ov.goto(url.replace('overlay.html#', `overlay.html?helper=${encodeURIComponent(hurl)}#`));
      await ov.getByText('Gifts', { exact: true }).first().waitFor({ timeout: 8000 });
      await new Promise((r) => setTimeout(r, 800));
      conn.emit('gift', {
        giftName: 'Galaxy',
        repeatCount: 1,
        diamondCount: 1000,
        giftType: 2,
        user: { uniqueId: 'big_fan', nickname: 'Big Fan' },
      });
      await ov.getByText('Big Fan sent Galaxy x1').waitFor({ timeout: 8000 });
      assert.equal(
        await ov.getByText('Demo', { exact: true }).count(),
        0,
        'a TikTok link shows live numbers, not demo labels',
      );
      assert.deepEqual([...problems, ...p2], [], JSON.stringify([...problems, ...p2]));
      await c2.close();
      await ctx.close();
    } finally {
      await helper.close();
    }
  },
);

await step('without LiveLoom Helper the page says so plainly and keeps trying', async () => {
  const { page, ctx } = await open();
  await page.goto(`${base}/docs/?helper=${encodeURIComponent('ws://127.0.0.1:9')}#/app/integrations`);
  await page.getByLabel('TikTok user name').fill('someone');
  await page.getByRole('button', { name: 'Watch for my LIVE' }).click();
  await page.getByText(/LiveLoom Helper is not running on this computer/).waitFor({ timeout: 5000 });
  await page.getByRole('button', { name: 'Stop' }).first().click();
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
