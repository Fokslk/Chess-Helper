# Licensing and provenance

Chess Helper is a modified fork of **AI Chess Assist 0.3.3**, original code copyright
(c) 2026 Rayzerax Interactive, conveyed under **AGPL-3.0-or-later**. The fork removes the
account, billing, entitlement and server layers and keeps the free local feature set.
Chess Helper is not affiliated with or endorsed by Rayzerax Interactive.

The application source, including these modifications, is published at
<https://github.com/Fokslk/Chess-Helper> under the same AGPL-3.0-or-later terms. The full
application license is in `LICENSE`.

## Components used by the build

| Component | License | Upstream |
| --- | --- | --- |
| Application code (fork of AI Chess Assist 0.3.3) | AGPL-3.0-or-later | <https://github.com/Fokslk/Chess-Helper> |
| Stockfish.js 19.0.1 Lite, 18.0.8 Lite and 11.0.0 | GPL-3.0-or-later | <https://github.com/nmrugg/stockfish.js> |
| Maia3 Small 5M model and encoding | AGPL-3.0 | <https://github.com/CSSLab/maia3> |
| ONNX Runtime Web 1.31.1 | MIT | <https://github.com/microsoft/onnxruntime> |
| chess.js 1.4.0 | BSD-2-Clause | <https://github.com/jhlywa/chess.js> |
| React, React DOM and scheduler | MIT | <https://github.com/facebook/react> |
| Supporting npm dependencies | as recorded in the notices | `public/licenses/THIRD_PARTY_NOTICES.txt` |

The build uses the single-threaded Lite engines. Stockfish Full, Stockfish
multithreaded and Maia3 Medium are not included. The Maia3 5M ONNX file is
24,193,094 bytes with SHA-256
`b0f07b997448d286e26608fa574cfbc13d43f6bd73221324d5314f8139fc54ac`.

## Notices

- `public/licenses/APP-AGPL-3.0.txt` — application license, copied into the build.
- `public/licenses/Stockfish-GPL-3.0.txt` — Stockfish license.
- `public/licenses/Maia3-AGPL-3.0.txt` — Maia3 license.
- `public/licenses/ONNX-Runtime-MIT.txt` and
  `public/licenses/ONNX-Runtime-ThirdPartyNotices.txt` — ONNX Runtime notices.
- `public/licenses/THIRD_PARTY_NOTICES.txt` — collected production dependency notices.

The source repository is the corresponding source for the modified application. Stockfish
and Maia3 remain under their upstream licenses; their source and model cards are available
from the links above.
