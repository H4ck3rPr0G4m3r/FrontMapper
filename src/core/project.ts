import { strFromU8, strToU8, unzipSync, zip, zipSync } from 'fflate';
import type { CustomRegion, ElevationCurve, FrameSize, SelOp } from '../earth/types';
import type { Georef } from '../earth/georef';
import { decodeImagePng } from './encode';
import { createGrid, cropToMultipleOf4, type MapGrid } from './grid';
import type { MapMeta } from './info';
import { newNationId, type Nation } from './nations';

export interface EarthSource {
  ops: SelOp[];
  frameSize: FrameSize;
  curve: ElevationCurve;
  /** Countries and provinces grouped into regions of the user's own. */
  regions?: CustomRegion[];
}

/** Removal warnings the user accepted on the Checks tab. */
export interface AcceptedChecks {
  islands: boolean;
  lakes: boolean;
}

export interface ProjectState {
  id: string;
  grid: MapGrid;
  meta: MapMeta;
  nations: Nation[];
  earth?: EarthSource;
  /** How an imported or hand-made map lines up with Earth (for the Earth nation tools). */
  georef?: Georef;
  camera?: { x: number; y: number; zoom: number };
  accepted?: AcceptedChecks;
}

const VERSION = 1;

/** The files of a `.frontmap`, copied out of the live state (safe to compress later). */
function projectFiles(s: ProjectState): Record<string, Uint8Array> {
  const n = s.grid.width * s.grid.height;
  const bin = new Uint8Array(n * 2);
  bin.set(s.grid.terrain, 0);
  bin.set(s.grid.mag, n);
  const json = {
    version: VERSION,
    id: s.id,
    width: s.grid.width,
    height: s.grid.height,
    meta: s.meta,
    nations: s.nations,
    earth: s.earth,
    georef: s.georef,
    camera: s.camera,
    accepted: s.accepted,
  };
  return { 'grid.bin': bin, 'project.json': strToU8(JSON.stringify(json)) };
}

/** `.frontmap` file: a zip of `grid.bin` (terrain bytes then magnitude bytes) and `project.json`. */
export function saveProject(s: ProjectState): Uint8Array {
  return zipSync(projectFiles(s), { level: 6 });
}

/**
 * Like saveProject, but takes the snapshot now and compresses off the main thread
 * (fflate uses workers), so autosaving a huge map doesn't freeze the editor.
 */
export function saveProjectAsync(s: ProjectState): () => Promise<Uint8Array> {
  const files = projectFiles(s);
  return () =>
    new Promise((resolve, reject) => zip(files, { level: 1 }, (err, data) => (err ? reject(err) : resolve(data))));
}

export function openProject(bytes: Uint8Array): ProjectState {
  const files = unzipSync(bytes);
  if (!files['project.json'] || !files['grid.bin']) throw new Error('Not a FrontMapper project file.');
  const json = JSON.parse(strFromU8(files['project.json']));
  if (json.version !== VERSION) throw new Error(`Unsupported project version ${json.version}.`);
  const { width, height } = json;
  const bin = files['grid.bin'];
  const n = width * height;
  if (bin.length !== n * 2) throw new Error('Project file is damaged (grid size mismatch).');
  const grid = createGrid(width, height);
  grid.terrain.set(bin.subarray(0, n));
  grid.mag.set(bin.subarray(n));
  return { id: json.id, grid, meta: json.meta, nations: json.nations ?? [], earth: json.earth, georef: json.georef, camera: json.camera, accepted: json.accepted };
}

/**
 * Open an existing OpenFront map (`image.png` + `info.json`). Nations without coordinates
 * (random spawns) are skipped because the editor places every nation explicitly.
 */
export function importOpenFrontMap(png: Uint8Array, infoJson: string, report?: { droppedNations: number }): ProjectState {
  const grid = cropToMultipleOf4(decodeImagePng(png));
  let info: any;
  try {
    info = JSON.parse(infoJson);
  } catch {
    throw new Error('info.json is not valid JSON.');
  }
  if (!info || typeof info !== 'object' || Array.isArray(info)) throw new Error('info.json is not a map description (expected an object).');
  const meta: MapMeta = {
    name: typeof (info.display_name ?? info.name) === 'string' ? info.display_name ?? info.name : 'Imported map',
    categories: Array.isArray(info.categories) ? info.categories : [],
  };
  if (info.author) meta.author = info.author;
  if (info.description) meta.description = info.description;
  if (info.themes) meta.themes = info.themes;
  if (info.location) meta.location = info.location;
  const raw: any[] = Array.isArray(info.nations) ? info.nations : [];
  const nations: Nation[] = [];
  let dropped = 0;
  for (const n of raw) {
    const c = n?.coordinates;
    if (c === undefined || c === null) continue; // random spawn: skipped by design, not counted
    const ok = Array.isArray(c) && Number.isFinite(c[0]) && Number.isFinite(c[1])
      && c[0] >= 0 && c[1] >= 0 && c[0] < grid.width && c[1] < grid.height;
    if (!ok) { dropped++; continue; }
    nations.push({ id: newNationId(), name: typeof n.name === 'string' ? n.name : `Nation ${nations.length + 1}`, x: Math.floor(c[0]), y: Math.floor(c[1]), flag: typeof n.flag === 'string' ? n.flag : '', source: 'custom' });
  }
  if (report) report.droppedNations = dropped;
  return { id: newNationId(), grid, meta, nations };
}
