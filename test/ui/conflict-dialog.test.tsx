// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ConflictDialog } from '../../src/ui/ConflictDialog.js';

const SERVER_SOURCE = 'name: server\nsteps: []\n';
const LOCAL_SOURCE = 'name: local\nsteps:\n  - name: build\n';

function renderDialog(overrides: Partial<React.ComponentProps<typeof ConflictDialog>> = {}) {
  const handlers = {
    onReloadServer: vi.fn(),
    onKeepLocal: vi.fn(),
    onDownloadLocal: vi.fn(),
  };
  render(
    <ConflictDialog
      open
      serverSource={SERVER_SOURCE}
      localSource={LOCAL_SOURCE}
      filename=".microCI.yml"
      {...overrides}
      {...handlers}
    />,
  );
  return handlers;
}

describe('ConflictDialog', () => {
  it('renders the title with the filename and explains the situation', () => {
    renderDialog();
    expect(
      screen.getByRole('heading', { name: 'The server version of .microCI.yml changed' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Someone else saved while you were editing/)).toBeInTheDocument();
  });

  it('shows both sources side by side with aria-labelled compare regions', () => {
    renderDialog();
    const server = screen.getByRole('group', { name: 'Server version' });
    const local = screen.getByRole('group', { name: 'Your version' });
    expect(server).toHaveTextContent('name: server');
    expect(local).toHaveTextContent('name: local');
  });

  it('reports line counts for both versions', () => {
    renderDialog();
    expect(screen.getByText(/Server version — 3 lines/)).toBeInTheDocument();
    expect(screen.getByText(/Your version — 4 lines/)).toBeInTheDocument();
  });

  it('discards local changes when choosing the server version', async () => {
    const user = userEvent.setup();
    const { onReloadServer, onKeepLocal } = renderDialog();
    await user.click(
      screen.getByRole('button', { name: 'Discard mine, use server version' }),
    );
    expect(onReloadServer).toHaveBeenCalledTimes(1);
    expect(onKeepLocal).not.toHaveBeenCalled();
  });

  it('keeps local edits when acknowledging the server revision', async () => {
    const user = userEvent.setup();
    const { onKeepLocal, onReloadServer } = renderDialog();
    await user.click(
      screen.getByRole('button', { name: 'Keep mine (overwrite on next save)' }),
    );
    expect(onKeepLocal).toHaveBeenCalledTimes(1);
    expect(onReloadServer).not.toHaveBeenCalled();
  });

  it('offers to download the local copy', async () => {
    const user = userEvent.setup();
    const { onDownloadLocal } = renderDialog();
    await user.click(screen.getByRole('button', { name: 'Download my version' }));
    expect(onDownloadLocal).toHaveBeenCalledTimes(1);
  });
});