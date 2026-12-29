import React, { useMemo, useRef, useState } from 'react';
import JSZip from 'jszip';
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  FileText,
  FolderArchive,
  Loader2,
  Play,
  SlidersHorizontal,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { DEFAULT_OVERLAY_CONTENT, DEFAULT_SECTION_FONT_SCALES } from '../constants/brand';
import {
  AudioTrack,
  BatchItem,
  EmptyBackdropMode,
  ExportedVideoResult,
  ExportSettings,
  OverlayContent,
  OverlayLayout,
  SectionFontScales,
  VideoSource,
} from '../types/studio';
import { BATCH_SCRIPT_EXAMPLE, makeId, parseBatchScripts } from '../utils/batchParser';
import { formatBytes, loadVideoFile, triggerBlobDownload } from '../utils/formatters';
import { exportReelVideo, unlockMobileAudioContext } from '../utils/videoExporter';
import { AudioLibraryPanel } from './AudioLibraryPanel';
import { BatchPreviewModal } from './BatchPreviewModal';

interface BatchStudioProps {
  items: BatchItem[];
  sharedVideo: VideoSource | null;
  isSharedVideoSaved?: boolean;
  layout: OverlayLayout;
  exportSettings: ExportSettings;
  defaultContent: OverlayContent;
  emptyBackdropMode: EmptyBackdropMode;
  onItemsChange: React.Dispatch<React.SetStateAction<BatchItem[]>>;
  onLayoutChange: (next: OverlayLayout) => void;
  onLoadItemToEditor: (item: BatchItem) => void;
  onPreviewResult: (result: ExportedVideoResult) => void;
  onUploadSharedVideo: (file: File) => void;
  onRemoveSharedVideo?: () => void;
  onToggleIncludeAudio?: () => void;
  savedAudios: AudioTrack[];
  selectedAudioId: string | null;
  audioVolume: number;
  onUploadAudio: (file: File) => void;
  onSelectAudio: (id: string | null) => void;
  onDeleteAudio: (id: string) => void;
  onAudioVolumeChange: (volume: number) => void;
}

