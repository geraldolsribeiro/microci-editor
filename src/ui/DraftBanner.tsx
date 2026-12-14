/**
 * Draft-recovery banner (spec Phase D, same-identity offer): shown at
 * startup when an unsaved draft from a previous session was restored.
 * The user can keep editing with the draft or discard it and start fresh.
 */

import { History, X } from 'lucide-react';

import { Button } from '@/components/ui/button';

export interface DraftBannerProps {
  /** Display name of the configuration the draft belongs to. */
  filename: string;
  /** Epoch milliseconds of the draft's last write. */
  updatedAt: number;
  onKeep: () => void;
  onDiscard: () => void;
  onDismiss?: () => void;
}

function formatWhen(updatedAt: number): string {
  try {
    return new Date(updatedAt).toLocaleString();
  } catch {
    return 'a previous session';
  }
}

export function DraftBanner({ filename, updatedAt, onKeep, onDiscard, onDismiss }: DraftBannerProps) {
  return (
    <div
      role="status"
      className="flex items-center gap-2 border-b bg-muted/60 px-3 py-1.5 text-xs"
    >
      <History aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1 truncate">
        Unsaved draft of <strong>{filename}</strong> restored (last edited {formatWhen(updatedAt)}).
      </span>
      <Button size="sm" variant="outline" onClick={onKeep}>
        Keep editing
      </Button>
      <Button size="sm" variant="ghost" onClick={onDiscard}>
        Start fresh
      </Button>
      {onDismiss !== undefined && (
        <Button size="icon-sm" variant="ghost" aria-label="Dismiss draft notice" onClick={onDismiss}>
          <X aria-hidden />
        </Button>
      )}
    </div>
  );
}