import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

const SHORTCUTS: Array<{ combo: string; description: string }> = [
  { combo: 'Ctrl/Cmd + S', description: 'Save the current configuration' },
  { combo: 'Ctrl/Cmd + Z', description: 'Undo the last change' },
  { combo: 'Ctrl/Cmd + Shift + Z', description: 'Redo the last undone change' },
  { combo: 'Ctrl/Cmd + Y', description: 'Redo the last undone change' },
  { combo: 'Ctrl/Cmd + Enter', description: 'Re-parse and clear errors' },
  { combo: '?', description: 'Show this shortcut help' },
  { combo: 'Tab', description: 'Move between editor fields' },
];

interface ShortcutsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Lists the global keyboard shortcuts. */
export function ShortcutsDialog({ open, onOpenChange }: ShortcutsDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
          <DialogDescription>
            Global shortcuts; typing in the editor is unaffected.
          </DialogDescription>
        </DialogHeader>
        <dl className="flex flex-col gap-2 text-sm">
          {SHORTCUTS.map(({ combo, description }) => (
            <div key={combo} className="flex items-baseline justify-between gap-4">
              <dt>
                <kbd className="rounded border bg-muted px-1.5 py-0.5 font-mono text-xs">
                  {combo}
                </kbd>
              </dt>
              <dd className="text-right text-muted-foreground">{description}</dd>
            </div>
          ))}
        </dl>
      </DialogContent>
    </Dialog>
  );
}