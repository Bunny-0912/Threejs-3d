import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { actionPose, DOOR_ACTION, RIG } from '../engine/characterSystem/heroCharacter.js';
import { designOf } from './design.js';
import { paintGround } from './paint.js';
import {
  DARK, DOOR, FIELD, Kit, LAMP_COLOR, LEAF, LIGHTING, ROOM, SEAT, SHADOWS, SKIES, SUN, TABLE, TAU, UP, clamp, createDice, createMaterials, darker, lerp, lighter, progress,
} from './kit.js';
import { designFacts, EXTRAS, LOCATION_SECTIONS, LOCATIONS, paletteOf, ROOM_LAMPS } from './locations.js';
import { OWN_COLOR, PROP_TYPES, PROPS } from './props.js';
import { buildDoor, buildSky, buildSurroundings, LOW_CEILING, STREET } from './rooms.js';

/*
 * Sets for the stories: 40 locations, standing on y = 0. They are in locations.js, made with the
 * walls, houses and skies of rooms.js and the furniture of props.js. Everything in a set
 * follows from its location, the episode's seed and what the script says about it, so the parts
 * of a video rendered on different days match exactly and another story looks different: see
 * design.js. Without a design, the seed only arranges small things and the colors are fixed.
 *
 * Rooms are 15 wide, 13 deep and 8 high, and open towards the camera (+z) like a stage. The
 * characters stand at `characterAnchor`. The floor around it, and the way from there to the
 * back (up to z = -3), stay free for them.
 */

export const TIMES_OF_DAY = { day: 'Day', sunset: 'Sunset', night: 'Night' };
export const DEFAULT_SEED = 'EP-1001';
export const OPEN_FIELD = 'open_field';
/** Where vehicles drive, whatever location is chosen. */
export const VEHICLE_LOCATION = 'city_street';

/** The Environment menu's sections. */
export const ENVIRONMENT_SECTIONS = Object.fromEntries(Object.entries(LOCATION_SECTIONS)
  .map(([title, names]) => [title, names.map((name) => ({ name, label: LOCATIONS[name].label }))]));
/** What stories have to know about a location: whether it is outdoors, its door { x, y } or null, and its road. */
export const LOCATION_FACTS = Object.fromEntries(Object.entries(LOCATIONS).map(([name, { far, entrance, road }]) => [name, {
  outdoors: Boolean(far), door: entrance ?? (far ? null : { x: ROOM.door, y: 0 }), road: Boolean(road),
}]));

/** A seed for a brand-new episode. Only call this when the user asks for a new look. */
export function newEpisodeSeed(previous) {
  let seed;
  do seed = `EP-${100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000)}`;
  while (seed === previous);
  return seed;
}

/* -------------------------------- Reflections ----------------------------- */

/** What a polished floor mirrors, blurred and a little wavy. It lies on top of the floor. */
function createFloorReflection() {
  const geometry = new THREE.PlaneGeometry(ROOM.right - ROOM.left, ROOM.front - ROOM.back);
  const mirror = new Reflector(geometry, {
    textureWidth: 640, textureHeight: 360, multisample: 0,
    shader: {
      name: 'FloorReflection',
      uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, strength: { value: 0.2 } },
      vertexShader: `
        uniform mat4 textureMatrix;
        varying vec4 vAt;
        void main() {
          vAt = textureMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        uniform sampler2D tDiffuse;
        uniform float strength;
        varying vec4 vAt;
        void main() {
          vec2 at = vAt.xy / vAt.w;
          vec3 sum = vec3(0.0);
          float total = 0.0;
          for (int i = -3; i <= 3; i++) for (int j = -1; j <= 1; j++) {
            float weight = 1.0 / (1.0 + float(i * i) * 0.35 + float(j * j));
            sum += weight * texture2D(tDiffuse, at + vec2(float(j) * 0.0035, float(i) * 0.008)).rgb;
            total += weight;
          }
          gl_FragColor = vec4(sum / total, strength);
          #include <colorspace_fragment>
        }`,
    },
  });
  mirror.material.transparent = true;
  mirror.material.depthWrite = false;
  mirror.rotation.x = -Math.PI / 2;
  mirror.position.set((ROOM.left + ROOM.right) / 2, 0.0045, (ROOM.front + ROOM.back) / 2);
  mirror.renderOrder = -1; // Under contact shadows and pools of light.
  return mirror;
}

