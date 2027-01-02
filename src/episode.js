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
