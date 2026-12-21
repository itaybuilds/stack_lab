# Architecture — StackLab & Sketch2Flow

StackLab is a **100% client-side Single-Page Application (SPA)** built with **React 19**, **TypeScript**, **Vite**, and **Tailwind CSS v4**. All state, recognition, rendering, and AI inference happen inside the user's browser.

---

## 1. Module Boundaries

```text
src/
├── App.tsx                       # Root shell state, autosave, prefs/theme, keyboard shortcuts, export/import
├── main.tsx                      # React entry point
├── index.css                     # Tailwind CSS + light/dark theme tokens + motion utilities
├── components/
│   ├── TopHeader.tsx             # Brand header, autosave status, Export menu, theme toggle, shortcuts
│   ├── Sidebar.tsx               # Collapsible icon rail / mobile drawer navigation
│   ├── DrawingToolbar.tsx        # Floating island: tools, palette, undo/redo, selection actions
│   ├── DrawingBoard.tsx          # SVG canvas: memoized node layer, imperative live ink, zoom/pan/pinch, snapping guides, export
│   ├── AiCommandBar.tsx          # Floating AI bar: prompt, board-aware chips, queue status, confirmation banner
│   └── InfoModals.tsx            # About, community prompt workflow, keyboard shortcuts
├── domain/                       # Pure TypeScript (NO React, DOM, SVG, or WASM imports)
│   ├── diagramModel.ts           # Typed DiagramNode union, ShapeKind, PaletteColor, ToolMode, defaults
│   ├── geometry.ts               # Resampling, smoothing, RDP, hulls, snapping, ray-casting, resize/scaling math
│   ├── recognition.ts            # Deterministic single/multi-stroke shape & arrow classifier + cylinder cap upgrader
│   ├── commands.ts               # Immutable diagramReducer, Undo/Redo history, AI batch executor
│   └── persistence.ts            # Document serialize + strict validation of untrusted saved/imported JSON
├── storage/                      # Browser-only side effects (kept out of the pure domain layer)
│   ├── localStore.ts             # localStorage: document, viewport, preferences
│   └── exporters.ts              # File download + SVG -> PNG rasterization
└── ai/
    ├── cactusEngine.js / .d.ts   # Cactus WASM Emscripten loader
    ├── needleWorker.ts           # Web Worker managing model download, Cache API, cactus_load/init/complete
    ├── needleClient.ts           # Main-thread promise/status bridge to needleWorker
    ├── sketchTools.ts            # 5-tool Needle 3 schema, factual system prompt, validation, entity grounding
    ├── modelAssets.ts            # Model URL / cache name shared by worker and warm-up check
    ├── aiSuggestions.ts          # Pure: board-aware command chips + multi-step prompt splitting
    └── useAiCommands.ts          # Serial prompt queue, grounding, dry-run, dispatch, confirmation state
```

---

## 2. System Component Diagram

```mermaid
flowchart TB
    User[User - Pointer & Keyboard] --> Board[DrawingBoard - React SVG + Viewport]
    User --> Toolbar[DrawingToolbar - Tools, Palette, Layers, History]
    User --> AiPanel[AiAssistantPanel - Prompt & Model Status]

    Board -->|Smart Pen strokes| Rec[recognition.ts - Pure TS Geometry]
    Board -->|Pen strokes / Resize / Move / Text| App[App.tsx - Reducer & Orchestrator]
    Rec -->|RecognitionResult| App

    AiPanel -->|English prompt| Client[needleClient.ts - Main Thread Adapter]
    Client <-->|postMessage| Worker[needleWorker.ts - Web Worker]
    Worker <-->|WASM FFI| Wasm[cactus.wasm + needle3.cact]
    Worker -->|RawNeedleResponse| Tools[sketchTools.ts - Validate & Ground]
    Tools -->|Grounded AiToolCommand batch| App

    App -->|DiagramAction| Reducer[commands.ts - diagramReducer + History]
    Reducer -->|DiagramNode list| Board
```

---

## 3. Typed Diagram & Command Model

