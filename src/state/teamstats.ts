/**
 * "Play on TeamStats": hands the exported map to TeamStats' map page in a new tab.
 *
 * TeamStats' API only takes uploads from its own site (Discord login cookie, no CORS), so this
 * page never calls it. Instead it opens their page and passes the map over postMessage; their
 * page, logged in on its own origin, does the upload and starts the game.
 *
 * Protocol, version 1 (docs/teamstats-handoff.md is the full contract):
 *   TeamStats -> opener  { type: 'frontmapper:ready', version: 1 }
 *   FrontMapper -> tab   { type: 'frontmapper:map', version: 1, map: HandoffMap }   (targetOrigin = TeamStats)
 *   TeamStats -> opener  { type: 'frontmapper:received', version: 1 } | { type: 'frontmapper:error', message }
 */
import type { ExportParts } from '../core/exportZip';

export const TEAMSTATS_URL: string =
  (import.meta.env.VITE_TEAMSTATS_URL as string | undefined) || 'https://teamstats.pro/map-creator.html?from=frontmapper';
export const TEAMSTATS_ORIGIN = new URL(TEAMSTATS_URL).origin;
export const HANDOFF_VERSION = 1;

/** How long their page may take to load and say it is ready. */
export const READY_TIMEOUT_MS = 30_000;
/** How long their page may take to confirm it got the map. */
export const ACK_TIMEOUT_MS = 15_000;

/** The map as sent. The PNGs are transferred, not copied. */
export interface HandoffMap {
  /** Name shown to players. */
  name: string;
  /** OpenFront folder name (lowercase, no spaces). */
  folder: string;
  /** OpenFront source image: the same image.png the export zip holds. */
  imagePng: ArrayBuffer;
  /** OpenFront info.json (name, nations with coordinates and flags). */
  info: object;
  /** frontmapper.json: size, land tiles, tool version, data sources. */
  manifest: Record<string, unknown>;
  /** Credits for the data the map was made from (Markdown). Show it with the map. */
  credits: string;
  /** How the map looks after OpenFront's generator runs, at most 1200 px wide. Usable as a thumbnail. */
  previewPng: ArrayBuffer;
}

type Incoming =
  | { type: 'frontmapper:ready'; version: number }
  | { type: 'frontmapper:received'; version: number }
  | { type: 'frontmapper:error'; message?: string };

export class HandoffError extends Error {}

export function toHandoffMap(parts: ExportParts): HandoffMap {
  return {
    name: parts.displayName,
    folder: parts.folder,
    imagePng: bufferOf(parts.imagePng),
    info: parts.info,
    manifest: parts.manifest,
    credits: parts.credits,
    previewPng: bufferOf(parts.previewPng),
  };
}

function bufferOf(u8: Uint8Array): ArrayBuffer {
  const b = u8.buffer as ArrayBuffer;
  return u8.byteOffset === 0 && u8.byteLength === b.byteLength ? b : b.slice(u8.byteOffset, u8.byteOffset + u8.byteLength);
}

/**
 * Open TeamStats in a new tab. Call it straight from the click handler, before any await,
 * or the browser treats it as an unrequested pop-up. Returns null when it was blocked anyway.
 */
export function openTeamStats(url = TEAMSTATS_URL): Handoff | null {
  const win = window.open(url, 'frontmapper-teamstats');
  return win ? new Handoff(win, new URL(url).origin) : null;
}

export class Handoff {
  private ready = false;
  private readyWaiters: Array<() => void> = [];
  private ack: ((msg: Incoming) => void) | null = null;
  private closedTimer: ReturnType<typeof setInterval>;
  private closedWaiters: Array<() => void> = [];
  private sent = false;

  constructor(
    private readonly win: Window,
    private readonly origin: string,
  ) {
    window.addEventListener('message', this.onMessage);
    // Noticing a closed tab needs polling: no event fires on the opener.
    this.closedTimer = setInterval(() => {
      if (this.win.closed) this.closedWaiters.splice(0).forEach((f) => f());
    }, 400);
  }

  private onMessage = (e: MessageEvent) => {
    if (e.source !== this.win || e.origin !== this.origin) return;
    const msg = e.data as Incoming | null;
    if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return;
    if (msg.type === 'frontmapper:ready') {
      this.ready = true;
      this.readyWaiters.splice(0).forEach((f) => f());
    } else if (msg.type === 'frontmapper:received' || msg.type === 'frontmapper:error') {
      this.ack?.(msg);
    }
  };

  /** Wait for their page, send the map, and wait for it to confirm. */
  async send(map: HandoffMap): Promise<void> {
    if (this.sent) throw new HandoffError('This map was already sent.');
    if (!this.ready) {
      await this.race(
        new Promise<void>((resolve) => this.readyWaiters.push(resolve)),
        READY_TIMEOUT_MS,
        "TeamStats didn't answer. Their page may not support FrontMapper yet; use Export to download the zip instead.",
      );
    }
    const reply = this.race(
      new Promise<Incoming>((resolve) => (this.ack = resolve)),
      ACK_TIMEOUT_MS,
      "TeamStats didn't confirm it got the map. Check the TeamStats tab, or use Export to download the zip.",
    );
    this.sent = true;
    this.win.postMessage({ type: 'frontmapper:map', version: HANDOFF_VERSION, map }, this.origin, [map.imagePng, map.previewPng]);
    const msg = await reply;
    if (msg.type === 'frontmapper:error') throw new HandoffError(`TeamStats couldn't open the map: ${msg.message || 'unknown error'}`);
  }

  private race<T>(p: Promise<T>, ms: number, timeoutMessage: string): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const t = setTimeout(() => reject(new HandoffError(timeoutMessage)), ms);
      this.closedWaiters.push(() => {
        clearTimeout(t);
        reject(new HandoffError('The TeamStats tab was closed before the map arrived.'));
      });
      p.then((v) => {
        clearTimeout(t);
        resolve(v);
      });
    });
  }

  /** Close the tab, if nothing was sent to it. */
  abandon() {
    if (!this.sent && !this.win.closed) this.win.close();
  }

  dispose() {
    window.removeEventListener('message', this.onMessage);
    clearInterval(this.closedTimer);
    this.readyWaiters = [];
    this.closedWaiters = [];
    this.ack = null;
  }
}
