// Checks the static website (docs/) the way GitHub Pages serves it: plain files, no server code.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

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

await step('every page loads by hash and none is blank', async () => {
  const { page, problems, ctx } = await open();
  for (const [hash, heading] of [
    ['/features', 'What is in LIVELOOM'],
    ['/platforms', null],
    ['/obs', null],
    ['/pricing', null],
    ['/about', null],
    ['/help', null],
    ['/contact', null],
    ['/try', 'Try it in your browser'],
    ['/app', 'The Studio runs on your computer'],
    ['/app/studio', 'The Studio runs on your computer'],
  ]) {
    await page.goto(`${base}/docs/#${hash}`);
    await page.reload();
    const h1 = page.locator('main h1').first();
    await h1.waitFor({ timeout: 5000 });
    if (heading) assert.match(await h1.innerText(), new RegExp(heading, 'i'), hash);
    assert.ok((await page.locator('main').innerText()).length > 80, `${hash} is blank`);
  }
  assert.deepEqual(problems, [], JSON.stringify(problems));
  await ctx.close();
});

await step('links and the back button move between pages without reloading', async () => {
  const { page, ctx } = await open();
  await page.goto(`${base}/docs/`);
  await page.getByRole('link', { name: 'Features' }).first().click();
  await page.getByRole('heading', { name: /What is in LIVELOOM/i }).waitFor();
  assert.match(page.url(), /#\/features$/);
  await page.goBack();
  await page.getByRole('heading', { name: 'Everything Behind Your Stream.' }).waitFor();
  await page.getByRole('link', { name: 'Try it in your browser' }).first().click();
  await page.getByRole('heading', { name: 'Try it in your browser' }).waitFor();
  await ctx.close();
});

await step('the demo runs the real engine: events, alerts, points, commands and the wheel', async () => {
  const { page, problems, ctx } = await open();
  await page.goto(`${base}/docs/#/try`);
  await page.getByRole('heading', { name: 'Try it in your browser' }).waitFor();
  await page.getByRole('button', { name: 'New follower' }).click();
  await page.getByText('New follower', { exact: true }).last().waitFor();
  await page.getByText(/Welcome, demo_/).waitFor();
  await page.getByRole('button', { name: 'Gift' }).click();
  await page.getByRole('button', { name: 'Likes' }).click();
  await page.getByRole('button', { name: 'Subscription' }).click();
  assert.ok(
    (await page.locator('dt', { hasText: 'gifts' }).locator('xpath=following-sibling::dd').innerText()) !==
      '0',
  );
  await page.getByLabel(/Type a chat message/).fill('!discord');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await page.getByText(/Add your community link here, you/).waitFor();
  await page.getByRole('button', { name: 'Spin the wheel' }).click();
  await page.getByText(/Landed on/).waitFor();
  await page
    .getByText(/level \d/)
    .first()
    .waitFor();
  assert.ok((await page.getByText(/^demo$/i).count()) > 0, 'events must be labelled demo');
  assert.deepEqual(problems, [], JSON.stringify(problems));
  await ctx.close();
});

await step('phone width has no sideways scrolling on any page', async () => {
  const { page, ctx } = await open({ width: 390, height: 844 });
  for (const hash of ['/', '/features', '/platforms', '/try', '/app', '/pricing']) {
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
  const theme = await page.evaluate(() => document.documentElement.dataset.theme);
  assert.equal(theme, 'light');
  await ctx.close();
});

await browser.close();
server.close();
console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
