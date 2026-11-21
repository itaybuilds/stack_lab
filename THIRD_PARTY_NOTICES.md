# Third-Party Notices

StackLab runs locally in the browser and incorporates or fetches the following third-party components:

## Local AI Model & WASM Runtime
- **Needle 3 (`needle3.cact`)** — Cactus Compute  
  - Source: `https://huggingface.co/Cactus-Compute/needle3`  
  - License: Apache-2.0  
  - Size: `35,335,380` bytes (~35.3 MB), lazily downloaded on first AI activation and cached in the browser `Cache API`.
- **Cactus WASM Engine (`public/ai/cactus.wasm`, `src/ai/cactusEngine.js`)** — Cactus Compute (`https://github.com/cactus-compute/needle`)

## Frontend & Build Libraries (`package.json`)
- **React & React DOM** (`react`, `react-dom`) — MIT License
- **Vite** (`vite`, `@vitejs/plugin-react`) — MIT License
- **Tailwind CSS** (`tailwindcss`, `@tailwindcss/vite`) — MIT License
- **Lucide Icons** (`lucide-react`) — ISC License
- **Motion** (`motion`) — MIT License
- **TypeScript** (`typescript`) — Apache-2.0 License
- **Vitest** (`vitest`) — MIT License
