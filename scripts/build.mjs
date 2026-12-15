import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { rollup } from 'rollup';
import resolve from '@rollup/plugin-node-resolve';
import commonjs from '@rollup/plugin-commonjs';
import replace from '@rollup/plugin-replace';
import ts from 'typescript';
import { typecheck } from './typecheck.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');

function copyRecursive(src, dest) {
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    for (const entry of fs.readdirSync(src)) copyRecursive(path.join(src, entry), path.join(dest, entry));
  } else {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
  }
}

const tsPlugin = {
  name: 'hush-ts',
  resolveId(source, importer) {
    if (!importer || !source.startsWith('.')) return null;
    const base = path.resolve(path.dirname(importer), source);
    const candidates = [base, `${base}.ts`, `${base}.tsx`, `${base}.js`, path.join(base, 'index.ts'), path.join(base, 'index.tsx')];
    for (const candidate of candidates) {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
    }
    return null;
  },
  load(id) {
    if (!/\.(ts|tsx)$/.test(id)) return null;
    const code = fs.readFileSync(id, 'utf8');
    const out = ts.transpileModule(code, {
      fileName: id,
      compilerOptions: {
        target: ts.ScriptTarget.ES2020,
        module: ts.ModuleKind.ESNext,
        jsx: ts.JsxEmit.ReactJSX,
        esModuleInterop: true,
        sourceMap: false,
      },
    });
    return { code: out.outputText, map: null };
  },
};

export async function build() {
  const started = Date.now();
  console.log('\n  Hush 静契 · 构建');
  const check = typecheck();
  if (!check.ok) {
    console.error(`\n  类型检查未通过（${check.count} 个问题），构建中止。\n`);
    process.exit(1);
  }

  fs.rmSync(dist, { recursive: true, force: true });
  fs.mkdirSync(path.join(dist, 'assets'), { recursive: true });

  const bundle = await rollup({
    input: path.join(root, 'src', 'main.tsx'),
    plugins: [
      tsPlugin,
      resolve({ extensions: ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.json'], browser: true }),
      commonjs(),
      replace({ preventAssignment: true, 'process.env.NODE_ENV': JSON.stringify('production') }),
    ],
    onwarn(warning, warn) {
      if (warning.code === 'THIS_IS_UNDEFINED' || warning.code === 'CIRCULAR_DEPENDENCY') return;
      warn(warning);
    },
  });

  await bundle.write({
    file: path.join(dist, 'assets', 'app.js'),
    format: 'es',
    sourcemap: false,
  });
  await bundle.close();

  // Static assets
  fs.copyFileSync(path.join(root, 'index.html'), path.join(dist, 'index.html'));
  fs.mkdirSync(path.join(dist, 'assets'), { recursive: true });
  fs.copyFileSync(path.join(root, 'src', 'styles', 'base.css'), path.join(dist, 'assets', 'base.css'));
  fs.copyFileSync(path.join(root, 'src', 'styles', 'app.css'), path.join(dist, 'assets', 'app.css'));
  copyRecursive(path.join(root, 'public'), dist);

  const jsSize = fs.statSync(path.join(dist, 'assets', 'app.js')).size;
  const cssSize = fs.statSync(path.join(dist, 'assets', 'base.css')).size + fs.statSync(path.join(dist, 'assets', 'app.css')).size;
  console.log(`  bundle  ${(jsSize / 1024).toFixed(1)} KB js · ${(cssSize / 1024).toFixed(1)} KB css`);
  console.log(`  build ✓  ${((Date.now() - started) / 1000).toFixed(1)}s → dist/\n`);
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  build().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
