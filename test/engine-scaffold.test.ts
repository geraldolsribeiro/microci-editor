import { describe, expect, it } from 'vitest';

import { PipelineDocumentImpl, parsePath } from '../src/engine/index.js';

describe('engine public API', () => {
  it('exports the document engine and path parser', () => {
    expect(typeof PipelineDocumentImpl.parse).toBe('function');
    expect(parsePath('steps[0].name')).toHaveLength(3);
  });
});