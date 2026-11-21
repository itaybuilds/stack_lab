# Architecture — StackLab & Sketch2Flow

StackLab is a **100% client-side Single-Page Application (SPA)** built with **React 19**, **TypeScript**, **Vite**, and **Tailwind CSS v4**. All state, recognition, rendering, and AI inference happen inside the user's browser.

---

## 1. Module Boundaries

```text
src/
├── App.tsx                       # Root shell state, keyboard shortcuts, AI batch orchestration
├── main.tsx                      # React entry point
├── index.css                     # Tailwind CSS + typography utilities
├── components/
│   ├── TopHeader.tsx             # Dark navy brand header & mobile drawer trigger
│   ├── Sidebar.tsx               # Workspace navigation & "Suggest a feature" modal trigger
│   ├── DrawingToolbar.tsx        # Tools (Smart Pen, Pen, Select, Erase, Text), palette, layer order, undo/redo/clear
│   ├── DrawingBoard.tsx          # Interactive SVG canvas, world/screen zoom-pan transform, resize handles, inline text editor
│   ├── AiAssistantPanel.tsx      # Lazy Needle 3 status/progress, prompt input, confirmation banner, example chips
│   └── InfoModals.tsx            # Community prompt workflow modal
├── domain/                       # Pure TypeScript (NO React, DOM, SVG, or WASM imports)
│   ├── diagramModel.ts           # Typed DiagramNode union, ShapeKind, PaletteColor, ToolMode, defaults
│   ├── geometry.ts               # Resampling, smoothing, RDP, hulls, snapping, ray-casting, resize/scaling math
│   ├── recognition.ts            # Deterministic single/multi-stroke shape & arrow classifier + cylinder cap upgrader
│   └── commands.ts               # Immutable diagramReducer, Undo/Redo history, AI batch executor
└── ai/
    ├── cactusEngine.js / .d.ts   # Cactus WASM Emscripten loader
    ├── needleWorker.ts           # Web Worker managing model download, Cache API, cactus_load/init/complete
    ├── needleClient.ts           # Main-thread promise/status bridge to needleWorker
    └── sketchTools.ts            # 5-tool Needle 3 schema, factual system prompt, validation, entity grounding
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
