import {
  Braces,
  Database,
  MessageSquarePlus,
  Network,
  PanelLeftClose,
  PanelLeftOpen,
  PenTool,
  X,
} from 'lucide-react';

type SidebarProps = {
  mobileOpen: boolean;
  expanded: boolean;
  onToggleExpanded: () => void;
  onCloseMobile: () => void;
  onOpenCommunityModal: () => void;
};

const FUTURE_TOOLS = [
  { label: 'System Design', icon: Network },
  { label: 'DB Designer', icon: Database },
  { label: 'JSON Tools', icon: Braces },
];

export function Sidebar({
  mobileOpen,
  expanded,
  onToggleExpanded,
  onCloseMobile,
  onOpenCommunityModal,
}: SidebarProps) {
  // `wide` renders labels; the desktop rail collapses to icons to give the canvas the room.
  const renderNav = (wide: boolean, isMobile: boolean) => (
    <nav
      aria-label="Workspace tools"
      className={`flex flex-col h-full bg-surface-2 border-r border-line pb-3 ${
        wide ? 'px-3 pt-4' : 'px-2 pt-3 items-center'
      }`}
    >
      {isMobile && (
        <div className="flex items-center justify-between px-2 mb-3">
          <span className="text-xs font-bold tracking-widest uppercase text-muted">Navigation</span>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="inline-flex items-center justify-center w-10 h-10 rounded-lg text-ink-2 hover:bg-line focus-visible:outline-2 focus-visible:outline-accent"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      )}

      {wide && (
        <div className="text-[10px] font-bold tracking-[1.3px] uppercase text-muted px-2.5 mb-1.5">
          Workspace
        </div>
      )}

      <button
        type="button"
        onClick={onCloseMobile}
        aria-current="page"
        title="Sketch2Flow"
        className={`flex items-center gap-2.5 rounded-lg bg-accent-soft text-accent-ink text-[13px] font-semibold focus-visible:outline-2 focus-visible:outline-accent ${
          wide ? 'px-2.5 py-2.5 w-full' : 'w-10 h-10 justify-center'
        }`}
      >
        <PenTool className="w-[18px] h-[18px] shrink-0" strokeWidth={1.85} />
        {wide && <span className="whitespace-nowrap">Sketch2Flow</span>}
      </button>

      <div className={`h-px bg-line my-3 ${wide ? 'mx-2' : 'w-6'}`} />

      {wide && (
        <div className="text-[10px] font-bold tracking-[1.3px] uppercase text-muted px-2.5 mb-1.5">
          Coming Later
        </div>
      )}

      <div className={`flex flex-col gap-1 ${wide ? '' : 'items-center'}`} aria-label="Future tools">
        {FUTURE_TOOLS.map(({ label, icon: Icon }) => (
          <div
            key={label}
            aria-disabled="true"
            title={`${label} — planned`}
            className={`flex items-center gap-2.5 rounded-lg text-[13px] text-muted/70 select-none ${
              wide ? 'px-2.5 py-2.5' : 'w-10 h-10 justify-center'
            }`}
          >
            <Icon className="w-[18px] h-[18px] shrink-0" strokeWidth={1.7} />
            {wide && <span className="whitespace-nowrap">{label}</span>}
          </div>
        ))}
      </div>

      <div className={`mt-auto flex flex-col gap-1 ${wide ? '' : 'items-center'}`}>
        <button
          type="button"
          onClick={() => {
            onCloseMobile();
            onOpenCommunityModal();
          }}
          title="Suggest a feature"
          className={`flex items-center gap-2.5 rounded-lg text-[13px] text-ink-2 hover:bg-line transition-colors focus-visible:outline-2 focus-visible:outline-accent ${
            wide ? 'px-2.5 py-2.5 w-full text-left' : 'w-10 h-10 justify-center'
          }`}
        >
          <MessageSquarePlus className="w-[18px] h-[18px] shrink-0" strokeWidth={1.75} />
          {wide && <span className="whitespace-nowrap">Suggest a feature</span>}
        </button>
        {!isMobile && (
          <button
            type="button"
            onClick={onToggleExpanded}
            aria-label={expanded ? 'Collapse sidebar' : 'Expand sidebar'}
            aria-expanded={expanded}
            title={expanded ? 'Collapse sidebar' : 'Expand sidebar'}
            className={`flex items-center gap-2.5 rounded-lg text-[13px] text-muted hover:bg-line transition-colors focus-visible:outline-2 focus-visible:outline-accent ${
              wide ? 'px-2.5 py-2.5 w-full text-left' : 'w-10 h-10 justify-center'
            }`}
          >
            {expanded ? (
              <PanelLeftClose className="w-[18px] h-[18px] shrink-0" strokeWidth={1.75} />
            ) : (
              <PanelLeftOpen className="w-[18px] h-[18px] shrink-0" strokeWidth={1.75} />
            )}
            {wide && <span className="whitespace-nowrap">Collapse</span>}
          </button>
        )}
      </div>
    </nav>
  );

  return (
    <>
      <aside
        className={`hidden md:block shrink-0 h-full transition-[width] duration-150 ${
          expanded ? 'w-[216px]' : 'w-14'
        }`}
      >
        {renderNav(expanded, false)}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-[264px] max-w-[82vw] h-full shadow-xl">
            {renderNav(true, true)}
          </aside>
        </div>
      )}
    </>
  );
}
