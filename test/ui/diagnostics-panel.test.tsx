// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { PipelineDocumentImpl } from '@/engine/index.js';
import { DiagnosticsPanel, mergeDiagnostics } from '@/ui/DiagnosticsPanel.js';

const OK_SOURCE = `steps:
- name: build
  run: make build
`;

function parseOrThrow(source: string) {
  const result = PipelineDocumentImpl.parse(source);
  if (!result.ok) throw result.error;
  return result.document;
}

describe('mergeDiagnostics', () => {
  it('puts the parse error first and keeps schema issues and warnings', () => {
    const bad = PipelineDocumentImpl.parse('steps:\n- name: [unclosed\n');
    if (bad.ok) throw new Error('expected parse failure');

    const merged = mergeDiagnostics(
      bad.error,
      [{ path: 'steps.0.name', code: 'type', message: 'must be string' }],
      ['Duplicate key "name" at line 2'],
    );

    expect(merged[0]?.key).toBe('parse-error');
    expect(merged.map((d) => d.severity)).toEqual(['error', 'error', 'warning']);
  });

  it('extracts the step index from step-scoped issue paths', () => {
    const merged = mergeDiagnostics(
      null,
      [
        { path: 'steps.2.run', code: 'required', message: 'missing' },
        { path: '', code: 'required', message: 'missing steps' },
      ],
      [],
    );
    expect(merged[0]?.stepIndex).toBe(2);
    expect(merged[1]?.stepIndex).toBeUndefined();
  });
});

describe('<DiagnosticsPanel />', () => {
  it('renders nothing when the document is clean', () => {
    const { container } = render(
      <DiagnosticsPanel parseError={null} issues={[]} warnings={[]} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('reports merged error and warning counts', () => {
    render(
      <DiagnosticsPanel
        parseError={null}
        issues={[{ path: 'steps.0.name', code: 'type', message: 'must be string' }]}
        warnings={['Duplicate key "x"']}
      />,
    );
    expect(screen.getByRole('heading', { name: /Diagnostics \(1 error, 1 warning\)/ })).toBeInTheDocument();
    expect(screen.getByText('must be string')).toBeInTheDocument();
    expect(screen.getByText('Duplicate key "x"')).toBeInTheDocument();
  });

  it('shows the fatal parse error with its position', () => {
    const bad = PipelineDocumentImpl.parse('steps:\n- name: [unclosed\n');
    if (bad.ok) throw new Error('expected parse failure');
    render(
      <DiagnosticsPanel parseError={bad.error} issues={[]} warnings={[]} />,
    );
    expect(screen.getByText(/Parse error/)).toBeInTheDocument();
  });

  it('selects the step when a step diagnostic is clicked', async () => {
    const user = userEvent.setup();
    const onSelectStep = vi.fn();
    render(
      <DiagnosticsPanel
        parseError={null}
        issues={[{ path: 'steps.1.run', code: 'required', message: 'missing run' }]}
        warnings={[]}
        onSelectStep={onSelectStep}
      />,
    );
    await user.click(screen.getByRole('button', { name: /missing run/ }));
    expect(onSelectStep).toHaveBeenCalledWith(1);
  });

  it('stays hidden for a clean parsed document', () => {
    const doc = parseOrThrow(OK_SOURCE);
    const { container } = render(
      <DiagnosticsPanel
        parseError={null}
        issues={[]}
        warnings={[...doc.getWarnings()]}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});