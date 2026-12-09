# Runtime assets

`vendor/runtime` is a local build cache. It is **not** committed to the repository and is
ignored by Git. The project does not redistribute the binary resources of the original
AI Chess Assist package.

Populate it from an unpacked copy of AI Chess Assist 0.3.3:

```powershell
npm run prepare:assets
```

By default the script reads `../ai-chess-assist-src/unpacked`. Use another folder with
`ACA_SOURCE_DIR`:

```powershell
$env:ACA_SOURCE_DIR = 'D:\ai-chess-assist\unpacked'
npm run prepare:assets
```

The script copies only the files needed by the free build:

- `engine/stockfish.js` + `stockfish.wasm` — Stockfish 19 Lite.
- `engine/stockfish18.js` + `stockfish18.wasm` — Stockfish 18 Lite.
- `engine/stockfish11/` — Stockfish 11 standard-chess WASM.
- `models/maia3-5m.onnx` — Maia3 Small 5M.
- `ort/ort-wasm-simd-threaded.mjs` — ONNX Runtime Web loader.
- `icons/` — extension icons.

`scripts/build-local.mjs` copies these files into `dist/`. No model or engine download is
performed during the build or at runtime.

## Upstream

- Stockfish.js: <https://github.com/nmrugg/stockfish.js> (GPL-3.0-or-later), based on
  <https://github.com/official-stockfish/Stockfish>.
- Maia3: <https://github.com/CSSLab/maia3> and
  <https://huggingface.co/UofTCSSLab/Maia3-5M> (AGPL-3.0).
- ONNX Runtime: <https://github.com/microsoft/onnxruntime> (MIT).

The complete license texts are in `public/licenses/`.
