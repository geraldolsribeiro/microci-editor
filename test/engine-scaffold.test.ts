import { describe, expect, it } from 'vitest';

import { ENGINE_NAME } from '../src/engine/index.js';

describe('engine scaffold', () => {
  it('exposes the engine module', () => {
    expect(ENGINE_NAME).toBe('microci-editor/engine');
  });
});