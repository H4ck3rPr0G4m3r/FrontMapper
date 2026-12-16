/**
 * Anonymous usage counts with GoatCounter: one page view per visit plus a few "used it" events.
 * No cookies, nothing about the maps, and nothing at all in dev or on localhost (so tests and
 * `vite preview` never load the script). An ad blocker or no connection just means no count.
 */

const ENDPOINT = 'https://h4ck3rpr0g4m3r.goatcounter.com/count';
const SCRIPT = 'https://gc.zgo.at/count.js';

const EVENTS = {
  'opened-editor': 'Opened a map in the editor',
  'converted-earth': 'Converted a map from Earth',
  'exported-map': 'Exported a map',
  'exported-openfront': 'Exported a map for OpenFront custom maps',
} as const;
export type UsageEvent = keyof typeof EVENTS;

type GoatCounter = { count?: (vars: { path: string; title?: string; event?: boolean }) => void };
declare global {
  interface Window {
    goatcounter?: GoatCounter;
  }
}

let enabled = false;
const pending: UsageEvent[] = [];

function isLocal(host: string) {
  return host === 'localhost' || host === '[::1]' || /^(127\.|0\.0\.0\.0$)/.test(host);
}

export function startUsageCount() {
  if (!import.meta.env.PROD || isLocal(location.hostname)) return;
  enabled = true;
  const s = document.createElement('script');
  s.async = true;
  s.src = SCRIPT;
  s.dataset.goatcounter = ENDPOINT;
  s.onload = () => pending.splice(0).forEach(send);
  s.onerror = () => (enabled = false);
  document.head.append(s);
}

/** Count that someone used a feature. Safe to call anywhere; a no-op when counting is off. */
export function countUse(event: UsageEvent) {
  if (!enabled) return;
  if (window.goatcounter?.count) send(event);
  else pending.push(event);
}

function send(event: UsageEvent) {
  try {
    window.goatcounter?.count?.({ path: event, title: EVENTS[event], event: true });
  } catch {
    // Counting must never break the app.
  }
}
