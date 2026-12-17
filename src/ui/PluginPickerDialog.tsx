/**
 * Plugin picker shown when adding a step: search the bundled microCI step
 * templates and insert the chosen one. Templates come from the upstream
 * microCI repository's `new/` folder (see src/templates/README.md).
 */

import { useEffect, useMemo, useState } from 'react';

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { STEP_TEMPLATES } from '../templates/index.js';

interface PluginPickerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPick: (plugin: string) => void;
}

/** Asks which plugin a new step should use, listing every bundled template. */
export function PluginPickerDialog({
  open,
  onOpenChange,
  onPick,
}: PluginPickerDialogProps) {
  const [query, setQuery] = useState('');

  // Reset the search whenever the dialog closes, whatever the close path.
  useEffect(() => {
    if (!open) setQuery('');
  }, [open]);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (needle === '') return STEP_TEMPLATES;
    return STEP_TEMPLATES.filter((entry) =>
      entry.plugin.toLowerCase().includes(needle),
    );
  }, [query]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Choose a plugin</DialogTitle>
          <DialogDescription>
            Insert a step pre-filled from the official microCI template for
            this plugin. Some templates add several steps at once.
          </DialogDescription>
        </DialogHeader>
        <Input
          aria-label="Search plugins"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search plugins…"
          autoFocus
        />
        {visible.length === 0 ? (
          <p className="px-1 py-2 text-sm text-muted-foreground">
            No plugins match “{query.trim()}”.
          </p>
        ) : (
          <ul className="flex max-h-72 flex-col gap-0.5 overflow-y-auto">
            {visible.map((entry) => (
              <li key={entry.plugin}>
                <button
                  type="button"
                  className="w-full rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent/50"
                  onClick={() => onPick(entry.plugin)}
                >
                  <span className="font-mono">{entry.plugin}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}