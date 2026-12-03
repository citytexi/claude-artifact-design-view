#!/usr/bin/env node
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { buildDesign } from './build.js';
import { formatJson, formatText, type Diagnostic } from './diagnostics.js';
import { validateDesign } from './validate.js';

const USAGE = `Usage:
  design-view validate <design-dir> [--json]
  design-view build <design-dir> [--out <dir>] [--json]`;

class UsageError extends Error {}

function parse(argv: string[]) {
  try {
    return parseArgs({
      args: argv,
      allowPositionals: true,
      options: { out: { type: 'string' }, json: { type: 'boolean' } },
    });
  } catch (e) {
    throw new UsageError(e instanceof Error ? e.message : String(e));
  }
}

/** Prints diagnostics (JSON on stdout, or text on stderr) and returns the exit code. */
function report(diagnostics: Diagnostic[], json: boolean): number {
  if (json) process.stdout.write(`${formatJson(diagnostics)}\n`);
  else if (diagnostics.length > 0) process.stderr.write(`${formatText(diagnostics)}\n`);
  return diagnostics.length > 0 ? 1 : 0;
}

function main(argv: string[]): number {
  const { values, positionals } = parse(argv);
  const [command, dir, ...extra] = positionals;
  if (command !== 'validate' && command !== 'build') throw new UsageError(`unknown or missing command`);
  if (dir === undefined) throw new UsageError('missing <design-dir>');
  if (extra.length > 0) throw new UsageError(`unexpected argument: ${extra[0]}`);
  const json = values.json === true;

  if (command === 'validate') {
    if (values.out !== undefined) throw new UsageError('--out is only valid for build');
    const code = report(validateDesign(dir).diagnostics, json);
    if (code === 0 && !json) process.stdout.write('OK\n');
    return code;
  }

  const outDir = resolve(process.cwd(), values.out ?? 'dist');
  const { diagnostics, payload } = buildDesign(dir, { outDir });
  const code = report(diagnostics, json);
  if (code === 0 && !json && payload) {
    process.stdout.write(`Built ${resolve(outDir, 'index.html')} (dataVersion ${payload.dataVersion})\n`);
  }
  return code;
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (e) {
  if (e instanceof UsageError) {
    process.stderr.write(`error: ${e.message}\n${USAGE}\n`);
  } else {
    const msg = e instanceof Error ? e.message : String(e);
    process.stderr.write(`error: ${msg.split('\n')[0]}\n`);
  }
  process.exitCode = 2;
}
