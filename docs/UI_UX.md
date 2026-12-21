# UI / UX & Design System — StackLab

## 1. Visual Reference Assets

Original design references are preserved under `public/assets/aistudio/`:
- Desktop workspace with diagram: [`desktop-example_31fefb6f.png`](../public/assets/aistudio/desktop-example_31fefb6f.png)
- Desktop initial empty state: [`desktop-empty_460fecdd.png`](../public/assets/aistudio/desktop-empty_460fecdd.png)
- Mobile workspace: [`mobile-example_6d9a7856.png`](../public/assets/aistudio/mobile-example_6d9a7856.png)
- Static HTML/CSS reference: [`design-reference_d0d5fa00.html`](../public/assets/aistudio/design-reference_d0d5fa00.html)

---

## 2. Design Tokens

Colors are CSS variables in `src/index.css`, exposed to Tailwind through `@theme inline` (`bg-surface`, `text-ink`, `border-line`, `text-ai`, ...). `html[data-theme="dark"]` swaps the set; the theme follows the OS on first visit and is then remembered.

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `--canvas` / `--grid` | `#ffffff` / `#c5d0de` | `#0e1626` / `#2b3a52` | Canvas and adaptive dot grid |
| `--surface` / `--surface-2` | `#ffffff` / `#f1f5f9` | `#172133` / `#1f2c42` | Floating panels, rail, hover |
| `--ink` / `--ink-2` / `--muted` | `#0f172a` / `#475569` / `#64748b` | `#f1f5f9` / `#cbd5e1` / `#94a3b8` | Text |
| `--accent` | `#2563eb` | `#60a5fa` | Active tool, selection, handles |
| `--ai` | `#7c3aed` | `#a78bfa` | AI bar, AI change pulse |
| `--header` | `#142038` | `#070c16` | 48px header |

Diagram colors stay the five palette names; `getPaletteStyles(theme)` returns a high-contrast dark variant (`PALETTE_STYLES_DARK`). Shapes use a `2.25px` stroke and `15px/600` labels that wrap up to three lines.

---

## 3. Layout & Canvas Interactions

The canvas fills the workspace; controls float over it.

- **Header (48px)**: brand, autosave status (`Saved on this device` / `Saving…` / `Autosave failed`), `100% local`, **Export** menu (PNG, SVG, JSON save/open, Clear canvas), theme toggle, shortcuts.
- **Sidebar**: 56px icon rail by default, expandable (remembered); slide-over drawer on mobile.
- **Toolbar island (top center)**: Smart Pen `1/S`, Pen `2/P`, Select `3/V`, Erase `4/E`, Text `5/T`, palette, undo/redo, and (with a selection) duplicate, layer forward/back, delete. Palette recolors the selection only in Select mode.
- **AI command bar (bottom center)**: `/` or `Ctrl/Cmd+K` focuses it; board-aware chips; `↑/↓` recalls prompts; collapsible to an **Ask AI** pill. See [AI_INTEGRATION.md](AI_INTEGRATION.md) section 4.
- **Bottom left**: zoom out / percentage reset / zoom in / zoom to fit (`Shift+1`). **Bottom right**: live status.

### Drawing & editing
- **Draw then name**: a recognized shape or arrow is selected automatically; `Enter` opens its label editor. Starting the next stroke clears that selection.
- **Select**: hover outline, drag to move with pink alignment guides against other shapes (edges and centers, `Alt` disables), bound connectors follow live, 8 resize handles, arrow keys nudge (`Shift` = 10px), `Ctrl/Cmd+D` duplicates.
- **Multi-select**: drag on empty canvas with the Select tool to box-select (translucent accent box; anything it touches is selected), `Shift`/`Ctrl`/`Cmd`-click toggles one object, `Ctrl/Cmd+A` or the toolbar **Select all** button selects everything. Each selected object gets an outline plus a dashed group box. The group drags (with snapping), nudges, recolors, duplicates and deletes together; resize handles, `Enter` labeling and layer order apply to a single selection. Clicking one object inside a group narrows the selection to it. Empty-canvas drag no longer pans in Select: use `Space + drag`, wheel, middle mouse or two fingers.
- **Selection bar**: floats above (or below) the selection with one-click AI commands, **Ask AI** (`/`), Duplicate and Delete. Hidden while dragging, resizing, drawing or editing a label.
- **Erase**: red hover outline; click or sweep.
- **Ink quality**: live stroke rendered from coalesced pointer samples with midpoint-curve smoothing; recognized shapes pop in.
- **Zoom & pan**: `Ctrl/Cmd + wheel` / trackpad pinch at the cursor, two-finger pinch and pan on touch, plain wheel pans, `Space + drag`, middle mouse, `Ctrl/Cmd + +/-/0`, `0.2%`–`800%`.

### Fixed UX Regressions
- Fixed inline text editor selection reset (`[editingKey]` dependency instead of `[editing]`) so typing preserves full words instead of overwriting with the last letter.
- Removed the top-right GitHub icon/button from `TopHeader.tsx` per user request.
