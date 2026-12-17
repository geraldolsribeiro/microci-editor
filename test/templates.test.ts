import { describe, expect, it } from 'vitest';

import {
  OperationError,
  type PipelineDocument,
  PipelineDocumentImpl,
} from '../src/engine/index.js';
import { STEP_TEMPLATES } from '../src/templates/index.js';
import { readFixture } from './helpers.js';

const KITCHEN_SINK = readFixture('kitchen-sink.yml');

function doc(source = KITCHEN_SINK): PipelineDocument {
  const result = PipelineDocumentImpl.parse(source);
  if (!result.ok) throw new Error('fixture failed to parse');
  return result.document;
}

function templateSource(plugin: string): string {
  const entry = STEP_TEMPLATES.find((candidate) => candidate.plugin === plugin);
  if (!entry) throw new Error(`template ${plugin} is not bundled`);
  return entry.source;
}

describe('addStepsFromTemplate', () => {
  it('appends every step of a multi-step recipe at the end', () => {
    const d = doc();
    d.addStepsFromTemplate(templateSource('cpp'));
    const names = d.getSteps().map((step) => step.name);
    expect(names.slice(0, 2)).toEqual(['build', 'test']);
    expect(names.slice(2)).toEqual([
      'Build C++ application using GCC',
      'Build C application using GCC',
      'Build C++ application using Clang',
      'Build C application using Clang',
    ]);
  });

  it('preserves the template comments in the serialized output', () => {
    const d = doc();
    d.addStepsFromTemplate(templateSource('bash'));
    const out = d.stringify();
    expect(out).toContain('# Required; Docker image that will be executed');
    expect(out).toContain('# Commands using /bin/bash shell');
    expect(d.isModified()).toBe(true);
  });

  it('auto-creates the steps sequence when the key is absent', () => {
    const d = doc('name: solo\n');
    d.addStepsFromTemplate(templateSource('bash'));
    expect(d.getSteps()).toHaveLength(1);
    const out = d.stringify();
    expect(out).toContain('name: solo');
    expect(out).toContain('name: "Build static version of microCI"');
  });

  it('fills an empty steps value in place', () => {
    const d = doc('name: solo\nsteps:\n');
    d.addStepsFromTemplate(templateSource('bash'));
    expect(d.getSteps()).toHaveLength(1);
    expect(d.stringify()).toContain('name: solo');
  });

  it('separates the inserted block from existing steps with a blank line', () => {
    const d = doc('name: solo\nsteps:\n  - name: only\n');
    d.addStepsFromTemplate(templateSource('bash'));
    expect(d.stringify()).toContain(
      'name: only\n\n  - name: "Build static version of microCI"',
    );
  });

  it('keeps a single blank line in front of a multi-step recipe', () => {
    const d = doc('name: solo\nsteps:\n  - name: only\n');
    d.addStepsFromTemplate(templateSource('cpp'));
    const out = d.stringify();
    expect(out).toContain(
      'name: only\n\n  - name: "Build C++ application using GCC"',
    );
    // Exactly one blank line at the seam (the template keeps its own
    // internal spacing between steps).
    expect(out).not.toMatch(/name: only\n\n\n/);
  });

  it('does not add a blank line when inserting into an empty pipeline', () => {
    const d = doc('name: solo\n');
    d.addStepsFromTemplate(templateSource('bash'));
    expect(d.stringify()).not.toMatch(/\n\n\s*- name: /);
  });

  it('round-trips the inserted blank line', () => {
    const d = doc('name: solo\nsteps:\n  - name: only\n');
    d.addStepsFromTemplate(templateSource('bash'));
    const out = d.stringify();
    const reparsed = PipelineDocumentImpl.parse(out);
    if (!reparsed.ok) throw new Error('stringified output failed to parse');
    expect(reparsed.document.stringify()).toBe(out);
  });

  it('rejects a template that does not parse without modifying the document', () => {
    const d = doc();
    expect(() => d.addStepsFromTemplate('steps: [')).toThrow(OperationError);
    expect(() => d.addStepsFromTemplate('steps: [')).toThrow(/could not be parsed/);
    expect(d.isModified()).toBe(false);
    expect(d.getSteps()).toHaveLength(2);
  });

  it('rejects templates without a non-empty steps sequence', () => {
    const d = doc();
    expect(() => d.addStepsFromTemplate('name: x\n')).toThrow(
      /non-empty 'steps' sequence/,
    );
    expect(() => d.addStepsFromTemplate('steps: build\n')).toThrow(
      /non-empty 'steps' sequence/,
    );
    expect(() => d.addStepsFromTemplate('steps: []\n')).toThrow(
      /non-empty 'steps' sequence/,
    );
    expect(() => d.addStepsFromTemplate('- one\n- two\n')).toThrow(
      /does not contain a mapping/,
    );
    expect(d.isModified()).toBe(false);
  });
});

describe('STEP_TEMPLATES', () => {
  it('is sorted and holds unique plugin names', () => {
    const names = STEP_TEMPLATES.map((entry) => entry.plugin);
    expect(names.length).toBeGreaterThan(0);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
    expect(new Set(names).size).toBe(names.length);
  });

  it('bundles every template parseable with at least one step', () => {
    for (const entry of STEP_TEMPLATES) {
      const parsed = PipelineDocumentImpl.parse(entry.source);
      if (!parsed.ok) {
        throw new Error(`${entry.plugin} failed to parse: ${parsed.error.message}`);
      }
      expect(parsed.document.getSteps().length, entry.plugin).toBeGreaterThan(0);
    }
  });

  it('inserts every bundled template through addStepsFromTemplate', () => {
    for (const entry of STEP_TEMPLATES) {
      const parsed = PipelineDocumentImpl.parse(entry.source);
      if (!parsed.ok) {
        throw new Error(`${entry.plugin} failed to parse: ${parsed.error.message}`);
      }
      const expected = parsed.document.getSteps().length;
      const d = doc();
      d.addStepsFromTemplate(entry.source);
      expect(d.getSteps(), entry.plugin).toHaveLength(2 + expected);
    }
  });
});