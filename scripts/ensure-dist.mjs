import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const indexFile = path.join(root, 'dist', 'index.html');

if (!fs.existsSync(indexFile)) {
  console.log('  dist/ 尚未构建，启动前自动构建一次…');
  const { build } = await import('./build.mjs');
  await build().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
