import * as THREE from 'three';

/*
 * What keeps clean surfaces from looking flat: a faint wash of color, wood grain and foliage,
 * drawn once on canvases, and soft dark corners. A texture only makes a color lighter or darker
 * around its own average, so the locked palettes stay what they are. It is the same picture
 * every time: nothing here depends on a seed.
 */

const SIZE = 1024;
/** How much of the world one picture covers. */
export const PAINT_TILE = 4;

/** Everything starts from the same numbers, so every browser paints the same strokes. */
function createNumbers(state) {
  let value = state;
  return (from = 0, to = 1) => {
    value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
    return from + (to - from) * (value / 4294967296);
  };
}

const gray = (light, alpha) => `rgba(${light}, ${light}, ${light}, ${alpha})`;

/** Draws `mark` at x, y and again past the edges it may cross, so the picture can repeat. */
function wrapped(ctx, x, y, reach, mark) {
  for (const dx of [-SIZE, 0, SIZE]) for (const dy of [-SIZE, 0, SIZE]) {
    const [atX, atY] = [x + dx, y + dy];
    if (atX < -reach || atX > SIZE + reach || atY < -reach || atY > SIZE + reach) continue;
    ctx.save();
    ctx.translate(atX, atY);
    mark();
    ctx.restore();
  }
}

/** Broad strokes of a flat brush, over soft blots of more and less paint. */
function paintBrush(ctx, number) {
  for (let i = 0; i < 46; i += 1) {
    const r = number(110, 260);
    const light = number() < 0.5 ? 70 : 186;
    wrapped(ctx, number(0, SIZE), number(0, SIZE), r, () => {
      const blot = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
      blot.addColorStop(0, gray(light, 0.34));
      blot.addColorStop(1, gray(light, 0));
      ctx.fillStyle = blot;
      ctx.fillRect(-r, -r, 2 * r, 2 * r);
    });
  }
  for (let i = 0; i < 330; i += 1) {
    const [long, wide] = [number(120, 330), number(34, 84)];
    const [turn, bend, light] = [-0.42 + number(-0.3, 0.3), number(-22, 22), number() < 0.5 ? 82 : 176];
    const hairs = Array.from({ length: 5 }, () => [number(-0.5, 0.5) * wide, number(0, 0.25) * long, number(0.05, 0.11), number(14, 30)]);
    wrapped(ctx, number(0, SIZE), number(0, SIZE), 190, () => {
      ctx.rotate(turn);
      ctx.lineCap = 'round';
      for (const [y, late, alpha, thick] of hairs) {
        ctx.strokeStyle = gray(light, alpha);
        ctx.lineWidth = thick;
        ctx.beginPath();
        ctx.moveTo(-long / 2 + late, y);
        ctx.quadraticCurveTo(0, y + bend, long / 2 - late, y);
        ctx.stroke();
      }
    });
  }
  // Wet edges: the strokes run into each other a little.
  const copy = document.createElement('canvas');
  copy.width = SIZE;
  copy.height = SIZE;
  copy.getContext('2d').drawImage(ctx.canvas, 0, 0);
  ctx.filter = 'blur(3px)';
  for (const x of [-SIZE, 0, SIZE]) for (const y of [-SIZE, 0, SIZE]) ctx.drawImage(copy, x, y);
  ctx.filter = 'none';
}

