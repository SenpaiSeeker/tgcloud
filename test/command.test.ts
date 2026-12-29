import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse_command, split_args } from '../src/lib/tgbot/command.ts';

test('parse_command handles plain commands and args', () => {
  assert.deepEqual(parse_command('/start'), { name: 'start', args: '', raw: '/start' });
  assert.deepEqual(parse_command('/Start Hello World'), {
    name: 'start',
    args: 'Hello World',
    raw: '/Start Hello World',
  });
  assert.deepEqual(parse_command('/echo\nline two'), { name: 'echo', args: 'line two', raw: '/echo\nline two' });
});

test('parse_command extracts bot mention and keeps args', () => {
  assert.deepEqual(parse_command('/help@MyBot'), { name: 'help', args: '', raw: '/help@MyBot', mention: 'mybot' });
  assert.deepEqual(parse_command('/cmd@bot a  b'), { name: 'cmd', args: 'a  b', raw: '/cmd@bot a  b', mention: 'bot' });
});

test('parse_command rejects non-commands and malformed ones', () => {
  assert.equal(parse_command(undefined), undefined);
  assert.equal(parse_command(''), undefined);
  assert.equal(parse_command('hello /start'), undefined);
  assert.equal(parse_command('/'), undefined);
  assert.equal(parse_command('/bad-name'), undefined);
  assert.equal(parse_command('/' + 'a'.repeat(33)), undefined);
  assert.equal(parse_command(' /start'), undefined);
});

test('split_args respects quotes', () => {
  assert.deepEqual(split_args('"hello world" \'a b\' c'), ['hello world', 'a b', 'c']);
  assert.deepEqual(split_args('   '), []);
  assert.deepEqual(split_args('10 minum air'), ['10', 'minum', 'air']);
});
