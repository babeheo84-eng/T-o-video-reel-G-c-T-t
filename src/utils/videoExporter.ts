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

async function detectSupportedAacConfig(
  sampleRate: number,
  numberOfChannels: number
): Promise<AudioEncoderConfig | null> {
  if (typeof AudioEncoder === 'undefined' || typeof AudioData === 'undefined') {
    return null;
  }
  const config: AudioEncoderConfig = {
    codec: 'mp4a.40.2',
    sampleRate,
    numberOfChannels,
    bitrate: 128_000,
  };
  try {
    const support = await AudioEncoder.isConfigSupported(config);
    if (support.supported) {
      return support.config ?? config;
    }
  } catch {
    return null;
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

function loadExportVideoElement(url: string): Promise<HTMLVideoElement> {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.crossOrigin = 'anonymous';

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

function pickMediaRecorderMimeType(): { mimeType: string; extension: 'mp4' | 'webm' } {
  const candidates: Array<{ mimeType: string; extension: 'mp4' | 'webm' }> = [
    { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', extension: 'mp4' },
    { mimeType: 'video/mp4;codecs=avc1,mp4a.40.2', extension: 'mp4' },
    { mimeType: 'video/mp4;codecs=avc1', extension: 'mp4' },
    { mimeType: 'video/mp4', extension: 'mp4' },
    { mimeType: 'video/webm;codecs=vp9,opus', extension: 'webm' },
    { mimeType: 'video/webm;codecs=vp8,opus', extension: 'webm' },
    { mimeType: 'video/webm', extension: 'webm' },
  ];

  if (typeof MediaRecorder !== 'undefined') {
    for (const candidate of candidates) {
      if (MediaRecorder.isTypeSupported(candidate.mimeType)) {
        return candidate;
      }
    }
  }

  return { mimeType: '', extension: 'webm' };
}

/**
 * Decodes optional clip audio and/or added music track and renders a single exact-duration
 * looped stereo AudioBuffer via OfflineAudioContext (handles mismatched sample rates cleanly).
 */
async function buildMixedAudioBuffer(
  clipFile: File | null,
  includeClipAudio: boolean,
  musicTrack: AudioTrack | null,
  musicVolume: number,
  durationSec: number
): Promise<AudioBuffer | null> {
  const wantClip = Boolean(clipFile && includeClipAudio);
  const wantMusic = Boolean(musicTrack);
  if (!wantClip && !wantMusic) return null;

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const OfflineCtx =
    window.OfflineAudioContext ||
    (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext })
      .webkitOfflineAudioContext;
  if (!AudioCtx || !OfflineCtx) return null;

  const decodeCtx = new AudioCtx();
  let clipBuffer: AudioBuffer | null = null;
  let musicBuffer: AudioBuffer | null = null;

  try {
    if (wantClip && clipFile) {
      try {
        const arr = await clipFile.arrayBuffer();
        clipBuffer = await decodeCtx.decodeAudioData(arr.slice(0));
      } catch {
        clipBuffer = null;
      }
    }
    if (wantMusic && musicTrack) {
      try {
        const arr = await musicTrack.file.arrayBuffer();
        musicBuffer = await decodeCtx.decodeAudioData(arr.slice(0));
      } catch {
        musicBuffer = null;
      }
    }
  } finally {
    await decodeCtx.close().catch(() => {});
  }

  if (!clipBuffer && !musicBuffer) return null;

  const targetSampleRate = clipBuffer?.sampleRate || musicBuffer?.sampleRate || 48000;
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

  return rendered;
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

  // Decode & mix original clip audio (if unmuted) + optional saved background music track
  if ((videoSource && settings.includeAudio) || audioTrack) {
    onProgress?.(7, 'Đang xử lý & trộn âm thanh...');
    try {
      const mixed = await buildMixedAudioBuffer(
        videoSource?.file ?? null,
        settings.includeAudio,
        audioTrack,
        audioVolume,
        durationSec
      );
      if (mixed) {
        const channels = Math.min(2, mixed.numberOfChannels);
        const candidateAac = await detectSupportedAacConfig(mixed.sampleRate, channels);
        if (candidateAac) {
          audioBuffer = mixed;
          audioConfig = candidateAac;
        }
      }
    } catch {
      audioBuffer = null;
      audioConfig = null;
    }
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
    const audioEncoder = new AudioEncoder({
      output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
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

      if (audioEncoder.encodeQueueSize > 20) {
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    await audioEncoder.flush();
    audioEncoder.close();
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

  const { mimeType, extension } = pickMediaRecorderMimeType();
  let videoEl: HTMLVideoElement | null = null;
  let audioEl: HTMLAudioElement | null = null;
  let audioCtx: AudioContext | null = null;
  const combinedStream = canvas.captureStream(fps);

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  let destNode: MediaStreamAudioDestinationNode | null = null;

  const ensureAudioGraph = (): { ctx: AudioContext; dest: MediaStreamAudioDestinationNode } | null => {
    if (!AudioCtx) return null;
    if (!audioCtx || !destNode) {
      audioCtx = new AudioCtx();
      destNode = audioCtx.createMediaStreamDestination();
      for (const track of destNode.stream.getAudioTracks()) {
        combinedStream.addTrack(track);
      }
    }
    return { ctx: audioCtx, dest: destNode };
  };

  if (videoSource) {
    videoEl = await loadExportVideoElement(videoSource.url);
    videoEl.currentTime = 0;

    if (settings.includeAudio) {
      try {
        const graph = ensureAudioGraph();
        if (graph) {
          const sourceNode = graph.ctx.createMediaElementSource(videoEl);
          sourceNode.connect(graph.dest);
          // Do NOT connect to speakers during export so batch renders remain silent
          videoEl.muted = false;
        }
      } catch {
        videoEl.muted = true;
      }
    }
  }

  if (audioTrack) {
    try {
      const graph = ensureAudioGraph();
      if (graph) {
        audioEl = document.createElement('audio');
        audioEl.src = audioTrack.url;
        audioEl.loop = true;
        audioEl.preload = 'auto';
        audioEl.crossOrigin = 'anonymous';
        const musicNode = graph.ctx.createMediaElementSource(audioEl);
        const gainNode = graph.ctx.createGain();
        gainNode.gain.value = Math.max(0, Math.min(1.5, audioVolume));
        musicNode.connect(gainNode);
        gainNode.connect(graph.dest);
      }
    } catch {
      audioEl = null;
    }
  }

  if (videoEl) {
    videoEl.loop = true;
  }

  const durationSec = Math.max(1, settings.fixedDurationSec || FIXED_VIDEO_DURATION_SEC);

  const chunks: BlobPart[] = [];
  const bitrate = width >= 1080 ? 6_500_000 : 3_800_000;
  const recorder = new MediaRecorder(
    combinedStream,
    mimeType ? { mimeType, videoBitsPerSecond: bitrate } : { videoBitsPerSecond: bitrate }
  );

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
    const startTime = performance.now();

    const cleanup = () => {
      if (rafId) cancelAnimationFrame(rafId);
      if (videoEl) {
        videoEl.pause();
        videoEl.src = '';
      }
      if (audioEl) {
        audioEl.pause();
        audioEl.src = '';
      }
      if (audioCtx) {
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
        encoderLabel: extension === 'mp4' ? 'MediaRecorder (MP4)' : 'MediaRecorder (WebM)',
      });
    };

    // Draw initial frame before starting recorder
    drawFrame();
    recorder.start(120);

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

    if (audioEl) {
      void audioEl.play().catch(() => {});
    }

    if (videoEl) {
      videoEl.play().then(() => {
        rafId = requestAnimationFrame(tick);
      }).catch(() => {
        // Fallback muted play if browser blocks unmuted programmatic playback
        if (videoEl) {
          videoEl.muted = true;
          videoEl.play().finally(() => {
            rafId = requestAnimationFrame(tick);
          });
        }
      });
    } else {
      rafId = requestAnimationFrame(tick);
    }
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
