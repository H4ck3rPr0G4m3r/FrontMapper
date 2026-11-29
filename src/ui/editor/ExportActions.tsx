import { infoErrors } from '../../state/mapOps';
import { exportMap, exportRunning, exportState, playOnTeamStats, playState, saveProjectFile } from '../../state/projectIO';
import type { EditorController } from '../../state/controller';
import { sideTab } from './SidePanel';

export function ExportActions({ controller, onEarth }: { controller: EditorController; onEarth?: () => void }) {
  const st = exportState.value;
  const play = playState.value;
  const errors = infoErrors.value;
  const running = exportRunning();
  const label = st.phase === 'waiting' ? 'Finishing edits…' : st.phase === 'exporting' ? 'Exporting…' : 'Export';
  const playing = play.phase === 'preparing' || play.phase === 'sending';

  /** Both need valid map info; send the user to the Info tab if it is not. */
  const infoOk = () => {
    if (!errors.length) return true;
    sideTab.value = 'info';
    exportState.value = { phase: 'error', message: `Fix the map info first: ${errors[0]}` };
    return false;
  };
  const onExport = () => {
    playState.value = { phase: 'idle' };
    if (infoOk()) exportMap(controller);
  };
  // Synchronous up to the window.open inside playOnTeamStats, so the tab is not blocked as a pop-up.
  const onPlay = () => {
    playState.value = { phase: 'idle' };
    if (infoOk()) playOnTeamStats(controller);
  };

  return (
    <div class="export-actions">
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
        class="btn"
        onClick={onPlay}
        disabled={running}
        aria-label="Play on TeamStats"
        title="Open this map on TeamStats in a new tab, to upload it and play"
      >
        <i aria-hidden="true" class={playing ? 'ph ph-circle-notch spin' : 'ph ph-play'} />
        <span class="btn-label">{playing ? 'Sending…' : 'Play on TeamStats'}</span>
      </button>
      <button class="btn primary" onClick={onExport} disabled={running}>
        <i aria-hidden="true" class="ph ph-export" />
        {label}
      </button>
      {st.phase === 'error' ? (
        <Note kind="error" message={st.message} onDismiss={() => (exportState.value = { phase: 'idle' })} />
      ) : play.phase === 'error' ? (
        <Note kind="error" message={play.message} onDismiss={() => (playState.value = { phase: 'idle' })} />
      ) : play.phase === 'sent' ? (
        <Note kind="done" message="Map sent to TeamStats. Finish in the TeamStats tab." onDismiss={() => (playState.value = { phase: 'idle' })} />
      ) : null}
    </div>
  );
}

function Note({ kind, message, onDismiss }: { kind: 'error' | 'done'; message: string; onDismiss: () => void }) {
  return (
    <div class={kind === 'error' ? 'export-error' : 'export-error export-done'} role={kind === 'error' ? 'alert' : 'status'}>
      <i aria-hidden="true" class={kind === 'error' ? 'ph-bold ph-warning' : 'ph-bold ph-check'} />
      <span>{message}</span>
      <button class="icon-btn sm" aria-label="Dismiss" onClick={onDismiss}>
        <i aria-hidden="true" class="ph ph-x" />
      </button>
    </div>
  );
}
