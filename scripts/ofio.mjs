/**
 * The shallow OpenFrontIO checkout the dev-only verify scripts run OpenFront's own code in:
 * .cache/ofio, owned and reset by these scripts.
 */
import { createHash } from 'node:crypto';
import { execFileSync, execSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const cache = join(root, '.cache');
export const ofio = join(cache, 'ofio');
export const tsx = join(ofio, 'node_modules', 'tsx', 'dist', 'cli.mjs');

/** Clone, or fetch and reset to, the latest OpenFrontIO. */
export function checkout() {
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
 * OpenFront's own dependencies (tsx, its workspace packages, zod...). Reinstalled only when its
 * lockfile changes. Its .npmrc sets engine-strict to a narrow npm range; nothing checked here
 * depends on the npm version, so that check is turned off.
 */
export function installDeps() {
  const lock = createHash('sha256').update(readFileSync(join(ofio, 'package-lock.json'))).digest('hex');
  const stamp = join(ofio, 'node_modules', '.fm-lock');
  if (existsSync(stamp) && readFileSync(stamp, 'utf8') === lock) return;
  console.log('Installing OpenFrontIO dependencies...');
  execSync('npm ci --ignore-scripts --no-audit --no-fund --engine-strict=false', { cwd: ofio, stdio: 'inherit' });
  writeFileSync(stamp, lock);
}

/** Put the checkout back after a script wrote into it. */
export function resetCheckout() {
  execFileSync('git', ['-C', ofio, 'clean', '-fdq'], { stdio: 'inherit' });
  execFileSync('git', ['-C', ofio, 'checkout', '--', '.'], { stdio: 'inherit' });
}
