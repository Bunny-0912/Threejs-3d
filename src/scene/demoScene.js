import gsap from 'gsap';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const TAU = Math.PI * 2;
const BACKDROP = '#ead9c3';
const PILLAR_RADIUS = 0.42;
const HERO_Y = 2.7;

/**
 * The demo scene. To make your own video, replace this file with one returning the
 * same interface: { scene, camera, setAspect, setDuration, update }.
 *
 * Rule for clean exports: everything drawn must be a function of time. No
 * Math.random(), no clocks and no "+= delta" inside update().
 */
export function createDemoScene(renderer) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(BACKDROP);
  scene.fog = new THREE.Fog(BACKDROP, 13, 27);

  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.45;
  pmrem.dispose();

  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 60);

  // Lighting
  const sun = new THREE.DirectionalLight('#fff0dc', 2.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 30 });
  sun.shadow.normalBias = 0.04;
  const glow = new THREE.PointLight('#ff7a45', 14, 9);
  glow.position.y = 1.1;
  scene.add(sun, glow);

  // Geometry
  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(40, 64),
    new THREE.MeshStandardMaterial({ color: '#dfc6a8', roughness: 1 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;

  const pillars = createPillars();

  const hero = new THREE.Mesh(
    new THREE.TorusKnotGeometry(0.72, 0.25, 240, 32, 2, 3),
    new THREE.MeshPhysicalMaterial({
      color: '#0f5a5e',
      roughness: 0.22,
      metalness: 0.15,
      clearcoat: 1,
      clearcoatRoughness: 0.1,
    }),
  );
  hero.castShadow = true;
  hero.receiveShadow = true;

  const brass = new THREE.MeshStandardMaterial({
    color: '#d99a3d',
    roughness: 0.25,
    metalness: 0.9,
  });
  const rings = [1.5, 1.75, 2].map((radius) => {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.045, 20, 160), brass);
    ring.position.y = HERO_Y;
    ring.castShadow = true;
    return ring;
  });

  const beadGeometry = new THREE.SphereGeometry(0.15, 32, 24);
  const beadMaterial = new THREE.MeshStandardMaterial({ color: '#d9482b', roughness: 0.35 });
  const beads = Array.from({ length: 6 }, () => {
    const bead = new THREE.Mesh(beadGeometry, beadMaterial);
    bead.castShadow = true;
    return bead;
  });

  scene.add(floor, pillars.mesh, hero, ...rings, ...beads);

  let animation = createTimeline(10);

  return {
    scene,
    camera,

    setAspect(aspect) {
      // Keep a minimum horizontal view so portrait frames still show the whole subject.
      const minHorizontal = THREE.MathUtils.degToRad(38);
      const vertical = 2 * Math.atan(Math.tan(minHorizontal / 2) / aspect);
      camera.fov = Math.max(36, THREE.MathUtils.radToDeg(vertical));
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
    },

    setDuration(duration) {
      animation.timeline.kill();
      animation = createTimeline(duration);
    },

    update(time) {
      const { timeline, view, pose, duration, beats } = animation;
      timeline.time(time);
      const progress = time / duration;
      // Whole turns per video, so the last frame flows back into the first.
      const phase = progress * TAU * beats;

      camera.position.set(
        Math.sin(view.azimuth) * view.radius,
        view.height,
        Math.cos(view.azimuth) * view.radius,
      );
      camera.lookAt(0, view.targetY, 0);

      sun.position.set(Math.sin(pose.sunAngle) * 7, 9, Math.cos(pose.sunAngle) * 7);
      glow.intensity = pose.glow;

      hero.position.y = HERO_Y + Math.sin(phase) * 0.12;
      hero.rotation.set(Math.sin(phase) * 0.25, phase, 0);
      hero.scale.setScalar(pose.heroScale);

      rings.forEach((ring, index) => {
        ring.rotation.set(
          pose.ringTurn * (index % 2 ? -1 : 1) + index * 0.9,
          phase * (index + 1),
          0,
        );
      });

      beads.forEach((bead, index) => {
        const angle = phase + (index / beads.length) * TAU;
        bead.position.set(
          Math.cos(angle) * 2.5,
          HERO_Y + Math.sin(angle * 2) * 0.45,
          Math.sin(angle) * 2.5,
        );
      });

      pillars.update(phase, pose.wave);
    },
  };
}

