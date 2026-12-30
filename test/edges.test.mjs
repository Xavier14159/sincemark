import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('../bin/sincemark.mjs', import.meta.url));

function fixture(t) {
  const temp = mkdtempSync(join(tmpdir(), 'sincemark-edges-'));
  t.after(() => rmSync(temp, { recursive: true, force: true, maxRetries: 3 }));
  const cwd = join(temp, 'repo');
  mkdirSync(cwd);
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^GIT_/i.test(k)));
  Object.assign(env, {
    HOME: temp, XDG_CONFIG_HOME: temp, GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: join(temp, 'empty.gitconfig'), GIT_ATTR_NOSYSTEM: '1'
  });

  function run(command, args, input, expected = 0) {
    const result = spawnSync(command, args, { cwd, env, input, windowsHide: true, maxBuffer: 8 * 1024 * 1024 });
    if (result.error) throw result.error;
    assert.equal(result.status, expected, args.join(' ') + '\n' + result.stderr);
    return result;
  }

  const git = (args, input) => run('git', ['-c', 'core.autocrlf=false', ...args], input).stdout;
  const mark = (...args) => run(process.execPath, [cli, ...args]).stdout;
  const status = () => JSON.parse(mark('status', '--json').toString());
  const path = name => join(cwd, name);
  const write = (name, data) => writeFileSync(path(name), data);
  function reverse() {
    const patch = mark('diff');
    git(['apply', '-R', '--check', '-'], patch);
    git(['apply', '-R', '-'], patch);
  }
  git(['init', '--quiet', '--template=']);
  return { git, mark, path, reverse, run, status, write };
}

test('renames appear as delete/add pairs and new empty files can be reversed', t => {
  const { git, mark, path, reverse, status, write } = fixture(t);
  write('old.txt', 'unchanged contents\n');
  git(['add', 'old.txt']);
  mark('start');
  renameSync(path('old.txt'), path('new.txt'));
  write('empty.txt', '');

  const { files } = status();
  assert.deepEqual(files.map(f => [f.path, f.status]), [
    ['empty.txt', 'added'], ['new.txt', 'added'], ['old.txt', 'deleted']
  ]);
  assert.equal(files[0].additions, 0);
  reverse();
  assert.equal(readFileSync(path('old.txt'), 'utf8'), 'unchanged contents\n');
  assert.ok(!existsSync(path('new.txt')));
  assert.ok(!existsSync(path('empty.txt')));
});

test('reverse patch restores exact binary and CRLF bytes and removes new files', t => {
  const { git, mark, path, reverse, write } = fixture(t);
  const binary = Buffer.from([0, 255, 128, 254, 13, 10, 0]);
  const text = Buffer.from('one\r\ntwo\r\n');
  write('data.bin', binary);
  write('lines.txt', text);
  git(['add', '.']);
  mark('start');
  write('data.bin', Buffer.from([255, 0, 253, 13, 10]));
  write('lines.txt', 'one\r\nthree\r\n');
  write('new.bin', binary);
  write('new.txt', text);

  reverse();
  assert.deepEqual(readFileSync(path('data.bin')), binary);
  assert.deepEqual(readFileSync(path('lines.txt')), text);
  assert.ok(!existsSync(path('new.bin')));
  assert.ok(!existsSync(path('new.txt')));
});

test('replacing a tracked file with a directory includes both sides of the change', t => {
  const { git, mark, path, reverse, status, write } = fixture(t);
  write('item', 'original\n');
  git(['add', 'item']);
  mark('start');
  rmSync(path('item'));
  mkdirSync(path('item'));
  write('item/child', 'replacement\n');

  assert.deepEqual(status().files.map(f => [f.path, f.status]), [
    ['item', 'deleted'], ['item/child', 'added']
  ]);
  reverse();
  assert.equal(readFileSync(path('item'), 'utf8'), 'original\n');
});

test('invalid mark names fail before a mark is created', t => {
  const { path, run } = fixture(t);
  for (const name of ['../outside', 'bad name', 'a'.repeat(65)]) {
    const result = run(process.execPath, [cli, 'start', name], undefined, 1);
    assert.match(result.stderr.toString(), /letter or digit/i);
  }
  assert.ok(!existsSync(path('.git/sincemark-v1')));
});

test('tracked .env and files over 2 MiB are omitted on either side of the mark', t => {
  const { git, mark, status, write } = fixture(t);
  const large = Buffer.alloc(2 * 1024 * 1024 + 1, 65);
  write('.env', 'TOKEN=private-before\n');
  write('shrinks', large);
  write('grows', 'small-before\n');
  git(['add', '.']);
  mark('start');
  write('.env', 'TOKEN=private-after\n');
  write('shrinks', 'small-after\n');
  write('grows', large);
  write('visible.txt', 'included\n');

  const state = status();
  assert.equal(state.skipped, 3);
  assert.deepEqual(state.files.map(f => f.path), ['visible.txt']);
  const patch = mark('diff').toString();
  assert.match(patch, /included/);
  assert.doesNotMatch(patch, /\.env|private-|shrinks|grows|small-/);
});
