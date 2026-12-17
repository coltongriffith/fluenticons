#!/usr/bin/env node
// Offline analytics scorecard. No network, no dependencies.
import { parseArgs } from 'node:util';
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { loadWindow, checkComparison, ScorecardError } from './load.mjs';
import { buildReport } from './metrics.mjs';
import { renderMd } from './render.mjs';

export function run(argv) {
  const { values: v } = parseArgs({ args: argv, options: {
    current: { type: 'string' }, previous: { type: 'string' }, format: { type: 'string', default: 'md' }, out: { type: 'string' },
    window: { type: 'string' }, query: { type: 'string' }, page: { type: 'string' },
  } });
  if (!v.current || !v.previous) throw new ScorecardError('usage: scorecard.mjs --current <dir> --previous <dir> [--format md|json] [--out file] [--window 7|28] [--query q] [--page url]');
  if (!['md', 'json'].includes(v.format)) throw new ScorecardError('--format must be md or json');
  if (v.window && !['7', '28'].includes(v.window)) throw new ScorecardError('--window must be 7 or 28');
  const cur = loadWindow(v.current), prev = loadWindow(v.previous);
  checkComparison(cur, prev, v.window ? Number(v.window) : 0);
  const rep = buildReport(cur, prev, { query: v.query, page: v.page });
  const text = v.format === 'json' ? `${JSON.stringify(rep, null, 2)}\n` : renderMd(rep);
  if (v.out) writeFileSync(v.out, text);
  return text;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const text = run(process.argv.slice(2));
    if (!process.argv.includes('--out')) process.stdout.write(text);
  } catch (e) {
    process.stderr.write(`scorecard: error: ${e.message}\n`);
    process.exit(e instanceof ScorecardError || e.code === 'ERR_PARSE_ARGS_UNKNOWN_OPTION' ? 1 : 2);
  }
}
