import { useState } from 'react';
import { Download } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { downloadYaml } from './export.js';

interface ExportButtonProps {
  /** Current YAML source to export. */
  source: string;
}

/** Popover with a file-name input and a button that downloads the YAML. */
export function ExportButton({ source }: ExportButtonProps) {
  const [open, setOpen] = useState(false);
  const [fileName, setFileName] = useState('pipeline');

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button size="sm" variant="outline">
          <Download aria-hidden /> Export
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-72" align="end">
        <div className="flex flex-col gap-2">
          <label
            className="text-xs font-medium text-muted-foreground"
            htmlFor="export-filename"
          >
            File name
          </label>
          <Input
            id="export-filename"
            value={fileName}
            spellCheck={false}
            autoComplete="off"
            onChange={(event) => setFileName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                exportNow();
              }
            }}
          />
          <Button size="sm" className="self-end" onClick={exportNow}>
            <Download aria-hidden /> Download .yml
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );

  function exportNow(): void {
    downloadYaml(source, fileName);
    setOpen(false);
  }
}