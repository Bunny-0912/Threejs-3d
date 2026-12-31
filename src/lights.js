import * as THREE from 'three';

export function createLights() {
  // Soft sky/ground fill so shadowed sides are never fully black.
  const ambient = new THREE.HemisphereLight('#cfe0ff', '#3a3040', 1.2);

  // Key light: the only shadow caster.
  const sun = new THREE.DirectionalLight('#fff1dc', 3);
  sun.position.set(5, 8, 4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 0.5;
  sun.shadow.camera.far = 30;
  sun.shadow.camera.left = -8;
  sun.shadow.camera.right = 8;
  sun.shadow.camera.top = 8;
  sun.shadow.camera.bottom = -8;
  sun.shadow.normalBias = 0.03;

  return { ambient, sun };
}
