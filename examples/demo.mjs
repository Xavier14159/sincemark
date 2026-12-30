// Run in a disposable repository, with no API keys or Claude account.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const output = resolve(process.argv[2] || 'review.html');
const cli = fileURLToPath(new URL('../bin/sincemark.mjs', import.meta.url));
const cwd = mkdtempSync(join(tmpdir(), 'sincemark-demo-'));
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^GIT_/i.test(k)));
env.GIT_CONFIG_GLOBAL = join(cwd, 'no-global-config');
env.GIT_CONFIG_NOSYSTEM = '1';
const run = (program, ...args) => execFileSync(program, args, { cwd, env, stdio: 'inherit' });
const mark = (...args) => run(process.execPath, cli, ...args);
const write = (name, content) => writeFileSync(join(cwd, name), content + '\n');

try {
  run('git', 'init', '-q', '--template=');
  mkdirSync(join(cwd, 'src'));
  mkdirSync(join(cwd, 'test'));
  const old = 'export function total(items) {\n  return items.reduce((sum, item) => sum + item.price, 0)\n}';
  write('src/cart.js', old);
  write('src/legacy.js', 'export const DEFAULT_QUANTITY = 1');
  run('git', 'add', '.');
  // A manual change already in the working tree.
  const draft = '// Prices are integer cents.\n' + old;
  write('src/cart.js', draft);
  mark('start', 'cart-quantities');
  write('src/cart.js', draft.replace('item.price', 'item.price * (item.quantity ?? 1)'));
  write('test/cart.test.js', [
    "import assert from 'node:assert/strict'",
    "import { total } from '../src/cart.js'",
    '',
    "assert.equal(total([{ price: 400, quantity: 3 }]), 1200)",
    "assert.equal(total([{ price: 400 }]), 400)",
    "assert.equal(total([{ price: 400, quantity: 0 }]), 0)"
  ].join('\n'));
  rmSync(join(cwd, 'src/legacy.js'));
  mark('status', 'cart-quantities');
  mark('report', 'cart-quantities', '--output', output);
} finally {
  rmSync(cwd, { recursive: true, force: true, maxRetries: 3 });
}
