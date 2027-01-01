import gsap from 'gsap';
import * as THREE from 'three';
import { BODY_PRESETS, createCharacter, EXPRESSIONS } from '../engine/characterSystem/characterBase.js';

const BACKDROP = '#b7a6ea';
const FOV = 30;
// One turn on the spot, one pose per quarter.
const POSES = ['front', 'three_quarter', 'side_profile', 'three_quarter'];
// The hero acts instead: [angle, expression] per quarter.
const HERO_POSES = [
  ['front', 'happy'],
  ['three_quarter', 'smug'],
  ['front', 'shocked'],
  ['three_quarter', 'neutral'],
];

/**
 * Where everyone stands. `presets` follows the order of BODY_PRESETS, `steps` are
 * [width, height, front edge z] blocks, and `frame` is the area the camera must show.
 */
const LAYOUTS = {
  wide: {
    hero: [0, 0, 1],
    presets: [[-5, 0, 0.3], [-3.45, 0, 0], [-1.85, 0, -0.3], [1.85, 0, -0.3], [3.6, 0, 0], [5.2, 0, 0.3]],
    steps: [],
    frame: { width: 12.6, height: 4, centerY: 1.5 },
  },
  tall: {
    hero: [0, 0, 1.7],
    presets: [[-1.6, 2.3, -0.6], [0, 2.3, -0.6], [1.6, 2.3, -0.6], [-1.75, 4.7, -2.3], [0, 4.7, -2.3], [1.65, 4.7, -2.3]],
    steps: [[40, 2.3, 0.1], [40, 4.7, -1.6]],
    frame: { width: 5.9, height: 8.8, centerY: 3.5 },
  },
};

/**
 * The demo scene. To make your own video, replace this file with one returning the
 * same interface: { scene, camera, ready, setAspect, setDuration, update }. `ready`
 * is optional: a promise for anything that loads before the first frame.
 *
 * Rule for clean exports: everything drawn must be a function of time. No
 * Math.random(), no clocks and no "+= delta" inside update().
 */
export function createDemoScene() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(BACKDROP);
  scene.fog = new THREE.Fog(BACKDROP, 24, 48);

  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 80);

  // Lighting. The sun stays on the camera's side: seen edge-on, a flat character
  // would cast only a thin line.
  const sun = new THREE.DirectionalLight('#fff3e0', 3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.radius = 3;
  sun.shadow.normalBias = 0.03;
  Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 34 });
  scene.add(sun, sun.target, new THREE.HemisphereLight('#ffffff', '#b9a4f0', 2));

  const ground = new THREE.MeshStandardMaterial({ color: '#c3b1f5', roughness: 1 });
  const floor = new THREE.Mesh(new THREE.CircleGeometry(60, 64), ground);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;

  const steps = LAYOUTS.tall.steps.map(([width, height, front]) => {
    const step = new THREE.Mesh(new THREE.BoxGeometry(width, height, 3), ground);
    step.position.set(0, height / 2, front - 1.5);
    step.castShadow = true;
    step.receiveShadow = true;
    return step;
  });

  const hero = createCharacter({
    character: 'hero_green_hoodie',
    expression: 'happy',
    expressions: EXPRESSIONS,
    resolution: 3,
  });
  const presets = Object.keys(BODY_PRESETS).map((preset) => createCharacter({ preset }));
  const cast = [hero, ...presets];
  scene.add(floor, ...steps, ...cast.map(({ mesh }) => mesh));

  let layout = LAYOUTS.wide;
  let cameraDistance = 15;
  let animation = createTimeline(10);

  return {
    scene,
    camera,
    ready: Promise.all(cast.map(({ ready }) => ready)),

    setAspect(aspect) {
      layout = aspect > 1.2 ? LAYOUTS.wide : LAYOUTS.tall;
      const { frame } = layout;
      const visibleHeight = Math.max(frame.height, frame.width / aspect);
      cameraDistance = visibleHeight / 2 / Math.tan(THREE.MathUtils.degToRad(FOV / 2));
      steps.forEach((step) => {
        step.visible = layout === LAYOUTS.tall;
      });
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
    },

    setDuration(duration) {
      animation.timeline.kill();
      animation = createTimeline(duration);
    },

    update(time) {
      const { timeline, view, duration, turns } = animation;
      timeline.time(time);
      const progress = time / duration;

      const { centerY } = layout.frame;
      camera.position.set(
        Math.sin(view.azimuth) * cameraDistance,
        centerY + view.lift,
        Math.cos(view.azimuth) * cameraDistance,
      );
      camera.lookAt(0, centerY, 0);

      sun.target.position.set(0, centerY, 0);
      sun.position.set(Math.sin(view.sunAngle) * 9, centerY + 10, Math.cos(view.sunAngle) * 9);

      cast.forEach((character, index) => {
        const [x, y, z] = index === 0 ? layout.hero : layout.presets[index - 1];
        // The turn ripples through the cast. It starts mid-pose, so the video loops.
        const beat = THREE.MathUtils.euclideanModulo(
          progress * turns * POSES.length + 0.5 - index * 0.06,
          POSES.length,
        );
        const pose = Math.floor(beat);
        const withinPose = beat - pose;
        // 1 at the instant the drawing changes, 0 through the rest of the pose.
        const change = 1 - THREE.MathUtils.smoothstep(Math.min(withinPose, 1 - withinPose), 0, 0.14);
        const breath = Math.sin(progress * turns * 2 * Math.PI * 2 - index * 0.8) * 0.01;

        // Scale evenly: squashing would turn the round heads into ovals.
        if (character === hero) {
          const [angle, expression] = HERO_POSES[pose];
          hero.setAngle(angle);
          hero.setExpression(expression);
        } else {
          character.setAngle(POSES[pose]);
        }
        character.mesh.position.set(x, y + change * 0.14, z);
        character.mesh.scale.setScalar(1 + breath);
        character.faceCamera(camera);
      });
    },
  };
}

/** GSAP keyframes. Every track ends on its starting value, so the video loops. */
function createTimeline(duration) {
  const view = { azimuth: -0.2, lift: 1.8, sunAngle: -0.75 };
  const half = { duration: duration / 2, ease: 'sine.inOut', yoyo: true, repeat: 1 };
  const timeline = gsap
    .timeline({ paused: true })
    .to(view, { azimuth: 0.2, lift: 2.8, ...half }, 0)
    .to(view, { sunAngle: -0.35, ...half }, 0);

  // Play through once so every tween records its start value in order. After this,
  // seeking to any time gives the same result whichever way you get there.
  timeline.time(duration).time(0);

  return { timeline, view, duration, turns: Math.max(1, Math.round(duration / 5)) };
}
