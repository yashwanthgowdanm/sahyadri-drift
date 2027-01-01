import { defineConfig } from 'vite';

// base './' keeps every asset path relative, so the same build works at
// https://<user>.github.io/<repo>/, on a custom domain, or from any sub-folder.
export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: { manualChunks: (id: string) => (id.includes('node_modules/three/') ? 'three' : undefined) },
    },
  },
});
