/// <reference lib="webworker" />
import { buildExportZip, type ExportInput } from '../core/exportZip';
import { buildScenario } from '../core/scenario';

/** `zip`: the generator files for a pull request. `scenario`: scenario.json for OpenFront's editor. */
export type ExportRequest = { type: 'zip' | 'scenario' } & ExportInput;
export type ExportResponse =
  | { type: 'done'; bytes: Uint8Array; unplaced: string[]; name: string }
  | { type: 'error'; message: string };

self.onmessage = async (e: MessageEvent<ExportRequest>) => {
  const post = (msg: ExportResponse, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(msg, transfer);
  try {
    if (e.data.type === 'scenario') {
      const r = buildScenario(e.data);
      post({ type: 'done', bytes: r.bytes, unplaced: r.unplaced, name: r.name }, [r.bytes.buffer as ArrayBuffer]);
    } else {
      const zip = await buildExportZip(e.data);
      post({ type: 'done', bytes: zip, unplaced: [], name: '' }, [zip.buffer as ArrayBuffer]);
    }
  } catch (err) {
    post({ type: 'error', message: err instanceof Error ? err.message : String(err) });
  }
};
