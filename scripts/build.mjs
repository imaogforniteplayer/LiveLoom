import { build } from 'esbuild';
import { compile } from 'tailwindcss';
import { copyFile, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
await rm('dist', { recursive: true, force: true });
await mkdir('dist', { recursive: true });

await build({
  entryPoints: { app: 'src/web/main.tsx', overlay: 'src/web/overlay/main.tsx' },
  bundle: true,
  outdir: 'dist',
  format: 'esm',
  target: 'es2022',
  jsx: 'automatic',
  minify: true,
  logLevel: 'warning',
  define: { 'process.env.NODE_ENV': '"production"' },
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
await writeFile('dist/app.css', compiler.build([...candidates]));

const page = (title, script, htmlClass = '') => `<!doctype html>
<html lang="en" data-theme="dark" class="${htmlClass}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="LiveLoom: Everything Behind Your Stream.">
<link rel="icon" href="/logo.svg" type="image/svg+xml">
<link rel="manifest" href="/manifest.webmanifest">
<meta name="theme-color" content="#121119">
<link rel="stylesheet" href="/app.css">
</head>
<body><div id="root"></div><script type="module" src="/${script}"></script></body>
</html>
`;
await writeFile('dist/index.html', page('LiveLoom', 'app.js'));
await writeFile('dist/overlay.html', page('LiveLoom browser source', 'overlay.js', 'source-page'));
await copyFile('public/logo.svg', 'dist/logo.svg');
await copyFile('public/manifest.webmanifest', 'dist/manifest.webmanifest');
console.log('Built to dist/');
