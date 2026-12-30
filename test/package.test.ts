import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const bin = join(root, 'src', 'cli', 'tgcloud-bot.mjs');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

function run_cli(args: string[], cwd = root) {
  return execFileSync(process.execPath, [bin, ...args], { cwd, encoding: 'utf8' });
}

function walk_files(dir: string): string[] {
  const out: string[] = [];
  const walk = (current: string, rel: string) => {
    for (const entry of readdirSync(current)) {
      const full = join(current, entry);
      const next_rel = rel ? `${rel}/${entry}` : entry;
      if (statSync(full).isDirectory()) walk(full, next_rel);
      else out.push(next_rel);
    }
  };
  if (existsSync(dir)) walk(dir, '');
  return out.sort();
}

test('package.json is shaped as an installable ESM package', () => {
  assert.equal(pkg.name, 'tgcloud-bot');
  assert.equal(pkg.private, undefined, 'not private: installable/publishable');
  assert.equal(pkg.type, 'module');
  assert.equal(pkg.main, './dist/index.js');
  assert.equal(pkg.types, './dist/index.d.ts');
  assert.equal(pkg.exports['.'].types, './dist/index.d.ts');
  assert.equal(pkg.exports['.'].import, './dist/index.js');
  assert.equal(pkg.exports['./tgcloud'].types, './dist/tgcloud.d.ts');
  assert.equal(pkg.exports['./tgcloud'].import, './dist/tgcloud.js');
  assert.equal(pkg.bin['tgcloud-bot'], './src/cli/tgcloud-bot.mjs');
  for (const entry of ['dist', 'src/lib/tgbot', 'src/cli', 'README.md']) {
    assert.ok(pkg.files.includes(entry), `files includes ${entry}`);
  }
  assert.ok(existsSync(join(root, 'dist', 'index.js')));
  assert.ok(existsSync(join(root, 'dist', 'index.d.ts')));
  assert.ok(existsSync(join(root, 'dist', 'sdk.d.ts')));
  assert.ok(existsSync(join(root, 'dist', 'telegram', 'types_generated.js')));
  assert.ok(existsSync(join(root, 'dist', 'telegram', 'methods_generated.d.ts')));
});

test('dist declarations use .js specifiers and reference sdk.d.ts', () => {
  const dts = walk_files(join(root, 'dist')).filter((f) => f.endsWith('.d.ts') && f !== 'sdk.d.ts');
  assert.ok(dts.length > 10);
  for (const rel of dts) {
    const text = readFileSync(join(root, 'dist', rel), 'utf8');
    assert.ok(!/from ['"]\.[^'"]*\.ts['"]/.test(text), `${rel} has a .ts import specifier`);
    assert.ok(!/import\(['"]\.[^'"]*\.ts['"]\)/.test(text), `${rel} has an inline .ts import`);
  }
  const index_dts = readFileSync(join(root, 'dist', 'index.d.ts'), 'utf8');
  assert.match(index_dts, /^\/\/\/ <reference path="\.\/sdk\.d\.ts" \/>/);
  assert.match(index_dts, /export type \* from '\.\/telegram\/types_generated\.js';/);

  const sdk_dts = readFileSync(join(root, 'dist', 'sdk.d.ts'), 'utf8');
  assert.match(sdk_dts, /import\('\.\/telegram\/methods_generated\.js'\)\.BotApi/);
  assert.ok(!sdk_dts.includes('.generated.ts'));
});

