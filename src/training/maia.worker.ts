import * as ort from 'onnxruntime-web/wasm';
let session: ort.InferenceSession | undefined;
let serial = Promise.resolve();
function expectedTensor(
  metadata: ort.InferenceSession.ValueMetadata | undefined,
  name: string,
  shape: number[],
) {
  return (
    metadata?.isTensor &&
    metadata.name === name &&
    metadata.type === 'float32' &&
    metadata.shape.length === shape.length &&
    metadata.shape.every((size, i) => size === shape[i])
  );
}
self.onmessage = (e: MessageEvent) => {
  const request = e.data;
  serial = serial
    .catch(() => {})
    .then(async () => {
      try {
        if (request.model) {
          ort.env.wasm.numThreads = 1;
          ort.env.wasm.proxy = false;
          ort.env.wasm.wasmPaths = {
            mjs: request.base + 'ort-wasm-simd-threaded.mjs',
            wasm: new URL(
              '../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm',
              import.meta.url,
            ).href,
          };
          session = await ort.InferenceSession.create(request.model, {
            executionProviders: ['wasm'],
            graphOptimizationLevel: 'all',
            externalData: request.external ? [request.external] : undefined,
          });
          const [tokens, selfRating, opponentRating] = ['tokens', 'self_elo', 'opponent_elo'].map(
            (name) => session!.inputMetadata.find((input) => input.name === name),
          );
          if (
            session.inputMetadata.length !== 3 ||
            !expectedTensor(tokens, 'tokens', [1, 64, 97]) ||
            !expectedTensor(selfRating, 'self_elo', [1]) ||
            !expectedTensor(opponentRating, 'opponent_elo', [1]) ||
            !expectedTensor(
              session.outputMetadata.find((output) => output.name === 'policy'),
              'policy',
              [1, 4352],
            )
          ) {
            await session.release();
            session = undefined;
            throw new Error(
              'Maia model input or policy dimensions do not match the verified format.',
            );
          }
          self.postMessage({ id: request.id, ready: true });
          return;
        }
        if (!session) throw new Error('Maia3 is not initialized.');
        const begin = performance.now();
        const result = await session.run({
          tokens: new ort.Tensor('float32', request.tokens, [1, 64, 97]),
          self_elo: new ort.Tensor('float32', new Float32Array([request.rating]), [1]),
          opponent_elo: new ort.Tensor('float32', new Float32Array([request.rating]), [1]),
        });
        const logits = new Float32Array(result.policy.data as Float32Array);
        self.postMessage(
          { id: request.id, logits, ms: performance.now() - begin },
          { transfer: [logits.buffer] },
        );
      } catch (error) {
        self.postMessage({ id: request.id, error: String(error) });
      }
    });
};
