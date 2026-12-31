# Threejs-3d

An interactive 3D starter scene built with [Three.js](https://threejs.org), [Vite](https://vite.dev) and [lil-gui](https://lil-gui.georgealways.com).

## Getting started

Requires Node.js 20.19+ or 22.12+.

```bash
npm install
npm run dev
```

| Command           | What it does                          |
| ----------------- | ------------------------------------- |
| `npm run dev`     | Start the dev server with hot reload  |
| `npm run build`   | Build for production into `dist/`     |
| `npm run preview` | Serve the production build locally    |

## Controls

- **Drag** to orbit, **scroll** to zoom, **right-drag** to pan
- **Click an object** to select it, then edit it in the panel
- The panel also controls animation, lighting, shadows and the background

## Project structure

- `src/main.js`: renderer, camera, OrbitControls, selection, resizing, render loop
- `src/objects.js`: meshes and ground (add your own objects here)
- `src/lights.js`: lighting and shadow setup
- `src/gui.js`: lil-gui panel
