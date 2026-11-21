# Contributing to StackLab

StackLab is a public developer-tool playground built around a **community-curated, prompt-driven** workflow:

1. **Try Sketch2Flow** in the browser and look for recognition edge cases, missing diagramming tools, or workflow improvements.
2. **Suggest a feature or bug fix** by sharing:
   - What happened vs. what you expected
   - A concise implementation prompt describing the desired behavior
3. **Maintainer review**: All external suggestions and pull requests are reviewed for scope, UX consistency, client-only privacy, license compatibility, and test coverage before merging.

## Local Development Checks

Before submitting any code change, run:

```bash
npm test         # Vitest unit & regression suite
npm run lint     # TypeScript strict check (tsc --noEmit)
npm run build    # Production Vite build check
```

## Guidelines

- Keep `src/domain/` free of UI/DOM/WASM dependencies and add regression unit tests for every recognition or command bug fix.
- Never add backend telemetry, API keys, or cloud LLM fallbacks to Sketch2Flow.
- Update `CHANGELOG.md` and affected files under `docs/` alongside code changes.
