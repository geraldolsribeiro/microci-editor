/**
 * Revision-conflict dialog (spec §11, Phase E): shown when a save was
 * rejected with 412 because the server document changed since the last
 * load. The user compares the two sources and chooses to discard local
 * edits (use the server version), keep editing locally (acknowledging the
 * server revision so the next save overwrites it), or download a local
 * copy before deciding. Resolution is explicit — the dialog has no cancel
 * path, so a conflict is never silently ignored.
 */

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

export interface ConflictDialogProps {
  open: boolean;
  /** The server's current source (what the last save would clobber). */
  serverSource: string;
  /** The editor's current local source. */
  localSource: string;
  filename: string;
  onReloadServer: () => void;
  onKeepLocal: () => void;
  onDownloadLocal: () => void;
}

function CountLine({ label, source }: { label: string; source: string }): React.ReactNode {
  const lines = source === '' ? 0 : source.split('\n').length;
  return (
    <p className="text-xs font-medium text-muted-foreground">
      {label} — {lines} line{lines === 1 ? '' : 's'}
    </p>
  );
}

export function ConflictDialog({
  open,
  serverSource,
  localSource,
  filename,
  onReloadServer,
  onKeepLocal,
  onDownloadLocal,
}: ConflictDialogProps) {
  return (
    <Dialog open={open}>
      <DialogContent
        className="sm:max-w-3xl"
        showCloseButton={false}
        onEscapeKeyDown={(event) => event.preventDefault()}
        onInteractOutside={(event) => event.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>The server version of {filename} changed</DialogTitle>
          <DialogDescription>
            Someone else saved while you were editing. Choose how to resolve
            the conflict before saving again.
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-2 gap-3">
          <div className="flex min-w-0 flex-col gap-1">
            <CountLine label="Server version" source={serverSource} />
            <pre
              role="group"
              aria-label="Server version"
              className="max-h-64 overflow-auto rounded border bg-muted/40 p-2 text-xs"
            >
              {serverSource}
            </pre>
          </div>
          <div className="flex min-w-0 flex-col gap-1">
            <CountLine label="Your version" source={localSource} />
            <pre
              role="group"
              aria-label="Your version"
              className="max-h-64 overflow-auto rounded border bg-muted/40 p-2 text-xs"
            >
              {localSource}
            </pre>
          </div>
        </div>

        <DialogFooter className="sm:justify-between">
          <Button variant="ghost" onClick={onDownloadLocal}>
            Download my version
          </Button>
          <div className="flex gap-2">
            <Button variant="outline" onClick={onKeepLocal}>
              Keep mine (overwrite on next save)
            </Button>
            <Button variant="destructive" onClick={onReloadServer}>
              Discard mine, use server version
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}