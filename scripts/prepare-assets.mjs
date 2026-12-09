import fs from 'node:fs';
import path from 'node:path';

const source = path.resolve(process.env.ACA_SOURCE_DIR || '../ai-chess-assist-src/unpacked');
const target = path.resolve(process.env.ACA_VENDOR_DIR || 'vendor/runtime');

if (!fs.existsSync(source)) {
  console.error(`Source folder not found: ${source}`);
  console.error('Set ACA_SOURCE_DIR to an unpacked copy of AI Chess Assist 0.3.3.');
  process.exit(1);
}

const files = [
  'engine/stockfish.js',
  'engine/stockfish.wasm',
  'engine/stockfish18.js',
  'engine/stockfish18.wasm',
  'engine/optional-assets.json',
  'models/maia3-5m.onnx',
  'ort/ort-wasm-simd-threaded.mjs',
  'icons/16.png',
  'icons/32.png',
  'icons/48.png',
  'icons/128.png',
];

for (const file of [...files, 'engine/stockfish11/stockfish.js', 'engine/stockfish11/stockfish.wasm']) {
  if (!fs.existsSync(path.join(source, file))) {
    console.error(`Missing ${file} in ${source}`);
    process.exit(1);
  }
}

fs.rmSync(target, { recursive: true, force: true });
for (const file of files) {
  const destination = path.join(target, file);
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.copyFileSync(path.join(source, file), destination);
}
fs.cpSync(path.join(source, 'engine/stockfish11'), path.join(target, 'engine/stockfish11'), {
  recursive: true,
});

console.log(`Runtime assets copied from ${source}`);
console.log(`Target: ${target}`);
