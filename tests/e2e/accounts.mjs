// Checks the account version of the website against a fake Supabase: sign-in gate, limits, links, platform sign-in.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { fakeSupabase } from '../unit/fakeSupabase.ts';

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const file = join(process.cwd(), normalize(decodeURIComponent(url.pathname)));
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
const base = `http://127.0.0.1:${server.address().port}`;
const fake = await fakeSupabase();
const KEY = 'a'.repeat(30);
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
const open = async (viewport = { width: 1280, height: 900 }, ctx) => {
  ctx ??= await browser.newContext({ viewport });
  await ctx.route('**/config.js', (r) =>
    r.fulfill({
      contentType: 'text/javascript',
      body: `window.LIVELOOM_CONFIG = ${JSON.stringify({ supabaseUrl: fake.url, supabaseAnonKey: KEY, tiktok: true })};`,
    }),
  );
  // The platform's sign-in page: approve and go straight back with a code.
  await ctx.route(`${fake.url}/auth/v1/authorize**`, (r) => {
    const back = fake.approve(r.request().url(), undefined, 'streamer@example.test');
    return r.fulfill({ status: 302, headers: { location: back } });
  });
  const page = await ctx.newPage();
  const problems = [];
  page.on('pageerror', (e) => problems.push(e.message));
  page.on(
    'console',
    (m) => m.type() === 'error' && !/status of 4\d\d/.test(m.text()) && problems.push(m.text()),
  );
  return { page, problems, ctx };
};
const app = `${base}/docs/index.html`;

await step('the app does not open without an account: the sign-in screen shows instead', async () => {
  const { page, problems, ctx } = await open();
  await page.goto(`${app}#/app/overlays`);
  await page.getByRole('heading', { name: 'Sign in to LiveLoom' }).waitFor({ timeout: 5000 });
  assert.equal(await page.getByRole('button', { name: 'Overlay link' }).count(), 0);
  await page.getByRole('button', { name: 'Continue with Twitch' }).waitFor();
  await page.getByRole('button', { name: 'Continue with YouTube (Google)' }).waitFor();
  await page.getByRole('button', { name: 'Continue with TikTok' }).waitFor();
  assert.deepEqual(problems, [], JSON.stringify(problems));
  await ctx.close();
});

const shared = await browser.newContext({ viewport: { width: 1280, height: 900 } });
let linkUrl = '';
await step('creating an account opens the app, with a basic plan and the starter overlay saved', async () => {
  const { page, problems } = await open(undefined, shared);
  await page.goto(`${app}#/app`);
  await page.getByRole('button', { name: 'Create a new account' }).click();
  await page.getByLabel('Email').fill('first@example.test');
  await page.getByLabel('Password').fill('correct-horse-1');
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.getByRole('heading', { name: 'Welcome to LiveLoom' }).waitFor({ timeout: 8000 });
  await page.goto(`${app}#/app/account`);
  await page.getByText('Basic account').waitFor({ timeout: 8000 });
  await page.getByText('1 of 3').first().waitFor();
  // The starter overlay is saved to the account in the background, so give it a moment on a slow machine.
  for (let i = 0; i < 50 && fake.overlays.size < 1; i++) await new Promise((r) => setTimeout(r, 100));
  assert.equal(fake.overlays.size, 1);
  assert.deepEqual(problems, [], JSON.stringify(problems));
  await page.close();
});

