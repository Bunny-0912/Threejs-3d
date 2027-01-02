import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const page = (name) => fileURLToPath(new URL(name, import.meta.url));

export default defineConfig({
  // Relative asset paths let the build run from any subfolder (e.g. GitHub Pages).
  base: './',
  build: {
    // three alone exceeds Vite's default 500 kB warning threshold.
    chunkSizeWarningLimit: 1000,
    rollupOptions: {
      // The studio, and the page without controls that scripts/renderEpisode.mjs films.
      input: { index: page('index.html'), episode: page('episode.html') },
    },
  },
});
