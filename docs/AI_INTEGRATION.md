# Local AI Integration — Cactus Compute Needle 3

StackLab uses **Cactus Compute Needle 3** (`needle3.cact`) running inside an isolated browser Web Worker via WebAssembly (`public/ai/cactus.wasm` + `src/ai/cactusEngine.js`). There is no backend server, no API key, and no cloud inference fallback.

---

## 1. Runtime & Asset Loading (`src/ai/needleWorker.ts`)

| Artifact | Origin | Size | Caching / Loading |
| --- | --- | --- | --- |
| `src/ai/cactusEngine.js` | Bundled in Vite app | ~100 KB | Loaded lazily inside Worker |
| `public/ai/cactus.wasm` | Static app origin (`ai/cactus.wasm`) | ~2.7 MB | Fetched lazily when user activates AI |
| `needle3.cact` | Hugging Face (`Cactus-Compute/needle3`, Apache-2.0) | `35,335,380` bytes (~35.3 MB) | Lazy first-use fetch with byte progress, cancel/retry, persisted in browser `Cache API` (`stacklab-needle3-v1`) |

- **Manual drawing independence**: All drawing, recognition, resizing, zooming, and undo/redo work even if Needle 3 is unloaded, downloading, cancelled, or in error state.
- **No telemetry / no prompt upload**: Only the one-time `needle3.cact` weight download hits Hugging Face. User prompts, strokes, and board state stay 100% local.
- **English baseline**: `isLikelyNonEnglishPrompt` detects Hebrew/Arabic/Cyrillic/CJK scripts and prompts the user to use English commands in v1.

---

## 2. Inference & Grounding Sequence

```mermaid
sequenceDiagram
    actor U as User
    participant P as AiAssistantPanel + App
    participant V as sketchTools.ts
    participant W as needleWorker.ts (WASM)
    participant D as commands.ts (Reducer)

    U->>P: "Create a database below API Gateway"
    P->>V: buildCompactSystemPrompt(nodes, selectedId)
    P->>W: prompt + factual context + 5-tool JSON
    W-->>P: RawNeedleResponse (function_calls / suppressed_calls)
    P->>P: Check revision === expectedRevision
    P->>V: validateToolCalls + groundNeedleToolCalls
    V-->>P: add_shape(database, below, relativeTo: "API Gateway")
    P->>D: applyAiCommandBatch dry-run & APPLY_AI_BATCH
    D-->>U: Undoable diagram update ("Added blue database below API Gateway")
```

---

## 3. Tool Calling Contract & 5-Tool Optimization (`src/ai/sketchTools.ts`)

### Why 5 Tools?
Empirical testing of `needle3.cact` in WASM confirmed Cactus Compute's documented behavior: passing **more than 5 tools** triggers embedding-based tool retrieval filtering inside Needle 3 and degrades parameter accuracy. Therefore:
- `SKETCH_TOOL_DEFINITIONS` passes **5 focused tools** to Needle 3:
  1. `add_shape` (`kind`, `label?`, `color?`, `position?`, `relativeTo?`)
  2. `connect_shapes` (`from`, `to`, `direction?`)
  3. `rename_shape` (`target`, `label`)
  4. `set_shape_color` (`target`, `color`)
  5. `delete_shape` (`target`)
- `move_shape` remains supported in `validateToolCalls` and `applyAiCommandBatch` for programmatic batches without crowding Needle 3's 5-tool budget.
- `buildCompactSystemPrompt` outputs concise factual state (`"The diagram is currently empty."` or `'Current diagram has shapes: "Client" (terminator, blue), ...'`) rather than verbose instructions, which measurably improved Needle 3 confidence.