await step('a basic account can make 3 overlays and the 4th is refused with a clear message', async () => {
  const { page } = await open(undefined, shared);
  for (const name of ['Chat and supporters', 'Starting soon']) {
    await page.goto(`${app}#/app/overlays`);
    await page.getByRole('button', { name: new RegExp(name) }).click();
    await page.waitForURL(/#\/app\/overlays\/[\w-]+$/, { timeout: 8000 });
  }
  assert.equal(fake.overlays.size, 3);
  await page.goto(`${app}#/app/overlays`);
  await page.getByRole('button', { name: /Blank canvas/ }).click();
  await page
    .getByText(/limit of 3 overlays/)
    .first()
    .waitFor({ timeout: 5000 });
  assert.equal(fake.overlays.size, 3);
  await page.close();
});

await step('an overlay link points to the account and draws the design in another browser', async () => {
  const { page } = await open(undefined, shared);
  await page.goto(`${app}#/app/overlays`);
  await page.getByRole('button', { name: 'Overlay link' }).first().click();
  await page.getByLabel('Where the link gets its events').selectOption('demo');
  await page.getByRole('button', { name: 'Create link' }).click();
  linkUrl = await page.getByLabel('Your overlay link').inputValue();
  assert.match(linkUrl, /overlay\.html#o=[\w-]+&k=[\w-]{20,}&m=demo$/);
  assert.ok(linkUrl.length < 200, 'short: the design is not inside it');
  await page.close();
  // A browser that has never signed in, as OBS would be.
  const { page: ov, problems, ctx } = await open({ width: 1920, height: 1080 });
  await ov.goto(linkUrl.replace(/^https?:\/\/[^/]+/, base));
  await ov.waitForFunction(() => document.body.innerText.length > 5, null, { timeout: 10000 });
  assert.deepEqual(problems, [], JSON.stringify(problems));
  await ctx.close();
});

await step('a link with the wrong key shows nothing and gives the design away to no one', async () => {
  const { page, ctx } = await open({ width: 800, height: 600 });
  await page.goto(linkUrl.replace(/^https?:\/\/[^/]+/, base).replace(/k=[\w-]+/, `k=${'z'.repeat(32)}`));
  await page.waitForTimeout(1500);
  const text = await page.locator('body').innerText();
  assert.ok(!/follower|goal|chat/i.test(text), `unexpected content: ${text.slice(0, 80)}`);
  await ctx.close();
});

await step('connecting Twitch from the account page raises the limits', async () => {
  const { page, problems } = await open(undefined, shared);
  await page.goto(`${app}#/app/account`);
  await page.getByRole('button', { name: 'Connect Twitch' }).click();
  await page.getByRole('heading', { name: 'Welcome to LiveLoom' }).waitFor({ timeout: 10000 });
  await page.goto(`${app}#/app/account`);
  await page.getByText('Connected account').waitFor({ timeout: 10000 });
  await page.getByText('3 of 25').first().waitFor();
  assert.ok(!page.url().includes('code='), 'the sign-in code is removed from the address');
  assert.deepEqual(problems, [], JSON.stringify(problems));
  await page.close();
});

await step('signing in with a platform from the sign-in screen makes a connected account', async () => {
  const { page, ctx } = await open();
  await page.goto(`${app}#/app`);
  await page.getByRole('button', { name: 'Continue with YouTube (Google)' }).click();
  await page.getByRole('heading', { name: 'Welcome to LiveLoom' }).waitFor({ timeout: 10000 });
  await page.goto(`${app}#/app/account`);
  await page.getByText('Connected account').waitFor({ timeout: 8000 });
  await ctx.close();
});

await step('signing out returns to the sign-in screen and keeps the account’s overlays safe', async () => {
  const { page } = await open(undefined, shared);
  await page.goto(`${app}#/app/account`);
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.getByRole('heading', { name: 'Everything Behind Your Stream.' }).waitFor({ timeout: 8000 });
  await page.goto(`${app}#/app/overlays`);
  await page.getByRole('heading', { name: 'Sign in to LiveLoom' }).waitFor({ timeout: 5000 });
  await page.getByLabel('Email').fill('first@example.test');
  await page.getByLabel('Password').fill('wrong-password-1');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByText('That email and password do not match.').waitFor({ timeout: 5000 });
  await page.getByLabel('Password').fill('correct-horse-1');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByRole('heading', { name: 'Welcome to LiveLoom' }).waitFor({ timeout: 8000 });
  await page.goto(`${app}#/app/account`);
  await page.getByText('3 of 25').first().waitFor({ timeout: 8000 });
  await page.close();
});

await browser.close();
await fake.close();
server.close();
console.log(failed ? `${failed} step(s) failed` : 'all steps passed');
process.exit(failed ? 1 : 0);
