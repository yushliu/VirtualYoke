import { createHash } from 'node:crypto';
import { readFile, realpath } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import type { Plugin } from 'vite';

// Development middleware only. Keep model / WASM out of public/ and the flight bundle.
export function labAssets(): Plugin {
  const pkg = 'node_modules/@mediapipe/tasks-vision/';
  const files = new Map([
    ['worker.js', 'src/vision/worker.js'],
    ['vision_bundle.mjs', pkg + 'vision_bundle.mjs'],
    ['hand_landmarker.task', '.npm-cache/hand_landmarker-fp16-v1.task'],
  ]);
  for (const variant of ['internal', 'nosimd_internal'])
    for (const ext of ['js', 'wasm']) {
      const name = 'vision_wasm_' + variant + '.' + ext;
      files.set('wasm/' + name, pkg + 'wasm/' + name);
    }
  return {
    name: 'local-hand-landmarker',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/gesture-assets', async (req, res) => {
        const name = req.url?.slice(1),
          path = files.get(name ?? '');
        if (!path || req.method !== 'GET') {
          res.statusCode = 404;
          res.end();
          return;
        }
        try {
          const root = await realpath(server.config.root);
          const file = await realpath(resolve(root, path));
          if (!file.startsWith(root + sep)) throw new Error('模型路径超出工程');
          const bytes = await readFile(file);
          if (
            name === 'hand_landmarker.task' &&
            createHash('sha256').update(bytes).digest('hex') !==
              'fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1'
          )
            throw new Error('模型 SHA-256 不符');
          res.setHeader(
            'Content-Type',
            name?.endsWith('.wasm')
              ? 'application/wasm'
              : name?.endsWith('.task')
                ? 'application/octet-stream'
                : 'text/javascript',
          );
          res.end(bytes);
        } catch {
          res.statusCode = 503;
          res.end('Local vision asset missing or invalid. See docs/DEPENDENCIES.md.');
        }
      });
    },
  };
}
