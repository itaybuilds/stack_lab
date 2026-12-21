import { Keyboard, ShieldCheck, Sparkles, X } from 'lucide-react';
import { useEffect } from 'react';

export type ModalKind = 'about' | 'community' | 'shortcuts';

const SHORTCUT_GROUPS: Array<{ title: string; rows: Array<[string, string]> }> = [
  {
    title: 'Tools',
    rows: [
      ['1 / S', 'Smart Pen'],
      ['2 / P', 'Pen (freehand ink)'],
      ['3 / V', 'Select'],
      ['4 / E', 'Erase'],
      ['5 / T', 'Text'],
    ],
  },
  {
    title: 'Edit',
    rows: [
      ['Ctrl/Cmd A', 'Select all'],
      ['Drag on canvas', 'Box-select (Select tool)'],
      ['Shift + click', 'Add / remove from selection'],
      ['Enter', 'Label the selected shape'],
      ['Ctrl/Cmd D', 'Duplicate'],
      ['Arrows', 'Nudge (Shift = 10px)'],
      ['Del / Backspace', 'Delete'],
      ['Ctrl/Cmd Z', 'Undo'],
      ['Ctrl/Cmd Shift Z', 'Redo'],
      ['Alt + drag', 'Move without snapping'],
    ],
  },
  {
    title: 'View',
    rows: [
      ['Space + drag', 'Pan'],
      ['Ctrl/Cmd + wheel', 'Zoom at cursor'],
      ['Shift 1', 'Zoom to fit'],
      ['Ctrl/Cmd 0', 'Reset view'],
    ],
  },
  {
    title: 'AI',
    rows: [
      ['/ or Ctrl/Cmd K', 'Focus the AI command bar'],
      ['Tab', 'Use the top suggestion'],
      ['↑ / ↓', 'Previous commands'],
      ['A, then B', 'Run several steps in order'],
    ],
  },
];

type InfoModalProps = {
  openModal: ModalKind | null;
  onClose: () => void;
};

export function InfoModals({ openModal, onClose }: InfoModalProps) {
  useEffect(() => {
    if (!openModal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [openModal, onClose]);

  if (!openModal) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-xl bg-surface border border-line shadow-xl p-6 text-ink"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 mb-4">
          <div className="flex items-center gap-2.5">
            {openModal === 'about' ? (
              <ShieldCheck className="w-5 h-5 text-ok shrink-0" />
            ) : openModal === 'shortcuts' ? (
              <Keyboard className="w-5 h-5 text-accent shrink-0" />
            ) : (
              <Sparkles className="w-5 h-5 text-ai shrink-0" />
            )}
            <h2 id="modal-title" className="text-lg font-bold text-ink">
              {openModal === 'about'
                ? 'StackLab — Browser-Only Architecture'
                : openModal === 'shortcuts'
                  ? 'Keyboard Shortcuts'
                  : 'Suggest a Feature'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-muted hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {openModal === 'shortcuts' ? (
          <div className="grid sm:grid-cols-2 gap-x-6 gap-y-4 text-[13px]">
            {SHORTCUT_GROUPS.map((group) => (
              <div key={group.title}>
                <div className="text-[10px] font-bold tracking-[1.3px] uppercase text-muted mb-1.5">
                  {group.title}
                </div>
                <dl className="space-y-1.5">
                  {group.rows.map(([keys, action]) => (
                    <div key={keys} className="flex items-baseline justify-between gap-3">
                      <dt className="text-ink-2">{action}</dt>
                      <dd className="font-mono-tabular text-[11px] text-ink bg-surface-2 border border-line rounded px-1.5 py-0.5 whitespace-nowrap">
                        {keys}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
          </div>
        ) : openModal === 'about' ? (
          <div className="space-y-3 text-sm leading-relaxed text-ink-2">
            <p>
              <strong className="text-ink">StackLab</strong> runs entirely in your browser
              with zero backend servers, no accounts, and no API keys.
            </p>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                <strong className="text-ink">Sketch2Flow Geometric Engine:</strong>{' '}
                Pure TypeScript stroke resampling, corner/residual analysis, and multi-stroke
                arrow &amp; database recognition.
              </li>
              <li>
                <strong className="text-ink">Local Needle 3 AI:</strong>{' '}
                On-device inference powered by Cactus Compute WASM runtime and{' '}
                <code className="font-mono-tabular text-xs bg-surface-2 px-1.5 py-0.5 rounded">
                  needle3.cact
                </code>{' '}
                (Apache-2.0) running inside an isolated Web Worker and cached in your browser.
              </li>
              <li>
                <strong className="text-ink">Autosave:</strong> The diagram is saved to this
                browser&apos;s localStorage after every change and restored when you return. Use
                Export for PNG, SVG, or a JSON file you can reopen anywhere.
              </li>
              <li>
                <strong className="text-ink">Privacy:</strong> Your sketches and prompts
                stay on your device and are never transmitted to any external AI API.
              </li>
            </ul>
          </div>
        ) : (
          <div className="space-y-3 text-sm leading-relaxed text-ink-2">
            <p>
              StackLab is shaped by developers,{' '}
              <strong className="text-ink">one prompt at a time</strong>.
            </p>
            <p>
              Have an idea for a new Sketch2Flow shape, workflow shortcut, or the next
              browser-first tool (System Design, DB Designer, or JSON Tools)?
            </p>
            <div className="rounded-lg bg-surface-2 border border-line p-3.5 text-xs text-ink-2 space-y-1.5">
              <div className="font-semibold text-ink">How community prompts work:</div>
              <div>1. Try Sketch2Flow and spot what would save you time.</div>
              <div>2. Share a short feature idea + implementation prompt on LinkedIn.</div>
              <div>3. Selected ideas are reviewed, tested, and shipped in the next release.</div>
            </div>
          </div>
        )}

        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-[#2563eb] text-white text-xs font-semibold hover:brightness-110 focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
