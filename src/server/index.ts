import { fileURLToPath } from 'node:url';
import { createApp } from './app.ts';

const root = fileURLToPath(new URL('../..', import.meta.url));
const port = Number(process.env.LIVELOOM_PORT ?? 4317);
const app = createApp({ dataDir: process.env.LIVELOOM_DATA_DIR ?? `${root}data`, distDir: `${root}dist` });
const bound = await app.listen(port);
console.log(`LiveLoom is running at http://127.0.0.1:${bound}`);
for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.once(signal, () => {
    void app.close().then(() => process.exit(0));
  });
