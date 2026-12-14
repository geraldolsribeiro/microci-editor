/**
 * Editor toolbar (spec: Phase C/D). New/Open/Import/Reload/Settings are
 * wired by App; Save/Undo/Redo/Download/Copy act on the controller state.
 */

import {
  ClipboardCopy,
  FilePlus,
  FolderOpen,
  RefreshCw,
  Redo2,
  Save,
  Settings,
  Undo2,
  Upload,
} from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { EditorState } from '../application/editor-controller.js';

interface ToolbarProps {
  state: EditorState;
  /**
   * Whether local replacement (New / Open / Import) is allowed. Standalone:
   * yes; embedded: no — the server owns the configuration.
   */
  canReplace?: boolean;
  onNew: () => void;
  onOpen: () => void;
  onSave: () => void;
  onDownload: () => void;
  onReload: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onCopy: () => void;
  onSettings: () => void;
  copyFeedback: boolean;
}

export function Toolbar({
  state,
  canReplace = true,
  onNew,
  onOpen,
  onSave,
  onDownload,
  onReload,
  onUndo,
  onRedo,
  onCopy,
  onSettings,
  copyFeedback,
}: ToolbarProps) {
  return (
    <div
      className="flex items-center gap-1 border-b px-2 py-1.5"
      role="toolbar"
      aria-label="Editor actions"
    >
        <ToolbarButton
          label="New configuration"
          shortcut="—"
          disabled={state.loading || !canReplace}
          onClick={onNew}
          icon={<FilePlus aria-hidden />}
        />
        <ToolbarButton
          label="Open configuration"
          shortcut="Ctrl/Cmd+O"
          disabled={state.loading || !canReplace}
          onClick={onOpen}
          icon={<FolderOpen aria-hidden />}
        />
        <ToolbarButton
          label="Import YAML file"
          shortcut="—"
          disabled={state.loading || !canReplace}
          onClick={onOpen}
          icon={<Upload aria-hidden />}
        />
        <Divider />
        <ToolbarButton
          label="Save"
          shortcut="Ctrl/Cmd+S"
          disabled={state.loading || state.saving || !state.dirty}
          busy={state.saving}
          onClick={onSave}
          icon={<Save aria-hidden />}
        />
        <ToolbarButton
          label="Download YAML"
          shortcut="—"
          disabled={state.loading}
          onClick={onDownload}
          icon={<Save aria-hidden className="rotate-180" />}
        />
        <ToolbarButton
          label="Reload from storage"
          shortcut="—"
          disabled={state.loading}
          onClick={onReload}
          icon={<RefreshCw aria-hidden />}
        />
        <Divider />
        <ToolbarButton
          label="Undo"
          shortcut="Ctrl/Cmd+Z"
          disabled={!state.canUndo}
          onClick={onUndo}
          icon={<Undo2 aria-hidden />}
        />
        <ToolbarButton
          label="Redo"
          shortcut="Ctrl/Cmd+Shift+Z"
          disabled={!state.canRedo}
          onClick={onRedo}
          icon={<Redo2 aria-hidden />}
        />
        <Divider />
        <ToolbarButton
          label={copyFeedback ? 'Copied!' : 'Copy YAML'}
          shortcut="—"
          disabled={state.loading}
          onClick={onCopy}
          icon={<ClipboardCopy aria-hidden />}
        />
        <div className="flex-1" />
        {state.config !== null && (
          <Badge variant="outline" className="max-w-56 truncate font-normal">
            {state.config.filename}
          </Badge>
        )}
        <ToolbarButton
          label="Settings"
          shortcut="—"
          onClick={onSettings}
          icon={<Settings aria-hidden />}
        />
      </div>
  );
}

function Divider() {
  return <div className="mx-1 h-5 w-px bg-border" aria-hidden />;
}

interface ToolbarButtonProps {
  label: string;
  shortcut: string;
  disabled?: boolean;
  busy?: boolean;
  onClick: () => void;
  icon: React.ReactNode;
}

function ToolbarButton({ label, shortcut, disabled, busy, onClick, icon }: ToolbarButtonProps) {
  const title = shortcut === '—' ? label : `${label} (${shortcut})`;
  return (
    <Button
      size="icon-sm"
      variant="ghost"
      aria-label={label}
      title={title}
      disabled={disabled}
      onClick={onClick}
    >
      {busy ? <RefreshCw aria-hidden className="animate-spin" /> : icon}
    </Button>
  );
}