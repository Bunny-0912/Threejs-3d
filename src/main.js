import { AnimationController } from './animation.js';
import { bitrateFor, FORMATS } from './config.js';
import {
  characterPreset, OUTFIT_STYLES, randomOutfit, setHairPreview, setLookPreview, SKIN_COLORS,
} from './engine/characterSystem/characterPresets.js';
import { HAIR_COLORS, HAIR_STYLES, HATS } from './engine/characterSystem/headwear.js';
import { exportVideo } from './export/index.js';
import { createDemoScene } from './scene/demoScene.js';
import { newEpisodeSeed } from './scenes/environments.js';
import { Stage } from './stage.js';

const $ = (id) => document.getElementById(id);
const ui = {
  stage: $('stage'),
  canvas: $('scene'),
  play: $('play'),
  scrubber: $('scrubber'),
  time: $('time'),
  settings: $('settings'),
  duration: $('duration'),
  fps: $('fps'),
  characterField: $('character-field'),
  character: $('character'),
  hairStyleField: $('hair-style-field'),
  hairStyle: $('hair-style'),
  hairColorField: $('hair-color-field'),
  hairColor: $('hair-color'),
  hairSwatches: $('hair-swatches'),
  skinColorField: $('skin-color-field'),
  skinColor: $('skin-color'),
  skinSwatches: $('skin-swatches'),
  outfitStyleField: $('outfit-style-field'),
  outfitStyle: $('outfit-style'),
  outfitColorsField: $('outfit-colors-field'),
  topColor: $('top-color'),
  pantsColor: $('pants-color'),
  shoeColor: $('shoe-color'),
  randomizeOutfit: $('randomize-outfit'),
  resetOutfit: $('reset-outfit'),
  expressionField: $('expression-field'),
  expression: $('expression'),
  actionField: $('action-field'),
  action: $('action'),
  vehicleField: $('vehicle-field'),
  vehicle: $('vehicle'),
  vehicleColorField: $('vehicle-color-field'),
  vehicleColor: $('vehicle-color'),
  environmentField: $('environment-field'),
  environment: $('environment'),
  timeOfDayField: $('time-of-day-field'),
  timeOfDay: $('time-of-day'),
  episodeSeedField: $('episode-seed-field'),
  episodeSeed: $('episode-seed'),
  newVariation: $('new-variation'),
  life: $('life'),
  export: $('export'),
  progress: $('progress'),
  status: $('status'),
  save: $('save'),
};

const stage = new Stage(ui.canvas, createDemoScene);
const animation = new AnimationController({
  duration: Number(ui.duration.value),
  fps: Number(ui.fps.value),
  onFrame: showFrame,
});

// Start with the shape that suits the screen.
let format = window.innerHeight > window.innerWidth ? '9:16' : '16:9';
let exportAbort = null; // Set while a video is being exported.
let downloadUrl = null;

// The hero's blinking, glancing, talking and breathing. Scenes without him have none.
const life = stage.content.scene.getObjectByName('hero')?.userData.life;

/* Preview */

/** Draws the video at `time` seconds, for the preview and the export alike. */
function renderAt(time) {
  if (life) life.time = time;
  stage.render(time);
}

function showFrame(frame) {
  renderAt(animation.timeOf(frame));
  ui.scrubber.value = frame;
  ui.time.value = `${animation.timeOf(frame).toFixed(2)} / ${animation.duration} s`;
  ui.scrubber.setAttribute('aria-valuetext', `${animation.timeOf(frame).toFixed(2)} seconds`);
}

/** Fits the canvas into the available space, keeping the video's shape. */
function layout() {
  const { width, height } = FORMATS[format];
  const scale = Math.min(ui.stage.clientWidth / width, ui.stage.clientHeight / height);
  const cssWidth = Math.max(1, Math.floor(width * scale));
  const cssHeight = Math.max(1, Math.floor(height * scale));
  ui.canvas.style.width = `${cssWidth}px`;
  ui.canvas.style.height = `${cssHeight}px`;

  // While exporting, the drawing buffer belongs to the exporter.
  if (exportAbort) return;
  const density = Math.min(window.devicePixelRatio, 2);
  const bufferScale = Math.min(1, scale * density);
  stage.setBufferSize(Math.round(width * bufferScale), Math.round(height * bufferScale));
  showFrame(animation.frame);
}

function setPlaying(playing) {
  if (playing) animation.play();
  else animation.pause();
  ui.play.setAttribute('aria-label', playing ? 'Pause' : 'Play');
}

function applyTiming() {
  const duration = Number(ui.duration.value);
  stage.setDuration(duration);
  animation.configure({ duration, fps: Number(ui.fps.value) });
  ui.scrubber.max = animation.frameCount - 1;
  showFrame(animation.frame);
}

