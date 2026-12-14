// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { StatusBar, type PaneVisibility } from '@/ui/StatusBar.js';
import type { EditorState } from '@/application/editor-controller.js';

function state(overrides: Partial<EditorState> = {}): EditorState {
  return {
    config: {
      identity: 'standalone-default',
      filename: 'pipeline.yml',
      source: '',
      writable: true,
    },
    source: '',
    loading: false,
    dirty: false,
    saving: false,
    canUndo: false,
    canRedo: false,
    loadError: null,
    parseError: null,
    warnings: [],
    actionError: null,
    revision: undefined,
    savedAt: undefined,
    backup: undefined,
    conflict: null,
    ...overrides,
  };
}

const panes: PaneVisibility = { nav: true, structured: true, yaml: true };

describe('<StatusBar />', () => {
  it('shows mode, filename, and saved state', () => {
    render(
      <StatusBar state={state()} errorCount={0} warningCount={0} panes={panes} onTogglePane={vi.fn()} mode="standalone" />,
    );
    expect(screen.getByText('standalone')).toBeInTheDocument();
    expect(screen.getByText('pipeline.yml')).toBeInTheDocument();
    expect(screen.getByText('Saved')).toBeInTheDocument();
  });

  it('shows Modified and revision/savedAt when present', () => {
    render(
      <StatusBar
        state={state({ dirty: true, revision: '7', savedAt: '2026-12-14T10:00:00.000Z' })}
        errorCount={0}
        warningCount={0}
        panes={panes}
        onTogglePane={vi.fn()}
        mode="standalone"
      />,
    );
    expect(screen.getByText('Modified')).toBeInTheDocument();
    expect(screen.getByText('r7')).toBeInTheDocument();
    expect(screen.getByText(/saved /)).toBeInTheDocument();
  });

  it('reports error and warning counts', () => {
    render(
      <StatusBar
        state={state()}
        errorCount={2}
        warningCount={1}
        panes={panes}
        onTogglePane={vi.fn()}
        mode="standalone"
      />,
    );
    expect(screen.getByText('2 errors')).toBeInTheDocument();
    expect(screen.getByText('1 warning')).toBeInTheDocument();
  });

  it('reports a clean document as having no errors', () => {
    render(
      <StatusBar state={state()} errorCount={0} warningCount={0} panes={panes} onTogglePane={vi.fn()} mode="standalone" />,
    );
    expect(screen.getByText('No errors')).toBeInTheDocument();
  });

  it('surfaces the last action error', () => {
    render(
      <StatusBar
        state={state({ actionError: 'A save is in flight; wait for it to finish.' })}
        errorCount={0}
        warningCount={0}
        panes={panes}
        onTogglePane={vi.fn()}
        mode="standalone"
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('A save is in flight');
  });

  it('toggles panes through onTogglePane', async () => {
    const user = userEvent.setup();
    const onTogglePane = vi.fn();
    render(
      <StatusBar state={state()} errorCount={0} warningCount={0} panes={panes} onTogglePane={onTogglePane} mode="standalone" />,
    );
    await user.click(screen.getByRole('button', { name: 'Toggle YAML source pane' }));
    expect(onTogglePane).toHaveBeenCalledWith('yaml');
    await user.click(screen.getByRole('button', { name: 'Toggle pipeline navigation pane' }));
    expect(onTogglePane).toHaveBeenCalledWith('nav');
  });
});