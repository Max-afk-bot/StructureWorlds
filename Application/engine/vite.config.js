import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    chunkSizeWarningLimit: 1000,
    rollupOptions: {
      input: {app:'index.html',blocks:'block-lab.html'},
      output: {
        manualChunks: {
          vendor: ['three', 'fflate']
        }
      }
    }
  }
});