function loop(now) {
  requestAnimationFrame(loop);
  if (!exportAbort) animation.tick(now);
}

/* Export */

function setStatus(message, isError = false) {
  ui.status.textContent = message;
  ui.status.classList.toggle('error', isError);
}

function setExporting(exporting) {
  ui.settings.disabled = exporting;
  ui.play.disabled = exporting;
  ui.scrubber.disabled = exporting;
  ui.progress.hidden = !exporting;
  ui.export.textContent = exporting ? 'Cancel' : 'Render & Download Video';
  ui.export.classList.toggle('cancel', exporting);
}

function clearDownload() {
  if (downloadUrl) URL.revokeObjectURL(downloadUrl);
  downloadUrl = null;
  ui.save.hidden = true;
}

function offerDownload(blob, filename) {
  downloadUrl = URL.createObjectURL(blob);
  ui.save.href = downloadUrl;
  ui.save.download = filename;
  ui.save.hidden = false;
  ui.save.click();
}

async function startExport() {
  const { fps, frameCount } = animation;
  const size = FORMATS[format];
  const resumeFrame = animation.frame;

  setPlaying(false);
  clearDownload();
  exportAbort = new AbortController();
  setExporting(true);
  setStatus('Preparing…');
  ui.progress.value = 0;
  const startedAt = performance.now();

  try {
    await stage.ready; // Never export frames with missing artwork.
    exportAbort.signal.throwIfAborted();
    stage.setOutputSize(size);
    const video = await exportVideo({
      canvas: ui.canvas,
      ...size,
      fps,
      frameCount,
      bitrate: bitrateFor(size, fps),
      signal: exportAbort.signal,
      renderFrame: (index) => renderAt(animation.timeOf(index)),
      onProgress: (done) => {
        ui.progress.value = done / frameCount;
        const secondsLeft = (((performance.now() - startedAt) / done) * (frameCount - done)) / 1000;
        // Announcing every frame would flood screen readers.
        if (done % 10 === 0 || done === frameCount) {
          setStatus(
            done === frameCount
              ? 'Finishing the file…'
              : `Frame ${done} of ${frameCount}${done > 0 ? `, about ${Math.ceil(secondsLeft)} s left` : ''}`,
          );
        }
      },
    });

    offerDownload(
      video.blob,
      `video-${size.width}x${size.height}-${fps}fps.${video.extension}`,
    );
    const megabytes = (video.blob.size / 1e6).toFixed(1);
    setStatus(
      video.slow
        ? `Saved (${video.label}, ${megabytes} MB). This device was too slow to record at full speed, so the video runs longer than planned.`
        : `Saved (${video.label}, ${megabytes} MB)`,
    );
  } catch (error) {
    if (exportAbort.signal.aborted) {
      setStatus('Export canceled');
    } else {
      console.error(error);
      setStatus(`Export failed: ${error.message}`, true);
    }
  } finally {
    exportAbort = null;
    setExporting(false);
    animation.frame = resumeFrame;
    layout();
  }
}

/* Events */

ui.play.addEventListener('click', () => setPlaying(!animation.playing));

ui.scrubber.addEventListener('input', () => {
  setPlaying(false);
  animation.seek(Number(ui.scrubber.value));
});

ui.duration.addEventListener('change', applyTiming);
ui.fps.addEventListener('change', applyTiming);

