import { signal } from '@preact/signals';
import { deriveIds } from '../core/info';
import { saveProject, type ProjectState } from '../core/project';
import { download } from '../ui/download';
import type { ExportRequest, ExportResponse } from '../workers/export.worker';
import pkg from '../../package.json';
import type { EditorController } from './controller';
import { acceptedChecks } from './checks';
import { busy, meta, nations, project, sources } from './store';
import { exportSources } from './earthNationOps';
import { openTeamStats, toHandoffMap } from './teamstats';

export const TOOL_VERSION: string = pkg.version;

export type ExportState = { phase: 'idle' } | { phase: 'waiting' } | { phase: 'exporting' } | { phase: 'error'; message: string };
export const exportState = signal<ExportState>({ phase: 'idle' });

/** Snapshot of everything a project file or autosave needs. */
export function currentProjectState(controller: EditorController | null): ProjectState | null {
  const p = project.value;
  if (!p) return null;
  const cam = controller?.renderer?.camera;
  return {
    id: p.id,
    grid: p.grid,
    meta: meta.value,
    nations: nations.value,
    earth: p.earth,
    georef: p.georef,
    camera: cam ? { ...cam } : p.camera,
    accepted: acceptedChecks.value,
  };
}

export function saveProjectFile(controller: EditorController | null) {
  controller?.placeFloat();
  const s = currentProjectState(controller);
  if (!s) return;
  download(saveProject(s), `${deriveIds(s.meta.name).folder || 'map'}.frontmap`);
}

type Built = Exclude<ExportResponse, { type: 'error' }>;

/** Wait for pending segment jobs, then build the export in a worker. */
async function buildInWorker(controller: EditorController | null, output: ExportRequest['output'], onBuilding: () => void): Promise<Built> {
  const p = project.value!;
  controller?.placeFloat();
  await controller?.renderer?.scheduler?.whenIdle();
  while (busy.value) await new Promise((r) => setTimeout(r, 50));
  onBuilding();
  const worker = new Worker(new URL('../workers/export.worker.ts', import.meta.url), { type: 'module' });
  const req: ExportRequest = {
    type: 'export',
    output,
    grid: { width: p.grid.width, height: p.grid.height, terrain: p.grid.terrain.slice(), mag: p.grid.mag.slice() },
    meta: meta.value,
    nations: nations.value,
    sources: exportSources(p, nations.value, sources.value),
    toolVersion: TOOL_VERSION,
  };
  try {
    const res = await new Promise<ExportResponse>((resolve, reject) => {
      worker.onmessage = (e: MessageEvent<ExportResponse>) => resolve(e.data);
      worker.onerror = (e) => reject(new Error(e.message || 'Export failed.'));
      worker.postMessage(req, [req.grid.terrain.buffer, req.grid.mag.buffer]);
    });
    if (res.type === 'error') throw new Error(res.message);
    return res;
  } finally {
    worker.terminate();
  }
}

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** True while Export or Play on TeamStats is running (they share the export worker). */
export const exportRunning = () =>
  exportState.value.phase === 'waiting' ||
  exportState.value.phase === 'exporting' ||
  playState.value.phase === 'preparing' ||
  playState.value.phase === 'sending';

/** Build the zip and download it. */
export async function exportMap(controller: EditorController | null) {
  if (!project.value || exportRunning()) return;
  exportState.value = { phase: 'waiting' };
  try {
    const res = await buildInWorker(controller, 'zip', () => (exportState.value = { phase: 'exporting' }));
    if (res.type !== 'done') throw new Error('Export failed.');
    download(res.zip, `${deriveIds(meta.value.name).folder}.zip`, 'application/zip');
    exportState.value = { phase: 'idle' };
  } catch (err) {
    exportState.value = { phase: 'error', message: message(err) };
  }
}

export type PlayState =
  | { phase: 'idle' }
  | { phase: 'preparing' }
  | { phase: 'sending' }
  | { phase: 'sent' }
  | { phase: 'error'; message: string };
export const playState = signal<PlayState>({ phase: 'idle' });
let sentTimer: ReturnType<typeof setTimeout> | undefined;

/**
 * Open TeamStats and send it the map. Must be called synchronously from a click handler:
 * the tab is opened before the first await so the browser does not block it.
 */
export async function playOnTeamStats(controller: EditorController | null) {
  if (!project.value || exportRunning()) return;
  clearTimeout(sentTimer);
  exportState.value = { phase: 'idle' };
  const handoff = openTeamStats();
  if (!handoff) {
    playState.value = { phase: 'error', message: 'Your browser blocked the TeamStats tab. Allow pop-ups for this site, then try again.' };
    return;
  }
  playState.value = { phase: 'preparing' };
  try {
    const res = await buildInWorker(controller, 'parts', () => {});
    if (res.type !== 'parts') throw new Error('Export failed.');
    playState.value = { phase: 'sending' };
    await handoff.send(toHandoffMap(res.parts));
    playState.value = { phase: 'sent' };
    sentTimer = setTimeout(() => {
      if (playState.value.phase === 'sent') playState.value = { phase: 'idle' };
    }, 8000);
  } catch (err) {
    handoff.abandon();
    playState.value = { phase: 'error', message: message(err) };
  } finally {
    handoff.dispose();
  }
}
