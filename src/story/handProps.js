import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { hand } from '../engine/characterSystem/heroCharacter.js';
import { OUTLINE_COLOR, blobGeometry, toonMaterial, toonMesh } from '../engine/characterSystem/toon.js';

/*
 * Things characters hold while they stand, walk, talk or sit: see HAND_PROPS in catalog.js.
 * They hang on the right hand's grip, whose +y points to the wrist and +z to the thumb.
 */

/** Held up in front of the chest, or hanging from the hand like a bag. */
const RAISED = hand('right', 0.3, 0.36, 0.42, { curl: 0.6, upright: 1, elbow: 1, swing: 0 });
const HANGING = hand('right', 0.47, 0.02, 0.06, { curl: 0.95, swing: 0.3 });
export const HOLD_POSES = { phone: RAISED, book: RAISED, paper: RAISED, money_bag: HANGING };

/** Actions that leave the right hand free to hold something. */
export const FREE_HANDED = ['idle', 'walk', 'run', 'sit', 'stand'];

function block(parent, [w, h, d], [x, y, z], color) {
  const radius = Math.min(w, h, d) * 0.25;
  const mesh = toonMesh(new RoundedBoxGeometry(w, h, d, 2, radius), toonMaterial(color), { outline: 0 });
  mesh.add(new THREE.Mesh(
    new RoundedBoxGeometry(w + 0.024, h + 0.024, d + 0.024, 2, radius + 0.012),
    new THREE.MeshBasicMaterial({ color: OUTLINE_COLOR, side: THREE.BackSide, toneMapped: false }),
  ));
  mesh.position.set(x, y, z);
  parent.add(mesh);
}

const BUILDERS = {
  phone(prop) {
    block(prop, [0.17, 0.33, 0.035], [0, 0.1, 0], '#4A3A5E');
    block(prop, [0.14, 0.27, 0.012], [0, 0.1, -0.022], '#8FD3F7');
  },
  book(prop) {
    block(prop, [0.42, 0.52, 0.03], [0, 0.18, 0.045], '#D8433B');
    block(prop, [0.38, 0.48, 0.07], [0, 0.18, 0], '#FFF6E6');
    block(prop, [0.42, 0.52, 0.03], [0, 0.18, -0.045], '#D8433B');
    block(prop, [0.24, 0.1, 0.012], [0, 0.28, 0.064], '#FFC93C');
  },
  paper(prop) {
    block(prop, [0.4, 0.52, 0.014], [0, 0.2, 0], '#FFFFFF');
    for (let i = 0; i < 4; i += 1) for (const z of [-0.012, 0.012]) block(prop, [i === 3 ? 0.16 : 0.28, 0.018, 0.004], [i === 3 ? -0.06 : 0, 0.34 - i * 0.08, z], '#7A7E95');
  },
  money_bag(prop) {
    const cloth = toonMaterial('#C99A5B');
    const body = toonMesh(blobGeometry(0.24, 0.25, 0.22, { squareness: 0.1 }), cloth, { outline: 0.012 });
    body.position.y = -0.34;
    const neck = toonMesh(blobGeometry(0.1, 0.09, 0.1), cloth, { outline: 0.012 });
    neck.position.y = -0.06;
    prop.add(body, neck);
    block(prop, [0.19, 0.04, 0.19], [0, -0.12, 0], '#8A5A3A');
    // A dollar sign on both sides, built from bars.
    for (const side of [-1, 1]) for (const [w, h, x, y] of [
      [0.16, 0.03, 0, 0.07], [0.16, 0.03, 0, 0], [0.16, 0.03, 0, -0.07], [0.03, 0.08, -0.065, 0.035], [0.03, 0.08, 0.065, -0.035], [0.03, 0.22, 0, 0],
    ]) block(prop, [w, h, 0.02], [x * side, -0.34 + y, side * 0.215], '#2E7D4B');
  },
};

/** Gives a hero a set of hand-held props. Returns show(name, turn), which takes null for none. `turn` shows more of a thing's front from the side. */
export function createHandProps(hero) {
  const made = new Map();
  return {
    show(name, turn = 0) {
      if (name && !made.has(name)) {
        const prop = new THREE.Group();
        BUILDERS[name](prop);
        // Upright in a hand held out in front.
        if (HOLD_POSES[name] === RAISED) prop.rotation.x = Math.PI / 2;
        hero.rightHandGrip.add(prop);
        made.set(name, prop);
      }
      for (const [key, prop] of made) {
        prop.visible = key === name;
        prop.rotation.y = turn;
      }
    },
  };
}
