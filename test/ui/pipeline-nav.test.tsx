// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { PipelineDocumentImpl, type PipelineDocument } from '@/engine/index.js';
import { PipelineNav } from '@/ui/PipelineNav.js';

const SOURCE = `steps:
  # comment for build
  - name: build
    run: make build
  - name: test
    run: make test
`;

function parse(source: string): PipelineDocument {
  const result = PipelineDocumentImpl.parse(source);
  if (!result.ok) throw result.error;
  return result.document;
}

describe('<PipelineNav />', () => {
  it('lists steps with names and numbers', () => {
    render(
      <PipelineNav document={parse(SOURCE)} selected={null} onSelect={vi.fn()} onApply={vi.fn()} />,
    );
    expect(screen.getByRole('navigation', { name: 'Pipeline navigation' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /build/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /test/ })).toBeInTheDocument();
  });

  it('marks the selected step with aria-current', () => {
    render(
      <PipelineNav document={parse(SOURCE)} selected={1} onSelect={vi.fn()} onApply={vi.fn()} />,
    );
    expect(screen.getByRole('button', { name: /test/ })).toHaveAttribute(
      'aria-current',
      'true',
    );
    expect(screen.getByRole('button', { name: /build/ })).not.toHaveAttribute(
      'aria-current',
    );
  });

  it('selects a step on click and clears it when already selected', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    const { rerender } = render(
      <PipelineNav document={parse(SOURCE)} selected={null} onSelect={onSelect} onApply={vi.fn()} />,
    );
    await user.click(screen.getByRole('button', { name: /build/ }));
    expect(onSelect).toHaveBeenCalledWith(0);

    // With the step already selected, clicking it again clears the selection.
    rerender(
      <PipelineNav document={parse(SOURCE)} selected={0} onSelect={onSelect} onApply={vi.fn()} />,
    );
    await user.click(screen.getByRole('button', { name: /build/ }));
    expect(onSelect).toHaveBeenCalledWith(null);
  });

  it('scrolls the selected step into view when mounted with a selection', () => {
    const spy = vi.fn();
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = spy;
    try {
      render(
        <PipelineNav
          document={parse(SOURCE)}
          selected={1}
          onSelect={vi.fn()}
          onApply={vi.fn()}
        />,
      );
      expect(spy).toHaveBeenCalled();
    } finally {
      Element.prototype.scrollIntoView = original;
    }
  });

  it('opens the plugin picker and inserts the chosen template through onApply', async () => {
    const user = userEvent.setup();
    const onApply = vi.fn();
    const onSelect = vi.fn();
    render(
      <PipelineNav document={parse(SOURCE)} selected={null} onSelect={onSelect} onApply={onApply} />,
    );
    await user.click(screen.getByRole('button', { name: /Add step/ }));
    expect(screen.getByRole('dialog', { name: 'Choose a plugin' })).toBeInTheDocument();

    await user.type(screen.getByLabelText('Search plugins'), 'bas');
    await user.click(screen.getByRole('button', { name: 'bash' }));

    expect(onApply).toHaveBeenCalledTimes(1);
    const mutator = onApply.mock.calls[0]?.[0] as (doc: PipelineDocument) => void;
    const doc = parse(SOURCE);
    mutator(doc);
    expect(doc.getSteps()).toHaveLength(3);
    expect(doc.getSteps()[2]?.name).toBe('Build static version of microCI');
    // The first inserted step becomes the selection.
    expect(onSelect).toHaveBeenCalledWith(2);
  });

  it('shows an empty-state message when there are no steps', () => {
    render(
      <PipelineNav
        document={parse('microciVersion: "1"\n')}
        selected={null}
        onSelect={vi.fn()}
        onApply={vi.fn()}
      />,
    );
    expect(screen.getByText('No steps defined.')).toBeInTheDocument();
  });
});