import React, { useEffect, useRef, useState } from 'react';
import {
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Shield,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { EMPTY_BACKDROP_OPTIONS } from '../constants/brand';
import {
  AudioTrack,
  EmptyBackdropMode,
  OverlayContent,
  OverlayLayout,
  VideoSource,
} from '../types/studio';
import { formatTimecode } from '../utils/formatters';
import {
  drawBichNgocOverlay,
  drawEmptyBackdrop,
  drawRawVideoFrame,
  drawVideoDarkenOverlay,
  ensureOverlayAssetsReady,
  preloadHoaMaiImage,
} from '../utils/overlayRenderer';

interface VideoPreviewProps {
  videoSource: VideoSource | null;
  content: OverlayContent;
  layout: OverlayLayout;
  emptyBackdropMode: EmptyBackdropMode;
  onEmptyBackdropChange: (mode: EmptyBackdropMode) => void;
  onFitModeChange: (fitMode: 'cover' | 'contain') => void;
  onUploadFile: (file: File) => void;
  onRemoveVideo: () => void;
  showSafeZones: boolean;
  onToggleSafeZones: () => void;
  includeAudio: boolean;
  onToggleIncludeAudio: () => void;
  selectedAudio?: AudioTrack | null;
  audioVolume?: number;
}

// Render preview canvas at crisp 720x1280 (exact 9:16 scale factor of 1080x1920)
const PREVIEW_WIDTH = 720;
const PREVIEW_HEIGHT = 1280;

export function VideoPreview({
  videoSource,
  content,
  layout,
  emptyBackdropMode,
  onEmptyBackdropChange,
  onFitModeChange,
  onUploadFile,
  onRemoveVideo,
  showSafeZones,
  onToggleSafeZones,
  includeAudio,
  onToggleIncludeAudio,
  selectedAudio = null,
  audioVolume = 1,
}: VideoPreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const hoaMaiRef = useRef<HTMLImageElement | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(true);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [assetsTick, setAssetsTick] = useState(0);

  // Keep latest props accessible inside requestAnimationFrame without restarting loop
  const renderStateRef = useRef({
    videoSource,
    content,
    layout,
    emptyBackdropMode,
    showSafeZones,
  });
  renderStateRef.current = {
    videoSource,
    content,
    layout,
    emptyBackdropMode,
    showSafeZones,
  };

  // Preload Vietnamese fonts and 5-petal SVG Hoa Mai vector once
  useEffect(() => {
    let active = true;
    void ensureOverlayAssetsReady().then(async () => {
      const img = await preloadHoaMaiImage().catch(() => null);
      if (active) {
        hoaMaiRef.current = img;
        setAssetsTick((t) => t + 1);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Load/reset hidden video element when videoSource changes
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    if (!videoSource) {
      video.pause();
      video.removeAttribute('src');
      video.load();
      setIsPlaying(false);
      setCurrentTime(0);
      setDuration(0);
      return;
    }

    video.src = videoSource.url;
    video.muted = isMuted;
    video.currentTime = 0;
    setCurrentTime(0);
    setDuration(videoSource.durationSec);
    setIsPlaying(false);
    video.load();
  }, [videoSource?.url]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (!selectedAudio) {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      return;
    }
    if (audio.getAttribute('src') !== selectedAudio.url) {
      audio.src = selectedAudio.url;
      audio.loop = true;
      audio.volume = Math.min(1, Math.max(0, audioVolume));
      audio.muted = isMuted;
      audio.currentTime = 0;
      audio.load();
    }
    if (isPlaying && !isMuted) {
      void audio.play().catch(() => {});
    }
  }, [selectedAudio?.url]);

  useEffect(() => {
    if (!includeAudio && !selectedAudio) {
      setIsMuted(true);
    }
  }, [includeAudio, selectedAudio]);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.muted = !includeAudio || isMuted;
    }
    if (audioRef.current) {
      audioRef.current.muted = isMuted;
      audioRef.current.volume = Math.min(1, Math.max(0, audioVolume));
    }
  }, [isMuted, includeAudio, audioVolume]);

  // Helper to paint a single frame immediately
  const drawSingleFrame = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const state = renderStateRef.current;
    const video = videoRef.current;

    if (state.videoSource && video && video.readyState >= 2) {
      drawRawVideoFrame(
        ctx,
        video,
        video.videoWidth || PREVIEW_WIDTH,
        video.videoHeight || PREVIEW_HEIGHT,
        PREVIEW_WIDTH,
        PREVIEW_HEIGHT,
        state.layout.fitMode
      );
    } else {
      drawEmptyBackdrop(ctx, PREVIEW_WIDTH, PREVIEW_HEIGHT, state.emptyBackdropMode);
    }

    drawVideoDarkenOverlay(ctx, PREVIEW_WIDTH, PREVIEW_HEIGHT, state.layout.videoDarken);

    drawBichNgocOverlay(ctx, PREVIEW_WIDTH, PREVIEW_HEIGHT, state.content, state.layout, {
      showSafeZones: state.showSafeZones,
      hoaMaiImage: hoaMaiRef.current,
    });
  };

  // Repaint on any content, layout, font/SVG asset, or safe-zone change
  useEffect(() => {
    drawSingleFrame();
  }, [content, layout, emptyBackdropMode, showSafeZones, videoSource, assetsTick]);

  // Continuous smooth frame loop while playing video
  useEffect(() => {
    let rafId = 0;
    if (!isPlaying || !videoSource) return;

    const loop = () => {
      drawSingleFrame();
      if (videoRef.current) {
        setCurrentTime(videoRef.current.currentTime);
      }
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, videoSource]);

  const handleTogglePlay = async () => {
    const video = videoRef.current;
    const audio = audioRef.current;
    if (!video || !videoSource) return;

    if (video.paused || video.ended) {
      if (video.ended) {
        video.currentTime = 0;
        if (audio && selectedAudio) audio.currentTime = 0;
      }
      try {
        await video.play();
        if (audio && selectedAudio && !isMuted) {
          audio.currentTime =
            selectedAudio.durationSec > 0
              ? video.currentTime % selectedAudio.durationSec
              : 0;
          void audio.play().catch(() => {});
        }
        setIsPlaying(true);
      } catch {
        video.muted = true;
        setIsMuted(true);
        await video.play().catch(() => {});
        setIsPlaying(!video.paused);
      }
    } else {
      video.pause();
      audio?.pause();
      setIsPlaying(false);
    }
  };

  const handleRestart = () => {
    const video = videoRef.current;
    const audio = audioRef.current;
    if (!video || !videoSource) return;
    video.currentTime = 0;
    if (audio && selectedAudio) {
      audio.currentTime = 0;
    }
    setCurrentTime(0);
    drawSingleFrame();
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const video = videoRef.current;
    const audio = audioRef.current;
    const val = Number(e.target.value);
    setCurrentTime(val);
    if (video && videoSource) {
      video.currentTime = val;
    }
    if (audio && selectedAudio) {
      audio.currentTime =
        selectedAudio.durationSec > 0 ? val % selectedAudio.durationSec : val;
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith('video/')) {
      onUploadFile(file);
    }
  };

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onUploadFile(file);
    }
    e.target.value = '';
  };

  return (
    <div className="flex flex-col items-center gap-4 w-full">
      {/* Hidden video decoder element feeding the live canvas */}
      <video
        ref={videoRef}
        className="hidden"
        playsInline
        loop
        onLoadedData={() => {
          if (videoRef.current) {
            setDuration(videoRef.current.duration || videoSource?.durationSec || 0);
          }
          drawSingleFrame();
        }}
        onSeeked={() => drawSingleFrame()}
        onPlay={() => {
          setIsPlaying(true);
          if (audioRef.current && selectedAudio && !isMuted) {
            void audioRef.current.play().catch(() => {});
          }
        }}
        onPause={() => {
          setIsPlaying(false);
          audioRef.current?.pause();
        }}
      />
      <audio ref={audioRef} className="hidden" loop />

      <input
        ref={fileInputRef}
        type="file"
        accept="video/mp4,video/quicktime,video/webm,video/*"
        className="hidden"
        onChange={handleFileInput}
      />

      {/* Preview top utility strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 w-full max-w-[380px]">
        <span className="text-xs font-medium text-[#5C6562] tabular-nums">
          Xem trước trực tiếp · 9:16
        </span>
        <div className="flex items-center gap-1.5">
          {videoSource ? (
            <button
              type="button"
              onClick={() => onFitModeChange(layout.fitMode === 'cover' ? 'contain' : 'cover')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#1C2120] bg-white border border-[#E4E2DA] rounded-md hover:border-[#176B5B]/50 transition-colors whitespace-nowrap shrink-0"
              title="Chuyển chế độ khung hình video"
            >
              {layout.fitMode === 'cover' ? (
                <>
                  <Minimize2 className="w-3.5 h-3.5 text-[#176B5B]" />
                  <span>Tràn 9:16</span>
                </>
              ) : (
                <>
                  <Maximize2 className="w-3.5 h-3.5 text-[#176B5B]" />
                  <span>Vừa khung</span>
                </>
              )}
            </button>
          ) : null}

          <button
            type="button"
            onClick={onToggleSafeZones}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium border rounded-md transition-colors whitespace-nowrap shrink-0 ${
              showSafeZones
                ? 'bg-[#176B5B] text-[#FFF9EF] border-[#176B5B]'
                : 'bg-white text-[#1C2120] border-[#E4E2DA] hover:border-[#176B5B]/50'
            }`}
            title="Hiển thị vùng an toàn Facebook Reels / TikTok (không xuất vào video)"
          >
            <Shield className="w-3.5 h-3.5" />
            <span>Vùng an toàn</span>
          </button>
        </div>
      </div>

      {/* Exact 9:16 live canvas frame */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`relative w-full max-w-[380px] aspect-[9/16] rounded-xl overflow-hidden bg-[#1C2120] shadow-[0_12px_36px_-12px_rgba(28,33,32,0.28)] ring-1 transition-all ${
          isDragging ? 'ring-2 ring-[#FFD700] scale-[1.01]' : 'ring-[#E4E2DA]'
        }`}
      >
        <canvas
          ref={canvasRef}
          width={PREVIEW_WIDTH}
          height={PREVIEW_HEIGHT}
          className="w-full h-full block"
          onClick={() => {
            if (videoSource) {
              void handleTogglePlay();
            }
          }}
        />

        {/* Drag overlay indicator */}
        {isDragging ? (
          <div className="absolute inset-0 bg-[#176B5B]/80 flex flex-col items-center justify-center gap-2 text-[#FFF9EF] pointer-events-none">
            <Upload className="w-8 h-8" />
            <p className="text-sm font-semibold">Thả video để chèn vào khung 9:16</p>
          </div>
        ) : null}

        {/* Minimal non-obtrusive empty-state upload CTA tucked neatly at very bottom edge */}
        {!videoSource ? (
          <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#1C2120]/85 backdrop-blur-sm border border-[#FFF9EF]/15">
            <span className="text-[11px] text-[#FFF9EF]/90 truncate">Chưa tải video gốc</span>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#176B5B] text-[#FFF9EF] text-[11px] font-semibold hover:bg-[#125649] transition-colors whitespace-nowrap shrink-0"
            >
              <Upload className="w-3 h-3" />
              <span>Tải video</span>
            </button>
          </div>
        ) : null}
      </div>

      {/* Controls below canvas */}
      {videoSource ? (
        <div className="w-full max-w-[380px] bg-white border border-[#E4E2DA] rounded-lg px-3.5 py-2.5 flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleTogglePlay}
              className="w-8 h-8 rounded-md bg-[#176B5B] text-[#FFF9EF] flex items-center justify-center hover:bg-[#125649] transition-colors shrink-0"
              aria-label={isPlaying ? 'Tạm dừng' : 'Phát'}
            >
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
            </button>
            <button
              type="button"
              onClick={handleRestart}
              className="w-8 h-8 rounded-md border border-[#E4E2DA] text-[#1C2120] flex items-center justify-center hover:bg-[#F6F5F1] transition-colors shrink-0"
              aria-label="Phát lại từ đầu"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>

            <input
              type="range"
              min={0}
              max={Math.max(duration, 0.1)}
              step={0.05}
              value={Math.min(currentTime, duration || 0.1)}
              onChange={handleSeek}
              className="flex-1 h-1.5 cursor-pointer"
              aria-label="Thanh thời gian video"
            />

            <span className="text-[11px] font-medium text-[#5C6562] tabular-nums whitespace-nowrap shrink-0">
              {formatTimecode(currentTime)} / {formatTimecode(duration)}
            </span>

            <button
              type="button"
              onClick={() => {
                if (!includeAudio && !selectedAudio) {
                  onToggleIncludeAudio();
                  if (videoRef.current) videoRef.current.muted = false;
                  setIsMuted(false);
                } else {
                  const nextMuted = !isMuted;
                  if (videoRef.current) {
                    videoRef.current.muted = !includeAudio || nextMuted;
                  }
                  if (audioRef.current) {
                    audioRef.current.muted = nextMuted;
                    if (!nextMuted && isPlaying && selectedAudio) {
                      void audioRef.current.play().catch(() => {});
                    }
                  }
                  setIsMuted(nextMuted);
                }
              }}
              className={`w-8 h-8 rounded-md border flex items-center justify-center transition-colors shrink-0 ${
                !includeAudio && !selectedAudio
                  ? 'border-red-200 bg-red-50 text-red-700 hover:bg-red-100'
                  : 'border-[#E4E2DA] text-[#1C2120] hover:bg-[#F6F5F1]'
              }`}
              title={
                !includeAudio && !selectedAudio
                  ? 'Clip gốc đang tắt tiếng (bấm để bật lại)'
                  : isMuted
                    ? 'Bật nghe thử âm thanh'
                    : 'Tắt nghe thử âm thanh'
              }
              aria-label={
                !includeAudio && !selectedAudio
                  ? 'Bật lại âm thanh gốc'
                  : isMuted
                    ? 'Bật âm thanh'
                    : 'Tắt âm thanh'
              }
            >
              {(!includeAudio && !selectedAudio) || isMuted ? (
                <VolumeX className="w-3.5 h-3.5" />
              ) : (
                <Volume2 className="w-3.5 h-3.5" />
              )}
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#E4E2DA] text-xs text-[#5C6562]">
            <span className="truncate font-medium text-[#1C2120]" title={videoSource.name}>
              {videoSource.name}
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="text-xs font-medium text-[#176B5B] hover:underline whitespace-nowrap"
              >
                Đổi video
              </button>
              <span aria-hidden="true" className="text-[#D5D2C8]">·</span>
              <button
                type="button"
                onClick={onRemoveVideo}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#5C6562] hover:text-red-700 whitespace-nowrap"
                title="Gỡ video"
              >
                <Trash2 className="w-3 h-3" />
                <span>Gỡ</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="w-full max-w-[380px] flex items-center justify-between gap-2 px-1">
          <span className="text-xs text-[#5C6562] whitespace-nowrap">Nền kiểm tra:</span>
          <div className="inline-flex items-center gap-1 p-1 bg-[#ECEAE2] rounded-lg">
            {EMPTY_BACKDROP_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onEmptyBackdropChange(opt.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  emptyBackdropMode === opt.id
                    ? 'bg-white text-[#1C2120] shadow-xs'
                    : 'text-[#5C6562] hover:text-[#1C2120]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
