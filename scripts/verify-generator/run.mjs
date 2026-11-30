#!/usr/bin/env node
/**
 * Dev-only check that FrontMapper predicts exactly what OpenFront's map generator deletes.
 *
 *   npm run verify:generator                     5 fixture maps
 *   npm run verify:generator -- --zip map.zip    also an exported FrontMapper zip
 *
 * Needs git and npm. Works in .cache/ofio, a shallow OpenFrontIO checkout that this script owns
 * and resets, and runs its own `npm run gen-maps` tool (scripts/gen-maps, TypeScript since
 * OpenFrontIO#6564; the rules live in packages/engine-lib/src/mapgen).
 */
import { createHash } from 'node:crypto';
import { execFileSync, execSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { unzipSync } from 'fflate';
import { runnerImport } from 'vite';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const cache = join(root, '.cache');
const ofio = join(cache, 'ofio');
const gen = join(ofio, 'map-generator');

function checkout() {
  mkdirSync(cache, { recursive: true });
  const git = (...a) => execFileSync('git', a, { stdio: 'inherit' });
  if (!existsSync(join(ofio, '.git'))) git('clone', '--depth', '1', 'https://github.com/openfrontio/OpenFrontIO.git', ofio);
  else {
    git('-C', ofio, 'fetch', '--depth', '1', 'origin', 'HEAD');
    git('-C', ofio, 'reset', '--hard', 'FETCH_HEAD');
  }
  git('-C', ofio, 'clean', '-fdq');
}

/**
 * OpenFront's own dependencies, which gen-maps runs on (tsx, its workspace packages, oxfmt).
 * Reinstalled only when its lockfile changes. Its .npmrc sets engine-strict to a narrow npm
 * range; the generator doesn't depend on the npm version, so that check is turned off here.
 */
function installDeps() {
  const lock = createHash('sha256').update(readFileSync(join(ofio, 'package-lock.json'))).digest('hex');
  const stamp = join(ofio, 'node_modules', '.fm-lock');
  if (existsSync(stamp) && readFileSync(stamp, 'utf8') === lock) return;
  console.log('Installing OpenFrontIO dependencies...');
  execSync('npm ci --ignore-scripts --no-audit --no-fund --engine-strict=false', { cwd: ofio, stdio: 'inherit' });
  writeFileSync(stamp, lock);
}

/** Maps from an exported zip: its folder plus the counts the Checks tab showed (frontmapper.json). */
function fromZip(path) {
  const zip = unzipSync(readFileSync(path));
  const manifest = JSON.parse(new TextDecoder().decode(zip['frontmapper.json']));
  const files = {};
  for (const [p, data] of Object.entries(zip)) if (p.startsWith(`${manifest.folder}/`)) files[p.slice(manifest.folder.length + 1)] = data;
  return { folder: manifest.folder, files, expected: manifest.removed, label: path };
}

const args = process.argv.slice(2);
const zips = args.flatMap((a, i) => (a === '--zip' && args[i + 1] ? [resolve(args[i + 1])] : []));

checkout();
installDeps();
const { module } = await runnerImport(join(root, 'scripts/verify-generator/make-fixtures.ts'), { root, configFile: false, logLevel: 'error' });
const maps = [...(await module.buildFixtures()), ...zips.map(fromZip)];

const tsx = join(ofio, 'node_modules', 'tsx', 'dist', 'cli.mjs');
const rows = [];
for (const m of maps) {
  const dir = join(gen, 'assets', 'maps', m.folder);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  for (const [name, data] of Object.entries(m.files)) writeFileSync(join(dir, name), data);
  const t0 = Date.now();
  const r = spawnSync(process.execPath, [tsx, 'scripts/gen-maps/main.ts', `--maps=${m.folder}`, '--workers=1'], { cwd: ofio, encoding: 'utf8', maxBuffer: 1 << 28 });
  const out = `${r.stdout}\n${r.stderr}`;
  // "Removed 47 islands smaller than 30 tiles"; map4x logs "islands from map4x", which this skips.
  const islands = /Removed (\d+) islands smaller than/.exec(out)?.[1];
  const lakes = /Removed (\d+) lakes smaller than/.exec(out)?.[1];
  const got = { islands: islands === undefined ? NaN : +islands, lakes: lakes === undefined ? NaN : +lakes };
  const ok = r.status === 0 && got.islands === m.expected.islands && got.lakes === m.expected.lakes;
  if (r.status !== 0 || islands === undefined || lakes === undefined) console.error(out.split('\n').slice(-20).join('\n'));
  rows.push({ map: m.folder, ok, ms: Date.now() - t0, expected: m.expected, got, status: r.status });
}
// gen-maps also rewrites resources/, Maps.gen.ts and en.json; put the checkout back.
execFileSync('git', ['-C', ofio, 'clean', '-fdq'], { stdio: 'inherit' });
execFileSync('git', ['-C', ofio, 'checkout', '--', '.'], { stdio: 'inherit' });

const pad = (s, n) => String(s).padEnd(n);
console.log(`\n${pad('Map', 28)}${pad('Islands (FM / OF)', 20)}${pad('Lakes (FM / OF)', 20)}Result`);
for (const r of rows)
  console.log(`${pad(r.map, 28)}${pad(`${r.expected.islands} / ${r.got.islands}`, 20)}${pad(`${r.expected.lakes} / ${r.got.lakes}`, 20)}${r.ok ? 'match' : r.status ? `generator failed (${r.status})` : 'MISMATCH'}`);
const bad = rows.filter((r) => !r.ok).length;
console.log(bad ? `\n${bad} of ${rows.length} maps differ.` : `\nAll ${rows.length} maps match OpenFront's generator.`);
process.exit(bad ? 1 : 0);
