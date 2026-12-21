import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { AiSuggestion, buildContextSuggestions } from './ai/aiSuggestions';
import { useAiCommands } from './ai/useAiCommands';
import { AiCommandBar } from './components/AiCommandBar';
import { DrawingBoard, DrawingBoardHandle, Viewport } from './components/DrawingBoard';
import { DrawingToolbar, TOOL_SHORTCUTS } from './components/DrawingToolbar';
import { InfoModals, ModalKind } from './components/InfoModals';
import { SelectionBar } from './components/SelectionBar';
import { Sidebar } from './components/Sidebar';
import { SaveState, TopHeader } from './components/TopHeader';
import {
  Bounds,
  getPaletteStyles,
  PaletteColor,
  Point,
  ToolMode,
} from './domain/diagramModel';
import {
  createInitialHistoryState,
  diagramReducer,
  duplicateIdsFor,
} from './domain/commands';
import { parseDocument, serializeDocument } from './domain/persistence';
import { RecognitionResult } from './domain/recognition';
import { downloadBlob, downloadText, exportFileStamp, svgToPngBlob } from './storage/exporters';
import {
  loadPrefs,
  loadSavedDocument,
  loadViewport,
  Prefs,
  saveDocument,
  savePrefs,
  saveViewport,
} from './storage/localStore';

const AUTOSAVE_DELAY_MS = 350;
const MAX_IMPORT_BYTES = 5 * 1024 * 1024;

function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return Boolean(
    el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)
  );
}