/** Grain that runs along x, and a few knots. */
function paintWood(ctx, number) {
  for (let i = 0; i < 90; i += 1) {
    const [y, tall, light] = [number(0, SIZE), number(10, 60), number() < 0.5 ? 92 : 166];
    wrapped(ctx, SIZE / 2, y, SIZE, () => {
      ctx.fillStyle = gray(light, 0.13);
      ctx.fillRect(-SIZE / 2, -tall / 2, SIZE, tall);
    });
  }
  for (let i = 0; i < 210; i += 1) {
    const [y, wave, shift, thick] = [number(0, SIZE), number(3, 16), number(0, 7), number(1.2, 5)];
    const [light, alpha, from, long] = [number() < 0.66 ? 46 : 205, number(0.1, 0.34), number(0, SIZE), number(260, 900)];
    wrapped(ctx, from, y, SIZE, () => {
      ctx.strokeStyle = gray(light, alpha);
      ctx.lineWidth = thick;
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (let x = 0; x <= long; x += 20) ctx.lineTo(x, Math.sin(x / 120 + shift) * wave);
      ctx.stroke();
    });
  }
  for (let i = 0; i < 7; i += 1) {
    wrapped(ctx, number(0, SIZE), number(0, SIZE), 80, () => {
      for (let ring = 4; ring > 0; ring -= 1) {
        ctx.strokeStyle = gray(44, 0.34);
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.ellipse(0, 0, ring * 15, ring * 6, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    });
  }
}

/** Dabs in the shape of leaves, dark ones first. */
function paintLeaves(ctx, number) {
  for (let i = 0; i < 2100; i += 1) {
    const late = i / 2100;
    const [long, turn] = [number(16, 40), number(0, Math.PI)];
    const light = late < 0.5 ? number(40, 120) : number(120, 232);
    wrapped(ctx, number(0, SIZE), number(0, SIZE), 50, () => {
      ctx.rotate(turn);
      ctx.fillStyle = gray(Math.round(light), 0.5);
      ctx.beginPath();
      ctx.moveTo(-long, 0);
      ctx.quadraticCurveTo(0, -long * 0.62, long, 0);
      ctx.quadraticCurveTo(0, long * 0.62, -long, 0);
      ctx.fill();
    });
  }
}

/** One picture of each in the red, green and blue of a single texture. */
function createPaintTexture() {
  const pixels = new Uint8Array(SIZE * SIZE * 4).fill(255);
  [[paintBrush, 11], [paintWood, 23], [paintLeaves, 37]].forEach(([paint, state], channel) => {
    const canvas = document.createElement('canvas');
    canvas.width = SIZE;
    canvas.height = SIZE;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = gray(128, 1);
    ctx.fillRect(0, 0, SIZE, SIZE);
    paint(ctx, createNumbers(state));
    const { data } = ctx.getImageData(0, 0, SIZE, SIZE);
    // Middle gray on average, and equally strong, so no color shifts.
    let [sum, squares] = [0, 0];
    for (let i = 0; i < data.length; i += 4) {
      sum += data[i];
      squares += data[i] ** 2;
    }
    const count = SIZE * SIZE;
    const mean = sum / count;
    const spread = Math.sqrt(squares / count - mean ** 2) || 1;
    for (let i = 0; i < data.length; i += 4) {
      pixels[i + channel] = Math.max(0, Math.min(255, 127.5 + ((data[i] - mean) / spread) * 30));
    }
  });
  const texture = new THREE.DataTexture(pixels, SIZE, SIZE, THREE.RGBAFormat);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

let shared = null;
const paintTexture = () => {
  shared ??= createPaintTexture();
  return shared;
};

const PAINT = `
  uniform sampler2D paintMap;
  /** Strokes, and a wide wash on top that goes from warm to cool. */
  vec3 painted(vec2 at, vec3 amount, float wash) {
    float strokes = dot(texture2D(paintMap, at).rgb - 0.5, amount);
    float wide = texture2D(paintMap, at.yx * 0.21 + 0.37).r - 0.5;
    return (1.0 + strokes) * (1.0 + wash * wide * vec3(0.62, 0.46, 0.16));
  }
  float nearby(float away, float facing, float reach) {
    return (1.0 - abs(facing)) * exp(-abs(away) / reach);
  }
  vec3 shaded(float dark) {
    return mix(vec3(1.0), vec3(0.5, 0.42, 0.62), clamp(dark, 0.0, 0.8));
  }`;

/**
 * Paints a material of a set. Its geometry needs uv and `paint`: how much of the brush, the
 * grain and the leaves it takes. `room` is a uniform with [half the width, back, height],
 * all 0 outdoors. Corners darken where `corners` is set.
 */
export function paintMaterial(material, { room, corners = true } = {}) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.paintMap = { value: paintTexture() };
    if (corners) shader.uniforms.room = room;
    shader.vertexShader = `attribute vec3 paint;
      varying vec2 vPaintAt; varying vec3 vPaint; varying vec3 vSpot; varying vec3 vFacing;
      ${shader.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
      vPaintAt = uv; vPaint = paint; vSpot = position; vFacing = normal;`);
    shader.fragmentShader = `${PAINT}
      uniform vec3 room;
      varying vec2 vPaintAt; varying vec3 vPaint; varying vec3 vSpot; varying vec3 vFacing;
      ${shader.fragmentShader}`.replace('#include <color_fragment>', `#include <color_fragment>
      diffuseColor.rgb *= painted(vPaintAt, vPaint, clamp(1.6 * (vPaint.r + vPaint.g + vPaint.b), 0.0, 0.7));
      ${corners ? `
      vec3 facing = normalize(vFacing);
      float dark = 0.3 * nearby(vSpot.y, facing.y, 0.3);
      if (room.x > 0.0) {
        float sides = room.x - abs(vSpot.x);
        float back = vSpot.z - room.y;
        float top = room.z - vSpot.y;
        dark += 0.36 * nearby(sides, facing.x, 0.35) + 0.44 * nearby(sides, facing.x, 2.2)
          + 0.3 * nearby(back, facing.z, 0.3) + 0.26 * nearby(back, facing.z, 1.4)
          + 0.3 * nearby(top, facing.y, 0.35) + 0.62 * nearby(top, facing.y, 2.3);
      }
      diffuseColor.rgb *= shaded(dark);
      // A light edge where the brush went along the top.
      diffuseColor.rgb *= 1.0 + 0.16 * smoothstep(0.25, 0.6, facing.y) * (1.0 - smoothstep(0.75, 0.98, facing.y));` : ''}`);
  };
  material.customProgramCacheKey = () => `painted ${corners}`;
  return material;
}

