#!/usr/bin/env node
// Generates TypeScript types for the Telegram Bot API from scripts/api.json.
// Source spec: https://github.com/PaulSonOfLars/telegram-bot-api-spec (auto-generated from core.telegram.org/bots/api).
// Run: npm run gen
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const spec = JSON.parse(readFileSync(join(root, 'scripts/api.json'), 'utf8'));
const out_dir = join(root, 'src/lib/tgbot/telegram');
mkdirSync(out_dir, { recursive: true });

const PRIMITIVES = { Integer: 'number', Float: 'number', String: 'string', Boolean: 'boolean', True: 'true' };
const IDENT = /^[A-Za-z_$][A-Za-z0-9_$]*$/;
const INPUT_FILE_SKIP = new Set(['InputFile']);

function ts_type(expr, qualify = (name) => name) {
  expr = expr.trim();
  if (expr.startsWith('Array of ')) return `${ts_type(expr.slice(9), qualify)}[]`;
  if (expr === 'InputFile') return 'InputFile';
  if (PRIMITIVES[expr]) return PRIMITIVES[expr];
  return qualify(expr);
}

function union(types, qualify) {
  const seen = new Set();
  const parts = [];
  for (const t of types) {
    const s = ts_type(t, qualify);
    if (!seen.has(s)) {
      seen.add(s);
      parts.push(s);
    }
  }
  return parts.join(' | ');
}

function doc(lines, indent = '') {
  if (!lines || lines.length === 0) return '';
  let text = (Array.isArray(lines) ? lines.join(' ') : String(lines))
    .replace(/\s+/g, ' ')
    .replace(/\*\//g, '*\\/')
    .trim();
  if (text.length > 320) text = `${text.slice(0, 317).trimEnd()}…`;
  return `${indent}/** ${text} */`;
}

function prop_name(name) {
  return IDENT.test(name) ? name : JSON.stringify(name);
}

function header(comment) {
  return [
    `// AUTO-GENERATED from ${spec.version} (${spec.release_date}) — scripts/generate-types.mjs`,
    `// Do not edit by hand. Run: npm run ${comment}`,
    '/* eslint-disable */',
    '',
  ];
}

// ---------------------------------------------------------------- types_generated.ts
const types_out = [...header('gen'), ''];
for (const t of Object.values(spec.types)) {
  if (INPUT_FILE_SKIP.has(t.name)) continue;
  types_out.push(doc(t.description));
  if (t.fields && t.fields.length) {
    types_out.push(`export interface ${t.name} {`);
    for (const f of t.fields) {
      types_out.push(doc(f.description, '  '));
      types_out.push(`  ${prop_name(f.name)}${f.required ? '' : '?'}: ${union(f.types)};`);
    }
    types_out.push('}', '');
  } else if (t.subtypes && t.subtypes.length) {
    types_out.push(`export type ${t.name} = ${t.subtypes.map((s) => ts_type(s)).join(' | ')};`, '');
  } else {
    types_out.push(`export interface ${t.name} {}`, '');
  }
}
writeFileSync(join(out_dir, 'types_generated.ts'), types_out.join('\n'));

// ------------------------------------------------------------- methods_generated.ts
const type_names = new Set(Object.keys(spec.types).filter((n) => !INPUT_FILE_SKIP.has(n)));
const qualify = (name) => {
  if (!type_names.has(name)) throw new Error(`Unknown type reference in method signature: ${name}`);
  return `Tg.${name}`;
};
const params_name = (method) => `${method[0].toUpperCase()}${method.slice(1)}Params`;

const methods_out = [...header('gen')];
methods_out.push(`import type { InputFile } from 'sdk';`);
methods_out.push(`export type { InputFile };`);
methods_out.push(`import type * as Tg from './types_generated.ts';`);
methods_out.push('');

const declared = new Map();
for (const method of Object.values(spec.methods)) {
  const name = params_name(method.name);
  if (declared.has(name)) throw new Error(`Duplicate params type name: ${name}`);
  if (type_names.has(name)) throw new Error(`Params name collides with a Telegram type: ${name}`);
  declared.set(name, method.name);

  methods_out.push(doc(method.description));
  methods_out.push(`export interface ${name} {`);
  for (const f of method.fields || []) {
    methods_out.push(doc(f.description, '  '));
    methods_out.push(`  ${prop_name(f.name)}${f.required ? '' : '?'}: ${union(f.types, qualify)};`);
  }
  methods_out.push('}', '');
}

methods_out.push('export interface BotApi {');
for (const method of Object.values(spec.methods)) {
  const name = params_name(method.name);
  const required = (method.fields || []).some((f) => f.required);
  const returns = (method.returns && method.returns.length ? method.returns : ['True']).map((r) => ts_type(r, qualify));
  const ret = [...new Set(returns)].join(' | ');
  methods_out.push(doc(method.description, '  '));
  methods_out.push(`  ${method.name}(params${required ? '' : '?'}: ${name}): Promise<${ret}>;`);
}
methods_out.push('}', '');

methods_out.push('export type BotApiMethodName = keyof BotApi;');
methods_out.push('export type BotApiParamsOf<M extends BotApiMethodName> = Parameters<BotApi[M]>[0];');
methods_out.push('export type BotApiResultOf<M extends BotApiMethodName> = Awaited<ReturnType<BotApi[M]>>;');
methods_out.push('');

writeFileSync(join(out_dir, 'methods_generated.ts'), methods_out.join('\n'));

const counts = {
  spec: `${spec.version} (${spec.release_date})`,
  types: Object.keys(spec.types).length - INPUT_FILE_SKIP.size,
  methods: Object.keys(spec.methods).length,
};
console.log(`generated types for ${counts.spec}: ${counts.types} types, ${counts.methods} methods`);
