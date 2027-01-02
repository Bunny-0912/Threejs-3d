import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

/* Building blocks for the cartoon look: cel shading, ink outlines and soft shapes. */

export const OUTLINE_COLOR = '#240A5C';

/**
 * Brightness ramp: 0 faces away from the light, 0.5 is side-on and 1 faces it. Each of
 * `steps` is [from, to, share], and together the shares make 1.
 */
function createRamp(...steps) {
  const size = 128;
  const data = new Uint8Array(size);
  for (let i = 0; i < size; i += 1) {
    data[i] = 255 * steps.reduce((sum, [from, to, share = 1]) => sum + share * THREE.MathUtils.smoothstep(i / (size - 1), from, to), 0);
  }
  const texture = new THREE.DataTexture(data, size, 1, THREE.RedFormat);
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/** For characters: a soft gradient with two darker bands, the second deep in the shade. */
const banded = createRamp([0.49, 0.56, 0.6], [0.56, 0.86, 0.2], [0.24, 0.31, 0.2]);
/** Broad, soft steps, like a painted backdrop. For sets. */
export const paintRamp = createRamp([0.12, 0.92]);
/** Everything in full light: for the head, which paints its own shadow. */
const bright = createRamp([-2, -1]);
/** For hands and bare arms and legs: softer than cloth, as skin is never dark. */
const gentle = createRamp([-2, -1, 0.45], [0.49, 0.56, 0.4], [0.24, 0.31, 0.15]);

/** The thin crescent on heads, and the soft shade towards their chin. Both on white skin. */
export const CRESCENT_COLOR = '#CFC3EC';
export const CHIN_COLOR = '#E2D8F0';

/** What the scene's light makes of white skin, and its full strength. Shared by everybody in the picture. */
const skinLight = { value: new THREE.Color(1, 1, 1) };
const fullLight = { value: new THREE.Color(1, 1, 1) };

/**
 * Before every picture: fully lit white skin shows as `color` in a scene lit by `ambient` and
 * `sun`, however strong they are. So skin looks the same from every angle and in every shot of
 * a place. Lamps only add a little of their warmth to it.
 */
export function lightSkin(color, ambient, sun) {
  skinLight.value.set(color);
  fullLight.value.copy(ambient).add(sun);
}

/** Puts skin in that light. `paint` is GLSL that may color `diffuseColor` first. */
function inSkinLight(shader, uniforms, paint = '') {
  Object.assign(shader.uniforms, { skinLight, fullLight }, uniforms);
  const names = ['skinLight', 'fullLight', ...Object.keys(uniforms)];
  shader.fragmentShader = `${names.map((name) => `uniform vec3 ${name};`).join('\n')}\n${shader.fragmentShader}`
    .replace('#include <map_fragment>', `#include <map_fragment>\n${paint}`)
    .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      vec3 skin = max(diffuseColor.rgb, vec3(0.001));
      vec3 light = (reflectedLight.directDiffuse + reflectedLight.indirectDiffuse) / skin;
      reflectedLight.directDiffuse = skin * (min(light / fullLight, 1.0) * skinLight + 0.15 * max(light - fullLight, 0.0));
      reflectedLight.indirectDiffuse = vec3(0.0);`);
}

/** Paint for hands, arms and legs. */
export function skinMaterial(color) {
  const material = toonMaterial(color, { gradientMap: gentle });
  material.onBeforeCompile = (shader) => inSkinLight(shader, {});
  return material;
}

/**
 * Paint for a round head: clean and bright, with a thin lavender crescent along the upper left
 * edge and a soft shade towards the chin. They belong to the picture rather than the ball, so
 * they stay put when the head turns, and look the same wherever in the picture it is.
 */
export function headMaterial(map) {
  const material = toonMaterial('#FFFFFF', { map, gradientMap: bright });
  material.onBeforeCompile = (shader) => inSkinLight(
    shader,
    { crescent: { value: new THREE.Color(CRESCENT_COLOR) }, chin: { value: new THREE.Color(CHIN_COLOR) } },
    `// Where on the round outline: (0, 0) is its middle and 1 the edge, as the camera sees it.
      vec3 ahead = normalize(vViewPosition);
      vec3 aside = normalize(vec3(ahead.z, 0.0, -ahead.x));
      vec2 onHead = vec2(dot(aside, normalize(vNormal)), dot(cross(ahead, aside), normalize(vNormal)));
      float low = smoothstep(0.72, 1.22, length(onHead - vec2(-0.04, 0.3)));
      float edge = smoothstep(0.945, 0.962, length(onHead - vec2(0.085, -0.085)));
      diffuseColor.rgb *= mix(mix(vec3(1.0), chin, low), crescent, edge);`,
  );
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
  return new THREE.MeshToonMaterial({ color, gradientMap: banded, toneMapped: false, ...options });
}

/** 1 between `from` and `to`, with soft ends. */
const STROKE = `float stroke(float at, float from, float to) {
  return smoothstep(from, from + 0.015, at) * (1.0 - smoothstep(to - 0.015, to, at));
}`;

/**
 * Hair with fine lines from the crown to the tips, and a few glossy strokes where the light
 * falls on it. Black hair gets lighter lines. `strands` is off for curls.
 */
export function hairMaterial(color, { strands = true } = {}) {
  const material = toonMaterial(color);
  if (!strands) return material;
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = `varying vec3 vHair;\n${shader.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\nvHair = position;');
    shader.fragmentShader = `varying vec3 vHair;\n${STROKE}\n${shader.fragmentShader}`.replace('#include <map_fragment>', `#include <map_fragment>
      // Around the crown, which lies a little to the back, and down from it.
      vec3 crown = vec3(0.0, 0.94, -0.34);
      vec3 front = vec3(0.0, 0.34, 0.94);
      vec3 way = normalize(vHair);
      float down = acos(clamp(dot(way, crown), -1.0, 1.0));
      float turn = atan(way.x, dot(way, front)) * 34.0 / 6.283185;
      float strand = floor(turn);
      float chance = fract(sin(strand * 12.9898) * 43758.5453);
      // From the middle of the strand, as a length on the head.
      float off = abs(fract(turn) - 0.5 - 0.3 * (chance - 0.5)) * 6.283185 / 34.0 * sin(down) * length(vHair);
      float soft = fwidth(length(vHair.xz)) + 0.002;
      float line = (1.0 - smoothstep(0.003, 0.003 + soft, off)) * stroke(down, 0.18 + 0.35 * chance, 3.0);
      float shine = (1.0 - smoothstep(0.011, 0.011 + soft, off)) * step(0.72, chance) * stroke(down, 0.62, 0.95);
      float dark = 1.0 - smoothstep(0.02, 0.06, dot(diffuseColor.rgb, vec3(0.33)));
      diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuseColor.rgb * 0.45, diffuseColor.rgb + 0.05, dark), 0.75 * line);
      diffuseColor.rgb = mix(diffuseColor.rgb, sqrt(diffuseColor.rgb), 0.55 * shine);`);
  };
  material.customProgramCacheKey = () => 'hair';
  return material;
}

/**
 * Cloth for sleeves and trousers, with creases on the inside of a bent elbow or knee. The
 * limb says where in its `fold` attribute: how far along it a point is, from 0 to 1, how
 * much it faces the inside of the bend, and how sharp the bend is. Other meshes have none.
 * `gloss` adds two light strokes along the upper left of the limb.
 */
export function clothMaterial(color, { gloss = false, ...options } = {}) {
  const material = toonMaterial(color, options);
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = `attribute vec3 fold;\nvarying vec3 vFold;\n${shader.vertexShader}`.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nvFold = fold;',
    );
    shader.fragmentShader = `varying vec3 vFold;\n${STROKE}\n${shader.fragmentShader}`.replace(
      '#include <map_fragment>',
      `#include <map_fragment>
      float inside = smoothstep(-0.25, 0.75, vFold.y);
      float line = 0.0;
      // Three lines that run together towards the inside of the joint.
      for (int i = -1; i <= 1; i++) {
        float at = 0.5 + float(i) * (0.035 + 0.05 * (1.0 - inside));
        line = max(line, 1.0 - smoothstep(0.003, 0.012, abs(vFold.x - at)));
      }
      float shade = 0.5 * (1.0 - smoothstep(0.0, 0.13, abs(vFold.x - 0.5))) * smoothstep(0.1, 1.0, vFold.y);
      diffuseColor.rgb *= mix(vec3(1.0), vec3(0.66, 0.64, 0.76), vFold.z * max(line * inside, shade));
      ${gloss ? `float lit = dot(normalize(vNormal).xy, vec2(-0.8, 0.6));
      float along = max(stroke(vFold.x, 0.14, 0.34), stroke(vFold.x, 0.64, 0.75));
      diffuseColor.rgb = mix(diffuseColor.rgb, sqrt(diffuseColor.rgb) * 0.9 + 0.1, 0.62 * along * (1.0 - smoothstep(0.06, 0.08, abs(lit - 0.46))));` : ''}`,
    );
  };
  material.customProgramCacheKey = () => `cloth ${gloss}`;
  return material;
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

/** How bold the ink around people and the things they hold is. */
const INK_WEIGHT = 1.4;

/** A mesh with a shadow and, unless `outline` is 0, an ink outline. */
export function toonMesh(geometry, material, { outline = 0.015, receiveShadow = true } = {}) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = receiveShadow;
  if (outline > 0) mesh.add(new THREE.Mesh(geometry, outlineMaterial(outline * INK_WEIGHT)));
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
