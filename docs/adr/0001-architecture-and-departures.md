# ADR-0001: Architecture & Spec Departures

- **Status**: Accepted
- **Date**: 2026-11-21

## 1. React 19 + Vite CSR (Departure from Master Spec Angular Proposal)
- **Context**: The original `StackLab-Codex-Master-Spec_84f58f8a.md` proposed Angular Standalone Components + Signals. The provisioned workspace in AI Studio is a React 19 + TypeScript + Vite SPA.
- **Decision**: Build UI components in React 19 (`useReducer` + hooks) while keeping `src/domain/` (model, geometry, recognition, commands) and `src/ai/` (`sketchTools.ts`, `needleWorker.ts`) strictly framework-agnostic TypeScript.
- **Consequences**: Zero framework lock-in inside core business logic; full Vitest compatibility without DOM overhead for domain tests.

## 2. SVG Renderer with World-Space Viewport Transform (vs HTML5 Canvas)
- **Decision**: Render diagram nodes inside a single SVG `<g transform="translate(panX, panY) scale(zoom)">` layered over an adaptive CSS dot-grid container.
- **Consequences**: Crisp vector rendering at any zoom (`0.2%`–`800%`), straightforward hit-testing and screen-scaled resize handles (`8 / zoom`), and clean React declarative rendering without managing retained-mode canvas invalidation.

## 3. Deterministic Geometric Recognition vs Local Text-Only Needle 3
- **Decision**: Keep pointer stroke recognition 100% deterministic in TypeScript (`recognition.ts`) and use Needle 3 WASM solely for natural-language diagram editing commands.
- **Consequences**: Zero AI latency while sketching; manual drawing works even when Needle 3 has not been downloaded.

## 4. 5-Tool Budget & Post-Inference Entity Grounding for Needle 3
- **Context**: Empirical WASM testing showed >5 tools triggers Needle 3 embedding retrieval overhead, and relative-placement prompts like `"Create a database below API Gateway"` frequently score `0.03–0.08` confidence (landing in `suppressed_calls`) or leak anchor tokens into `label`.
- **Decision**: Cap `SKETCH_TOOL_DEFINITIONS` at 5 core tools, pass concise factual shape lists in `systemPrompt`, and run deterministic `groundNeedleToolCalls` + `areSuppressedCallsGroundedInPrompt` on model outputs without ever inventing synthetic calls when Needle 3 emits nothing.
- **Consequences**: Reliable single-turn execution for `"Create a database below API Gateway"` while preserving strict undoability and confirmation gates for destructive `delete_shape` commands.
