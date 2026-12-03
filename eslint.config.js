import js from '@eslint/js';
import ts from 'typescript-eslint';

export default [
  { ignores: ['node_modules/**', '.npm-cache/**', 'dist/**', 'test-results/**', 'playwright-report/**'] },
  js.configs.recommended,
  ...ts.configs.recommended,
  {
    files: ['src/{core,world,input,simulation}/**/*.ts', 'src/app/{clock,events,session}.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: ['three', 'three/*', '@mediapipe/*', 'node:*', '**/rendering/*'] }],
    },
  },
];