// Scenes without a character simply have none of these menus.
const { characters } = stage.content;
if (characters) {
  for (const [title, cast] of Object.entries(characters)) {
    const section = document.createElement('optgroup');
    section.label = title;
    for (const { name, label } of cast) section.append(new Option(label, name));
    ui.character.add(section);
  }
  ui.character.selectedIndex = 0; // Browsers may restore the last choice on reload.
  ui.characterField.hidden = false;

  const readable = (name) => {
    const label = name.replaceAll('_', ' ');
    return label[0].toUpperCase() + label.slice(1);
  };
  ui.hairStyle.add(new Option('None (bald)', 'none'));
  for (const [title, names] of [['Hairstyles', Object.keys(HAIR_STYLES)], ['Caps', Object.keys(HATS)]]) {
    const section = document.createElement('optgroup');
    section.label = title;
    for (const name of names) section.append(new Option(readable(name), name));
    ui.hairStyle.add(section);
  }
  /** A row of color buttons. Returns a function that marks the one in use. */
  const addSwatches = (row, colors, choose) => {
    const swatches = Object.entries(colors).map(([label, color]) => {
      const swatch = document.createElement('button');
      swatch.type = 'button';
      swatch.title = label;
      swatch.setAttribute('aria-label', label);
      swatch.style.setProperty('--swatch', color);
      swatch.addEventListener('click', () => choose(color));
      row.append(swatch);
      return { swatch, color };
    });
    return (current) => {
      for (const { swatch, color } of swatches) {
        swatch.setAttribute('aria-pressed', color.toLowerCase() === current?.toLowerCase());
      }
    };
  };
  for (const [label, color] of Object.entries(HAIR_COLORS)) ui.hairColor.add(new Option(label, color));
  const markHair = addSwatches(ui.hairSwatches, HAIR_COLORS, (color) => {
    ui.hairColor.value = color;
    recast();
  });
  const markSwatch = () => {
    const { hair, hairColor } = characterPreset(ui.character.value);
    markHair(hair === 'none' ? null : hairColor);
  };
  /** Shows the chosen character with the chosen hair. */
  function recast() {
    setHairPreview({ style: ui.hairStyle.value, color: ui.hairColor.value });
    stage.content.setCharacter(ui.character.value);
    markSwatch();
    showLook();
    showFrame(animation.frame);
  }

  // Skin and clothes are chosen apart: neither ever changes the other.
  let skinColor = null;
  let outfit = {}; // Only what was chosen here. The rest is the character's own.
  const markSkin = addSwatches(ui.skinSwatches, SKIN_COLORS, (color) => {
    skinColor = color;
    applyLook();
  });
  const outfitOption = (style, bottoms) => (OUTFIT_STYLES[style].bottoms.length > 1 ? `${style}:${bottoms}` : style);
  for (const [style, { label, bottoms }] of Object.entries(OUTFIT_STYLES)) {
    for (const kind of bottoms) {
      const legs = { long: 'jeans', shorts: 'shorts', skirt: 'skirt' }[kind];
      ui.outfitStyle.add(new Option(bottoms.length > 1 ? `${label} & ${legs}` : label, outfitOption(style, kind)));
    }
  }
  /** Brings the controls in line with what the character wears. */
  function showLook() {
    const worn = characterPreset(ui.character.value);
    ui.skinColor.value = worn.skinColor;
    markSkin(worn.skinColor);
    ui.outfitStyle.value = outfit.outfitStyle ? outfitOption(worn.outfitStyle, worn.bottoms) : '';
    for (const key of ['topColor', 'pantsColor', 'shoeColor']) ui[key].value = worn[key];
  }
  function applyLook() {
    setLookPreview({ skinColor, ...outfit });
    stage.content.scene.getObjectByName('hero').userData.refreshLook();
    showLook();
    showFrame(animation.frame);
  }
  ui.skinColor.addEventListener('input', () => {
    skinColor = ui.skinColor.value;
    applyLook();
  });
  ui.outfitStyle.addEventListener('change', () => {
    const [outfitStyle, bottoms] = ui.outfitStyle.value.split(':');
    outfit = { ...outfit, outfitStyle, bottoms };
    applyLook();
  });
  for (const key of ['topColor', 'pantsColor', 'shoeColor']) {
    ui[key].addEventListener('input', () => {
      outfit = { ...outfit, [key]: ui[key].value };
      applyLook();
    });
  }
  ui.randomizeOutfit.addEventListener('click', () => {
    outfit = randomOutfit();
    applyLook();
  });
  ui.resetOutfit.addEventListener('click', () => {
    outfit = {};
    applyLook();
  });
  showLook();
  for (const field of [ui.skinColorField, ui.outfitStyleField, ui.outfitColorsField]) field.hidden = false;

  for (const menu of [ui.hairStyle, ui.hairColor]) menu.selectedIndex = 0;
  for (const menu of [ui.character, ui.hairStyle, ui.hairColor]) menu.addEventListener('change', recast);
  markSwatch();
  ui.hairStyleField.hidden = false;
  ui.hairColorField.hidden = false;
}

const { expressions } = stage.content;
if (expressions) {
  for (const name of expressions) {
    ui.expression.add(new Option(name[0].toUpperCase() + name.slice(1), name));
  }
  ui.expressionField.hidden = false;
  ui.expression.addEventListener('change', () => {
    stage.content.setExpression(ui.expression.value || null);
    showFrame(animation.frame);
  });
}

/** Chooses a vehicle, or none with ''. It starts out in its own color. */
function chooseVehicle(name) {
  ui.vehicle.value = name;
  stage.content.setVehicle(name || null);
  ui.vehicleColor.disabled = !name;
  if (name) ui.vehicleColor.value = stage.content.vehicleColor;
}

