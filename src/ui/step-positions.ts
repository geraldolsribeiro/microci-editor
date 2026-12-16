/**
 * Locate steps inside a raw YAML source string.
 *
 * The pipeline document keeps `steps` as a sequence; every step starts at the
 * dash of its item (usually the same line as its `name:` key). Only dashes at
 * the sequence items' own indentation count — nested lists inside a step
 * (`volumes:`, plugin `items:`, …) are indented deeper and must never shift
 * the count.
 *
 * Pure string function so it can be unit-tested without CodeMirror or the
 * engine; the editor calls it with `view.state.doc.toString()`.
 */
export function findStepOffset(source: string, stepIndex: number): number | null {
  if (!Number.isInteger(stepIndex) || stepIndex < 0) return null;

  const lines = source.split('\n');
  const lineStarts: number[] = [];
  let offset = 0;
  for (const line of lines) {
    lineStarts.push(offset);
    offset += line.length + 1; // +1 for the '\n' separator
  }

  const indentOf = (line: string): number => line.length - line.trimStart().length;
  const isSkippable = (line: string): boolean => {
    const trimmed = line.trim();
    return trimmed === '' || trimmed.startsWith('#');
  };
  const startsWithDash = (line: string): boolean => /^-(\s|$)/.test(line.trimStart());

  // 1. Find the top-level `steps:` key.
  let stepsLine = -1;
  for (let i = 0; i < lines.length; i += 1) {
    if (/^steps\s*:/.test(lines[i] ?? '')) {
      stepsLine = i;
      break;
    }
  }
  if (stepsLine < 0) return null;

  // 2. The first content line under `steps:` must be a sequence item. The
  //    items' indentation is whatever that dash uses — block sequences may
  //    sit at the same indentation as the key (`steps:\n- name: a`) or be
  //    indented (`steps:\n  - name: a`).
  let itemIndent = -1;
  for (let i = stepsLine + 1; i < lines.length; i += 1) {
    const line = lines[i] ?? '';
    if (isSkippable(line)) continue;
    if (!startsWithDash(line)) break; // sibling key, mapping, or flow value
    itemIndent = indentOf(line);
    break;
  }
  if (itemIndent < 0) return null;

  // 3. Count the sequence items at exactly that indentation. Deeper lines
  //    belong to the current step (nested lists, continuation scalars); a
  //    non-dash line at the items' indentation ends the sequence.
  let seen = 0;
  for (let i = stepsLine + 1; i < lines.length; i += 1) {
    const line = lines[i] ?? '';
    if (isSkippable(line)) continue;
    const indent = indentOf(line);
    if (indent < itemIndent) break; // left the steps sequence
    if (indent === itemIndent) {
      if (!startsWithDash(line)) break; // sibling content at the items' level
      if (seen === stepIndex) return lineStarts[i] ?? null;
      seen += 1;
    }
  }
  return null;
}