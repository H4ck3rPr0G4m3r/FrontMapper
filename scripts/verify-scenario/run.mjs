#!/usr/bin/env node
/**
 * Dev-only check that OpenFront's scenario editor imports FrontMapper's "Play on OpenFront"
 * export (scenario.json) as a map it can publish.
 *
 *   npm run verify:scenario                                5 fixture maps
 *   npm run verify:scenario -- --file map.scenario.json   also an exported file
 *
 * Needs git and npm. Uses the same .cache/ofio checkout as verify:generator and runs OpenFront's
 * own ScenarioDocumentSchema (src/client/scenario/ScenarioDocument.ts) on each file.
 */
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { runnerImport } from 'vite';
import { checkout, installDeps, ofio, resetCheckout, root, tsx } from '../ofio.mjs';

const args = process.argv.slice(2);
const files = args.flatMap((a, i) => (a === '--file' && args[i + 1] ? [resolve(args[i + 1])] : []));

checkout();
installDeps();
const { module } = await runnerImport(join(root, 'scripts/verify-scenario/make-scenarios.ts'), { root, configFile: false, logLevel: 'error' });
const fixtures = module.buildScenarioFixtures();

const dir = join(ofio, '.fm-scenarios');
mkdirSync(dir, { recursive: true });
const expected = new Map();
for (const f of fixtures) {
  writeFileSync(join(dir, f.file), f.bytes);
  expected.set(f.file, f);
}
for (const path of files) copyFileSync(path, join(dir, basename(path)));
copyFileSync(join(root, 'scripts/verify-scenario/parse.ts'), join(ofio, '.fm-parse.ts'));

const r = spawnSync(process.execPath, [tsx, '.fm-parse.ts', dir], { cwd: ofio, encoding: 'utf8', maxBuffer: 1 << 28 });
resetCheckout();
if (r.status !== 0) {
  console.error(`${r.stdout}\n${r.stderr}`.trim().split('\n').slice(-30).join('\n'));
  console.error('\nOpenFront\'s parser did not run.');
  process.exit(1);
}

const rows = r.stdout.trim().split('\n').filter((l) => l.startsWith('{')).map((l) => JSON.parse(l));
let bad = 0;
const pad = (s, n) => String(s).padEnd(n);
console.log(`\n${pad('File', 34)}${pad('Name in OpenFront', 26)}${pad('Size', 14)}${pad('Spawns', 10)}Result`);
for (const row of rows) {
  const fx = expected.get(row.file);
  let result = 'imports';
  if (!row.parsed) result = `REFUSED: ${String(row.error).replace(/\s+/g, ' ').slice(0, 240)}`;
  else if (!row.mapName) result = 'NAME CAN\'T BE A MAP\'S';
  else if (fx && (row.nations !== fx.nations || row.withoutSpawn !== fx.unplaced)) result = `NATIONS DIFFER (${fx.nations - fx.unplaced} spawns expected)`;
  if (result !== 'imports') bad++;
  const spawns = row.parsed ? `${row.nations - row.withoutSpawn}/${row.nations}` : '-';
  console.log(`${pad(row.file, 34)}${pad(row.name ?? '-', 26)}${pad(row.size ?? '-', 14)}${pad(spawns, 10)}${result}`);
}
if (rows.length !== fixtures.length + files.length) {
  console.error(`\nExpected ${fixtures.length + files.length} results, got ${rows.length}.`);
  bad++;
}
console.log(bad ? `\n${bad} file(s) would not import as a map.` : `\nAll ${rows.length} files import into OpenFront's scenario editor.`);
process.exit(bad ? 1 : 0);