const { actions, vehicles } = stage.content;
if (actions) {
  for (const [title, names] of Object.entries(actions)) {
    const section = document.createElement('optgroup');
    section.label = title;
    for (const name of names) {
      const label = name.replaceAll('_', ' ');
      section.append(new Option(label[0].toUpperCase() + label.slice(1), name));
    }
    ui.action.add(section);
  }
  ui.actionField.hidden = false;
  ui.action.addEventListener('change', () => {
    if (vehicles) chooseVehicle(''); // He gets out first.
    stage.content.setAction(ui.action.value || null);
    // Start at its beginning: some actions only happen once.
    animation.seek(0);
  });
}

if (vehicles) {
  for (const [title, models] of Object.entries(vehicles)) {
    const section = document.createElement('optgroup');
    section.label = title;
    for (const { name, label } of models) section.append(new Option(label, name));
    ui.vehicle.add(section);
  }
  ui.vehicle.selectedIndex = 0;
  ui.vehicleField.hidden = false;
  ui.vehicleColorField.hidden = false;
  ui.vehicle.addEventListener('change', () => {
    chooseVehicle(ui.vehicle.value);
    showFrame(animation.frame);
  });
  ui.vehicleColor.addEventListener('input', () => {
    stage.content.setVehicleColor(ui.vehicleColor.value);
    showFrame(animation.frame);
  });
}

const { environments, timesOfDay } = stage.content;
if (environments) {
  for (const [title, places] of Object.entries(environments)) {
    const options = places.map(({ name, label }) => new Option(label, name));
    if (title) {
      const section = document.createElement('optgroup');
      section.label = title;
      section.append(...options);
      ui.environment.add(section);
    } else ui.environment.append(...options);
  }
  for (const [name, label] of Object.entries(timesOfDay)) ui.timeOfDay.add(new Option(label, name));

  // The episode is remembered, so that all parts of a video get the same set, even when
  // they are made on different days.
  const STORED = 'episode';
  function showEnvironment() {
    const { location, seed, timeOfDay } = stage.content.environment;
    ui.environment.value = location;
    ui.timeOfDay.value = timeOfDay;
    ui.episodeSeed.value = seed;
  }
  function chooseEnvironment(options) {
    stage.content.setEnvironment(options);
    const { location, seed, timeOfDay } = stage.content.environment;
    try {
      localStorage.setItem(STORED, JSON.stringify({ location, seed, timeOfDay }));
    } catch {
      // Storage is off: the episode then lasts until the page is closed.
    }
    showEnvironment();
    showFrame(animation.frame);
  }
  try {
    const stored = JSON.parse(localStorage.getItem(STORED));
    if (stored) stage.content.setEnvironment(stored);
  } catch {
    // Nothing usable was stored: start with the default.
  }
  showEnvironment();

  ui.environment.addEventListener('change', () => chooseEnvironment({ location: ui.environment.value }));
  ui.timeOfDay.addEventListener('change', () => chooseEnvironment({ timeOfDay: ui.timeOfDay.value }));
  ui.episodeSeed.addEventListener('change', () => {
    const seed = ui.episodeSeed.value.trim();
    if (seed) chooseEnvironment({ seed });
    else showEnvironment(); // An episode always has one.
  });
  ui.newVariation.addEventListener('click', () => {
    chooseEnvironment({ seed: newEpisodeSeed(stage.content.environment.seed) });
  });
  for (const field of [ui.environmentField, ui.timeOfDayField, ui.episodeSeedField]) field.hidden = false;
}

if (life) {
  for (const input of ui.life.querySelectorAll('[data-life]')) {
    const key = input.dataset.life;
    const property = input.type === 'checkbox' ? 'checked' : 'valueAsNumber';
    input[property] = life[key];
    input.addEventListener('input', () => {
      life[key] = input[property];
      showFrame(animation.frame);
    });
  }
  ui.life.hidden = false;
}

document.querySelectorAll('input[name="format"]').forEach((input) => {
  input.checked = input.value === format;
  input.addEventListener('change', () => {
    format = input.value;
    layout();
  });
});

ui.export.addEventListener('click', () => {
  if (exportAbort) exportAbort.abort();
  else startExport();
});

document.addEventListener('keydown', (event) => {
  if (event.code !== 'Space' || exportAbort) return;
  if (event.target.closest('button, select, summary, a, input[type="radio"], input[type="checkbox"], input[type="color"], input[type="text"]')) return;
  event.preventDefault();
  setPlaying(!animation.playing);
});

/* Start */

applyTiming();
stage.ready.then(
  () => {
    if (!exportAbort) showFrame(animation.frame);
  },
  (error) => {
    console.error(error);
    setStatus(`The scene failed to load: ${error.message}`, true);
  },
);
new ResizeObserver(layout).observe(ui.stage);
layout();
setPlaying(!window.matchMedia('(prefers-reduced-motion: reduce)').matches);
requestAnimationFrame(loop);
