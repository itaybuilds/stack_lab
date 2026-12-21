# Testing & Verification

StackLab uses **Vitest** (`vitest run`) for non-interactive unit and regression testing, paired with TypeScript strict checking and Vite production compilation.

---

## 1. Commands

```bash
npm test       # Runs all Vitest suites (51 tests across 6 files)
npm run lint   # Runs tsc --noEmit
npm run build  # Runs vite build (static bundle verification)
```

---

## 2. Test Suites

| Suite | Tests | Coverage |
| --- | --- | --- |
| `src/domain/recognition.test.ts` | 14 | Rectangles, squares, circles, ellipses, terminators, diamonds, parallelograms, triangles, single-stroke & multi-stroke database cylinders, cap-completion detection, single/double/wide arrows, distant arrow ray-cast snapping, ink fallback |
| `src/domain/commands.test.ts` | 13 | Two-step Undo/Redo on recognition, undoable Clear, redo invalidation on new edit, atomic AI batches, stale revision rejection, bound connector updates on move & resize, split database cap upgrade, layer up/down ordering, regular `ADD_INK`, `RESIZE_NODE`, `RESIZE_CONNECTOR_ENDPOINT`, boot from a saved document, `DUPLICATE_NODE`, undoable `LOAD_DOCUMENT`, viewport-aware AI placement, relative placement far outside the old logical board |
| `src/ai/sketchTools.test.ts` | 10 | `<= 5` tool schema guard, allowlist enum validation, compact factual context builder, non-English detection, relative placement grounding (`"Create a database below API Gateway"`), missing-anchor error preservation, swapped `rename_shape` repair, misclassified color edit repair, confirmation protection on `delete_shape`, collapsed `connect_shapes` endpoint repair, placement phrase trimmed from labels, unlabeled `"Make <Shape> <color>"` re-grounding |
| `src/domain/persistence.test.ts` | 3 | Round trip of all node types, rejection of foreign/newer/malformed documents, dropping invalid nodes/enums/duplicate ids, detaching dangling connector bindings, `nextId` recovery |
| `src/domain/geometry.test.ts` | 6 | Drag alignment snapping + guides, label word wrap/ellipsis, smooth ink path, content bounds |
| `src/ai/aiSuggestions.test.ts` | 5 | Board-aware suggestion chips (starter, selection, connected/unlabeled/ambiguous shapes), multi-step prompt splitting |

---

## 3. Real Needle 3 WASM Verification

Unit tests in `sketchTools.test.ts` test validation and grounding deterministically without downloading the 35 MB weights on CI. Real inference behavior was additionally verified locally by executing `src/ai/cactusEngine.js` + `cactus.wasm` + `needle3.cact` in Node across empty, 1-shape, 2-shape, and 5-shape board contexts for:
- `"Add a blue rectangle called API Gateway"`
- `"Create a database below API Gateway"`
- `"Add a blue database called Users below API Gateway"`
- `"Connect Client to API Gateway"`
- `"Change API Gateway color to green"` / `"Make API Gateway green"`
- `"Rename API Gateway to Edge Proxy"`
- `"Delete Client"`

---

### Browser-level verification (headless Chrome, real weights)

The floating UI, autosave/restore, dark theme, drag snapping, SVG export, and the AI command queue were exercised in headless Chrome over the DevTools protocol with the real `needle3.cact` download. Verified on the live model: typed commands, one-click suggestion chips, the three-step command `"Create a database below API Gateway, then add a green terminator called Client, then connect Client to API Gateway"`, and the label/endpoint repairs listed above. Observed latency in headless Chrome was ~0.5 s with a warm context and ~3 s when the board context changed.

## 4. Known Testing Boundaries

- Automated headless browser (Playwright) E2E tests are not bundled in the template repository; pointer drawing, zoom/pan, and live browser Web Worker model download rely on manual browser verification in the AI Studio / Vite preview alongside the Vitest unit suite.
