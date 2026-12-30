#!/usr/bin/env node
import { writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { location, start, forget } from '../src/snapshot.mjs';
import { compare } from '../src/compare.mjs';
import { renderReport } from '../src/report.mjs';

const help = `SinceMark · review working tree changes since a local mark

  sincemark start [name]                 Capture current files, including local edits
  sincemark status [name] [--json]       List changed paths and line counts
  sincemark diff [name] [--output FILE]  Print or save a Git binary-capable patch
  sincemark report [name] --output FILE  Write a new standalone HTML report
  sincemark forget [name]                Delete just the named mark

Default name: default. All editors count. Snapshots are local, not encrypted.
Use a trusted Git working tree. Review exclusions and sensitive files before sharing.`;

function main() {
  const { positionals, values } = parseArgs({ allowPositionals: true, options: {
    help: { type: 'boolean', short: 'h' }, json: { type: 'boolean' }, output: { type: 'string' }
  } });
  const [command, name = 'default'] = positionals;
  if (values.help || !process.argv.slice(2).length) return console.log(help);
  if (!['start', 'forget', 'status', 'diff', 'report'].includes(command) ||
      positionals.length > 2 || (values.json && command !== 'status') ||
      (command === 'report' && !values.output) ||
      (values.output !== undefined && (!values.output || !['diff', 'report'].includes(command)))) {
    throw new Error('Invalid command or options. See sincemark --help.');
  }
  const loc = location(name);
  if (command === 'start') {
    const mark = start(loc);
    return console.log('Saved ' + name + ' · ' + mark.files.length + ' files · ' + mark.omitted.length + ' skipped.');
  }
  if (command === 'forget') {
    forget(loc);
    return console.log('Forgot ' + name + '. Working files unchanged.');
  }

  const result = compare(loc, command);
  if (command === 'diff') {
    if (result.skipped) console.error('Skipped ' + result.skipped + ' paths.');
    if (values.output) {
      writeFileSync(values.output, result.patch, { flag: 'wx', mode: 0o600 });
      return console.log('Created ' + JSON.stringify(values.output));
    }
    return process.stdout.write(result.patch);
  }
  if (command === 'report') {
    const lines = result.files.reduce((n, f) => n + f.diff.split('\n').length, 0);
    if (lines > 50000) throw new Error('Too many lines for HTML. Use status or diff.');
    writeFileSync(values.output, renderReport(result), { flag: 'wx', mode: 0o600 });
    return console.log('Created ' + JSON.stringify(values.output));
  }
  const { files, startedAt, skipped } = result;
  if (values.json) return console.log(JSON.stringify({ name, startedAt, skipped, files }));
  console.log(name + ' · ' + startedAt + ' · ' + files.length + ' changed · ' + skipped + ' skipped');
  for (const file of files) {
    const counts = file.binary ? 'binary' : '+' + file.additions + ' -' + file.deletions;
    console.log(file.status.padEnd(9), counts.padEnd(12), JSON.stringify(file.path));
  }
}

try {
  main();
} catch (error) {
  console.error('sincemark: ' + error.message.replace(/[\x00-\x1f\x7f]/g, ' '));
  process.exitCode = 1;
}
