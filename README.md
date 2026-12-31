# Threejs-3d

A video generator that runs in the browser. It previews an animated 3D scene and exports it as an MP4, on phones and desktops, with nothing uploaded to a server.

Built with [Three.js](https://threejs.org), [GSAP](https://gsap.com), [mp4-muxer](https://github.com/Vanilagy/mp4-muxer) and [Vite](https://vite.dev).

## Getting started

Requires Node.js 20.19+ or 22.12+.

```bash
npm install
npm run dev
```

| Command           | What it does                         |
| ----------------- | ------------------------------------ |
| `npm run dev`     | Start the dev server with hot reload |
| `npm run build`   | Build for production into `dist/`    |
| `npm run preview` | Serve the production build locally   |

WebCodecs only works on `https://` pages and `localhost`. If you open the dev server from a phone over plain `http://`, exports use the WebM fallback.

## Output

| Format         | Size        |
| -------------- | ----------- |
| 16:9 (YouTube) | 1920 × 1080 |
| 9:16 (Shorts)  | 1080 × 1920 |
| 1:1 (Square)   | 1080 × 1080 |

Videos are 5 to 60 seconds long, at 30 or 60 fps, and have no sound.

- **MP4 through WebCodecs** is used wherever the browser supports it. Frames are encoded one at a time with exact timestamps, so a slow device takes longer but the video is identical in length and smoothness.
- **MediaRecorder** is the automatic fallback, usually producing WebM. It records in real time, so keep the tab open. If the device cannot keep up, every frame is kept but the video runs longer. Some players cannot show the length of these files or seek in them.

## Make your own video

Replace `src/scene/demoScene.js`. Everything drawn must depend only on the `time` passed to `update(time)`: no `Math.random()`, clocks or accumulated deltas. That is what keeps the preview and the export identical.

## Project structure

- `src/main.js`: interface, preview and export flow
- `src/animation.js`: deterministic frame clock
- `src/stage.js`: renderer and output buffer size
- `src/scene/demoScene.js`: demo scene and GSAP keyframes
- `src/export/`: WebCodecs exporter and MediaRecorder fallback
- `src/config.js`: format presets and bitrate
