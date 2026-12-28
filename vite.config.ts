import { defineConfig } from 'vitest/config';

export default defineConfig({
  // caminhos relativos: o build roda em qualquer pasta
  base: './',
  build: {
    target: 'es2022',
    assetsInlineLimit: 0,
  },
  test: {
    environment: 'node',
    include: ['tests/core/**/*.test.ts'],
  },
});
