/**
 * Settings dialog (spec Phase D): disable draft persistence and clear all
 * stored drafts. State changes are reported upward; the dialog owns no
 * persistence itself so it stays testable.
 */

import { useState } from 'react';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

export interface SettingsDialogProps {
  open: boolean;
  persistenceEnabled: boolean;
  onPersistenceChange: (enabled: boolean) => void;
  /** Clear every stored draft; returns how many were removed. */
  onClearDrafts: () => number;
  onOpenChange: (open: boolean) => void;
}

export function SettingsDialog({
  open,
  persistenceEnabled,
  onPersistenceChange,
  onClearDrafts,
  onOpenChange,
}: SettingsDialogProps) {
  const [clearedCount, setClearedCount] = useState<number | null>(null);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Settings</DialogTitle>
          <DialogDescription>
            Local editor preferences. Nothing leaves your browser.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4 py-1">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="size-4 accent-primary"
              checked={persistenceEnabled}
              onChange={(event) => {
                onPersistenceChange(event.target.checked);
                setClearedCount(null);
              }}
            />
            Save drafts locally (disable to stop persisting edits)
          </label>

          <div className="flex flex-col gap-1">
            <Button variant="outline" size="sm" className="self-start" onClick={() => setClearedCount(onClearDrafts())}>
              Clear all drafts
            </Button>
            <p aria-live="polite" className="text-xs text-muted-foreground">
              {clearedCount !== null
                ? clearedCount === 0
                  ? 'No drafts were stored.'
                  : `Removed ${clearedCount} stored draft${clearedCount === 1 ? '' : 's'}.`
                : 'Removes every stored draft for all pipelines and modes.'}
            </p>
          </div>
        </div>

        <DialogFooter>
          <Button onClick={() => onOpenChange(false)}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}