/**
 * Paints the ground under a set, which is one big disc that several sets may share: call it
 * for each before it is drawn. Green ground gets blades of grass, and without a set (`on`) it
 * stays plain.
 */
export function paintGround(material, corners, on) {
  const { userData } = material;
  userData.room ??= { value: new THREE.Vector3() };
  userData.groundPaint ??= { value: 0 };
  userData.room.value.copy(corners);
  userData.groundPaint.value = on ? 1 : 0;
  if (userData.painted) return;
  userData.painted = true;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { paintMap: { value: paintTexture() }, room: userData.room, groundPaint: userData.groundPaint });
    shader.vertexShader = `varying vec3 vSpot;\n${shader.vertexShader}`.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nvSpot = (modelMatrix * vec4(position, 1.0)).xyz;',
    );
    shader.fragmentShader = `${PAINT}
      uniform vec3 room; uniform float groundPaint; varying vec3 vSpot;
      ${shader.fragmentShader}`.replace('#include <color_fragment>', `#include <color_fragment>
      float grass = smoothstep(0.02, 0.1, diffuseColor.g - max(diffuseColor.r, diffuseColor.b));
      vec3 paintedGround = painted(vSpot.xz / ${PAINT_TILE.toFixed(1)}, mix(vec3(0.25, 0.0, 0.0), vec3(0.2, 0.0, 0.75), grass), 0.7);
      float dark = 0.0;
      if (room.x > 0.0) {
        dark = 0.34 * exp(-abs(room.x - abs(vSpot.x)) / 0.35) + 0.26 * exp(-abs(room.x - abs(vSpot.x)) / 1.7)
          + 0.3 * exp(-abs(vSpot.z - room.y) / 0.3) + 0.24 * exp(-abs(vSpot.z - room.y) / 1.4);
      }
      diffuseColor.rgb *= mix(vec3(1.0), paintedGround * shaded(dark), groundPaint);`);
  };
  material.customProgramCacheKey = () => 'painted ground';
  material.needsUpdate = true;
}
