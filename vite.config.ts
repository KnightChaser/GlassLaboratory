import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [{
    name: 'distribution-notices',
    generateBundle() {
      for (const [fileName, path] of Object.entries({
        'CREDITS.md': 'CREDITS.md',
        'licenses/three.txt': 'node_modules/three/LICENSE',
        'licenses/rapier.txt': 'node_modules/@dimforge/rapier3d-compat/LICENSE',
      })) this.emitFile({ type: 'asset', fileName, source: readFileSync(path) });
    },
  }],
  server: {
    port: 5173,
    strictPort: true,
  },
  build: {
    target: 'es2022',
    // Cache the renderer and embedded Rapier WASM across game code changes.
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('/node_modules/@dimforge/')) return 'rapier';
          if (id.includes('/node_modules/three/')) return 'three';
        },
      },
    },
  },
});
