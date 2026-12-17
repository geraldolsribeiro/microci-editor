/**
 * The YAML document engine core: parse, read, and write microCI
 * configuration files through the `yaml` Document AST.
 *
 * Invariants (see AGENTS.md):
 * - The AST is authoritative; never round-trip through JSON.
 * - Scalars are edited in place to preserve style.
 * - Invalid operations throw without mutating the document.
 */

import {
  isAlias,
  isCollection,
  isMap,
  Pair,
  isScalar,
  isSeq,
  parseDocument,
  YAMLMap,
  YAMLSeq,
  YAMLWarning,
  type Document,
  type Node,
  type Scalar,
} from 'yaml';

import { cloneNode } from './node-clone.js';

import {
  OperationError,
  PathNotFoundError,
  PipelineParseError,
  type ParseResult,
} from './errors.js';
import { childPath, formatPath, parsePath, type PathSegment } from './path.js';

export interface PipelineDocument {
  /** Original YAML source, retained for recovery and unchanged exports. */
  getOriginalSource(): string;

  /** Whether any mutating operation has been applied since parse. */
  isModified(): boolean;

  /** Parser warnings collected during parse (non-fatal). */
  getWarnings(): readonly string[];

  /** The whole document as plain, alias-resolved JavaScript data. */
  /**
   * Convert the document to plain, alias-resolved JavaScript data.
   *
   * @param aliasLimit Optional cap on alias resolutions (defaults to
   *   {@link PipelineDocumentImpl.MAX_ALIAS_RESOLUTIONS}); exceeded caps
   *   throw {@link OperationError} without mutating the document.
   */
  toPlain(aliasLimit?: number): unknown;

  /** Serialize the document. Unmodified documents export their original source. */
  stringify(): string;

  /** Whether a path addresses an existing node. */
  has(path: string): boolean;

  /**
   * Read the value at `path` as plain, alias-resolved JavaScript data
   * (a deep copy; mutating it never affects the document).
   *
   * @throws {PathParseError} malformed path.
   * @throws {PathNotFoundError} path does not exist.
   * @throws {OperationError} path traverses an alias in a non-readable way.
   */
  getValue(path: string): unknown;

  /**
   * Set the value at an existing `path`. Primitive values edit the existing
   * scalar node in place (preserving quoting style and comments); collections
   * replace the node. The key must already exist — this method never creates
   * keys, so it cannot corrupt or reshape the document by accident.
   *
   * @throws {PathParseError} malformed path.
   * @throws {PathNotFoundError} path (including parent) does not exist.
   * @throws {OperationError} target is an alias, or value is unsupported.
   */
  setValue(path: string, value: unknown): void;

  /**
   * Set the value at `path`, creating the mapping key when it does not exist.
   * When the path already exists this behaves exactly like `setValue`.
   * New keys are appended at the end of their mapping; sequence parents are
   * rejected because creating list items is `addStep`/`duplicateStep`'s job.
   *
   * @throws {PathParseError} malformed path.
   * @throws {PathNotFoundError} the parent path does not exist.
   * @throws {OperationError} parent is not a mapping, or value is unsupported.
   */
  setOrCreate(path: string, value: unknown): void;

  /**
   * Remove the mapping key (or sequence item) at `path`. The entry, its
   * value, and any comments attached to it are removed together; sibling
   * entries keep their order, comments, and formatting.
   *
   * @throws {PathParseError} malformed path.
   * @throws {PathNotFoundError} the key does not exist.
   * @throws {OperationError} path is the document root or an alias.
   */
  removeKey(path: string): void;

  // ---- pipeline steps ----

  /** Read-only summary of `steps`, in document order. */
  getSteps(): readonly StepSummary[];

  /**
   * Ensure a `steps` sequence exists. Creates the root mapping and the
   * `steps` key when absent, and replaces an empty `steps` value with a new
   * sequence. No-op when `steps` is already a sequence.
   *
   * @throws {OperationError} `steps` exists in an incompatible shape, or the
   * root is not a mapping.
   */
  ensureSteps(): void;

  /**
   * Adds a step to `steps`. `name` and `description` keys are placed first,
   * in that order, regardless of the order in `step`.
   */
  addStep(step: Record<string, unknown>, atIndex?: number): void;

  /** Removes the step at `index`. Throws if the index is out of range. */
  removeStep(index: number): void;

