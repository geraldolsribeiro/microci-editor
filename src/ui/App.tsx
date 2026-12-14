import { PipelineDocumentImpl } from '../engine/index.js';

const DEMO_SOURCE = [
  'microciVersion: "1"',
  'steps:',
  '  # The first step of the demo pipeline.',
  '  - name: build',
  '    description: |',
  '      Build the artifact.',
  '    run: cargo build --release',
  '  - name: test',
  '    run: cargo test',
  '',
].join('\n');

/**
 * Minimal app shell: parses the demo pipeline with the engine and renders
 * what it finds. Replaced by the real editor UI in later phases.
 */
export function App() {
  const result = PipelineDocumentImpl.parse(DEMO_SOURCE);

  if (!result.ok) {
    return (
      <main>
        <h1>microCI Editor</h1>
        <p role="alert">Parse error: {result.error.message}</p>
      </main>
    );
  }

  const doc = result.document;
  const steps = doc.getSteps();

  return (
    <main>
      <h1>microCI Editor</h1>
      <p>Engine smoke test — {steps.length} step(s) found:</p>
      <ol>
        {steps.map((step) => (
          <li key={step.index}>{step.name ?? '(unnamed)'}</li>
        ))}
      </ol>
    </main>
  );
}