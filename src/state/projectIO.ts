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
import { countUse } from './usage';

export const TOOL_VERSION: string = pkg.version;

export type ExportKind = 'scenario' | 'zip';
export type ExportState =
  | { phase: 'idle' }
  | { phase: 'waiting'; kind: ExportKind }
  | { phase: 'exporting'; kind: ExportKind }
  | { phase: 'error'; message: string }
  /** scenario.json downloaded: show how to publish and host it in OpenFront. */
  | { phase: 'hosted'; file: string; name: string; unplaced: string[] };
export const exportState = signal<ExportState>({ phase: 'idle' });

/** scenario.json name for a map: `<folder>.scenario.json`. */
export function scenarioFileName(name: string): string {
  return `${deriveIds(name).folder || 'map'}.scenario.json`;
}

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

/**
 * Wait for pending segment jobs, then build the export in a worker and download it:
 * `zip` is the generator files for a pull request, `scenario` the scenario.json OpenFront's editor imports.
 */
export async function exportMap(controller: EditorController | null, kind: ExportKind = 'zip') {
  const p = project.value;
  const phase = exportState.value.phase;
  if (!p || phase === 'waiting' || phase === 'exporting') return;
  controller?.placeFloat();
  exportState.value = { phase: 'waiting', kind };
  await controller?.renderer?.scheduler?.whenIdle();
  while (busy.value) await new Promise((r) => setTimeout(r, 50));
  exportState.value = { phase: 'exporting', kind };
  const worker = new Worker(new URL('../workers/export.worker.ts', import.meta.url), { type: 'module' });
  const req: ExportRequest = {
    type: kind,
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
    if (kind === 'scenario') {
      const file = scenarioFileName(meta.value.name);
      download(res.bytes, file, 'application/json');
      countUse('exported-openfront');
      exportState.value = { phase: 'hosted', file, name: res.name, unplaced: res.unplaced };
    } else {
      download(res.bytes, `${deriveIds(meta.value.name).folder}.zip`, 'application/zip');
      countUse('exported-map');
      exportState.value = { phase: 'idle' };
    }
  } catch (err) {
    exportState.value = { phase: 'error', message: err instanceof Error ? err.message : String(err) };
  } finally {
    worker.terminate();
  }
}