  /**
   * Inserts a deep copy of the step at `index` directly after it.
   * Anchors inside the copy are stripped.
   */
  duplicateStep(index: number): void;

  /** Moves the step at `from` to position `to` (index in the array after removal). */
  moveStep(from: number, to: number): void;

  /**
   * Appends every step defined by a template document to `steps`, creating
   * `steps` when absent. Template step items are deep-copied — comments,
   * scalar styles and key order are preserved, anchors are stripped — so a
   * recipe may insert several steps at once.
   *
   * @throws {OperationError} the template does not parse or does not define
   * a non-empty `steps` sequence. The document is left unmodified.
   */
  addStepsFromTemplate(templateSource: string): void;

  // ---- comments ----

  /**
   * Read the comments attached to the node at `path`. Returns `null` when the
   * node has no comments. For mapping values, a leading comment stored on the
   * key is also considered.
   */
  getComment(path: string): CommentInfo | null;

  /**
   * Set or remove comments on the node at `path`. Omitted fields are left
   * unchanged; `null` removes that comment. Text is stored with a single
   * leading space, matching the parser's convention.
   */
  setComment(path: string, comment: CommentInput): void;
}

/** Read-only summary of a pipeline step. */
export interface StepSummary {
  readonly index: number;
  readonly name: string | undefined;
}

/** Comments attached to a node, with surrounding whitespace trimmed. */
export interface CommentInfo {
  /** Comment before the node, on its own line(s). */
  readonly commentBefore: string | null;
  /** Trailing comment on the same line. */
  readonly comment: string | null;
}

/** Comment fields to set. Omitted fields are left unchanged; `null` removes. */
export interface CommentInput {
  readonly before?: string | null;
  readonly inline?: string | null;
}

export class PipelineDocumentImpl implements PipelineDocument {
  /**
   * Hard cap on accepted source size. Configurations are small text files;
   * this bounds parsing cost against untrusted input.
   */
  static readonly MAX_SOURCE_BYTES = 2 * 1024 * 1024;

  /**
   * Cap on alias resolutions during `toJS` conversion. Deeply recursive
   * alias graphs cannot expand infinitely (YAML rejects circular merges),
   * but the cap keeps a hostile file from exhausting memory.
   */
  static readonly MAX_ALIAS_RESOLUTIONS = 100_000;

  readonly #doc: Document;
  readonly #source: string;
  #modified = false;

  private constructor(source: string, doc: Document) {
    this.#doc = doc;
    this.#source = source;
  }

  /**
   * Parse a YAML source into a {@link PipelineDocument}.
   *
   * Parse failures are reported as a value, never thrown.
   */
  static parse(source: string): ParseResult<PipelineDocument> {
    const bytes = new TextEncoder().encode(source).length;
    if (bytes > PipelineDocumentImpl.MAX_SOURCE_BYTES) {
      return {
        ok: false,
        error: new PipelineParseError(
          `Source exceeds the maximum size of ${PipelineDocumentImpl.MAX_SOURCE_BYTES} bytes.`,
        ),
      };
    }
    // Duplicate keys are reported as warnings, not fatal errors: an editor
    // must still be able to open and fix an imperfect file.
    const doc = parseDocument(source, { uniqueKeys: false });
    const first = doc.errors[0];
    if (first !== undefined) {
      const linePos = 'linePos' in first ? first.linePos : undefined;
      const start = Array.isArray(linePos) ? linePos[0] : undefined;
      return {
        ok: false,
        error: new PipelineParseError(first.message, start?.line, start?.col),
      };
    }
    collectDuplicateKeyWarnings(doc);
    return { ok: true, document: new PipelineDocumentImpl(source, doc) };
  }

  getOriginalSource(): string {
    return this.#source;
  }

  isModified(): boolean {
    return this.#modified;
  }

  getWarnings(): readonly string[] {
    return this.#doc.warnings.map((warning) => String(warning.message));
  }

