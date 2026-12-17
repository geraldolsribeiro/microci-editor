import { isCollection, isPair, isScalar, type Node } from 'yaml';

/**
 * Deep-clones a YAML node for insertion at another position, preserving
 * comments, spacing, scalar styles, and aliases — but stripping anchors,
 * so a duplicated subtree never shadows the anchor it was cloned from.
 */
export function cloneNode(node: Node): Node {
  const cloned = node.clone() as Node;
  stripAnchors(cloned);
  return cloned;
}

function stripAnchors(value: unknown): void {
  if (isPair(value)) {
    stripAnchors(value.key);
    stripAnchors(value.value);
    return;
  }
  if (!isScalar(value) && !isCollection(value)) return;
  if (value.anchor !== undefined) {
    delete value.anchor;
  }
  if (isCollection(value)) {
    for (const item of value.items) {
      stripAnchors(item);
    }
  }
}