### Root Cause & Fix for `"Create a database below API Gateway"`
Testing real Needle 3 WASM across empty, 1-shape, 2-shape, and 5-shape boards revealed:
1. Needle 3 often scored `"Create a database below API Gateway"` at `0.028–0.082` confidence—just under Cactus's internal `0.10` threshold—placing valid `add_shape(kind: "database")` calls into `suppressed_calls` rather than `function_calls`.
2. Without a `called <Name>` clause, Needle 3 sometimes leaked `"Gateway"` or `"Below"` into `label` and omitted `relativeTo`.
3. **Fix**:
   - `groundNeedleToolCalls` resolves relative cues (`below`, `above`, `left of`, `right of`, `next to`, etc.) against existing board shapes, clears leaked direction/anchor words from `label`, preserves unresolved anchor phrases so missing shapes report clear errors (e.g. `Could not find a shape named "API Gateway".`), repairs swapped `rename_shape` target/label pairs, and re-grounds `"Make <Shape> <color>"` edits.
   - `areSuppressedCallsGroundedInPrompt` allows non-destructive `suppressed_calls` (`negation: false`) whose shape kind, color, and existing target/anchor labels are explicitly corroborated in the prompt to execute immediately with full Undo support. Destructive `delete_shape` calls still require user confirmation.

---

## 4. AI in the Drawing Flow (`src/ai/useAiCommands.ts`, `src/ai/aiSuggestions.ts`)

All of the following still go through real Needle 3 inference, `validateToolCalls`, `groundNeedleToolCalls`, a dry run, and an undoable `APPLY_AI_BATCH`. Nothing here parses natural language into commands on its own.

- **Background warm-up**: when the weights are already in the Cache API (`isNeedleModelCached`), the model loads ~1 s after startup so the first command is instant. It never starts the 35 MB download; that still requires **Load AI** or sending a prompt. Controlled by the `autoLoadAi` preference.
- **Board-aware command chips** (`buildContextSuggestions`): prompt templates filled from the live board and selection (`Connect Client to API`, `Add a database below API`, `Change API color to green`). They only reference uniquely labeled shapes and skip already-connected pairs. A click runs the prompt when the model is loaded, otherwise it only fills the input.
- **Selection bar and group commands**: the same chips appear in a bar floating next to the selection. With two or more uniquely labeled shapes selected, `buildContextSuggestions` offers `Connect these N in order` (shapes ordered left-to-right or top-to-bottom, already-connected pairs skipped) and `Make all <color>`. Each is a plain multi-step prompt (`Connect A to B, then Connect B to C`) with a short chip `label`, so every step is still a separate real inference. `Tab` on an empty input fills the top suggestion.
- **Prompt queue**: prompts are queued and run serially, so the input stays usable while the model is thinking.
- **Multi-step commands** (`splitPromptSteps`): `"A, then B; C"` is split on `then` / `and then` / `;` / newlines (max 6 steps). Each step is its own inference against the board as it stands after the previous step. A failed step skips the remaining steps of that command.
- **Keep drawing while it thinks**: results are grounded and dry-run against the board at completion time instead of being discarded when the revision moved during inference. Tool calls reference shapes by label, so they are re-resolved; the reducer's `expectedRevision` check still guards the dispatch itself, and confirmation banners keep the strict revision check.
- **Viewport-aware placement**: `applyAiCommandBatch(..., placementArea)` places free shapes inside the visible canvas (minus the floating bars) instead of the fixed `960x560` logical board. Shapes placed relative to an anchor are no longer clamped to that board, so they stay next to anchors anywhere on the infinite canvas. The board pans to new nodes that land off-screen and pulses AI-changed nodes.
- **One synonym retry**: if a prompt starting with `Create`/`Add` returns no primary and no suppressed calls, it is retried once with the other verb.

### Additional grounding repairs (verified against real weights)

| Model output observed | Repair in `groundNeedleToolCalls` |
| --- | --- |
| `connect_shapes(from: "Client", to: "Client")` for `"Connect Client to API Gateway"` | When the emitted endpoints are not two distinct board shapes and the prompt names exactly two, use those in written order |
| `add_shape(label: "Store below Client")` | Label is cut at the placement cue (`below`, `right of`, ...) |
| `add_shape(color: "green")` with no label for `"Make Service green"` | Re-grounded to `set_shape_color` when there is no creation verb and the prompt names exactly one board shape |