export function BatchStudio({
  items,
  sharedVideo,
  isSharedVideoSaved,
  layout,
  exportSettings,
  defaultContent,
  emptyBackdropMode,
  onItemsChange,
  onLayoutChange,
  onLoadItemToEditor,
  onPreviewResult,
  onUploadSharedVideo,
  onRemoveSharedVideo,
  onToggleIncludeAudio,
  savedAudios,
  selectedAudioId,
  audioVolume,
  onUploadAudio,
  onSelectAudio,
  onDeleteAudio,
  onAudioVolumeChange,
}: BatchStudioProps) {
  const selectedAudioTrack =
    savedAudios.find((t) => t.id === selectedAudioId) ?? null;
  const multiVideoInputRef = useRef<HTMLInputElement | null>(null);
  const sharedVideoInputRef = useRef<HTMLInputElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const [showScriptImport, setShowScriptImport] = useState(true);
  const [scriptText, setScriptText] = useState('');
  const [expandedFontRowId, setExpandedFontRowId] = useState<string | null>(null);
  const [previewState, setPreviewState] = useState<{
    source: 'draft' | 'queue';
    index: number;
  } | null>(null);
  const [isRunningBatch, setIsRunningBatch] = useState(false);
  const [isZipping, setIsZipping] = useState(false);
  const [batchError, setBatchError] = useState<string | null>(null);
  const [batchSuccess, setBatchSuccess] = useState<string | null>(null);

  const updateItemSectionScale = (
    itemId: string,
    key: keyof SectionFontScales,
    value: number
  ) => {
    onItemsChange((prev) =>
      prev.map((item) => {
        if (item.id !== itemId) return item;
        const currentScales: SectionFontScales = {
          badge: item.content.fontScales?.badge ?? DEFAULT_SECTION_FONT_SCALES.badge,
          title: item.content.fontScales?.title ?? DEFAULT_SECTION_FONT_SCALES.title,
          subtitle: item.content.fontScales?.subtitle ?? DEFAULT_SECTION_FONT_SCALES.subtitle,
          items: item.content.fontScales?.items ?? DEFAULT_SECTION_FONT_SCALES.items,
          footer: item.content.fontScales?.footer ?? DEFAULT_SECTION_FONT_SCALES.footer,
        };
        return {
          ...item,
          content: {
            ...item.content,
            fontScales: {
              ...currentScales,
              [key]: value,
            },
          },
        };
      })
    );
  };

  const resetItemSectionScales = (itemId: string) => {
    onItemsChange((prev) =>
      prev.map((item) =>
        item.id === itemId
          ? { ...item, content: { ...item.content, fontScales: { ...DEFAULT_SECTION_FONT_SCALES } } }
          : item
      )
    );
  };

  const previewParsed = useMemo(
    () => parseBatchScripts(scriptText, defaultContent.badgeText || DEFAULT_OVERLAY_CONTENT.badgeText),
    [scriptText, defaultContent.badgeText]
  );

  const doneCount = items.filter((item) => item.status === 'done' && item.result).length;
  const errorCount = items.filter((item) => item.status === 'error').length;

  const handleMultiVideoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    setBatchError(null);
    const created: BatchItem[] = [];
    for (const file of files) {
      try {
        const video = await loadVideoFile(file);
        created.push({
          id: makeId('batch'),
          label: file.name.replace(/\.[^/.]+$/, ''),
          content: { ...defaultContent, items: [...defaultContent.items] },
          video,
          status: 'pending',
          progress: 0,
        });
      } catch (err) {
        setBatchError(err instanceof Error ? err.message : 'Không thể đọc tệp video.');
      }
    }

    if (created.length > 0) {
      onItemsChange((prev) => [...prev, ...created]);
    }
  };

  const handleSharedVideoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) onUploadSharedVideo(file);
    e.target.value = '';
  };

  const handleItemVideoUpload = async (itemId: string, file: File) => {
    try {
      const video = await loadVideoFile(file);
      onItemsChange((prev) =>
        prev.map((item) =>
          item.id === itemId ? { ...item, video, status: 'pending', progress: 0 } : item
        )
      );
    } catch (err) {
      setBatchError(err instanceof Error ? err.message : 'Không thể đọc tệp video.');
    }
  };

  const handleImportScripts = (startImmediately = false) => {
    const parsed = parseBatchScripts(
      scriptText,
      defaultContent.badgeText || DEFAULT_OVERLAY_CONTENT.badgeText
    );
    if (parsed.length === 0) {
      setBatchSuccess(null);
      setBatchError('Chưa nhận diện được bài viết nào. Vui lòng dán nội dung bài viết vào khung.');
      return;
    }
    setBatchError(null);
    const updatedQueue = [...items, ...parsed];
    onItemsChange(updatedQueue);
    setScriptText('');
    setBatchSuccess(`Đã thêm ${parsed.length} bài vào hàng đợi sản xuất video.`);

    if (startImmediately) {
      void runBatchQueue(parsed);
    }
  };

  const handleDuplicate = (item: BatchItem) => {
    onItemsChange((prev) => [
      ...prev,
      {
        ...item,
        id: makeId('batch'),
        label: `${item.label} (bản sao)`,
        content: { ...item.content, items: [...item.content.items] },
        status: 'pending',
        progress: 0,
        result: undefined,
        errorMessage: undefined,
      },
    ]);
  };

  const handleDelete = (itemId: string) => {
    onItemsChange((prev) => prev.filter((item) => item.id !== itemId));
  };

  const runBatchQueue = async (queue: BatchItem[]) => {
    if (queue.length === 0 || isRunningBatch) return;
    unlockMobileAudioContext();
    setBatchError(null);
    setIsRunningBatch(true);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    for (const target of queue) {
      if (controller.signal.aborted) break;

      onItemsChange((prev) =>
        prev.map((item) =>
          item.id === target.id
            ? { ...item, status: 'processing', progress: 1, errorMessage: undefined }
            : item
        )
      );

      try {
        const result = await exportReelVideo({
          videoSource: target.video ?? sharedVideo,
          content: target.content,
          layout,
          settings: exportSettings,
          audioTrack: selectedAudioTrack,
          audioVolume,
          emptyBackdropMode,
          signal: controller.signal,
          onProgress: (progress) => {
            onItemsChange((prev) =>
              prev.map((item) =>
                item.id === target.id ? { ...item, progress } : item
              )
            );
          },
        });

        onItemsChange((prev) =>
          prev.map((item) =>
            item.id === target.id
              ? { ...item, status: 'done', progress: 100, result }
              : item
          )
        );
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          onItemsChange((prev) =>
            prev.map((item) =>
              item.id === target.id ? { ...item, status: 'pending', progress: 0 } : item
            )
          );
          break;
        }
        onItemsChange((prev) =>
          prev.map((item) =>
            item.id === target.id
              ? {
                  ...item,
                  status: 'error',
                  progress: 0,
                  errorMessage: err instanceof Error ? err.message : 'Xuất video thất bại.',
                }
              : item
          )
        );
      }
    }

    abortControllerRef.current = null;
    setIsRunningBatch(false);
  };

  const handleStartBatch = async () => {
    if (items.length === 0 || isRunningBatch) return;
    const queue =
      items.some((i) => i.status !== 'done')
        ? items.filter((i) => i.status !== 'done')
        : items;
    await runBatchQueue(queue);
  };

  const handleCancelBatch = () => {
    abortControllerRef.current?.abort();
  };

  const handleDownloadZip = async () => {
    const completed = items.filter((item) => item.status === 'done' && item.result);
    if (completed.length === 0) return;

    setIsZipping(true);
    try {
      const zip = new JSZip();
      completed.forEach((item, idx) => {
        if (!item.result) return;
        const prefix = String(idx + 1).padStart(2, '0');
        zip.file(`${prefix}-${item.result.fileName}`, item.result.blob);
      });
      const blob = await zip.generateAsync({ type: 'blob' });
      triggerBlobDownload(blob, 'bich-ngoc-reels-batch.zip');
    } finally {
      setIsZipping(false);
    }
  };

  const handleClearCompleted = () => {
    onItemsChange((prev) => prev.filter((item) => item.status !== 'done'));
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Hidden inputs */}
      <input
        ref={multiVideoInputRef}
        type="file"
        accept="video/mp4,video/quicktime,video/webm,video/*"
        multiple
        className="hidden"
        onChange={handleMultiVideoUpload}
      />
      <input
        ref={sharedVideoInputRef}
        type="file"
        accept="video/mp4,video/quicktime,video/webm,video/*"
        className="hidden"
        onChange={handleSharedVideoChange}
      />

      {/* Toolbar */}
      <div className="bg-white border border-[#E4E2DA] rounded-xl p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-lg font-bold text-[#1C2120]">Tạo video hàng loạt</h1>
            <p className="text-sm text-[#5C6562] mt-0.5 tabular-nums">
              {items.length} mục trong hàng đợi
              {doneCount > 0 ? ` · ${doneCount} hoàn tất` : ''}
              {errorCount > 0 ? ` · ${errorCount} lỗi` : ''}
              {sharedVideo
                ? ` · Video nền mặc định: ${sharedVideo.name}${isSharedVideoSaved ? ' (Đã lưu tự động)' : ''}`
                : ' · Chưa có video nền mặc định'}
              {` · Cố định ${exportSettings.fixedDurationSec}s/video`}
              {exportSettings.includeAudio ? ' · Có tiếng gốc' : ' · Đã tắt tiếng clip'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onToggleIncludeAudio ? (
              <button
                type="button"
                onClick={onToggleIncludeAudio}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border rounded-lg transition-colors whitespace-nowrap ${
                  !exportSettings.includeAudio
                    ? 'bg-red-50 border-red-200 text-red-700 hover:bg-red-100'
                    : 'bg-white border-[#E4E2DA] text-[#1C2120] hover:border-[#176B5B]/50'
                }`}
                title="Bật/tắt âm thanh của clip đưa vào (áp dụng cả đơn & hàng loạt)"
              >
                {!exportSettings.includeAudio ? (
                  <>
                    <VolumeX className="w-3.5 h-3.5" />
                    <span>Đã tắt tiếng</span>
                  </>
                ) : (
                  <>
                    <Volume2 className="w-3.5 h-3.5 text-[#176B5B]" />
                    <span>Tắt tiếng clip</span>
                  </>
                )}
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => sharedVideoInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white border border-[#E4E2DA] rounded-lg text-[#1C2120] hover:border-[#176B5B]/50 transition-colors whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5 text-[#176B5B]" />
              <span>{sharedVideo ? 'Đổi video chung' : 'Chọn video chung'}</span>
            </button>
            {sharedVideo && onRemoveSharedVideo ? (
              <button
                type="button"
                onClick={onRemoveSharedVideo}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-[#E4E2DA] rounded-lg text-[#5C6562] hover:text-red-700 hover:border-red-200 transition-colors whitespace-nowrap"
                title="Xóa video nền đã lưu"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Xóa video</span>
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => multiVideoInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white border border-[#E4E2DA] rounded-lg text-[#1C2120] hover:border-[#176B5B]/50 transition-colors whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5 text-[#176B5B]" />
              <span>Tải nhiều video</span>
            </button>
            <button
              type="button"
              onClick={() => setShowScriptImport((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white border border-[#E4E2DA] rounded-lg text-[#1C2120] hover:border-[#176B5B]/50 transition-colors whitespace-nowrap"
            >
              <FileText className="w-3.5 h-3.5 text-[#176B5B]" />
              <span>Nhập kịch bản</span>
            </button>
          </div>
        </div>

        {batchError ? (
          <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{batchError}</span>
          </div>
        ) : null}

        {batchSuccess ? (
          <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg bg-[#176B5B]/8 border border-[#176B5B]/25 text-xs text-[#176B5B] font-medium">
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              {batchSuccess}
            </span>
            <button
              type="button"
              onClick={() => setBatchSuccess(null)}
              className="p-0.5 hover:opacity-70"
              aria-label="Đóng thông báo"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : null}

        {/* Shared layout & darkening controls (always visible, synced live with Single Studio) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 pt-4 border-t border-[#E4E2DA]">
          <label className="flex flex-col gap-1">
            <div className="flex justify-between text-xs">
              <span className="font-semibold text-[#1C2120]">Độ phủ tối video nền</span>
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
                onLayoutChange({ ...layout, videoDarken: Number(e.target.value) })
              }
            />
          </label>

          <label className="flex flex-col gap-1">
            <div className="flex justify-between text-xs">
              <span className="text-[#5C6562]">Dịch dọc (0% = giữa)</span>
              <span className="font-semibold text-[#1C2120] tabular-nums">
                {layout.verticalOffset > 0 ? '+' : ''}
                {Math.round(layout.verticalOffset * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={-0.18}
              max={0.18}
              step={0.01}
              value={layout.verticalOffset}
              onChange={(e) =>
                onLayoutChange({ ...layout, verticalOffset: Number(e.target.value) })
              }
            />
          </label>

          <label className="flex flex-col gap-1">
            <div className="flex justify-between text-xs">
              <span className="text-[#5C6562]">Tiêu đề → nội dung</span>
              <span className="font-semibold text-[#1C2120] tabular-nums">
                {layout.headerListGap.toFixed(1)} dòng
              </span>
            </div>
            <input
              type="range"
              min={0.5}
              max={2.5}
              step={0.1}
              value={layout.headerListGap}
              onChange={(e) =>
                onLayoutChange({ ...layout, headerListGap: Number(e.target.value) })
              }
            />
          </label>

          <label className="flex flex-col gap-1">
            <div className="flex justify-between text-xs">
              <span className="text-[#5C6562]">Nội dung → dòng cuối</span>
              <span className="font-semibold text-[#1C2120] tabular-nums">
                {layout.listFooterGap.toFixed(1)} dòng
              </span>
            </div>
            <input
              type="range"
              min={0.5}
              max={2.5}
              step={0.1}
              value={layout.listFooterGap}
              onChange={(e) =>
                onLayoutChange({ ...layout, listFooterGap: Number(e.target.value) })
              }
            />
          </label>

          <label className="flex flex-col gap-1">
            <div className="flex justify-between text-xs">
              <span className="text-[#5C6562]">Cỡ chữ chung</span>
              <span className="font-semibold text-[#1C2120] tabular-nums">
                {Math.round(layout.fontScale * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0.78}
              max={1.22}
              step={0.02}
              value={layout.fontScale}
              onChange={(e) =>
                onLayoutChange({ ...layout, fontScale: Number(e.target.value) })
              }
            />
          </label>
        </div>

        {/* Saved audio library (max 3 tracks, synced live with Single Studio) */}
        <div className="pt-4 border-t border-[#E4E2DA]">
          <AudioLibraryPanel
            tracks={savedAudios}
            selectedAudioId={selectedAudioId}
            audioVolume={audioVolume}
            onUploadAudio={onUploadAudio}
            onSelectAudio={onSelectAudio}
            onDeleteAudio={onDeleteAudio}
            onVolumeChange={onAudioVolumeChange}
            compact
          />
        </div>

        {showScriptImport ? (
          <div className="pt-4 border-t border-[#E4E2DA] flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-medium text-[#1C2120]">
                Dán nội dung (<strong>Dòng 1 = tiêu đề chính · Dòng 2 = tiêu đề phụ · Dòng cuối không bắt buộc, nếu có gõ <code className="px-1 py-0.5 bg-[#F6F5F1] rounded font-mono text-[#1C2120]">- </code> đầu dòng</strong>; mỗi bài cách nhau bằng dòng trống hoặc <code className="px-1.5 py-0.5 bg-[#F6F5F1] rounded font-mono text-[#1C2120]">---</code>).
              </p>
              <button
                type="button"
                onClick={() => setScriptText(BATCH_SCRIPT_EXAMPLE)}
                className="text-xs font-medium text-[#176B5B] hover:underline whitespace-nowrap"
              >
                Chèn ví dụ mẫu
              </button>
            </div>
            <textarea
              rows={6}
              value={scriptText}
              onChange={(e) => setScriptText(e.target.value)}
              placeholder={'Tiêu đề chính (Dòng 1)\nTiêu đề phụ (Dòng 2)\nÝ nội dung 1\nÝ nội dung 2\n- Câu hỏi cuối bài? (nếu có)\n- Lưu lại nhé! (nếu có)\n\n(Để trống 1 dòng hoặc gõ --- giữa các bài)'}
              className="w-full px-3.5 py-2.5 text-sm font-sans leading-relaxed text-[#1C2120] bg-[#F6F5F1] border border-[#E4E2DA] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#176B5B]/30 focus:border-[#176B5B]"
            />

            {/* Live parsed preview before adding to queue */}
            {previewParsed.length > 0 ? (
              <div className="rounded-lg bg-[#FAF9F6] border border-[#E4E2DA] p-3 flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#176B5B] tabular-nums">
                    Nhận diện sẵn {previewParsed.length} bài (nhấn Xem trước để kiểm tra khung 9:16):
                  </span>
                  <button
                    type="button"
                    onClick={() => setPreviewState({ source: 'draft', index: 0 })}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#176B5B] hover:underline whitespace-nowrap"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Xem tất cả</span>
                  </button>
                </div>
                <div className="flex flex-col divide-y divide-[#E4E2DA] max-h-48 overflow-y-auto studio-scroll">
                  {previewParsed.map((p, i) => (
                    <div key={p.id} className="py-2 text-xs flex items-center justify-between gap-3">
                      <div className="flex flex-col gap-0.5 min-w-0">
                        <span className="font-semibold text-[#1C2120] truncate">
                          {i + 1}. {p.content.title}
                        </span>
                        {p.content.subtitle ? (
                          <span className="text-[#8E6A1C] font-medium truncate">
                            Phụ: {p.content.subtitle}
                          </span>
                        ) : null}
                        <span className="text-[#5C6562] truncate">
                          {p.content.items.length} dòng nội dung
                          {p.content.footer ? ` · Cuối: "${p.content.footer}"` : ''}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPreviewState({ source: 'draft', index: i })}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-white border border-[#E4E2DA] text-xs font-semibold text-[#176B5B] hover:border-[#176B5B] hover:bg-[#176B5B]/5 transition-colors whitespace-nowrap shrink-0"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Xem trước</span>
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <p className="text-xs text-[#5C6562]">
                Dán nội dung bài viết vào ô trên để xem trước cách tách tiêu đề chính và tiêu đề phụ.
              </p>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setScriptText('')}
                className="mr-auto px-2.5 py-1.5 text-xs font-medium text-[#5C6562] hover:text-red-700"
              >
                Xóa ô nhập
              </button>
              <button
                type="button"
                onClick={() => setShowScriptImport(false)}
                className="px-3.5 py-2 text-xs font-medium text-[#5C6562] hover:text-[#1C2120]"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => handleImportScripts(false)}
                disabled={previewParsed.length === 0}
                className="px-4 py-2 text-xs font-semibold text-[#176B5B] bg-white border border-[#176B5B] rounded-lg hover:bg-[#176B5B]/5 transition-colors disabled:opacity-40"
              >
                Thêm vào hàng đợi ({previewParsed.length})
              </button>
              <button
                type="button"
                onClick={() => handleImportScripts(true)}
                disabled={previewParsed.length === 0 || isRunningBatch}
                className="px-4 py-2 text-xs font-semibold text-[#FFF9EF] bg-[#176B5B] rounded-lg hover:bg-[#125649] transition-colors disabled:opacity-40"
              >
                Đưa vào sản xuất ngay ({previewParsed.length})
              </button>
            </div>
          </div>
        ) : null}

        {/* Action bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[#E4E2DA]">
          <span className="text-xs text-[#5C6562] tabular-nums">
            Áp dụng chung với Video đơn · {exportSettings.resolution.replace('x', '×')} · {exportSettings.fps} FPS ·{' '}
            {exportSettings.includeAudio ? 'Giữ tiếng clip gốc' : 'Tắt tiếng clip gốc'}
            {selectedAudioTrack ? ` · Nhạc nền: ${selectedAudioTrack.name}` : ''}
          </span>

          <div className="flex flex-wrap items-center gap-2">
            {doneCount > 0 ? (
              <>
                <button
                  type="button"
                  onClick={handleClearCompleted}
                  disabled={isRunningBatch}
                  className="px-3.5 py-2 text-xs font-medium text-[#5C6562] hover:text-[#1C2120] disabled:opacity-40 whitespace-nowrap"
                >
                  Xóa mục đã xong
                </button>
                <button
                  type="button"
                  onClick={handleDownloadZip}
                  disabled={isZipping}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-white border border-[#176B5B] text-[#176B5B] rounded-lg hover:bg-[#176B5B]/5 transition-colors whitespace-nowrap disabled:opacity-50"
                >
                  {isZipping ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <FolderArchive className="w-3.5 h-3.5" />
                  )}
                  <span>Tải tất cả ZIP ({doneCount})</span>
                </button>
              </>
            ) : null}

            {isRunningBatch ? (
              <button
                type="button"
                onClick={handleCancelBatch}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-red-700 text-white rounded-lg hover:bg-red-800 transition-colors whitespace-nowrap"
              >
                <X className="w-3.5 h-3.5" />
                <span>Dừng xử lý</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleStartBatch}
                disabled={items.length === 0}
                className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold bg-[#176B5B] text-[#FFF9EF] rounded-lg hover:bg-[#125649] transition-colors whitespace-nowrap disabled:opacity-40"
              >
                <Play className="w-3.5 h-3.5" />
                <span>Bắt đầu xuất ({items.length})</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Queue table */}
      <div className="bg-white border border-[#E4E2DA] rounded-xl overflow-hidden">
        {items.length === 0 ? (
          <div className="py-16 px-6 flex flex-col items-center justify-center text-center gap-3">
            <FileText className="w-8 h-8 text-[#B8B4A8]" />
            <div>
              <h2 className="text-sm font-bold text-[#1C2120]">Hàng đợi đang trống</h2>
              <p className="text-xs text-[#5C6562] mt-1 max-w-md">
                Tải nhiều video cùng lúc, dán danh sách kịch bản bằng dấu &ldquo;---&rdquo;, hoặc nhấn &ldquo;Thêm vào hàng loạt&rdquo; từ màn hình Video đơn.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 mt-1">
              <button
                type="button"
                onClick={() => setShowScriptImport(true)}
                className="px-4 py-2 text-xs font-semibold bg-[#176B5B] text-[#FFF9EF] rounded-lg hover:bg-[#125649] transition-colors"
              >
                Nhập kịch bản mẫu
              </button>
              <button
                type="button"
                onClick={() => multiVideoInputRef.current?.click()}
                className="px-4 py-2 text-xs font-medium bg-white border border-[#E4E2DA] text-[#1C2120] rounded-lg hover:border-[#176B5B]/50 transition-colors"
              >
                Chọn nhiều video
              </button>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[740px]">
              <thead>
                <tr className="border-b border-[#E4E2DA] bg-[#FAF9F6] text-xs font-semibold text-[#5C6562]">
                  <th className="py-3 px-4 w-12 text-center">#</th>
                  <th className="py-3 px-4">Tiêu đề & Nội dung</th>
                  <th className="py-3 px-4 w-52">Video nền</th>
                  <th className="py-3 px-4 w-44">Trạng thái</th>
                  <th className="py-3 px-4 w-72 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E2DA] text-sm">
                {items.map((item, idx) => {
                  const effectiveVideo = item.video ?? sharedVideo;
                  const isFontExpanded = expandedFontRowId === item.id;
                  const scales: SectionFontScales = {
                    badge: item.content.fontScales?.badge ?? DEFAULT_SECTION_FONT_SCALES.badge,
                    title: item.content.fontScales?.title ?? DEFAULT_SECTION_FONT_SCALES.title,
                    subtitle:
                      item.content.fontScales?.subtitle ?? DEFAULT_SECTION_FONT_SCALES.subtitle,
                    items: item.content.fontScales?.items ?? DEFAULT_SECTION_FONT_SCALES.items,
                    footer: item.content.fontScales?.footer ?? DEFAULT_SECTION_FONT_SCALES.footer,
                  };
                  return (
                    <React.Fragment key={item.id}>
                      <tr className="hover:bg-[#FAF9F6]/70 transition-colors">
                        <td className="py-3.5 px-4 text-center text-xs font-medium text-[#5C6562] tabular-nums">
                          {String(idx + 1).padStart(2, '0')}
                        </td>

                        <td className="py-3.5 px-4">
                          <div className="flex flex-col gap-0.5 max-w-[380px]">
                            <span
                              className="font-semibold text-[#1C2120] truncate"
                              title={item.content.title}
                            >
                              {item.content.title}
                            </span>
                            {item.content.subtitle ? (
                              <span
                                className="text-xs font-medium text-[#8E6A1C] truncate"
                                title={item.content.subtitle}
                              >
                                Phụ: {item.content.subtitle}
                              </span>
                            ) : null}
                            <span className="text-xs text-[#5C6562] truncate">
                              {item.content.badgeText} · {item.content.items.filter(Boolean).length}{' '}
                              dòng nội dung
                              {item.content.footer ? ` · ${item.content.footer}` : ''}
                            </span>
                          </div>
                        </td>

                        <td className="py-3.5 px-4">
                          <label className="inline-flex items-center gap-1.5 text-xs text-[#1C2120] cursor-pointer hover:text-[#176B5B]">
                            <input
                              type="file"
                              accept="video/mp4,video/quicktime,video/webm,video/*"
                              className="hidden"
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (file) void handleItemVideoUpload(item.id, file);
                                e.target.value = '';
                              }}
                            />
                            <Upload className="w-3.5 h-3.5 text-[#176B5B] shrink-0" />
                            <span
                              className="truncate max-w-[160px]"
                              title={effectiveVideo?.name || 'Dùng nền kiểm tra'}
                            >
                              {item.video
                                ? item.video.name
                                : sharedVideo
                                  ? `Chung: ${sharedVideo.name}`
                                  : 'Chọn video riêng'}
                            </span>
                          </label>
                        </td>

                        <td className="py-3.5 px-4">
                          {item.status === 'pending' ? (
                            <span className="text-xs font-medium text-[#5C6562]">Chờ xử lý</span>
                          ) : item.status === 'processing' ? (
                            <div className="flex flex-col gap-1">
                              <div className="flex items-center justify-between text-xs">
                                <span className="inline-flex items-center gap-1.5 font-medium text-[#176B5B]">
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                  Đang xuất
                                </span>
                                <span className="tabular-nums font-semibold text-[#176B5B]">
                                  {item.progress}%
                                </span>
                              </div>
                              <div className="w-full h-1.5 bg-[#E4E2DA] rounded-full overflow-hidden">
                                <div
                                  className="h-full bg-[#176B5B] transition-all duration-150"
                                  style={{ width: `${Math.max(4, item.progress)}%` }}
                                />
                              </div>
                            </div>
                          ) : item.status === 'done' && item.result ? (
                            <div className="flex flex-col gap-0.5">
                              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#176B5B]">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Hoàn tất ({item.result.extension.toUpperCase()})
                              </span>
                              <span className="text-[11px] text-[#5C6562] tabular-nums">
                                {formatBytes(item.result.sizeBytes)}
                              </span>
                            </div>
                          ) : (
                            <span
                              className="inline-flex items-center gap-1 text-xs font-medium text-red-700"
                              title={item.errorMessage}
                            >
                              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate max-w-[140px]">
                                {item.errorMessage || 'Lỗi'}
                              </span>
                            </span>
                          )}
                        </td>

                        <td className="py-3.5 px-4 text-right">
                          <div className="inline-flex items-center justify-end gap-1">
                            {item.result ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => item.result && onPreviewResult(item.result)}
                                  className="p-1.5 rounded-md text-[#176B5B] hover:bg-[#176B5B]/10 transition-colors"
                                  title="Phát lại video MP4 đã xuất"
                                >
                                  <Play className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    item.result &&
                                    triggerBlobDownload(item.result.blob, item.result.fileName)
                                  }
                                  className="p-1.5 rounded-md text-[#176B5B] hover:bg-[#176B5B]/10 transition-colors"
                                  title="Tải video"
                                >
                                  <Download className="w-4 h-4" />
                                </button>
                              </>
                            ) : null}

                            <button
                              type="button"
                              onClick={() => setPreviewState({ source: 'queue', index: idx })}
                              className="inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold text-[#176B5B] bg-[#176B5B]/8 border border-[#176B5B]/25 rounded-md hover:bg-[#176B5B]/15 transition-colors whitespace-nowrap"
                              title="Xem trước khung 9:16 của bài này trước khi xuất"
                            >
                              <Eye className="w-3 h-3" />
                              <span>Xem</span>
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                setExpandedFontRowId(isFontExpanded ? null : item.id)
                              }
                              className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-medium border rounded-md transition-colors whitespace-nowrap ${
                                isFontExpanded
                                  ? 'bg-[#176B5B] text-[#FFF9EF] border-[#176B5B]'
                                  : 'text-[#1C2120] border-[#E4E2DA] hover:border-[#176B5B]/50'
                              }`}
                              title="Chỉnh cỡ chữ riêng cho bài này"
                            >
                              <SlidersHorizontal className="w-3 h-3" />
                              <span>Cỡ chữ</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => onLoadItemToEditor(item)}
                              className="px-2.5 py-1 text-xs font-medium text-[#1C2120] border border-[#E4E2DA] rounded-md hover:border-[#176B5B]/50 transition-colors whitespace-nowrap"
                            >
                              Sửa
                            </button>

                            <button
                              type="button"
                              onClick={() => handleDuplicate(item)}
                              className="p-1.5 rounded-md text-[#5C6562] hover:text-[#1C2120] hover:bg-[#F6F5F1] transition-colors"
                              title="Nhân bản"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>

                            <button
                              type="button"
                              onClick={() => handleDelete(item.id)}
                              disabled={item.status === 'processing'}
                              className="p-1.5 rounded-md text-[#5C6562] hover:text-red-700 hover:bg-red-50 transition-colors disabled:opacity-30"
                              title="Xóa khỏi hàng đợi"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>

                      {isFontExpanded ? (
                        <tr className="bg-[#FAF9F6]">
                          <td colSpan={5} className="px-5 py-3.5">
                            <div className="flex flex-col gap-2.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-bold text-[#1C2120]">
                                  Cỡ chữ riêng — Bài #{idx + 1}: {item.content.title}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => resetItemSectionScales(item.id)}
                                  className="text-xs font-medium text-[#176B5B] hover:underline whitespace-nowrap"
                                >
                                  Đặt lại 100%
                                </button>
                              </div>
                              <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
                                <label className="flex flex-col gap-1">
                                  <div className="flex justify-between text-xs">
                                    <span className="text-[#5C6562]">Nhãn</span>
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
                                    onChange={(e) =>
                                      updateItemSectionScale(
                                        item.id,
                                        'badge',
                                        Number(e.target.value)
                                      )
                                    }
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
                                    onChange={(e) =>
                                      updateItemSectionScale(
                                        item.id,
                                        'title',
                                        Number(e.target.value)
                                      )
                                    }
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
                                    onChange={(e) =>
                                      updateItemSectionScale(
                                        item.id,
                                        'subtitle',
                                        Number(e.target.value)
                                      )
                                    }
                                  />
                                </label>

                                <label className="flex flex-col gap-1">
                                  <div className="flex justify-between text-xs">
                                    <span className="text-[#5C6562]">Nội dung</span>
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
                                    onChange={(e) =>
                                      updateItemSectionScale(
                                        item.id,
                                        'items',
                                        Number(e.target.value)
                                      )
                                    }
                                  />
                                </label>

                                <label className="flex flex-col gap-1">
                                  <div className="flex justify-between text-xs">
                                    <span className="text-[#5C6562]">Dòng cuối</span>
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
                                    onChange={(e) =>
                                      updateItemSectionScale(
                                        item.id,
                                        'footer',
                                        Number(e.target.value)
                                      )
                                    }
                                  />
                                </label>
                              </div>
                            </div>
                          </td>
                        </tr>
                      ) : null}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {previewState ? (
        <BatchPreviewModal
          entries={previewState.source === 'draft' ? previewParsed : items}
          activeIndex={previewState.index}
          sourceLabel={
            previewState.source === 'draft'
              ? 'Xem trước bản nháp (chưa đưa vào hàng đợi)'
              : 'Xem trước hàng đợi trước khi xuất'
          }
          sharedVideo={sharedVideo}
          layout={layout}
          emptyBackdropMode={emptyBackdropMode}
          includeAudio={exportSettings.includeAudio}
          selectedAudio={selectedAudioTrack}
          audioVolume={audioVolume}
          onClose={() => setPreviewState(null)}
          onNavigate={(nextIndex) =>
            setPreviewState((prev) => (prev ? { ...prev, index: nextIndex } : null))
          }
          onUpdateLayout={onLayoutChange}
          onUpdateFontScale={
            previewState.source === 'queue' ? updateItemSectionScale : undefined
          }
          onResetFontScales={
            previewState.source === 'queue' ? resetItemSectionScales : undefined
          }
          onEditInSingle={
            previewState.source === 'queue'
              ? (itemId) => {
                  const found = items.find((i) => i.id === itemId);
                  if (found) onLoadItemToEditor(found);
                }
              : undefined
          }
        />
      ) : null}
    </div>
  );
}
