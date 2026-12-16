import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { scenarioProblems } from '../../core/scenario';
import { infoErrors } from '../../state/mapOps';
import { exportMap, exportState, saveProjectFile } from '../../state/projectIO';
import { meta, nations, project } from '../../state/store';
import type { EditorController } from '../../state/controller';
import { sideTab } from './SidePanel';

/** Opens OpenFront's scenario editor; the flag shows it on the web as well as in the Steam app. */
export const OPENFRONT_EDITOR_URL = 'https://openfront.io/?scenario-editor=1#modal=scenario-editor';

export function ExportActions({ controller, onEarth }: { controller: EditorController; onEarth?: () => void }) {
  const st = exportState.value;
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const busy = st.phase === 'waiting' || st.phase === 'exporting';
  const label = st.phase === 'waiting' ? 'Finishing edits…' : st.phase === 'exporting' ? 'Exporting…' : 'Export';

  // Layout effect: the listeners are there before the menu shows, so an early Escape still closes it.
  useLayoutEffect(() => {
    if (!open) return;
    root.current?.querySelector<HTMLButtonElement>('.exp-opt:not(:disabled)')?.focus();
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      setOpen(false);
      trigger.current?.focus();
    };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [open]);

  const p = project.value;
  const ofProblems = p ? scenarioProblems(p.grid.width, p.grid.height, nations.value.length, meta.value.name) : [];
  const zipErrors = infoErrors.value;

  const exportScenario = () => {
    setOpen(false);
    exportMap(controller, 'scenario');
  };
  const exportZip = () => {
    setOpen(false);
    if (zipErrors.length) {
      sideTab.value = 'info';
      exportState.value = { phase: 'error', message: `Fix the map info first: ${zipErrors[0]}` };
      return;
    }
    exportMap(controller, 'zip');
  };

  return (
    <div class="export-actions" ref={root}>
      {onEarth && (
        <button class="btn" onClick={onEarth} title="Change the selection or frame on Earth and convert again">
          <i aria-hidden="true" class="ph ph-globe-hemisphere-east" />
          <span class="btn-label">Earth</span>
        </button>
      )}
      <button class="btn" onClick={() => saveProjectFile(controller)} title="Download a .frontmap project file">
        <i aria-hidden="true" class="ph ph-floppy-disk" />
        <span class="btn-label">Save</span>
      </button>
      <button
        ref={trigger}
        class="btn primary"
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={busy}
        onClick={() => {
          if (st.phase === 'error' || st.phase === 'hosted') exportState.value = { phase: 'idle' };
          setOpen(!open);
        }}
      >
        <i aria-hidden="true" class="ph ph-export" />
        {label}
        <i aria-hidden="true" class={`ph-bold ph-caret-down exp-caret${open ? ' up' : ''}`} />
      </button>

      {open && (
        <div class="exp-menu" role="menu" aria-label="Export" onKeyDown={moveFocus}>
          <button class="exp-opt" role="menuitem" disabled={ofProblems.length > 0} onClick={exportScenario}>
            <i aria-hidden="true" class="ph ph-play-circle" />
            <span class="exp-opt-text">
              <span class="exp-opt-title">
                Play on OpenFront <span class="exp-tag">Custom map</span>
              </span>
              <span class="exp-opt-sub">A scenario.json for OpenFront's scenario editor. Publish it, then play it solo or host it in a lobby.</span>
              {ofProblems.length > 0 && <span class="exp-opt-err">{ofProblems[0]}</span>}
            </span>
          </button>
          <button class="exp-opt" role="menuitem" onClick={exportZip}>
            <i aria-hidden="true" class="ph ph-git-pull-request" />
            <span class="exp-opt-text">
              <span class="exp-opt-title">Generator files</span>
              <span class="exp-opt-sub">image.png and info.json in a zip, to add the map to OpenFront's own map list by pull request.</span>
            </span>
          </button>
        </div>
      )}

      {st.phase === 'error' && (
        <div class="export-error" role="alert">
          <i aria-hidden="true" class="ph-bold ph-warning" />
          <span>{st.message}</span>
          <button class="icon-btn sm" aria-label="Dismiss" onClick={() => (exportState.value = { phase: 'idle' })}>
            <i aria-hidden="true" class="ph ph-x" />
          </button>
        </div>
      )}

      {st.phase === 'hosted' && <HostSteps file={st.file} name={st.name} unplaced={st.unplaced} onClose={() => (exportState.value = { phase: 'idle' })} />}
    </div>
  );
}

/** Arrow keys move between the menu's enabled items. */
function moveFocus(e: KeyboardEvent) {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  e.preventDefault();
  const items = [...(e.currentTarget as HTMLElement).querySelectorAll<HTMLButtonElement>('.exp-opt:not(:disabled)')];
  const at = items.indexOf(document.activeElement as HTMLButtonElement);
  items[(at + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
}

/** After a scenario.json download: the four steps to publish and play it in OpenFront. */
function HostSteps({ file, name, unplaced, onClose }: { file: string; name: string; unplaced: string[]; onClose: () => void }) {
  const shown = unplaced.slice(0, 3);
  const more = unplaced.length - shown.length;
  return (
    <section class="host-steps" role="status" aria-label="Next steps in OpenFront">
      <header>
        <i aria-hidden="true" class="ph-bold ph-check-circle" />
        <span>
          Downloaded <span class="mono">{file}</span>
        </span>
        <button class="icon-btn sm" aria-label="Close" onClick={onClose}>
          <i aria-hidden="true" class="ph ph-x" />
        </button>
      </header>
      <ol>
        <li>
          <div>
            Open OpenFront's scenario editor.
            <small>It comes with the Scenario Editor DLC (OpenFront Deluxe on Steam).</small>
          </div>
        </li>
        <li>
          <div>
            Under <b>Advanced</b>, choose <b>Import a scenario file</b> and pick <span class="mono">{file}</span>.
          </div>
        </li>
        <li>
          <div>
            Press <b>Publish</b>, tick <b>Map</b> and publish <b>{name}</b>.
          </div>
        </li>
        <li>
          <div>
            Play it from the <b>Custom</b> tab in Solo, or pick it in a private lobby's <b>Custom</b> tab to host a game on it.
          </div>
        </li>
      </ol>
      {unplaced.length > 0 && (
        <p class="host-warn">
          <i aria-hidden="true" class="ph-bold ph-warning" />
          <span>
            {unplaced.length === 1 ? '1 nation has' : `${unplaced.length} nations have`} no spawn point, because the spot is not land after export
            {` (${shown.join(', ')}${more > 0 ? ` and ${more} more` : ''}).`} Before publishing, give each one a spawn in the editor: Terrain tab, Nations, Set spawn.
          </span>
        </p>
      )}
      <div class="host-actions">
        <a class="btn primary" href={OPENFRONT_EDITOR_URL} target="_blank" rel="noopener">
          Open the editor
          <i aria-hidden="true" class="ph ph-arrow-square-out" />
        </a>
      </div>
    </section>
  );
}
