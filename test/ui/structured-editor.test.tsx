// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { PipelineDocumentImpl, type PipelineDocument } from '@/engine/index.js';
import { StructuredEditor } from '@/ui/StructuredEditor.js';

const SOURCE = `microciVersion: "1"
extraRoot: 42
steps:
  - # note for build
    name: build
    description: make build
    customFlag: yes-please
`;

function parse(source: string): PipelineDocument {
  const result = PipelineDocumentImpl.parse(source);
  if (!result.ok) throw result.error;
  return result.document;
}

describe('<StructuredEditor />', () => {
  it('asks for a step selection when none is made', () => {
    render(
      <StructuredEditor document={parse(SOURCE)} selectedStep={null} onApply={vi.fn()} />,
    );
    expect(
      screen.getByText(/Select a step in the pipeline list/),
    ).toBeInTheDocument();
  });

  it('renders document-level fields', () => {
    render(
      <StructuredEditor document={parse(SOURCE)} selectedStep={null} onApply={vi.fn()} />,
    );
    expect(screen.getByLabelText('Microci Version')).toHaveValue('1');
  });

  it('shows unknown root keys read-only without offering edits', () => {
    render(
      <StructuredEditor document={parse(SOURCE)} selectedStep={null} onApply={vi.fn()} />,
    );
    expect(screen.getByText('extraRoot')).toBeInTheDocument();
  });

  it('renders typed controls and the step note for the selected step', () => {
    render(
      <StructuredEditor document={parse(SOURCE)} selectedStep={0} onApply={vi.fn()} />,
    );
    expect(screen.getByLabelText('Name')).toHaveValue('build');
    expect(screen.getByLabelText('Description')).toHaveValue('make build');
    expect(screen.getByLabelText(/Step note/)).toHaveValue('note for build');
  });

  it('shows unknown step keys read-only', () => {
    render(
      <StructuredEditor document={parse(SOURCE)} selectedStep={0} onApply={vi.fn()} />,
    );
    expect(screen.getByText('customFlag')).toBeInTheDocument();
  });

  it('edits a step value through onApply, preserving unknown keys', async () => {
    const user = userEvent.setup();
    const onApply = vi.fn();
    render(
      <StructuredEditor document={parse(SOURCE)} selectedStep={0} onApply={onApply} />,
    );
    const nameInput = screen.getByLabelText('Name');
    await user.clear(nameInput);
    await user.type(nameInput, 'compile');
    await user.tab();
    expect(onApply).toHaveBeenCalledTimes(1);
    const mutator = onApply.mock.calls[0]?.[0] as (doc: PipelineDocument) => void;
    const doc = parse(SOURCE);
    mutator(doc);
    const output = doc.stringify();
    expect(output).toContain('name: compile');
    // Unknown keys and comments survive the mutation.
    expect(output).toContain('customFlag');
    expect(output).toContain('# note for build');
    expect(output).toContain('extraRoot');
  });
});