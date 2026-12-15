// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { PipelineDocumentImpl, type PipelineDocument } from '@/engine/index.js';
import { PLUGIN_CATALOG } from '@/generated/plugin-catalog.js';
import {
  controlKindFor,
  describePluginFields,
  DOCUMENT_FIELD_DESCRIPTORS,
  pluginFieldControlKind,
  presenceOf,
  STEP_FIELD_DESCRIPTORS,
} from '@/ui/property-controls.js';
import { PropertyControl } from '@/ui/PropertyControl.js';

const SOURCE = `steps:
  - name: build
    description: make build
    network:
    ssh: ~
`;

function parse(source: string): PipelineDocument {
  const result = PipelineDocumentImpl.parse(source);
  if (!result.ok) throw result.error;
  return result.document;
}

const descriptionField = STEP_FIELD_DESCRIPTORS.find((f) => f.key === 'description');
const onlyField = STEP_FIELD_DESCRIPTORS.find((f) => f.key === 'only');
if (descriptionField === undefined || onlyField === undefined) {
  throw new Error('description/only field descriptors missing');
}

describe('property control kinds', () => {
  it('maps schema fields to control kinds', () => {
    expect(controlKindFor('description', 'string', undefined)).toBe('multiline');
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
        field={onlyField}
        doc={parse(SOURCE)}
        path="steps.0.only"
        onApply={onApply}
      />,
    );
    const input = screen.getByLabelText('Only');
    expect(input).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Set' }));
    expect(onApply).toHaveBeenCalledTimes(1);
    const mutator = onApply.mock.calls[0]?.[0] as (doc: PipelineDocument) => void;
    const doc = parse(SOURCE);
    mutator(doc);
    expect(doc.getValue('steps.0.only')).toBe('');
    expect(doc.has('steps.0.only')).toBe(true);
  });

  it('renders a null value distinctly with an Unset affordance', async () => {
    const user = userEvent.setup();
    const onApply = vi.fn();
    render(
      <PropertyControl
        field={onlyField}
        doc={parse(SOURCE)}
        path="steps.0.network"
        onApply={onApply}
      />,
    );
    expect(screen.getByText('null')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Remove Only/ }));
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
        field={descriptionField}
        doc={parse(SOURCE)}
        path="steps.0.description"
        onApply={onApply}
      />,
    );
    const input = screen.getByLabelText('Description');
    await user.clear(input);
    await user.type(input, 'make all');
    await user.tab();
    expect(onApply).toHaveBeenCalledTimes(1);
    const mutator = onApply.mock.calls[0]?.[0] as (doc: PipelineDocument) => void;
    const doc = parse(SOURCE);
    mutator(doc);
    expect(doc.getValue('steps.0.description')).toBe('make all');
  });

  it('does not commit when the value is unchanged', async () => {
    const user = userEvent.setup();
    const onApply = vi.fn();
    render(
      <PropertyControl
        field={descriptionField}
        doc={parse(SOURCE)}
        path="steps.0.description"
        onApply={onApply}
      />,
    );
    await user.tab();
    expect(onApply).not.toHaveBeenCalled();
  });

  it('shows non-string values read-only', () => {
    const doc = parse('steps:\n- name: build\n  description: 42\n');
    render(
      <PropertyControl field={descriptionField} doc={doc} path="steps.0.description" onApply={vi.fn()} />,
    );
    const input = screen.getByLabelText('Description');
    expect(input).toHaveAttribute('readonly');
    expect(input).toHaveValue('42');
  });
});

describe('plugin catalog mapping', () => {
  it('maps every catalog kind onto a control kind', () => {
    expect(pluginFieldControlKind('text')).toBe('text');
    expect(pluginFieldControlKind('multiline')).toBe('multiline');
    expect(pluginFieldControlKind('boolean')).toBe('boolean');
    expect(pluginFieldControlKind('number')).toBe('number');
    expect(pluginFieldControlKind('string-list')).toBe('list');
    expect(pluginFieldControlKind('freeform')).toBe('object');
  });

  it('describePluginFields keeps labels, kinds and descriptions', () => {
    const entry = PLUGIN_CATALOG.find((candidate) => candidate.name === 'git_publish');
    if (entry === undefined) throw new Error('git_publish missing from catalog');
    const fields = describePluginFields(entry.fields);
    const gitUrl = fields.find((field) => field.key === 'git_url');
    expect(gitUrl?.label).toBe('Git Url');
    expect(gitUrl?.kind).toBe('text');
    expect(gitUrl?.description).toBeDefined();
    const cleanBefore = fields.find((field) => field.key === 'clean_before');
    expect(cleanBefore?.kind).toBe('boolean');
  });

  it('every catalog field maps to a supported control kind', () => {
    for (const entry of PLUGIN_CATALOG) {
      for (const field of describePluginFields(entry.fields)) {
        expect(
          ['text', 'multiline', 'boolean', 'number', 'list', 'object'],
          `${entry.name}.${field.key}`,
        ).toContain(field.kind);
      }
    }
  });
});

