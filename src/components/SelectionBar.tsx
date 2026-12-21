import { Copy, Sparkles, Trash2 } from 'lucide-react';
import { AiSuggestion } from '../ai/aiSuggestions';

type SelectionBarProps = {
  count: number;
  /** Board-aware AI commands for the current selection; each one runs the local model. */
  suggestions: AiSuggestion[];
  aiBusy: boolean;
  onRunSuggestion: (suggestion: AiSuggestion) => void;
  onAskAi: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
};

const iconBtn =
  'inline-flex items-center justify-center w-8 h-8 rounded-lg text-ink-2 hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent transition-colors shrink-0';

/**
 * Floats next to the selection so the on-device AI is one click away from whatever the
 * user just drew or picked, without travelling to the command bar.
 */
export function SelectionBar({
  count,
  suggestions,
  aiBusy,
  onRunSuggestion,
  onAskAi,
  onDuplicate,
  onDelete,
}: SelectionBarProps) {
  return (
    <div
      role="toolbar"
      aria-label="Selection actions"
      onPointerDown={(e) => e.stopPropagation()}
      className="float-in pointer-events-auto max-w-full flex items-center gap-1 p-1 bg-surface border border-line rounded-xl shadow-float overflow-x-auto no-scrollbar"
    >
      {count > 1 && (
        <span className="shrink-0 px-2 text-[11px] font-semibold text-accent-ink bg-accent-soft rounded-md h-6 inline-flex items-center font-mono-tabular">
          {count} selected
        </span>
      )}

      {suggestions.slice(0, 2).map((s) => (
        <button
          key={s.prompt}
          type="button"
          onClick={() => onRunSuggestion(s)}
          title={`Ask the on-device AI: ${s.prompt}`}
          className="shrink-0 max-w-[200px] inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg bg-ai-soft text-ai text-[11px] font-semibold hover:brightness-95 focus-visible:outline-2 focus-visible:outline-accent transition"
        >
          <Sparkles className={`w-3.5 h-3.5 shrink-0 ${aiBusy ? 'animate-pulse' : ''}`} strokeWidth={2} />
          <span className="truncate">{s.label ?? s.prompt}</span>
        </button>
      ))}

      <button
        type="button"
        onClick={onAskAi}
        aria-label="Ask AI about the selection"
        title="Type your own AI command (/)"
        className="shrink-0 inline-flex items-center gap-1.5 h-8 px-2 rounded-lg text-[11px] font-semibold text-ai hover:bg-ai-soft focus-visible:outline-2 focus-visible:outline-accent transition-colors"
      >
        {suggestions.length === 0 && <Sparkles className="w-3.5 h-3.5" strokeWidth={2} />}
        <span>Ask AI</span>
        <kbd className="font-mono-tabular text-[10px] font-medium text-muted border border-line rounded px-1">
          /
        </kbd>
      </button>

      <div className="h-5 w-px bg-line mx-0.5 shrink-0" aria-hidden="true" />

      <button
        type="button"
        onClick={onDuplicate}
        aria-label="Duplicate selection"
        title="Duplicate (Ctrl/Cmd D)"
        className={iconBtn}
      >
        <Copy className="w-4 h-4" strokeWidth={1.9} />
      </button>
      <button
        type="button"
        onClick={onDelete}
        aria-label="Delete selection"
        title="Delete (Del / Backspace)"
        className={`${iconBtn} hover:text-danger`}
      >
        <Trash2 className="w-4 h-4" strokeWidth={1.9} />
      </button>
    </div>
  );
}
