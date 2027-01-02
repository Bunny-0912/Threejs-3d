import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

/* Building blocks for the cartoon look: cel shading, ink outlines and soft shapes. */

export const OUTLINE_COLOR = '#1B1D36';

/**
 * Brightness ramp with one step between shade and light. The step runs from `from` to
 * `to`, where 0 faces away from the light, 0.5 is side-on and 1 faces it.
 */
function createRamp(from, to) {
  const size = 128;
  const data = new Uint8Array(size);
  for (let i = 0; i < size; i += 1) {
    data[i] = 255 * THREE.MathUtils.smoothstep(i / (size - 1), from, to);
  }
  const texture = new THREE.DataTexture(data, size, 1, THREE.RedFormat);
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

const crisp = createRamp(0.5, 0.54);
/** Broad, soft steps, like a painted backdrop. For sets. */
export const paintRamp = createRamp(0.12, 0.92);
/** Everything in full light: for the head, which paints its own shadow. */
const bright = createRamp(-2, -1);
/** The shade on heads, '#DCD8F0' on pure white. */
export const CRESCENT_COLOR = '#DCD8F0';

/**
 * Paint for a round head: clean and bright, with one soft lavender crescent along the lower
 * edge. It belongs to the picture rather than the ball, so it stays put when the head turns.
 */
export function headMaterial(map) {
  const material = toonMaterial('#FFFFFF', { map, gradientMap: bright });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.crescent = { value: new THREE.Color(CRESCENT_COLOR) };
    shader.fragmentShader = `uniform vec3 crescent;\n${shader.fragmentShader}`.replace(
      '#include <map_fragment>',
      `#include <map_fragment>
      float fromLight = length(normalize(vNormal).xy - vec2(-0.13, 0.2));
      diffuseColor.rgb *= mix(vec3(1.0), crescent, smoothstep(0.9, 0.98, fromLight));`,
    );
  };
  return material;
}

/**
 * Lights for toon materials. Shade and light add up to exactly 1, so a fully lit
 * surface shows its hex color unchanged, and shade is a cool, darker version of it.
 */
export function createToonLights() {
  const shade = new THREE.Color(0.58, 0.57, 0.68);
  const light = new THREE.Color(1 - shade.r, 1 - shade.g, 1 - shade.b);
  return {
    ambient: new THREE.AmbientLight(shade, Math.PI),
    sun: new THREE.DirectionalLight(light, Math.PI),
  };
}

export function toonMaterial(color, options = {}) {
  return new THREE.MeshToonMaterial({ color, gradientMap: crisp, toneMapped: false, ...options });
}

