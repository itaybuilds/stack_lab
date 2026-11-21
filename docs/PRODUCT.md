# Product Specification — StackLab & Sketch2Flow

## 1. Vision & Positioning

**StackLab** is a zero-backend, browser-first developer workspace. It opens directly into **Sketch2Flow**, an interactive diagramming tool built for technical discussions, system architecture sketching, and quick flowcharts—without sign-in, servers, or paid API keys.

Sketch2Flow unifies two paths on top of one deterministic diagram engine:
1. **Manual Drawing**: Sketch shapes and arrows with **Smart Pen** (auto-straightened via geometric heuristics), draw raw strokes with **Pen**, or place standalone text with **Text**.
2. **Local On-Device AI**: Issue natural-language commands (e.g., `"Create a database below API Gateway"`) to **Needle 3** running locally in a browser Web Worker.

---

## 2. Implemented Features (Current Scope)

### Drawing & Editing
- **Smart Pen (`pen`)**: Single-stroke and multi-stroke geometric recognition for `rectangle`, `circle`, `ellipse`, `terminator`, `diamond`, `parallelogram`, `triangle`, `database` (both single-shot and two-step cap + U-body), straight lines, single-headed arrows, and double-headed arrows, with automatic raw ink fallback.
- **Regular Pen (`ink`)**: Draws raw freehand ink without shape, arrow, or database conversion.
- **Select, Move & Resize (`select`)**:
  - Click any shape, connector, ink stroke, or text label to select.
  - Drag to reposition (updating attached connectors automatically).
  - Drag any of the **8 box handles** on shapes/ink or **2 endpoint handles** on connectors to resize/re-aim in real time, keeping attached arrows anchored.
  - Double-click any shape, connector, or text node to edit its label inline.
- **Continuous Erase (`erase`)**: Click or press-and-drag across multiple objects in one sweep to remove them (and clean up attached connectors).
- **Text (`text`)**: Click canvas or any existing shape/connector to add or edit text inline.
- **Color Palette**: 5 restrained tones (`slate`, `blue`, `red`, `green`, `amber`) applied to new strokes or the currently selected element.
- **Layer Ordering**: Move any selected element 1 layer up (`BringToFront`) or 1 layer down (`SendToBack`) with Undo/Redo support.
- **Excalidraw-Style Zoom & Pan**: Zoom from `0.2%` to `800%` centered on the pointer (`Ctrl/Cmd + Wheel`, trackpad pinch, `Ctrl/Cmd + +/-/0`, or bottom-left HUD), pan via wheel scroll, `Space + Drag`, middle-mouse drag, or empty-canvas Select drag, backed by an adaptive dot grid.
- **Undo / Redo / Clear**: Full immutable history stack; first Undo after shape/arrow recognition restores the original raw stroke, second Undo removes it. Clear is undoable.

### Local AI Assistant (Needle 3)
- Lazy, single-flight download of `needle3.cact` (`~35.3 MB`) on user request with byte progress, cancel, retry, and browser `Cache API` persistence.
- Supports adding shapes (with relative placement like `above`/`below`/`left of`/`right of`), connecting shapes, renaming shapes, recoloring shapes, and deleting shapes (with confirmation gate on low-confidence deletions).

---

## 3. Initial Prompt & User Bug-Fix / Feature History

All user prompts received after initial creation shaped the current product:

1. **Initial Kickoff**: *"Please develop this app called 'stackLab' (Browser without server side)"* using `HANDOFF_8bd63ce4.md`, `StackLab-Codex-Master-Spec_84f58f8a.md`, and design mockups.
2. **Bug Batch 1** (with screenshots `image_f4c99487.png`, `image_dce199ae.png`):
   - *Text button clicked, but does not add any text* → Fixed Text tool pointer handling to reliably open the inline editor.
   - *Painted arrow doesn't convert to real arrow / wide array converts to unwanted shape* → Fixed single/multi-stroke arrow vs polygon scoring.
   - *Eraser only removes first element until mouse is pressed again* → Fixed continuous segment drag-erasing.
3. **Bug Batch 2** (with screenshots `image_82293efd.png`, `image_9940d2a9.png`):
   - *Can't paint database in a single shot or after splitting into circle + body* → Fixed `scoreSingleStrokeDatabase`, delayed premature cap finalization, and added `isCylinderBodyForCap` cap-to-database upgrading.
   - *Arrows between distant elements should connect cleanly* → Added `64px` boundary snapping + `135px` ray-casting + edge-to-edge port anchoring.
4. **Text Overwrite Bug**:
   - *Typing text only keeps the last letter* → Fixed `useEffect` dependency (`[editingKey]` instead of `[editing]`) so `input.select()` only triggers when opening the input.
5. **Layer Controls**:
   - *Add button to send selected element one layer up or down* → Added `REORDER_NODE_LAYER` and toolbar layer buttons.
6. **Needle 3 Relative Placement Bug**:
   - *"Create a database below API Gateway" failed with "Low-confidence Needle 3 suggestion: Add slate database 'Gateway'"* → Reduced Needle 3 tool list to 5 core tools, switched to factual system context, added `groundNeedleToolCalls` + `areSuppressedCallsGroundedInPrompt`, and updated the color chip phrasing.
7. **Infinite Zoom Out**:
   - *Support zoom in and out (infinite zoom out) like Excalidraw* → Implemented `0.2%`–`800%` world-space viewport, adaptive dot grid, and bottom-left zoom bar.
8. **Object Resizing & Regular Pen**:
   - *Resize objects after painting + add a regular pen* → Added 8-handle / connector-endpoint resizing (`RESIZE_NODE`, `RESIZE_CONNECTOR_ENDPOINT`) and the regular freehand **Pen** (`ink`) tool.
9. **Favicon & Header Cleanup**:
   - Added StackLab SVG favicon (`public/favicon.svg`) and removed the top-right GitHub button per user request.

---

## 4. Non-Goals (Out of Scope)

- Backend servers, databases, user accounts, billing, or cloud LLM API calls.
- Real-time multiplayer collaboration / WebSockets.
- OCR/handwriting-to-text recognition or unverified multilingual AI claims (English commands are the supported baseline).
- Autonomous multi-step AI agent loops (currently single-turn tool calling; future experiment).
