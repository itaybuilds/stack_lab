# Changelog

All notable features, architectural changes, and bug fixes for **StackLab / Sketch2Flow** are documented here.

## Unreleased / Current Browser Release

### Multi-Select & Selection AI

- **Multi-select**: with the Select tool, drag on empty canvas to box-select (`nodesInRect`; arrows are tested as line segments), `Shift`/`Ctrl`/`Cmd`-click adds or removes one object, and `Ctrl/Cmd+A` or the toolbar **Select all** button selects everything. A group moves (with snapping), nudges, recolors, duplicates and deletes as one undoable step.
- **New reducer actions**: `MOVE_NODES`, `DELETE_NODES`, `DUPLICATE_NODES`, `SET_NODES_COLOR`. Group moves keep arrows attached to their shapes (`translateNodes`); duplicated arrows re-attach to the duplicated shapes.
- **Behavior change**: dragging empty canvas with the Select tool now draws a selection box instead of panning. Pan with `Space + drag`, the wheel/trackpad, middle mouse, or two fingers.
- **Selection bar** (`SelectionBar.tsx`): floats next to the selection with up to two one-click AI commands, **Ask AI**, Duplicate and Delete.
- **Group AI commands** (`buildContextSuggestions`): with several labeled shapes selected, chips offer `Connect these N in order` and `Make all <color>`. They are multi-step prompts run step by step through real Needle 3 inference.
- AI input: `Tab` on an empty input fills the top suggestion; the placeholder reflects the selection.
- README links to the live app.

### Pro Workspace: Autosave, Floating UI, Dark Mode & AI in the Drawing Flow

#### Persistence & export
- **Local autosave**: the board saves to `localStorage` (`stacklab.sketch2flow.doc.v1`) 350 ms after every change and synchronously when the tab is hidden or closed; it is restored on the next visit along with the viewport and preferences. Header shows the save state.
- **`src/domain/persistence.ts`**: versioned document format with strict validation of stored/imported JSON (allowlisted enums, finite numbers, size caps, id checks, dangling connector bindings detached).
- **Export menu**: PNG (2x), SVG, JSON save, JSON open (undoable `LOAD_DOCUMENT`), Clear canvas.

#### UI & visibility
- Full-bleed canvas with a floating toolbar island, floating AI command bar, collapsible sidebar rail, and a 48px header. Replaced `AiAssistantPanel.tsx` with `AiCommandBar.tsx`.
- **Light and dark themes** driven by CSS variables, with a high-contrast dark diagram palette (`PALETTE_STYLES_DARK`).
- Thicker strokes, larger bold labels with word wrap (up to three lines), hover outlines, stronger grid dots, keyboard shortcut sheet (`?`).
- Tool shortcuts (`1-5` / `S P V E T`), `Enter` to label, `Ctrl/Cmd+D` duplicate (`DUPLICATE_NODE`), arrow-key nudge, zoom to fit (`Shift+1`), animated zoom/pan.

#### Drawing feel
- Live ink is drawn imperatively from coalesced pointer events with curve smoothing; committed nodes are a memoized layer that no longer re-renders per pointer sample.
- Alignment snapping guides while dragging (`computeDragSnap`, 6 screen px, `Alt` to disable), with bound connectors following live.
- Recognized shapes pop in and are auto-selected so `Enter` names them immediately.
- Two-finger pinch zoom and pan on touch devices.

#### Local AI
- Model warms up in the background when its weights are already cached.
- Board-aware one-click command chips, serial prompt queue, multi-step commands (`"A, then B"`), `↑/↓` prompt history, `/` and `Ctrl/Cmd+K` focus.
- AI results are grounded against the board at completion time, so drawing while the model thinks no longer discards the result.
- **Fix**: AI placement no longer clamps to the fixed `960x560` logical board. Free shapes land in the visible viewport; relative placement follows anchors anywhere on the infinite canvas; the view pans to off-screen results and pulses what changed.
- **Grounding repairs** found by running the real weights: collapsed `connect_shapes` endpoints, placement phrases swallowed into labels (`"Store below Client"`), unlabeled `add_shape` emitted for `"Make <Shape> <color>"`. Relative descriptions now read `right of` / `left of`.
- One retry with the `Create`/`Add` synonym when the model returns no calls.

### Initial Build (v1 Baseline from Master Spec)
- Built **StackLab** browser-only workspace (`React 19`, `TypeScript`, `Vite`, `Tailwind CSS`) landing directly in **Sketch2Flow**.
- Implemented pure TypeScript geometric recognizer (`src/domain/recognition.ts`) supporting rectangles, circles, ellipses, terminators, diamonds, parallelograms, triangles, database cylinders, lines, single-headed arrows, double-headed arrows, and raw ink fallback.
- Implemented immutable typed command engine & Undo/Redo history (`src/domain/commands.ts`), restoring raw recognition strokes on first Undo and removing on second Undo.
- Integrated real on-device **Cactus Compute Needle 3** WASM inside a Web Worker (`src/ai/needleWorker.ts`, `public/ai/cactus.wasm`) with lazy download from Hugging Face, Cache API persistence, cancel/retry UI, and undoable atomic AI batches.

### Bug Fixes & Enhancements