function catalogField(plugin: string, key: string) {
  const entry = PLUGIN_CATALOG.find((candidate) => candidate.name === plugin);
  if (entry === undefined) throw new Error(`${plugin} missing from catalog`);
  const field = describePluginFields(entry.fields).find((candidate) => candidate.key === key);
  if (field === undefined) throw new Error(`${plugin}.${key} missing from catalog`);
  return field;
}

describe('<PropertyControl /> list, map and number controls', () => {
  it('edits a string-list plugin field', async () => {
    const user = userEvent.setup();
    const onApply = vi.fn();
    const doc = parse(
      'steps:\n- name: docs\n  plugin:\n    name: asciidoc\n    input:\n      - intro.adoc\n      - guide.adoc\n',
    );
    render(
      <PropertyControl
        field={catalogField('asciidoc', 'input')}
        doc={doc}
        path="steps.0.plugin.input"
        onApply={onApply}
      />,
    );
    expect(screen.getByLabelText('Input item 1')).toHaveValue('intro.adoc');
    expect(screen.getByLabelText('Input item 2')).toHaveValue('guide.adoc');

    await user.click(screen.getByRole('button', { name: '+ Add item' }));
    let mutated = parse('steps:\n- name: docs\n  plugin:\n    name: asciidoc\n    input:\n      - intro.adoc\n      - guide.adoc\n');
    applyCall(onApply, 0, mutated);
    expect(mutated.getValue('steps.0.plugin.input')).toEqual(['intro.adoc', 'guide.adoc', '']);

    await user.click(screen.getByRole('button', { name: 'Remove Input item 1' }));
    mutated = parse('steps:\n- name: docs\n  plugin:\n    name: asciidoc\n    input:\n      - intro.adoc\n      - guide.adoc\n');
    applyCall(onApply, 1, mutated);
    // Removal works on the currently rendered list.
    expect(mutated.getValue('steps.0.plugin.input')).toEqual(['guide.adoc']);
  });

  it('edits the document envs mapping', async () => {
    const user = userEvent.setup();
    const onApply = vi.fn();
    const envsField = DOCUMENT_FIELD_DESCRIPTORS.find((field) => field.key === 'envs');
    if (envsField === undefined) throw new Error('envs descriptor missing');
    const doc = parse('envs:\n  APP: demo\n  LEVEL: 3\nsteps: []\n');
    render(<PropertyControl field={envsField} doc={doc} path="envs" onApply={onApply} />);

    const appInput = screen.getByLabelText('Envs APP');
    expect(appInput).toHaveValue('demo');
    await user.clear(appInput);
    await user.type(appInput, 'prod');
    await user.tab();
    let mutated = parse('envs:\n  APP: demo\n  LEVEL: 3\nsteps: []\n');
    applyCall(onApply, 0, mutated);
    expect(mutated.getValue('envs.APP')).toBe('prod');
    expect(mutated.getValue('envs.LEVEL')).toBe(3);

    await user.type(screen.getByLabelText('New Envs key'), 'REGION');
    await user.click(screen.getByRole('button', { name: '+ Add' }));
    mutated = parse('envs:\n  APP: prod\n  LEVEL: 3\nsteps: []\n');
    applyCall(onApply, 1, mutated);
    expect(mutated.getValue('envs.REGION')).toBe('');

    await user.click(screen.getByRole('button', { name: 'Remove Envs entry APP' }));
    mutated = parse('envs:\n  APP: prod\n  LEVEL: 3\nsteps: []\n');
    applyCall(onApply, 2, mutated);
    expect(mutated.has('envs.APP')).toBe(false);
  });

  it('commits numeric plugin fields as numbers', async () => {
    const user = userEvent.setup();
    const onApply = vi.fn();
    const doc = parse('steps:\n- name: slides\n  plugin:\n    name: beamer\n    aspectratio: 43\n');
    render(
      <PropertyControl
        field={catalogField('beamer', 'aspectratio')}
        doc={doc}
        path="steps.0.plugin.aspectratio"
        onApply={onApply}
      />,
    );
    const input = screen.getByLabelText('Aspectratio');
    expect(input).toHaveValue('43');
    await user.clear(input);
    await user.type(input, '169');
    await user.tab();
    const mutated = parse('steps:\n- name: slides\n  plugin:\n    name: beamer\n    aspectratio: 43\n');
    applyCall(onApply, 0, mutated);
    expect(mutated.getValue('steps.0.plugin.aspectratio')).toBe(169);
  });
});

function applyCall(
  onApply: ReturnType<typeof vi.fn>,
  index: number,
  doc: PipelineDocument,
): void {
  const mutator = onApply.mock.calls[index]?.[0] as (d: PipelineDocument) => void;
  mutator(doc);
}