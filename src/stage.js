import * as THREE from 'three';

/** Owns the renderer. The drawing buffer size is independent of the on-screen size. */
export class Stage {
  /** `preserve` keeps each frame readable after it was drawn, for headless rendering. */
  constructor(canvas, createScene, { preserve = false } = {}) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: preserve,
    });
    this.renderer.setPixelRatio(1); // Buffer sizes below are exact pixels.
    this.renderer.shadowMap.enabled = true;
    // Recent three.js versions log a warning and use PCFShadowMap, which is now the soft one.
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.content = createScene(this.renderer);
    /** Resolves once the scene has loaded everything it draws. */
    this.ready = Promise.resolve(this.content.ready);
  }

  setDuration(duration) {
    this.content.setDuration(duration);
  }

  /** Resizes the drawing buffer without touching the canvas's CSS size. */
  setBufferSize(width, height) {
    this.renderer.setSize(width, height, false);
    this.content.setAspect(width / height);
  }

  /** Switches to the exact output size, or throws if the GPU cannot provide it. */
  setOutputSize({ width, height }) {
    this.setBufferSize(width, height);
    const gl = this.renderer.getContext();
    if (gl.drawingBufferWidth !== width || gl.drawingBufferHeight !== height) {
      throw new Error(`This device cannot render at ${width} × ${height}.`);
    }
  }

  /** Draws the scene at `time` seconds. The result depends on nothing else. */
  render(time) {
    if (this.renderer.getContext().isContextLost()) {
      throw new Error('The browser stopped the 3D renderer. Reload the page and try again.');
    }
    this.content.update(time);
    // Scenes with several pictures in one frame, like a split screen, draw themselves.
    if (this.content.draw) this.content.draw(this.renderer);
    else this.renderer.render(this.content.scene, this.content.camera);
  }
}
