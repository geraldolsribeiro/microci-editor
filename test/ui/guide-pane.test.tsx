// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';

import { PipelineDocumentImpl, type PipelineDocument } from '@/engine/index.js';
import { buildGuideHtml, escapeHtml, GuidePane } from '@/ui/GuidePane.js';

function parse(source: string): PipelineDocument {
  const result = PipelineDocumentImpl.parse(source);
  if (!result.ok) throw result.error;
  return result.document;
}

const SOURCE = `microciVersion: "1"
steps:
  - name: build
    plugin:
      name: bash
      bash: cargo build --release
  - name: legacy
    run: make legacy
`;

describe('<GuidePane />', () => {
  it('shows the overview when no step is selected', () => {
    render(<GuidePane document={parse(SOURCE)} selectedStep={null} />);
    expect(screen.getByRole('heading', { name: 'Editing your pipeline' })).toBeInTheDocument();
  });

  it('shows the overview when the document does not parse', () => {
    render(<GuidePane document={null} selectedStep={2} />);
    expect(screen.getByRole('heading', { name: 'Editing your pipeline' })).toBeInTheDocument();
  });

  it('shows the overview for an out-of-range selection', () => {
    render(<GuidePane document={parse(SOURCE)} selectedStep={99} />);
    expect(screen.getByRole('heading', { name: 'Editing your pipeline' })).toBeInTheDocument();
  });

  it('shows the plugin documentation for the selected step', () => {
    const { container } = render(<GuidePane document={parse(SOURCE)} selectedStep={0} />);
    expect(screen.getByRole('heading', { name: 'Step 1: build' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Bash plugin/ })).toBeInTheDocument();
    // The upstream fragment carries real plugin content.
    expect(container.querySelector('.highlight')).not.toBeNull();
  });

  it('explains the missing plugin for a step without one', () => {
    render(<GuidePane document={parse(SOURCE)} selectedStep={1} />);
    expect(screen.getByRole('heading', { name: 'Step 2: legacy' })).toBeInTheDocument();
    expect(screen.getByText(/does not configure a plugin yet/)).toBeInTheDocument();
  });

  it('falls back to a hint for plugins without upstream docs', () => {
    const doc = parse(SOURCE);
    doc.setOrCreate('steps.1.plugin', {});
    doc.setOrCreate('steps.1.plugin.name', 'totally-unknown');
    render(<GuidePane document={doc} selectedStep={1} />);
    expect(
      screen.getByText(/upstream documentation has no page/i),
    ).toBeInTheDocument();
  });

  it('escapes user-controlled strings', () => {
    const doc = parse(SOURCE);
    doc.setValue('steps.0.name', '<img src=x onerror=alert(1)>');
    const { container } = render(<GuidePane document={doc} selectedStep={0} />);
    expect(container.querySelector('img')).toBeNull();
    expect(container.textContent).toContain('<img src=x onerror=alert(1)>');
  });
});

describe('escapeHtml', () => {
  it('escapes the HTML-significant characters', () => {
    expect(escapeHtml(`<a href="x">&</a>`)).toBe(
      '&lt;a href=&quot;x&quot;&gt;&amp;&lt;/a&gt;',
    );
  });
});

describe('buildGuideHtml', () => {
  it('interpolates the hyphenated plugin name from the catalog docs', () => {
    const doc = parse(SOURCE);
    doc.setOrCreate('steps.1.plugin', {});
    doc.setOrCreate('steps.1.plugin.name', 'clang-format');
    const html = buildGuideHtml(doc, 1);
    expect(html).toContain('clang-format');
    expect(html).not.toContain('undefined');
  });
});