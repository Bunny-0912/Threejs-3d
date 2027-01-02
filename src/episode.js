import '@fontsource/baloo-da-2/700.css';
import '@fontsource/baloo-da-2/800.css';
import { createEpisodeStage } from './story/episodeStage.js';

/*
 * The page that scripts/renderEpisode.mjs films. It has no controls: the script loads a
 * timeline and then asks for one frame after the other.
 */

let stage = null;

/** Prepares an episode: { timeline, width, height, mouth }, see createEpisodeStage(). */
window.loadEpisode = async (options) => {
  stage = await createEpisodeStage(options);
  document.body.replaceChildren(stage.canvas);
};

/** Draws the finished frame at `time` seconds. It depends on nothing else. */
window.seek = (time) => stage.seek(time);

/** Draws a frame and returns it as a base64 JPEG. */
window.captureFrame = (time, quality = 0.95) => {
  stage.seek(time);
  return stage.canvas.toDataURL('image/jpeg', quality).split(',')[1];
};

/**
 * A contact sheet: one small picture for each of `shots`, { time, label }, as a base64 PNG.
 * `width` is that of a picture.
 */
window.captureSheet = (shots, { columns = 6, width = 320 } = {}) => {
  const { canvas } = stage;
  const height = Math.round((width * canvas.height) / canvas.width);
  const caption = 22;
  const sheet = document.createElement('canvas');
  sheet.width = columns * width;
  sheet.height = Math.ceil(shots.length / columns) * (height + caption);
  const ctx = sheet.getContext('2d');
  ctx.fillStyle = '#1B1D36';
  ctx.fillRect(0, 0, sheet.width, sheet.height);
  ctx.font = '13px sans-serif';
  ctx.textBaseline = 'middle';
  shots.forEach(({ time, label }, i) => {
    const [x, y] = [(i % columns) * width, Math.floor(i / columns) * (height + caption)];
    stage.seek(time);
    ctx.drawImage(canvas, x + 1, y + 1, width - 2, height - 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(label, x + 6, y + height + caption / 2, width - 12);
  });
  return sheet.toDataURL('image/png').split(',')[1];
};
