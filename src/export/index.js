import { canUseMediaRecorder, exportWithMediaRecorder } from './mediaRecorder.js';
import { exportWithWebCodecs, findEncoder } from './webcodecs.js';

/**
 * Exports a video, choosing the best method this browser supports.
 *
 * job: { canvas, width, height, fps, frameCount, bitrate, signal,
 *        renderFrame(index), onProgress(framesDone) }
 */
export async function exportVideo(job) {
  const wakeLock = await navigator.wakeLock?.request('screen').catch(() => null);
  try {
    const encoder = await findEncoder(job);
    if (encoder) {
      try {
        return await exportWithWebCodecs(encoder, job);
      } catch (error) {
        // Some phones report support and then fail while encoding.
        if (job.signal.aborted || !canUseMediaRecorder()) throw error;
        console.warn('WebCodecs export failed, recording instead.', error);
        job.onProgress(0);
      }
    }
    if (!canUseMediaRecorder()) throw new Error('This browser cannot export video.');
    return await exportWithMediaRecorder(job);
  } finally {
    wakeLock?.release().catch(() => {});
  }
}