test('dist pure entry works without an sdk module, tgcloud entry wires live runtime', async () => {
  const mod: Record<string, any> = await import(pathToFileURL(join(root, 'dist', 'index.js')).href);
  for (const name of [
    'Bot',
    'Context',
    'Conversation',
    'SessionStore',
    'TgError',
    'callback_data',
    'html',
    'inline_button',
    'rate_limit',
    'define_handler',
    'define_task',
    'define_endpoint',
    'is_bot_api_error',
  ]) {
    assert.ok(name in mod, `dist exports ${name}`);
  }
  assert.equal('create_bot' in mod, false, 'sdk-bound create_bot lives in the tgcloud subpath');
  assert.equal(mod.html`<b>${'<x>'}</b>`, '<b>&lt;x&gt;</b>');
  assert.equal(mod.callback_data('menu', 'open', 1), 'menu:open:1');
  assert.equal(mod.parse_callback_data('menu:open:1').parts[1], '1');

  const index_js = readFileSync(join(root, 'dist', 'index.js'), 'utf8');
  assert.ok(!/from ['"]sdk['"]/.test(index_js), 'pure entry has no top-level sdk import');

  const tg: Record<string, any> = await import(pathToFileURL(join(root, 'dist', 'tgcloud.js')).href);
  for (const name of ['create_bot', 'create_tgcloud_runtime', 'BotApiError', 'InputFile']) {
    assert.ok(name in tg, `tgcloud entry exports ${name}`);
  }
  assert.ok(pkg.exports['./tgcloud'].import === './dist/tgcloud.js');
});

test('CLI sync copies runtime JS and TS source into a target project', async () => {
  const target = mkdtempSync(join(tmpdir(), 'tgcloud-bot-sync-'));
  try {
    const stdout = run_cli(['sync', target]);
    assert.match(stdout, /tgcloud-bot 1\.0\.0/);
    assert.match(stdout, /tgcloud\/lib\/tgbot/);
    assert.match(stdout, /src\/lib\/tgbot/);

    const js_files = walk_files(join(target, 'tgcloud', 'lib', 'tgbot'));
    assert.ok(js_files.includes('index.js'));
    assert.ok(js_files.includes('telegram/types_generated.js'));
    assert.ok(js_files.includes('telegram/methods_generated.js'));
    assert.ok(js_files.every((f) => f.endsWith('.js')), 'only .js files go into tgcloud/lib/tgbot');

    const ts_files = walk_files(join(target, 'src', 'lib', 'tgbot'));
    assert.ok(ts_files.includes('index.ts'));
    assert.ok(ts_files.includes('sdk.d.ts'));
    assert.ok(ts_files.includes('telegram/types_generated.ts'));
    assert.ok(ts_files.some((f) => f.endsWith('.ts')));

    const copied: Record<string, any> = await import(
      `${pathToFileURL(join(target, 'tgcloud', 'lib', 'tgbot', 'index.js')).href}?copy=1`
    );
    assert.equal(typeof copied.Bot, 'function');
    assert.equal(copied.callback_data('a', 'b'), 'a:b');
    assert.ok(js_files.includes('tgcloud.js'));
    assert.ok(ts_files.includes('tgcloud.ts'));

    const copied_ts = readFileSync(join(target, 'src', 'lib', 'tgbot', 'context.ts'), 'utf8');
    assert.match(copied_ts, /from '\.\/types\.ts'/);
  } finally {
    rmSync(target, { recursive: true, force: true });
  }
});

test('CLI sync supports --js-only and --ts-only and rejects bad input', () => {
  const js_target = mkdtempSync(join(tmpdir(), 'tgcloud-bot-js-'));
  const ts_target = mkdtempSync(join(tmpdir(), 'tgcloud-bot-ts-'));
  try {
    run_cli(['sync', '--js-only', js_target]);
    assert.ok(existsSync(join(js_target, 'tgcloud', 'lib', 'tgbot', 'index.js')));
    assert.equal(existsSync(join(js_target, 'src')), false);

    run_cli(['sync', ts_target, '--ts-only']);
    assert.ok(existsSync(join(ts_target, 'src', 'lib', 'tgbot', 'index.ts')));
    assert.equal(existsSync(join(ts_target, 'tgcloud')), false);

    assert.equal(run_cli(['--version']).trim(), pkg.version);
    assert.match(run_cli(['--help']), /tgcloud-bot sync \[target\]/);

    const bad_flag = spawnSync(process.execPath, [bin, 'sync', '--nope'], { encoding: 'utf8' });
    assert.equal(bad_flag.status, 1);
    assert.match(bad_flag.stderr, /unknown option/);

    const both = spawnSync(process.execPath, [bin, 'sync', '--js-only', '--ts-only'], { encoding: 'utf8' });
    assert.equal(both.status, 1);

    const bad_cmd = spawnSync(process.execPath, [bin, 'frobnicate'], { encoding: 'utf8' });
    assert.equal(bad_cmd.status, 1);
    assert.match(bad_cmd.stderr, /unknown command/);
  } finally {
    rmSync(js_target, { recursive: true, force: true });
    rmSync(ts_target, { recursive: true, force: true });
  }
});
