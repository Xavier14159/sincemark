import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { renderReport } from '../src/report.mjs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test('marketplace, plugin and package agree on the bundled entry point', () => {
  const manifest = JSON.parse(read('.claude-plugin/plugin.json'));
  const catalog = JSON.parse(read('.claude-plugin/marketplace.json'));
  const pkg = JSON.parse(read('package.json'));
  assert.equal(catalog.plugins[0].name, manifest.name);
  assert.equal(catalog.plugins[0].source, './');
  assert.equal(manifest.name, pkg.name);
  assert.equal(manifest.version, pkg.version);
  assert.ok(read(pkg.bin.sincemark).startsWith('#!/usr/bin/env node'));
  for (const skill of ['start', 'review', 'forget']) {
    const body = read('skills/' + skill + '/SKILL.md');
    assert.ok(body.includes('name: ' + skill));
    assert.ok(body.includes('disable-model-invocation: true'));
    assert.ok(body.includes('${CLAUDE_PLUGIN_ROOT}/bin/sincemark.mjs'));
    for (const line of body.split('\n').filter(l => l.startsWith('node '))) {
      assert.ok(!line.includes('$ARGUMENTS'));
    }
  }
});

test('offline report signs only its own script and stylesheet, including empty reports', () => {
  const html = renderReport({ name: '</title><script>alert(1)</script>', startedAt: '2026-01-01T00:00:00Z', skipped: 0, files: [] });
  assert.match(html, /No changes found/);
  for (const tag of ['style', 'script']) {
    const sections = [...html.matchAll(new RegExp('<' + tag + '>([\\s\\S]*?)</' + tag + '>', 'g'))];
    assert.equal(sections.length, 1);
    const hash = createHash('sha256').update(sections[0][1]).digest('base64');
    assert.ok(html.includes(tag + "-src 'sha256-" + hash + "'"));
  }
});
