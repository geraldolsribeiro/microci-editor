#!/usr/bin/env node
// Compiles schema/microci-pipeline.schema.json into a self-contained,
// precompiled Ajv standalone validator (src/generated/pipeline-validator.js).
//
// Why: the production bundle must be CSP-safe. Runtime Ajv code generation
// relies on `new Function`, which a strict Content-Security-Policy forbids.
// Precompiled standalone validators contain only static code.
//
// The generated file is committed; re-run this script after schema changes:
//   npm run compile-schema

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const schemaPath = join(repoRoot, 'schema', 'microci-pipeline.schema.json');
const outDir = join(repoRoot, 'src', 'generated');
const outPath = join(outDir, 'pipeline-validator.js');
const dtsPath = join(outDir, 'pipeline-validator.d.ts');
const catalogPath = join(outDir, 'plugin-catalog.ts');

export const HEADER = `// Generated file — do not edit by hand.
// Regenerate with: npm run compile-schema
// Source schema: schema/microci-pipeline.schema.json
`;

// Standalone output may reference Ajv runtime helpers through `require(...)`,
// which is not valid in an ES module bundle. Inline the (small) helper
// implementations instead so the generated file is fully self-contained.
const RUNTIME_HELPERS = {
  'require("ajv/dist/runtime/ucs2length").default': `function ucs2length(str) {
  const len = str.length;
  let length = 0;
  let pos = 0;
  let value;
  while (pos < len) {
    length++;
    value = str.charCodeAt(pos++);
    if (value >= 0xd800 && value <= 0xdbff && pos < len) {
      value = str.charCodeAt(pos);
      if ((value & 0xfc00) === 0xdc00) pos++;
    }
  }
  return length;
}`,
};

/**
 * Compile a JSON schema into a fully self-contained ESM validator module body.
 * @param {unknown} schema - the JSON schema to precompile
 * @returns {string} the generated module code (without the header comment)
 */
