import {
  ArrowUp,
  ChevronDown,
  Download,
  Loader2,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import React, { Ref, useEffect, useRef, useState } from 'react';
import { AiSuggestion } from '../ai/aiSuggestions';
import { ModelProgress, ModelStatus } from '../ai/needleClient';
import { describeToolCall } from '../ai/sketchTools';
import { AiActivity, AiFeedback, PendingConfirmation } from '../ai/useAiCommands';

type AiCommandBarProps = {
  inputRef?: Ref<HTMLInputElement>;
  status: ModelStatus;
  progress: ModelProgress | null;
  errorMessage: string | null;
  feedback: AiFeedback | null;
  activity: AiActivity | null;
  pendingConfirmation: PendingConfirmation | null;
  suggestions: AiSuggestion[];
  /** Shown instead of chips when the selected shape has no label for the AI to refer to. */
  hint: string | null;
  /** Context-aware input placeholder built from the board and selection. */
  placeholder?: string;
  /** A prompt staged from elsewhere (e.g. the selection bar) while the model is not loaded. */
  stagedPrompt?: { text: string; nonce: number } | null;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  onLoadModel: () => void;
  onCancelLoad: () => void;
  onSubmitPrompt: (prompt: string) => void;
  onConfirmPending: () => void;
  onDismissPending: () => void;
  onClearFeedback: () => void;
};

function formatMb(bytes: number): string {
  return (bytes / (1024 * 1024)).toFixed(1);
}

const TONE_CLASS: Record<AiFeedback['tone'], string> = {
  success: 'text-ink',
  info: 'text-ink-2',
  error: 'text-danger',
};

export function AiCommandBar({
  inputRef,
  status,
  progress,
  errorMessage,
  feedback,
  activity,
  pendingConfirmation,
  suggestions,
  hint,
  placeholder,
  stagedPrompt,
  collapsed,
  onToggleCollapsed,
  onLoadModel,
  onCancelLoad,
  onSubmitPrompt,
  onConfirmPending,
  onDismissPending,
  onClearFeedback,
}: AiCommandBarProps) {
  const [prompt, setPrompt] = useState('');
  const historyRef = useRef<string[]>([]);
  const historyIndexRef = useRef(-1);

  useEffect(() => {
    if (stagedPrompt) setPrompt(stagedPrompt.text);
  }, [stagedPrompt]);

  const isLoading = status === 'downloading' || status === 'initializing';
  const isReady = status === 'ready' || status === 'thinking';

  // Successful edits are already visible on the canvas, so their confirmation fades on its own
  useEffect(() => {
    if (!feedback || feedback.tone !== 'success') return;
    const timer = window.setTimeout(onClearFeedback, 6000);
    return () => window.clearTimeout(timer);
  }, [feedback, onClearFeedback]);

  const send = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || isLoading) return;
    historyRef.current = [trimmed, ...historyRef.current.filter((h) => h !== trimmed)].slice(0, 30);
    historyIndexRef.current = -1;
    onSubmitPrompt(trimmed);
    setPrompt('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    send(prompt);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      e.currentTarget.blur();
      return;
    }
    // Tab on an empty input fills in the top suggestion, ready to edit or send
    if (e.key === 'Tab' && !e.shiftKey && !prompt && suggestions.length > 0) {
      e.preventDefault();
      setPrompt(suggestions[0].prompt);
      return;
    }
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    const history = historyRef.current;
    if (history.length === 0) return;
    e.preventDefault();
    const next =
      e.key === 'ArrowUp'
        ? Math.min(history.length - 1, historyIndexRef.current + 1)
        : historyIndexRef.current - 1;
    historyIndexRef.current = next;
    setPrompt(next < 0 ? '' : history[next]);
  };

  const handleChip = (suggestion: AiSuggestion) => {
    // One click runs the command when the model is loaded; otherwise it is staged in the
    // input so a click never starts the 35 MB download by surprise.
    if (isReady) {
      send(suggestion.prompt);
    } else {
      setPrompt(suggestion.prompt);
    }
  };

  if (collapsed) {
    return (
      <div className="flex justify-center">
        <button
          type="button"
          onClick={onToggleCollapsed}
          aria-expanded={false}
          aria-label="Open AI command bar"
          title="Open AI command bar (/)"
          className="pointer-events-auto inline-flex items-center gap-2 h-9 px-3.5 rounded-full bg-surface border border-line shadow-float text-xs font-semibold text-ai hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent transition-colors"
        >
          {status === 'thinking' ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Sparkles className="w-4 h-4" strokeWidth={1.9} />
          )}
          <span>Ask AI</span>
          <kbd className="font-mono-tabular text-[10px] font-medium text-muted border border-line rounded px-1">
            /
          </kbd>
        </button>
      </div>
    );
  }

  const pct =
    progress && progress.totalBytes > 0
      ? Math.min(100, Math.round((progress.loadedBytes / progress.totalBytes) * 100))
      : 0;

  const renderStatus = () => {
    if (status === 'unloaded') {
      return (
        <button
          type="button"
          onClick={onLoadModel}
          title="Download the Needle 3 model once (about 35 MB). It is cached and runs on this device."
          className="inline-flex items-center gap-1 h-7 px-2 rounded-md text-[11px] font-semibold text-ai bg-ai-soft hover:brightness-95 focus-visible:outline-2 focus-visible:outline-accent whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Load AI</span>
          <span className="hidden sm:inline font-normal opacity-80">· 35 MB</span>
        </button>
      );
    }
    if (status === 'downloading') {
      return (
        <span className="inline-flex items-center gap-1.5 text-[11px] text-ink-2 font-mono-tabular whitespace-nowrap">
          <span>
            {progress && !progress.fromCache
              ? `${formatMb(progress.loadedBytes)}/${formatMb(progress.totalBytes)} MB`
              : 'Loading…'}
          </span>
          <button
            type="button"
            onClick={onCancelLoad}
            aria-label="Cancel model download"
            title="Cancel download"
            className="p-1 rounded text-danger hover:bg-surface-2"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </span>
      );
    }
    if (status === 'initializing') {
      return <span className="text-[11px] text-ink-2 whitespace-nowrap">Starting…</span>;
    }
    if (status === 'error') {
      return (
        <button
          type="button"
          onClick={onLoadModel}
          className="inline-flex items-center gap-1 h-7 px-2 rounded-md text-[11px] font-semibold text-danger hover:bg-surface-2 whitespace-nowrap"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Retry</span>
        </button>
      );
    }
    return (
      <span
        className="hidden sm:inline-flex items-center gap-1.5 text-[11px] text-muted whitespace-nowrap"
        title="Needle 3 is loaded and runs entirely on this device"
      >
        <span className="w-1.5 h-1.5 rounded-full bg-ok" aria-hidden="true" />
        On-device
      </span>
    );
  };

  const statusLine = activity
    ? `Thinking: ${activity.current}${
        activity.remaining > 0 ? ` · ${activity.remaining} queued` : ''
      }`
    : null;

  return (
    <section aria-label="AI command bar" className="pointer-events-auto flex flex-col gap-1.5">
      {pendingConfirmation && (
        <div
          role="status"
          className="float-in flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line-strong bg-warn-soft px-3 py-2 text-xs text-warn-ink shadow-float"
        >
          <span>
            {pendingConfirmation.reason}:{' '}
            <strong>{pendingConfirmation.calls.map(describeToolCall).join('; ')}</strong>
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onConfirmPending}
              className="px-2.5 py-1 rounded-md bg-[#2563eb] text-white font-semibold hover:brightness-110"
            >
              Apply
            </button>
            <button
              type="button"
              onClick={onDismissPending}
              className="px-2.5 py-1 rounded-md border border-line-strong bg-surface text-ink-2 hover:bg-surface-2"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {(statusLine || errorMessage || feedback) && (
        <div
          aria-live="polite"
          className="float-in self-center max-w-full flex items-center gap-2 rounded-full bg-surface border border-line shadow-float pl-3 pr-1.5 py-1 text-xs"
        >
          {statusLine ? (
            <span className="truncate text-ai font-medium py-0.5 pr-1.5">{statusLine}</span>
          ) : (
            <>
              <span
                className={`truncate font-medium ${
                  errorMessage ? 'text-danger' : TONE_CLASS[feedback?.tone ?? 'info']
                }`}
              >
                {errorMessage || feedback?.message}
              </span>
              {!errorMessage && typeof feedback?.latencyMs === 'number' && (
                <span className="font-mono-tabular text-[10px] text-muted shrink-0">
                  {feedback.latencyMs} ms
                </span>
              )}
              {!errorMessage && (
                <button
                  type="button"
                  onClick={onClearFeedback}
                  aria-label="Dismiss AI message"
                  className="p-1 rounded-full text-muted hover:bg-surface-2 shrink-0"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </>
          )}
        </div>
      )}

      <div className="relative bg-surface border border-line rounded-2xl shadow-float overflow-hidden focus-within:border-ai transition-colors">
        {(suggestions.length > 0 || hint) && (
          <div className="flex items-center gap-1.5 px-2.5 pt-2 overflow-x-auto no-scrollbar">
            {hint ? (
              <span className="text-[11px] text-muted whitespace-nowrap px-0.5 py-1">{hint}</span>
            ) : (
              suggestions.map((s) => (
                <button
                  key={s.prompt}
                  type="button"
                  onClick={() => handleChip(s)}
                  title={isReady ? `Run: ${s.prompt}` : `Use: ${s.prompt}`}
                  className="shrink-0 max-w-[260px] truncate rounded-full border border-line bg-surface-2 hover:border-ai hover:text-ai px-2.5 py-1 text-[11px] font-medium text-ink-2 transition-colors focus-visible:outline-2 focus-visible:outline-accent"
                >
                  {s.label ?? s.prompt}
                </button>
              ))
            )}
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex items-center gap-1.5 pl-3 pr-1.5 py-1.5">
          {status === 'thinking' || isLoading ? (
            <Loader2 className="w-[18px] h-[18px] shrink-0 text-ai animate-spin" />
          ) : (
            <Sparkles className="w-[18px] h-[18px] shrink-0 text-ai" strokeWidth={1.9} />
          )}
          <input
            ref={inputRef}
            type="text"
            value={prompt}
            maxLength={240}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={
              placeholder ??
              'Ask the on-device AI: "Add a database called Users, then connect API to Users"'
            }
            aria-label="AI diagram command"
            className="flex-1 min-w-0 bg-transparent text-[13px] text-ink placeholder:text-muted focus:outline-none py-1.5"
          />
          {renderStatus()}
          <button
            type="submit"
            disabled={!prompt.trim() || isLoading}
            aria-label="Send command"
            title="Send (Enter)"
            className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-[#7c3aed] text-white disabled:opacity-35 hover:brightness-110 transition shrink-0 focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2"
          >
            <ArrowUp className="w-4 h-4" strokeWidth={2.4} />
          </button>
          <button
            type="button"
            onClick={onToggleCollapsed}
            aria-label="Collapse AI command bar"
            aria-expanded={true}
            title="Collapse"
            className="inline-flex items-center justify-center w-7 h-8 rounded-lg text-muted hover:bg-surface-2 shrink-0 focus-visible:outline-2 focus-visible:outline-accent"
          >
            <ChevronDown className="w-4 h-4" />
          </button>
        </form>

        {status === 'downloading' && progress && !progress.fromCache && (
          <div className="absolute inset-x-0 bottom-0 h-0.5 bg-surface-2" aria-hidden="true">
            <div className="h-full bg-ai transition-[width]" style={{ width: `${pct}%` }} />
          </div>
        )}
      </div>
    </section>
  );
}
