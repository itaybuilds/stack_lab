# Testing & Verification

StackLab uses **Vitest** (`vitest run`) for non-interactive unit and regression testing, paired with TypeScript strict checking and Vite production compilation.

---

## 1. Commands

```bash
npm test       # Runs all Vitest suites (29 tests across 3 files)
npm run lint   # Runs tsc --noEmit
npm run build  # Runs vite build (static bundle verification)
```

---

## 2. Test Suites

| Suite | Tests | Coverage |
| --- | --- | --- |
| `src/domain/recognition.test.ts` | 14 | Rectangles, squares, circles, ellipses, terminators, diamonds, parallelograms, triangles, single-stroke & multi-stroke database cylinders, cap-completion detection, single/double/wide arrows, distant arrow ray-cast snapping, ink fallback |
| `src/domain/commands.test.ts` | 8 | Two-step Undo/Redo on recognition, undoable Clear, redo invalidation on new edit, atomic AI batches, stale revision rejection, bound connector updates on move & resize, split database cap upgrade, layer up/down ordering, regular `ADD_INK`, `RESIZE_NODE`, `RESIZE_CONNECTOR_ENDPOINT` |
| `src/ai/sketchTools.test.ts` | 7 | `<= 5` tool schema guard, allowlist enum validation, compact factual context builder, non-English detection, relative placement grounding (`"Create a database below API Gateway"`), missing-anchor error preservation, swapped `rename_shape` repair, misclassified color edit repair, confirmation protection on `delete_shape` |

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

## 4. Known Testing Boundaries

- Automated headless browser (Playwright) E2E tests are not bundled in the template repository; pointer drawing, zoom/pan, and live browser Web Worker model download rely on manual browser verification in the AI Studio / Vite preview alongside the Vitest unit suite.
