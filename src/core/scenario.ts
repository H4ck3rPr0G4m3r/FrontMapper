/**
 * OpenFront custom maps: a scenario document (format 2) that OpenFront's in-game scenario editor
 * imports under New scenario > Advanced > Import a scenario file, and then publishes as a map.
 * The schema is OpenFrontIO's src/client/scenario/ScenarioDocument.ts (StoredDocumentSchema);
 * the map name rule is MapManifestSchema's (packages/engine-api/src/game/MapManifest.ts).
 */
import type { SourceId } from './credits';
import { simulateExport } from './generator';
import { LAND, VOID, type MapGrid } from './grid';
import { deriveIds, type MapMeta } from './info';
import type { Nation } from './nations';

export const SCENARIO_FORMAT = 2;
/** Each side of an OpenFront custom map is a multiple of 4 from 100 to 5000. */
export const SCENARIO_MIN_SIDE = 100;
export const SCENARIO_MAX_SIDE = 5000;
/** GameConfig's limit on nations. */
export const SCENARIO_MAX_NATIONS = 400;
const NAME_MAX = 64;
const DESCRIPTION_MAX = 1000;

/** Authored terrain bytes: 0 water, 0x80 | elevation (0-30) land, 0x9f impassable. */
export const SC_WATER = 0;
export const SC_IMPASSABLE = 0x9f;
const LAND_BIT = 0x80;

export interface ScenarioInput {
  grid: MapGrid;
  meta: MapMeta;
  nations: Nation[];
  sources: SourceId[];
}

export interface ScenarioResult {
  /** The scenario.json bytes (UTF-8). */
  bytes: Uint8Array;
  /** The map's name in OpenFront. */
  name: string;
  /** Nations exported without a spawn, because their spot is not land after export. */
  unplaced: string[];
  width: number;
  height: number;
}

/** What stops the map from being an OpenFront custom map as it is; empty when it can be one. */
export function scenarioProblems(width: number, height: number, nationCount: number, name: string): string[] {
  const out: string[] = [];
  if (!name.trim()) out.push('Give the map a name on the Info tab.');
  // The generator crops to multiples of 4 first, so that is the size OpenFront gets.
  const w = width - (width % 4), h = height - (height % 4);
  if (w > SCENARIO_MAX_SIDE || h > SCENARIO_MAX_SIDE)
    out.push(`OpenFront custom maps are at most ${SCENARIO_MAX_SIDE} px a side, and this one is ${w} × ${h}. Resize or crop it on the Info tab.`);
  if (w < SCENARIO_MIN_SIDE || h < SCENARIO_MIN_SIDE)
    out.push(`OpenFront custom maps are at least ${SCENARIO_MIN_SIDE} px a side, and this one is ${w} × ${h}. Resize it on the Info tab.`);
  if (nationCount > SCENARIO_MAX_NATIONS)
    out.push(`OpenFront custom maps hold up to ${SCENARIO_MAX_NATIONS} nations, and this one has ${nationCount}. Remove some on the Nations tab.`);
  return out;
}

/** Build the scenario.json OpenFront's editor imports. Throws with the first problem if it can't be one. */
export function buildScenario(p: ScenarioInput): ScenarioResult {
  const problems = scenarioProblems(p.grid.width, p.grid.height, p.nations.length, p.meta.name);
  if (problems.length) throw new Error(problems[0]);
  // The terrain the generator would produce, so the map plays as the Checks tab and "After export" show it.
  const g = simulateExport(p.grid).grid;
  const { width, height } = g;
  const size = width * height;
  const tiles = new Uint8Array(size);
  for (let i = 0; i < size; i++) {
    const t = g.terrain[i];
    tiles[i] = t === LAND ? LAND_BIT | Math.min(30, g.mag[i]) : t === VOID ? SC_IMPASSABLE : SC_WATER;
  }

  const name = deriveIds(p.meta.name).canonicalName;
  const unplaced: string[] = [];
  const ids = new Set<string>();
  const mapNations = p.nations.map((n, i) => {
    const label = (n.name.trim() || `Nation ${i + 1}`).slice(0, NAME_MAX);
    const inside = n.x >= 0 && n.y >= 0 && n.x < width && n.y < height;
    const tile = inside ? n.y * width + n.x : -1;
    const spawn = tile >= 0 && g.terrain[tile] === LAND ? tile : null;
    if (spawn === null) unplaced.push(label);
    return { id: nationId(n.id, ids), name: label, flag: flagName(n.flag), spawn };
  });

  const doc = {
    format: SCENARIO_FORMAT,
    meta: { name, description: description(p.meta, p.sources) },
    terrain: { width, height, tiles: toBase64(tiles) },
    nations: [],
    mapNations,
    ownership: [0, size],
    structures: [],
    config: {
      difficulty: 'Medium',
      donateGold: false,
      donateTroops: false,
      infiniteGold: false,
      infiniteTroops: false,
      instantBuild: false,
    },
  };
  return { bytes: new TextEncoder().encode(JSON.stringify(doc)), name, unplaced, width, height };
}

/** OpenFront's flag rule: a file name in resources/flags/ without `.svg`, or null. */
function flagName(flag: string): string | null {
  const f = flag.trim();
  return f && f.length <= NAME_MAX && !/[/\\]/.test(f) ? f : null;
}

const ID_ALPHABET = '123456789abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ';

/** An 8-character id (OpenFront's /^[A-Za-z0-9]{8,10}$/), the same for a nation on every export. */
function nationId(key: string, taken: Set<string>): string {
  for (let salt = 0; ; salt++) {
    let h1 = 0x811c9dc5, h2 = 0x01000193 ^ salt;
    for (const ch of `${key}#${salt}`) {
      const c = ch.codePointAt(0)!;
      h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
      h2 = Math.imul(h2 ^ c, 0x5bd1e995) >>> 0;
    }
    let id = '';
    for (let k = 0; k < 8; k++) {
      const h = k < 4 ? h1 : h2;
      id += ID_ALPHABET[(h >>> ((k % 4) * 8)) % ID_ALPHABET.length];
    }
    if (!taken.has(id)) {
      taken.add(id);
      return id;
    }
  }
}

const CREDIT: Record<SourceId, string> = {
  osm: '© OpenStreetMap contributors (ODbL)',
  'terrain-tiles': 'elevation from Terrain Tiles (Mapzen/Tilezen)',
  geoboundaries: 'borders from geoBoundaries (CC BY 4.0)',
  geonames: 'cities from GeoNames (CC BY 4.0)',
  'natural-earth': 'Natural Earth',
};

/** The user's description, then the data credits the sources need, within OpenFront's 1000 characters. */
function description(meta: MapMeta, sources: SourceId[]): string {
  const credits = sources.length ? `Map data: ${sources.map((s) => CREDIT[s]).join('; ')}.` : '';
  const own = (meta.description ?? '').trim();
  const room = DESCRIPTION_MAX - (credits ? credits.length + 2 : 0);
  const text = own.length > room ? own.slice(0, Math.max(0, room - 1)).trimEnd() + '…' : own;
  return [text, credits].filter(Boolean).join('\n\n');
}

/** Standard base64, in chunks so a 25M-tile map doesn't overflow the call stack. */
function toBase64(bytes: Uint8Array): string {
  const parts: string[] = [];
  const CHUNK = 0x6000; // a multiple of 3, so chunks join without padding in between
  for (let i = 0; i < bytes.length; i += CHUNK) parts.push(btoa(String.fromCharCode(...bytes.subarray(i, i + CHUNK))));
  return parts.join('');
}
