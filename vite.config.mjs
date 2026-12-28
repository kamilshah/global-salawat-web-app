// Builds the app in src/app into dist/. Images stay files, so that the page policy needs no data: addresses.
import { fileURLToPath } from 'node:url';

export default {
  root: fileURLToPath(new URL('./src/app/', import.meta.url)),
  oxc: { jsx: { runtime: 'automatic' } },
  build: { outDir: fileURLToPath(new URL('./dist/', import.meta.url)), emptyOutDir: true, assetsInlineLimit: 0, modulePreload: { polyfill: false } },
};
