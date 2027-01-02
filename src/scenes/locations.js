import * as THREE from 'three';
import {
  BIRCH, COLORS, DARK, DOOR, GOLD, HORIZON, LAMPLIGHT, METAL, OAK, ROOM, SEAT_DEPTH, STEEL, TABLE, TABLE_DEPTH, TALL, WALNUT, darker, lerp, mix, scatter, wallTint,
} from './kit.js';
import { PROPS, signSize } from './props.js';
import {
  ROOFS, STREET, buildRoom, coverWall, house, lawn, shopHouse, stones, street,
} from './rooms.js';

/* --------------------------------- Locations ------------------------------ */

const BACK = ROOM.back;
export const ROOM_LAMPS = [[-2.5, 5.2, -3], [3.5, 5.2, -3]];
const YARD_LAMPS = [[-5, 6, -4], [5, 6, -4]];
/** From the middle of a desk to the front of the seat behind it, and to the middle of its chair. */
const DESK_SEAT = -(TABLE_DEPTH / 2 + 0.3);
const DESK_CHAIR = DESK_SEAT - SEAT_DEPTH / 2;
const QUARTER = Math.PI / 2;
const { red, orange, yellow, green, teal, blue, navy, purple, pink } = COLORS;

/** A desk whose user faces the camera, with a chair, moved `tuck` closer to the camera. */
function workplace({ place, setSeat }, type, x, z, { chair = 'chair', color, tuck = 0, ...details } = {}) {
  place(type, x, z, 0, details);
  place(chair, x, z + DESK_CHAIR + tuck, 0, { color });
  setSeat(x, z + DESK_SEAT, 0, { desk: true });
}
/** A chair that somebody can sit on, turned by `turn`. */
function chairSeat({ place, setSeat }, type, x, z, turn, details) {
  place(type, x, z, turn, details);
  setSeat(x + Math.sin(turn) * (SEAT_DEPTH / 2), z + Math.cos(turn) * (SEAT_DEPTH / 2), turn);
}
/** A bench with its back at x, z. */
function benchSeat({ place, setSeat }, x, z, details = {}) {
  place('bench', x, z, 0, details);
  setSeat(x, z + 1.15, 0, { y: details.y ?? 0 });
}
/** Houses in a row along x at `z`, in the middle of their depth. */
function houses(c, z, list) {
  for (const [x, details] of list) c.k.at(x, 0, z, 0, () => house(c, details));
}

/**
 * `kind` picks the lights. `palette` has the colors, the same in every shot, part and episode:
 * a seed never changes them, only a story's own `wallColor` does. Its `accents` are a to e.
 * Walls are never near white, as the characters' white heads have to stand out. Outdoor
 * locations have `far`, what is on the horizon, and the color of the `ground`. `lamps` are
 * where up to two warm lights hang, `camera` changes the default camera pose, `road` is where
 * vehicles drive, and `entrance` a door that is not the usual one. Everything stays clear of
 * the characters: see the top of environments.js.
 */
