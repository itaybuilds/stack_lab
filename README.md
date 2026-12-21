# StackLab — Sketch2Flow

**Live app: [https://stacklab.ai.studio/](https://stacklab.ai.studio/)**

**Developer tools. Reimagined.**  
*Built with AI. Shaped by developers. One prompt at a time.*

StackLab is a 100% client-side, browser-first developer tools workspace—no backend server, no user accounts, no API keys, and no cloud LLM inference.

Its first tool, **Sketch2Flow**, combines:
1. **Deterministic Geometric Recognition (Smart Pen)** — Sketch rough rectangles, circles, ellipses, diamonds, triangles, parallelograms, terminators, database cylinders (single-shot or two-step cap + body), lines, and single/double arrows with one pen.
2. **Regular Freehand Ink (Pen)** — Draw raw freehand strokes without auto-conversion.
3. **Full Canvas Manipulation** — Select, move (with alignment snapping guides), duplicate, nudge, resize (8-handle bounding box for shapes/ink + endpoint handles for connectors), reorder layers (up/down), multi-select (box select, Shift-click, `Ctrl/Cmd+A`), recolor across 5 palette tones, label inline, erase across drags, and pan/zoom infinitely (`0.2%`–`800%`) with full multi-step Undo/Redo.
4. **Local On-Device AI (Needle 3 WASM)** — Modify diagrams with English commands (e.g., `"Create a database below API Gateway"`) using Cactus Compute's **Needle 3** (`~35.3 MB`) running inside an isolated browser Web Worker. A floating command bar (`/`) offers one-click, board-aware commands, queues prompts while you keep drawing, and runs multi-step commands (`"A, then B"`).
5. **Local Autosave & Export** — The diagram autosaves to `localStorage` and is restored on return; export PNG, SVG, or a re-openable JSON file. Light and dark themes.

---

## Quickstart

```bash
npm install
npm run dev      # Starts Vite dev server on port 3000
npm test         # Runs Vitest suite (51 tests across 6 files)
npm run lint     # Type-checks with tsc --noEmit
npm run build    # Produces static production bundle in dist/
```

---

## How Local AI Works

- **WASM Engine**: `public/ai/cactus.wasm` and `src/ai/cactusEngine.js` are served from static app assets.
- **Lazy Model Download**: On first AI use (clicking **Load** or sending a prompt), the browser fetches `needle3.cact` (`35,335,380` bytes) from Hugging Face and caches it in the browser's `Cache API` (`stacklab-needle3-v1`) so repeat visits load offline/locally.
- **Auto-Warm**: Once the weights are cached, the model loads in the background on later visits so the first command is instant (never triggers the download by itself).
- **Privacy**: Diagrams, strokes, and prompts never leave the browser. Autosave uses this browser's `localStorage` only.
- **Drawing First**: Manual drawing, recognition, resizing, and undo/redo work immediately without loading the AI model.

---

## Documentation Index

| Document | Description |
| --- | --- |
| [AGENTS.md](AGENTS.md) | Coding-agent conventions, test gates, and prompt trust boundaries |
| [CHANGELOG.md](CHANGELOG.md) | Complete history from initial prompt through all bug fixes and feature releases |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Community prompt-driven contribution workflow and review policy |
| [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) | Open-source library and Needle 3 model attributions |
| [docs/MASTER_SPEC.md](docs/MASTER_SPEC.md) | Initial Codex handoff prompt, Master Spec baseline, and recorded amendments |
| [docs/PRODUCT.md](docs/PRODUCT.md) | Product vision, user stories, implemented scope, and bug-fix evolution |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | React + TypeScript architecture, typed command engine, and Mermaid diagrams |
| [docs/SHAPE_RECOGNITION.md](docs/SHAPE_RECOGNITION.md) | Pure TypeScript stroke recognition, arrow snapping, and database heuristics |
| [docs/AI_INTEGRATION.md](docs/AI_INTEGRATION.md) | Needle 3 WASM worker, 5-tool schema, grounding, and evaluation notes |
| [docs/UI_UX.md](docs/UI_UX.md) | Design tokens, toolbar tools, zoom/pan, resizing UX, and visual references |
| [docs/TESTING.md](docs/TESTING.md) | Vitest test suites, real WASM verification, and release checks |
| [docs/adr/0001-architecture-and-departures.md](docs/adr/0001-architecture-and-departures.md) | ADRs covering React/Vite CSR, SVG zoom, and Needle 3 tool grounding |

---

## Original Source Brief & Design Assets

The original handoff prompt, Master Spec, HTML prototype, and reference screenshots uploaded at project creation are preserved under `public/assets/aistudio/`:
- [`HANDOFF_8bd63ce4.md`](public/assets/aistudio/HANDOFF_8bd63ce4.md)
- [`StackLab-Codex-Master-Spec_84f58f8a.md`](public/assets/aistudio/StackLab-Codex-Master-Spec_84f58f8a.md)
- [`design-reference_d0d5fa00.html`](public/assets/aistudio/design-reference_d0d5fa00.html)