/** GSAP keyframes. Every track ends on its starting value, so the video loops. */
function createTimeline(duration) {
  const view = { azimuth: -0.5, radius: 9, height: 2.6, targetY: 2.1 };
  const pose = { sunAngle: 0.7, glow: 14, heroScale: 1, ringTurn: 0, wave: 0.55 };
  const beats = Math.max(1, Math.round(duration / 5));
  const beat = duration / beats;

  const timeline = gsap.timeline({ paused: true });

  // Camera: one full orbit, with crane and dolly moves layered on top.
  timeline
    .to(view, { azimuth: view.azimuth + TAU, duration, ease: 'none' }, 0)
    .to(
      view,
      {
        keyframes: [
          { radius: 10.5, height: 6.2, targetY: 1.6, duration: duration * 0.35 },
          { radius: 7.2, height: 3.6, targetY: 2.4, duration: duration * 0.35 },
          { radius: 9, height: 2.6, targetY: 2.1, duration: duration * 0.3 },
        ].map((keyframe) => ({ ...keyframe, ease: 'sine.inOut' })),
      },
      0,
    )
    .to(
      pose,
      { sunAngle: 1.5, duration: duration / 2, ease: 'sine.inOut', yoyo: true, repeat: 1 },
      0,
    );

  // Objects: one accent per beat.
  for (let i = 0; i < beats; i += 1) {
    const at = i * beat;
    timeline
      .to(pose, { ringTurn: (i + 1) * Math.PI, duration: beat * 0.7, ease: 'power2.inOut' }, at)
      .to(pose, { heroScale: 1.18, glow: 50, duration: beat * 0.3, ease: 'power2.inOut' }, at)
      .to(pose, { heroScale: 1, glow: 14, duration: beat * 0.5, ease: 'sine.inOut' }, at + beat * 0.35)
      .to(pose, { wave: 1, duration: beat * 0.4, ease: 'sine.inOut' }, at)
      .to(pose, { wave: 0.55, duration: beat * 0.55, ease: 'sine.inOut' }, at + beat * 0.42);
  }

  // Play through once so every tween records its start value in order. After this,
  // seeking to any time gives the same result whichever way you get there.
  timeline.time(duration).time(0);

  return { timeline, view, pose, duration, beats };
}

function createPillars() {
  const cells = [];
  for (let q = -9; q <= 9; q += 1) {
    for (let r = -9; r <= 9; r += 1) {
      const x = PILLAR_RADIUS * 1.78 * (q + r / 2);
      const z = PILLAR_RADIUS * 1.54 * r;
      const distance = Math.hypot(x, z);
      if (distance < 5.6) cells.push({ x, z, distance });
    }
  }

  const geometry = new THREE.CylinderGeometry(PILLAR_RADIUS, PILLAR_RADIUS, 1, 6);
  geometry.translate(0, 0.5, 0); // Scale upwards from the floor.
  const mesh = new THREE.InstancedMesh(
    geometry,
    new THREE.MeshStandardMaterial({ roughness: 0.6 }),
    cells.length,
  );
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false; // Heights change every frame.

  const matrix = new THREE.Matrix4();
  const color = new THREE.Color();
  const low = new THREE.Color('#ecd6ba');
  const high = new THREE.Color('#cf4a1c');

  return {
    mesh,
    update(phase, amplitude) {
      cells.forEach(({ x, z, distance }, index) => {
        const ripple = 0.5 + 0.5 * Math.sin(distance * 1.5 - phase * 2);
        const lift = ripple * amplitude;
        matrix.makeScale(1, 0.25 + lift * 1.1, 1).setPosition(x, 0, z);
        mesh.setMatrixAt(index, matrix);
        mesh.setColorAt(index, color.lerpColors(low, high, lift));
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor.needsUpdate = true;
    },
  };
}
