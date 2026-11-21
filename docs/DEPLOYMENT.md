# Deployment & Static Hosting

StackLab compiles into a pure static Vite bundle (`dist/`) with **zero server-side runtime dependencies**.

---

## 1. Build Output & Asset Strategy

- `npm run build` runs `vite build`, outputting static HTML/JS/CSS and copying `public/` assets (`favicon.svg`, `ai/cactus.wasm`) into `dist/`.
- Relative asset resolution (`new URL(import.meta.env.BASE_URL || './', window.location.href)` in `src/ai/needleClient.ts`, `href="favicon.svg"` in `index.html`) ensures compatibility whether deployed at domain root `/` or a repository subpath (such as GitHub Pages `/stacklab/`).
- `needle3.cact` (`~35.3 MB`) is **not** committed to the JS bundle; it is fetched lazily on user demand from Hugging Face (`https://huggingface.co/Cactus-Compute/needle3/.../needle3.cact`) and stored in browser `Cache API` (`stacklab-needle3-v1`). No `SharedArrayBuffer` / COOP / COEP headers are required.

---

## 2. Static Deployment Pipeline

```mermaid
flowchart LR
    Code[Main Branch] --> Test[npm test - Vitest 29 tests]
    Test --> Lint[npm run lint - tsc --noEmit]
    Lint --> Build[npm run build - Vite Static dist/]
    Build --> Host[Static Hosting / AI Studio / GitHub Pages]
    Host -->|Initial Load| App[App Shell + Geometric Engine]
    Host -->|On Demand| Wasm[ai/cactus.wasm]
    HF[Hugging Face CDN] -->|First AI Use + Cache API| Model[needle3.cact ~35MB]
```

## 3. Rollback

Because the app is stateless and static, rolling back requires only redeploying or reverting to the prior passing commit and rebuilding `dist/`.