### Diagram Nodes (`src/domain/diagramModel.ts`)
- `ShapeNode`: `{ type: 'shape', id, kind, bounds, color, label?, sourceStrokes? }`
- `ConnectorNode`: `{ type: 'connector', id, start: Endpoint, end: Endpoint, direction, color, label?, sourceStrokes? }`
- `InkNode`: `{ type: 'ink', id, strokes, bounds, color }`
- `TextNode`: `{ type: 'text', id, position, text, color }`

### Undoable Commands (`src/domain/commands.ts`)
- `COMMIT_RECOGNITION`: Pushes a 2-step undoable transition (raw ink → recognized shape/connector) or upgrades a recently drawn top oval cap into a `database` cylinder when a U-body stroke is drawn underneath.
- `ADD_INK`: Commits regular **Pen** strokes directly as `InkNode` without recognition or cylinder upgrading.
- `ADD_TEXT`, `UPDATE_LABEL`, `SET_NODE_COLOR`, `DELETE_NODE`, `CLEAR_BOARD`
- `MOVE_NODE`: Translates any node and recomputes attached connector boundary ports (`updateBoundConnectors`).
- `MOVE_NODES`, `DELETE_NODES`, `DUPLICATE_NODES`, `SET_NODES_COLOR`: Multi-selection edits, each one undo step. `translateNodes` keeps a selected connector's shape-bound ends attached (they follow their shapes) and translates only free ends; `DUPLICATE_NODES` re-binds copied connectors to the copied shapes or detaches them. Selection itself is UI state in `App.tsx` (`selectedIds`), not part of the document or history.
- `RESIZE_NODE`: Updates `ShapeNode.bounds` (recomputing bound connectors) or scales `InkNode.strokes` via `scaleInkNode`.
- `RESIZE_CONNECTOR_ENDPOINT`: Re-positions `start` or `end` of a `ConnectorNode` with `32px` shape snapping.
- `REORDER_NODE_LAYER`: Swaps selected node one index `up` or `down` in `nodes`.
- `APPLY_AI_BATCH`: Verifies `expectedRevision` to discard stale async AI completions and atomically executes 1–6 validated tool commands.

---

## 4. Coordinate & Zoom Architecture

`DrawingBoard.tsx` separates **screen space** (DOM pointer coordinates, CSS dot grid, HTML inline text editor) from **world space** (SVG `<g transform="translate(panX, panY) scale(zoom)">` where all `DiagramNode` geometries live):

- `world = (screen - pan) / zoom`
- `screen = world * zoom + pan`
- Hit-test tolerances (`10 / zoom`), selection padding (`5 / zoom`), and resize handles (`8 / zoom`) scale inversely with `zoom` so controls maintain consistent screen-pixel ergonomics from `0.2%` zoom-out to `800%` zoom-in.

---

## Persistence & Autosave

- `App.tsx` debounces (`350 ms`) a save of `{ nodes, nextId }` to `localStorage` key `stacklab.sketch2flow.doc.v1` after every committed change, and writes synchronously on `pagehide` / `visibilitychange: hidden`. Undo history is session-only.
- `domain/persistence.ts` is the single trust boundary for stored and imported documents: `parseDocument` allowlists node types, shape kinds, palette colors and arrow directions, rejects non-finite numbers, caps node/stroke/point counts, drops duplicate or malformed ids, detaches connector bindings to missing shapes, and recomputes `nextId` past the highest surviving id. Raw recognition strokes (`sourceStrokes`) are not persisted.
- Viewport (`stacklab.sketch2flow.view.v1`) and preferences (`stacklab.prefs.v1`: theme, color, sidebar, AI bar, AI auto-warm) are stored separately.
- If `localStorage` is unavailable or full, the header shows **Autosave failed** and drawing continues; JSON export remains available as a backup.

## Rendering Performance

- `NodesLayer` is `memo`-ized, so stroke input, hover, and selection changes do not re-render committed nodes; it is also the exact subtree serialized for SVG/PNG export (overlays live outside it).
- The in-progress stroke writes its path `d` attribute imperatively from coalesced pointer events; React state changes only at stroke start/end.
