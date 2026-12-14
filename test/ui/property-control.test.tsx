// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { PipelineDocumentImpl, type PipelineDocument } from '@/engine/index.js';
import {
  controlKindFor,
  presenceOf,
  STEP_FIELD_DESCRIPTORS,
} from '@/ui/property-controls.js';
import { PropertyControl } from '@/ui/PropertyControl.js';

const SOURCE = `steps:
  - name: build
    run: make build
    network:
    ssh: ~
`;

function parse(source: string): PipelineDocument {
  const result = PipelineDocumentImpl.parse(source);
  if (!result.ok) throw result.error;
  return result.document;
}

const runField = STEP_FIELD_DESCRIPTORS.find((f) => f.key === 'run');
const shField = STEP_FIELD_DESCRIPTORS.find((f) => f.key === 'sh');
if (runField === undefined || shField === undefined) {
  throw new Error('run/sh field descriptors missing');
}

describe('property control kinds', () => {
  it('maps schema fields to control kinds', () => {
    expect(controlKindFor('run', 'string', undefined)).toBe('multiline');
    expect(controlKindFor('sh', 'string', undefined)).toBe('multiline');
    expect(controlKindFor('name', 'string', undefined)).toBe('text');
    expect(controlKindFor('network', 'boolean', undefined)).toBe('boolean');
    expect(controlKindFor('run_as', 'string', ['root', 'user'])).toBe('enum');
    expect(controlKindFor('docker', 'object', undefined)).toBe('object');
    expect(controlKindFor('whatever', 'mystery', undefined)).toBe('unsupported');
  });
});

describe('presence model', () => {
  it('distinguishes absent, null, and present (including empty string)', () => {
    expect(presenceOf(false, undefined)).toBe('absent');
    expect(presenceOf(true, null)).toBe('null');
    expect(presenceOf(true, 'x')).toBe('present');
    expect(presenceOf(true, '')).toBe('present');
  });
});

describe('<PropertyControl />', () => {
  it('renders an absent field disabled with a Set affordance', async () => {
    const user = userEvent.setup();
    const onApply = vi.fn();
    render(
      <PropertyControl
        field={shField}
        doc={parse(SOURCE)}
        path="steps.0.sh"
        onApply={onApply}
      />,
    );
    const input = screen.getByLabelText('Sh');
    expect(input).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Set' }));
    expect(onApply).toHaveBeenCalledTimes(1);
    const mutator = onApply.mock.calls[0]?.[0] as (doc: PipelineDocument) => void;
    const doc = parse(SOURCE);
    mutator(doc);
    expect(doc.getValue('steps.0.sh')).toBe('');
    expect(doc.has('steps.0.sh')).toBe(true);
  });

  it('renders a null value distinctly with an Unset affordance', async () => {
    const user = userEvent.setup();
    const onApply = vi.fn();
    render(
      <PropertyControl
        field={runField}
        doc={parse(SOURCE)}
        path="steps.0.network"
        onApply={onApply}
      />,
    );
    expect(screen.getByText('null')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Remove Run/ }));
    const mutator = onApply.mock.calls[0]?.[0] as (doc: PipelineDocument) => void;
    const doc = parse(SOURCE);
    mutator(doc);
    expect(doc.has('steps.0.network')).toBe(false);
  });

  it('commits edits of a present string value on blur', async () => {
    const user = userEvent.setup();
    const onApply = vi.fn();
    render(
      <PropertyControl
        field={runField}
        doc={parse(SOURCE)}
        path="steps.0.run"
        onApply={onApply}
      />,
    );
    const input = screen.getByLabelText('Run');
    await user.clear(input);
    await user.type(input, 'make all');
    await user.tab();
    expect(onApply).toHaveBeenCalledTimes(1);
    const mutator = onApply.mock.calls[0]?.[0] as (doc: PipelineDocument) => void;
    const doc = parse(SOURCE);
    mutator(doc);
    expect(doc.getValue('steps.0.run')).toBe('make all');
  });

  it('does not commit when the value is unchanged', async () => {
    const user = userEvent.setup();
    const onApply = vi.fn();
    render(
      <PropertyControl
        field={runField}
        doc={parse(SOURCE)}
        path="steps.0.run"
        onApply={onApply}
      />,
    );
    await user.tab();
    expect(onApply).not.toHaveBeenCalled();
  });

  it('shows non-string values read-only', () => {
    const doc = parse('steps:\n- name: build\n  run: 42\n');
    render(
      <PropertyControl field={runField} doc={doc} path="steps.0.run" onApply={vi.fn()} />,
    );
    const input = screen.getByLabelText('Run');
    expect(input).toHaveAttribute('readonly');
    expect(input).toHaveValue('42');
  });
});