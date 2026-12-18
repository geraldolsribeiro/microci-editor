import { describe, expect, it } from 'vitest';

import { RevisionConflictError } from '../src/api/client.js';
import {
  EditorController,
  type EditorState,
} from '../src/application/editor-controller.js';
import type {
  Configuration,
  ConfigurationStorage,
  SaveResult,
} from '../src/storage/configuration.js';

const BASE = {
  identity: 'id-1',
  filename: 'pipeline.yml',
  source: 'steps:\n  - name: build\n    run: cargo build\n',
  writable: true,
};

class FakeStorage implements ConfigurationStorage {
  config: Configuration = { ...BASE };
  saves: Configuration[] = [];
  saveImpl: ((config: Configuration) => Promise<SaveResult>) | null = null;
  loadImpl: (() => Promise<Configuration>) | null = null;

  async load(): Promise<Configuration> {
    if (this.loadImpl) return this.loadImpl();
    return this.config;
  }

  async save(config: Configuration): Promise<SaveResult> {
    this.saves.push(config);
    if (this.saveImpl) return this.saveImpl(config);
    return { revision: `rev-${this.saves.length}` };
  }
}

function makeController(options?: { historyLimit?: number }) {
  const storage = new FakeStorage();
  const controller = new EditorController(storage, options);
  return { storage, controller };
}

function state(controller: EditorController): EditorState {
  return controller.getState();
}

describe('EditorController lifecycle', () => {
  it('starts empty and loads the configuration from storage', async () => {
    const { controller } = makeController();
    expect(state(controller).loading).toBe(true);
    expect(state(controller).source).toBe('');

    await controller.init();
    const s = state(controller);
    expect(s.loading).toBe(false);
    expect(s.source).toBe(BASE.source);
    expect(s.dirty).toBe(false);
    expect(s.config).toMatchObject({ identity: 'id-1', filename: 'pipeline.yml' });
  });

  it('reports a load failure without throwing', async () => {
    const { controller } = makeController();
    const storage = new FakeStorage();
    storage.loadImpl = () => Promise.reject(new Error('disk on fire'));
    const failing = new EditorController(storage);
    await failing.init();
    expect(state(failing).loading).toBe(false);
    expect(state(failing).loadError).toBe('disk on fire');
    expect(controller).toBeDefined();
  });

  it('openConfiguration replaces state and resets history', () => {
    const { controller } = makeController();
    controller.openConfiguration({ ...BASE });
    controller.applyCommand((d) => d.setValue('steps.0.run', 'cargo test'));
    controller.openConfiguration({ ...BASE, source: 'other: 1\n' });
    const s = state(controller);
    expect(s.source).toBe('other: 1\n');
    expect(s.dirty).toBe(false);
    expect(s.canUndo).toBe(false);
    expect(s.canRedo).toBe(false);
  });
});

describe('EditorController commands and dirty state', () => {
  it('applyCommand mutates the source and marks the document dirty', async () => {
    const { controller } = makeController();
    await controller.init();
    expect(controller.applyCommand((d) => d.setValue('steps.0.run', 'cargo test'))).toBe(true);
    const s = state(controller);
    expect(s.source).toContain('cargo test');
    expect(s.dirty).toBe(true);
    expect(s.actionError).toBeNull();
  });

  it('applyCommand refuses when the current source has a syntax error', async () => {
    const { controller } = makeController();
    controller.openConfiguration({ ...BASE, source: 'steps: [\n' });
    expect(state(controller).parseError).not.toBeNull();
    expect(controller.applyCommand((d) => d.setValue('steps.0.run', 'x'))).toBe(false);
    expect(state(controller).actionError).toContain('syntax error');
    expect(state(controller).source).toBe('steps: [\n');
  });

  it('setSource updates the source without validation refusal', () => {
    const { controller } = makeController();
    controller.openConfiguration({ ...BASE });
    controller.setSource('steps:\n  - name: typed\n');
    expect(state(controller).source).toContain('name: typed');
    expect(state(controller).dirty).toBe(true);
  });

  it('tracks dirty precisely against the last saved source', async () => {
    const { controller, storage } = makeController();
    await controller.init();
    controller.setSource('a: 1\n');
    expect(state(controller).dirty).toBe(true);
    await controller.save();
    expect(state(controller).dirty).toBe(false);
    controller.setSource('a: 2\n');
    expect(state(controller).dirty).toBe(true);
    expect(storage.saves).toHaveLength(1);
  });
});

