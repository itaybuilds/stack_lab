# StackLab — Master Specification, Initial Prompts & Amendments

The complete original master specification and visual mockups provided at project kickoff are preserved unmodified under `public/assets/aistudio/`:

- **Authoritative Original Master Spec**: [`public/assets/aistudio/StackLab-Codex-Master-Spec_84f58f8a.md`](../public/assets/aistudio/StackLab-Codex-Master-Spec_84f58f8a.md)
- **Original Codex Handoff Prompt**: [`public/assets/aistudio/HANDOFF_8bd63ce4.md`](../public/assets/aistudio/HANDOFF_8bd63ce4.md)
- **HTML Visual Reference**: [`public/assets/aistudio/design-reference_d0d5fa00.html`](../public/assets/aistudio/design-reference_d0d5fa00.html)
- **PNG Reference Mockups**:
  - [`desktop-empty_460fecdd.png`](../public/assets/aistudio/desktop-empty_460fecdd.png)
  - [`desktop-example_31fefb6f.png`](../public/assets/aistudio/desktop-example_31fefb6f.png)
  - [`mobile-example_6d9a7856.png`](../public/assets/aistudio/mobile-example_6d9a7856.png)

---

## Initial User & Handoff Prompts

### Project Kickoff Prompt (Google AI Studio)
> Please develop this app called "stackLab" (Browser without server side)

Accompanied by `HANDOFF_8bd63ce4.md`, `StackLab-Codex-Master-Spec_84f58f8a.md`, `design-reference_d0d5fa00.html`, and the three PNG mockups.

### Preserved Codex Handoff Prompt (`HANDOFF_8bd63ce4.md`)
> Read StackLab-Codex-Master-Spec.md in full and inspect all four files in the design/ folder. Use the screenshots and responsive HTML mockup as the visual target, and the specification as the behavioral source of truth. Present the implementation plan, architecture decisions, milestones and technical risks first. Do not modify files, install packages, create branches, or deploy until I approve. After approval, preserve the full spec and design assets under docs/ and create all specified Markdown documentation and Mermaid diagrams.

---

## Recorded Amendments & Departures from the Original Spec

| Area | Original Master Spec | Actual Implemented Behavior | Rationale / User Approval |
| --- | --- | --- | --- |
| **UI Framework** | Angular (Standalone Components + Signals + Angular Router) | **React 19 + TypeScript + Vite + Tailwind CSS v4** (`useReducer` + hooks) | Workspace provisioned as a React/Vite SPA; pure `src/domain/` and `src/ai/` boundaries preserve framework independence (see [ADR-0001](adr/0001-architecture-and-departures.md)). |
| **Object Resizing** | Deferred in v1 (`3.2 Explicitly deferred`) | **Implemented**: 8-handle box resize (shapes & ink) + 2-point endpoint handles (connectors) with live bound connector updates | Explicitly requested by user: *"i want to add the abillity to resize the object after its painted"*. |
| **Regular Freehand Pen** | Single Smart Pen only (`4.2`) | **Implemented**: Added **Pen** (`ink` mode) alongside **Smart Pen** (`pen` mode) | Explicitly requested by user: *"i want to add the ability for a regular pen"*. |
| **Infinite Zoom & Pan** | Deferred in v1 (`3.2 Explicitly deferred`) | **Implemented**: Excalidraw-style zoom (`0.2%`–`800%`), pinch/Ctrl+wheel cursor zoom, Space/Middle-mouse/empty-drag pan, adaptive dot grid | Explicitly requested by user: *"Is it possible to add a support to zoom in and out (infinite out zoom) like excalidraw?"*. |
| **Layer Ordering** | Deferred in v1 (`3.2`) | **Implemented**: Move selected element one layer up or down (`REORDER_NODE_LAYER`) with toolbar controls & undo | Explicitly requested by user: *"please add button that will send selected element one layer up or down"*. |
| **Needle 3 Tool Count** | 6 tools proposed (`add_shape`, `connect_shapes`, `rename_shape`, `set_shape_color`, `move_shape`, `delete_shape`) | **5 tools sent to Needle 3** (`move_shape` retained in validator/command executor) + `groundNeedleToolCalls` | Empirical WASM testing showed >5 tools triggers Needle 3 embedding retrieval overhead and lowers relative-placement accuracy. |
| **TopHeader GitHub Link** | Optional `[GitHub]` link in header | **Removed** from top-right header | Explicitly requested by user: *"Remove the Github icon and text from the right top corner"*. |
| **Favicon** | Not specified | Added custom StackLab SVG favicon (`public/favicon.svg`) | Explicitly requested by user: *"מה עם favicon?"*. |
