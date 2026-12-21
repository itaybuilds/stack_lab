import { DiagramNode, PALETTE_ORDER, PaletteColor, ThemeMode } from '../domain/diagramModel';
import { parseDocument, serializeDocument } from '../domain/persistence';

const DOC_KEY = 'stacklab.sketch2flow.doc.v1';
const VIEW_KEY = 'stacklab.sketch2flow.view.v1';
const PREFS_KEY = 'stacklab.prefs.v1';

export type SavedViewport = { zoom: number; panX: number; panY: number };

export type Prefs = {
  theme: ThemeMode;
  sidebarExpanded: boolean;
  aiBarCollapsed: boolean;
  autoLoadAi: boolean;
  color: PaletteColor;
};

function readJson(key: string): unknown {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: string): boolean {
  try {
    window.localStorage.setItem(key, value);
    return true;
  } catch {
    // Storage full, blocked, or private mode: the caller surfaces the failure.
    return false;
  }
}

export function loadSavedDocument(): { nodes: DiagramNode[]; nextId: number } | null {
  const parsed = parseDocument(readJson(DOC_KEY));
  return parsed.ok ? { nodes: parsed.nodes, nextId: parsed.nextId } : null;
}

export function saveDocument(nodes: DiagramNode[], nextId: number): boolean {
  return writeJson(DOC_KEY, serializeDocument(nodes, nextId, Date.now()));
}

export function loadViewport(): SavedViewport | null {
  const raw = readJson(VIEW_KEY);
  if (typeof raw !== 'object' || raw === null) return null;
  const { zoom, panX, panY } = raw as Record<string, unknown>;
  if (
    typeof zoom !== 'number' ||
    typeof panX !== 'number' ||
    typeof panY !== 'number' ||
    ![zoom, panX, panY].every(Number.isFinite) ||
    zoom <= 0
  ) {
    return null;
  }
  return { zoom, panX, panY };
}

export function saveViewport(viewport: SavedViewport): void {
  writeJson(VIEW_KEY, JSON.stringify(viewport));
}

export function loadPrefs(): Prefs {
  const raw = readJson(PREFS_KEY);
  const data = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const systemDark =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;
  return {
    theme: data.theme === 'dark' || data.theme === 'light' ? data.theme : systemDark ? 'dark' : 'light',
    sidebarExpanded: data.sidebarExpanded === true,
    aiBarCollapsed: data.aiBarCollapsed === true,
    autoLoadAi: data.autoLoadAi !== false,
    color: PALETTE_ORDER.includes(data.color as PaletteColor) ? (data.color as PaletteColor) : 'slate',
  };
}

export function savePrefs(prefs: Prefs): void {
  writeJson(PREFS_KEY, JSON.stringify(prefs));
}