describe('EditorController history', () => {
  it('undo/redo restores sources and preserves comments', async () => {
    const { controller } = makeController();
    const commented = [
      '# Build the thing.',
      'steps:',
      '  # Note.',
      '  - name: build',
      '    run: echo one',
      '',
    ].join('\n');
    controller.openConfiguration({ ...BASE, source: commented });

    controller.applyCommand((d) => d.addStep({ name: 'test', run: 'echo two' }));
    expect(state(controller).source).toContain('echo two');

    expect(controller.undo()).toBe(true);
    const undone = state(controller);
    expect(undone.source).toBe(commented);
    expect(undone.dirty).toBe(false);
    expect(undone.canRedo).toBe(true);

    expect(controller.redo()).toBe(true);
    expect(state(controller).source).toContain('echo two');
  });

  it('coalesces consecutive setSource calls into one undo entry', () => {
    const { controller } = makeController();
    const start = 'steps:\n  - name: a\n';
    controller.openConfiguration({ ...BASE, source: start });
    controller.setSource(start + '  - name: b\n', { coalesce: true });
    controller.setSource(start + '  - name: b\n  - name: c\n', { coalesce: true });
    expect(state(controller).canUndo).toBe(true);
    controller.undo();
    expect(state(controller).source).toBe(start);
    expect(state(controller).canRedo).toBe(true);
  });

  it('a new command clears the redo stack', async () => {
    const { controller } = makeController();
    controller.openConfiguration({ ...BASE });
    controller.applyCommand((d) => d.addStep({ name: 'one', run: 'x' }));
    controller.undo();
    expect(state(controller).canRedo).toBe(true);
    controller.applyCommand((d) => d.addStep({ name: 'two', run: 'x' }));
    expect(state(controller).canRedo).toBe(false);
  });

  it('caps the undo history and drops the oldest entries', () => {
    const { controller } = makeController({ historyLimit: 3 });
    controller.openConfiguration({ ...BASE, source: 'a: v0\n' });
    for (let i = 1; i <= 6; i += 1) {
      controller.applyCommand((d) => d.setValue('a', `v${i}`));
    }
    // Only the last 3 snapshots survive; undoing three times reaches 'a: v3'.
    expect(controller.undo()).toBe(true);
    expect(controller.undo()).toBe(true);
    expect(controller.undo()).toBe(true);
    expect(state(controller).source).toBe('a: v3\n');
    expect(controller.undo()).toBe(false);
  });
});

