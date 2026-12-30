#!/usr/bin/env node
// tgcloud-bot CLI — vendors the library into a tgcloud project.
//
//   tgcloud-bot sync [target] [--js-only | --ts-only]
//
// tgcloud runs plain .js modules inside `tgcloud/` and cannot resolve bare npm
// imports at runtime, so the package is copied into the project:
//   compiled JS  -> <target>/tgcloud/lib/tgbot/*.js   (for plain-JS tgcloud projects)
//   TS source    -> <target>/src/lib/tgbot/*.ts       (for TS -> tgcloud projects)
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const package_root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const pkg = JSON.parse(readFileSync(join(package_root, 'package.json'), 'utf8'));

function fail(message) {
  console.error(`tgcloud-bot: ${message}`);
  process.exit(1);
}

function usage() {
  return `tgcloud-bot ${pkg.version} — TypeScript Telegram bot library for Telegram Serverless (tgcloud)

Usage:
  tgcloud-bot sync [target] [--js-only | --ts-only]
      Copy the library into another project (default target: current directory).
        compiled JS  -> <target>/tgcloud/lib/tgbot/*.js
        TS source    -> <target>/src/lib/tgbot/*.ts

      --js-only   only tgcloud/lib/tgbot (plain-JS projects, or when your own
                  build already compiles the TS copy)
      --ts-only   only src/lib/tgbot

Then in the target project:
  TS  (src/lib/bot.ts):
      import { create_bot } from './tgbot/tgcloud.ts';
      import { html, inline_button } from './tgbot/index.ts';
      tsconfig needs "allowImportingTsExtensions": true and
      "rewriteRelativeImportExtensions": true.
  JS  (tgcloud/lib/bot.js):
      import { create_bot } from './tgbot/tgcloud.js';
      import { html, inline_button } from './tgbot/index.js';

Options:
  -h, --help       Show this help
  -v, --version    Print the version
`;
}

/** Recursively copies files matching `predicate(rel_path)` from src_root into dest_root. */
function copy_matching(src_root, dest_root, predicate) {
  if (!existsSync(src_root)) fail(`missing library files: ${src_root} (package build incomplete)`);
  let copied = 0;
  const walk = (rel) => {
    const source = join(src_root, rel);
    const stats = statSync(source);
    if (stats.isDirectory()) {
      for (const entry of readdirSync(source)) walk(rel ? join(rel, entry) : entry);
      return;
    }
    if (!predicate(rel)) return;
    const destination = join(dest_root, rel);
    mkdirSync(dirname(destination), { recursive: true });
    copyFileSync(source, destination);
    copied++;
  };
  walk('');
  return copied;
}

function command_sync(args) {
  let target_arg;
  let js_only = false;
  let ts_only = false;

  for (const arg of args) {
    if (arg === '--js-only') js_only = true;
    else if (arg === '--ts-only') ts_only = true;
    else if (arg.startsWith('-')) fail(`unknown option: ${arg}\n\n${usage()}`);
    else if (target_arg === undefined) target_arg = arg;
    else fail(`unexpected argument: ${arg}\n\n${usage()}`);
  }
  if (js_only && ts_only) fail('pick one of --js-only / --ts-only');

  const target = resolve(target_arg ?? process.cwd());
  if (!existsSync(target) || !statSync(target).isDirectory()) fail(`target is not a directory: ${target}`);

  const copy_js = !ts_only;
  const copy_ts = !js_only;
  console.log(`tgcloud-bot ${pkg.version} -> ${target}`);
  let copied_js = 0;
  let copied_ts = 0;

  if (copy_js) {
    const dest = join(target, 'tgcloud', 'lib', 'tgbot');
    copied_js = copy_matching(
      join(package_root, 'dist'),
      dest,
      (rel) => rel.endsWith('.js'),
    );
    console.log(`  js  tgcloud/lib/tgbot  (${copied_js} files)`);
  }
  if (copy_ts) {
    const dest = join(target, 'src', 'lib', 'tgbot');
    copied_ts = copy_matching(
      join(package_root, 'src', 'lib', 'tgbot'),
      dest,
      (rel) => rel.endsWith('.ts'),
    );
    console.log(`  ts  src/lib/tgbot      (${copied_ts} files)`);
  }

  console.log('');
  if (copy_ts) {
    console.log("  ts: import { create_bot } from './tgbot/tgcloud.ts';  // + helpers from './tgbot/index.ts'");
    console.log('      tsconfig: "allowImportingTsExtensions": true, "rewriteRelativeImportExtensions": true');
  }
  if (copy_js) {
    console.log("  js: import { create_bot } from './tgbot/tgcloud.js';  // + helpers from './tgbot/index.js'");
  }
  console.log('  handlers: export default bot.handler(\'message\');  // bot from src/lib/bot.ts or tgcloud/lib/bot.js');
}

function main() {
  const [command, ...rest] = process.argv.slice(2);
  if (command === undefined || command === '-h' || command === '--help' || command === 'help') {
    console.log(usage());
    return;
  }
  if (command === '-v' || command === '--version' || command === 'version') {
    console.log(pkg.version);
    return;
  }
  if (command === 'sync') {
    command_sync(rest);
    return;
  }
  fail(`unknown command: ${command}\n\n${usage()}`);
}

main();
