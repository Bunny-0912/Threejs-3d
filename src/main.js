import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createGui } from './gui.js';
import { createLights } from './lights.js';
import { createGround, createObjects } from './objects.js';

const canvas = document.querySelector('#scene');
const settings = {
  animate: !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  speed: 1,
  floatHeight: 0.15,
};

// Renderer
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;

// Scene
const scene = new THREE.Scene();
scene.background = new THREE.Color('#1b2030');
scene.fog = new THREE.Fog(scene.background, 14, 32);

const objects = createObjects();
const lights = createLights();
scene.add(createGround(), lights.ambient, lights.sun, ...objects);

// Camera and controls
const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
camera.position.set(5, 4.5, 9);

const controls = new OrbitControls(camera, canvas);
controls.target.set(0, 1.2, 0);
controls.enableDamping = true;
controls.minDistance = 3;
controls.maxDistance = 22;
controls.maxPolarAngle = Math.PI / 2 - 0.05; // Stay above the ground.
controls.autoRotateSpeed = 1;
controls.saveState();

// Selection
const outline = new THREE.BoxHelper(objects[0], '#ffffff');
scene.add(outline);

const { showObject } = createGui({
  settings,
  scene,
  lights,
  controls,
  objects,
  onSelect: select,
  onResetCamera: () => controls.reset(),
});

function select(mesh) {
  outline.setFromObject(mesh);
  showObject(mesh);
}

select(objects[1]);

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const pointerDown = new THREE.Vector2();

function pick(event) {
  const rect = canvas.getBoundingClientRect();
  pointer.set(
    ((event.clientX - rect.left) / rect.width) * 2 - 1,
    -((event.clientY - rect.top) / rect.height) * 2 + 1,
  );
  raycaster.setFromCamera(pointer, camera);
  return raycaster.intersectObjects(objects)[0]?.object;
}

canvas.addEventListener('pointerdown', (event) => {
  pointerDown.set(event.clientX, event.clientY);
});

canvas.addEventListener('click', (event) => {
  // Ignore the click that ends an orbit drag.
  if (pointerDown.distanceTo(new THREE.Vector2(event.clientX, event.clientY)) > 5) return;
  const mesh = pick(event);
  if (mesh) select(mesh);
});

canvas.addEventListener('pointermove', (event) => {
  if (event.buttons === 0) canvas.style.cursor = pick(event) ? 'pointer' : 'grab';
});

// Responsive sizing
function resize() {
  const { innerWidth: width, innerHeight: height } = window;
  camera.aspect = width / height;
  // Widen the vertical field of view on narrow screens so every object stays in frame.
  camera.fov = camera.aspect < 1 ? Math.min(45 / camera.aspect, 80) : 45;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(width, height, false);
}

window.addEventListener('resize', resize);
resize();

// Render loop
const timer = new THREE.Timer();
timer.connect(document); // Avoids a time jump after the tab was hidden.
let elapsed = 0;

renderer.setAnimationLoop((timestamp) => {
  timer.update(timestamp);
  const delta = timer.getDelta();

  if (settings.animate) {
    const step = delta * settings.speed;
    elapsed += step;
    objects.forEach((mesh, index) => {
      mesh.rotation.x += step * 0.25;
      mesh.rotation.y += step * 0.5;
      mesh.position.y =
        mesh.userData.baseY + Math.sin(elapsed * 1.5 + index * 1.2) * settings.floatHeight;
    });
  }

  outline.update();
  controls.update(delta);
  renderer.render(scene, camera);
});
