import { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  RotateCcw,
  Shield,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { DEFAULT_SECTION_FONT_SCALES } from '../constants/brand';
import {
  AudioTrack,
  EmptyBackdropMode,
  OverlayContent,
  OverlayLayout,
  SectionFontScales,
  VideoSource,
} from '../types/studio';
import {
  drawBichNgocOverlay,
  drawEmptyBackdrop,
  drawRawVideoFrame,
  drawVideoDarkenOverlay,
  ensureOverlayAssetsReady,
  preloadHoaMaiImage,
} from '../utils/overlayRenderer';

export interface PreviewableBatchEntry {
  id: string;
  label: string;
  content: OverlayContent;
  video: VideoSource | null;
}

interface BatchPreviewModalProps {
  entries: PreviewableBatchEntry[];
  activeIndex: number;
  sourceLabel: string;
  sharedVideo: VideoSource | null;
  layout: OverlayLayout;
  emptyBackdropMode: EmptyBackdropMode;
  includeAudio: boolean;
  selectedAudio?: AudioTrack | null;
  audioVolume?: number;
  onClose: () => void;
  onNavigate: (nextIndex: number) => void;
  onUpdateLayout?: (next: OverlayLayout) => void;
  onUpdateFontScale?: (itemId: string, key: keyof SectionFontScales, value: number) => void;
  onResetFontScales?: (itemId: string) => void;
  onEditInSingle?: (itemId: string) => void;
}

const PREVIEW_W = 720;
const PREVIEW_H = 1280;

export function BatchPreviewModal({
  entries,
  activeIndex,
  sourceLabel,
  sharedVideo,
  layout,
  emptyBackdropMode,
  includeAudio,
  selectedAudio = null,
  audioVolume = 1,
  onClose,
  onNavigate,
  onUpdateLayout,
  onUpdateFontScale,
  onResetFontScales,
  onEditInSingle,
}: BatchPreviewModalProps) {
  const safeIndex = Math.max(0, Math.min(entries.length - 1, activeIndex));
  const current = entries[safeIndex];
  const effectiveVideo = current?.video ?? sharedVideo ?? null;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const hoaMaiRef = useRef<HTMLImageElement | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [showSafeZones, setShowSafeZones] = useState(false);
  const [assetsReadyTick, setAssetsReadyTick] = useState(0);

  const renderRef = useRef({
    content: current?.content,
    layout,
    emptyBackdropMode,
    showSafeZones,
    effectiveVideo,
  });
  renderRef.current = {
    content: current?.content,
    layout,
    emptyBackdropMode,
    showSafeZones,
    effectiveVideo,
  };

  // Preload Vietnamese fonts and Hoa Mai SVG once
  useEffect(() => {
    let active = true;
    void ensureOverlayAssetsReady().then(async () => {
      const img = await preloadHoaMaiImage().catch(() => null);
      if (active) {
        hoaMaiRef.current = img;
        setAssetsReadyTick((t) => t + 1);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Keyboard shortcuts: Escape closes, Left/Right flips between posts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowLeft' && safeIndex > 0) {
        onNavigate(safeIndex - 1);
      } else if (e.key === 'ArrowRight' && safeIndex < entries.length - 1) {
        onNavigate(safeIndex + 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [entries.length, onClose, onNavigate, safeIndex]);

  const drawFrame = () => {
    const canvas = canvasRef.current;
    const state = renderRef.current;
    if (!canvas || !state.content) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const video = videoRef.current;
    if (state.effectiveVideo && video && video.readyState >= 2) {
      drawRawVideoFrame(
        ctx,
        video,
        video.videoWidth || PREVIEW_W,
        video.videoHeight || PREVIEW_H,
        PREVIEW_W,
        PREVIEW_H,
        state.layout.fitMode
      );
    } else {
      drawEmptyBackdrop(ctx, PREVIEW_W, PREVIEW_H, state.emptyBackdropMode);
    }

    drawVideoDarkenOverlay(ctx, PREVIEW_W, PREVIEW_H, state.layout.videoDarken);

    drawBichNgocOverlay(ctx, PREVIEW_W, PREVIEW_H, state.content, state.layout, {
      showSafeZones: state.showSafeZones,
      hoaMaiImage: hoaMaiRef.current,
    });
  };

  // Load/reset video when switching between items with different videos
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (!effectiveVideo) {
      video.pause();
      video.removeAttribute('src');
      video.load();
      setIsPlaying(false);
      drawFrame();
      return;
    }
    if (video.getAttribute('src') !== effectiveVideo.url) {
      video.src = effectiveVideo.url;
      video.currentTime = 0;
      video.muted = !includeAudio;
      video.loop = true;
      setIsPlaying(false);
      video.load();
    } else {
      video.muted = !includeAudio;
      drawFrame();
    }
  }, [effectiveVideo?.url, includeAudio]);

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
      audio.currentTime = 0;
      audio.load();
    } else {
      audio.volume = Math.min(1, Math.max(0, audioVolume));
    }
  }, [selectedAudio?.url, audioVolume]);

  useEffect(() => {
    return () => {
      audioRef.current?.pause();
    };
  }, []);

  // Repaint on any content, font scale, layout, safe-zone, or asset change
  useEffect(() => {
    drawFrame();
  }, [current?.id, current?.content, layout, emptyBackdropMode, showSafeZones, assetsReadyTick]);

  // Animation loop while playing
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    const loop = () => {
      drawFrame();
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying]);

  if (!current) return null;

  const scales: SectionFontScales = {
    badge: current.content.fontScales?.badge ?? DEFAULT_SECTION_FONT_SCALES.badge,
    title: current.content.fontScales?.title ?? DEFAULT_SECTION_FONT_SCALES.title,
    subtitle: current.content.fontScales?.subtitle ?? DEFAULT_SECTION_FONT_SCALES.subtitle,
    items: current.content.fontScales?.items ?? DEFAULT_SECTION_FONT_SCALES.items,
    footer: current.content.fontScales?.footer ?? DEFAULT_SECTION_FONT_SCALES.footer,
  };

  const handleTogglePlay = async () => {
    const video = videoRef.current;
    if (!video || !effectiveVideo) return;
    if (video.paused) {
      video.muted = !includeAudio;
      const audio = audioRef.current;
      let audioPlayPromise: Promise<void> | null = null;
      if (audio && selectedAudio) {
        audio.currentTime =
          selectedAudio.durationSec > 0
            ? video.currentTime % selectedAudio.durationSec
            : 0;
        audioPlayPromise = audio.play().catch(() => {});
      }
      try {
        await video.play();
        if (audioPlayPromise) await audioPlayPromise;
        setIsPlaying(true);
      } catch {
        video.muted = true;
        await video.play().catch(() => {});
        if (audioPlayPromise) await audioPlayPromise;
        setIsPlaying(!video.paused);
      }
    } else {
      video.pause();
      audioRef.current?.pause();
      setIsPlaying(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Xem trước bài hàng loạt"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[900px] max-h-[92vh] bg-white rounded-2xl border border-[#E4E2DA] shadow-2xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header */}
        <div className="px-5 py-3.5 border-b border-[#E4E2DA] flex items-center justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <p className="text-xs font-medium text-[#176B5B]">
              {sourceLabel} · Bài {safeIndex + 1} / {entries.length}
            </p>
            <h2 className="text-sm font-bold text-[#1C2120] truncate mt-0.5">
              {current.content.title}
            </h2>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={safeIndex <= 0}
              onClick={() => onNavigate(safeIndex - 1)}
              className="w-8 h-8 rounded-lg border border-[#E4E2DA] flex items-center justify-center text-[#1C2120] hover:bg-[#F6F5F1] disabled:opacity-35 transition-colors"
              title="Bài trước (Phím ←)"
              aria-label="Bài trước"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={safeIndex >= entries.length - 1}
              onClick={() => onNavigate(safeIndex + 1)}
              className="w-8 h-8 rounded-lg border border-[#E4E2DA] flex items-center justify-center text-[#1C2120] hover:bg-[#F6F5F1] disabled:opacity-35 transition-colors"
              title="Bài tiếp theo (Phím →)"
              aria-label="Bài tiếp theo"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="ml-1 w-8 h-8 rounded-lg border border-[#E4E2DA] flex items-center justify-center text-[#5C6562] hover:text-[#1C2120] hover:bg-[#F6F5F1] transition-colors"
              aria-label="Đóng xem trước"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body: Live 9:16 canvas + parsed structure & optional font sliders */}
        <div className="flex-1 overflow-y-auto p-5 grid grid-cols-1 md:grid-cols-[auto_1fr] gap-6 items-start">
          {/* Left: exact 9:16 canvas preview */}
          <div className="flex flex-col items-center gap-2.5">
            <video
              ref={videoRef}
              className="hidden"
              playsInline
              loop
              onLoadedData={() => drawFrame()}
              onSeeked={() => drawFrame()}
            />
            <audio ref={audioRef} className="hidden" loop />

            <div className="w-[270px] sm:w-[300px] aspect-[9/16] rounded-xl overflow-hidden bg-[#1C2120] ring-1 ring-[#E4E2DA] shadow-lg">
              <canvas
                ref={canvasRef}
                width={PREVIEW_W}
                height={PREVIEW_H}
                className="w-full h-full block cursor-pointer"
                onClick={() => {
                  if (effectiveVideo) void handleTogglePlay();
                }}
              />
            </div>

            <div className="flex items-center gap-2">
              {effectiveVideo ? (
                <button
                  type="button"
                  onClick={() => void handleTogglePlay()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#176B5B] text-[#FFF9EF] text-xs font-semibold hover:bg-[#125649] transition-colors"
                >
                  {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  <span>{isPlaying ? 'Tạm dừng' : 'Phát nền'}</span>
                </button>
              ) : null}

              <button
                type="button"
                onClick={() => setShowSafeZones((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                  showSafeZones
                    ? 'bg-[#176B5B] text-[#FFF9EF] border-[#176B5B]'
                    : 'bg-white text-[#1C2120] border-[#E4E2DA] hover:border-[#176B5B]/50'
                }`}
              >
                <Shield className="w-3.5 h-3.5" />
                <span>Vùng an toàn</span>
              </button>
            </div>
          </div>

          {/* Right: parsed summary + live per-post font size controls */}
          <div className="flex flex-col gap-4 min-w-0">
            <div className="rounded-xl bg-[#FAF9F6] border border-[#E4E2DA] p-4 flex flex-col gap-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-[#1C2120]">Nội dung đã nhận diện tự động</span>
                <span className="text-[#5C6562] tabular-nums">
                  {current.content.items.filter(Boolean).length} ý
                </span>
              </div>

              <div className="grid grid-cols-[90px_1fr] gap-y-1.5 gap-x-2">
                <span className="text-[#5C6562]">Nhãn:</span>
                <span className="font-semibold text-[#176B5B]">{current.content.badgeText}</span>

                <span className="text-[#5C6562]">Tiêu đề chính:</span>
                <span className="font-semibold text-[#1C2120]">{current.content.title}</span>

                <span className="text-[#5C6562]">Tiêu đề phụ:</span>
                <span className={current.content.subtitle ? 'font-semibold text-[#9B7500]' : 'text-[#9AA09E]'}>
                  {current.content.subtitle || '(Không có)'}
                </span>

                <span className="text-[#5C6562]">Dòng cuối:</span>
                <span className={current.content.footer ? 'font-medium text-[#1C2120]' : 'text-[#9AA09E]'}>
                  {current.content.footer || '(Không có)'}
                </span>
              </div>

              {current.content.items.filter(Boolean).length > 0 ? (
                <div className="pt-2 border-t border-[#E4E2DA] flex flex-col gap-1">
                  <span className="text-[#5C6562]">Danh sách ý:</span>
                  <ul className="list-disc pl-4 space-y-0.5 text-[#1C2120]">
                    {current.content.items.filter(Boolean).map((line, i) => (
                      <li key={i}>{line}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>

            {onUpdateLayout ? (
              <div className="rounded-xl bg-[#FAF9F6] border border-[#E4E2DA] p-4 flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-[#1C2120]">Độ phủ tối video nền (dùng chung)</span>
                  <span className="font-semibold text-[#176B5B] tabular-nums">
                    {Math.round(layout.videoDarken * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={0.75}
                  step={0.05}
                  value={layout.videoDarken}
                  onChange={(e) =>
                    onUpdateLayout({ ...layout, videoDarken: Number(e.target.value) })
                  }
                />
                <p className="text-[11px] text-[#5C6562]">
                  Áp dụng đồng bộ cho tất cả video bản đơn và hàng loạt.
                </p>
              </div>
            ) : null}

            {onUpdateFontScale ? (
              <div className="rounded-xl bg-[#FAF9F6] border border-[#E4E2DA] p-4 flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1C2120]">
                    <SlidersHorizontal className="w-3.5 h-3.5 text-[#176B5B]" />
                    <span>Cỡ chữ riêng của bài này</span>
                  </span>
                  {onResetFontScales ? (
                    <button
                      type="button"
                      onClick={() => onResetFontScales(current.id)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#5C6562] hover:text-[#176B5B]"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Đặt lại 100%</span>
                    </button>
                  ) : null}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2.5">
                  <label className="flex flex-col gap-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-[#5C6562]">Nhãn (tỷ lệ 1/2 tiêu đề)</span>
                      <span className="font-semibold text-[#1C2120] tabular-nums">
                        {Math.round(scales.badge * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.7}
                      max={1.4}
                      step={0.05}
                      value={scales.badge}
                      onChange={(e) => onUpdateFontScale(current.id, 'badge', Number(e.target.value))}
                    />
                  </label>

                  <label className="flex flex-col gap-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-[#5C6562]">Tiêu đề chính</span>
                      <span className="font-semibold text-[#1C2120] tabular-nums">
                        {Math.round(scales.title * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.65}
                      max={1.45}
                      step={0.05}
                      value={scales.title}
                      onChange={(e) => onUpdateFontScale(current.id, 'title', Number(e.target.value))}
                    />
                  </label>

                  <label className="flex flex-col gap-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-[#5C6562]">Tiêu đề phụ</span>
                      <span className="font-semibold text-[#1C2120] tabular-nums">
                        {Math.round(scales.subtitle * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.65}
                      max={1.45}
                      step={0.05}
                      value={scales.subtitle}
                      onChange={(e) => onUpdateFontScale(current.id, 'subtitle', Number(e.target.value))}
                    />
                  </label>

                  <label className="flex flex-col gap-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-[#5C6562]">Danh sách ý</span>
                      <span className="font-semibold text-[#1C2120] tabular-nums">
                        {Math.round(scales.items * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.65}
                      max={1.45}
                      step={0.05}
                      value={scales.items}
                      onChange={(e) => onUpdateFontScale(current.id, 'items', Number(e.target.value))}
                    />
                  </label>

                  <label className="flex flex-col gap-1 sm:col-span-2">
                    <div className="flex justify-between text-xs">
                      <span className="text-[#5C6562]">Dòng cuối video</span>
                      <span className="font-semibold text-[#1C2120] tabular-nums">
                        {Math.round(scales.footer * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.65}
                      max={1.45}
                      step={0.05}
                      value={scales.footer}
                      onChange={(e) => onUpdateFontScale(current.id, 'footer', Number(e.target.value))}
                    />
                  </label>
                </div>
              </div>
            ) : null}

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              {onEditInSingle ? (
                <button
                  type="button"
                  onClick={() => {
                    onEditInSingle(current.id);
                    onClose();
                  }}
                  className="px-4 py-2 text-xs font-semibold text-[#176B5B] bg-white border border-[#176B5B] rounded-lg hover:bg-[#176B5B]/5 transition-colors"
                >
                  Sửa chi tiết ở Video đơn
                </button>
              ) : null}
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-semibold text-[#FFF9EF] bg-[#176B5B] rounded-lg hover:bg-[#125649] transition-colors"
              >
                Đóng xem trước
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
