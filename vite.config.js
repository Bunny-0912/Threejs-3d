import { defineConfig } from 'vite';

export default defineConfig({
  // Relative asset paths let the build run from any subfolder (e.g. GitHub Pages).
  base: './',
  build: {
    // three alone exceeds Vite's default 500 kB warning threshold.
    chunkSizeWarningLimit: 1000,
  },
});
