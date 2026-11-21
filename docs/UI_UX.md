# UI / UX & Design System — StackLab

## 1. Visual Reference Assets

Original design references are preserved under `public/assets/aistudio/`:
- Desktop workspace with diagram: [`desktop-example_31fefb6f.png`](../public/assets/aistudio/desktop-example_31fefb6f.png)
- Desktop initial empty state: [`desktop-empty_460fecdd.png`](../public/assets/aistudio/desktop-empty_460fecdd.png)
- Mobile workspace: [`mobile-example_6d9a7856.png`](../public/assets/aistudio/mobile-example_6d9a7856.png)
- Static HTML/CSS reference: [`design-reference_d0d5fa00.html`](../public/assets/aistudio/design-reference_d0d5fa00.html)

---

## 2. Design Tokens

| Element | Color / Value | Notes |
| --- | --- | --- |
| Header background | `#142038` | Dark navy bar (`56px` mobile / `64px` desktop) with StackLab wordmark (`Layers` icon `#60a5fa`) |
| Sidebar background | `#F1F5F9` | `232px` desktop rail; slide-over mobile drawer |
| Canvas background | `#FFFFFF` | Infinite adaptive dot grid (`radial-gradient(#dce4ed)`) |
| Primary / Selection | `#2563EB` / `#DBEAFE` | Active tools, selection dashed outline, resize handles |
| AI Assistant accent | `#7C3AED` | Panel header icon & thinking indicator |
| Palette colors | `slate`, `blue`, `red`, `green`, `amber` | Stroke + subtle derived shape fill |

Custom SVG favicon (`public/favicon.svg`) matches the `#142038` / `#60a5fa` StackLab layered mark.

---

## 3. Toolbar & Canvas Interactions

### Drawing Toolbar (`src/components/DrawingToolbar.tsx`)
- **Smart Pen** (`pen`): Default active tool; recognizes shapes, cylinders, lines, and arrows.
- **Pen** (`ink`): Regular freehand pen that keeps strokes as editable raw ink.
- **Select** (`select`): Select, drag-move, drag-resize (8 handles on shapes/ink; 2 endpoint handles on connectors), or double-click to edit labels.
- **Erase** (`erase`): Click or drag continuously across elements to remove them (`eraseAlongSegment`).
- **Text** (`text`): Click canvas or shape/connector to place or edit text inline.
- **Palette Swatches**: Updates active stroke color and recolors currently selected element.
- **Layer Ordering**: Move selected element one layer up (`BringToFront`) or down (`SendToBack`).
- **History & Clear**: Undo (`Ctrl/Cmd+Z`), Redo (`Ctrl/Cmd+Shift+Z` or `Ctrl/Cmd+Y`), undoable Clear.

### Zoom & Pan Controls (`src/components/DrawingBoard.tsx`)
- **Zoom**: `Ctrl/Cmd + Wheel`, trackpad pinch, `Ctrl/Cmd + +/-/0`, or bottom-left zoom pill (`-`, percentage reset, `+`, reset view) from `0.2%` to `800%`.
- **Pan**: Plain wheel / two-finger scroll, `Space + Drag`, middle-mouse drag, or dragging empty canvas in Select mode.

### Fixed UX Regressions
- Fixed inline text editor selection reset (`[editingKey]` dependency instead of `[editing]`) so typing preserves full words instead of overwriting with the last letter.
- Removed the top-right GitHub icon/button from `TopHeader.tsx` per user request.
