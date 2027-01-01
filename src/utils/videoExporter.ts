import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import { FIXED_VIDEO_DURATION_SEC } from '../constants/brand';
import {
  AudioTrack,
  EmptyBackdropMode,
  ExportedVideoResult,
  ExportSettings,
  OverlayContent,
  OverlayLayout,
  VideoSource,
} from '../types/studio';
import { slugifyFilename } from './formatters';
import {
  drawBichNgocOverlay,
  drawEmptyBackdrop,
  drawRawVideoFrame,
  drawVideoDarkenOverlay,
  ensureOverlayAssetsReady,
  preloadHoaMaiImage,
} from './overlayRenderer';

export interface ExportVideoParams {
  videoSource: VideoSource | null;
  content: OverlayContent;
  layout: OverlayLayout;
  settings: ExportSettings;
  audioTrack?: AudioTrack | null;
  audioVolume?: number;
  emptyBackdropMode?: EmptyBackdropMode;
  onProgress?: (progress: number, statusText: string) => void;
  signal?: AbortSignal;
}

function parseResolution(resolution: ExportSettings['resolution']): { width: number; height: number } {
  if (resolution === '720x1280') return { width: 720, height: 1280 };
  return { width: 1080, height: 1920 };
}

function createAbortError(): Error {
  const err = new Error('Đã hủy xuất video.');
  err.name = 'AbortError';
  return err;
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw createAbortError();
  }
}

async function detectSupportedH264Config(
  width: number,
  height: number,
  fps: number,
  bitrate: number
): Promise<VideoEncoderConfig | null> {
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
    return null;
  }

  const codecs = [
    'avc1.640028', // High Profile Level 4.0 (1080p)
    'avc1.4d002a', // Main Profile Level 4.2
    'avc1.420028', // Baseline Level 4.0
    'avc1.42001f', // Baseline Level 3.1 (720p)
  ];

  for (const codec of codecs) {
    const config: VideoEncoderConfig = {
      codec,
      width,
      height,
      bitrate,
      framerate: fps,
      hardwareAcceleration: 'prefer-hardware',
    };
    try {
      const support = await VideoEncoder.isConfigSupported(config);
      if (support.supported) {
        return support.config ?? config;
      }
    } catch {
      // Try next codec
    }

    // Retry with software fallback explicitly
    try {
      const swConfig: VideoEncoderConfig = {
        ...config,
        hardwareAcceleration: 'no-preference',
      };
      const support = await VideoEncoder.isConfigSupported(swConfig);
      if (support.supported) {
        return support.config ?? swConfig;
      }
    } catch {
      // Try next codec
    }
  }

  return null;
}

// Singleton unlocked AudioContext for mobile browsers (iOS Safari / Android Chrome require resume() inside user gesture)
let sharedMobileAudioCtx: AudioContext | null = null;

function getAudioContextConstructor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  return (
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext ||
    null
  );
}

/**
 * Call synchronously inside a click/tap handler before exporting so iOS Safari
 * & Chrome Mobile keep audio decoding and MediaStream capture unlocked.
 */
export function unlockMobileAudioContext(): void {
  const AudioCtx = getAudioContextConstructor();
  if (!AudioCtx) return;
  try {
    if (!sharedMobileAudioCtx || sharedMobileAudioCtx.state === 'closed') {
      sharedMobileAudioCtx = new AudioCtx();
    }
    if (sharedMobileAudioCtx.state === 'suspended') {
      void sharedMobileAudioCtx.resume().catch(() => {});
    }
    // Play a 1-sample silent buffer to firmly unlock iOS WebAudio hardware
    const buffer = sharedMobileAudioCtx.createBuffer(1, 1, sharedMobileAudioCtx.sampleRate);
    const src = sharedMobileAudioCtx.createBufferSource();
    src.buffer = buffer;
    src.connect(sharedMobileAudioCtx.destination);
    src.start(0);
  } catch {
    // Ignore unlock errors on unsupported environments
  }
}

class AudioFallbackError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AudioFallbackError';
  }
}

async function readFileBytes(file: File, fallbackUrl?: string): Promise<ArrayBuffer> {
  try {
    return await file.arrayBuffer();
  } catch (err) {
    if (fallbackUrl) {
      const res = await fetch(fallbackUrl);
      if (!res.ok) throw err;
      return await res.arrayBuffer();
    }
    throw err;
  }
}

