import { defineConfig } from 'vite';

export default defineConfig({
  worker: {
    format: 'es', // new Worker(new URL('./typst.worker.ts', import.meta.url), { type: 'module' })
  },
  optimizeDeps: {
    exclude: ['@myriaddreamin/typst.ts', '@myriaddreamin/typst-ts-web-compiler'],
  },
  build: {
    target: 'es2022',
    outDir: 'dist',
    sourcemap: false,
  },
});
