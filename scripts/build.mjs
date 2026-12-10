import { build } from 'esbuild';
import { compile } from 'tailwindcss';
import { copyFile, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
// `--site` builds the static website into docs/ (for GitHub Pages). Without it, the local app goes to dist/.
const SITE = process.argv.includes('--site');
const out = SITE ? 'docs' : 'dist';
if (SITE) {
  // docs/ also holds written documentation, so only generated files are replaced.
  for (const f of ['index.html', '404.html', 'overlay.html', 'app.js', 'overlay.js', 'app.css', 'logo.svg', 'config.js', '.nojekyll'])
    await rm(join(out, f), { force: true });
} else await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });

await build({
  entryPoints: {
    app: 'src/web/main.tsx',
    overlay: SITE ? 'src/web/overlay/linkMain.tsx' : 'src/web/overlay/main.tsx',
  },
  bundle: true,
  outdir: out,
  format: 'esm',
  target: 'es2022',
  jsx: 'automatic',
  minify: true,
  logLevel: 'warning',
  define: { 'process.env.NODE_ENV': '"production"', __STATIC__: String(SITE) },
});

const compiler = await compile(await readFile('src/web/styles.css', 'utf8'), {
  base: process.cwd(),
  loadStylesheet: async (id) => {
    const path = require.resolve(id === 'tailwindcss' ? 'tailwindcss/index.css' : id);
    return { path, base: dirname(path), content: await readFile(path, 'utf8') };
  },
});
const candidates = new Set();
for (const entry of await readdir('src/web', { recursive: true, withFileTypes: true })) {
  if (!entry.isFile() || !entry.name.endsWith('.tsx')) continue;
  for (const token of (await readFile(join(entry.parentPath, entry.name), 'utf8')).split(/[\s"'`<>{}]+/))
    if (token) candidates.add(token);
}
await writeFile(`${out}/app.css`, compiler.build([...candidates]));

const root = SITE ? '' : '/';
const page = (title, script, htmlClass = '') => `<!doctype html>
<html lang="en" data-theme="dark" class="${htmlClass}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="LiveLoom: Everything Behind Your Stream.">
<link rel="icon" href="${root}logo.svg" type="image/svg+xml">
${SITE ? '' : '<link rel="manifest" href="/manifest.webmanifest">\n'}<meta name="theme-color" content="#121119">
<link rel="stylesheet" href="${root}app.css">
</head>
<body><div id="root"></div>${SITE ? '<script src="config.js"></script>' : ''}<script type="module" src="${root}${script}"></script></body>
</html>
`;
await writeFile(`${out}/index.html`, page('LiveLoom', 'app.js'));
await copyFile('public/logo.svg', `${out}/logo.svg`);
if (SITE) {
  await copyFile('public/config.js', `${out}/config.js`);
  await writeFile(`${out}/404.html`, page('LiveLoom', 'app.js'));
  await writeFile(`${out}/overlay.html`, page('LiveLoom overlay', 'overlay.js', 'source-page'));
  await writeFile(`${out}/.nojekyll`, '');
} else {
  await writeFile('dist/overlay.html', page('LiveLoom browser source', 'overlay.js', 'source-page'));
  await copyFile('public/manifest.webmanifest', 'dist/manifest.webmanifest');
}
console.log(`Built to ${out}/`);
