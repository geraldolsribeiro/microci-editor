// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ConfirmDialog } from '../../src/ui/ConfirmDialog.js';
import { DraftBanner } from '../../src/ui/DraftBanner.js';
import { SettingsDialog } from '../../src/ui/SettingsDialog.js';

describe('ConfirmDialog', () => {
  it('renders nothing while closed', () => {
    render(
      <ConfirmDialog
        open={false}
        title="Sure?"
        description="This replaces content."
        onConfirm={() => {}}
        onCancel={() => {}}
      />,
    );
    expect(screen.queryByText('Sure?')).toBeNull();
  });

  it('confirms via the confirm button and reports the label', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    render(
      <ConfirmDialog
        open
        title="Replace configuration?"
        description="Unsaved changes will be lost."
        confirmLabel="Import file"
        onConfirm={onConfirm}
        onCancel={() => {}}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Import file' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('cancels without confirming', async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    const onConfirm = vi.fn();
    render(
      <ConfirmDialog
        open
        title="Replace configuration?"
        description="Unsaved changes will be lost."
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );
    await user.click(screen.getByRole('button', { name: /cancel/i }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });
});

describe('SettingsDialog', () => {
  it('toggles persistence and reports the change', async () => {
    const user = userEvent.setup();
    const onPersistenceChange = vi.fn();
    render(
      <SettingsDialog
        open
        persistenceEnabled
        onPersistenceChange={onPersistenceChange}
        onClearDrafts={() => 0}
        onOpenChange={() => {}}
      />,
    );
    await user.click(screen.getByRole('checkbox'));
    expect(onPersistenceChange).toHaveBeenCalledWith(false);
  });

  it('reports how many drafts were cleared', async () => {
    const user = userEvent.setup();
    render(
      <SettingsDialog
        open
        persistenceEnabled
        onPersistenceChange={() => {}}
        onClearDrafts={() => 3}
        onOpenChange={() => {}}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Clear all drafts' }));
    expect(screen.getByText('Removed 3 stored drafts.')).toBeTruthy();
  });

  it('says when no drafts were stored', async () => {
    const user = userEvent.setup();
    render(
      <SettingsDialog
        open
        persistenceEnabled
        onPersistenceChange={() => {}}
        onClearDrafts={() => 0}
        onOpenChange={() => {}}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Clear all drafts' }));
    expect(screen.getByText('No drafts were stored.')).toBeTruthy();
  });
});

describe('DraftBanner', () => {
  it('shows the filename and offers keep/discard', () => {
    render(
      <DraftBanner
        filename="pipeline.yml"
        updatedAt={Date.UTC(2026, 0, 2, 3, 4, 5)}
        onKeep={() => {}}
        onDiscard={() => {}}
      />,
    );
    expect(screen.getByText(/Unsaved draft of/)).toBeTruthy();
    expect(screen.getByText(/pipeline\.yml/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Keep editing' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Start fresh' })).toBeTruthy();
  });
});