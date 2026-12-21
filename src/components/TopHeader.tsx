import {
  Check,
  CloudOff,
  Download,
  FileJson,
  FileUp,
  Image as ImageIcon,
  Keyboard,
  Layers,
  Loader2,
  Menu,
  Moon,
  ShieldCheck,
  Shapes,
  Sun,
  Trash2,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { ThemeMode } from '../domain/diagramModel';

export type SaveState = 'saved' | 'saving' | 'error';

type TopHeaderProps = {
  onOpenMobileMenu: () => void;
  saveState: SaveState;
  theme: ThemeMode;
  onToggleTheme: () => void;
  hasNodes: boolean;
  onExportPng: () => void;
  onExportSvg: () => void;
  onExportJson: () => void;
  onImportJson: () => void;
  onClear: () => void;
  onOpenShortcuts: () => void;
  onOpenAbout: () => void;
};

const headerBtn =
  'inline-flex items-center justify-center w-9 h-9 rounded-lg text-slate-200 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-blue-400 focus-visible:outline-offset-1 transition-colors';

export function TopHeader({
  onOpenMobileMenu,
  saveState,
  theme,
  onToggleTheme,
  hasNodes,
  onExportPng,
  onExportSvg,
  onExportJson,
  onImportJson,
  onClear,
  onOpenShortcuts,
  onOpenAbout,
}: TopHeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: PointerEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  const menuItem = (
    label: string,
    Icon: typeof Download,
    onClick: () => void,
    opts: { disabled?: boolean; danger?: boolean } = {}
  ) => (
    <button
      type="button"
      role="menuitem"
      disabled={opts.disabled}
      onClick={() => {
        setMenuOpen(false);
        onClick();
      }}
      className={`w-full flex items-center gap-2.5 px-3 py-2 text-[13px] text-left rounded-md hover:bg-surface-2 disabled:opacity-40 disabled:pointer-events-none focus-visible:outline-2 focus-visible:outline-accent ${
        opts.danger ? 'text-danger' : 'text-ink'
      }`}
    >
      <Icon className="w-4 h-4 shrink-0" strokeWidth={1.85} />
      <span>{label}</span>
    </button>
  );

  return (
    <header className="h-12 bg-header text-white flex items-center px-2.5 md:px-4 gap-2 md:gap-3 shrink-0 select-none">
      <button
        type="button"
        onClick={onOpenMobileMenu}
        aria-label="Open navigation menu"
        className={`md:hidden ${headerBtn}`}
      >
        <Menu className="w-5 h-5" />
      </button>

      <div className="flex items-center gap-2 text-[17px] font-bold tracking-tight whitespace-nowrap shrink-0">
        <Layers className="w-6 h-6 text-[#60a5fa]" strokeWidth={1.9} />
        <span className="hidden sm:inline">StackLab</span>
      </div>

      <span className="text-slate-500 hidden sm:inline" aria-hidden="true">
        /
      </span>
      <h1 className="text-[14px] font-semibold text-slate-100 whitespace-nowrap">Sketch2Flow</h1>

      <div
        aria-live="polite"
        title={
          saveState === 'error'
            ? 'Could not write to browser storage. Export a JSON backup to keep your work.'
            : 'Your diagram autosaves to this browser (localStorage). Nothing is uploaded.'
        }
        className={`flex items-center gap-1.5 text-[11px] font-medium whitespace-nowrap ml-1 ${
          saveState === 'error' ? 'text-amber-300' : 'text-slate-400'
        }`}
      >
        {saveState === 'saving' ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
        ) : saveState === 'error' ? (
          <CloudOff className="w-3.5 h-3.5" />
        ) : (
          <Check className="w-3.5 h-3.5 text-emerald-400" strokeWidth={2.4} />
        )}
        <span className="hidden sm:inline">
          {saveState === 'saving'
            ? 'Saving…'
            : saveState === 'error'
              ? 'Autosave failed'
              : 'Saved on this device'}
        </span>
      </div>

      <div className="flex-1" />

      <button
        type="button"
        onClick={onOpenAbout}
        title="All drawing and AI inference run locally in your browser"
        className="hidden lg:inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-[11px] font-medium text-slate-300 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-blue-400 whitespace-nowrap"
      >
        <ShieldCheck className="w-4 h-4 text-emerald-400" />
        <span>100% local</span>
      </button>

      <div className="relative" ref={menuRef}>
        <button
          type="button"
          onClick={() => setMenuOpen((v) => !v)}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold text-white focus-visible:outline-2 focus-visible:outline-blue-400 whitespace-nowrap"
        >
          <Download className="w-4 h-4" strokeWidth={2} />
          <span className="hidden sm:inline">Export</span>
        </button>
        {menuOpen && (
          <div
            role="menu"
            aria-label="Export and file actions"
            className="float-in absolute right-0 top-full mt-1.5 z-40 w-56 p-1 rounded-xl bg-surface border border-line shadow-float"
          >
            {menuItem('Export PNG', ImageIcon, onExportPng, { disabled: !hasNodes })}
            {menuItem('Export SVG', Shapes, onExportSvg, { disabled: !hasNodes })}
            {menuItem('Save as JSON file', FileJson, onExportJson, { disabled: !hasNodes })}
            <div className="h-px bg-line my-1" />
            {menuItem('Open JSON file…', FileUp, onImportJson)}
            <div className="h-px bg-line my-1" />
            {menuItem('Clear canvas', Trash2, onClear, { disabled: !hasNodes, danger: true })}
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={onToggleTheme}
        aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
        title={theme === 'dark' ? 'Light theme' : 'Dark theme'}
        className={headerBtn}
      >
        {theme === 'dark' ? <Sun className="w-[18px] h-[18px]" /> : <Moon className="w-[18px] h-[18px]" />}
      </button>

      <button
        type="button"
        onClick={onOpenShortcuts}
        aria-label="Keyboard shortcuts"
        title="Keyboard shortcuts (?)"
        className={headerBtn.replace('inline-flex', 'hidden sm:inline-flex')}
      >
        <Keyboard className="w-[18px] h-[18px]" />
      </button>
    </header>
  );
}
