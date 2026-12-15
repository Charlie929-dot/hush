import ts from 'typescript';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function typecheck({ silent = false } = {}) {
  const configPath = path.join(root, 'tsconfig.json');
  const configFile = ts.readConfigFile(configPath, ts.sys.readFile);
  if (configFile.error) {
    const msg = ts.flattenDiagnosticMessageText(configFile.error.messageText, '\n');
    console.error(msg);
    return { ok: false, count: 1 };
  }
  const parsed = ts.parseJsonConfigFileContent(configFile.config, ts.sys, root);
  const program = ts.createProgram(parsed.fileNames, parsed.options);
  const diagnostics = ts.getPreEmitDiagnostics(program);
  if (diagnostics.length === 0) {
    if (!silent) console.log('  typecheck ✓');
    return { ok: true, count: 0 };
  }
  for (const d of diagnostics) {
    const msg = ts.flattenDiagnosticMessageText(d.messageText, '\n');
    if (d.file && typeof d.start === 'number') {
      const { line, character } = d.file.getLineAndCharacterOfPosition(d.start);
      console.error(`  ${path.relative(root, d.file.fileName)}:${line + 1}:${character + 1} — ${msg}`);
    } else {
      console.error(`  ${msg}`);
    }
  }
  return { ok: false, count: diagnostics.length };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const res = typecheck();
  process.exit(res.ok ? 0 : 1);
}
