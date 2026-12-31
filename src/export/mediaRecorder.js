// WebM first; Safari versions without WebM recording get MP4.
const MIME_TYPES = [
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm',
  'video/mp4',
];

export function canUseMediaRecorder() {
  return 'MediaRecorder' in window && 'captureStream' in HTMLCanvasElement.prototype;
}

/**
 * Fallback export. MediaRecorder stamps frames with wall-clock time, so this runs in
 * real time. Every frame is still rendered: a slow device gives a longer video
 * instead of missing frames.
 */
export async function exportWithMediaRecorder(job) {
  const { canvas, fps, frameCount, bitrate, renderFrame, onProgress, signal } = job;
  const mimeType = MIME_TYPES.find((type) => MediaRecorder.isTypeSupported(type));
  if (!mimeType) throw new Error('This browser cannot record video.');

  // Capture exactly the frames we render where the browser allows it.
  let stream = canvas.captureStream(0);
  let [track] = stream.getVideoTracks();
  if (!track.requestFrame) {
    track.stop();
    stream = canvas.captureStream(fps);
    [track] = stream.getVideoTracks();
  }

  const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: bitrate });
  const chunks = [];
  recorder.ondataavailable = ({ data }) => data.size && chunks.push(data);
  const stopped = new Promise((resolve, reject) => {
    recorder.onstop = resolve;
    recorder.onerror = (event) => reject(event.error ?? new Error('Recording failed.'));
  });
  stopped.catch(() => {}); // Reported below; avoids an unhandled rejection if we abort first.

  const interval = 1000 / fps;
  let slowFrames = 0;

  try {
    renderFrame(0); // Warm up, so shader compilation is not recorded.
    recorder.start(1000);
    let due = performance.now();

    for (let index = 0; index < frameCount; index += 1) {
      signal.throwIfAborted();
      if (document.hidden) {
        // Browsers freeze canvas capture in background tabs.
        recorder.pause();
        await untilVisible(signal);
        recorder.resume();
        due = performance.now();
      }

      renderFrame(index);
      track.requestFrame?.();
      onProgress(index + 1);

      due += interval;
      const now = performance.now();
      if (now > due) {
        slowFrames += 1;
        due = now;
      }
      // Always yield to at least one paint, so each frame is captured.
      await nextPaint();
      await sleep(due - performance.now());
    }

    // Capture is asynchronous: let the last frame reach the recorder.
    await nextPaint();
    await sleep(100);
    recorder.stop();
    await stopped;
    signal.throwIfAborted();
  } finally {
    if (recorder.state !== 'inactive') recorder.stop();
    track.stop();
  }

  const extension = mimeType.startsWith('video/mp4') ? 'mp4' : 'webm';
  return {
    blob: new Blob(chunks, { type: mimeType.split(';')[0] }),
    extension,
    label: `${extension === 'mp4' ? 'MP4' : 'WebM'}, recorded in real time`,
    slow: slowFrames > frameCount * 0.1,
  };
}

function sleep(ms) {
  return ms > 1 ? new Promise((resolve) => setTimeout(resolve, ms)) : undefined;
}

/**
 * Resolves after the browser has painted. Resuming inside the requestAnimationFrame
 * callback would draw the next frame before this one is captured, merging the two.
 */
function nextPaint() {
  return new Promise((resolve) => {
    const timeout = setTimeout(resolve, 3000); // In case the tab is hidden while waiting.
    requestAnimationFrame(() => {
      const { port1, port2 } = new MessageChannel();
      port1.onmessage = () => {
        port1.close();
        clearTimeout(timeout);
        resolve();
      };
      port2.postMessage(null);
    });
  });
}

function untilVisible(signal) {
  return new Promise((resolve, reject) => {
    const finish = () => {
      if (document.hidden && !signal.aborted) return;
      document.removeEventListener('visibilitychange', finish);
      signal.removeEventListener('abort', finish);
      if (signal.aborted) reject(signal.reason);
      else resolve();
    };
    document.addEventListener('visibilitychange', finish);
    signal.addEventListener('abort', finish);
    finish();
  });
}
