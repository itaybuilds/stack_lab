# Roadmap

## Completed (Current Release)
- [x] Browser-only StackLab shell & Sketch2Flow workspace (React 19 + TypeScript + Vite + Tailwind CSS)
- [x] Smart Pen geometric recognizer (8 shape kinds, single/double arrows, lines, raw ink fallback)
- [x] Single-shot & split-stroke database cylinder recognition
- [x] Long-distance arrow snapping (`64px` snap + `135px` ray-casting + edge-to-edge anchors)
- [x] Regular freehand **Pen** tool (`ink` mode)
- [x] Select, drag-move, inline text/label editing, continuous drag-erase, 5-color palette, layer up/down ordering
- [x] Object resizing (8-handle box resize for shapes/ink with live bound connector updates + connector endpoint handles)
- [x] Excalidraw-style infinite zoom-out (`0.2%`–`800%`) & pan with adaptive dot grid
- [x] Local Needle 3 WASM Web Worker with lazy Hugging Face download, Cache API persistence, 5-tool schema, and entity grounding
- [x] Custom StackLab SVG favicon & clean header
- [x] Local autosave (`localStorage`) with restore, JSON save/open, SVG and PNG export
- [x] Floating canvas UI (toolbar island, AI command bar, collapsible sidebar rail), light/dark themes, keyboard shortcut sheet
- [x] Smoother drawing: imperative low-latency ink with coalesced pointer samples, curve-smoothed strokes, shape pop-in, touch pinch zoom
- [x] Alignment snapping guides, live connector preview while dragging, duplicate, arrow-key nudge, zoom to fit, wrapped labels
- [x] AI in the drawing flow: background model warm-up when cached, board-aware one-click commands, prompt queue, multi-step commands, viewport-aware placement, AI change highlight

- [x] Multi-select: box select, Shift-click, select all, group move/recolor/duplicate/delete, selection bar with group AI commands

## Future Ideas (Uncommitted Exploration)
- [ ] **Local In-Browser Agent Loop**: Multi-turn observe → plan → verify loop on top of Needle 3 or fine-tuned local model weights
- [ ] **Fine-Tuned Diagramming Model**: Custom fine-tuning of Needle 3 for multi-step flowchart creation & layout commands
- [ ] **Multiple Boards / Mermaid Export**: Named local documents (IndexedDB for large boards) and Mermaid export
- [ ] **Multi-Select follow-ups**: Group align/distribute, group resize, copy/paste
- [ ] **Additional StackLab Tools**: System Design, DB Designer (ERD), JSON Tools
