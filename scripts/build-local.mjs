import { build } from 'vite';
import fs from 'node:fs';
import path from 'node:path';

const vendor = process.env.ACA_VENDOR_DIR || 'vendor/runtime';
const dist = 'dist';

if (!fs.existsSync(vendor))
  throw new Error(
    `Runtime assets not found: ${vendor}. Run npm run prepare:assets or set ACA_VENDOR_DIR.`,
  );

fs.rmSync(dist, { recursive: true, force: true });

await build({ mode: 'production', build: { minify: 'oxc' } });

for (const entry of ['content', 'background', 'native'])
  await build({
    configFile: false,
    publicDir: false,
    build: {
      target: 'es2022',
      outDir: dist,
      emptyOutDir: false,
      lib: {
        entry: entry === 'native' ? 'src/platforms/native.ts' : `src/${entry}.ts`,
        name: entry,
        formats: ['iife'],
        fileName: () => `${entry}.js`,
      },
      minify: 'oxc',
    },
  });

const copy = (from, to) => {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.cpSync(from, to, { recursive: true });
};

// Runtime assets built from the upstream packages; no vendor downloads remain.
copy(`${vendor}/engine/stockfish.js`, `${dist}/engine/stockfish.js`);
copy(`${vendor}/engine/stockfish.wasm`, `${dist}/engine/stockfish.wasm`);
copy(`${vendor}/engine/stockfish18.js`, `${dist}/engine/stockfish18.js`);
copy(`${vendor}/engine/stockfish18.wasm`, `${dist}/engine/stockfish18.wasm`);
copy(`${vendor}/engine/stockfish11`, `${dist}/engine/stockfish11`);
copy(`${vendor}/ort`, `${dist}/ort`);
copy(`${vendor}/icons`, `${dist}/icons`);
copy(`${vendor}/models/maia3-5m.onnx`, `${dist}/models/maia3-5m.onnx`);

const measured = {
  lite: 1874201,
  sf18: 7316840,
  sf11: 3743021,
};
fs.writeFileSync(`${dist}/engine/bundled.json`, JSON.stringify(measured));

const upstream = JSON.parse(fs.readFileSync(`${vendor}/engine/optional-assets.json`, 'utf8'));
const maia = upstream.find((record) => record.id === 'maia3');
if (!maia) throw new Error('Maia3 record missing from the upstream asset manifest.');
fs.writeFileSync(`${dist}/engine/optional-assets.json`, JSON.stringify([maia], null, 2));

if (fs.existsSync('LICENSE')) fs.copyFileSync('LICENSE', `${dist}/licenses/APP-AGPL-3.0.txt`);

const manifest = JSON.parse(fs.readFileSync(`${dist}/manifest.json`, 'utf8'));
manifest.version_name = `${manifest.version} · free-local`;
fs.writeFileSync(`${dist}/manifest.json`, JSON.stringify(manifest, null, 2));

for (const stale of ['premium-config.json', 'source', 'engine/full.js', 'engine/full.wasm'])
  fs.rmSync(`${dist}/${stale}`, { recursive: true, force: true });

console.log('Chess Helper build ready in dist/.');
