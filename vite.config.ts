import { defineConfig } from 'vite';
import { labAssets } from './gesture-lab/assets-plugin.ts';

export default defineConfig({
  base: './',
  plugins: [labAssets()],
  build: { license: true },
});