  toPlain(aliasLimit?: number): unknown {
    return nodeToPlain(this.#doc.contents, this.#doc, aliasLimit);
  }

  stringify(): string {
    return this.#modified ? this.#doc.toString() : this.#source;
  }

  has(path: string): boolean {
    try {
      this.#walk(parsePath(path), false);
      return true;
    } catch (error) {
      if (error instanceof PathNotFoundError) return false;
      throw error;
    }
  }

  getValue(path: string): unknown {
    const node = this.#walk(parsePath(path), true);
    return nodeToPlain(node, this.#doc);
  }

  setValue(path: string, value: unknown): void {
    const segments = parsePath(path);
    if (segments.length === 0) {
      throw new OperationError('Cannot replace the document root; use a path to a node.');
    }
    if (value === undefined) {
      throw new OperationError(`Cannot set undefined at "${path}".`);
    }

    const parent = this.#walk(segments.slice(0, -1), false);
    const last = segments[segments.length - 1] as PathSegment;
    const pathSoFar = childPath(formatPath(segments.slice(0, -1)), last);
    const child = this.#childOf(parent, last, pathSoFar);

    if (child === undefined) {
      throw new PathNotFoundError(path, 'no such key or index');
    }
    if (isAlias(child)) {
      throw new OperationError(
        `Cannot edit "${path}": it is an alias. Edit the anchor definition instead.`,
      );
    }

    if (isScalar(child) && isPrimitive(value)) {
      // Edit the scalar in place: preserves quoting style and comments.
      (child as Scalar).value = value;
    } else {
      const replacement = this.#doc.createNode(value);
      if (isMap(parent)) {
        const pair = this.#findPair(parent, last);
        if (pair === undefined) throw new PathNotFoundError(path, 'no such key');
        pair.value = replacement;
      } else if (isSeq(parent)) {
        const index = this.#seqIndexOf(parent, last, pathSoFar);
        parent.items[index] = replacement;
      } else {
        throw new PathNotFoundError(path, 'unreachable');
      }
    }

    this.#markModified();
  }

  setOrCreate(path: string, value: unknown): void {
    const segments = parsePath(path);
    if (segments.length === 0) {
      throw new OperationError('Cannot replace the document root; use a path to a node.');
    }
    if (value === undefined) {
      throw new OperationError(`Cannot set undefined at "${path}".`);
    }

    const parent = this.#walk(segments.slice(0, -1), false);
    if (!isMap(parent)) {
      throw new OperationError(
        `Cannot create "${path}": its parent is not a mapping.`,
      );
    }

    const last = segments[segments.length - 1] as PathSegment;
    const pathSoFar = childPath(formatPath(segments.slice(0, -1)), last);
    if (this.#childOf(parent, last, pathSoFar) !== undefined) {
      this.setValue(path, value);
      return;
    }

    if (last.type !== 'key') {
      throw new OperationError(`Cannot create sequence index "${pathSoFar}".`);
    }

    const items = parent.items as Pair[];
    items.push(new Pair(this.#doc.createNode(last.name), this.#doc.createNode(value)));
    this.#markModified();
  }

  removeKey(path: string): void {
    const segments = parsePath(path);
    if (segments.length === 0) {
      throw new OperationError('Cannot remove the document root.');
    }
    const parent = this.#walk(segments.slice(0, -1), false);
    const last = segments[segments.length - 1] as PathSegment;
    const pathSoFar = childPath(formatPath(segments.slice(0, -1)), last);

    if (isMap(parent)) {
      const pair = this.#findPair(parent, last);
      if (pair === undefined) throw new PathNotFoundError(path, 'no such key');
      const items = parent.items as Pair[];
      items.splice(items.indexOf(pair), 1);
    } else if (isSeq(parent)) {
      const index = this.#seqIndexOf(parent, last, pathSoFar);
      parent.items.splice(index, 1);
    } else {
      throw new PathNotFoundError(path, 'unreachable');
    }

    this.#markModified();
  }

  // ---- pipeline steps ----

  getSteps(): readonly StepSummary[] {
    const seq = this.#tryStepsSeq();
    if (!seq) return [];
    return seq.items.map((item, index) => ({
      index,
      name: stepName(item),
    }));
  }

  ensureSteps(): void {
    let root = this.#doc.contents;
    if (root === null) {
      root = new YAMLMap();
      this.#doc.contents = root;
    }
    if (!isMap(root)) {
      throw new OperationError('Root is not a mapping; cannot add steps.');
    }

    const pair = this.#findPair(root, { type: 'key', name: 'steps' });
    const existing = pair?.value ?? null;
    if (pair !== undefined && isSeq(existing)) return;
    if (
      existing !== null &&
      existing !== undefined &&
      !isScalar(existing)
    ) {
      throw new OperationError("'steps' exists but is not a sequence.");
    }
    if (isScalar(existing) && existing.value !== null) {
      throw new OperationError("'steps' exists but is not a sequence.");
    }

    const seq = new YAMLSeq();
    if (pair !== undefined) {
      pair.value = seq;
    } else {
      root.set('steps', seq);
    }
    this.#markModified();
  }

  addStep(step: Record<string, unknown>, atIndex?: number): void {
    const seq = this.#requireStepsSeq();
    const map = new YAMLMap();
    const preferred = ['name', 'description'].filter((key) => key in step);
    const ordered: ReadonlyArray<readonly [string, unknown]> = [
      ...preferred.map((key) => [key, step[key]] as const),
      ...Object.entries(step).filter(([key]) => !preferred.includes(key)),
    ];
    for (const [key, value] of ordered) {
      map.set(this.#doc.createNode(key), this.#doc.createNode(value));
    }
    const index = atIndex ?? seq.items.length;
    this.#assertStepIndex(seq, index, true);
    seq.items.splice(index, 0, map);
    this.#markModified();
  }

  removeStep(index: number): void {
    const seq = this.#requireStepsSeq();
    this.#assertStepIndex(seq, index, false);
    seq.items.splice(index, 1);
    this.#markModified();
  }

  duplicateStep(index: number): void {
    const seq = this.#requireStepsSeq();
    this.#assertStepIndex(seq, index, false);
    const item = seq.items[index] as Node;
    if (isAlias(item)) {
      throw new OperationError(`Cannot duplicate the alias at steps.${index}.`);
    }
    seq.items.splice(index + 1, 0, cloneNode(item));
    this.#markModified();
  }

  moveStep(from: number, to: number): void {
    const seq = this.#requireStepsSeq();
    this.#assertStepIndex(seq, from, false);
    this.#assertStepIndex(seq, to, false);
    if (from === to) return;
    const [item] = seq.items.splice(from, 1) as Node[];
    seq.items.splice(to, 0, item);
    this.#markModified();
  }

  addStepsFromTemplate(templateSource: string): void {
    const parsed = PipelineDocumentImpl.parse(templateSource);
    if (!parsed.ok) {
      throw new OperationError(`Template could not be parsed: ${parsed.error.message}`);
    }
    const templateRoot = (parsed.document as PipelineDocumentImpl).#doc.contents;
    if (!isMap(templateRoot)) {
      throw new OperationError('Template does not contain a mapping.');
    }
    const templateSteps = templateRoot.get('steps', true);
    if (!isSeq(templateSteps) || templateSteps.items.length === 0) {
      throw new OperationError("Template does not define a non-empty 'steps' sequence.");
    }

    this.ensureSteps();
    const seq = this.#requireStepsSeq();
    const hadSteps = seq.items.length > 0;
    const firstInserted = seq.items.length;
    for (const item of templateSteps.items) {
      seq.items.push(cloneNode(item as Node));
    }
    if (hadSteps) {
      // Separate the inserted block from the existing steps with a blank
      // line; the flag survives stringification and reparsing.
      (seq.items[firstInserted] as Node).spaceBefore = true;
    }
    this.#markModified();
  }

  #tryStepsSeq(): YAMLSeq | null {
    const root = this.#doc.contents;
    if (!isMap(root)) return null;
    const steps = root.get('steps', true);
    return isSeq(steps) ? steps : null;
  }

  #requireStepsSeq(): YAMLSeq {
    const seq = this.#tryStepsSeq();
    if (!seq) {
      throw new OperationError("Document has no 'steps' sequence to operate on.");
    }
    return seq;
  }

  #assertStepIndex(seq: YAMLSeq, index: number, insertAllowed: boolean): void {
    if (!Number.isInteger(index)) {
      throw new OperationError(`Step index must be an integer, got: ${index}.`);
    }
    const max = insertAllowed ? seq.items.length : seq.items.length - 1;
    if (index < 0 || index > max) {
      throw new OperationError(
        `Step index ${index} is out of range (0..${Math.max(max, 0)}).`,
      );
    }
  }

  // ---- comments ----

  getComment(path: string): CommentInfo | null {
    const segments = parsePath(path);
    if (segments.length === 0) {
      throw new OperationError('The document root has no addressable comments.');
    }
    const node = this.#walk(segments, true);
    if (isAlias(node)) {
      throw new OperationError(
        `Cannot read comments of "${path}": it is an alias. Read the anchor definition instead.`,
      );
    }

    let commentBefore = nodeAsRecord(node).commentBefore as string | undefined;
    if (commentBefore === undefined) {
      // A leading comment on a mapping value is often stored on its key.
      const parent = this.#tryParent(segments);
      if (parent && isMap(parent)) {
        const last = segments[segments.length - 1] as PathSegment;
        const keyNode = this.#findPair(parent, last)?.key;
        if (keyNode !== undefined && keyNode !== null) {
          commentBefore = nodeAsRecord(keyNode as Node).commentBefore as string | undefined;
        }
      }
    }
    const comment = nodeAsRecord(node).comment as string | undefined;

    if (commentBefore === undefined && comment === undefined) return null;
    return {
      commentBefore: commentBefore === undefined ? null : commentBefore.trim(),
      comment: comment === undefined ? null : comment.trim(),
    };
  }

  setComment(path: string, comment: CommentInput): void {
    const segments = parsePath(path);
    if (segments.length === 0) {
      throw new OperationError('Cannot set comments on the document root.');
    }
    if (comment.before === undefined && comment.inline === undefined) {
      throw new OperationError('setComment requires "before" and/or "inline".');
    }
    const node = this.#walk(segments, true);
    if (isAlias(node)) {
      throw new OperationError(
        `Cannot set comments on "${path}": it is an alias. Edit the anchor definition instead.`,
      );
    }

    const record = nodeAsRecord(node);
    if (comment.before !== undefined) {
      const text = toCommentText(comment.before, 'commentBefore');
      // For mapping values the parser stores the leading comment on the key;
      // follow that convention so exactly one comment is emitted.
      const parent = this.#tryParent(segments);
      const last = segments[segments.length - 1] as PathSegment;
      const pair = parent && isMap(parent) ? this.#findPair(parent, last) : undefined;
      if (pair) {
        nodeAsRecord(pair.key as Node).commentBefore = text;
      } else {
        record.commentBefore = text;
      }
    }
    if (comment.inline !== undefined) {
      record.comment = toCommentText(comment.inline, 'comment');
    }
    this.#markModified();
  }

  /** Parent node of the path, or null for the root / missing intermediates. */
  #tryParent(segments: readonly PathSegment[]): Node | null {
    if (segments.length <= 1) {
      return isMap(this.#doc.contents) || isSeq(this.#doc.contents)
        ? this.#doc.contents
        : null;
    }
    try {
      return this.#walk(segments.slice(0, -1), false);
    } catch {
      return null;
    }
  }

  #markModified(): void {
    this.#modified = true;
  }

  /** Resolve a path to its node. `allowAlias` follows aliases (read-only use). */
  #walk(segments: readonly PathSegment[], allowAlias: boolean): Node {
    let current: Node | null = this.#doc.contents;

    for (const [n, segment] of segments.entries()) {
      const soFar = formatPath(segments.slice(0, n + 1));
      const target =
        allowAlias && isAlias(current)
          ? (current.resolve(this.#doc) ?? null)
          : current;

      if (target === null || target === undefined) {
        throw new PathNotFoundError(soFar, 'node is empty');
      }

      if (isMap(target)) {
        const pair = this.#findPair(target, segment);
        if (pair === undefined) {
          throw new PathNotFoundError(soFar, 'no such key');
        }
        current = (pair.value as Node | null | undefined) ?? null;
      } else if (isSeq(target)) {
        const index = this.#seqIndexOf(target, segment, soFar);
        const item = target.items[index] as Node | undefined;
        if (item === undefined) {
          throw new PathNotFoundError(soFar, `sequence has only ${target.items.length} item(s)`);
        }
        current = item;
      } else {
        throw new PathNotFoundError(
          soFar,
          `cannot look up "${segmentLabel(segment)}" inside a scalar`,
        );
      }
    }

    if (current === null || current === undefined) {
      throw new PathNotFoundError(formatPath(segments), 'node is empty');
    }
    return current;
  }

  #childOf(parent: Node, segment: PathSegment, pathSoFar: string): Node | undefined {
    if (isMap(parent)) {
      return (this.#findPair(parent, segment)?.value as Node | null | undefined) ?? undefined;
    }
    if (isSeq(parent)) {
      try {
        const index = this.#seqIndexOf(parent, segment, pathSoFar);
        return parent.items[index] as Node | undefined;
      } catch (error) {
        if (error instanceof PathNotFoundError) return undefined;
        throw error;
      }
    }
    throw new PathNotFoundError(pathSoFar, 'parent is not a mapping or sequence');
  }

  #findPair(map: { items: Pair[] }, segment: PathSegment): Pair | undefined {
    if (segment.type !== 'key') return undefined;
    return map.items.find(
      (pair) => pair.key !== null && isScalar(pair.key) && pair.key.value === segment.name,
    );
  }

  #seqIndexOf(seq: { items: unknown[] }, segment: PathSegment, pathSoFar: string): number {
    let index: number;
    if (segment.type === 'index') {
      index = segment.index;
    } else if (/^\d+$/.test(segment.name)) {
      // `steps.0` is accepted as an alias for `steps[0]`.
      index = Number.parseInt(segment.name, 10);
    } else {
      throw new PathNotFoundError(pathSoFar, 'cannot use a name key on a sequence');
    }
    if (index < 0 || index >= seq.items.length) {
      throw new PathNotFoundError(pathSoFar, `index ${index} out of range (0..${seq.items.length - 1})`);
    }
    return index;
  }
}