#### 1. Text Tool, Arrow Recognition & Continuous Drag-Erase Fixes
- **Text button click-to-add**: Fixed pointer capture / click handling on the **Text** tool so clicking anywhere on the canvas or on an existing shape/connector reliably opens the inline text editor and persists labels/text nodes.
- **Arrow recognition & wide-arrow distortion**: Tightened single-stroke and multi-stroke arrow detection vs closed-shape classification so drawn arrows convert accurately into real `connector` lines/arrows instead of unwanted polygon/rectangle matches.
- **Continuous drag-erase**: Updated **Erase** mode (`eraseAlongSegment`) to sample continuously across `pointermove` segments using a per-drag `erasedThisDragRef` set, allowing the user to sweep across multiple elements in one press-and-drag motion rather than clicking each element separately.

#### 2. Single-Shot & Two-Step Database Cylinder Recognition + Long-Range Arrow Snapping
- **Single-shot database cylinders**: Added/tuned `scoreSingleStrokeDatabase` so a cylinder drawn in one continuous stroke is recognized reliably as `database`.
- **Two-step split database cylinders**: Improved `canAutoFinalizeSingleStroke` (holding flat/medium top oval caps briefly) and added `isCylinderBodyForCap` + post-commit upgrade in `COMMIT_RECOGNITION` so drawing a top ellipse/circle first and a U-shaped body underneath upgrades cleanly into a single `database` cylinder (with undo restoring the intermediate state).
- **Spaced-apart arrow snapping**: Expanded `snapEndpointToShapes` (`64px`), added directional ray-casting (`findShapeAlongRay` up to `135px` with `20px` corridor), same-shape snap collision resolution, and edge-to-edge port anchoring (`computeConnectorAnchors`) so arrows drawn between two distant shapes snap cleanly to both borders.

#### 3. Inline Text Input Cursor Fix
- Fixed `DrawingBoard` inline text editor focus `useEffect` dependency from `[editing]` to `[editingKey]` so `input.select()` only runs once when opening the editor—preventing typed characters from overwriting everything except the last letter.

#### 4. Layer Ordering Controls
- Added `REORDER_NODE_LAYER` (`up` / `down`) action in `src/domain/commands.ts`, undo support, and `BringToFront` / `SendToBack` buttons in `DrawingToolbar.tsx` to move a selected element one layer up or down.

#### 5. Local Needle 3 Relative Placement Fix (`"Create a database below API Gateway"`)
- **<= 5 Tool Constraint & Factual Prompt**: Reduced `SKETCH_TOOL_DEFINITIONS` from 6 to 5 core tools (`add_shape`, `connect_shapes`, `rename_shape`, `set_shape_color`, `delete_shape` while retaining `move_shape` execution support) to prevent Needle 3 >5-tool embedding retrieval degradation, and changed `buildCompactSystemPrompt` to emit concise factual board state.
- **Post-Inference Entity Grounding (`groundNeedleToolCalls`)**: Resolves relative placement phrases (`below`, `above`, `left of`, `right of`, `next to`, etc.) against existing board shapes, clears leaked direction/anchor words from `label` (such as `"Gateway"` or `"Below"`), preserves explicit `called <name>` labels, repairs swapped `rename_shape` target/label pairs, and re-grounds misclassified `"Make <Shape> <color>"` edits.
- **Prompt-Grounded Suppressed Execution**: Added `areSuppressedCallsGroundedInPrompt` so non-destructive Needle 3 `suppressed_calls` (`confidence < 0.10`, `negation: false`) that are explicitly corroborated by keywords and existing board labels execute immediately as undoable edits instead of blocking on a confirmation banner; destructive `delete_shape` calls still require confirmation.
- **Example Chip**: Updated the color example chip to `"Change API Gateway color to green"`.

#### 6. Excalidraw-Style Infinite Zoom Out & Pan
- Added `{ zoom, panX, panY }` world-space viewport (`MIN_ZOOM = 0.002` / `0.2%` up to `MAX_ZOOM = 8` / `800%`).
- Added cursor-anchored `Ctrl/Cmd + Wheel` & trackpad pinch zoom, plain wheel panning, `Space + Drag` / middle-mouse drag / empty-canvas Select drag panning, `Ctrl/Cmd + +/-/0` shortcuts, adaptive dot grid scaling (`14px–44px`), and the bottom-left zoom pill (`-`, percentage reset, `+`, reset view).

#### 7. Object Resizing & Regular Freehand Pen
- **8-Handle & Endpoint Resizing**: Added `computeResizedBounds` and `scaleInkNode` in `src/domain/geometry.ts`, `RESIZE_NODE` and `RESIZE_CONNECTOR_ENDPOINT` actions in `src/domain/commands.ts`, zoom-scaled interactive handles in `DrawingBoard.tsx`, live resize previews, and automatic bound connector updates (`updateBoundConnectors`).
- **Regular Pen (`ink`)**: Added `Pen` (`Pencil` icon) alongside `Smart Pen` in `DrawingToolbar.tsx` and `ADD_INK` in `commands.ts` so users can draw raw freehand ink without triggering shape, arrow, or database auto-conversion.

#### 8. Branding & Header Polish
- Added custom StackLab SVG favicon (`public/favicon.svg`) linked in `index.html`.
- Removed the GitHub icon and text button from the top-right corner of `TopHeader.tsx`.
