/** Output sizes in pixels. Even numbers only: H.264 requires them. */
export const FORMATS = {
  '16:9': { width: 1920, height: 1080 },
  '9:16': { width: 1080, height: 1920 },
  '1:1': { width: 1080, height: 1080 },
};

/** Target video bitrate in bits per second. */
export function bitrateFor({ width, height }, fps) {
  return Math.round(width * height * fps * 0.2);
}