describe('EditorController save pipeline', () => {
  it('saves through storage and adopts the returned revision', async () => {
    const { controller, storage } = makeController();
    storage.config = { ...BASE, revision: 'rev-0' };
    await controller.init();
    controller.setSource('steps:\n  - name: changed\n');
    const ok = await controller.save();
    expect(ok).toBe(true);
    const s = state(controller);
    expect(s.dirty).toBe(false);
    expect(s.saving).toBe(false);
    expect(s.revision).toBe('rev-1');
    expect(storage.saves[0]?.source).toBe('steps:\n  - name: changed\n');
  });

  it('keeps the document dirty when edited during an in-flight save', async () => {
    const { controller } = makeController();
    await controller.init();
    const resolveRef: { fn?: (result: SaveResult) => void } = {};
    const storage = new FakeStorage();
    storage.saveImpl = () =>
      new Promise((resolve) => {
        resolveRef.fn = resolve;
      });
    const slow = new EditorController(storage);
    await slow.init();
    slow.setSource('first: 1\n');
    const savingPromise = slow.save();
    expect(state(slow).saving).toBe(true);
    slow.setSource('first: 2\n');
    resolveRef.fn?.({ revision: 'rev-9' });
    await savingPromise;
    expect(state(slow).dirty).toBe(true);
    expect(state(slow).source).toBe('first: 2\n');
    expect(state(slow).saving).toBe(false);
  });

  it('surfaces save failures as an action error and keeps the source', async () => {
    const { controller } = makeController();
    await controller.init();
    controller.setSource('a: 1\n');
    const storage = new FakeStorage();
    storage.saveImpl = () => Promise.reject(new Error('412 Precondition Failed'));
    const failing = new EditorController(storage);
    await failing.init();
    failing.setSource('a: 1\n');
    const ok = await failing.save();
    expect(ok).toBe(false);
    const s = state(failing);
    expect(s.actionError).toContain('412');
    expect(s.dirty).toBe(true);
    expect(s.source).toBe('a: 1\n');
    expect(s.saving).toBe(false);
  });

  it('refuses to save invalid YAML', async () => {
    const { controller, storage } = makeController();
    await controller.init();
    controller.setSource('steps: [\n');
    const ok = await controller.save();
    expect(ok).toBe(false);
    expect(state(controller).actionError).toContain('syntax error');
    expect(storage.saves).toHaveLength(0);
  });

  it('refuses to save a read-only configuration', async () => {
    const { controller, storage } = makeController();
    storage.config = { ...BASE, writable: false };
    await controller.init();
    const ok = await controller.save();
    expect(ok).toBe(false);
    expect(state(controller).actionError).toContain('read-only');
    expect(storage.saves).toHaveLength(0);
  });

  it('sends the updated revision on the next save (no false 412 after a save)', async () => {
    const storage = new FakeStorage();
    // Emulates the server: rejects any save whose revision is stale.
    let serverCount = 0;
    storage.config = { ...BASE, revision: 'server-0' };
    storage.saveImpl = (config) => {
      if (config.revision !== `server-${serverCount}`) {
        throw new RevisionConflictError({
          serverRevision: `server-${serverCount}`,
          serverSource: BASE.source,
        });
      }
      serverCount += 1;
      return Promise.resolve({ revision: `server-${serverCount}` });
    };
    const controller = new EditorController(storage);
    await controller.init();

    controller.setSource('steps:\n  - name: one\n');
    expect(await controller.save()).toBe(true);
    expect(state(controller).conflict).toBeNull();

    controller.setSource('steps:\n  - name: one\n  - name: two\n');
    expect(await controller.save()).toBe(true);
    expect(state(controller).conflict).toBeNull();
    expect(storage.saves).toHaveLength(2);
    expect(storage.saves[1]?.revision).toBe('server-1');
    expect(state(controller).revision).toBe('server-2');
  });

  it('guards against concurrent saves', async () => {
    const { controller } = makeController();
    await controller.init();
    const resolveRef: { fn?: (result: SaveResult) => void } = {};
    const storage = new FakeStorage();
    storage.saveImpl = () =>
      new Promise((resolve) => {
        resolveRef.fn = resolve;
      });
    const slow = new EditorController(storage);
    await slow.init();
    const first = slow.save();
    const second = await slow.save();
    expect(second).toBe(false);
    resolveRef.fn?.({});
    await first;
    expect(storage.saves).toHaveLength(1);
  });
});
describe('EditorController revision conflicts (412)', () => {
  function conflictStorage(): FakeStorage {
    const storage = new FakeStorage();
    storage.saveImpl = () => {
      throw new RevisionConflictError({
        serverRevision: 'server-rev',
        serverSource: 'steps:\n  - name: from-server\n',
      });
    };
    return storage;
  }

  it('captures the conflict in state instead of a generic error', async () => {
    const storage = conflictStorage();
    const controller = new EditorController(storage);
    await controller.init();
    controller.setSource('mine: true');

    await controller.save();

    const s = controller.getState();
    expect(s.conflict).toEqual({
      serverRevision: 'server-rev',
      serverSource: 'steps:\n  - name: from-server\n',
    });
    expect(s.actionError).toBeNull();
    expect(s.dirty).toBe(true);
  });

  it('keep-local acknowledges the server revision so the next save goes through', async () => {
    const storage = new FakeStorage();
    let sawConflict = false;
    storage.saveImpl = (config) => {
      if (!sawConflict) {
        sawConflict = true;
        throw new RevisionConflictError({
          serverRevision: 'server-rev',
          serverSource: 'theirs: true\n',
        });
      }
      if (config.revision !== 'server-rev') {
        throw new RevisionConflictError({
          serverRevision: 'server-rev',
          serverSource: 'theirs: true\n',
        });
      }
      return Promise.resolve({ revision: 'server-rev-2' });
    };
    const controller = new EditorController(storage);
    await controller.init();
    controller.setSource('mine: true\n');
    await controller.save();
    expect(state(controller).conflict).not.toBeNull();

    controller.resolveConflict('keep-local');
    expect(await controller.save()).toBe(true);
    expect(state(controller).conflict).toBeNull();
    expect(storage.saves).toHaveLength(2);
    expect(storage.saves[1]?.revision).toBe('server-rev');
    expect(state(controller).revision).toBe('server-rev-2');
  });

  it('reload-server adopts the server source and clears dirty', async () => {
    const storage = conflictStorage();
    const controller = new EditorController(storage);
    await controller.init();
    controller.setSource('mine: true');
    await controller.save();

    controller.resolveConflict('reload-server');

    const s = controller.getState();
    expect(s.conflict).toBeNull();
    expect(s.source).toBe('steps:\n  - name: from-server\n');
    expect(s.dirty).toBe(false);
    expect(s.revision).toBe('server-rev');
    expect(s.canUndo).toBe(false);
  });

  it('keep-local acknowledges the server revision but stays dirty', async () => {
    const storage = conflictStorage();
    const controller = new EditorController(storage);
    await controller.init();
    controller.setSource('mine: true');
    await controller.save();

    controller.resolveConflict('keep-local');

    const s = controller.getState();
    expect(s.conflict).toBeNull();
    expect(s.source).toBe('mine: true');
    expect(s.dirty).toBe(true);
    expect(s.revision).toBe('server-rev');
  });

  it('resolveConflict is a no-op without a pending conflict', () => {
    const controller = new EditorController(new FakeStorage());
    expect(() => controller.resolveConflict('keep-local')).not.toThrow();
    expect(() => controller.resolveConflict('reload-server')).not.toThrow();
  });

  it('a successful save clears a previously captured conflict', async () => {
    const storage = conflictStorage();
    const controller = new EditorController(storage);
    await controller.init();
    controller.setSource('mine: true');
    await controller.save();
    expect(controller.getState().conflict).not.toBeNull();

    storage.saveImpl = () => Promise.resolve({ revision: 'r-later' });
    await controller.save();

    const s = controller.getState();
    expect(s.conflict).toBeNull();
    expect(s.revision).toBe('r-later');
  });
});
