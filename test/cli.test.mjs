import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('../bin/sincemark.mjs', import.meta.url));

function repository(t) {
  const temp = mkdtempSync(join(tmpdir(), 'sincemark-'));
  t.after(() => rmSync(temp, { recursive: true, force: true, maxRetries: 3 }));
  const root = join(temp, 'repo with spaces');
  mkdirSync(root);

  // Ignore inherited Git settings, including any index set by a parent hook.
  const env = Object.fromEntries(Object.entries(process.env)
    .filter(([key]) => !/^GIT_/i.test(key)));
  env.GIT_CONFIG_NOSYSTEM = '1';
  env.GIT_CONFIG_GLOBAL = join(temp, 'empty.gitconfig');
  env.HOME = temp;
  env.XDG_CONFIG_HOME = temp;

  function run(command, args, { cwd = root, input, fail = false } = {}) {
    const result = spawnSync(command, args, { cwd, env, input, encoding: 'utf8' });
    if (result.error) throw result.error;
    assert.equal(result.signal, null);
    assert.equal(result.status !== 0, fail,
      `${command} ${args.join(' ')} exited ${result.status}\n${result.stdout}\n${result.stderr}`);
    return result.stdout;
  }

  const git = (...args) => run('git', args);
  const mark = (...args) => run(process.execPath, [cli, ...args]);
  const status = (...args) => JSON.parse(mark('status', ...args, '--json'));
  const fails = (...args) => run(process.execPath, [cli, ...args], { fail: true });
  const write = (path, contents) => writeFileSync(join(root, path), contents);

  git('init', '-q');
  write('app.txt', 'committed\n');
  write('.gitignore', '*.log\n');
  git('add', '.');
  git('-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'fixture');
  return { root, run, git, mark, status, fails, write };
}

test('a mark captures both staged and unstaged edits without touching the index', t => {
  const { root, run, git, mark, status, write } = repository(t);
  write('app.txt', 'staged\n');
  git('add', 'app.txt');
  write('app.txt', 'unstaged\n');
  const index = () => readFileSync(join(root, '.git', 'index'));
  const before = index();

  mark('start');
  const initial = status();
  assert.equal(initial.name, 'default');
  assert.ok(Number.isFinite(Date.parse(initial.startedAt)));
  assert.deepEqual(initial.files, []);
  assert.deepEqual(index(), before);

  write('app.txt', 'session edit\n');
  const [file] = status().files;
  assert.equal(file.path, 'app.txt');
  assert.equal(file.status, 'modified');
  assert.equal(file.binary, false);
  assert.equal(file.additions, 1);
  assert.equal(file.deletions, 1);
  const patch = mark('diff');
  assert.match(patch, /^-unstaged$/m);
  assert.match(patch, /^\+session edit$/m);
  assert.doesNotMatch(patch, /^[-+](staged|committed)$/m);
  assert.deepEqual(index(), before);
  run('git', ['apply', '--reverse', '--check', '-'], { input: patch });
  assert.equal(git('show', ':app.txt'), 'staged\n');
});

test('nested commands include root changes, untracked edits, deletions, Unicode and binary files', t => {
  const { root, run, status, write } = repository(t);
  const cwd = join(root, 'src');
  mkdirSync(cwd);
  write('draft.txt', 'old draft\n');
  write('unchanged.txt', 'already here\n');
  run(process.execPath, [cli, 'start'], { cwd });

  write('draft.txt', 'new draft\n');
  write('src/ação nova.txt', 'olá\nthere\n');
  write('image.bin', Buffer.from([0, 255, 1, 2]));
  rmSync(join(root, 'app.txt'));
  const { files } = status();
  const byPath = Object.fromEntries(files.map(file => [file.path, file]));
  assert.deepEqual(Object.keys(byPath).sort(),
    ['app.txt', 'draft.txt', 'image.bin', 'src/ação nova.txt']);
  assert.equal(byPath['app.txt'].status, 'deleted');
  assert.equal(byPath['app.txt'].deletions, 1);
  assert.equal(byPath['draft.txt'].status, 'modified');
  assert.equal(byPath['src/ação nova.txt'].status, 'added');
  assert.equal(byPath['src/ação nova.txt'].additions, 2);
  assert.equal(byPath['image.bin'].binary, true);
  const patch = run(process.execPath, [cli, 'diff'], { cwd });
  assert.match(patch, /^-old draft$/m);
  assert.match(patch, /^\+olá$/m);
  assert.match(patch, /^-committed$/m);
});

test('ignored and .env files are excluded from status, patch and report', t => {
  const { root, mark, status, write } = repository(t);
  write('.env', 'TOKEN=private-before\n');
  mark('start');
  write('.env', 'TOKEN=private-after\n');
  write('debug.log', 'private-log\n');
  write('public.txt', 'visible change\n');
  const state = status();
  assert.deepEqual(state.files.map(file => file.path), ['public.txt']);
  assert.ok(Number.isInteger(state.skipped));
  const patch = mark('diff');
  assert.match(patch, /visible change/);
  assert.doesNotMatch(patch, /private-|\.env|debug\.log/);
  mark('report', '--output', 'review.html');
  assert.doesNotMatch(readFileSync(join(root, 'review.html'), 'utf8'), /private-/);
});

test('a duplicate start preserves the mark and forgetting affects only the selected name', t => {
  const { root, mark, fails, status, write } = repository(t);
  mark('start');
  write('first.txt', 'first\n');
  mark('start', 'feature');
  write('second.txt', 'second\n');
  fails('start', 'feature');
  assert.equal(status('feature').name, 'feature');
  assert.deepEqual(status('feature').files.map(file => file.path), ['second.txt']);
  mark('forget', 'feature');
  fails('status', 'feature', '--json');
  assert.deepEqual(status().files.map(file => file.path).sort(), ['first.txt', 'second.txt']);
  mark('forget');
  fails('status', '--json');
  assert.equal(readFileSync(join(root, 'second.txt'), 'utf8'), 'second\n');
});

test('HTML reports escape patch content and filenames and refuse to overwrite files', t => {
  const { root, mark, fails, write } = repository(t);
  mark('start');
  write('a&b.txt', '<script>alert(123)</script>\n');
  const output = join(root, 'my report.html');
  mark('report', '--output', output);
  const html = readFileSync(output, 'utf8');
  assert.match(html, /a&amp;b\.txt/);
  assert.match(html, /&lt;script&gt;alert\(123\)/);
  assert.doesNotMatch(html, /<script>alert\(123\)/);
  write('app.txt', 'a later change\n');
  fails('report', '--output', output);
  assert.equal(readFileSync(output, 'utf8'), html);
});

test('changing ignore rules does not turn existing files into deletions or capture output', t => {
  const { root, mark, status, write, fails } = repository(t);
  write('draft.txt', 'still here\n');
  mark('start');
  write('.gitignore', '*.log\ndraft.txt\n');
  const state = status();
  assert.equal(state.skipped, 1);
  assert.deepEqual(state.files.map(f => f.path), ['.gitignore']);
  mark('diff', '--output', 'session.patch');
  const patch = readFileSync(join(root, 'session.patch'), 'utf8');
  assert.doesNotMatch(patch, /still here|session\.patch/);
  assert.match(patch, /\+draft\.txt/);
  fails('diff', '--output', 'session.patch');
  assert.equal(readFileSync(join(root, 'session.patch'), 'utf8'), patch);
});
