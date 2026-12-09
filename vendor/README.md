# Bundled runtime assets

`vendor/runtime` contains the third-party binaries used by the free build:

- `engine/stockfish.js` + `stockfish.wasm` — Stockfish 19 Lite.
- `engine/stockfish18.js` + `stockfish18.wasm` — Stockfish 18 Lite.
- `engine/stockfish11/` — Stockfish 11 standard-chess WASM.
- `models/maia3-5m.onnx` — Maia3 Small 5M, 24,193,094 bytes,
  SHA-256 `b0f07b997448d286e26608fa574cfbc13d43f6bd73221324d5314f8139fc54ac`.
- `ort/` — ONNX Runtime Web loader.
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