export default function App() {
  const [history, dispatch] = useReducer(diagramReducer, undefined, () =>
    createInitialHistoryState(loadSavedDocument())
  );
  const historyRef = useRef(history);
  historyRef.current = history;
  const nodes = history.present.nodes;

  const [prefs, setPrefs] = useState<Prefs>(loadPrefs);
  const [initialViewport] = useState<Viewport | null>(loadViewport);
  const [tool, setTool] = useState<ToolMode>('pen');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const selectedIdsRef = useRef(selectedIds);
  selectedIdsRef.current = selectedIds;
  // Label editing, layer order and the AI's "[selected]" hint apply to a single selection
  const selectedId = selectedIds.length === 1 ? selectedIds[0] : null;
  const selectedIdRef = useRef(selectedId);
  selectedIdRef.current = selectedId;
  const setSelectedId = useCallback((id: string | null) => setSelectedIds(id ? [id] : []), []);
  const [stagedPrompt, setStagedPrompt] = useState<{ text: string; nonce: number } | null>(null);
  const [statusText, setStatusText] = useState(() =>
    nodes.length > 0 ? 'Restored your last diagram' : 'Ready to draw'
  );
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [openModal, setOpenModal] = useState<ModalKind | null>(null);
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const [highlightIds, setHighlightIds] = useState<string[]>([]);

  const boardRef = useRef<DrawingBoardHandle | null>(null);
  const aiInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const viewportRef = useRef<Viewport>(initialViewport ?? { zoom: 1, panX: 0, panY: 0 });
  const viewportTimerRef = useRef<number | null>(null);
  const highlightTimerRef = useRef<number | null>(null);
  const autoSelectNewNodeRef = useRef(false);

  const palettes = getPaletteStyles(prefs.theme);
  const activeColor = prefs.color;

  // ---- Preferences & theme -------------------------------------------------

  useEffect(() => {
    document.documentElement.dataset.theme = prefs.theme;
    savePrefs(prefs);
  }, [prefs]);

  const updatePrefs = useCallback((patch: Partial<Prefs>) => {
    setPrefs((prev) => ({ ...prev, ...patch }));
  }, []);

  // ---- Autosave ------------------------------------------------------------

  const skipFirstSaveRef = useRef(true);
  const dirtyRef = useRef(false);

  const flushSave = useCallback(() => {
    if (!dirtyRef.current) return;
    dirtyRef.current = false;
    const current = historyRef.current;
    setSaveState(saveDocument(current.present.nodes, current.nextId) ? 'saved' : 'error');
  }, []);

  useEffect(() => {
    if (skipFirstSaveRef.current) {
      skipFirstSaveRef.current = false;
      return;
    }
    dirtyRef.current = true;
    setSaveState('saving');
    const timer = window.setTimeout(flushSave, AUTOSAVE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [nodes, history.nextId, flushSave]);

  // Never lose the last edit: write synchronously when the tab is hidden or closed
  useEffect(() => {
    const onHide = () => {
      flushSave();
      saveViewport(viewportRef.current);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') onHide();
    };
    window.addEventListener('pagehide', onHide);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', onHide);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [flushSave]);

  const handleViewportChange = useCallback((viewport: Viewport) => {
    viewportRef.current = viewport;
    if (viewportTimerRef.current !== null) window.clearTimeout(viewportTimerRef.current);
    viewportTimerRef.current = window.setTimeout(() => {
      viewportTimerRef.current = null;
      saveViewport(viewport);
    }, 400);
  }, []);

  // ---- Selection -----------------------------------------------------------

  // Drop selected ids whose nodes were removed (undo/clear/delete/AI edit)
  useEffect(() => {
    setSelectedIds((prev) => {
      if (prev.length === 0) return prev;
      const alive = new Set(nodes.map((n) => n.id));
      const next = prev.filter((id) => alive.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [nodes]);

  // After the Smart Pen recognizes a shape or arrow, select it so Enter labels it right away
  useEffect(() => {
    if (!autoSelectNewNodeRef.current) return;
    autoSelectNewNodeRef.current = false;
    const last = nodes[nodes.length - 1];
    if (last && (last.type === 'shape' || last.type === 'connector')) {
      setSelectedId(last.id);
    }
  }, [nodes, setSelectedId]);

  const selectedIndex = selectedId ? nodes.findIndex((n) => n.id === selectedId) : -1;
  const selectedNode = selectedIndex === -1 ? undefined : nodes[selectedIndex];

  // ---- Diagram actions -----------------------------------------------------

  const handleUndo = useCallback(() => {
    dispatch({ type: 'UNDO' });
    setStatusText('Undid last action');
  }, []);

  const handleRedo = useCallback(() => {
    dispatch({ type: 'REDO' });
    setStatusText('Redid action');
  }, []);

  const handleClear = useCallback(() => {
    dispatch({ type: 'CLEAR_BOARD' });
    setSelectedId(null);
    setStatusText('Cleared canvas · Undo restores it');
  }, [setSelectedId]);

  const handleSelectTool = useCallback((next: ToolMode) => {
    setTool(next);
    if (next === 'ink' || next === 'erase') setSelectedId(null);
  }, [setSelectedId]);

  const handleSelectAll = useCallback(() => {
    const ids = historyRef.current.present.nodes.map((n) => n.id);
    if (ids.length === 0) return;
    setTool('select');
    setSelectedIds(ids);
    setStatusText(`Selected all ${ids.length} object${ids.length === 1 ? '' : 's'}`);
  }, []);

  const handleSelectColor = useCallback(
    (nextColor: PaletteColor) => {
      updatePrefs({ color: nextColor });
      // Recolor only an explicit Select-tool selection, so picking the next pen color
      // never repaints the shape that was just drawn.
      if (selectedIds.length > 0 && tool === 'select') {
        dispatch({ type: 'SET_NODES_COLOR', ids: selectedIds, color: nextColor });
      }
    },
    [selectedIds, tool, updatePrefs]
  );

  const handleMoveLayer = useCallback(
    (direction: 'up' | 'down') => {
      if (!selectedId) return;
      dispatch({ type: 'REORDER_NODE_LAYER', id: selectedId, direction });
      setStatusText(direction === 'up' ? 'Moved one layer forward' : 'Moved one layer back');
    },
    [selectedId]
  );

  const handleDeleteSelected = useCallback(() => {
    const ids = selectedIdsRef.current;
    if (ids.length === 0) return;
    dispatch({ type: 'DELETE_NODES', ids });
    setSelectedIds([]);
    setStatusText(
      ids.length === 1 ? 'Deleted object' : `Deleted ${ids.length} objects · Undo restores them`
    );
  }, []);

  const handleDuplicate = useCallback(() => {
    const current = historyRef.current;
    const ids = selectedIdsRef.current;
    const copies = duplicateIdsFor(current.present.nodes, ids, current.nextId);
    if (copies.length === 0) return;
    dispatch({ type: 'DUPLICATE_NODES', ids });
    setSelectedIds(copies);
    setStatusText(copies.length === 1 ? 'Duplicated object' : `Duplicated ${copies.length} objects`);
  }, []);

  const handleCommitRecognition = useCallback(
    (result: RecognitionResult, sourceStrokes: Point[][]) => {
      autoSelectNewNodeRef.current = result.type !== 'ink';
      dispatch({ type: 'COMMIT_RECOGNITION', result, sourceStrokes });
    },
    []
  );

  const handleAddInk = useCallback((strokes: Point[][], color: PaletteColor) => {
    dispatch({ type: 'ADD_INK', strokes, color });
  }, []);

  const handleMoveNode = useCallback((id: string, dx: number, dy: number) => {
    dispatch({ type: 'MOVE_NODE', id, dx, dy });
  }, []);

  const handleMoveNodes = useCallback((ids: string[], dx: number, dy: number) => {
    dispatch({ type: 'MOVE_NODES', ids, dx, dy });
  }, []);

  const handleResizeNode = useCallback((id: string, bounds: Bounds) => {
    dispatch({ type: 'RESIZE_NODE', id, bounds });
  }, []);

  const handleResizeConnectorEndpoint = useCallback(
    (id: string, endpoint: 'start' | 'end', point: Point) => {
      dispatch({ type: 'RESIZE_CONNECTOR_ENDPOINT', id, endpoint, point });
    },
    []
  );

  const handleUpdateLabel = useCallback((id: string, label: string) => {
    dispatch({ type: 'UPDATE_LABEL', id, label });
  }, []);

  const handleAddText = useCallback((position: Point, text: string, color: PaletteColor) => {
    dispatch({ type: 'ADD_TEXT', position, text, color });
  }, []);

  const handleDeleteNode = useCallback((id: string) => {
    dispatch({ type: 'DELETE_NODE', id });
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : prev));
  }, []);

  // ---- Local AI ------------------------------------------------------------

  const getPlacementArea = useCallback((): Bounds | undefined => {
    const visible = boardRef.current?.getVisibleWorldBounds();
    if (!visible) return undefined;
    // Keep free-placed AI shapes clear of the floating toolbar and command bar
    const zoom = viewportRef.current.zoom;
    const top = 64 / zoom;
    const bottom = 130 / zoom;
    if (visible.height - top - bottom < 160 / zoom) return visible;
    return { ...visible, y: visible.y + top, height: visible.height - top - bottom };
  }, []);

  const handleAiApplied = useCallback((summary: string, changedIds: string[]) => {
    setStatusText(summary);
    setHighlightIds(changedIds);
    if (highlightTimerRef.current !== null) window.clearTimeout(highlightTimerRef.current);
    highlightTimerRef.current = window.setTimeout(() => {
      highlightTimerRef.current = null;
      setHighlightIds([]);
    }, 1800);
  }, []);

  const ai = useAiCommands({
    historyRef,
    selectedIdRef,
    dispatch,
    getPlacementArea,
    onApplied: handleAiApplied,
    autoWarm: prefs.autoLoadAi,
  });

  const suggestions = useMemo(
    () => buildContextSuggestions(nodes, selectedIds),
    [nodes, selectedIds]
  );
  const aiReady = ai.snapshot.status === 'ready' || ai.snapshot.status === 'thinking';
  const aiPlaceholder =
    selectedIds.length > 1
      ? `Ask AI about these ${selectedIds.length} objects, or press Tab for a suggestion`
      : suggestions.length > 0
        ? `Ask AI: "${suggestions[0].prompt}" — Tab to use it`
        : undefined;
  const aiHint =
    selectedNode?.type === 'shape' && !selectedNode.label
      ? 'Press Enter to label this shape, then the AI can connect, recolor, or build around it.'
      : suggestions.length === 0 &&
          nodes.some((n) => n.type === 'shape') &&
          !nodes.some((n) => n.type === 'shape' && n.label)
        ? 'Label a shape (select it, press Enter) to unlock one-click AI actions.'
        : null;

  const focusAi = useCallback(() => {
    if (prefs.aiBarCollapsed) updatePrefs({ aiBarCollapsed: false });
    // Wait a frame so the input exists when the bar was collapsed
    requestAnimationFrame(() => aiInputRef.current?.focus());
  }, [prefs.aiBarCollapsed, updatePrefs]);

  // One click from the selection bar: run on the model when it is loaded, otherwise stage the
  // command in the input so a click never starts the 35 MB download by surprise.
  const submitAi = ai.submit;
  const handleRunSuggestion = useCallback(
    (suggestion: AiSuggestion) => {
      if (aiReady) {
        submitAi(suggestion.prompt);
      } else {
        setStagedPrompt((prev) => ({ text: suggestion.prompt, nonce: (prev?.nonce ?? 0) + 1 }));
        focusAi();
      }
    },
    [aiReady, submitAi, focusAi]
  );

  // ---- Export / import -----------------------------------------------------

  const handleExportSvg = useCallback(() => {
    const out = boardRef.current?.buildExportSvg();
    if (!out) return;
    downloadText(out.svg, `sketch2flow-${exportFileStamp()}.svg`, 'image/svg+xml');
    setStatusText('Exported SVG');
  }, []);

  const handleExportPng = useCallback(async () => {
    const out = boardRef.current?.buildExportSvg();
    if (!out) return;
    try {
      const blob = await svgToPngBlob(out.svg, out.width, out.height);
      downloadBlob(blob, `sketch2flow-${exportFileStamp()}.png`);
      setStatusText('Exported PNG');
    } catch (err) {
      setStatusText(err instanceof Error ? err.message : 'PNG export failed');
    }
  }, []);

  const handleExportJson = useCallback(() => {
    const current = historyRef.current;
    downloadText(
      serializeDocument(current.present.nodes, current.nextId, Date.now()),
      `sketch2flow-${exportFileStamp()}.json`,
      'application/json'
    );
    setStatusText('Saved JSON file');
  }, []);

  const handleImportFile = useCallback(async (file: File) => {
    if (file.size > MAX_IMPORT_BYTES) {
      setStatusText('That file is too large to open (5 MB max)');
      return;
    }
    const parsed = parseDocument(await file.text());
    if (!parsed.ok) {
      setStatusText(`Could not open file: ${parsed.error}`);
      return;
    }
    dispatch({ type: 'LOAD_DOCUMENT', nodes: parsed.nodes, nextId: parsed.nextId });
    setSelectedId(null);
    setStatusText(`Opened ${file.name} · Undo restores the previous board`);
    window.setTimeout(() => boardRef.current?.zoomToFit(), 80);
  }, [setSelectedId]);

  // ---- Keyboard shortcuts --------------------------------------------------

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();

      if (mod && key === 'k') {
        e.preventDefault();
        focusAi();
        return;
      }
      if (isTypingTarget(e.target)) return;

      if (mod && key === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if (mod && key === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (mod && key === 'a') {
        e.preventDefault();
        handleSelectAll();
        return;
      }
      if (mod && key === 'd') {
        e.preventDefault();
        handleDuplicate();
        return;
      }
      if (mod || e.altKey) return;

      if (e.key === '/') {
        e.preventDefault();
        focusAi();
        return;
      }
      if (e.key === '?') {
        e.preventDefault();
        setOpenModal('shortcuts');
        return;
      }
      if (e.key === 'Escape') {
        setSelectedId(null);
        setOpenModal(null);
        setMobileMenuOpen(false);
        return;
      }

      const selection = selectedIdsRef.current;
      if (selection.length > 0) {
        if (e.key === 'Delete' || e.key === 'Backspace') {
          e.preventDefault();
          handleDeleteSelected();
          return;
        }
        if (e.key === 'Enter' && selection.length === 1) {
          e.preventDefault();
          boardRef.current?.editLabel(selection[0]);
          return;
        }
        if (e.key.startsWith('Arrow')) {
          e.preventDefault();
          const step = e.shiftKey ? 10 : 1;
          const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
          const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
          dispatch(
            selection.length === 1
              ? { type: 'MOVE_NODE', id: selection[0], dx, dy }
              : { type: 'MOVE_NODES', ids: selection, dx, dy }
          );
          return;
        }
      }

      if (!e.shiftKey && !e.repeat) {
        const match = TOOL_SHORTCUTS.find(
          (t) => t.digit === e.key || t.letter.toLowerCase() === key
        );
        if (match) {
          e.preventDefault();
          handleSelectTool(match.id);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    focusAi,
    handleUndo,
    handleRedo,
    handleDuplicate,
    handleDeleteSelected,
    handleSelectAll,
    handleSelectTool,
    setSelectedId,
  ]);

  return (
    <div className="h-[100dvh] flex flex-col bg-bg overflow-hidden">
      <TopHeader
        onOpenMobileMenu={() => setMobileMenuOpen(true)}
        saveState={saveState}
        theme={prefs.theme}
        onToggleTheme={() => updatePrefs({ theme: prefs.theme === 'dark' ? 'light' : 'dark' })}
        hasNodes={nodes.length > 0}
        onExportPng={handleExportPng}
        onExportSvg={handleExportSvg}
        onExportJson={handleExportJson}
        onImportJson={() => fileInputRef.current?.click()}
        onClear={handleClear}
        onOpenShortcuts={() => setOpenModal('shortcuts')}
        onOpenAbout={() => setOpenModal('about')}
      />

      <div className="flex-1 min-h-0 flex">
        <Sidebar
          mobileOpen={mobileMenuOpen}
          expanded={prefs.sidebarExpanded}
          onToggleExpanded={() => updatePrefs({ sidebarExpanded: !prefs.sidebarExpanded })}
          onCloseMobile={() => setMobileMenuOpen(false)}
          onOpenCommunityModal={() => setOpenModal('community')}
        />

        <main className="flex-1 min-w-0 flex flex-col overflow-hidden">
          <DrawingBoard
            ref={boardRef}
            nodes={nodes}
            tool={tool}
            activeColor={activeColor}
            selectedIds={selectedIds}
            theme={prefs.theme}
            highlightIds={highlightIds}
            initialViewport={initialViewport}
            onViewportChange={handleViewportChange}
            onSelectNode={setSelectedId}
            onSelectNodes={setSelectedIds}
            onCommitRecognition={handleCommitRecognition}
            onAddInk={handleAddInk}
            onMoveNode={handleMoveNode}
            onMoveNodes={handleMoveNodes}
            onResizeNode={handleResizeNode}
            onResizeConnectorEndpoint={handleResizeConnectorEndpoint}
            onUpdateLabel={handleUpdateLabel}
            onAddText={handleAddText}
            onDeleteNode={handleDeleteNode}
            statusText={statusText}
            onStatusChange={setStatusText}
            topOverlay={
              <DrawingToolbar
                tool={tool}
                onSelectTool={handleSelectTool}
                color={activeColor}
                palettes={palettes}
                onSelectColor={handleSelectColor}
                canUndo={history.past.length > 0}
                canRedo={history.future.length > 0}
                hasSelection={selectedIds.length > 0}
                canSelectAll={nodes.length > 0 && selectedIds.length < nodes.length}
                onSelectAll={handleSelectAll}
                canMoveLayerUp={selectedIndex !== -1 && selectedIndex < nodes.length - 1}
                canMoveLayerDown={selectedIndex > 0}
                onMoveLayerUp={() => handleMoveLayer('up')}
                onMoveLayerDown={() => handleMoveLayer('down')}
                onDuplicate={handleDuplicate}
                onDeleteSelected={handleDeleteSelected}
                onUndo={handleUndo}
                onRedo={handleRedo}
              />
            }
            selectionOverlay={
              selectedIds.length > 0 ? (
                <SelectionBar
                  count={selectedIds.length}
                  suggestions={suggestions}
                  aiBusy={ai.activity !== null}
                  onRunSuggestion={handleRunSuggestion}
                  onAskAi={focusAi}
                  onDuplicate={handleDuplicate}
                  onDelete={handleDeleteSelected}
                />
              ) : undefined
            }
            bottomOverlay={
              <AiCommandBar
                inputRef={aiInputRef}
                status={ai.snapshot.status}
                progress={ai.snapshot.progress}
                errorMessage={ai.snapshot.errorMessage}
                feedback={ai.feedback}
                activity={ai.activity}
                pendingConfirmation={ai.pendingConfirmation}
                suggestions={suggestions}
                hint={aiHint}
                placeholder={aiPlaceholder}
                stagedPrompt={stagedPrompt}
                collapsed={prefs.aiBarCollapsed}
                onToggleCollapsed={() => updatePrefs({ aiBarCollapsed: !prefs.aiBarCollapsed })}
                onLoadModel={ai.loadModel}
                onCancelLoad={ai.cancelLoad}
                onSubmitPrompt={ai.submit}
                onConfirmPending={ai.confirmPending}
                onDismissPending={ai.dismissPending}
                onClearFeedback={ai.clearFeedback}
              />
            }
          />
        </main>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        aria-hidden="true"
        tabIndex={-1}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void handleImportFile(file);
        }}
      />

      <InfoModals openModal={openModal} onClose={() => setOpenModal(null)} />
    </div>
  );
}
