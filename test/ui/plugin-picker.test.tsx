// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { STEP_TEMPLATES } from '@/templates/index.js';
import { PluginPickerDialog } from '@/ui/PluginPickerDialog.js';

function renderPicker(onPick: (plugin: string) => void = vi.fn()) {
  render(
    <PluginPickerDialog open onOpenChange={vi.fn()} onPick={onPick} />,
  );
  return onPick;
}

describe('<PluginPickerDialog />', () => {
  it('lists every bundled template', () => {
    renderPicker();
    for (const entry of STEP_TEMPLATES) {
      expect(
        screen.getByRole('button', { name: entry.plugin }),
        entry.plugin,
      ).toBeInTheDocument();
    }
  });

  it('filters the list by the search query, case-insensitively', async () => {
    const user = userEvent.setup();
    renderPicker();
    await user.type(screen.getByLabelText('Search plugins'), 'CLANG');
    expect(
      screen.getByRole('button', { name: 'clang-format' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'clang-tidy' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'bash' })).not.toBeInTheDocument();
  });

  it('shows an empty state when nothing matches', async () => {
    const user = userEvent.setup();
    renderPicker();
    await user.type(screen.getByLabelText('Search plugins'), 'zzzz');
    expect(screen.getByText(/No plugins match/)).toBeInTheDocument();
  });

  it('reports the picked plugin', async () => {
    const user = userEvent.setup();
    const onPick = renderPicker();
    await user.click(screen.getByRole('button', { name: 'bash' }));
    expect(onPick).toHaveBeenCalledWith('bash');
  });
});