/* --------------------------------- Foreground ----------------------------- */

/** What peeks into the picture right in front of the camera, out of focus. */
const FOREGROUND = {
  ...Object.fromEntries(['living_room', 'dining_room', 'bedroom', 'cafe', 'office', 'meeting_room', 'principal_office', 'hospital_room'].map((name) => [name, 'plant'])),
  ...Object.fromEntries(['front_yard', 'backyard', 'playground', 'park', 'railway_crossing', 'forest', 'mountain_lake'].map((name) => [name, 'leaves'])),
};

/** Draws one corner piece, blurred: the leaves of a plant, or of a bush. */
function foregroundTexture(kind) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.filter = 'blur(7px)';
  ctx.translate(128, 262);
  ctx.scale(0.72, 0.85); // Leaves no leaf cut off at the sides.
  const count = kind === 'plant' ? 9 : 13;
  for (let i = 0; i < count; i += 1) {
    const lean = (i / (count - 1) - 0.5) * 2.3;
    const long = (kind === 'plant' ? 165 : 120) * (1 - 0.16 * ((i * 3) % 4) / 3);
    ctx.save();
    ctx.translate(kind === 'plant' ? 0 : lean * 40, 0);
    ctx.rotate(lean * 0.62);
    ctx.fillStyle = i % 2 ? darker(LEAF, 0.18) : darker(LEAF, 0.38);
    ctx.beginPath();
    ctx.ellipse(0, -long * 0.72, 25, long * 0.5, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/* -------------------------------- The builder ----------------------------- */

/** How much of the scene shows by default. `fov` and `tallFov` are for 16:9 and 9:16. */
const CAMERA_POSE = { fov: 32, tallFov: 42, zoom: 1.08, y: 1.85, above: 0.4 };
const CHARACTER_SPOT = { x: 0, y: 0, z: 1.5 };

/**
 * The set of a scene. Add `object` to it, and light it by `look`.
 *
 * env.build({ location, seed, design, wallColor, timeOfDay, props }) replaces the set. The seed
 * and time of day stay locked when left out, and so do the design, wall color and props while
 * the location is the same. `design` is what design.js knows about the place: {} leaves all of
 * it to the seed, and null is the fixed set. `props` changes the furniture:
 *
 *   { hide: ['rug'], add: [{ type: 'plant', at: [3, -3.6], turn: 0.5, color: '#4D96FF' }] }
 *
 * and a list alone is what to add. PROP_TYPES has every type. Other settings of an added
 * prop, like `y` or `w`, go to the prop itself.
 */
export function createEnvironment() {
  const object = new THREE.Group();
  object.name = 'environment';
  const set = new THREE.Group(); // Turns and moves under vehicles.
  object.add(set);

  // With the scene's own two, these are all the lights there are.
  const lamps = [0, 1].map(() => {
    const light = new THREE.PointLight('#000000', Math.PI, 11, 0);
    set.add(light);
    return light;
  });
  const content = new THREE.Group();
  const reflection = createFloorReflection();
  set.add(content, reflection);

  // In front of everything, so it takes no light and no depth.
  const foreground = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false, side: THREE.DoubleSide }),
  );
  foreground.layers.set(1); // Mirrors only see layer 0.
  foreground.renderOrder = 100;
  foreground.visible = false;
  foreground.frustumCulled = false;
  object.add(foreground);

  const room = { value: new THREE.Vector3() }; // Where its corners are. Zero outdoors.
  const materials = createMaterials(room);
  const skyMaterials = createMaterials(room, { fog: false });
  const domeMaterial = new THREE.MeshBasicMaterial({
    vertexColors: true, side: THREE.BackSide, fog: false, toneMapped: false, depthWrite: false,
  });

  // For writing at the desks: a pen that goes into his hand, and a sheet of paper.
  const pen = new THREE.Group();
  const penKit = new Kit();
  penKit.cyl([0.018, 0.018, 0.34], [0, -0.11, 0], '#4D96FF', { sides: 10 });
  penKit.cyl([0.018, 0.003, 0.05], [0, -0.16, 0], DARK, { sides: 10 });
  pen.add(penKit.bake(materials));
  const paperKit = new Kit();
  paperKit.box([0.42, 0.01, 0.52], [0, 0, 0], '#FFFFFF', { r: 0, layer: 'wall' });
  const paper = paperKit.bake(materials);
  pen.visible = false;
  paper.visible = false;
  object.add(paper);

  let settings = { location: OPEN_FIELD, seed: DEFAULT_SEED, wallColor: null, timeOfDay: 'day', props: null, design: {} };
  let driving = false; // A vehicle is on the road, which takes the city street.
  let built = null; // What the set was built from.
  let shown = settings;
  let look = null;
  let door = null;
  let seat = null;
  let bed = null;
  let nearby = null; // What would hide a vehicle.
  let blinking = [];
  let doorHeld = false;
  let planted = false; // Whether leaves may peek into the picture.

  function clear() {
    content.traverse(({ geometry }) => geometry?.dispose());
    content.clear();
    door = null;
    seat = null;
    bed = null;
    nearby = null;
    blinking = [];
  }

  function lookOf(kind, time, { ground, indoor, backdrop }) {
    const { shade, sun, skin } = LIGHTING[kind][time];
    return {
      ambient: new THREE.Color().setRGB(...shade), sun: new THREE.Color().setRGB(...sun), skin,
      ground, backdrop, indoor,
      fog: indoor ? [14, 90] : [24, 150], // Hazier the further away.
      sunAt: indoor ? SUN.indoor : SUN.outdoor,
      shadow: indoor ? SHADOWS.indoor : SHADOWS.outdoor,
    };
  }
  /** The open field: the look without a set, null where the scene keeps its own. */
  const fieldLook = (time) => ({
    ...lookOf('field', time, { ground: FIELD[time].ground, backdrop: FIELD[time].sky, indoor: false }),
    fog: null, sunAt: null, shadow: null,
  });

  const listOf = (props) => {
    const list = Array.isArray(props) ? { add: props } : props ?? {};
    return {
      hide: list.hide ?? [],
      add: (list.add ?? []).map((item) => (typeof item === 'string' ? { type: item } : item)),
    };
  };

  function check({ location, timeOfDay, props }) {
    if (location !== OPEN_FIELD && !Object.hasOwn(LOCATIONS, location)) {
      throw new Error(`Unknown location "${location}". Use one of: ${[OPEN_FIELD, ...Object.keys(LOCATIONS)].join(', ')}.`);
    }
    if (!Object.hasOwn(TIMES_OF_DAY, timeOfDay)) {
      throw new Error(`Unknown time of day "${timeOfDay}". Use one of: ${Object.keys(TIMES_OF_DAY).join(', ')}.`);
    }
    const { hide, add } = listOf(props);
    for (const type of [...hide, ...add.map((item) => item.type)]) {
      if (!Object.hasOwn(PROPS, type)) throw new Error(`Unknown prop "${type}". Use one of: ${PROP_TYPES.join(', ')}.`);
    }
  }

  function build(options = {}) {
    const given = Object.fromEntries(Object.entries(options).filter(([, value]) => value !== undefined));
    const moved = given.location !== undefined && given.location !== settings.location;
    const next = { ...settings, ...(moved && { wallColor: null, props: null, design: settings.design && {} }), ...given };
    next.seed = String(next.seed);
    next.timeOfDay = String(next.timeOfDay).toLowerCase();
    check(next);
    settings = next;
    if (moved) doorHeld = false;
    return refresh();
  }

  /** Builds what has to show now, unless it is there already. */
  function refresh() {
    const away = driving && settings.location !== VEHICLE_LOCATION;
    shown = away ? { ...settings, location: VEHICLE_LOCATION, wallColor: null, props: null, design: settings.design && {} } : settings;
    const key = JSON.stringify(shown);
    if (key !== built) {
      clear();
      construct(shown);
      built = key;
    }
    rest();
    unframe();
    return env;
  }

  function construct({ location, seed, timeOfDay: time, wallColor, props, design: spec }) {
    if (location === OPEN_FIELD) {
      room.value.set(0, 0, 0);
      look = fieldLook(time);
      object.visible = false;
      return;
    }
    const { hide, add } = listOf(props);
    const { kind, ground, far, lamps: places = ROOM_LAMPS, build: furnish, mirrors = false } = LOCATIONS[location];
    const design = designOf(location, seed, spec && wallColor ? { ...spec, wallColor } : spec, designFacts(location));
    const swapped = Boolean(mirrors && design?.mirrored);
    // Lamps move to the other side along with what stands under them.
    const spots = places.map(([x, y, z]) => [swapped || (!far && design?.mirrored && Math.abs(x) > 3.9 && z > -4) ? -x : x, y, z]);
    const height = design?.small ? LOW_CEILING : ROOM.height;
    // Every part has dice of its own, so an override or another time of day changes
    // nothing else.
    const diceFor = (part) => createDice(`${seed}|${location}|${part}`, `${location}|${part}`);
    const p = paletteOf(location, wallColor, design);
    const sky = SKIES[time];
    if (far) room.value.set(0, 0, 0);
    else room.value.set(ROOM.right, ROOM.back, height);
    const k = new Kit();
    const front = new Kit(); // Between a vehicle and its camera.
    const blink = [new Kit(), new Kit()];
    const counts = {};
    const put = (type, x, z, turn, { y = 0, kit = k, added = false, ...details }) => {
      counts[type] = (counts[type] ?? 0) + 1;
      const dice = diceFor(`${type} ${counts[type]}`);
      const own = dice.colors.pick(p.accents);
      // Props with a color of their own keep it unless they get another.
      const color = details.color ?? (OWN_COLOR.has(type) ? undefined : own);
      if (!added && hide.includes(type)) return;
      if (design && !added) {
        if (type === 'tree') {
          const grown = design.dice(`tree ${counts[type]}`);
          if (details.kind) details.kind = design.trees[details.kind] ?? details.kind;
          details.size = (details.size ?? 1) * grown.range(0.84, 1.12);
          x += grown.range(-0.5, 0.5);
        }
        // Under a low ceiling lamps hang lower, and what was up there has to go.
        if (design.small && y > 4.9) {
          if (!['pendant_lamp', 'shop_lamp', 'sign', 'exit_sign'].includes(type)) return;
          if (type.endsWith('lamp')) y = 4.7;
        }
      }
      kit.at(x, y, z, turn, () => PROPS[type]({ k: kit, p, dice, time, sky, blink, y, ...details, color }));
    };
    let flipped = false; // Whether left and right are swapped just now.
    const mirrored = (build) => {
      flipped = true;
      const kits = [k, front, ...blink];
      kits.reduce((inner, kit) => () => kit.mirrored(inner), build)();
      flipped = false;
    };
    const c = {
      k, front, p, time, sky, diceFor, dice: diceFor('layout'), design, height,
      /** What stands at the sides of a room, which a design may swap. */
      sides: (build) => (design?.mirrored ? mirrored(build) : build()),
      place: (type, x, z, turn = 0, details = {}) => put(type, x, z, turn, details),
      setDoor(spec) {
        door = { ...buildDoor(c, materials, spec), x: spec.x ?? ROOM.door, y: spec.y ?? 0 };
      },
      /** `x` and `z` are the middle of the seat's front edge. */
      setSeat(x, z, rotationY, { y = 0, desk = false, reach } = {}) {
        seat = { position: new THREE.Vector3(flipped ? -x : x, SEAT + y, z), rotationY: flipped ? -rotationY : rotationY, desk, reach };
      },
      /** `x` and `z` are the middle of the bed, whose head is at -x. */
      setBed(x, z) {
        bed = { position: new THREE.Vector3(x - 0.72, SEAT, z), rotationY: Math.PI / 2 };
      },
    };
    const extras = design ? (EXTRAS[location] ?? []).filter((_, i) => design.dice(`extra ${i}`).chance(0.5)) : [];
    const furnishAll = () => {
      furnish(c);
      for (const [type, ...at] of extras) c.place(type, ...at);
    };
    if (swapped) mirrored(furnishAll);
    else furnishAll();
    if (far) buildSurroundings(c, far);
    add.forEach(({ type, at: [x, z] = [3.2, -3.6], turn = 0, ...details }) => put(type, x, z, turn, { ...details, added: true }));

    nearby = front.bake(materials);
    blinking = blink.map((kit) => kit.bake(materials));
    content.add(k.bake(materials), nearby, ...blinking);
    if (door) content.add(door.object);
    if (far) {
      const { kit, dome } = buildSky(diceFor('sky'), diceFor('night sky'), time, far);
      const mesh = new THREE.Mesh(dome, domeMaterial);
      mesh.renderOrder = -1;
      content.add(mesh, kit.bake(skyMaterials));
    }

    const strength = LIGHTING[kind][time].lamp;
    lamps.forEach((light, i) => {
      light.position.set(...spots[i]);
      light.color.setRGB(...LAMP_COLOR.map((value) => value * strength));
    });
    look = lookOf(kind, time, {
      indoor: !far,
      ground: ground ?? p.floor,
      backdrop: far ? sky.low : lighter(p.wall, 0.55),
    });
    reflection.visible = !far;
    reflection.material.uniforms.strength.value = LOCATIONS[location].gloss ?? 0.2;
    foreground.material.map?.dispose();
    planted = Object.hasOwn(FOREGROUND, location);
    if (planted) foreground.material.map = foregroundTexture(FOREGROUND[location]);
    foreground.material.color.copy(look.ambient).add(look.sun);
    object.visible = true;
  }

  /** The set in its normal place, around the characters. */
  function unframe() {
    set.position.set(0, 0, 0);
    set.rotation.y = 0;
    if (nearby) nearby.visible = true;
  }

  /** Puts away what only an action uses, and the door where it was left. */
  function rest() {
    pen.visible = false;
    paper.visible = false;
    if (!door) return;
    door.pivot.rotation.y = doorHeld ? DOOR.open : 0;
    door.handle.position.y = DOOR_ACTION.handleY * RIG.scale;
    door.handle.rotation.z = 0;
  }

  const env = {
    object,
    build,
    unframe,
    /** Lets the floor, which belongs to the scene, look painted like the set on it. */
    paintFloor: (material) => paintGround(material, room.value, shown.location !== OPEN_FIELD),

    get location() { return settings.location; },
    get seed() { return settings.seed; },
    get timeOfDay() { return settings.timeOfDay; },

    /** Whether the characters are in a set rather than the open field. */
    get active() { return shown.location !== OPEN_FIELD; },

    /** Takes vehicles to the city street, and everybody back to the chosen location. */
    setDriving(value) {
      driving = Boolean(value);
      return refresh();
    },

    /** Where the characters stand: the open middle of the stage. */
    get characterAnchor() {
      if (!env.active) return { x: 0, y: 0, z: 0 };
      return { ...CHARACTER_SPOT, y: LOCATIONS[shown.location].lift ?? 0 };
    },
    /** On the sidewalk of city_street, null elsewhere. */
    get sidewalkAnchor() { return shown.location === VEHICLE_LOCATION ? env.characterAnchor : null; },
    /** In front of the door, for open_door. Null where there is none. */
    get doorAnchor() {
      if (!door) return null;
      return { position: new THREE.Vector3(door.x - DOOR.width / 2 + 1.8, door.y, ROOM.back + 1.5), rotationY: Math.PI };
    },
    /** The middle of a seat's front edge: { position, rotationY, desk }. Null without one. */
    get seatAnchor() { return seat; },
    /** On top of a mattress, with the feet towards `rotationY`. Null without one. */
    get bedAnchor() { return bed; },

    /** Framing for this location at an aspect ratio: { fov, zoom, y, above }. */
    defaultCameraPose(aspect) {
      const { fov, tallFov, ...pose } = { ...CAMERA_POSE, ...LOCATIONS[shown.location]?.camera };
      return { ...pose, fov: lerp(tallFov, fov, THREE.MathUtils.smoothstep(aspect, 0.5625, 1.4)) };
    },

    /** Whether there is a door for open_door. */
    get hasDoor() { return Boolean(door); },

    /** Keeps the door open, or closed. It lasts until the location changes. */
    setDoorOpen(isOpen) {
      doorHeld = Boolean(isOpen);
      rest();
    },

    /** Swings the door for this frame, from 0 (closed) to 1 (open). Call it after update(). */
    swingDoor(amount) {
      if (door) door.pivot.rotation.y = DOOR.open * clamp(amount, 0, 1);
    },

    /** Hides what stands between the camera and the street, for shots of the traffic. */
    showNearby(visible) {
      if (nearby) nearby.visible = visible;
    },

    /**
     * Puts a blurred piece of the set into a bottom corner of the picture, left (-1) or
     * right (1), or takes it away (0). It reaches `room` of the picture's width into it. Call it once the camera stands where it films from.
     */
    frameForeground(camera, side, room = 0.16) {
      foreground.visible = Boolean(side) && env.active && planted;
      if (!foreground.visible) return;
      camera.layers.enable(1);
      const depth = 1;
      const high = 2 * depth * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      const wide = high * camera.aspect;
      const size = Math.min(high * 0.62, wide * 0.5);
      foreground.scale.set(size * side, size, 1);
      foreground.position.set(side * (wide * (0.5 - room) + size * 0.42), -high / 2 + size * 0.3, -depth).applyMatrix4(camera.matrixWorld);
      foreground.quaternion.copy(camera.quaternion);
    },

    /** Colors of the lights, the sky and the ground. The scene applies them. */
    get look() { return look; },

    /** Call this first in every frame, before the others here. */
    update(time) {
      rest();
      blinking.forEach((group, i) => {
        group.visible = Math.floor(time / 0.5) % 2 === i;
      });
    },

    /** Turns the street so that a vehicle at the origin, turned by `yaw`, drives in its lane. */
    frameVehicle({ yaw }) {
      const turn = Math.PI / 2 + yaw;
      set.rotation.y = turn;
      set.position.set(-STREET.lane * Math.sin(turn), 0, -STREET.lane * Math.cos(turn));
      nearby.visible = false;
    },

    /**
     * Poses a hero `time` seconds into open_door at the set's own door, and swings it with
     * him from 0 to 85 degrees. Returns where he is, and the `orbit` of a camera that sees
     * both.
     */
    useDoor(hero, time) {
      const { x, z, handleX, handleY, handleZ, leverTurn, pushed, angle, pressed } = DOOR_ACTION;
      const tall = RIG.scale * hero.height;
      const wide = tall * hero.width;
      // He stands where his hand meets the lever.
      const stand = new THREE.Vector3(
        -DOOR.handle - (x - handleX) * wide,
        0,
        -DOOR.grip - (z - handleZ) * tall,
      ).applyAxisAngle(UP, Math.PI).add(door.object.position);
      hero.setAction('open_door', time, { turn: Math.PI, x: stand.x });
      hero.object.position.y += stand.y;
      hero.object.position.z = stand.z;

      // His hand takes it the first bit of the way, and then it swings on by itself.
      const reach = (at) => Math.asin(Math.min(1, (Math.sin(pushed(at)) * (handleX - 0.1) * tall) / DOOR.handle));
      const last = 10;
      const swung = (angle(time) - pushed(time)) / (angle(last) - pushed(last));
      const push = reach(time);
      door.pivot.rotation.y = push + (DOOR.open - push) * swung;
      door.handle.position.y = handleY * tall;
      door.handle.rotation.z = leverTurn * pressed(time);
      return { position: stand, orbit: 0.7 };
    },

    /** Poses a hero for sit, stand or write on the set's own seat. Returns where he is. */
    useSeat(hero, name, time) {
      const tall = RIG.scale * hero.height;
      const { position: edge, rotationY: turn, reach = 0 } = seat; // `reach` is for a desk further away.
      const base = edge.y - SEAT;
      const forward = new THREE.Vector3(Math.sin(turn), 0, Math.cos(turn));
      const root = edge.clone().addScaledVector(forward, 0.2).setY(base);
      const pose = { turn, x: root.x };
      if (name === 'write') {
        // The desk is higher above the seat than in the action's own props.
        const lean = 0.2;
        const raise = (TABLE - SEAT) / tall - 0.41;
        const stoop = 0.5; // How far his shoulders are bent over the desk.
        const further = reach / tall;
        const { leftY, leftZ, rightY, rightZ } = actionPose(name, time);
        Object.assign(pose, {
          leftY: leftY + raise * Math.cos(lean) + further * Math.sin(stoop), leftZ: leftZ - raise * Math.sin(lean) + further * Math.cos(stoop),
          rightY: rightY + raise * Math.cos(lean) + further * Math.sin(stoop), rightZ: rightZ - raise * Math.sin(lean) + further * Math.cos(stoop),
        });
      }
      hero.setAction(name, time, pose);
      // His feet only leave the floor once he sits.
      const seated = { sit: progress(time, 0.5, 1.4), stand: 1 - progress(time, 0.4, 1.4) }[name] ?? 1;
      hero.object.position.y += base + (SEAT - 0.42 * tall) * seated;
      hero.object.position.z = root.z;
      if (name === 'write') {
        holdPen(hero, (TABLE + base - hero.object.position.y) / tall);
        paper.visible = true;
        paper.position.copy(root).addScaledVector(forward, 0.5 + reach).setY(TABLE + base);
        paper.rotation.y = turn;
      }
      // Seats that face the side are seen from there.
      const orbit = Math.abs(turn) > 1 ? turn * 0.62 : turn * 0.3;
      return { position: root.clone().setY(base + 0.3), orbit };
    },

    /** Poses a hero for sleep or stretch on top of the set's own bed. Returns where he is. */
    useBed(hero, name, time) {
      const { position, rotationY } = bed;
      const asleep = name === 'sleep';
      // Everybody's head lands on the pillow, whatever their height.
      const x = asleep ? position.x - 1.28 * (1 - hero.height) : position.x + 0.5;
      hero.setAction(name, time, { turn: asleep ? rotationY : 0.15, x });
      const lift = asleep ? SEAT - 0.42 * RIG.scale * hero.height : SEAT;
      hero.object.position.y += lift;
      hero.object.position.z = position.z;
      return { position: new THREE.Vector3(x, lift, position.z), orbit: 0 };
    },
  };

  /** The pen leans back over his hand, with its nib on a desk `deskY` above his root. */
  function holdPen(hero, deskY) {
    const nib = 0.16;
    const lean = new THREE.Vector3(-0.3, 0.8, -0.4).normalize();
    const grip = hero.rightHandGrip;
    grip.add(pen);
    grip.parent.updateMatrix();
    const above = grip.position.clone().applyMatrix4(grip.parent.matrix).y - deskY - 0.014;
    const axis = lean.clone().applyQuaternion(grip.parent.quaternion.clone().invert());
    pen.position.copy(axis).multiplyScalar(nib - above / lean.y);
    pen.quaternion.setFromUnitVectors(UP, axis);
    pen.visible = true;
  }

  return build();
}
