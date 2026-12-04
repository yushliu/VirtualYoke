/* global URL, fetch, Buffer, console */
import { gestureModels } from './gesture-models.ts';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join, sep } from 'node:path';

const root = await realpath(fileURLToPath(new URL('../', import.meta.url)));
const directory = join(root, '.npm-cache');
await mkdir(directory, { recursive: true });
if (!(await realpath(directory)).startsWith(root + sep))
  throw new Error('Model cache must be inside the project');
for (const model of gestureModels) {
  const path = join(root, model.cache);
  const matches = (bytes) => createHash('sha256').update(bytes).digest('hex') === model.sha256;
  let cached = true;
  try {
    if (!(await realpath(path)).startsWith(root + sep)) throw new Error('Model must be inside the project');
    if (!matches(await readFile(path))) throw new Error('Unexpected SHA-256 for ' + model.asset);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    cached = false;
  }
  if (!cached) {
    const response = await fetch(model.url);
    if (!response.ok) throw new Error(model.asset + ' download failed: HTTP ' + response.status);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (!matches(bytes)) throw new Error('Downloaded model has an unexpected SHA-256: ' + model.asset);
    const pending = join(directory, randomUUID() + '.task.part');
    try {
      await writeFile(pending, bytes, { flag: 'wx' });
      await rename(pending, path);
    } finally {
      await rm(pending, { force: true });
    }
  }
  console.log(model.asset + ' verified: ' + model.sha256);
}
