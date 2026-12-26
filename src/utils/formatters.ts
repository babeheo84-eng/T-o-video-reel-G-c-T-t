import { VideoSource } from '../types/studio';
import { makeId } from './batchParser';

export function formatTimecode(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(0)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function slugifyFilename(title: string, fallback = 'bich-ngoc-reel'): string {
  const normalized = title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return normalized || fallback;
}

/**
 * Loads a user-selected video File, reads its real dimensions, duration, and audio hint,
 * and returns a VideoSource backed by an object URL.
 */
export function loadVideoFile(file: File): Promise<VideoSource> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;

    const cleanup = () => {
      video.onloadedmetadata = null;
      video.onerror = null;
    };

    video.onloadedmetadata = () => {
      cleanup();
      // Detect audio presence when supported by browser heuristics
      const anyVideo = video as HTMLVideoElement & {
        mozHasAudio?: boolean;
        webkitAudioDecodedByteCount?: number;
        audioTracks?: { length: number };
      };
      const hasAudio =
        typeof anyVideo.mozHasAudio === 'boolean'
          ? anyVideo.mozHasAudio
          : typeof anyVideo.audioTracks?.length === 'number'
            ? anyVideo.audioTracks.length > 0
            : true; // Assume true on Chromium where metadata doesn't expose track list pre-playback

      resolve({
        id: makeId('vid'),
        file,
        url,
        name: file.name,
        sizeBytes: file.size,
        durationSec: Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 5,
        width: video.videoWidth || 1080,
        height: video.videoHeight || 1920,
        hasAudio,
      });
    };

    video.onerror = () => {
      cleanup();
      URL.revokeObjectURL(url);
      reject(new Error(`Không thể đọc tệp video "${file.name}". Vui lòng chọn tệp MP4, MOV hoặc WebM hợp lệ.`));
    };

    video.src = url;
  });
}

export function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
