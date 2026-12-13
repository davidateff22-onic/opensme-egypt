#!/usr/bin/env node
/**
 * Imports every browser-free module once so syntax errors fail CI fast.
 * UI modules (src/ui, src/app.js) need a DOM, so they are parsed with `node --check` instead.
 */
import { readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const files = [];
const walk = (dir) => {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p);
    else if (p.endsWith('.js')) files.push(p);
  }
};
walk(join(root, 'src'));

let failed = 0;
for (const f of files) {
  const rel = relative(root, f);
  try {
    if (rel.startsWith('src/ui') || rel === 'src/app.js') execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' });
    else await import(pathToFileURL(f).href);
  } catch (err) {
    failed++;
    console.error(`✗ ${rel}\n${err.stderr?.toString() ?? err.message}`);
  }
}
console.log(failed ? `${failed} file(s) failed` : `✓ ${files.length} source files OK`);
process.exit(failed ? 1 : 0);
