import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { git, capture, load } from './snapshot.mjs';

// Only changed entries enter the disposable repository. Paths are quoted,
// modes are allowlisted, and file bodies are length-delimited binary data.
function tree(ref, entries) {
  const parts = [Buffer.from('commit refs/heads/' + ref + '\ncommitter SinceMark <local@example.invalid> 1 +0000\ndata 0\n\n')];
  for (const { path, mode, content } of entries) {
    const bytes = Buffer.from(content, 'base64');
    parts.push(Buffer.from('M ' + mode + ' inline ' + JSON.stringify(path) + '\ndata ' + bytes.length + '\n'), bytes, Buffer.from('\n'));
  }
  parts.push(Buffer.from('\n'));
  return parts;
}

function compareTrees(left, right, format) {
  const dir = mkdtempSync(join(tmpdir(), 'sincemark-'));
  try {
    // Keep parent repository settings, hooks, filters and object stores out.
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^GIT_/i.test(k)));
    env.GIT_CONFIG_NOSYSTEM = '1';
    env.GIT_CONFIG_GLOBAL = join(dir, 'empty-config');
    env.GIT_ATTR_NOSYSTEM = '1';
    env.GIT_CEILING_DIRECTORIES = dir;
    const run = (args, input) => git(dir, args, input, env);
    run(['init', '--bare', '--quiet', '--template=', '--initial-branch=main', '.']);
    run(['fast-import', '--quiet'], Buffer.concat([...tree('before', left), ...tree('after', right)]));
    const diff = (...flags) => run(['diff', '--no-ext-diff', '--no-textconv', '--no-renames',
      '--no-color', ...flags, 'refs/heads/before', 'refs/heads/after', '--']);
    if (format === 'diff') return { patch: diff('--binary') };

    const previous = new Set(left.map(f => f.path));
    const current = new Set(right.map(f => f.path));
    const stats = diff('--numstat', '-z').toString().split('\0').filter(Boolean);
    const chunks = format === 'report' ? diff('-p').toString().split(/(?=^diff --git )/m) : null;
    if (chunks && chunks.length !== stats.length) throw new Error('Could not match diff sections.');
    const files = stats.map((line, index) => {
      const [plus, minus, path] = line.split('\t');
      const status = !previous.has(path) ? 'added' : !current.has(path) ? 'deleted' : 'modified';
      return { path, status, additions: Number(plus) || 0, deletions: Number(minus) || 0,
        binary: plus === '-', ...(chunks && { diff: chunks[index] }) };
    });
    return { files };
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  }
}

export function compare(loc, format) {
  const before = load(loc);
  const after = capture(loc, before.files);
  const skipped = new Set([...before.omitted, ...after.omitted]);
  const a = new Map(before.files.map(f => [f.path, f]));
  const b = new Map(after.files.map(f => [f.path, f]));
  const left = [], right = [];
  for (const path of new Set([...a.keys(), ...b.keys()])) {
    if (skipped.has(path)) continue;
    const old = a.get(path), now = b.get(path);
    if (old && now && old.content === now.content && old.mode === now.mode) continue;
    if (old) left.push(old);
    if (now) right.push(now);
  }
  const result = left.length || right.length ? compareTrees(left, right, format) : { files: [], patch: Buffer.alloc(0) };
  return { name: loc.name, startedAt: before.startedAt, skipped: skipped.size, ...result };
}