async function detectSupportedAacConfig(
  preferredSampleRate: number,
  numberOfChannels: number
): Promise<AudioEncoderConfig | null> {
  if (typeof AudioEncoder === 'undefined' || typeof AudioData === 'undefined') {
    return null;
  }
  const sampleRates = Array.from(new Set([preferredSampleRate, 48000, 44100]));
  const bitrates = [128_000, 96_000, 192_000];
  const channelCounts = Array.from(new Set([numberOfChannels, 2]));

  for (const sampleRate of sampleRates) {
    for (const ch of channelCounts) {
      for (const bitrate of bitrates) {
        // Prefer raw AAC AudioSpecificConfig ('aac') required by mp4-muxer
        const configs: AudioEncoderConfig[] = [
          {
            codec: 'mp4a.40.2',
            sampleRate,
            numberOfChannels: ch,
            bitrate,
            aac: { format: 'aac' },
          },
          {
            codec: 'mp4a.40.2',
            sampleRate,
            numberOfChannels: ch,
            bitrate,
          },
        ];
        for (const config of configs) {
          try {
            const support = await AudioEncoder.isConfigSupported(config);
            if (support.supported) {
              return support.config ?? config;
            }
          } catch {
            // Try next combination
          }
        }
      }
    }
  }
  return null;
}

function seekVideo(video: HTMLVideoElement, timeSec: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const clamped = Math.max(0, Math.min(timeSec, Math.max(0, (video.duration || 0) - 0.001)));
    if (Math.abs(video.currentTime - clamped) < 0.004 && video.readyState >= 2) {
      resolve();
      return;
    }

    let settled = false;
    const finish = (err?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      video.removeEventListener('seeked', onSeeked);
      video.removeEventListener('error', onError);
      if (err) reject(err);
      else resolve();
    };

    const onSeeked = () => finish();
    const onError = () => finish(new Error('Không thể đọc khung hình video nguồn.'));
    const timer = setTimeout(() => finish(), 4000);

    video.addEventListener('seeked', onSeeked, { once: true });
    video.addEventListener('error', onError, { once: true });
    video.currentTime = clamped;
  });
}

function applySafeCrossOrigin(el: HTMLMediaElement, url: string): void {
  // Never set crossOrigin='anonymous' on blob:/data: URLs — iOS Safari and some mobile
  // WebViews taint or silence createMediaElementSource() output when it is set.
  if (/^https?:\/\//i.test(url)) {
    try {
      const targetOrigin = new URL(url, window.location.href).origin;
      if (targetOrigin !== window.location.origin) {
        el.crossOrigin = 'anonymous';
      }
    } catch {
      // ignore malformed URL
    }
  }
}

function attachOffscreenMediaEl(el: HTMLMediaElement): void {
  if (typeof document === 'undefined' || el.parentNode) return;
  el.style.position = 'fixed';
  el.style.left = '-9999px';
  el.style.top = '0';
  el.style.width = '1px';
  el.style.height = '1px';
  el.style.opacity = '0.01';
  el.style.pointerEvents = 'none';
  el.setAttribute('aria-hidden', 'true');
  document.body.appendChild(el);
}

function detachOffscreenMediaEl(el: HTMLMediaElement | null): void {
  if (!el) return;
  try {
    if (el.parentNode) {
      el.parentNode.removeChild(el);
    }
  } catch {
    // ignore
  }
}

function loadExportVideoElement(url: string): Promise<HTMLVideoElement> {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    video.muted = true;
    video.volume = 1;
    video.playsInline = true;
    video.setAttribute('playsinline', '');
    video.setAttribute('webkit-playsinline', '');
    video.preload = 'auto';
    applySafeCrossOrigin(video, url);

    const onReady = () => {
      video.removeEventListener('loadeddata', onReady);
      video.removeEventListener('error', onError);
      resolve(video);
    };
    const onError = () => {
      video.removeEventListener('loadeddata', onReady);
      video.removeEventListener('error', onError);
      reject(new Error('Không thể tải tệp video nguồn để xuất.'));
    };

    video.addEventListener('loadeddata', onReady, { once: true });
    video.addEventListener('error', onError, { once: true });
    video.src = url;
    video.load();
  });
}

