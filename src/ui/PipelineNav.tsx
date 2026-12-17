/**
 * Pipeline navigation pane: the ordered list of steps with selection and
 * add/remove affordances. Selection is owned by the App so the structured
 * editor and YAML panes can stay in sync.
 */

import { useEffect, useState } from 'react';

import { Plus } from 'lucide-react';

import type { PipelineDocument } from '../engine/index.js';
import { STEP_TEMPLATES } from '../templates/index.js';
import { Button } from '@/components/ui/button';
import { PluginPickerDialog } from './PluginPickerDialog.js';

interface PipelineNavProps {
  document: PipelineDocument;
  selected: number | null;
  onSelect: (index: number | null) => void;
  onApply: (mutate: (doc: PipelineDocument) => void) => void;
}

export function PipelineNav({ document: doc, selected, onSelect, onApply }: PipelineNavProps) {
  const steps = doc.getSteps();
  const [pickerOpen, setPickerOpen] = useState(false);

  // Scroll alignment: when the selection changes (from this pane or another),
  // bring the selected step into view.
  useEffect(() => {
    if (selected === null) return;
    document
      .getElementById(`pipeline-nav-step-${selected}`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [selected, steps.length]);

  const handlePick = (plugin: string) => {
    const entry = STEP_TEMPLATES.find((candidate) => candidate.plugin === plugin);
    if (!entry) return;
    const firstNewIndex = doc.getSteps().length;
    onApply((d) => {
      d.addStepsFromTemplate(entry.source);
    });
    setPickerOpen(false);
    onSelect(firstNewIndex);
  };

  return (
    <nav
      className="flex min-h-0 flex-col gap-1"
      aria-label="Pipeline navigation"
    >
      <p className="px-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
        Steps
      </p>
      {steps.length === 0 && (
        <p className="px-1 py-2 text-sm text-muted-foreground">No steps defined.</p>
      )}
      <ul className="flex min-h-0 flex-col gap-0.5 overflow-y-auto">
        {steps.map((step) => {
          const isSelected = step.index === selected;
          return (
            <li key={step.index}>
              <button
                type="button"
                id={`pipeline-nav-step-${step.index}`}
                className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm ${
                  isSelected
                    ? 'bg-accent text-accent-foreground'
                    : 'hover:bg-accent/50'
                }`}
                aria-current={isSelected ? 'true' : undefined}
                onClick={() => onSelect(isSelected ? null : step.index)}
              >
                <span className="w-5 shrink-0 text-right font-mono text-xs text-muted-foreground">
                  {step.index + 1}
                </span>
                <span className="truncate">{step.name || '(unnamed step)'}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <Button size="sm" variant="outline" className="self-start" onClick={() => setPickerOpen(true)}>
        <Plus aria-hidden /> Add step
      </Button>
      <PluginPickerDialog
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        onPick={handlePick}
      />
    </nav>
  );
}