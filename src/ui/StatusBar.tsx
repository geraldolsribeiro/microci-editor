/**
 * Status bar (spec: Phase C): mode, filename, dirty/saved state, revision,
 * last save time, backup name, and diagnostic counts. Also hosts the pane
 * visibility toggles for the collapsible three-pane layout.
 */

import { CircleCheck, CircleAlert, HardDrive, PanelLeft, PanelRight, Columns2 } from 'lucide-react';

import type { EditorState } from '../application/editor-controller.js';
import { Button } from '@/components/ui/button';

export interface PaneVisibility {
  nav: boolean;
  structured: boolean;
  yaml: boolean;
}

interface StatusBarProps {
  state: EditorState;
  errorCount: number;
  warningCount: number;
  panes: PaneVisibility;
  onTogglePane: (pane: keyof PaneVisibility) => void;
  /** Standalone mode for now; embedded mode arrives with Phase E. */
  mode: 'standalone' | 'embedded';
}

function formatTime(iso: string | undefined): string {
  if (iso === undefined) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString();
}

export function StatusBar({ state, errorCount, warningCount, panes, onTogglePane, mode }: StatusBarProps) {
  return (
    <footer
      className="flex items-center gap-3 border-t px-2 py-1 text-xs text-muted-foreground"
      aria-label="Status bar"
    >
      <div className="flex items-center gap-1">
        <Button
          size="icon-sm"
          variant={panes.nav ? 'secondary' : 'ghost'}
          aria-label="Toggle pipeline navigation pane"
          aria-pressed={panes.nav}
          title="Toggle pipeline navigation pane"
          onClick={() => onTogglePane('nav')}
        >
          <PanelLeft aria-hidden />
        </Button>
        <Button
          size="icon-sm"
          variant={panes.structured ? 'secondary' : 'ghost'}
          aria-label="Toggle structured editor pane"
          aria-pressed={panes.structured}
          title="Toggle structured editor pane"
          onClick={() => onTogglePane('structured')}
        >
          <Columns2 aria-hidden />
        </Button>
        <Button
          size="icon-sm"
          variant={panes.yaml ? 'secondary' : 'ghost'}
          aria-label="Toggle YAML source pane"
          aria-pressed={panes.yaml}
          title="Toggle YAML source pane"
          onClick={() => onTogglePane('yaml')}
        >
          <PanelRight aria-hidden />
        </Button>
      </div>

      <span className="uppercase tracking-wide">{mode}</span>

      <span className="flex items-center gap-1">
        <HardDrive aria-hidden className="size-3.5" />
        {state.config?.filename ?? '—'}
      </span>

      <span role="status">
        {state.loading
          ? 'Loading…'
          : state.saving
            ? 'Saving…'
            : state.dirty
              ? 'Modified'
              : 'Saved'}
      </span>

      {state.revision !== undefined && (
        <span className="font-mono" title="Last saved revision">
          r{state.revision}
        </span>
      )}
      {state.savedAt !== undefined && (
        <span title="Last successful save">saved {formatTime(state.savedAt)}</span>
      )}
      {state.backup !== undefined && (
        <span className="truncate" title="Backup created by the last save">
          backup: {state.backup}
        </span>
      )}

      <span className="ml-auto flex items-center gap-3">
        {state.actionError !== null && (
          <span className="text-destructive" role="alert">
            {state.actionError}
          </span>
        )}
        <span className="flex items-center gap-1" role="status" aria-live="polite">
          {errorCount > 0 ? (
            <>
              <CircleAlert className="size-3.5 text-destructive" aria-hidden />
              {errorCount} error{errorCount === 1 ? '' : 's'}
            </>
          ) : (
            <>
              <CircleCheck className="size-3.5 text-green-600" aria-hidden />
              No errors
            </>
          )}
          {warningCount > 0 && (
            <span>
              {warningCount} warning{warningCount === 1 ? '' : 's'}
            </span>
          )}
        </span>
      </span>
    </footer>
  );
}