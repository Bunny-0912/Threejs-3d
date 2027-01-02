# Threejs-3d

A video generator that runs in the browser. It previews an animated 3D scene and exports it as an MP4, on phones and desktops, with nothing uploaded to a server.

Built with [Three.js](https://threejs.org), [GSAP](https://gsap.com), [mp4-muxer](https://github.com/Vanilagy/mp4-muxer) and [Vite](https://vite.dev).

## Getting started

Requires Node.js 20.19+ or 22.12+.

```bash
npm install
npm run dev
```

| Command           | What it does                         |
| ----------------- | ------------------------------------ |
| `npm run dev`     | Start the dev server with hot reload |
| `npm run build`   | Build for production into `dist/`    |
| `npm run preview` | Serve the production build locally   |

WebCodecs only works on `https://` pages and `localhost`. If you open the dev server from a phone over plain `http://`, exports use the WebM fallback.

## Output

| Format         | Size        |
| -------------- | ----------- |
| 16:9 (YouTube) | 1920 × 1080 |
| 9:16 (Shorts)  | 1080 × 1920 |
| 1:1 (Square)   | 1080 × 1080 |

Videos are 5 to 60 seconds long, at 30 or 60 fps, and have no sound.

- **MP4 through WebCodecs** is used wherever the browser supports it. Frames are encoded one at a time with exact timestamps, so a slow device takes longer but the video is identical in length and smoothness.
- **MediaRecorder** is the automatic fallback, usually producing WebM. It records in real time, so keep the tab open. If the device cannot keep up, every frame is kept but the video runs longer. Some players cannot show the length of these files or seek in them.

## Make your own video

Replace `src/scene/demoScene.js`. Everything drawn must depend only on the `time` passed to `update(time)`: no `Math.random()`, clocks or accumulated deltas. That is what keeps the preview and the export identical. If the scene loads anything first, return a `ready` promise and exports wait for it.

## Automatic episodes

`npm run episode` turns a storyboard and your own voiceover recordings into a finished episode with camera work, lip-sync, music and sound effects, without opening a browser window.

```bash
npm run episode -- --plan
```

```bash
npm run episode -- --preview 1   # a part in 720p with its contact sheet
npm run episode -- --approve 1   # lock it
npm run episode -- --status      # what comes next
npm run episode -- --final
```

It needs `ffmpeg` and Playwright with Chromium. See [CLAUDE.md](CLAUDE.md) for the storyboard format and every setting.

## The hero

`src/engine/characterSystem/heroCharacter.js` builds the 3D toon hero, and `src/scene/demoScene.js` tells his story.

```js
const hero = createHeroCharacter();
scene.add(hero.object);

// In update(time):
hero.setPose({ x: 1, turn: 0.4, headTilt: 0.1, rightY: 1.1 }); // See REST_POSE for every setting.
hero.setExpression('shocked');
```

**Expressions**: `happy` (default), `smug`, `excited`, `shocked`, `determined`, `angry`. To change them during the video, edit `EXPRESSION_KEYFRAMES` in the demo scene:

```js
const EXPRESSION_KEYFRAMES = [
  { at: 0, expression: 'happy' },
  { at: 2.9, expression: 'shocked' }, // Seconds into the 10 s story.
];
```

The Expression menu overrides the story with one face for the whole video, in the preview and the export. Choose "Follow story" to go back.

### The cast

The Character menu swaps the hero for anyone in `src/engine/characterSystem/characterPresets.js`. In code:

```js
const grandma = createHeroCharacter('grandma');
```

- **Hero & friends**: `hero`, `friend_blue`, `friend_red`, `friend_yellow`, `friend_orange`, `friend_purple`, `friend_cyan`, `friend_pink`, `friend_monochrome`
- **Family**: `dad`, `mom`, `elder_brother`, `elder_sister`, `younger_brother`, `younger_sister`, `grandpa`, `grandma`
- **School & city**: `teacher`, `police`, `villain`, `delivery_boy`

Everyone shares the hero's body, so every action, prop and expression works for all of them. To add someone, add a preset with an `ageStage` (`kid`, `teen`, `adult`, `elderly`), a hairstyle and an outfit.

### Vehicles

The Vehicle menu puts the character at the wheel of one of 16 American vehicles from `src/props/vehicles.js`, and Vehicle Color repaints it. The camera, shadows and background adapt to the vehicle and the format. Choosing an action gets the character out again.

- **Everyday cars**: `sedan`, `suv`, `pickup_truck`, `sports_car`, `limousine`
- **Emergency**: `usa_police_car`, `ambulance`, `fire_truck`
- **School, transit & delivery**: `yellow_school_bus`, `city_bus`, `taxi`, `delivery_van`, `semi_truck`
- **Two-wheelers**: `bicycle`, `motorcycle`, `delivery_scooter`

```js
const taxi = createVehicle('taxi');
scene.add(taxi.object);

// In update(time), instead of hero.setPose():
const bounds = driveVehicle(taxi, hero, time, yaw);
const { position, target } = frameBox(bounds, { yaw, elevation: 0.15, aspect: camera.aspect, fov: camera.fov });
```

In a street, a yard or the garage, the vehicle stays in the chosen environment. The other rooms have no space for one, so it is shown on the open field.

Vehicles are measured against a teen 1.65 units tall and enlarged to the size of the characters on stage. Call `leaveVehicle(hero)` when the ride is over.

### 2.5D characters

`src/engine/characterSystem/characterBase.js` draws 2.5D characters as SVG and stands them in the 3D scene on planes that face the camera and cast real shadows.

```js
const hero = createCharacter({
  character: 'hero_green_hoodie',
  preset: 'teen',
  expression: 'happy',
  expressions: ['happy', 'smug', 'shocked'], // Everything setExpression() will use.
});
scene.add(hero.mesh);
await hero.ready;

// In update(time), after moving the camera:
hero.setAngle('three_quarter');
hero.setExpression('smug');
hero.faceCamera(camera);
```

- **Presets**: `baby`, `kid`, `teen` (default), `elder`, `bulky`, `slim`
- **Angles**: `front`, `three_quarter`, `side_profile`
- **Expressions**: `neutral` (default), `happy`, `smug`, `shocked`

`createCharacterSVG()` takes the same options and returns the SVG text alone. Keep the main light roughly on the camera's side: a flat character lit edge-on casts only a thin shadow.

## Project structure

- `src/main.js`: interface, preview and export flow
- `src/animation.js`: deterministic frame clock
- `src/stage.js`: renderer and output buffer size
- `src/engine/characterSystem/heroCharacter.js`: 3D hero, body and poses
- `src/engine/characterSystem/characterPresets.js`: the cast, their ages and outfits
- `src/engine/characterSystem/headwear.js`: hair, hats and glasses
- `src/engine/characterSystem/faceTexture.js`: facial expressions
- `src/engine/characterSystem/toon.js`: cel shading, outlines and soft shapes
- `src/engine/characterSystem/characterBase.js`: SVG characters, body presets and 3D planes
- `src/props/vehicles.js`: vehicles, driving and camera framing
- `src/scene/demoScene.js`: demo scene and GSAP keyframes
- `src/export/`: WebCodecs exporter and MediaRecorder fallback
- `src/config.js`: format presets and bitrate

### Environments

The Environment menu puts the characters in one of 40 sets from `src/scenes/locations.js`, each with its own lighting for day, sunset and night.

- **Home (9):** `living_room`, `kitchen`, `dining_room`, `bedroom`, `kids_room`, `bathroom`, `garage`, `front_yard`, `backyard`
- **School (11):** `classroom`, `school_hallway`, `school_cafeteria`, `library`, `science_lab`, `principal_office`, `school_gym`, `restroom`, `school_gate`, `playground`, `sports_field`
- **Shops & work (11):** `supermarket`, `toy_shop`, `bakery`, `cafe`, `restaurant`, `office`, `meeting_room`, `police_station`, `hospital_room`, `cinema_hall`, `gym`
- **Town & outdoors (9):** `city_street`, `village_square`, `alley`, `park`, `train_station`, `railway_crossing`, `beach`, `forest`, `mountain_lake`

The **Episode Seed** arranges furniture and small props. Colors are fixed for each location and never change with it. It stays locked, and the browser remembers it, so parts 1, 2 and 3 of a video match. Write it down to use it in another browser. **New Video Variation** makes a new seed: only press it for a new episode.

Every indoor set and `front_yard` have a hinged door, and the `open_door` action uses it. In code:

```js
const env = createEnvironment();
scene.add(env.object);
env.build({
  location: 'living_room',
  seed: 'EP-1001',
  wallColor: '#A9CFE4',
  timeOfDay: 'night',
  props: { hide: ['rug'], add: [{ type: 'plant', at: [2, -3], color: '#4D96FF' }] },
});

// In update(time):
env.useDoor(hero, time); // Or env.closeDoor().
```

Settings left out stay as they were, except that a new location starts without the last one's `wallColor` and `props`. `env.look` has the colors for the scene's lights, sky and ground. The demo scene applies them: there, call `setEnvironment()` with the same options.
