import * as THREE from 'three';

function createMesh(name, geometry, material, position) {
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial(material));
  mesh.name = name;
  mesh.position.set(...position);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.userData.baseY = mesh.position.y;
  return mesh;
}

/** The selectable, animated objects. Add your own meshes here. */
export function createObjects() {
  return [
    createMesh(
      'Cube',
      new THREE.BoxGeometry(1.4, 1.4, 1.4),
      { color: '#e8743b', roughness: 0.45, metalness: 0.1 },
      [-2.8, 1.5, 0],
    ),
    createMesh(
      'Torus knot',
      new THREE.TorusKnotGeometry(0.7, 0.24, 160, 24),
      { color: '#3fa7d6', roughness: 0.25, metalness: 0.4 },
      [0, 1.7, 0],
    ),
    createMesh(
      'Icosahedron',
      new THREE.IcosahedronGeometry(1),
      { color: '#59c98f', roughness: 0.6, metalness: 0.1, flatShading: true },
      [2.8, 1.6, 0],
    ),
  ];
}

export function createGround() {
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(14, 96),
    new THREE.MeshStandardMaterial({ color: '#4a5470', roughness: 0.95 }),
  );
  ground.name = 'Ground';
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  return ground;
}
