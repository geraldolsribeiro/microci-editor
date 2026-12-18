/**
 * Guide-pane section listing every toolbar button, what it does, and the
 * mode where it is enabled, plus a paragraph naming the mode the app is
 * currently running in.
 *
 * The glyphs are the very same lucide-react components the toolbar renders
 * (see Toolbar.tsx) — one source of truth, no duplicated SVG markup.
 */

import {
  ClipboardCopy,
  Download,
  FilePlus,
  FolderOpen,
  Redo2,
  RefreshCw,
  Save,
  Settings,
  Undo2,
  Upload,
} from 'lucide-react';

import type { EditorMode } from '../storage/configuration.js';

interface ToolbarButtonInfo {
  icon: typeof FilePlus;
  name: string;
  description: string;
  /** Where the button is enabled. */
  enabledIn: string;
}

const TOOLBAR_BUTTONS: readonly ToolbarButtonInfo[] = [
  {
    icon: FilePlus,
    name: 'New',
    description: 'Start a fresh configuration',
    enabledIn: 'Standalone only',
  },
  {
    icon: FolderOpen,
    name: 'Open',
    description: 'Open a configuration from disk',
    enabledIn: 'Standalone only',
  },
  {
    icon: Upload,
    name: 'Import YAML file',
    description: 'Bring a YAML file in as the current document',
    enabledIn: 'Standalone only',
  },
  {
    icon: Save,
    name: 'Save',
    description:
      'Store the current configuration — embedded mode writes the pipeline file on disk; standalone mode stores the browser draft',
    enabledIn: 'Both modes',
  },
  {
    icon: Download,
    name: 'Download YAML',
    description: 'Download the current pipeline as a YAML file',
    enabledIn: 'Both modes',
  },
  {
    icon: RefreshCw,
    name: 'Reload from storage',
    description: 'Discard unsaved changes and reload from storage',
    enabledIn: 'Both modes',
  },
  {
    icon: Undo2,
    name: 'Undo',
    description: 'Undo the last edit',
    enabledIn: 'Both modes',
  },
  {
    icon: Redo2,
    name: 'Redo',
    description: 'Redo the last undone edit',
    enabledIn: 'Both modes',
  },
  {
    icon: ClipboardCopy,
    name: 'Copy YAML',
    description: 'Copy the current YAML to the clipboard',
    enabledIn: 'Both modes',
  },
  {
    icon: Settings,
    name: 'Settings',
    description: 'Open the editor settings',
    enabledIn: 'Both modes',
  },
];

function currentModeNote(mode: EditorMode): string {
  return mode === 'embedded'
    ? 'embedded — this editor was started by microCI --editor. Saving writes back to the project pipeline file on disk, with revision-conflict protection.'
    : 'standalone — this editor was opened by itself in the browser. Your pipeline is kept as a draft in browser storage; use Import and Download to move files in and out.';
}

export function GuideModeSection({ mode }: { mode: EditorMode }) {
  return (
    <section aria-label="Toolbar buttons and modes">
      <h2 id="guide-toolbar-buttons">Toolbar buttons and modes</h2>
      <table>
        <thead>
          <tr>
            {/* Empty header: the column exists only to show the icon. */}
            <th aria-label="Icon" />
            <th>Command description</th>
            <th>Mode</th>
          </tr>
        </thead>
        <tbody>
          {TOOLBAR_BUTTONS.map(({ icon: Icon, name, description, enabledIn }) => (
            <tr key={name}>
              <td>
                <Icon width={14} height={14} aria-hidden />
              </td>
              <td>
                <strong>{name}</strong> — {description}
              </td>
              <td>{enabledIn}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        <strong>Current mode:</strong> {currentModeNote(mode)}
      </p>
    </section>
  );
}
