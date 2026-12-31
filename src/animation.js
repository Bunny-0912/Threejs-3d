/**
 * Deterministic clock. Time only ever takes the values frame / fps, so the
 * preview, the scrubber and the exporter all show identical frames.
 */
export class AnimationController {
  constructor({ duration, fps, onFrame }) {
    this.duration = duration;
    this.fps = fps;
    this.onFrame = onFrame;
    this.frame = 0;
    this.playing = false;
    this.anchor = null;
  }

  get frameCount() {
    return Math.max(1, Math.round(this.duration * this.fps));
  }

  get time() {
    return this.frame / this.fps;
  }

  timeOf(frame) {
    return frame / this.fps;
  }

  /** Changes duration or fps, keeping the relative playhead position. */
  configure({ duration = this.duration, fps = this.fps }) {
    const progress = this.frame / this.frameCount;
    this.duration = duration;
    this.fps = fps;
    this.seek(Math.round(progress * this.frameCount));
  }

  seek(frame) {
    this.frame = Math.min(Math.max(0, frame), this.frameCount - 1);
    this.anchor = null;
    this.onFrame(this.frame);
  }

  play() {
    this.playing = true;
    this.anchor = null;
  }

  pause() {
    this.playing = false;
  }

  /** Advances the looping preview. `now` is in milliseconds. */
  tick(now) {
    if (!this.playing) return;
    if (this.anchor === null) this.anchor = now - this.time * 1000;
    const elapsedFrames = Math.floor(((now - this.anchor) / 1000) * this.fps + 1e-6);
    const next = Math.max(0, elapsedFrames) % this.frameCount;
    if (next === this.frame) return;
    this.frame = next;
    this.onFrame(next);
  }
}