export function generateValidatorCode(schema) {
  const Ajv2020 = require('ajv/dist/2020');
  const standaloneCode = require('ajv/dist/standalone').default;

  const ajv = new Ajv2020({
    allErrors: true,
    code: { source: true, esm: true },
  });
  const validate = ajv.compile(schema);
  let code = standaloneCode(ajv, validate);

  for (const [expr, replacement] of Object.entries(RUNTIME_HELPERS)) {
    if (code.includes(expr)) {
      code = code.replaceAll(expr, replacement);
    }
  }

  if (/require\(|\bimport\s/.test(code)) {
    throw new Error(
      'generated validator still references external modules; add an inline replacement in scripts/compile-schema.mjs',
    );
  }
  return code;
}

// ---------------------------------------------------------------------------
// Plugin catalog generation
//
// Derives the structured-editing catalog for every known plugin directly from
// $defs.plugins in the schema, so the schema and the UI can never drift apart.
// ---------------------------------------------------------------------------

const MULTILINE_KEYS = new Set(['bash', 'sh', 'run']);

function humanize(key) {
  return key
    .replaceAll(/[-_]+/g, ' ')
    .replaceAll(/\b\w/g, (c) => c.toUpperCase());
}

function refName(subschema) {
  const ref = subschema?.$ref;
  if (typeof ref === 'string' && ref.startsWith('#/$defs/')) return ref.slice('#/$defs/'.length);
  return null;
}

/** Infer the editor control kind for one plugin property subschema. */
export function inferFieldKind(key, subschema) {
  if (MULTILINE_KEYS.has(key)) return 'multiline';
  const types = new Set();
  const queue = [subschema];
  while (queue.length > 0) {
    const node = queue.shift();
    if (!node || typeof node !== 'object') continue;
    if (refName(node) === 'stringList') types.add('array');
    if (typeof node.type === 'string') types.add(node.type);
    for (const branch of node.anyOf ?? node.oneOf ?? node.allOf ?? []) queue.push(branch);
  }
  if (types.has('boolean')) return 'boolean';
  if (types.has('array')) {
    // A list of plain strings renders as the string-list control.
    const items = collectListItems(subschema);
    if (items !== null && [...items].every((t) => t === 'string')) return 'string-list';
    return 'freeform';
  }
  if (types.has('number')) return 'number';
  if (types.has('string')) return 'text';
  return 'freeform';
}

/** Collect the `type` names of list items, or null when not a string list. */
function collectListItems(subschema) {
  const seen = new Set();
  let sawList = false;
  const queue = [subschema];
  while (queue.length > 0) {
    const node = queue.shift();
    if (!node || typeof node !== 'object') continue;
    if (refName(node) === 'stringList') {
      sawList = true;
      continue;
    }
    if (node.type === 'array' && node.items) {
      sawList = true;
      const items = node.items.anyOf ? node.items.anyOf : [node.items];
      for (const item of items) {
        if (item?.type === 'null') continue;
        if (typeof item?.type === 'string') seen.add(item.type);
        else if (refName(item) !== 'stringList') return null;
      }
      continue;
    }
    if (node.type === 'string' || node.type === 'null') continue; // scalar alternative alongside a list is fine
    for (const branch of node.anyOf ?? node.oneOf ?? []) queue.push(branch);
  }
  return sawList ? seen : null;
}

function describeProperty(key, subschema) {
  if (typeof subschema?.description === 'string') return subschema.description;
  const anyOf = subschema?.anyOf ?? [];
  for (const branch of anyOf) {
    if (typeof branch?.description === 'string') return branch.description;
  }
  return undefined;
}

/** Generate the committed src/generated/plugin-catalog.ts module body. */
export function generatePluginCatalogCode(schema) {
  const plugins = schema?.$defs?.plugins;
  if (!plugins || typeof plugins !== 'object') {
    throw new Error('schema has no $defs.plugins; cannot generate the plugin catalog');
  }

  const entries = Object.keys(plugins)
    .sort()
    .map((name) => {
      const properties = plugins[name]?.properties ?? {};
      const fields = Object.keys(properties)
        .sort()
        .map((key) => {
          const subschema = properties[key];
          const description = describeProperty(key, subschema);
          const field = {
            key,
            label: humanize(key),
            kind: inferFieldKind(key, subschema),
          };
          if (description !== undefined) field.description = description;
          return field;
        });
      return { name, fields };
    });

  const lines = [
    'export type PluginFieldKind =',
    "  | 'text'",
    "  | 'multiline'",
    "  | 'boolean'",
    "  | 'number'",
    "  | 'string-list'",
    "  | 'freeform';",
    '',
    'export interface PluginFieldDescriptor {',
    '  readonly key: string;',
    '  readonly label: string;',
    '  readonly kind: PluginFieldKind;',
    '  readonly description?: string;',
    '}',
    '',
    'export interface PluginCatalogEntry {',
    '  readonly name: string;',
    '  readonly fields: readonly PluginFieldDescriptor[];',
    '}',
    '',
    '/** Every plugin the schema knows about, with its editable fields. */',
    'export const PLUGIN_CATALOG: readonly PluginCatalogEntry[] = [',
  ];

  for (const entry of entries) {
    lines.push('  {');
    lines.push(`    name: ${JSON.stringify(entry.name)},`);
    lines.push('    fields: [');
    for (const field of entry.fields) {
      const parts = [
        `key: ${JSON.stringify(field.key)}`,
        `label: ${JSON.stringify(field.label)}`,
        `kind: ${JSON.stringify(field.kind)}`,
      ];
      if (field.description !== undefined) parts.push(`description: ${JSON.stringify(field.description)}`);
      lines.push(`      { ${parts.join(', ')} },`);
    }
    lines.push('    ],');
    lines.push('  },');
  }

  lines.push('];');
  lines.push('');
  lines.push('/** Plugin names in catalog order. */');
  lines.push('export const PLUGIN_NAMES: readonly string[] = PLUGIN_CATALOG.map((entry) => entry.name);');
  lines.push('');

  return lines.join('\n');
}

function main() {
  const schema = JSON.parse(readFileSync(schemaPath, 'utf8'));
  const code = generateValidatorCode(schema);

  mkdirSync(outDir, { recursive: true });
  writeFileSync(outPath, `${HEADER}${code}\n`, 'utf8');
  writeFileSync(
    dtsPath,
    `${HEADER}import type { ValidateFunction } from 'ajv';

export declare const validate: ValidateFunction;
export default validate;
`,
    'utf8',
  );

  const catalog = generatePluginCatalogCode(schema);
  writeFileSync(catalogPath, `${HEADER}${catalog}`, 'utf8');

  console.log(`Wrote ${outPath} (${code.length} bytes of code)`);
  console.log(`Wrote ${catalogPath} (${catalog.length} bytes of code)`);
}

const isMain = process.argv[1] && import.meta.url === `file://${process.argv[1]}`;
if (isMain) main();