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
    '/app/tools',
    '/app/analytics',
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
