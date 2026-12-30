import { spawnSync } from 'node:child_process';
import { lstatSync, mkdirSync, readFileSync, unlinkSync, writeFileSync, openSync, closeSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';

const MiB = 1024 * 1024;
const sensitive = /^(?:\.env(?:\..*)?|\.npmrc|\.netrc|\.pypirc|\.git-credentials|id_(?:rsa|dsa|ecdsa|ed25519)(?:\..*)?|credentials(?:\.json)?|.*\.(?:pem|key|pfx|p12))$/i;

export function git(cwd, args, input, env = process.env) {
  const r = spawnSync('git', ['--no-pager', '-c', 'core.fsmonitor=false', ...args], {
    cwd, input, env: { ...env, GIT_OPTIONAL_LOCKS: '0' }, windowsHide: true, maxBuffer: 96 * MiB
  });
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Error(r.stderr.toString().trim() || 'Git failed');
  return r.stdout;
}

function stat(path) {
  try { return lstatSync(path); }
  catch (e) {
    if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return null;
    throw e;
  }
}

export function location(name) {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(name)) {
    throw new Error('Use 1–64 letters, digits, dots, underscores or hyphens. Start with a letter or digit.');
  }
  const resolve = flag => git(process.cwd(), ['rev-parse', flag]).toString().replace(/\r?\n$/, '');
  const root = resolve('--show-toplevel');
  const dir = join(resolve('--absolute-git-dir'), 'sincemark-v1');
  const s = stat(dir);
  if (s && !s.isDirectory()) throw new Error('Invalid mark directory. Symlinks are unsupported.');
  return { root, dir, name, file: join(dir, Buffer.from(name).toString('hex') + '.gz') };
}

export function validatePath(path) {
  if (typeof path !== 'string' || /[\x00-\x1f\x7f]/.test(path) ||
      path.split('/').some(p => !p || p === '.' || p === '..' || /^\.git$/i.test(p)) ||
      (process.platform === 'win32' && /[\\:]/.test(path))) {
    throw new Error('Unsupported filename in working tree or mark.');
  }
}

// Git supplies relative paths. Check each parent too: a tracked directory
// can have been replaced by a symlink since the last checkout.
function inspect(root, path) {
  let full = root;
  const target = join(root, path);
  for (const part of path.split('/')) {
    full = join(full, part);
    const s = stat(full);
    if (!s) return null;
    if (s.isSymbolicLink()) return { skip: true };
    if (!s.isDirectory() && full !== target) return null;
    if (full === target) {
      if (s.isDirectory()) return null;
      return s.isFile() ? s : { skip: true };
    }
  }
}

export function capture({ root, name }, previous = []) {
  const startedAt = new Date().toISOString();
  const raw = git(root, ['ls-files', '-z', '--cached', '--others', '--exclude-standard']);
  const paths = new Set(new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(raw).split('\0'));
  paths.delete('');
  if (paths.size > 20000) throw new Error('Over 20,000 paths. Use a smaller working tree.');
  const files = [];
  const omitted = [];
  // If ignore rules changed, an existing path can disappear from ls-files.
  // Never turn that loss of visibility into a deletion in a patch.
  for (const { path } of previous) {
    if (!paths.has(path) && inspect(root, path)) omitted.push(path);
  }
  let total = 0;
  for (const path of paths) {
    validatePath(path);
    if (path.split('/').some(p => sensitive.test(p))) {
      omitted.push(path);
      continue;
    }
    const info = inspect(root, path);
    if (!info) continue;
    if (info.skip || info.size > 2 * MiB) {
      omitted.push(path);
      continue;
    }
    const data = readFileSync(join(root, path));
    total += data.length;
    if (total > 32 * MiB) throw new Error('Snapshot exceeds 32 MiB. Use a smaller working tree.');
    const mode = process.platform !== 'win32' && (info.mode & 0o111) ? '100755' : '100644';
    files.push({ path, mode, content: data.toString('base64') });
  }
  return { version: 1, name, startedAt, files, omitted };
}

export function start(loc) {
  if (stat(loc.file)) throw new Error('Mark already exists. Pick another name or forget it first.');
  const snapshot = capture(loc);
  mkdirSync(loc.dir, { recursive: true, mode: 0o700 });
  const bytes = gzipSync(JSON.stringify(snapshot), { level: 1 });
  const fd = openSync(loc.file, 'wx', 0o600);
  try {
    writeFileSync(fd, bytes);
  } catch (e) {
    closeSync(fd);
    unlinkSync(loc.file);
    throw e;
  }
  closeSync(fd);
  return snapshot;
}

export function load(loc) {
  if (!stat(loc.file)?.isFile()) throw new Error('No such mark. Run sincemark start first.');
  const data = JSON.parse(gunzipSync(readFileSync(loc.file), { maxOutputLength: 64 * MiB }));
  if (data.version !== 1 || data.name !== loc.name || !Array.isArray(data.files) ||
      !Array.isArray(data.omitted) || !Number.isFinite(Date.parse(data.startedAt))) {
    throw new Error('Invalid mark.');
  }
  for (const f of data.files) {
    validatePath(f.path);
    if (!['100644', '100755'].includes(f.mode) || typeof f.content !== 'string') {
      throw new Error('Invalid mark entry.');
    }
  }
  return data;
}

export function forget(loc) {
  load(loc);
  unlinkSync(loc.file);
}
