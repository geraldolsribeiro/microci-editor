// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { PipelineDocumentImpl, type PipelineDocument } from '@/engine/index.js';
import { PLUGIN_CATALOG, PLUGIN_NAMES } from '@/generated/plugin-catalog.js';
import { StructuredEditor } from '@/ui/StructuredEditor.js';

const SOURCE = `microciVersion: "1"
steps:
  - name: publish
    run: make site
    plugin:
      name: git_publish
      git_url: https://example.com/site.git
      branch: gh-pages
      clean_before: false
`;

function parse(source: string): PipelineDocument {
  const result = PipelineDocumentImpl.parse(source);
  if (!result.ok) throw result.error;
  return result.document;
}

function applyMutator(onApply: ReturnType<typeof vi.fn>, doc: PipelineDocument): PipelineDocument {
  const mutator = onApply.mock.calls[0]?.[0] as (d: PipelineDocument) => void;
  mutator(doc);
  return doc;
}

describe('<StructuredEditor /> plugin selection', () => {
  it('offers every catalog plugin plus "(no plugin)"', () => {
    render(
      <StructuredEditor document={parse(SOURCE)} selectedStep={0} onApply={vi.fn()} />,
    );
    const select = screen.getByLabelText('Plugin') as HTMLSelectElement;
    const values = Array.from(select.options).map((option) => option.value);
    expect(values[0]).toBe('');
    for (const name of PLUGIN_NAMES) {
      expect(values).toContain(name);
    }
  });

  it('reflects the plugin already present in the YAML', () => {
    render(
      <StructuredEditor document={parse(SOURCE)} selectedStep={0} onApply={vi.fn()} />,
    );
    expect(screen.getByLabelText('Plugin')).toHaveValue('git_publish');
    // Catalog fields of git_publish are rendered and hydrated.
    expect(screen.getByLabelText('Git Url')).toHaveValue('https://example.com/site.git');
    expect(screen.getByLabelText('Branch')).toHaveValue('gh-pages');
    expect(screen.getByLabelText('Clean Before')).not.toBeChecked();
  });

  it('writes plugin.name through onApply when a plugin is chosen', async () => {
    const user = userEvent.setup();
    const onApply = vi.fn();
    const doc = parse(SOURCE);
    render(<StructuredEditor document={doc} selectedStep={0} onApply={onApply} />);

    const select = screen.getByLabelText('Plugin');
    await user.selectOptions(select, 'mermaid');

    expect(onApply).toHaveBeenCalledTimes(1);
    const mutated = applyMutator(onApply, parse(SOURCE));
    expect(mutated.getValue('steps.0.plugin.name')).toBe('mermaid');
    // Previous plugin-specific keys survive (schema allows extra keys).
    expect(mutated.getValue('steps.0.plugin.git_url')).toBe('https://example.com/site.git');
  });

  it('renders the fields of a newly selected plugin after the mutation', async () => {
    const user = userEvent.setup();
    const onApply = vi.fn();
    const doc = parse(SOURCE);
    const { rerender } = render(
      <StructuredEditor document={doc} selectedStep={0} onApply={onApply} />,
    );

    await user.selectOptions(screen.getByLabelText('Plugin'), 'mermaid');
    const mutated = applyMutator(onApply, doc);
    rerender(
      <StructuredEditor document={mutated} selectedStep={0} onApply={onApply} />,
    );

    expect(screen.getByLabelText('Inputs')).toBeInTheDocument();
    expect(screen.getByLabelText('Output Format')).toBeInTheDocument();
    // Fields of the previously selected plugin are gone from the catalog UI.
    expect(screen.queryByLabelText('Git Url')).not.toBeInTheDocument();
  });

  it('removes the plugin mapping when "(no plugin)" is chosen', async () => {
    const user = userEvent.setup();
    const onApply = vi.fn();
    const doc = parse(SOURCE);
    render(<StructuredEditor document={doc} selectedStep={0} onApply={onApply} />);

    await user.selectOptions(screen.getByLabelText('Plugin'), '');

    expect(onApply).toHaveBeenCalledTimes(1);
    const mutated = applyMutator(onApply, doc);
    expect(mutated.has('steps.0.plugin')).toBe(false);
    expect(mutated.stringify()).not.toContain('git_publish');
  });

  it('adds a plugin to a step that has none', async () => {
    const user = userEvent.setup();
    const onApply = vi.fn();
    const plain = parse(`microciVersion: "1"\nsteps:\n  - name: build\n    description: make build\n`);
    render(<StructuredEditor document={plain} selectedStep={0} onApply={onApply} />);

    expect(screen.getByLabelText('Plugin')).toHaveValue('');
    await user.selectOptions(screen.getByLabelText('Plugin'), 'bash');

    const mutated = applyMutator(onApply, plain);
    expect(mutated.getValue('steps.0.plugin.name')).toBe('bash');
    expect(mutated.has('steps.0.description')).toBe(true);
  });

  it('keeps unknown plugin names selectable and their keys editable', async () => {
    const user = userEvent.setup();
    const onApply = vi.fn();
    const custom = parse(
      `microciVersion: "1"\nsteps:\n  - name: x\n    plugin:\n      name: my_custom\n      flavour: spicy\n`,
    );
    render(<StructuredEditor document={custom} selectedStep={0} onApply={onApply} />);

    const select = screen.getByLabelText('Plugin') as HTMLSelectElement;
    expect(select).toHaveValue('my_custom');
    expect(
      Array.from(select.options).some((option) => option.value === 'my_custom'),
    ).toBe(true);
    expect(screen.getByText(/Unknown plugin "my_custom"/)).toBeInTheDocument();

    const flavour = screen.getByLabelText('flavour');
    expect(flavour).toHaveValue('spicy');
    await user.clear(flavour);
    await user.type(flavour, 'hot');
    await user.tab();
    const mutated = applyMutator(onApply, custom);
    expect(mutated.getValue('steps.0.plugin.flavour')).toBe('hot');
  });
});

describe('plugin catalog coverage', () => {
  it('every catalog plugin has at least one editable field', () => {
    for (const entry of PLUGIN_CATALOG) {
      expect(entry.fields.length, entry.name).toBeGreaterThan(0);
    }
  });

  it('PLUGIN_NAMES matches the catalog', () => {
    expect([...PLUGIN_NAMES]).toEqual(PLUGIN_CATALOG.map((entry) => entry.name));
  });
});