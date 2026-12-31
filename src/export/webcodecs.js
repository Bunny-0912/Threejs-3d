import { ArrayBufferTarget, Muxer } from 'mp4-muxer';

// H.264 first because it plays everywhere. Level 4.2 covers 1080p at 60 fps.
const CODECS = [
  { codec: 'avc1.64002a', muxer: 'avc', label: 'H.264' },
  { codec: 'avc1.4d002a', muxer: 'avc', label: 'H.264' },
  { codec: 'avc1.42e02a', muxer: 'avc', label: 'H.264' },
  { codec: 'vp09.00.41.08', muxer: 'vp9', label: 'VP9' },
];

/** Finds an encoder setup this browser supports, or null. */
export async function findEncoder({ width, height, fps, bitrate }) {
  if (!('VideoEncoder' in window) || !('VideoFrame' in window)) return null;

  for (const { codec, muxer, label } of CODECS) {
    const config = { codec, width, height, bitrate, framerate: fps, latencyMode: 'quality' };
    if (muxer === 'avc') config.avc = { format: 'avc' };
    try {
      const { supported } = await VideoEncoder.isConfigSupported(config);
      if (supported) return { config, muxer, label };
    } catch {
      // Unknown codec string in this browser: try the next one.
    }
  }
  return null;
}

/** Encodes frame by frame, as fast or as slowly as the device manages. */
export async function exportWithWebCodecs(encoderSetup, job) {
  const { canvas, width, height, fps, frameCount, renderFrame, onProgress, signal } = job;
  const { config, muxer: muxerCodec, label } = encoderSetup;

  const muxer = new Muxer({
    target: new ArrayBufferTarget(),
    video: { codec: muxerCodec, width, height, frameRate: fps },
    fastStart: 'in-memory',
  });

  let encoderError = null;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      try {
        muxer.addVideoChunk(chunk, meta);
      } catch (error) {
        encoderError ??= error;
      }
    },
    error: (error) => {
      encoderError ??= error;
    },
  });

  const check = () => {
    signal.throwIfAborted();
    if (encoderError) throw encoderError;
  };

  try {
    encoder.configure(config);

    for (let index = 0; index < frameCount; index += 1) {
      check();
      renderFrame(index);

      const timestamp = Math.round((index * 1e6) / fps);
      const next = Math.round(((index + 1) * 1e6) / fps);
      const frame = new VideoFrame(canvas, { timestamp, duration: next - timestamp, alpha: 'discard' });
      try {
        encoder.encode(frame, { keyFrame: index % (fps * 2) === 0 });
      } finally {
        frame.close();
      }

      onProgress(index + 1);
      await yieldToBrowser();
      // Wait for the encoder instead of dropping frames or filling memory.
      while (encoder.encodeQueueSize > 3) {
        check();
        await new Promise((resolve) => setTimeout(resolve, 4));
      }
    }

    await encoder.flush();
    check();
    muxer.finalize();
  } catch (error) {
    // flush() rejects with a generic error; the encoder's own is more useful.
    signal.throwIfAborted();
    throw encoderError ?? error;
  } finally {
    if (encoder.state !== 'closed') encoder.close();
  }

  return {
    blob: new Blob([muxer.target.buffer], { type: 'video/mp4' }),
    extension: 'mp4',
    label: `MP4, ${label}`,
  };
}

/** Lets the page paint and handle taps. Unlike setTimeout, not throttled in background tabs. */
function yieldToBrowser() {
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      resolve();
    };
    port2.postMessage(null);
  });
}
