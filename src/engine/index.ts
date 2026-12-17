/**
 * microCI Editor — YAML document engine.
 *
 * Standalone, comment-preserving editing of microCI YAML workflows.
 * This module must never import React or browser APIs.
 */

export {
  PipelineDocumentImpl,
  type CommentInfo,
  type CommentInput,
  type PipelineDocument,
  type StepSummary,
} from './document.js';
export {
  OperationError,
  PathNotFoundError,
  PipelineParseError,
  type ParseResult,
  type ValidationIssue,
} from './errors.js';
export {
  PathParseError,
  childPath,
  formatPath,
  parsePath,
  type PathSegment,
} from './path.js';