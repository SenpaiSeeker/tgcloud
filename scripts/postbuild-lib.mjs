// Post-processes the npm package build in dist/:
// - copies the ambient sdk.d.ts declarations and rewrites their inline type imports to .js
// - ensures every emitted .d.ts uses .js import specifiers
// - adds a triple-slash reference so consumers get `declare module 'sdk'` automatically
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src_dir = join(root, 'src', 'lib', 'tgbot');
const dist_dir = join(root, 'dist');

function rewrite_specifiers(text) {
  return text
    .replaceAll('./telegram/methods_generated.ts', './telegram/methods_generated.js')
    .replaceAll('./runtime.ts', './runtime.js')
    .replace(/(['"])(\.[^'"]+)\.ts\1/g, '$1$2.js$1');
}

const sdk_source = readFileSync(join(src_dir, 'sdk.d.ts'), 'utf8');
writeFileSync(join(dist_dir, 'sdk.d.ts'), rewrite_specifiers(sdk_source));

function walk_dts(dir) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      walk_dts(full);
      continue;
    }
    if (!entry.endsWith('.d.ts')) continue;
    const before = readFileSync(full, 'utf8');
    const after = rewrite_specifiers(before);
    if (after !== before) writeFileSync(full, after);
  }
}
walk_dts(dist_dir);

const index_dts_path = join(dist_dir, 'index.d.ts');
let index_dts = readFileSync(index_dts_path, 'utf8');
const reference = '/// <reference path="./sdk.d.ts" />';
if (!index_dts.includes(reference)) {
  writeFileSync(index_dts_path, `${reference}\n${index_dts}`);
}
