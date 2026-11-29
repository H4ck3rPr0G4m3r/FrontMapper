/// <reference lib="webworker" />
import { buildExportParts, zipExportParts, type ExportInput, type ExportParts } from '../core/exportZip';

/** `zip` builds the download; `parts` returns the pieces unzipped (for Play on TeamStats). */
export type ExportRequest = { type: 'export'; output: 'zip' | 'parts' } & ExportInput;
export type ExportResponse =
  | { type: 'done'; zip: Uint8Array }
  | { type: 'parts'; parts: ExportParts }
  | { type: 'error'; message: string };

const post = (msg: ExportResponse, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(msg, transfer);

self.onmessage = (e: MessageEvent<ExportRequest>) => {
  try {
    const parts = buildExportParts(e.data);
    if (e.data.output === 'parts') {
      post({ type: 'parts', parts }, [parts.imagePng.buffer as ArrayBuffer, parts.previewPng.buffer as ArrayBuffer]);
    } else {
      const zip = zipExportParts(parts);
      post({ type: 'done', zip }, [zip.buffer as ArrayBuffer]);
    }
  } catch (err) {
    post({ type: 'error', message: err instanceof Error ? err.message : String(err) });
  }
};