function isPrimitive(value: unknown): boolean {
  return (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  );
}

function segmentLabel(segment: PathSegment): string {
  return segment.type === 'key' ? segment.name : `[${segment.index}]`;
}

/** Convert a node to plain, alias-resolved JavaScript data (deep copy). */
function nodeToPlain(
  node: Node | null,
  doc: Document,
  aliasLimit?: number,
): unknown {
  if (node === null) return null;
  try {
    return node.toJS(doc, {
      maxAliasCount:
        aliasLimit ?? PipelineDocumentImpl.MAX_ALIAS_RESOLUTIONS,
      mapAsMap: false,
    });
  } catch {
    // An alias graph too deep to resolve within the cap is refused rather
    // than partially expanded.
    throw new OperationError(
      'Alias resolution exceeded the safety limit; the document was not modified.',
    );
  }
}

/**
 * Scan every mapping for repeated string keys and record each duplicate as a
 * non-fatal warning, so editors can surface them without refusing to open
 * the file. Duplicate keys collapse during `toJS` (last wins), which would
 * otherwise hide the problem from validation.
 */
function collectDuplicateKeyWarnings(doc: Document): void {
  const walk = (node: Node | null | undefined): void => {
    if (node === null || node === undefined) return;
    if (isMap(node)) {
      const seen = new Set<string>();
      for (const entry of node.items) {
        const pair = entry as Pair;
        const keyName = scalarKeyName(pair.key as Node);
        if (keyName === undefined) continue;
        if (seen.has(keyName)) {
          const keyNode = pair.key as Node;
          const range = keyNode.range ?? [0, 0];
          const pos = positionAt(doc, range[0]);
          doc.warnings.push(
            new YAMLWarning(
              [range[0], range[1]],
              'DUPLICATE_KEY',
              `Duplicate key "${keyName}" at line ${pos.line}.`,
            ),
          );
        } else {
          seen.add(keyName);
        }
        walk(pair.value as Node | null | undefined);
      }
      return;
    }
    if (isSeq(node)) {
      for (const item of node.items) walk(item as Node | null | undefined);
    }
  };
  walk(doc.contents);
}