function pickMediaRecorderMimeType(hasAudioTrack: boolean): { mimeType: string; extension: 'mp4' | 'webm' } {
  const candidates: Array<{ mimeType: string; extension: 'mp4' | 'webm' }> = hasAudioTrack
    ? [
        // Prefer explicit audio+video MP4 first (iOS Safari + modern Android Chrome)
        { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', extension: 'mp4' },
        { mimeType: 'video/mp4;codecs=avc1.4D002A,mp4a.40.2', extension: 'mp4' },
        { mimeType: 'video/mp4;codecs=avc1,mp4a.40.2', extension: 'mp4' },
        { mimeType: 'video/mp4;codecs=h264,aac', extension: 'mp4' },
        // On Android Chrome where MP4+AAC codec string isn't supported, prefer WebM+Opus
        // (guarantees real audio instead of video-only video/mp4;codecs=avc1!)
        { mimeType: 'video/webm;codecs=vp9,opus', extension: 'webm' },
        { mimeType: 'video/webm;codecs=vp8,opus', extension: 'webm' },
        // iOS Safari fallback (does not support WebM; native MP4 container muxes AAC audio)
        { mimeType: 'video/mp4', extension: 'mp4' },
        { mimeType: 'video/webm', extension: 'webm' },
        { mimeType: 'video/mp4;codecs=avc1', extension: 'mp4' },
      ]
    : [
        { mimeType: 'video/mp4;codecs=avc1.42E01E', extension: 'mp4' },
        { mimeType: 'video/mp4;codecs=avc1', extension: 'mp4' },
        { mimeType: 'video/mp4', extension: 'mp4' },
        { mimeType: 'video/webm;codecs=vp9', extension: 'webm' },
        { mimeType: 'video/webm;codecs=vp8', extension: 'webm' },
        { mimeType: 'video/webm', extension: 'webm' },
      ];

  if (typeof MediaRecorder !== 'undefined') {
    for (const candidate of candidates) {
      try {
        if (MediaRecorder.isTypeSupported(candidate.mimeType)) {
          return candidate;
        }
      } catch {
        // continue checking next candidate
      }
    }
  }

  return { mimeType: '', extension: 'webm' };
}

interface MixedAudioResult {
  buffer: AudioBuffer | null;
  clipBuffer: AudioBuffer | null;
  musicBuffer: AudioBuffer | null;
  clipDecoded: boolean;
  musicDecoded: boolean;
}

/**
 * Decodes optional clip audio and/or added music track and renders a single exact-duration
 * looped 48kHz stereo AudioBuffer via OfflineAudioContext (universally supported by mobile AAC).
 */
async function buildMixedAudioBuffer(
  clipSource: VideoSource | null,
  includeClipAudio: boolean,
  musicTrack: AudioTrack | null,
  musicVolume: number,
  durationSec: number,
  overrideSampleRate?: number
): Promise<MixedAudioResult> {
  const wantClip = Boolean(clipSource && includeClipAudio && clipSource.hasAudio !== false);
  const wantMusic = Boolean(musicTrack);
  if (!wantClip && !wantMusic) {
    return {
      buffer: null,
      clipBuffer: null,
      musicBuffer: null,
      clipDecoded: false,
      musicDecoded: false,
    };
  }

  const AudioCtx = getAudioContextConstructor();
  const OfflineCtx =
    window.OfflineAudioContext ||
    (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext })
      .webkitOfflineAudioContext;
  if (!OfflineCtx) {
    return {
      buffer: null,
      clipBuffer: null,
      musicBuffer: null,
      clipDecoded: false,
      musicDecoded: false,
    };
  }

  // Prefer unlocked shared AudioContext for decoding on iOS Safari (avoids context limit & decode failures)
  let decodeCtx: AudioContext | null = null;
  let shouldCloseDecodeCtx = false;
  if (sharedMobileAudioCtx && sharedMobileAudioCtx.state !== 'closed') {
    decodeCtx = sharedMobileAudioCtx;
  } else if (AudioCtx) {
    decodeCtx = new AudioCtx();
    shouldCloseDecodeCtx = true;
  }

  if (!decodeCtx) {
    return {
      buffer: null,
      clipBuffer: null,
      musicBuffer: null,
      clipDecoded: false,
      musicDecoded: false,
    };
  }

  if (decodeCtx.state === 'suspended') {
    await decodeCtx.resume().catch(() => {});
  }

  let clipBuffer: AudioBuffer | null = null;
  let musicBuffer: AudioBuffer | null = null;

  try {
    if (wantClip && clipSource) {
      try {
        const arr = await readFileBytes(clipSource.file, clipSource.url);
        clipBuffer = await decodeCtx.decodeAudioData(arr.slice(0));
      } catch {
        clipBuffer = null;
      }
    }
    if (wantMusic && musicTrack) {
      try {
        const arr = await readFileBytes(musicTrack.file, musicTrack.url);
        musicBuffer = await decodeCtx.decodeAudioData(arr.slice(0));
      } catch {
        musicBuffer = null;
      }
    }
  } finally {
    if (shouldCloseDecodeCtx) {
      await decodeCtx.close().catch(() => {});
    }
  }

  if (!clipBuffer && !musicBuffer) {
    return {
      buffer: null,
      clipBuffer: null,
      musicBuffer: null,
      clipDecoded: false,
      musicDecoded: false,
    };
  }

  // Normalize to 48kHz stereo by default (widest AAC hardware encoder compatibility on mobile)
  const targetSampleRate = overrideSampleRate || 48000;
  const targetChannels = 2;
  const totalFrames = Math.max(1, Math.floor(durationSec * targetSampleRate));

  const offline = new OfflineCtx(targetChannels, totalFrames, targetSampleRate);

  if (clipBuffer) {
    const src = offline.createBufferSource();
    src.buffer = clipBuffer;
    src.loop = true;
    src.connect(offline.destination);
    src.start(0);
  }

  if (musicBuffer) {
    const src = offline.createBufferSource();
    src.buffer = musicBuffer;
    src.loop = true;
    const gain = offline.createGain();
    gain.gain.value = Math.max(0, Math.min(1.5, musicVolume));
    src.connect(gain);
    gain.connect(offline.destination);
    src.start(0);
  }

  const rendered = await offline.startRendering();

  // Gentle soft clamp when mixing two sources or boosting volume above 100%
  if ((clipBuffer && musicBuffer) || (musicBuffer && musicVolume > 1)) {
    for (let ch = 0; ch < rendered.numberOfChannels; ch++) {
      const data = rendered.getChannelData(ch);
      for (let i = 0; i < data.length; i++) {
        if (data[i] > 0.98) data[i] = 0.98;
        else if (data[i] < -0.98) data[i] = -0.98;
      }
    }
  }

  return {
    buffer: rendered,
    clipBuffer,
    musicBuffer,
    clipDecoded: Boolean(clipBuffer),
    musicDecoded: Boolean(musicBuffer),
  };
}

