/**
 * Guide pane: teaches the user how to hand-edit the YAML file. With no step
 * selected (or a document that does not parse) it shows a short overview;
 * with a step selected it shows that step's plugin documentation, imported
 * from the upstream microCI mkdocs build (see scripts/import-plugin-docs.mjs).
 *
 * The fragments are trusted bundled HTML; the only user-controlled strings
 * (step name, plugin name) are escaped before interpolation.
 */

import { useMemo } from 'react';

import type { PipelineDocument } from '../engine/index.js';
import type { EditorMode } from '../storage/configuration.js';
import { getPluginHelp } from '@/help/plugin-docs.js';
import { GuideModeSection } from './GuideModeSection.js';
import overviewHtml from '@/help/overview.html?raw';

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function pluginNameOf(doc: PipelineDocument, stepIndex: number): string | null {
  if (!doc.has(`steps.${stepIndex}.plugin`)) return null;
  const value = doc.getValue(`steps.${stepIndex}.plugin.name`);
  return typeof value === 'string' ? value : null;
}

const NO_PLUGIN_HINT = `<p>This step does not configure a plugin yet. microCI rejects
steps without a plugin, so add a <code>plugin</code> mapping with a
<code>name</code> key — for example:</p>
<pre><code class="language-yaml">plugin:
  name: bash
  bash: echo hello
</code></pre>`;

/**
 * Pure guide-content builder: returns the HTML fragment to render for the
 * current selection. Exported for unit tests.
 */
export function buildGuideHtml(
  doc: PipelineDocument | null,
  selectedStep: number | null,
): string {
  if (doc === null || selectedStep === null) return overviewHtml;

  const summary = doc.getSteps()[selectedStep];
  if (summary === undefined) return overviewHtml;

  const stepLabel = summary.name ?? '(unnamed step)';
  const heading = `<h2 id="guide-selected-step">Step ${selectedStep + 1}: ${escapeHtml(stepLabel)}</h2>`;

  const pluginName = pluginNameOf(doc, selectedStep);
  if (pluginName === null) {
    return `${heading}${NO_PLUGIN_HINT}${overviewHtml}`;
  }

  const pluginHeading = `<h3 id="guide-plugin">Plugin: <code>${escapeHtml(pluginName)}</code></h3>`;
  const docs = getPluginHelp(pluginName);
  if (docs === null) {
    return `${heading}${pluginHeading}<p>The upstream documentation has no page
for the <code>${escapeHtml(pluginName)}</code> plugin. Unknown plugin keys are
preserved in the file as-is; consult the microCI source or the plugin's own
documentation for its options.</p>${overviewHtml}`;
  }
  return `${heading}${pluginHeading}${docs}`;
}

export interface GuidePaneProps {
  document: PipelineDocument | null;
  selectedStep: number | null;
  /** Which mode the app runs in; the toolbar-buttons table names it. */
  mode?: EditorMode;
}

export function GuidePane({ document: doc, selectedStep, mode = 'standalone' }: GuidePaneProps) {
  const html = useMemo(() => buildGuideHtml(doc, selectedStep), [doc, selectedStep]);
  return (
    <div className="guide-content min-w-0">
      {/* Trusted content: bundled upstream fragments + escaped user strings. */}
      <div dangerouslySetInnerHTML={{ __html: html }} />
      <GuideModeSection mode={mode} />
    </div>
  );
}