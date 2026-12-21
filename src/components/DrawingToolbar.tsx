import {
  BringToFront,
  Copy,
  Eraser,
  MousePointer2,
  Pencil,
  Redo2,
  SendToBack,
  SquareDashedMousePointer,
  Trash2,
  Type,
  Undo2,
  Wand2,
} from 'lucide-react';
import {
  PALETTE_ORDER,
  PaletteColor,
  PaletteStyle,
  ToolMode,
} from '../domain/diagramModel';

type DrawingToolbarProps = {
  tool: ToolMode;
  onSelectTool: (tool: ToolMode) => void;
  color: PaletteColor;
  palettes: Record<PaletteColor, PaletteStyle>;
  onSelectColor: (color: PaletteColor) => void;
  canUndo: boolean;
  canRedo: boolean;
  hasSelection: boolean;
  canSelectAll: boolean;
  onSelectAll: () => void;
  canMoveLayerUp: boolean;
  canMoveLayerDown: boolean;
  onMoveLayerUp: () => void;
  onMoveLayerDown: () => void;
  onDuplicate: () => void;
  onDeleteSelected: () => void;
  onUndo: () => void;
  onRedo: () => void;
};

export const TOOL_SHORTCUTS: Array<{
  id: ToolMode;
  label: string;
  icon: typeof Pencil;
  digit: string;
  letter: string;
  hint: string;
}> = [
  { id: 'pen', label: 'Smart Pen', icon: Wand2, digit: '1', letter: 'S', hint: 'Draw any shape or arrow and it snaps clean' },
  { id: 'ink', label: 'Pen', icon: Pencil, digit: '2', letter: 'P', hint: 'Freehand ink, kept as drawn' },
  { id: 'select', label: 'Select', icon: MousePointer2, digit: '3', letter: 'V', hint: 'Move, resize, and label objects' },
  { id: 'erase', label: 'Erase', icon: Eraser, digit: '4', letter: 'E', hint: 'Click or sweep across objects' },
  { id: 'text', label: 'Text', icon: Type, digit: '5', letter: 'T', hint: 'Click the canvas or a shape' },
];

const iconBtn =
  'inline-flex items-center justify-center w-9 h-9 rounded-lg text-ink-2 hover:bg-surface-2 disabled:opacity-35 disabled:pointer-events-none focus-visible:outline-2 focus-visible:outline-accent transition-colors shrink-0';

function Divider() {
  return <div className="h-6 w-px bg-line mx-1 shrink-0" aria-hidden="true" />;
}

export function DrawingToolbar({
  tool,
  onSelectTool,
  color,
  palettes,
  onSelectColor,
  canUndo,
  canRedo,
  hasSelection,
  canSelectAll,
  onSelectAll,
  canMoveLayerUp,
  canMoveLayerDown,
  onMoveLayerUp,
  onMoveLayerDown,
  onDuplicate,
  onDeleteSelected,
  onUndo,
  onRedo,
}: DrawingToolbarProps) {
  return (
    <div
      role="toolbar"
      aria-label="Drawing tools and palette"
      className="pointer-events-auto max-w-full flex items-center gap-0.5 p-1 bg-surface border border-line rounded-2xl shadow-float overflow-x-auto no-scrollbar"
    >
      {TOOL_SHORTCUTS.map((item) => {
        const Icon = item.icon;
        const active = tool === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelectTool(item.id)}
            aria-pressed={active}
            aria-label={item.label}
            title={`${item.label} (${item.digit} or ${item.letter}) — ${item.hint}`}
            className={`relative inline-flex items-center justify-center gap-1.5 h-9 px-2.5 rounded-lg text-xs whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-accent ${
              active
                ? 'bg-accent-soft text-accent-ink font-semibold'
                : 'text-ink-2 hover:bg-surface-2'
            }`}
          >
            <Icon className="w-[18px] h-[18px] shrink-0" strokeWidth={1.9} />
            <span className="hidden xl:inline">{item.label}</span>
            <span
              className={`hidden md:inline font-mono-tabular text-[9px] leading-none self-end mb-1 ${
                active ? 'text-accent-ink/70' : 'text-muted/80'
              }`}
              aria-hidden="true"
            >
              {item.digit}
            </span>
          </button>
        );
      })}

      <Divider />

      <div role="group" aria-label="Color palette" className="flex items-center gap-1.5 px-1.5 shrink-0">
        {PALETTE_ORDER.map((c) => {
          const style = palettes[c];
          const selected = color === c;
          return (
            <button
              key={c}
              type="button"
              onClick={() => onSelectColor(c)}
              aria-label={`${style.name} color`}
              aria-pressed={selected}
              title={style.name}
              style={{
                backgroundColor: style.stroke,
                boxShadow: selected
                  ? '0 0 0 2px var(--surface), 0 0 0 4px var(--accent)'
                  : undefined,
              }}
              className={`w-5 h-5 rounded-full p-0 border-0 cursor-pointer transition-transform focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2 ${
                selected ? 'scale-105' : 'hover:scale-110'
              }`}
            />
          );
        })}
      </div>

      <Divider />

      <button
        type="button"
        onClick={onUndo}
        disabled={!canUndo}
        aria-label="Undo"
        title="Undo (Ctrl/Cmd Z)"
        className={iconBtn}
      >
        <Undo2 className="w-[18px] h-[18px]" strokeWidth={1.9} />
      </button>
      <button
        type="button"
        onClick={onRedo}
        disabled={!canRedo}
        aria-label="Redo"
        title="Redo (Ctrl/Cmd Shift Z)"
        className={iconBtn}
      >
        <Redo2 className="w-[18px] h-[18px]" strokeWidth={1.9} />
      </button>

      <button
        type="button"
        onClick={onSelectAll}
        disabled={!canSelectAll}
        aria-label="Select all"
        title="Select all (Ctrl/Cmd A) — or drag a box with the Select tool"
        className={iconBtn}
      >
        <SquareDashedMousePointer className="w-[18px] h-[18px]" strokeWidth={1.9} />
      </button>

      {hasSelection && (
        <>
          <Divider />
          <div role="group" aria-label="Selected object actions" className="flex items-center gap-0.5 float-in">
            <button
              type="button"
              onClick={onDuplicate}
              aria-label="Duplicate"
              title="Duplicate (Ctrl/Cmd D)"
              className={iconBtn}
            >
              <Copy className="w-[17px] h-[17px]" strokeWidth={1.9} />
            </button>
            <button
              type="button"
              onClick={onMoveLayerUp}
              disabled={!canMoveLayerUp}
              aria-label="Move layer up"
              title="Bring one layer forward"
              className={iconBtn}
            >
              <BringToFront className="w-[17px] h-[17px]" strokeWidth={1.9} />
            </button>
            <button
              type="button"
              onClick={onMoveLayerDown}
              disabled={!canMoveLayerDown}
              aria-label="Move layer down"
              title="Send one layer back"
              className={iconBtn}
            >
              <SendToBack className="w-[17px] h-[17px]" strokeWidth={1.9} />
            </button>
            <button
              type="button"
              onClick={onDeleteSelected}
              aria-label="Delete selected"
              title="Delete (Del / Backspace)"
              className={`${iconBtn} hover:text-danger`}
            >
              <Trash2 className="w-[17px] h-[17px]" strokeWidth={1.9} />
            </button>
          </div>
        </>
      )}
    </div>
  );
}