export const LOCATIONS = {
  /* ---- Home ---- */
  living_room: {
    label: 'Living room', kind: 'cozy', gloss: 0.14, lamps: [[4.5, 4.2, -5.2], [-2.8, 4.5, -3]],
    palette: { wall: '#E9B562', floor: '#B9763C', wood: WALNUT, accents: [teal, red, yellow, blue, green] },
    build(c) {
      const { p, place, setSeat } = c;
      buildRoom(c, { upper: 'diamonds', lower: 'planks', lowerColor: '#A9662F', rail: 2, accent: '#F3CC86', windows: [{ x: 5.9, y: 2.9, w: 2, h: 2.5, curtains: p.b }], door: { color: '#2F7F78' } });
      place('fireplace', 2.55, BACK);
      place('sofa', -1.35, BACK, 0, { w: 3.6, color: p.a });
      setSeat(-1.35, BACK + SEAT_DEPTH, 0);
      place('picture', -2.1, BACK, 0, { y: 3.4, w: 1.5, h: 1.2, color: p.d });
      place('picture', -0.35, BACK, 0, { y: 3.6, w: 0.9, h: 0.9, color: p.c });
      place('rug', 0.4, -2.9, 0, { color: p.b, w: 6.6, d: 3.6 });
      place('floor_lamp', 5, BACK + 0.8, 0, { color: p.c });
      place('radiator', 6.4, BACK, 0, { w: 1.6 });
      place('bookshelf', 7.5, -3.4, -QUARTER, { w: 2.2 });
      place('sofa', -7.4, -2.6, QUARTER, { w: 2.4, color: p.b });
      place('plant', -6.9, -5.9, 0, { color: p.d });
    },
  },
  kitchen: {
    label: 'Kitchen', kind: 'cozy', lamps: [[4.3, 4.4, -0.9], [0.5, 5, -3.8]],
    palette: { wall: '#F2CF77', floor: '#E6D3AE', wood: BIRCH, accents: ['#3E8F7A', orange, red, blue, yellow] },
    build(c) {
      const { p, place, setSeat } = c;
      buildRoom(c, { floor: 'checker', floorAccent: '#B9573A', upper: 'leaves', accent: '#8FB04A', lower: 'metro', lowerColor: '#2F8A70', rail: 3.1, windows: [{ x: 0.9, y: 3.3, w: 1.7, h: 2, curtains: p.c }], door: { color: '#4FA08E' } });
      place('fridge', -2.75, BACK, 0, { color: '#E0483A' });
      place('counter', -1.05, BACK, 0, { color: p.a, drawers: true });
      place('kitchen_sink', 0.9, BACK, 0, { color: p.a });
      place('counter', 2.85, BACK, 0, { color: p.a });
      place('stove', 4.5, BACK);
      place('counter', 6.45, BACK, 0, { color: p.a, w: 2.1 });
      place('range_hood', 4.5, BACK, 0, { y: 4.1 });
      place('upper_cabinet', -1.05, BACK, 0, { y: 3.9, color: p.a });
      place('upper_cabinet', 6.5, BACK, 0, { y: 3.9, color: p.a, w: 1.9 });
      place('hanging_utensils', 2.9, BACK, 0, { y: 3.5 });
      place('toaster', -1, BACK + 1, 0.15, { y: TABLE, color: p.c });
      place('coffee_maker', 6.3, BACK + 1, 0, { y: TABLE });
      place('dining_table', 5.1, -1.1, 0, { w: 3, round: true });
      for (const x of [-0.85, 0.85]) place('chair', 5.1 + x, -1.5 + DESK_CHAIR, 0, { color: p.b });
      setSeat(5.1 + 0.85, -1.5 + DESK_SEAT, 0, { desk: true, reach: 0.3 });
      place('pendant_lamp', 5.1, -1.2, 0, { y: 5.1, color: p.c });
      place('plant', -6.6, -2.4, 0, { color: p.b });
    },
  },
  dining_room: {
    label: 'Dining room', kind: 'cozy', gloss: 0.22, lamps: [[2.2, 4.6, -4], [-4.5, 4.5, -2]],
    palette: { wall: '#3F7F6E', floor: '#A8642F', wood: WALNUT, accents: [yellow, red, orange, blue, green] },
    build(c) {
      const { k, p, place, setSeat } = c;
      buildRoom(c, { floor: 'herringbone', upper: 'stripes', accent: '#4B8D7B', lower: 'panels', lowerColor: '#F0DDB4', rail: 2.3, windows: [{ x: 2.2, y: 2.9, w: 2.6, h: 2.7, curtains: p.a }], door: { color: '#8A5330' } });
      place('rug', 2, -4, 0, { color: p.b, w: 6.6, d: 3.4 });
      place('dining_table', 2, -3.6, 0, { w: 4.6 });
      for (const x of [-1.5, 0, 1.5]) place('chair', 2 + x, -3.6 + DESK_CHAIR + 0.2, 0, { color: p.b });
      setSeat(2, -3.6 + DESK_SEAT, 0, { desk: true });
      for (const x of [-1, 1]) k.at(2 + x * 0.75, TABLE, -3.7, 0, () => { k.cyl([0.12, 0.2, 0.3], [0, 0, 0], GOLD); k.cyl([0.06, 0.06, 0.5], [0, 0.3, 0], '#F7F1E0'); k.ball([0.06, 0.13, 0.06], [0, 0.9, 0], '#FFC34A', { layer: 'glow' }); });
      place('pendant_lamp', 2, -3.7, 0, { y: 4.9, color: p.a });
      place('dresser', 5.9, BACK, 0, { w: 2.6, color: p.wood });
      place('picture', 5.9, BACK, 0, { y: 3.5, w: 2, h: 1.5, color: p.d });
      place('clock', -1.3, BACK, 0, { y: 4.3 });
      place('dresser', -1.9, BACK, 0, { w: 2, color: p.wood });
      place('plant', -6.8, -2.6, 0, { color: p.c });
    },
  },
  bedroom: {
    label: 'Bedroom', kind: 'cozy', gloss: 0.12, lamps: [[-2.6, 3, -6], [4, 4, -3]],
    palette: { wall: '#4F7FC0', floor: '#B87B45', wood: '#A9662F', accents: [navy, orange, yellow, red, teal] },
    build(c) {
      const { p, place, setBed } = c;
      buildRoom(c, { upper: 'dots', accent: '#8FB4E4', lower: 'plain', lowerColor: '#2F5496', rail: 2.3, windows: [{ x: 2.9, y: 3, w: 2.1, h: 2.3, curtains: p.b }], door: { color: '#E9D3A8' } });
      place('nightstand', -2.9, BACK);
      place('bed', 0.5, BACK, 0, { color: p.a });
      setBed(0.5, BACK + 1.6);
      place('picture', -1.6, BACK, 0, { y: 3.5, w: 1.8, h: 1.3, color: p.c });
      place('wardrobe', 5.8, BACK, 0, { color: p.wood });
      workplace(c, 'study_desk', 5.3, -1.6, { color: p.b, tuck: 0.55, w: 3.4 });
      place('rug', -0.2, -1.9, 0, { color: p.d, w: 5, d: 3, round: true });
      place('bookshelf', -7.5, -2.8, QUARTER, { w: 2.2 });
    },
  },
  kids_room: {
    label: 'Kids\' room', kind: 'cozy', gloss: 0.1, lamps: [[-2.6, 3, -6], [4, 4, -3]],
    palette: { wall: '#7CC3D9', floor: '#D69A58', wood: BIRCH, accents: [red, yellow, green, blue, pink] },
    build(c) {
      const { p, place, setBed, setSeat } = c;
      buildRoom(c, { upper: 'stars', accent: '#F7E08A', lower: 'planks', lowerColor: '#F3E3BE', rail: 1.9, windows: [{ x: -1.9, y: 2.9, w: 1.9, h: 2.2, curtains: p.b }], door: { color: p.a } });
      place('bed', 2.2, BACK, 0, { color: p.a });
      setBed(2.2, BACK + 1.6);
      place('space_poster', 1.4, BACK, 0, { y: 3.1 });
      place('sign', 4, BACK, 0, { y: 4, words: 'PLAY', color: p.e, size: 0.085 });
      place('toy_shelf', 6.3, BACK, 0, { w: 2.2, color: p.b });
      place('toy_box', -5.6, -2.5, 0.35, { color: p.d });
      place('rug', 0, -1.9, 0, { color: p.d, w: 5.6, d: 3.6, round: true });
      place('bunting', -3.4, BACK + 0.2, 0, { y: 6.9, w: 10.6, sag: 0.8 });
      place('coffee_table', 5.6, -1.4, 0, { w: 2.2, color: p.c });
      place('stool', 5.6, -2.9, 0, { color: p.a });
      setSeat(5.6, -2.55, 0);
    },
  },
  bathroom: {
    label: 'Bathroom', kind: 'crisp', gloss: 0.3,
    palette: { wall: '#7FC4B4', floor: '#F0E3CB', wood: BIRCH, accents: [orange, red, blue, yellow, green] },
    build(c) {
      const { k, p, place, setSeat } = c;
      buildRoom(c, { floor: 'checker', floorAccent: '#3F9C93', upper: 'plain', lower: 'tiles', lowerColor: '#2F9C90', rail: 3.4, windows: [{ x: 5.3, y: 3.8, w: 1.7, h: 1.6 }], door: { color: '#F3E3BE' } });
      place('washstand', -1.9, BACK, 0, { color: p.a });
      place('toilet', 0.95, BACK);
      setSeat(0.95, BACK + 1.65, 0);
      place('bathtub', 5, BACK);
      k.rod([2.6, 6, BACK + 2.1], [7.4, 6, BACK + 2.1], 0.05, GOLD);
      for (let i = 0; i < 5; i += 1) k.cyl([0.15, 0.18, 5.4], [2.75 + i * 0.27, 0.5, BACK + 2.1 + (i % 2) * 0.08], i % 2 ? '#F7F1E0' : p.b, { sides: 10 });
      place('towel', 2.05, BACK, 0, { y: 2.6, color: p.d });
      place('rug', 1.2, -3.2, 0, { color: p.c, w: 3.4, d: 2, round: true });
      place('trash_can', -3.45, BACK + 0.7, 0, { color: p.d });
      place('plant', 6.8, -3, 0, { color: p.a });
      place('dresser', -7.5, -2.8, QUARTER, { w: 2.2, color: '#F3E3BE' });
    },
  },
  garage: {
    label: 'Garage', kind: 'workshop', gloss: 0.1, lamps: [[-0.7, 5, -3.6], [4.6, 5, -3.4]],
    palette: { wall: '#C4633F', floor: '#A7A3A0', wood: OAK, accents: [red, blue, yellow, green, orange] },
    build(c) {
      const { k, p, place } = c;
      buildRoom(c, { floor: 'slabs', upper: 'brick', lower: 'plain', lowerColor: '#4A6282', rail: 1.8, trim: '#D8C7A4', beams: true, door: { color: p.b }, opening: [2.1, 7.1, TALL] });
      place('workbench', -0.9, BACK, 0, { w: 3.8 });
      place('tool_rack', -0.9, BACK, 0, { y: 2.9, w: 3.6 });
      place('garage_door', 4.6, BACK, 0, { w: 5, color: '#E7D3A4' });
      place('tire_stack', 2.8, BACK + 1.5);
      place('barrel', 6.6, BACK + 1.2, 0, { color: p.b });
      place('tool_chest', 6, -3, -0.9);
      place('crates', -5.9, -2, 0.2);
      place('shop_lamp', -0.9, -4.4, 0, { y: 5.4 });
      place('shop_lamp', 4.6, -3.4, 0, { y: 5.4 });
      k.disc(0.8, [3.6, -2.6], '#6F6B76', 2, 0.55);
      k.disc(0.3, [2.7, -2], '#6F6B76', 2, 0.6);
    },
  },
  front_yard: {
    label: 'Front yard', kind: 'sunny', far: 'village', ground: '#63B83C', entrance: { x: -2.9, y: 0.3 },
    lamps: [[-2.6, 5, -5], [4.6, 4.5, -4.5]], camera: { zoom: 1.14, y: 1.95 },
    palette: { wall: '#C4633F', floor: OAK, wood: OAK, accents: ['#2F7F78', yellow, red, blue, green] },
    build(c) {
      const { k, p, place, setDoor, time } = c;
      const door = -2.9;
      const step = 0.3;
      const from = door - DOOR.width / 2 - ROOM.left;
      const windows = [[1.9, 2.9, 1.8, 2.2], [5.2, 2.9, 1.8, 2.2]];
      k.at(ROOM.left, 0, BACK, 0, () => k.wall(15, 7.4, p.wall, { door: [from, from + DOOR.width, DOOR.height + step] }));
      k.at(0, 0, BACK, 0, () => {
        coverWall(k, { w: [-7.5, 7.5], h: [0, 7.4], style: 'brick', color: p.wall, holes: [[door - DOOR.width / 2, door + DOOR.width / 2, -1, DOOR.height + step]] });
        for (const x of [-7.4, 7.4]) for (let y = 0, i = 0; y < 7.2; y += 0.6, i += 1) k.box([i % 2 ? 0.5 : 0.8, 0.55, 0.12], [x - Math.sign(x) * (i % 2 ? 0.1 : 0.25), y, 0.05], '#EFE3C9', { layer: 'wall', r: 0.02 });
        k.box([15.2, 0.6, 0.2], [0, 0, 0.05], '#CFC4B2', { layer: 'wall', r: 0.02 });
      });
      k.box([0.4, 7.4, 6], [-7.35, 0, BACK - 3.2], darker(p.wall, 0.2), { r: 0 });
      k.box([0.4, 7.4, 6], [7.35, 0, BACK - 3.2], darker(p.wall, 0.2), { r: 0 });
      // The roof with rows of tiles, its gutter and the downspout.
      for (let i = 0; i < 7; i += 1) k.box([16.6, 0.16, 1], [0, 7.5 + i * 0.52, BACK + 1 - i * 0.82], i % 2 ? '#D9633F' : '#CC5734', { layer: 'wall', r: 0.05, tilt: [0.56, 0, 0] });
      k.rod([-8.3, 7.4, BACK + 1.45], [8.3, 7.4, BACK + 1.45], 0.15, '#F7F1E0');
      k.rod([6.6, 7.4, BACK + 1.4], [6.6, 6.7, BACK + 0.2], 0.09, '#F7F1E0');
      k.rod([6.6, 6.7, BACK + 0.2], [6.6, 0.2, BACK + 0.2], 0.09, '#F7F1E0');
      // Stone steps, and a little roof over the door.
      k.box([4.4, step, 2.6], [door + 0.4, 0, BACK + 1.3], '#D9CDB6', { layer: 'floor', r: 0.03 });
      k.box([3.2, step / 2, 0.6], [door, 0, BACK + 2.9], '#E6DCC8', { layer: 'floor', r: 0.03 });
      k.gable([3.6, 1.1, 2], [door, 5.7, BACK + 0.6], '#D9633F');
      for (const side of [-1, 1]) k.rod([door + side * 1.6, 5.7, BACK + 1.4], [door + side * 1.6, 4.9, BACK + 0.1], 0.09, '#8A5330');
      const on = time !== 'day';
      k.box([0.34, 0.5, 0.3], [door + 1.75, 3.7, BACK + 0.3], on ? LAMPLIGHT : '#F6EBC8', { layer: on ? 'glow' : 'solid' });
      k.cyl([0.05, 0.3, 0.2], [door + 1.75, 4.2, BACK + 0.3], DARK, { sides: 6 });
      if (on) { k.halo(1.6, [door + 1.75, 3.95, BACK + 0.7], LAMPLIGHT, 0.55); k.pool(2.4, [door + 1, BACK + 1.6], LAMPLIGHT, 0.35, step + 0.03); }
      setDoor({ x: door, y: step, color: '#E0483A' });
      for (const [x, y, w, h] of windows) {
        place('window', x, BACK, 0, { y, w, h, outside: true, flowers: true });
        for (const side of [-1, 1]) {
          k.box([0.6, h + 0.3, 0.1], [x + side * (w / 2 + 0.5), y - 0.15, BACK + 0.08], p.a);
          for (let bar = 0; bar < 8; bar += 1) k.box([0.46, 0.07, 0.03], [x + side * (w / 2 + 0.5), y + 0.05 + bar * 0.27, BACK + 0.14], darker(p.a, 0.25), { r: 0, layer: 'wall' });
        }
      }
      stones(c, [door, -3.4], [door + 1.6, 6], { count: 8, size: [2.2, 1] });
      lawn(c, { h: [-4, 0.5], skip: (x, z) => Math.abs(x - door) < 1.9 || (Math.abs(x) < 4.4 && z > -2.6) });
      benchSeat(c, 3.55, BACK + 0.3, { w: 2.2 });
      place('flower_bed', 6.4, BACK + 0.9, 0, { w: 1.8 });
      place('bush', -6.3, BACK + 1);
      place('mailbox', 5.2, -1.4, 0.3, { color: p.d });
      place('picket_fence', -18, -5.6, 0, { w: 10 });
      place('picket_fence', 8, -5.6, 0, { w: 10 });
      place('tree', -10.6, -7.6, 0, { size: 1.3 });
      place('tree', 11.2, -8, 0, { size: 1.25, kind: 'blossom' });
      place('hedge', -12.5, -4.4, 0, { w: 6 });
      place('hedge', 12.5, -4.4, 0, { w: 6 });
      houses(c, -20, [[-17, { w: 8, wall: '#F4D9A0' }], [18, { w: 8, wall: '#EDB88A', roof: ROOFS[2] }]]);
    },
  },
  backyard: {
    label: 'Backyard', kind: 'sunny', far: 'village', ground: '#63B83C', lamps: YARD_LAMPS, camera: { zoom: 1.2, y: 2 },
    palette: { wall: '#F4D9A0', floor: OAK, wood: OAK, accents: [blue, red, yellow, green, orange] },
    build(c) {
      const { k, p, place } = c;
      // A wooden fence with a hedge and roofs behind it.
      for (let x = -20; x < 20; x += 0.62) k.box([0.56, 2.7 + 0.12 * (Math.round(x / 0.62) % 2), 0.12], [x, 0, -9.4], scatter(x, 3) > 0.5 ? '#C98A4B' : '#BD7D40', { r: 0.03 });
      for (const y of [0.6, 2]) k.box([40, 0.16, 0.1], [0, y, -9.28], '#A9662F', { layer: 'wall' });
      place('hedge', -6, -10.6, 0, { w: 24, h: 3.6, d: 1.6 });
      place('hedge', 15, -10.6, 0, { w: 12, h: 3.6, d: 1.6 });
      houses(c, -19, [[-13, { w: 9, h: 6.5, wall: '#F4D9A0', style: 'plain' }], [-1.5, { w: 8, h: 6, wall: '#E9A88E', roof: ROOFS[1], shutters: blue }], [10.5, { w: 9, h: 6.8, wall: '#F7E8C8' }]]);
      place('tree', -7.6, -7.2, 0, { size: 1.25 });
      place('tree', 10.5, -7.4, 0, { size: 1.2, kind: 'blossom' });
      place('clothesline', 0.6, -7.4);
      place('doghouse', 6.3, -6.4, -0.4);
      place('barbecue', 4.6, -4, -0.2);
      place('sandbox', -5.9, -3.3, 0.15);
      chairSeat(c, 'deck_chair', 7.1, -2.8, -0.5, { color: p.a });
      place('flower_bed', -3.2, -8.6, 0, { w: 4 });
      place('bush', 3.6, -8.4);
      lawn(c, { skip: (x, z) => z < -9 || (Math.abs(x + 5.9) < 2.2 && Math.abs(z + 3.3) < 1.8) || (Math.abs(x) < 3.4 && z > -2.6) });
      stones(c, [1.5, -2.4], [-1.5, 4], { count: 6 });
    },
  },

  /* ---- School ---- */
  classroom: {
    label: 'Classroom', kind: 'crisp', gloss: 0.16,
    palette: { wall: '#F0CD7C', floor: '#C98A4B', wood: BIRCH, accents: [red, blue, yellow, green, orange] },
    build(c) {
      const { p, place } = c;
      buildRoom(c, { upper: 'plain', lower: 'planks', lowerColor: '#2F8A74', rail: 2.1, windows: [{ x: 6, y: 2.8, w: 2.1, h: 2.7 }], door: { style: 'school', color: p.b } });
      place('sign', ROOM.door, BACK, 0, { y: 5.15, words: 'ROOM 12', size: 0.05, color: navy });
      place('blackboard', 0.5, BACK, 0, { y: 2.6, w: 5.8 });
      place('clock', 4.4, BACK, 0, { y: 4.9 });
      place('calendar', 4.35, BACK, 0, { y: 3, color: p.a });
      place('radiator', 6, BACK, 0, { w: 2.4 });
      workplace(c, 'teacher_desk', 5, -3.4, { color: p.a, tuck: 0.3 });
      const turn = Math.PI - 0.3;
      for (const [x, z] of [[-6.05, -2.3], [-3.9, -2.4], [-6.05, 1.4]]) place('student_desk', x, z, turn, { color: p.b });
      place('bunting', -3.6, BACK + 0.2, 0, { y: 7, w: 11, sag: 0.5 });
    },
  },
  school_hallway: {
    label: 'School hallway', kind: 'crisp', gloss: 0.28,
    palette: { wall: '#E9C88C', floor: '#CFC8B4', wood: OAK, accents: ['#2F78D0', red, teal, yellow, green] },
    build(c) {
      const { p, place } = c;
      buildRoom(c, { floor: 'terrazzo', upper: 'plain', lower: 'plain', lowerColor: '#3F6A9C', rail: 2.3, door: { style: 'school', color: p.b } });
      place('exit_sign', ROOM.door, BACK, 0, { y: 5.15 });
      place('fire_extinguisher', -3.5, BACK);
      place('lockers', -0.75, BACK, 0, { color: p.a, count: 5 });
      place('bulletin_board', 3, BACK, 0, { y: 2.8, w: 2.3 });
      benchSeat(c, 3, BACK, { w: 2.1, color: p.d });
      place('closed_door', 5.9, BACK, 0, { color: p.b, number: '21' });
      place('sign', 5.9, BACK, 0, { y: 5.2, words: 'MUSIC', size: 0.06, color: navy });
      place('trash_can', -6.4, -2.6, 0, { color: p.c });
      place('lockers', 7.5, -2.4, -QUARTER, { color: p.a, count: 3 });
      place('lockers', -7.5, 0.6, QUARTER, { color: p.a, count: 4 });
    },
  },
  school_cafeteria: {
    label: 'School cafeteria', kind: 'crisp', gloss: 0.24,
    palette: { wall: '#F0C65E', floor: '#E4D8BC', wood: BIRCH, accents: ['#2E8B6B', orange, yellow, red, blue] },
    build(c) {
      const { p, place, setSeat } = c;
      buildRoom(c, { floor: 'terrazzo', upper: 'plain', lower: 'metro', lowerColor: '#CC5A3A', rail: 2.6, door: { style: 'school', color: p.a }, windows: [{ x: -2.5, y: 3.2, w: 1.5, h: 2.2 }] });
      place('serving_counter', 1.6, BACK, 0, { color: p.a });
      place('menu_board', 1.6, BACK, 0, { y: 3.4, w: 4.2, title: 'LUNCH' });
      place('juice_dispenser', 3.8, BACK + 0.9, 0, { y: TABLE });
      place('vending_machine', 6.2, BACK, 0, { color: p.d });
      place('cafeteria_table', -5.5, -1.1, 0, { color: p.c, w: 3.2 });
      place('cafeteria_table', 5.1, -1.1, 0, { color: p.c, w: 3.4 });
      setSeat(5.1, -1.1 - 1.375, 0, { desk: true });
      for (const x of [-1.5, 3]) place('pendant_lamp', x, -4.4, 0, { y: 5.9, color: p.d });
    },
  },
  library: {
    label: 'Library', kind: 'cozy', gloss: 0.16, lamps: [[3.4, 4, -3.6], [-2, 5, -4]],
    palette: { wall: '#7A3B34', floor: '#A8642F', wood: '#8A5330', accents: [green, red, yellow, blue, orange] },
    build(c) {
      const { p, place } = c;
      buildRoom(c, { floor: 'herringbone', upper: 'stripes', accent: '#864339', lower: 'panels', lowerColor: '#6E4026', rail: 2.2, trim: '#C98A4B', beams: true, windows: [{ x: 1.1, y: 2.9, w: 2.3, h: 2.9, curtains: p.a }], door: { color: '#A9662F' } });
      for (const x of [-2.75, -0.95, 3.15, 4.95, 6.7]) place('bookshelf', x, BACK, 0, { w: 1.72 });
      place('bookshelf', -7.5, -3.4, QUARTER, { w: 3 });
      place('bookshelf', 7.5, -3.2, -QUARTER, { w: 3 });
      place('rug', 1, -3.2, 0, { color: p.a, w: 6, d: 3.4 });
      workplace(c, 'teacher_desk', 4.3, -3, { color: p.a, w: 3 });
      place('sofa', 1.1, BACK, 0, { w: 2, color: p.b });
      place('pendant_lamp', 4.3, -3.2, 0, { y: 5, color: p.a });
      place('floor_lamp', -6.5, -5.9, 0, { color: p.c });
    },
  },
  science_lab: {
    label: 'Science lab', kind: 'crisp', gloss: 0.3,
    palette: { wall: '#6FB4C4', floor: '#DDD8C8', wood: BIRCH, accents: ['#2F78D0', orange, yellow, green, red] },
    build(c) {
      const { p, place, setSeat } = c;
      buildRoom(c, { floor: 'tiles', upper: 'plain', lower: 'tiles', lowerColor: '#E8DDBF', rail: 2.5, door: { style: 'school', color: p.b } });
      place('periodic_table', -0.9, BACK, 0, { y: 3.1, w: 4 });
      place('lab_bench', -0.9, BACK + 1.05, 0, { w: 4.4 });
      place('skeleton', 2.7, BACK + 1);
      place('trophy_case', 5.2, BACK, 0, { w: 2.6 });
      place('lab_bench', 5, -2.2, 0, { w: 3.6 });
      place('stool', 4.9, -3.75, 0, { color: p.c });
      setSeat(4.9, -3.4, 0);
      place('lab_bench', -5.9, -1.2, 0.2, { w: 2.8 });
      place('fire_extinguisher', -3.45, BACK);
      place('clock', 2.7, BACK, 0, { y: 5.1 });
    },
  },
  principal_office: {
    label: 'Principal\'s office', kind: 'cozy', gloss: 0.18,
    palette: { wall: '#3F5F9C', floor: '#9C5B2C', wood: WALNUT, accents: [red, yellow, green, blue, orange] },
    build(c) {
      const { p, place } = c;
      buildRoom(c, { upper: 'stripes', accent: '#4B6DAE', lower: 'panels', lowerColor: '#7A4727', rail: 2.3, trim: '#C98A4B', windows: [{ x: 1.8, y: 2.9, w: 2.5, h: 2.7, curtains: p.a }], door: { color: '#8A5330' } });
      place('rug', 1.9, -3.6, 0, { color: p.a, w: 6.4, d: 4 });
      workplace(c, 'teacher_desk', 1.9, -3.7, { chair: 'swivel_chair', color: p.c, w: 4, tuck: 0.1 });
      place('trophy_case', -1.7, BACK, 0, { w: 2.6 });
      place('bookshelf', 4.7, BACK, 0, { w: 2 });
      place('us_flag', 6.35, BACK, 0, { y: 3 });
      place('dresser', 6.55, BACK, 0, { w: 1.7 });
      place('picture', -1.7, BACK, 0, { y: 5, w: 1.6, h: 1.1, color: p.b });
      place('sofa', -7.4, -2.4, QUARTER, { w: 2.6, color: p.c });
      place('plant', 6.7, -3, 0, { color: p.b });
    },
  },
  school_gym: {
    label: 'School gym', kind: 'crisp', gloss: 0.26, lamps: [[-3, 6, -3], [4, 6, -3]],
    palette: { wall: '#C4633F', floor: '#DDA052', wood: BIRCH, accents: [blue, red, yellow, green, orange] },
    build(c) {
      const { k, p, place, setSeat } = c;
      buildRoom(c, { upper: 'brick', lower: 'planks', lowerColor: '#2F5FA6', rail: 2.6, trim: '#F0DDB4', door: { style: 'school', color: p.c }, windows: [{ x: -1.6, y: 5.5, w: 2.4, h: 1.4 }, { x: 5.9, y: 5.5, w: 2.4, h: 1.4 }] });
      for (const [w, d, x, z] of [[14, 0.14, 0, -4.6], [0.14, 10.6, -6.6, 0.7], [0.14, 10.6, 6.6, 0.7]]) k.flat([w, d], [x, z], '#F7F1E0', 3, 'none');
      for (const [r, color, level] of [[1.9, '#F7F1E0', 2.4], [1.76, p.b, 2.8]]) k.disc(r, [0, -1.5], color, level);
      place('wall_bars', -2, BACK, 0, { w: 2.8 });
      place('basketball_hoop', 2.2, BACK + 0.4);
      place('bleachers', 6, BACK, 0, { w: 2.8, color: p.b });
      setSeat(6, BACK + 3.7, 0);
      place('ball_cart', -6, -2.3, 0.3);
      place('gym_mat', 5.4, -1.8, 0, { color: p.a });
      place('bunting', -4, BACK + 0.4, 0, { y: 7.3, w: 11.3, sag: 0.4 });
    },
  },
  restroom: {
    label: 'School restroom', kind: 'crisp', gloss: 0.34,
    palette: { wall: '#F0C65E', floor: '#D9D3C2', wood: BIRCH, accents: ['#2F78D0', red, yellow, green, orange] },
    build(c) {
      const { p, place } = c;
      buildRoom(c, { floor: 'checker', floorAccent: '#4F7FC0', upper: 'plain', lower: 'tiles', lowerColor: '#3F86C4', rail: 4.6, door: { color: p.b } });
      place('sink_row', -0.75, BACK, 0, { color: p.a, w: 5 });
      place('toilet_stalls', 4.9, BACK, 0, { color: p.b });
      place('hand_dryer', 2.35, BACK, 0, { y: 0.2 });
      place('trash_can', 2.3, BACK + 0.7, 0, { color: p.d });
      place('sign', ROOM.door, BACK, 0, { y: 5.2, words: 'WC', size: 0.07, color: navy });
      place('radiator', -7.5, -2, QUARTER, { w: 2.4 });
      place('towel', 7.5, -2.4, -QUARTER, { y: 2.2, color: p.c });
    },
  },
  school_gate: {
    label: 'In front of the school', kind: 'sunny', far: 'village', ground: '#DCCFB8', lift: STREET.curb, road: true,
    lamps: [[-4.5, 6, -1], [5.5, 6, -4]], camera: { zoom: 1.26, y: 2.15 },
    palette: { wall: '#C4633F', floor: '#DCCFB8', wood: OAK, accents: [blue, yellow, red, green, orange] },
    build(c) {
      const { k, front, p, place, time } = c;
      street(c, { crossings: [-7, 18] });
      const y = STREET.curb;
      const lit = time === 'day' ? '#8FD0EE' : LAMPLIGHT;
      // The school: brick, with a clock tower in the middle.
      k.box([62, 0.02, 9], [0, y, -18.6], '#63B83C', { layer: 'floor', r: 0 });
      k.at(1.5, y, -18.4, 0, () => {
        const wing = (x, w, h) => {
          k.box([w, h, 5], [x, 0, -2.5], p.wall, { r: 0 });
          coverWall(k, { w: [x - w / 2 + 0.01, x + w / 2 - 0.01], h: [0.6, h], style: 'brick', color: p.wall, z: 0.012 });
          k.box([w + 0.1, 0.6, 5.1], [x, 0, -2.45], '#CFC4B2', { r: 0 });
          k.box([w + 0.3, 0.4, 5.4], [x, h, -2.4], '#EFE3C9', { r: 0 });
        };
        for (const side of [-1, 1]) {
          wing(side * 9.2, 13, 7.6);
          k.gable([13, 2.3, 5], [side * 9.2, 8, -2.5], '#B8503C');
          for (let i = 0; i < 5; i += 1) for (const at of [1.4, 4.7]) k.at(side * 9.2 + (i - 2) * 2.45, at, 0, 0, () => {
            k.box([1.7, 2.2, 0.1], [0, -0.1, 0.05], '#F7F1E0', { r: 0 });
            k.box([1.45, 1.95, 0.05], [0, 0, 0.1], lit, { r: 0, layer: 'glow' });
            for (const x of [-0.24, 0.24]) k.box([0.07, 1.95, 0.05], [x, 0, 0.13], '#F7F1E0', { r: 0, layer: 'wall' });
            k.box([1.45, 0.07, 0.05], [0, 1.2, 0.13], '#F7F1E0', { r: 0, layer: 'wall' });
            k.box([2, 0.16, 0.3], [0, -0.26, 0.12], '#EFE3C9', { r: 0 });
          });
        }
        k.at(0, 0, 0.6, 0, () => {
          wing(0, 5.8, 9.6);
          k.gable([5.8, 2.8, 5], [0, 10, -2.5], '#B8503C');
          k.box([3.2, 3.6, 0.14], [0, 0, 0.06], '#EFE3C9', { r: 0 });
          for (const x of [-0.68, 0.68]) { k.box([1.25, 3.2, 0.1], [x, 0, 0.14], p.a, { r: 0 }); k.box([0.75, 1.3, 0.05], [x, 1.5, 0.2], lit, { r: 0, layer: 'glow' }); }
          k.box([4.4, 0.24, 1.1], [0, 0, 0.6], '#E6DCC8', { r: 0 });
          const [w, h] = signSize('SCHOOL', 0.13);
          k.box([w, h, 0.12], [0, 4.2, 0.08], navy, { r: 0.03 });
          k.text('SCHOOL', [0, 4.2 + 0.39, 0.16], 0.13, '#FFF6DC');
          k.at(0, 6.4, 0.05, 0, () => k.within(new THREE.Matrix4().makeScale(1.7, 1.7, 1), () => PROPS.clock({ k })));
        });
      });
      place('iron_fence', -19, -15.2, 0, { y, w: 17, h: 2 });
      place('iron_fence', 5.2, -15.2, 0, { y, w: 17, h: 2 });
      for (const x of [-2, 5.2]) { k.box([0.8, 2.7, 0.8], [x, y, -15.2], p.wall); k.box([1, 0.2, 1], [x, y + 2.7, -15.2], '#EFE3C9'); }
      for (const [x, kind] of [[-11, 'round'], [12, 'round'], [20, 'tall'], [-19, 'tall']]) place('tree', x, -16.4, 0, { y, kind, size: 0.95 });
      for (const x of [-15, 8.6]) place('streetlight', x, STREET.far - 0.6, 0, { y });
      place('bush', -5.4, -16.6, 0, { y });
      place('bush', 9, -16.6, 0, { y });
      const here = { y, kit: front };
      benchSeat(c, 5.3, STREET.near + 0.6, { ...here, color: p.c });
      place('bicycle_rack', -5.6, STREET.near + 1.3, 0, here);
      place('stop_sign', 8.4, STREET.near + 0.6, 0, here);
      place('trash_can', 7.3, STREET.near + 0.9, 0, { ...here, color: p.d });
      place('streetlight', -9.4, STREET.near + 0.6, Math.PI, here);
    },
  },
  playground: {
    label: 'Playground', kind: 'sunny', far: 'village', ground: '#63B83C', lamps: YARD_LAMPS, camera: { zoom: 1.2, y: 2 },
    palette: { wall: '#E9A88E', floor: OAK, wood: OAK, accents: [red, blue, yellow, green, orange] },
    build(c) {
      const { k, p, place } = c;
      const soft = (x, z, r, color, level, stretch = 0.6) => k.disc(r, [x, z], color, level, stretch);
      soft(0, -2, 9, '#E59A4A', 1); soft(0, -2, 8.7, '#EBAA5E', 2);
      soft(-4.6, -3.6, 2.9, '#3F9CC4', 3, 0.5); soft(5, -4, 2.5, '#E0675A', 3, 0.5);
      place('play_tower', 5.8, -6.2);
      place('swing_set', -5.6, -5.4, 0.1, { color: p.b });
      place('seesaw', 6.3, -2, -0.3, { color: p.a });
      place('sandbox', -6.5, -1.6, 0.2, { w: 2.8 });
      benchSeat(c, 0.2, -8.2, { w: 2.8 });
      place('trash_can', 2.1, -7.9, 0, { color: p.d });
      place('picket_fence', -20, -10.4, 0, { w: 40, color: '#F5D02E' });
      for (const [x, z, kind, size] of [[-12, -9, 'round', 1.3], [11.6, -9.2, 'round', 1.25], [-3.4, -12.6, 'blossom', 1.15], [3.2, -13, 'round', 1.3], [17, -12, 'tall', 1.2], [-18, -12, 'tall', 1.2]]) place('tree', x, z, 0, { kind, size });
      houses(c, -24, [[-16, { w: 9, h: 7, wall: '#F4D9A0' }], [-4, { w: 9, h: 7.6, wall: '#E9A88E', roof: ROOFS[1], shutters: blue }], [8, { w: 9, h: 7, wall: '#F7E8C8' }], [20, { w: 9, h: 7.6, wall: '#EDB88A', roof: ROOFS[2] }]]);
      lawn(c, { skip: (x, z) => Math.hypot(x / 9.1, (z + 2) / 5.5) < 1 || z < -15 });
      for (const x of [-9, 9]) place('bush', x, -8.8);
    },
  },
  sports_field: {
    label: 'Sports field', kind: 'sunny', far: 'village', ground: '#63B83C', lamps: YARD_LAMPS, camera: { zoom: 1.24, y: 2.05 },
    palette: { wall: '#F4D9A0', floor: OAK, wood: OAK, accents: [blue, red, yellow, green, orange] },
    build(c) {
      const { k, p, place } = c;
      // A red track with white lanes across the picture, and the striped pitch behind it.
      for (let i = 0; i < 10; i += 1) k.flat([5, 15], [(i - 4.5) * 5, -13.4], i % 2 ? '#6CC242' : '#58AC34', 1, 'none');
      k.flat([160, 7.4], [0, -1.6], '#CE4A32', 1, 'none');
      for (let i = 0; i <= 5; i += 1) k.flat([160, 0.09], [0, 2.1 - i * 1.48], '#F7F1E0', 2, 'none');
      k.flat([0.16, 7.4], [-5.2, -1.6], '#F7F1E0', 3, 'none');
      for (let i = 0; i < 5; i += 1) k.within(new THREE.Matrix4().makeRotationX(-QUARTER).setPosition(-6, 0.004, 1.65 - i * 1.48), () => k.text(String(i + 1), [0, 0, 0], 0.11, '#F7F1E0', { layer: 'floor' }));
      for (const [w, d, x, z] of [[50, 0.14, 0, -6], [0.14, 15, 0, -13.4], [50, 0.14, 0, -20.8]]) k.flat([w, d], [x, z], '#F7F1E0', 2, 'none');
      place('soccer_goal', 7.8, -8.6, -0.35);
      place('bleachers', -9.4, -12.4, 0.12, { w: 11, rows: 4, color: p.a });
      benchSeat(c, 5.6, -5.9, { w: 2.6, color: p.c });
      place('ball_cart', -6.2, -6.3, 0.2);
      for (let i = 0; i < 4; i += 1) k.at(-3.2 + i * 2.2, 0, -7.2, 0, () => { k.cyl([0.05, 0.28, 0.6], [0, 0, 0], p.e); k.box([0.66, 0.06, 0.66], [0, 0, 0], p.e); k.cyl([0.13, 0.19, 0.12], [0, 0.26, 0], '#F7F1E0'); });
      place('chain_fence', -30, -21.5, 0, { w: 60, h: 3 });
      for (const x of [-26, -18, -9.5, -1, 7, 15.5, 24]) place('tree', x, -24, 0, { size: 1.35 });
      for (const x of [-15, 15]) k.at(x, 0, -19, 0, () => {
        k.rod([0, 0, 0], [0, 12, 0], 0.16, METAL);
        k.box([3, 1.7, 0.3], [0, 11.6, 0.1], STEEL);
        for (const dx of [-1, 0, 1]) for (const dy of [12, 12.8]) k.dial(0.34, 0.1, [dx, dy, 0.3], '#FFF6D0', { layer: 'glow' });
      });
      lawn(c, { h: [-9, -5.8], count: 60 });
    },
  },

  /* ---- Town, indoors ---- */
  supermarket: {
    label: 'Supermarket', kind: 'crisp', gloss: 0.3,
    palette: { wall: '#F0DCA8', floor: '#E4DECB', wood: OAK, accents: [red, green, yellow, blue, orange] },
    build(c) {
      const { p, place, setSeat } = c;
      buildRoom(c, { floor: 'tiles', upper: 'plain', lower: 'plain', lowerColor: '#3E9E58', rail: 1.6, door: { style: 'glass', color: p.b } });
      place('fridge_case', -0.95, BACK, 0, { w: 4.6 });
      place('sign', -0.95, BACK, 0, { y: 4.7, words: 'FRESH MILK', color: p.b, size: 0.07 });
      place('grocery_shelf', 3.4, BACK + 0.7, 0, { color: p.a, w: 3.4 });
      place('grocery_shelf', 6.4, BACK + 0.7, 0, { color: p.a, w: 2.1 });
      place('grocery_shelf', 6.9, -2.9, -QUARTER, { color: p.a, w: 3 });
      place('aisle_sign', 3.4, -5.2, 0, { y: 6.1, words: 'AISLE 5', color: p.b });
      place('aisle_sign', -1, -5.2, 0, { y: 6.1, words: 'AISLE 4', color: p.b });
      place('produce_bins', -6, -2.6, 0.5, { w: 2.8 });
      place('checkout', 5.2, -0.3, 0, { color: p.a });
      place('stool', 5.2, -1.6, 0, { color: p.d });
      setSeat(5.2, -1.25, 0);
      place('shopping_cart', -3.4, -4.6, 0.5, { color: p.a });
    },
  },
  toy_shop: {
    label: 'Toy shop', kind: 'cozy', gloss: 0.16,
    palette: { wall: '#8E5BB8', floor: '#D69A58', wood: BIRCH, accents: [yellow, red, blue, green, pink] },
    build(c) {
      const { p, place, setSeat } = c;
      buildRoom(c, { floor: 'checker', floorAccent: '#F0DDB4', upper: 'stars', accent: '#F5D02E', lower: 'planks', lowerColor: '#F5B82E', rail: 1.7, door: { style: 'glass', color: p.b } });
      place('toy_shelf', -1.55, BACK, 0, { w: 3.6, color: p.b });
      place('toy_shelf', 5.9, BACK, 0, { w: 3, color: p.c });
      place('cafe_counter', 2.35, BACK + 0.1, 0, { color: p.d, w: 3.6 });
      place('sign', 2.35, BACK, 0, { y: 4.6, words: 'TOYS', size: 0.13, color: p.b });
      place('toy_box', -5.9, -2.4, 0.4, { color: p.c });
      place('toy_shelf', 7.5, -2.4, -QUARTER, { w: 2.4, color: p.a });
      place('rug', 0.5, -2.4, 0, { color: p.c, w: 5.6, d: 3, round: true });
      place('bunting', -7, BACK + 0.9, 0, { y: 7.4, w: 14, sag: 1 });
      place('stool', 5, -2.6, 0, { color: p.b });
      setSeat(5, -2.25, 0);
    },
  },
  bakery: {
    label: 'Bakery', kind: 'cozy', gloss: 0.2, lamps: [[5.4, 3, -4.8], [0, 4.6, -4]],
    palette: { wall: '#E9A868', floor: '#B9573A', wood: OAK, accents: [blue, orange, yellow, red, green] },
    build(c) {
      const { p, place, setSeat } = c;
      buildRoom(c, { floor: 'tiles', upper: 'plain', lower: 'metro', lowerColor: '#F3E3BE', rail: 2.7, beams: true, door: { style: 'glass', color: p.a }, windows: [] });
      place('bread_shelf', -1.95, BACK, 0, { y: 2.2, w: 3.2 });
      place('bread_shelf', 1.55, BACK, 0, { y: 2.2, w: 3.2 });
      place('brick_oven', 5.5, BACK);
      place('cafe_counter', -0.1, BACK + 1.1, 0, { color: p.a, w: 5.6 });
      place('sign', -0.15, BACK, 0, { y: 5.8, words: 'BAKERY', size: 0.11, color: p.a });
      for (const x of [-1.9, 1.7]) place('pendant_lamp', x, -4.6, 0, { y: 5.2, color: p.d });
      place('cafe_table', 5.7, -1.4, 0, { parasol: false, color: p.d });
      setSeat(5.7 - 1.55 + SEAT_DEPTH / 2, -1.4, QUARTER);
      place('crates', -6.2, -2.3, 0.2);
    },
  },
  cafe: {
    label: 'Café', kind: 'cozy', gloss: 0.2, lamps: [[5.5, 4, -3.6], [0.3, 4.5, -4]],
    palette: { wall: '#B8573A', floor: '#A8642F', wood: OAK, accents: ['#2E8B6B', yellow, red, blue, orange] },
    build(c) {
      const { p, place, setSeat } = c;
      buildRoom(c, { upper: 'brick', lower: 'panels', lowerColor: '#2F7A62', rail: 2.2, trim: '#E9C88C', door: { style: 'glass', color: p.a }, windows: [{ x: 5.5, y: 3, w: 2.4, h: 2.5, curtains: p.b }] });
      place('cafe_counter', 0.4, BACK, 0, { color: p.a, w: 4.8 });
      place('menu_board', 0.4, BACK, 0, { y: 3.9, w: 4.2, title: 'CAFE' });
      place('booth', 5.5, BACK, 0, { color: p.c });
      setSeat(5.5, BACK + 1.82, 0, { desk: true });
      for (const [x, z] of [[5.5, -3.8], [-0.9, -4.9], [1.7, -4.9]]) place('pendant_lamp', x, z, 0, { y: 5.5, color: p.b });
      place('cafe_table', -5.7, -1.6, 0, { parasol: false, color: p.b });
      place('plant', 3.35, BACK + 0.7, 0, { color: p.b });
      place('stool', 3.3, -3.6, 0, { color: p.c });
    },
  },
  restaurant: {
    label: 'Restaurant', kind: 'cozy', gloss: 0.32, lamps: [[5.4, 4, -3.4], [-1, 4.5, -4]],
    palette: { wall: '#F0D08A', floor: '#F3E6CC', wood: BIRCH, accents: [red, teal, yellow, blue, orange] },
    build(c) {
      const { p, place, setSeat } = c;
      buildRoom(c, { floor: 'checker', floorAccent: '#D2452F', upper: 'stripes', accent: '#F5DDA4', lower: 'metro', lowerColor: '#D2452F', rail: 2.2, door: { style: 'glass', color: p.a }, windows: [{ x: -1.4, y: 2.9, w: 3.4, h: 2.4 }, { x: 5.2, y: 2.9, w: 3.2, h: 2.4 }] });
      place('booth', -1.4, BACK, 0, { color: p.b });
      place('booth', 5.2, BACK, 0, { color: p.b });
      setSeat(5.2, BACK + 1.82, 0, { desk: true });
      place('jukebox', 2, BACK);
      for (const x of [-1.4, 5.2]) place('pendant_lamp', x, -3.9, 0, { y: 5.4, color: p.a });
      place('sign', 2, BACK, 0, { y: 4.6, words: 'DINER', size: 0.1, color: p.a });
      for (const x of [5, 6.6]) place('stool', x, -1, 0, { color: p.a });
      place('dining_table', -6.1, -1.5, 0, { round: true, w: 1.9 });
    },
  },
  office: {
    label: 'Office', kind: 'crisp', gloss: 0.18,
    palette: { wall: '#4F92A8', floor: '#8C93A6', wood: BIRCH, accents: [orange, blue, yellow, green, red] },
    build(c) {
      const { p, place } = c;
      buildRoom(c, { floor: 'tiles', upper: 'plain', lower: 'plain', lowerColor: '#3B7186', rail: 1.5, door: { style: 'glass', color: '#DFAE70' }, windows: [{ x: 1.2, y: 2.4, w: 4.2, h: 3.2 }] });
      place('water_cooler', -3.3, BACK);
      place('chart', -2.15, BACK, 0, { y: 3.3, w: 1.5, h: 1.3 });
      place('printer', -1.95, BACK);
      workplace(c, 'office_desk', 4.9, -2.9, { chair: 'swivel_chair', color: p.a });
      place('bookshelf', 4.8, BACK, 0, { w: 2.2 });
      place('wall_ac', 5.5, BACK, 0, { y: 6 });
      place('plant', 6.75, BACK + 0.8, 0, { color: p.a });
      place('office_desk', -6, -1.9, 0.3, { w: 2.8 });
      place('glass_partition', 7.4, -1, QUARTER, { w: 2.8 });
      place('clock', -1, BACK, 0, { y: 6.1 });
    },
  },
  meeting_room: {
    label: 'Meeting room', kind: 'crisp', gloss: 0.3,
    palette: { wall: '#D9875A', floor: '#7C6A8C', wood: BIRCH, accents: [blue, yellow, red, teal, green] },
    build(c) {
      const { p, place, setSeat } = c;
      buildRoom(c, { floor: 'carpet', upper: 'plain', lower: 'boards', lowerColor: '#8A5330', rail: 2.4, door: { style: 'glass', color: navy }, windows: [{ x: 6, y: 2.9, w: 2.2, h: 2.8 }] });
      place('projector_screen', 1.3, BACK, 0, { y: 3, w: 5 });
      place('meeting_table', 1.9, -3.7, 0, { w: 5.4 });
      for (const x of [-1.75, 0, 1.75]) place('swivel_chair', 1.9 + x, -3.7 - 2, 0, { color: p.a });
      setSeat(1.9 - 1.75, -3.7 - 1.35, 0, { desk: true });
      place('plant', -2.9, BACK + 0.8, 0, { color: p.b });
      place('dresser', 6.6, -2.6, -QUARTER, { color: '#DFAE70', w: 2.6 });
      place('water_cooler', -6.9, -3, QUARTER);
      place('pendant_lamp', 1.9, -3.9, 0, { y: 6, color: p.b });
    },
  },
  police_station: {
    label: 'Police station', kind: 'crisp', gloss: 0.2,
    palette: { wall: '#8FA9C8', floor: '#8E8A94', wood: WALNUT, accents: [blue, red, yellow, green, orange] },
    build(c) {
      const { p, place } = c;
      buildRoom(c, { floor: 'tiles', upper: 'plain', lower: 'blocks', lowerColor: '#3F5F9C', rail: 2.6, door: { style: 'school', color: navy } });
      place('sign', ROOM.door, BACK, 0, { y: 5.2, words: 'POLICE', size: 0.06, color: navy });
      place('case_board', -1.6, BACK, 0, { y: 2.8, w: 3.4 });
      place('jail_cell', 4.9, BACK, 0, { w: 4.8 });
      place('dresser', -1.6, BACK, 0, { w: 3, color: STEEL });
      place('clock', 1.35, BACK, 0, { y: 4.5 });
      place('water_cooler', 1.5, BACK);
      workplace(c, 'office_desk', 5.1, -1.4, { chair: 'swivel_chair', color: p.a, w: 3.4, tuck: 0.3 });
      place('bench', -7.4, -2, QUARTER, { w: 3 });
      place('shop_lamp', -1, -4.6, 0, { y: 5.9, color: p.c });
    },
  },
  hospital_room: {
    label: 'Hospital room', kind: 'crisp', gloss: 0.3,
    palette: { wall: '#8CCBC0', floor: '#DCE0DC', wood: BIRCH, accents: [blue, teal, orange, red, yellow] },
    build(c) {
      const { p, place, setBed } = c;
      buildRoom(c, { floor: 'tiles', upper: 'plain', lower: 'plain', lowerColor: '#3FA096', rail: 2.3, door: { style: 'school', color: '#F0DDB4' }, windows: [{ x: 4.9, y: 2.9, w: 2.4, h: 2.5, curtains: p.c }] });
      place('iv_stand', -2.9, BACK + 0.8);
      place('hospital_bed', 0.6, BACK, 0, { color: p.a });
      setBed(0.6, BACK + 1.5);
      place('red_cross', 0.4, BACK, 0, { y: 4.1 });
      place('heart_monitor', 4.1, BACK + 0.8);
      place('medicine_cart', 6.3, BACK + 1, 0, { color: p.a });
      place('clock', 2.4, BACK, 0, { y: 4.2 });
      chairSeat(c, 'chair', 5, -2.7, -0.35, { color: p.c });
      place('privacy_curtain', -6.5, -2.9, 0.25, { color: p.b, w: 2 });
    },
  },
  cinema_hall: {
    label: 'Cinema', kind: 'cinema', gloss: 0.2, lamps: [[1.7, 4, -4.5], [0, 5, 1.5]],
    palette: { wall: '#6E2F52', floor: '#4B2F55', wood: WALNUT, accents: [red, yellow, purple, blue, orange] },
    build(c) {
      const { place, setSeat } = c;
      buildRoom(c, { floor: 'carpet', upper: 'stripes', accent: '#7C3A5E', lower: 'panels', lowerColor: '#4B2547', rail: 2.2, trim: '#E0A83E', sunlit: false, door: { color: '#A8323A' } });
      place('exit_sign', ROOM.door, BACK, 0, { y: 5.15 });
      place('cinema_screen', 1.7, BACK, 0, { y: 1.5, w: 7.8, h: 4.2 });
      for (const side of [-1, 1]) for (const [x, rise] of [[3.9, 0], [6.25, 0.45]]) place('theater_row', side * x, -0.1, -side * QUARTER, { rise, color: '#D2382F' });
      setSeat(3.9 - 0.92, -0.1, -QUARTER);
      for (const side of [-1, 1]) place('aisle_lights', side * 2.3, -0.1, QUARTER, { w: 4.6 });
      place('aisle_lights', 1.7, -4.9, 0, { w: 7.8 });
      for (const side of [-1, 1]) for (const z of [-4.2, -0.6]) c.k.at(side * 7.45, 4, z, -side * QUARTER, () => { c.k.cyl([0.3, 0.14, 0.5], [0, 0, 0.2], GOLD, { sides: 10 }); c.k.halo(1.6, [0, 0.7, 0.3], LAMPLIGHT, 0.5); });
    },
  },
  gym: {
    label: 'Fitness gym', kind: 'crisp', gloss: 0.22,
    palette: { wall: '#3F4A78', floor: '#8A8CA0', wood: OAK, accents: [orange, red, yellow, teal, blue] },
    build(c) {
      const { p, place, setSeat } = c;
      buildRoom(c, { floor: 'slabs', upper: 'plain', lower: 'blocks', lowerColor: '#E07A2E', rail: 1.9, trim: '#F0DDB4', door: { style: 'glass', color: p.a } });
      place('dumbbell_rack', -1.3, BACK, 0, { w: 4 });
      place('mirror', -1.3, BACK, 0, { y: 2.6, w: 4, h: 3 });
      place('barbell_rack', 2.9, BACK);
      place('treadmill', 5.6, BACK + 1.9, 0, { color: p.b });
      place('sign', 5.9, BACK, 0, { y: 5, words: 'STRONG', size: 0.085, color: p.b });
      place('bench_press', 5, -1.9, 0, { color: p.b });
      setSeat(5, -1.9 + 1.6, 0);
      place('punching_bag', -5.9, -3.2, 0, { y: 1.4, color: p.b });
      place('gym_mat', -5.2, -0.9, 0, { color: p.e });
      place('clock', 2.9, BACK, 0, { y: 5.2 });
    },
  },

  /* ---- Town, outdoors ---- */
  city_street: {
    label: 'City street', kind: 'sunny', far: 'city', ground: '#DCCFB8', lift: STREET.curb, road: true,
    lamps: [[-4.5, 6, -1], [5.5, 6, -4]], camera: { zoom: 1.26, y: 2.15 },
    palette: { wall: '#E9A88E', floor: '#DCCFB8', wood: OAK, accents: [red, blue, green, yellow, purple] },
    build(c) {
      const { k, front, p, place, setSeat, dice } = c;
      const { near, far, curb: y, shops } = STREET;
      street(c);
      const names = dice.shuffle(['BAKERY', 'BOOKS', 'GAMES', 'PIZZA', 'TOYS', 'CAFE', 'MUSIC', 'DELI', 'MARKET', 'SHOES']);
      const walls = [['#C4633F', 'brick'], ['#F0C98A', 'plain'], ['#B8503C', 'brick'], ['#8FB8D0', 'plain'], ['#E9A07A', 'plain'], ['#A9604A', 'brick'], ['#E6D3A0', 'plain']];
      const accents = ['#2F6FB0', red, '#2E8B6B', '#D9822F', purple, teal];
      let index = 0;
      for (const side of [-1, 1]) {
        let edge = -2.8;
        while (Math.abs(edge) < 28) {
          const w = dice.range(5.4, 6.8);
          const [wall, style] = walls[index % 7];
          k.at(edge + (side * w) / 2, y, shops, 0, () => shopHouse(c, { w, h: 10.4 + (index % 3) * 1.5, wall, style, accent: accents[index % 6], words: names[index % 10], shutters: index % 2 ? null : ['#3E7F78', '#2F4684', '#7A3B34'][index % 3], balcony: index % 2 === 1, roof: ROOFS[index % 3], show: index }));
          edge += side * w;
          index += 1;
        }
      }
      for (const x of [-20, -8.6, 3.4, 15, 27]) place('streetlight', x, far - 0.6, 0, { y });
      for (const x of [-14.5, 11.5, 21]) place('tree', x, far - 0.9, 0, { y, size: 0.8 });
      place('fire_hydrant', 0.5, far - 0.7, 0, { y });
      place('mailbox', -5.6, far - 0.7, 0, { y, color: p.b });
      place('traffic_light', 10.2, far - 0.6, 0, { y, arm: -2.4 });
      // On this side of the street, which vehicles hide from the camera.
      const here = { y, kit: front };
      place('bus_stop', -6.3, near + 0.4, 0, { ...here, color: p.a });
      setSeat(-6.3, near + 0.4 + 1.15, 0, { y });
      place('fire_hydrant', 3.3, near + 0.9, 0, here);
      place('traffic_light', 4.9, near + 0.6, 0, here);
      place('trash_can', -2.4, near + 0.7, 0, { ...here, color: p.c });
      place('stop_sign', 9.6, near + 0.6, 0, here);
      place('streetlight', -10.6, near + 0.6, Math.PI, here);
      place('streetlight', 11.4, near + 0.6, Math.PI, here);
    },
  },
  village_square: {
    label: 'Village square', kind: 'sunny', far: 'village', ground: '#DCCBA6', lamps: YARD_LAMPS, camera: { zoom: 1.24, y: 2.1 },
    palette: { wall: '#F0C98A', floor: '#DCCBA6', wood: OAK, accents: [red, blue, yellow, green, orange] },
    build(c) {
      const { k, p, place, setSeat } = c;
      k.courses({ w: [-26, 26], h: [-16, 9], z: 1, size: [1.15, 0.72], gap: 0.06, color: '#DCCBA6', joint: '#B49C77', vary: 0.18, floor: true });
      const shops = [
        [-21.4, { w: 6.6, h: 10, wall: '#E9A07A', accent: '#2E8B6B', words: 'BOOKS', shutters: '#2F4684' }], [-14.6, { w: 6.6, h: 11.4, wall: '#F0C98A', accent: blue, words: 'BANK', shutters: '#3E7F78', balcony: true }],
        [-7.8, { w: 6.6, h: 10.2, wall: '#C4633F', accent: '#2F4684', words: 'POST', style: 'brick' }], [-1, { w: 6.6, h: 11.8, wall: '#E98F7A', accent: red, words: 'BAKERY', shutters: '#3E7F78', balcony: true }],
        [5.8, { w: 6.6, h: 10.2, wall: '#F4DDA4', accent: '#2E8B6B', words: 'CAFE', shutters: '#B8503C' }], [12.6, { w: 6.6, h: 11.2, wall: '#B8503C', accent: orange, words: 'FLOWERS', style: 'brick', balcony: true }],
        [19.4, { w: 6.6, h: 10.4, wall: '#8FB8D0', accent: purple, words: 'TOYS', shutters: '#F7F1E0' }],
      ];
      shops.forEach(([x, details], i) => k.at(x, 0, -16, 0, () => shopHouse(c, { ...details, roof: ROOFS[i % 3], show: i * 2 })));
      place('fountain', 0.2, -8.6);
      place('market_stall', -7.4, -6.2, 0.35, { color: p.a });
      place('market_stall', 11.6, -8.6, -0.3, { color: p.d, goods: 'flowers' });
      place('cafe_table', 6.9, -5.4, 0, { color: p.b });
      setSeat(6.9 - 1.55 + SEAT_DEPTH / 2, -5.4, QUARTER);
      for (const x of [-4.5, 4.4]) place('lamp_post', x, -10.8, 0, { double: true });
      for (const [x, z] of [[-12.6, -11.2], [15.8, -11]]) place('tree', x, z, 0, { size: 1.05 });
      place('bunting', -11, -11.6, 0, { y: 8, w: 11, sag: 1.2 });
      place('bunting', 0, -11.6, 0, { y: 8, w: 12, sag: 1.2 });
      for (const x of [-3.4, 3.6]) place('flower_bed', x, -13.6, 0, { w: 2.4 });
      place('barrel', -4.6, -5.4);
    },
  },
  alley: {
    label: 'Alley', kind: 'sunny', far: 'city', ground: '#8E8A94', lamps: [[-4.6, 4.6, -5], [3.6, 4.6, -6.5]], camera: { zoom: 1.16, y: 1.95 },
    palette: { wall: '#B8573A', floor: '#8E8A94', wood: OAK, accents: [green, blue, red, yellow, orange] },
    build(c) {
      const { k, p, place, setSeat, time } = c;
      const lit = time === 'day' ? '#7CB4D4' : LAMPLIGHT;
      k.courses({ w: [-8, 8], h: [-20, 9], z: 1, size: [1.6, 1.1], gap: 0.06, color: '#8E8A94', joint: '#625E70', vary: 0.14, floor: true });
      // Brick houses on both sides and at the back, where a gap shows the city.
      const side = (x, turn, color) => k.at(x, 0, 6, turn, () => {
        const [from, to] = x < 0 ? [0, 26] : [-26, 0];
        k.box([26, 15, 0.6], [(from + to) / 2, 0, -0.32], color, { r: 0, layer: 'wall' });
        coverWall(k, { w: [from, to], h: [0, 15], style: 'brick', color, z: 0.01 });
        for (const at of [8, 13, 19]) for (const y of [3.4, 7.4, 11]) k.at(x < 0 ? at : -at, y, 0, 0, () => {
          k.box([1.9, 2.4, 0.14], [0, -0.1, 0.06], '#D9CDB6', { r: 0 });
          k.box([1.6, 2.1, 0.06], [0, 0, 0.14], scatter(at, y, x) > 0.4 ? lit : '#3E4A70', { r: 0, layer: 'glow' });
          k.box([0.08, 2.1, 0.05], [0, 0, 0.18], '#D9CDB6', { r: 0 });
          k.box([1.6, 0.08, 0.05], [0, 1, 0.18], '#D9CDB6', { r: 0 });
        });
      });
      side(-7.8, QUARTER, '#A9503A');
      side(7.8, -QUARTER, '#8C5A6A');
      for (const [x, w, h, color] of [[-4.9, 6, 13, '#C4633F'], [5.3, 5.2, 11, '#D08A5A']]) k.at(x, 0, -10, 0, () => {
        k.box([w, h, 6], [0, 0, -3], color, { r: 0 });
        coverWall(k, { w: [-w / 2, w / 2], h: [0, h], style: 'brick', color, z: 0.01 });
        k.box([w + 0.2, 0.4, 6.2], [0, h, -2.95], '#D9CDB6', { r: 0 });
        for (const y of [5.4, 8.6]) k.at(x < 0 ? -1.7 : 1.2, y, 0, 0, () => { k.box([1.5, 2, 0.12], [0, -0.1, 0.06], '#D9CDB6', { r: 0 }); k.box([1.24, 1.74, 0.05], [0, 0, 0.12], lit, { r: 0, layer: 'glow' }); k.box([0.07, 1.74, 0.05], [0, 0, 0.15], '#D9CDB6', { r: 0 }); });
      });
      place('fire_escape', -4, -9.95, 0, { floors: 3 });
      place('closed_door', -6.5, -9.95, 0, { color: p.b });
      place('closed_door', 4.4, -9.95, 0, { color: p.c });
      place('shop_lamp', 4.4, -9.2, 0, { y: 5.3, color: p.d });
      place('dumpster', -5.9, -6.4, 0.5);
      place('crates', 5.9, -5.6, -0.3);
      setSeat(6, -5, -0.3);
      place('barrel', 4.5, -8.2, 0, { color: '#4A6282' });
      place('trash_can', -3.2, -9, 0, { color: STEEL });
      place('tire_stack', 6.6, -8.6, 0, { count: 2 });
      place('chain_fence', -1.9, -13, 0, { w: 4.6, h: 4.2 });
      k.rod([-7.8, 9.2, -5], [7.8, 9, -5], 0.025, DARK, { sides: 4 });
      ['#E0483A', '#F7F1E0', '#2F78D0', '#F5B82E'].forEach((color, i) => k.box([1, 1.3, 0.05], [-3.8 + i * 2.1, 7.72, -5], color));
      k.disc(1.3, [3.2, -4.2], '#6C6A80', 2, 0.45);
      k.disc(1.15, [3.2, -4.2], '#7F9DB8', 3, 0.45);
    },
  },
  park: {
    label: 'Park', kind: 'sunny', far: 'village', ground: '#63B83C', lamps: YARD_LAMPS, camera: { zoom: 1.22, y: 2.05 },
    palette: { wall: '#F4D9A0', floor: '#E6D3A4', wood: OAK, accents: [red, blue, yellow, green, orange] },
    build(c) {
      const { k, p, place } = c;
      // A sandy path that crosses the picture, and a pond with a bridge behind it.
      k.flat([120, 4.4], [0, -1.2], '#D9BE86', 1, 'none');
      k.flat([120, 4], [0, -1.2], '#E9D29E', 2, 'none');
      k.disc(5.6, [6, -11], '#BFA878', 1, 0.52);
      k.disc(5.3, [6, -11], '#3E9CCB', 2, 0.52);
      k.disc(3.8, [6.6, -11.3], '#62B8DE', 3, 0.42);
      for (const [x, z] of [[4, -10], [8.2, -10.4], [5.6, -12.4]]) { k.disc(0.42, [x, z], '#4FA63C', 4, 0.7); k.ball([0.14, 0.14, 0.14], [x, 0.12, z], '#F26D8F'); }
      k.at(6, 0, -13.4, 0, () => {
        for (let i = -6; i <= 6; i += 1) {
          const y = 1.25 - (i / 6) ** 2 * 1.1;
          k.box([0.82, 0.16, 2], [i * 0.8, y, 0], i % 2 ? '#C98A4B' : '#BD7D40', { tilt: [0, 0, -i * 0.045] });
          if (i % 2 === 0) for (const z of [-0.9, 0.9]) k.rod([i * 0.8, y, z], [i * 0.8, y + 1.1, z], 0.06, '#D2452F');
          if (i < 6) { const next = 1.25 - ((i + 1) / 6) ** 2 * 1.1; for (const z of [-0.9, 0.9]) k.rod([i * 0.8, y + 1.1, z], [(i + 1) * 0.8, next + 1.1, z], 0.06, '#D2452F'); }
        }
      });
      benchSeat(c, -3.1, -5.2, { w: 2.8 });
      place('lamp_post', -5.3, -4.8);
      place('lamp_post', 4.3, -4.6);
      place('trash_can', -0.9, -4.8, 0, { color: p.d });
      place('flower_bed', 7, -4.5, 0, { w: 3.6 });
      place('flower_bed', -8.6, -4.6, 0, { w: 3.6 });
      for (const [x, z, kind, size] of [[-7.6, -8, 'round', 1.35], [-13, -7, 'blossom', 1.25], [-2, -12.4, 'round', 1.4], [13.6, -8, 'round', 1.3], [-17, -14, 'tall', 1.3], [0.9, -17, 'blossom', 1.3], [13, -17, 'round', 1.5], [19, -12, 'tall', 1.2]]) place('tree', x, z, 0, { kind, size });
      for (const [x, z] of [[-10.6, -9], [10.8, -7.2], [1.3, -8.6]]) place('bush', x, z);
      lawn(c, { h: [-18, -3.6], count: 260, skip: (x, z) => Math.hypot((x - 6) / 6, (z + 11) / 3.2) < 1 });
      houses(c, -30, [[-20, { w: 9, h: 7.5, wall: '#F4D9A0' }], [-9, { w: 9, h: 7, wall: '#E9A88E', roof: ROOFS[1] }], [20, { w: 9, h: 7.5, wall: '#F7E8C8' }]]);
    },
  },
  train_station: {
    label: 'Train station', kind: 'sunny', far: 'village', ground: '#B5A58C', lift: 0, lamps: [[-4, 5.6, -3], [4, 5.6, -3]], camera: { zoom: 1.22, y: 2.05 },
    palette: { wall: '#F0C98A', floor: '#DCCFB8', wood: OAK, accents: [blue, red, yellow, green, orange] },
    build(c) {
      const { k, p, place, time } = c;
      k.courses({ w: [-40, 40], h: [-6.4, 9], z: 2, size: [1.6, 1.1], gap: 0.05, color: '#DCCFB8', joint: '#A99B84', vary: 0.1, floor: true });
      k.flat([120, 0.7], [0, -6], '#F7F1E0', 3, 'none');
      k.flat([120, 0.34], [0, -5.3], '#F5C32E', 3, 'none');
      // The bed of the track lies lower only to the eye: a dark edge, gravel and rails.
      k.flat([120, 9], [0, -11], '#8F8376', 1, 'none');
      k.flat([120, 0.5], [0, -6.6], '#5A5268', 4, 'none');
      for (const z of [-8.1, -6.9]) k.box([120, 0.12, 0.16], [0, 0.05, z], METAL, { r: 0 });
      place('train', 2, -8.4, 0, { y: -0.35, color: p.a, cars: 3 });
      // The roof of the platform, with a clock and a sign.
      for (const x of [-12.6, -4.6, 4.6, 12.6]) {
        k.rod([x, 0, -4.6], [x, 5.9, -4.6], 0.13, '#28604F');
        k.cyl([0.22, 0.3, 0.5], [x, 0, -4.6], '#28604F');
        for (const side of [-1, 1]) k.rod([x, 4.9, -4.6], [x + side * 1, 5.9, -4.6], 0.07, '#28604F');
      }
      k.box([40, 0.22, 3.6], [0, 5.9, -4.5], '#D2452F', { r: 0 });
      for (let x = -19.5; x < 20; x += 0.5) k.box([0.44, 0.46, 0.06], [x, 5.5, -2.68], Math.round(x * 2) % 2 ? '#F7F1E0' : '#F5D9A0', { r: 0.02 });
      const size = 0.085;
      const [w, h] = signSize('STATION', size);
      for (const x of [-w / 2 + 0.3, w / 2 - 0.3]) k.rod([x, 5, -3.4], [x, 5.9, -3.4], 0.03, DARK);
      k.box([w, h, 0.14], [0, 4.2, -3.4], navy);
      k.text('STATION', [0, 4.2 + size * 3, -3.3], size, '#FFF6DC', { layer: time === 'night' ? 'glow' : 'wall' });
      benchSeat(c, 6.6, -4.3, { w: 2.6, color: p.b });
      place('vending_machine', -7.3, -4.9, 0, { color: p.b });
      place('trash_can', 8.6, -4, 0, { color: p.d });
      place('lamp_post', -9.6, -3.6);
      place('bush', 10.8, -3.8);
      for (const x of [-26, -14, 14, 26]) place('tree', x, -17, 0, { size: 1.5 });
      place('hedge', 0, -15, 0, { w: 50, h: 2.4 });
      houses(c, -24, [[-19, { w: 9, h: 9, wall: '#E9A88E' }], [-7, { w: 9, h: 10, wall: '#F4D9A0' }], [6, { w: 9, h: 9.4, wall: '#F7E8C8', roof: ROOFS[1] }], [19, { w: 9, h: 10, wall: '#EDB88A' }]]);
    },
  },
  railway_crossing: {
    label: 'Railway crossing', kind: 'sunny', far: 'country', ground: '#6CB53C', lamps: [[-5, 6, -3], [5, 6, -3]], camera: { zoom: 1.2, y: 2.05 },
    palette: { wall: '#F0C98A', floor: '#DCCFB8', wood: OAK, accents: [red, blue, yellow, green, orange] },
    build(c) {
      const { k, place } = c;
      const track = -7;
      const floor = { layer: 'floor', r: 0 };
      k.flat([8.6, 2 * HORIZON], [0, 0], '#D9BE86', 1, 'none');
      k.flat([7, 2 * HORIZON], [0, 0], '#666A80', 2, 'none');
      for (let z = -60; z < 20; z += 3.4) if (Math.abs(z - track) > 3.5) k.flat([0.16, 1.9], [0, z], '#F7F1E0', 3, 'none');
      for (const z of [track + 3.9, track - 3.9]) k.flat([6.6, 0.35], [0, z], '#FFFFFF', 3, 'none');
      for (const side of [-1, 1]) k.box([56, 0.1, 4.6], [side * 31.5, 0, track], '#A89A8A', floor);
      for (let i = 0; i < 190; i += 1) {
        const x = lerp(-26, 26, scatter(i, 21));
        if (Math.abs(x) > 3.8) k.ball([0.15, 0.1, 0.13], [x, 0.12, track + lerp(-2.2, 2.2, scatter(i, 22))], i % 2 ? '#8F8376' : '#BFB2A0', { layer: 'floor', sides: 6 });
      }
      for (let x = -56; x <= 56; x += 1.1) if (Math.abs(x) > 3.7) k.box([0.5, 0.2, 3.9], [x, 0.06, track], '#8A5330', { r: 0, layer: Math.abs(x) < 20 ? 'solid' : 'floor' });
      k.box([7, 0.2, 4.2], [0, 0, track], '#A9662F', floor);
      for (let z = -1.5; z <= 1.5; z += 0.6) k.box([7, 0.005, 0.05], [0, 0.2, track + z], '#6E4026', floor);
      for (const z of [-1.25, 1.25]) { k.box([116, 0.12, 0.3], [0, 0.18, track + z], STEEL, { r: 0 }); k.box([116, 0.12, 0.14], [0, 0.28, track + z], '#D5DDE8', { r: 0 }); }
      lawn(c, { h: [-18, 1], count: 260, color: '#6CB53C', skip: (x, z) => Math.abs(x) < 4.7 || Math.abs(z - track) < 2.7 });
      place('crossing_gate', -4.5, track + 3.3, 0, { w: 7.2 });
      place('crossing_gate', 4.5, track - 3.3, Math.PI, { w: 7.2 });
      place('crossing_signal', 4.9, track + 3.3, 0, { y: -0.7 });
      place('crossing_signal', -5.4, track - 3.3);
      const poles = [-34, -20, -7.5, 7.5, 20, 34];
      for (const x of poles) place('utility_pole', x, track - 5.4);
      for (let i = 1; i < poles.length; i += 1) for (const dx of [-1.3, 1.3]) {
        const at = (t) => [lerp(poles[i - 1], poles[i], t) + dx, 9.7 - 2.6 * t * (1 - t), track - 5.4];
        for (let part = 0; part < 6; part += 1) k.rod(at(part / 6), at((part + 1) / 6), 0.022, DARK, { sides: 4, layer: 'wall' });
      }
      place('stop_sign', -6.3, -4.6);
      benchSeat(c, 7.6, -3.4);
      place('picket_fence', -19, -3.4, 0, { w: 10 });
      place('picket_fence', 10.4, -3.4, 0, { w: 10 });
      for (const [x, z, kind] of [[-12, -16, 'round'], [11, -15.5, 'round'], [-23, -18, 'tall'], [22, -19, 'round'], [15.5, -4.8, 'blossom']]) place('tree', x, z, 0, { size: 1.3, kind });
      for (const [x, z] of [[-11, -11], [13.5, -11], [-8.8, -1.5]]) place('bush', x, z);
      houses(c, -24, [[-16, { w: 8, h: 5.6, wall: '#F4D9A0' }], [17, { w: 8, h: 5.6, wall: '#C4633F', style: 'brick', shutters: '#F7F1E0' }]]);
    },
  },

  /* ---- Nature ---- */
  beach: {
    label: 'Beach', kind: 'sunny', far: 'coast', ground: '#F0CF85', lamps: YARD_LAMPS, camera: { zoom: 1.24, y: 2.1 },
    palette: { wall: '#F4D9A0', floor: '#F0CF85', wood: OAK, accents: [red, blue, yellow, teal, orange] },
    build(c) {
      const { k, p, place, time, dice } = c;
      const sea = { day: ['#1E86C8', '#3FC0D8', '#FFFFFF'], sunset: ['#6A5AA0', '#E09A78', '#FFE3CC'], night: ['#16285C', '#2F5088', '#A9BEE8'] }[time];
      // Water in bands that get lighter towards the sand, and white surf with a wavy edge.
      k.flat([240, 100], [0, -62], sea[0], 1, 'none');
      k.fade([[-120, 0.002, -12], [120, 0.002, -12], [120, 0.002, -40], [-120, 0.002, -40]], sea[1], sea[0], 'glow');
      for (let i = 0; i < 46; i += 1) {
        const x = (i - 23) * 1.5;
        const z = -11.4 + Math.sin(i * 0.9) * 0.35;
        k.disc(1.3, [x, z], '#DDB76C', 1, 0.7);
        k.disc(1.16, [x, z - 0.3], sea[2], 3, 0.7);
        k.disc(1.16, [x, z - 0.75], sea[1], 4, 0.7);
      }
      for (let i = 0; i < 26; i += 1) k.box([lerp(1.5, 4, scatter(i, 2)), 0.05, 0.14], [lerp(-26, 26, scatter(i, 3)), 0.01, lerp(-34, -14, scatter(i, 4))], sea[2], { layer: 'floor' });
      for (let i = 0; i < 60; i += 1) k.flat([lerp(0.7, 1.8, scatter(i, 5)), 0.08], [lerp(-16, 16, scatter(i, 6)), lerp(-9.5, 2, scatter(i, 7))], '#DDB76C', 2, 'none');
      // An island, a sailing boat and the headland.
      k.ball([11, 5, 3], [-24, 0, -72], mix('#4FA63C', c.sky.low, 0.35), { layer: 'glow' });
      k.ball([8, 3.4, 3], [-15, 0, -72], mix('#4FA63C', c.sky.low, 0.42), { layer: 'glow' });
      k.at(dice.pick([8, 11]), 0, -34, 0, () => {
        k.box([4, 0.7, 1], [0, 0.1, 0], '#F7F1E0', { r: 0.2 });
        k.rod([0, 0.8, 0], [0, 6, 0], 0.08, '#8A5330');
        for (const [points, color] of [[[[0.2, 1.1], [2.3, 1.1], [0.2, 5.8]], '#F7F7F2'], [[[-0.2, 1.1], [-1.5, 1.1], [-0.2, 5]], p.a]]) k.push('solid', new THREE.ExtrudeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y))), { depth: 0.05, bevelEnabled: false }), null, color, 'none');
      });
      place('parasol', -5.5, -4.6, 0, { color: p.a });
      chairSeat(c, 'deck_chair', -4.3, -4.5, 0.25, { color: p.b });
      place('lifeguard_tower', 7, -7.6, -0.3);
      place('tree', -9.6, -7.4, 0, { kind: 'palm', size: 1.15 });
      place('tree', 11.6, -5.8, 0, { kind: 'palm', size: 1.2 });
      place('sandcastle', 4.4, -3.6);
      k.at(5.9, 0, -2.2, 0.3, () => { for (let i = 0; i < 6; i += 1) k.box([0.34, 0.04, 2.6], [(i - 2.5) * 0.34, 0, 0], i % 2 ? '#F7F1E0' : p.d, { layer: 'floor', r: 0 }); });
      k.ball([0.42, 0.42, 0.42], [-2.9, 0.42, -5.4], p.c);
      place('rock', -12, -10.2, 0, { size: 1.6 });
      place('rock', 14, -10.6, 0.5, { size: 1.9 });
    },
  },
  forest: {
    label: 'Forest', kind: 'sunny', far: 'forest', ground: '#4F9A38', lamps: [[4.8, 1.6, -4.4], [-5, 5, -4]], camera: { zoom: 1.2, y: 2 },
    palette: { wall: '#6CB53C', floor: '#C79A62', wood: OAK, accents: [orange, red, yellow, blue, green] },
    build(c) {
      const { k, p, place, setSeat } = c;
      k.disc(8.4, [0, -2.6], '#A9824E', 1, 0.5);
      k.disc(8, [0, -2.6], '#C79A62', 2, 0.48);
      for (const [x, z, kind, size] of [
        [-8.8, -5.4, 'round', 1.5], [-5.4, -9.4, 'pine', 1.45], [-2.3, -12, 'birch', 1.5], [1.2, -11.2, 'pine', 1.6], [4.4, -12.6, 'round', 1.6], [8.3, -8.4, 'pine', 1.5],
        [11.4, -5.6, 'round', 1.5], [-12.6, -9.6, 'pine', 1.7], [14.4, -11, 'birch', 1.5], [-9.4, -14.6, 'round', 1.7], [10.6, -15.4, 'pine', 1.8], [-16, -5, 'birch', 1.5], [17.5, -6, 'pine', 1.6], [-1, -17, 'round', 1.9], [5.6, -18, 'pine', 1.9], [-5.8, -18, 'pine', 1.9],
      ]) place('tree', x, z, 0, { kind, size });
      place('tent', 6.9, -5.2, -0.45, { color: p.a });
      place('campfire', 3.9, -3.6);
      place('log', -4.4, -4.6, 0.1);
      setSeat(-4.4, -4.15, 0.1);
      place('mushrooms', -6.6, -2.6);
      place('mushrooms', 7.2, -1.8, 0.5);
      place('rock', -2, -7.4, 0.3, { size: 1.1 });
      place('rock', 9.4, -3.4, 0.8);
      for (const [x, z] of [[-7.2, -7.2], [2.6, -8.4], [10, -6.4], [-11.4, -3.4]]) place('bush', x, z, 0, { color: '#3F9647' });
      place('wood_sign', 1.5, -6.6, -0.1, { words: 'CAMP' });
      lawn(c, { h: [-15, 1.5], count: 320, color: '#56A33A', skip: (x, z) => Math.hypot(x / 8.2, (z + 2.6) / 4) < 1 });
    },
  },
  mountain_lake: {
    label: 'Mountain lake', kind: 'sunny', far: 'lake', ground: '#63B83C', lamps: YARD_LAMPS, camera: { zoom: 1.24, y: 2.1 },
    palette: { wall: '#8C9DB8', floor: OAK, wood: OAK, accents: [red, blue, yellow, green, orange] },
    build(c) {
      const { k, place, time } = c;
      const water = { day: ['#2E93C4', '#64C0DC'], sunset: ['#7A64A4', '#E2A07E'], night: ['#1B2F66', '#3A5A94'] }[time];
      k.disc(36, [0, -34], '#C9B582', 1, 0.78);
      k.disc(35.4, [0, -34], water[0], 2, 0.78);
      k.fade([[-22, 0.004, -8], [22, 0.004, -8], [30, 0.004, -26], [-30, 0.004, -26]], water[1], water[0], 'glow');
      for (let i = 0; i < 24; i += 1) k.flat([lerp(1, 3.4, scatter(i, 2)), 0.1], [lerp(-22, 22, scatter(i, 3)), lerp(-30, -9, scatter(i, 4))], '#E6F8FF', 6, 'none');
      // The jetty.
      for (let i = 0; i < 12; i += 1) k.box([2.6, 0.12, 0.72], [2.7, 0.42, -5.2 - i * 0.76], i % 2 ? '#C98A4B' : '#B97A3E', { r: 0.02 });
      for (const x of [1.45, 3.95]) for (const z of [-5.4, -8.6, -11.8, -13.8]) { k.cyl([0.15, 0.17, 1.6], [x, -0.1, z], '#8A5330'); k.cyl([0.18, 0.18, 0.12], [x, 1.2, z], '#F7F1E0'); }
      place('rowboat', 6.4, -9.2, 0.35, { y: -0.15 });
      place('wood_sign', -0.5, -5.4, 0.08, { words: 'LAKE' });
      place('log', -4.6, -4.4, 0.1);
      c.setSeat(-4.6, -3.95, 0.1);
      place('crates', 5.6, -4.4, 0.2);
      for (const [x, z, kind, size] of [[-9.4, -6.2, 'pine', 1.6], [-12.6, -8.4, 'round', 1.4], [11, -6.2, 'pine', 1.5], [14.2, -8, 'birch', 1.5], [-16.5, -6, 'pine', 1.8], [17.6, -6.4, 'pine', 1.7]]) place('tree', x, z, 0, { kind, size });
      for (const [x, z] of [[-7, -6.8], [8.2, -5.6], [-2.6, -6.9]]) place('rock', x, z, x, { size: 1 });
      // Reeds along the shore.
      for (let i = 0; i < 34; i += 1) {
        const [x, h] = [lerp(-14, 14, scatter(i, 31)), lerp(0.9, 1.9, scatter(i, 32))];
        if (x > 0.8 && x < 4.6) continue;
        const z = -7 - Math.cos(x / 14) * 0.9 + scatter(i, 33) * 0.6;
        k.rod([x, 0, z], [x + 0.1, h, z], 0.03, '#3F8A3A', { sides: 5, layer: 'floor' });
        if (i % 2) k.ball([0.07, 0.24, 0.07], [x + 0.1, h, z], '#8A5330');
      }
      lawn(c, { h: [-6.4, 1.5], count: 200, skip: (x, z) => Math.abs(x) < 3.4 && z > -3.4 });
      place('bush', -11.6, -4.6);
    },
  },
};

/** The Environment menu's sections. */
export const LOCATION_SECTIONS = {
  Home: ['living_room', 'kitchen', 'dining_room', 'bedroom', 'kids_room', 'bathroom', 'garage', 'front_yard', 'backyard'],
  School: ['classroom', 'school_hallway', 'school_cafeteria', 'library', 'science_lab', 'principal_office', 'school_gym', 'restroom', 'school_gate', 'playground', 'sports_field'],
  'Shops & work': ['supermarket', 'toy_shop', 'bakery', 'cafe', 'restaurant', 'office', 'meeting_room', 'police_station', 'hospital_room', 'cinema_hall', 'gym'],
  'Town & outdoors': ['city_street', 'village_square', 'alley', 'park', 'train_station', 'railway_crossing', 'beach', 'forest', 'mountain_lake'],
};

/** The fixed colors of a location, with a story's own wall color if it has one. */
export function paletteOf(location, wallColor) {
  const { wall, accents, wood = OAK, trim = '#F6E9CC', floor } = LOCATIONS[location].palette;
  const [a, b, c, d, e] = accents;
  return { floor, wood, trim, a, b, c, d, e, accents, wall: wallColor ? wallTint(wallColor) : wall };
}
