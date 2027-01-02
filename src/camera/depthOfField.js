import * as THREE from 'three';

/*
 * Blurs what is out of focus, like a real lens. The scene is drawn into a texture with its
 * depth first. Each pixel then gathers its neighbors in a spiral. Somebody sharp never bleeds
 * into the blurred wall behind him, because each neighbor only reaches as far as its own blur.
 */

const vertexShader = `
  varying vec2 at;
  void main() {
    at = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }`;

const fragmentShader = `
  varying vec2 at;
  uniform sampler2D picture;
  uniform sampler2D depths;
  uniform vec2 pixel;
  uniform vec2 range; // Between these distances everything is sharp.
  uniform float planeNear;
  uniform float planeFar;
  uniform float reach; // The widest blur, in pixels.

  float distanceAt(vec2 uv) {
    float z = texture2D(depths, uv).x * 2.0 - 1.0;
    return 2.0 * planeNear * planeFar / (planeFar + planeNear - z * (planeFar - planeNear));
  }
  float blurAt(float away) {
    float behind = smoothstep(0.0, 1.0, (away - range.y) / (range.y * 0.9));
    float before = smoothstep(0.0, 1.0, (range.x - away) / (range.x * 0.45));
    return reach * max(behind, before);
  }

  void main() {
    float here = distanceAt(at);
    float own = blurAt(here);
    vec3 sum = texture2D(picture, at).rgb;
    float weight = 1.0;
    for (int i = 1; i <= TAPS; i++) {
      float share = sqrt(float(i) / float(TAPS));
      float angle = float(i) * 2.39996323;
      float radius = share * reach;
      vec2 uv = at + vec2(cos(angle), sin(angle)) * radius * pixel;
      float away = distanceAt(uv);
      float blur = blurAt(away);
      // What lies behind this point cannot blur over it further than it is blurred itself.
      if (away > here) blur = min(blur, own * 1.5);
      float counts = smoothstep(radius - reach * 0.12, radius + reach * 0.12, blur);
      sum += texture2D(picture, uv).rgb * counts;
      weight += counts;
    }
    gl_FragColor = vec4(sum / weight, 1.0);
    #include <colorspace_fragment>
  }`;

/** Draws a scene with a lens: render(renderer, scene, camera, { near, far, blur }). */
export function createDepthOfField() {
  let target = null;
  const material = new THREE.ShaderMaterial({
    vertexShader, fragmentShader, defines: { TAPS: 40 }, depthTest: false, depthWrite: false, toneMapped: false,
    uniforms: {
      picture: { value: null }, depths: { value: null }, pixel: { value: new THREE.Vector2() }, range: { value: new THREE.Vector2() },
      planeNear: { value: 0.1 }, planeFar: { value: 100 }, reach: { value: 0 },
    },
  });
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  screen.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(screen);
  const flat = new THREE.Camera();

  return {
    render(renderer, pictured, camera, { near, far, blur }) {
      const { x: width, y: height } = renderer.getDrawingBufferSize(new THREE.Vector2());
      if (target?.width !== width || target?.height !== height) {
        target?.dispose();
        target?.depthTexture.dispose();
        target = new THREE.WebGLRenderTarget(width, height, { samples: 4, type: THREE.HalfFloatType, depthTexture: new THREE.DepthTexture(width, height, THREE.UnsignedIntType) });
      }
      renderer.setRenderTarget(target);
      renderer.clear();
      renderer.render(pictured, camera);
      renderer.setRenderTarget(null);
      const { uniforms } = material;
      uniforms.picture.value = target.texture;
      uniforms.depths.value = target.depthTexture;
      uniforms.pixel.value.set(1 / width, 1 / height);
      uniforms.range.value.set(near, far);
      uniforms.planeNear.value = camera.near;
      uniforms.planeFar.value = camera.far;
      uniforms.reach.value = blur * Math.min(width, height) * 0.016;
      renderer.render(scene, flat);
    },
  };
}
