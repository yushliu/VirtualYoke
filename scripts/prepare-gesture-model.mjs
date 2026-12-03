/* global URL, fetch, Buffer, console */
import { createHash } from 'node:crypto';
import { mkdir, readFile, realpath, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join, sep } from 'node:path';

const root = await realpath(fileURLToPath(new URL('../', import.meta.url)));
const directory = join(root, '.npm-cache');
await mkdir(directory, { recursive: true });
if (!(await realpath(directory)).startsWith(root + sep))
  throw new Error('Model cache must be inside the project');
const path = join(directory, 'hand_landmarker-fp16-v1.task');
const expected = 'fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1';
const matches = (bytes) => createHash('sha256').update(bytes).digest('hex') === expected;
let cached = false;
try {
  if (!(await realpath(path)).startsWith(root + sep))
    throw new Error('Model must be inside the project');
  cached = matches(await readFile(path));
  if (!cached) throw new Error('Existing model has an unexpected SHA-256. Move it aside and retry.');
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
if (!cached) {
  const url =
    'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
  const response = await fetch(url);
  if (!response.ok) throw new Error('Model download failed: HTTP ' + response.status);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (!matches(bytes)) throw new Error('Downloaded model has an unexpected SHA-256');
  await writeFile(path, bytes, { flag: 'wx' });
}
console.log('Hand Landmarker FP16 v1 verified: ' + expected);
