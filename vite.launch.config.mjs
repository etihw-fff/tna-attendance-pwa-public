import { defineConfig } from 'vite';

// Client-only entry for the installed PWA. Next.js still handles the website,
// administration and API routes; the boot card never leaves this document.
export default defineConfig({
  publicDir: false,
  // Library builds preserve process.env checks in some dependencies.
  // Replace this Node-only constant for the browser entry at build time.
  define: {
    'process.env.NODE_ENV': JSON.stringify('production'),
  },
  build: {
    lib: {
      entry: 'src/standalone/entry.tsx',
      formats: ['es'],
      fileName: 'app',
      cssFileName: 'app',
    },
    outDir: 'public/standalone',
    emptyOutDir: true,
    sourcemap: false,
  },
});