/** The key name of a scalar key node, or undefined for non-string keys. */
function scalarKeyName(key: Node): string | undefined {
  if (!isScalar(key)) return undefined;
  const value = key.value;
  return typeof value === 'string' ? value : undefined;
}

/** Convert a character offset into a 1-based line/column pair. */
function positionAt(doc: Document, offset: number): { line: number; col: number } {
  const source = doc.toString();
  let line = 1;
  let col = 1;
  const end = Math.min(offset, source.length);
  for (let i = 0; i < end; i += 1) {
    if (source[i] === '\n') {
      line += 1;
      col = 1;
    } else {
      col += 1;
    }
  }
  return { line, col };
}

function stepName(item: unknown): string | undefined {
  if (!isMap(item)) return undefined;
  const name = item.get('name', true);
  if (name !== null && name !== undefined && 'value' in name && !isCollection(name)) {
    return String(name.value);
  }
  return undefined;
}

function nodeAsRecord(node: Node): Record<string, unknown> {
  return node as unknown as Record<string, unknown>;
}

/** Normalize user comment text to the parser's " leading text" convention. */
function toCommentText(value: string | null, field: string): string | undefined {
  if (value === null) return undefined;
  const text = value.trim();
  if (text.length === 0) {
    throw new OperationError(`Cannot set an empty ${field}; pass null to remove it.`);
  }
  return ` ${text}`;
}