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

  console.log(`Wrote ${outPath} (${code.length} bytes of code)`);
}

const isMain = process.argv[1] && import.meta.url === `file://${process.argv[1]}`;
if (isMain) main();