/** Material for an inverted hull: back faces only, pushed outwards by `width`. */
export function outlineMaterial(width) {
  const material = new THREE.MeshBasicMaterial({
    color: OUTLINE_COLOR,
    side: THREE.BackSide,
    toneMapped: false,
  });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.outlineWidth = { value: width };
    shader.vertexShader = `uniform float outlineWidth;\n${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      'vec3 transformed = position + normalize(normal) * outlineWidth;',
    );
  };
  return material;
}

/** A mesh with a shadow and, unless `outline` is 0, an ink outline. */
export function toonMesh(geometry, material, { outline = 0.015, receiveShadow = true } = {}) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = receiveShadow;
  if (outline > 0) mesh.add(new THREE.Mesh(geometry, outlineMaterial(outline)));
  return mesh;
}

/** Joins split vertices and recomputes normals, so outlines have no cracks. */
function smooth(geometry) {
  geometry.deleteAttribute('uv');
  geometry.deleteAttribute('normal');
  const merged = mergeVertices(geometry, 1e-4);
  merged.computeVertexNormals();
  return merged;
}

/**
 * A rounded solid. `squareness` goes from 0 (ellipsoid) towards 1 (box), and `deform`
 * may move each point of the finished shape.
 */
export function blobGeometry(rx, ry, rz, { squareness = 0, deform } = {}) {
  const geometry = new THREE.SphereGeometry(1, 40, 28);
  const { position } = geometry.attributes;
  const point = new THREE.Vector3();
  const power = 2 / (1 - squareness);
  for (let i = 0; i < position.count; i += 1) {
    point.fromBufferAttribute(position, i);
    const norm =
      (Math.abs(point.x) ** power + Math.abs(point.y) ** power + Math.abs(point.z) ** power) ** (1 / power);
    point.divideScalar(norm).multiply({ x: rx, y: ry, z: rz });
    deform?.(point);
    position.setXYZ(i, point.x, point.y, point.z);
  }
  return smooth(geometry);
}

/**
 * A tube through a list of points with a radius at each. Call update() with new points
 * to bend it. Open ends should taper to a radius near 0.
 */
export class Sweep {
  constructor(count, { sides = 16, closed = false } = {}) {
    this.count = count;
    this.sides = sides;
    this.closed = closed;
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array(count * sides * 3), 3),
    );
    const index = [];
    for (let i = 0; i < (closed ? count : count - 1); i += 1) {
      const next = (i + 1) % count;
      for (let j = 0; j < sides; j += 1) {
        const k = (j + 1) % sides;
        const a = i * sides + j;
        const b = i * sides + k;
        const c = next * sides + j;
        const d = next * sides + k;
        index.push(a, b, c, b, d, c);
      }
    }
    this.geometry.setIndex(index);
    this.tangent = new THREE.Vector3();
    this.normal = new THREE.Vector3();
    this.binormal = new THREE.Vector3();
  }

  update(points, radii, reference = new THREE.Vector3(1, 0, 0)) {
    const { count, sides, closed, tangent, normal, binormal } = this;
    const { position } = this.geometry.attributes;
    normal.copy(reference);
    for (let i = 0; i < count; i += 1) {
      const before = points[closed ? (i - 1 + count) % count : Math.max(0, i - 1)];
      const after = points[closed ? (i + 1) % count : Math.min(count - 1, i + 1)];
      tangent.subVectors(after, before).normalize();
      if (closed) normal.copy(reference);
      // Carry the previous ring's direction along, so the tube never twists.
      normal.addScaledVector(tangent, -normal.dot(tangent)).normalize();
      binormal.crossVectors(tangent, normal);
      for (let j = 0; j < sides; j += 1) {
        const angle = (j / sides) * Math.PI * 2;
        const u = Math.cos(angle) * radii[i];
        const v = Math.sin(angle) * radii[i];
        position.setXYZ(
          i * sides + j,
          points[i].x + normal.x * u + binormal.x * v,
          points[i].y + normal.y * u + binormal.y * v,
          points[i].z + normal.z * u + binormal.z * v,
        );
      }
    }
    position.needsUpdate = true;
    this.geometry.computeVertexNormals();
    return this;
  }
}

/** A fixed tube through `points`. `radius` is a number or a function of 0..1 along it. */
export function tubeGeometry(points, radius, { closed = false, samples = 32, sides = 10, reference } = {}) {
  const curve = new THREE.CatmullRomCurve3(points, closed, 'centripetal');
  const path = [];
  const radii = [];
  const last = closed ? samples : samples - 1;
  for (let i = 0; i < samples; i += 1) {
    const t = i / last;
    path.push(curve.getPointAt(t));
    const end = closed || (i > 0 && i < last) ? 1 : 0.05;
    radii.push((typeof radius === 'function' ? radius(t) : radius) * end);
  }
  return new Sweep(samples, { sides, closed }).update(path, radii, reference).geometry;
}

/** Vertical knit lines for cuffs and hems. */
export function ribTexture(repeat) {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 8;
  const context = canvas.getContext('2d');
  context.fillStyle = '#FFFFFF';
  context.fillRect(0, 0, 64, 8);
  context.fillStyle = '#9A9AA8';
  context.fillRect(24, 0, 16, 8);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.repeat.set(repeat, 1);
  texture.anisotropy = 8;
  return texture;
}
