import { createHash } from 'node:crypto';
import { lstat, readFile, realpath } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import type { Plugin } from 'vite';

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

async function localBytes(root: string, path: string) {
  const file = await realpath(resolve(root, path));
  if (!file.startsWith(root + sep)) throw new Error('资源路径超出工程');
  const bytes = await readFile(file);
  if (
    path === files.get('hand_landmarker.task') &&
    createHash('sha256').update(bytes).digest('hex') !==
      'fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1'
  )
    throw new Error('模型 SHA-256 不符');
  return bytes;
}

export function labAssets(): Plugin {
  let root: string;
  let localAI = false;
  return {
    name: 'local-hand-landmarker',
    async configResolved(config) {
      root = await realpath(config.root);
      if (config.command !== 'build') return;
      localAI = config.mode === 'local-ai';
      if (!localAI) {
        const cache = resolve(root, '.npm-cache');
        if ((await realpath(cache).catch(() => root)) !== cache) return;
        localAI = await lstat(resolve(root, files.get('hand_landmarker.task')!)).then(
          () => true,
          (e) => {
            if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
            return false;
          },
        );
      }
      if (!localAI)
        config.logger.info(
          'Model not prepared. Keyboard build ready; use npm run build:local for AI flight.',
        );
    },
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
          const bytes = await localBytes(root, path);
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
    async generateBundle() {
      if (!localAI) return;
      for (const [name, path] of files)
        this.emitFile({
          type: 'asset',
          fileName: 'gesture-assets/' + name,
          source: await localBytes(root, path),
        });
      this.emitFile({
        type: 'asset',
        fileName: 'gesture-assets/LICENSE-Apache-2.0.txt',
        source: await localBytes(root, 'node_modules/@playwright/test/LICENSE'),
      });
      this.emitFile({
        type: 'asset',
        fileName: 'gesture-assets/THIRD-PARTY.txt',
        source: await localBytes(root, 'docs/VISION-NOTICES.txt'),
      });
    },
  };
}