/**
 * Primary fast frame-accurate exporter using WebCodecs + mp4-muxer (H.264 + optional AAC MP4).
 */
async function exportWithWebCodecsMp4(
  params: ExportVideoParams,
  width: number,
  height: number,
  hoaMaiImg: HTMLImageElement | null,
  videoConfig: VideoEncoderConfig
): Promise<ExportedVideoResult> {
  const {
    videoSource,
    content,
    layout,
    settings,
    audioTrack = null,
    audioVolume = 1,
    emptyBackdropMode = 'studio-neutral',
    onProgress,
    signal,
  } = params;
  const fps = settings.fps;

  let videoEl: HTMLVideoElement | null = null;
  let audioBuffer: AudioBuffer | null = null;
  let audioConfig: AudioEncoderConfig | null = null;

  if (videoSource) {
    onProgress?.(4, 'Đang nạp video nguồn...');
    videoEl = await loadExportVideoElement(videoSource.url);
    throwIfAborted(signal);
  }

  const sourceDurationSec = videoEl
    ? Math.max(0.2, Number.isFinite(videoEl.duration) && videoEl.duration > 0 ? videoEl.duration : videoSource?.durationSec ?? FIXED_VIDEO_DURATION_SEC)
    : 0;
  const durationSec = Math.max(1, settings.fixedDurationSec || FIXED_VIDEO_DURATION_SEC);

  const wantClipAudio = Boolean(videoSource && settings.includeAudio && videoSource.hasAudio !== false);
  const wantMusicAudio = Boolean(audioTrack);
  const wantAnyAudio = wantClipAudio || wantMusicAudio;

  // Decode & mix original clip audio (if unmuted) + optional saved background music track
  if (wantAnyAudio) {
    onProgress?.(7, 'Đang xử lý & trộn âm thanh...');
    const candidateAac = await detectSupportedAacConfig(48000, 2);
    if (!candidateAac) {
      // Mobile browser lacks WebCodecs AAC encoder — fall back to MediaRecorder so audio is preserved!
      throw new AudioFallbackError('Trình duyệt không hỗ trợ mã hóa âm thanh AAC trực tiếp.');
    }

    const mixedResult = await buildMixedAudioBuffer(
      videoSource,
      settings.includeAudio,
      audioTrack,
      audioVolume,
      durationSec,
      candidateAac.sampleRate
    );

    // On iOS/Android, decodeAudioData() often fails on multiplexed .mp4/.mov video containers.
    // Fall back to MediaRecorder so the phone's hardware video decoder captures the real audio!
    if ((wantClipAudio && !mixedResult.clipDecoded) || (wantMusicAudio && !mixedResult.musicDecoded) || !mixedResult.buffer) {
      throw new AudioFallbackError('Chuyển sang bộ ghi âm thanh trực tiếp tương thích điện thoại.');
    }

    audioBuffer = mixedResult.buffer;
    audioConfig = candidateAac;
  }

  const totalFrames = Math.max(1, Math.round(durationSec * fps));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('Trình duyệt không hỗ trợ Canvas 2D.');

  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: {
      codec: 'avc',
      width,
      height,
    },
    ...(audioConfig && audioBuffer
      ? {
          audio: {
            codec: 'aac',
            sampleRate: audioConfig.sampleRate,
            numberOfChannels: audioConfig.numberOfChannels,
          },
        }
      : {}),
    fastStart: 'in-memory',
  });

  let encodeError: Error | null = null;

  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (err) => {
      encodeError = err instanceof Error ? err : new Error(String(err));
    },
  });
  videoEncoder.configure(videoConfig);

  // Encode audio track if decoded and supported
  if (audioBuffer && audioConfig) {
    onProgress?.(10, 'Đang xử lý âm thanh gốc...');
    if (audioBuffer.sampleRate !== audioConfig.sampleRate) {
      throw new AudioFallbackError('Tần số mẫu âm thanh không khớp với bộ mã hóa AAC.');
    }

    let audioChunkCount = 0;
    let hasAudioDecoderConfig = false;

    const audioEncoder = new AudioEncoder({
      output: (chunk, meta) => {
        if (meta?.decoderConfig) {
          hasAudioDecoderConfig = true;
        }
        audioChunkCount += 1;
        muxer.addAudioChunk(chunk, meta);
      },
      error: (err) => {
        encodeError = err instanceof Error ? err : new Error(String(err));
      },
    });
    audioEncoder.configure(audioConfig);

    const sampleRate = audioBuffer.sampleRate;
    const channels = audioConfig.numberOfChannels;
    const sourceSamples = audioBuffer.length;
    const totalSamples = Math.floor(durationSec * sampleRate);
    const chunkFrames = 1024;

    for (let offset = 0; offset < totalSamples; offset += chunkFrames) {
      throwIfAborted(signal);
      const count = Math.min(chunkFrames, totalSamples - offset);
      const planar = new Float32Array(count * channels);
      for (let ch = 0; ch < channels; ch++) {
        const sourceChannel = audioBuffer.getChannelData(Math.min(ch, audioBuffer.numberOfChannels - 1));
        const destBase = ch * count;
        let written = 0;
        while (written < count) {
          const srcPos = (offset + written) % sourceSamples;
          const sliceLen = Math.min(count - written, sourceSamples - srcPos);
          planar.set(sourceChannel.subarray(srcPos, srcPos + sliceLen), destBase + written);
          written += sliceLen;
        }
      }

      const audioData = new AudioData({
        format: 'f32-planar',
        sampleRate,
        numberOfFrames: count,
        numberOfChannels: channels,
        timestamp: Math.round((offset / sampleRate) * 1_000_000),
        data: planar,
      });
      audioEncoder.encode(audioData);
      audioData.close();

      if (encodeError) {
        audioEncoder.close();
        throw encodeError;
      }

      if (audioEncoder.encodeQueueSize > 20) {
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    await audioEncoder.flush();
    audioEncoder.close();
    if (encodeError) throw encodeError;

    // Never silently output a video-only MP4 if AAC encoding produced 0 chunks or no decoderConfig
    if (audioChunkCount === 0 || !hasAudioDecoderConfig) {
      throw new AudioFallbackError('Bộ mã hóa AAC không xuất được dữ liệu âm thanh, chuyển sang chế độ ghi trực tiếp.');
    }
  }

  // Render every frame with untouched user video + exact Bích Ngọc overlay (NO safe zones)
  const frameDurationUs = Math.round(1_000_000 / fps);

  for (let i = 0; i < totalFrames; i++) {
    throwIfAborted(signal);
    if (encodeError) throw encodeError;

    const timestampSec = i / fps;
    if (videoEl) {
      const seekTime = sourceDurationSec > 0 ? timestampSec % sourceDurationSec : timestampSec;
      await seekVideo(videoEl, seekTime);
      drawRawVideoFrame(
        ctx,
        videoEl,
        videoEl.videoWidth || width,
        videoEl.videoHeight || height,
        width,
        height,
        layout.fitMode
      );
    } else {
      drawEmptyBackdrop(ctx, width, height, emptyBackdropMode);
    }

    drawVideoDarkenOverlay(ctx, width, height, layout.videoDarken);

    drawBichNgocOverlay(ctx, width, height, content, layout, {
      showSafeZones: false,
      hoaMaiImage: hoaMaiImg,
    });

    const frame = new VideoFrame(canvas, {
      timestamp: i * frameDurationUs,
      duration: frameDurationUs,
    });
    const keyFrame = i === 0 || i % (fps * 2) === 0;
    videoEncoder.encode(frame, { keyFrame });
    frame.close();

    // Prevent encoder backpressure memory spikes
    while (videoEncoder.encodeQueueSize > 8) {
      await new Promise((r) => setTimeout(r, 8));
    }

    const pct = 12 + Math.round(((i + 1) / totalFrames) * 84);
    onProgress?.(pct, `Đang xuất khung hình ${i + 1}/${totalFrames}...`);
  }

  onProgress?.(97, 'Đang đóng gói tệp MP4...');
  await videoEncoder.flush();
  videoEncoder.close();
  if (encodeError) throw encodeError;

  muxer.finalize();
  const buffer = target.buffer;
  const blob = new Blob([buffer], { type: 'video/mp4' });
  const baseName = slugifyFilename(content.title || videoSource?.name || 'bich-ngoc-reel');

  return {
    blob,
    url: URL.createObjectURL(blob),
    fileName: `${baseName}-${width}x${height}.mp4`,
    mimeType: 'video/mp4',
    extension: 'mp4',
    width,
    height,
    durationSec,
    sizeBytes: blob.size,
    encoderLabel: audioConfig ? 'H.264 + AAC (MP4)' : 'H.264 (MP4)',
  };
}

/**
 * Fallback real-time exporter using MediaRecorder (prefers native video/mp4 when supported).
 * Preserves live audio from the user video when enabled.
 */
async function exportWithMediaRecorder(
  params: ExportVideoParams,
  width: number,
  height: number,
  hoaMaiImg: HTMLImageElement | null
): Promise<ExportedVideoResult> {
  const {
    videoSource,
    content,
    layout,
    settings,
    audioTrack = null,
    audioVolume = 1,
    emptyBackdropMode = 'studio-neutral',
    onProgress,
    signal,
  } = params;
  const fps = settings.fps;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('Trình duyệt không hỗ trợ Canvas 2D.');

  let videoEl: HTMLVideoElement | null = null;
  let audioEl: HTMLAudioElement | null = null;
  const bufferSources: AudioBufferSourceNode[] = [];
  let keepAliveOsc: OscillatorNode | null = null;
  let keepAliveGain: GainNode | null = null;
  let audioCtx: AudioContext | null = null;
  let ownsAudioCtx = false;
  const combinedStream = canvas.captureStream(fps);
  const durationSec = Math.max(1, settings.fixedDurationSec || FIXED_VIDEO_DURATION_SEC);

  const AudioCtx = getAudioContextConstructor();
  let destNode: MediaStreamAudioDestinationNode | null = null;

  const ensureAudioGraph = async (): Promise<{ ctx: AudioContext; dest: MediaStreamAudioDestinationNode } | null> => {
    if (!audioCtx || !destNode) {
      if (sharedMobileAudioCtx && sharedMobileAudioCtx.state !== 'closed') {
        audioCtx = sharedMobileAudioCtx;
        ownsAudioCtx = false;
      } else if (AudioCtx) {
        audioCtx = new AudioCtx();
        ownsAudioCtx = true;
      }
      if (!audioCtx) return null;
      destNode = audioCtx.createMediaStreamDestination();
      // Keep the destination track emitting continuous silent PCM frames immediately
      // so mobile MediaRecorder headers always include the audio track cleanly.
      try {
        keepAliveOsc = audioCtx.createOscillator();
        keepAliveGain = audioCtx.createGain();
        keepAliveGain.gain.value = 0;
        keepAliveOsc.connect(keepAliveGain);
        keepAliveGain.connect(destNode);
        keepAliveOsc.start();
      } catch {
        // ignore keep-alive errors
      }
      for (const track of destNode.stream.getAudioTracks()) {
        track.enabled = true;
        combinedStream.addTrack(track);
      }
    }
    if (audioCtx.state === 'suspended') {
      await audioCtx.resume().catch(() => {});
    }
    return { ctx: audioCtx, dest: destNode };
  };

  if (videoSource) {
    videoEl = await loadExportVideoElement(videoSource.url);
    videoEl.currentTime = 0;
    videoEl.loop = true;
    // iOS Safari requires active <video> elements in the DOM for reliable decoding & audio routing
    attachOffscreenMediaEl(videoEl);
  }

  const wantClipAudio = Boolean(videoSource && settings.includeAudio && videoSource.hasAudio !== false);
  const wantMusicAudio = Boolean(audioTrack);

  // Pre-decode whatever audio we can into AudioBufferSourceNodes (works reliably on iOS Safari without autoplay mute!)
  let mixedAudio: MixedAudioResult = {
    buffer: null,
    clipBuffer: null,
    musicBuffer: null,
    clipDecoded: false,
    musicDecoded: false,
  };
  if (wantClipAudio || wantMusicAudio) {
    onProgress?.(7, 'Đang chuẩn bị âm thanh...');
    try {
      mixedAudio = await buildMixedAudioBuffer(
        videoSource,
        settings.includeAudio,
        audioTrack,
        audioVolume,
        durationSec
      );
    } catch {
      // Fall back to media element capture below
    }
  }

  const startDecodedSources: Array<() => void> = [];

  if (mixedAudio.buffer && (!wantClipAudio || mixedAudio.clipDecoded) && (!wantMusicAudio || mixedAudio.musicDecoded)) {
    const graph = await ensureAudioGraph();
    if (graph) {
      const mixedSrc = graph.ctx.createBufferSource();
      mixedSrc.buffer = mixedAudio.buffer;
      mixedSrc.loop = true;
      mixedSrc.connect(graph.dest);
      bufferSources.push(mixedSrc);
      startDecodedSources.push(() => {
        try {
          mixedSrc.start(0);
        } catch {
          // ignore
        }
      });
    }
    // Keep <video> muted so play() always succeeds on mobile while AudioBufferSourceNode supplies the sound
    if (videoEl) videoEl.muted = true;
  } else {
    // Capture live hardware-decoded clip audio via MediaElementSource (essential for iPhone .mov/.mp4 when decodeAudioData fails)
    if (videoEl && wantClipAudio) {
      try {
        const graph = await ensureAudioGraph();
        if (graph) {
          const sourceNode = graph.ctx.createMediaElementSource(videoEl);
          sourceNode.connect(graph.dest);
          videoEl.muted = false;
        }
      } catch {
        videoEl.muted = true;
      }
    }

    if (wantMusicAudio && audioTrack) {
      const graph = await ensureAudioGraph();
      if (graph) {
        if (mixedAudio.musicBuffer) {
          const musicSrc = graph.ctx.createBufferSource();
          musicSrc.buffer = mixedAudio.musicBuffer;
          musicSrc.loop = true;
          const gainNode = graph.ctx.createGain();
          gainNode.gain.value = Math.max(0, Math.min(1.5, audioVolume));
          musicSrc.connect(gainNode);
          gainNode.connect(graph.dest);
          bufferSources.push(musicSrc);
          startDecodedSources.push(() => {
            try {
              musicSrc.start(0);
            } catch {
              // ignore
            }
          });
        } else {
          try {
            audioEl = document.createElement('audio');
            audioEl.src = audioTrack.url;
            audioEl.loop = true;
            audioEl.preload = 'auto';
            audioEl.volume = 1;
            applySafeCrossOrigin(audioEl, audioTrack.url);
            attachOffscreenMediaEl(audioEl);
            const musicNode = graph.ctx.createMediaElementSource(audioEl);
            const gainNode = graph.ctx.createGain();
            gainNode.gain.value = Math.max(0, Math.min(1.5, audioVolume));
            musicNode.connect(gainNode);
            gainNode.connect(graph.dest);
          } catch {
            detachOffscreenMediaEl(audioEl);
            audioEl = null;
          }
        }
      }
    }
  }

  const hasAudioTrack = combinedStream.getAudioTracks().length > 0;
  const { mimeType, extension } = pickMediaRecorderMimeType(hasAudioTrack);
  const chunks: BlobPart[] = [];
  const videoBitrate = width >= 1080 ? 6_500_000 : 3_800_000;
  const recorderOptions: MediaRecorderOptions = {
    videoBitsPerSecond: videoBitrate,
    ...(hasAudioTrack ? { audioBitsPerSecond: 128_000 } : {}),
    ...(mimeType ? { mimeType } : {}),
  };
  const recorder = new MediaRecorder(combinedStream, recorderOptions);

  recorder.ondataavailable = (event) => {
    if (event.data && event.data.size > 0) {
      chunks.push(event.data);
    }
  };

  const drawFrame = () => {
    if (videoEl) {
      drawRawVideoFrame(
        ctx,
        videoEl,
        videoEl.videoWidth || width,
        videoEl.videoHeight || height,
        width,
        height,
        layout.fitMode
      );
    } else {
      drawEmptyBackdrop(ctx, width, height, emptyBackdropMode);
    }
    drawVideoDarkenOverlay(ctx, width, height, layout.videoDarken);
    drawBichNgocOverlay(ctx, width, height, content, layout, {
      showSafeZones: false,
      hoaMaiImage: hoaMaiImg,
    });
  };

  return new Promise<ExportedVideoResult>((resolve, reject) => {
    let rafId = 0;
    let finished = false;
    let startTime = performance.now();

    const cleanup = () => {
      if (rafId) cancelAnimationFrame(rafId);
      for (const src of bufferSources) {
        try {
          src.stop();
          src.disconnect();
        } catch {
          // ignore
        }
      }
      if (keepAliveOsc) {
        try {
          keepAliveOsc.stop();
          keepAliveOsc.disconnect();
        } catch {
          // ignore
        }
        keepAliveOsc = null;
      }
      if (keepAliveGain) {
        try {
          keepAliveGain.disconnect();
        } catch {
          // ignore
        }
        keepAliveGain = null;
      }
      if (videoEl) {
        videoEl.pause();
        videoEl.src = '';
        detachOffscreenMediaEl(videoEl);
      }
      if (audioEl) {
        audioEl.pause();
        audioEl.src = '';
        detachOffscreenMediaEl(audioEl);
      }
      if (destNode) {
        for (const t of destNode.stream.getAudioTracks()) {
          t.stop();
        }
      }
      if (audioCtx && ownsAudioCtx) {
        void audioCtx.close().catch(() => {});
      }
      for (const track of combinedStream.getTracks()) {
        track.stop();
      }
    };

    const onAbort = () => {
      if (finished) return;
      finished = true;
      try {
        if (recorder.state !== 'inactive') recorder.stop();
      } catch {
        // ignore
      }
      cleanup();
      reject(createAbortError());
    };

    signal?.addEventListener('abort', onAbort, { once: true });

    recorder.onerror = () => {
      if (finished) return;
      finished = true;
      cleanup();
      reject(new Error('Không thể ghi tệp video trên trình duyệt này.'));
    };

    recorder.onstop = () => {
      signal?.removeEventListener('abort', onAbort);
      if (finished) return;
      finished = true;
      cleanup();

      const actualType = mimeType || (extension === 'mp4' ? 'video/mp4' : 'video/webm');
      const blob = new Blob(chunks, { type: actualType });
      const baseName = slugifyFilename(content.title || videoSource?.name || 'bich-ngoc-reel');

      resolve({
        blob,
        url: URL.createObjectURL(blob),
        fileName: `${baseName}-${width}x${height}.${extension}`,
        mimeType: actualType,
        extension,
        width,
        height,
        durationSec,
        sizeBytes: blob.size,
        encoderLabel: hasAudioTrack
          ? extension === 'mp4'
            ? 'MediaRecorder + Audio (MP4)'
            : 'MediaRecorder + Audio (WebM)'
          : extension === 'mp4'
            ? 'MediaRecorder (MP4)'
            : 'MediaRecorder (WebM)',
      });
    };

    const stopRecording = () => {
      if (recorder.state !== 'inactive') {
        onProgress?.(98, `Đang hoàn tất tệp ${extension.toUpperCase()}...`);
        recorder.stop();
      }
    };

    const tick = () => {
      if (finished) return;
      drawFrame();

      const elapsed = (performance.now() - startTime) / 1000;
      const pct = Math.min(96, Math.round((elapsed / durationSec) * 96));
      onProgress?.(pct, `Đang ghi video (${Math.min(elapsed, durationSec).toFixed(1)}s / ${durationSec.toFixed(1)}s)...`);

      if (elapsed >= durationSec) {
        stopRecording();
        return;
      }

      rafId = requestAnimationFrame(tick);
    };

    const startPlaybackThenRecord = async () => {
      // Ensure audio context is running and audio/video playback has ACTUALLY begun
      // before calling recorder.start(), so mobile muxers include the live audio track!
      if (audioCtx && audioCtx.state === 'suspended') {
        await audioCtx.resume().catch(() => {});
      }

      for (const startFn of startDecodedSources) {
        startFn();
      }

      const playWithTimeout = (promise: Promise<void>) =>
        Promise.race([
          promise,
          new Promise<void>((resolveTimeout) => setTimeout(resolveTimeout, 1200)),
        ]);

      const playTasks: Array<Promise<void>> = [];

      if (audioEl) {
        playTasks.push(playWithTimeout(audioEl.play().catch(() => {})));
      }

      if (videoEl) {
        playTasks.push(
          playWithTimeout(
            videoEl.play().catch(async () => {
              // Fallback muted play only for <video> if browser blocks unmuted programmatic playback;
              // background music sources keep playing undisturbed.
              if (videoEl) {
                videoEl.muted = true;
                await videoEl.play().catch(() => {});
              }
            })
          )
        );
      }

      if (playTasks.length > 0) {
        await Promise.all(playTasks);
      }

      if (finished) return;

      // Let Web Audio destination flush initial live samples before starting the muxer header
      await new Promise((r) => setTimeout(r, 80));
      if (finished) return;

      drawFrame();
      startTime = performance.now();
      recorder.start(120);
      rafId = requestAnimationFrame(tick);
    };

    void startPlaybackThenRecord();
  });
}

/**
 * Exports a single 9:16 Bích Ngọc reel video using the exact same canvas overlay engine
 * as the live preview. Automatically chooses WebCodecs MP4 (fast, sharp H.264) when
 * available, with seamless MediaRecorder fallback.
 */
export async function exportReelVideo(params: ExportVideoParams): Promise<ExportedVideoResult> {
  throwIfAborted(params.signal);
  params.onProgress?.(2, 'Đang chuẩn bị phông chữ tiếng Việt và biểu tượng hoa mai...');

  await ensureOverlayAssetsReady();
  const hoaMaiImg = await preloadHoaMaiImage().catch(() => null);
  throwIfAborted(params.signal);

  const { width, height } = parseResolution(params.settings.resolution);
  const bitrate = width >= 1080 ? 6_800_000 : 4_000_000;
  const h264Config = await detectSupportedH264Config(width, height, params.settings.fps, bitrate);

  if (h264Config) {
    try {
      return await exportWithWebCodecsMp4(params, width, height, hoaMaiImg, h264Config);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw err;
      }
      // Fall through cleanly to MediaRecorder if WebCodecs fails on this system/file
      params.onProgress?.(6, 'Chuyển sang bộ xuất tương thích trình duyệt...');
    }
  }

  return exportWithMediaRecorder(params, width, height, hoaMaiImg);
}
