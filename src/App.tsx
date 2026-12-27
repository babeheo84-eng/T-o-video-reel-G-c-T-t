import { useEffect, useRef, useState } from 'react';
import { AlertCircle, Download, CheckCircle2 } from 'lucide-react';
import { BatchStudio } from './components/BatchStudio';
import { EditorPanel } from './components/EditorPanel';
import { ExportResultModal } from './components/ExportResultModal';
import { PresetsView } from './components/PresetsView';
import { VideoPreview } from './components/VideoPreview';
import {
  DEFAULT_EXPORT_SETTINGS,
  DEFAULT_OVERLAY_CONTENT,
  DEFAULT_OVERLAY_LAYOUT,
  FIXED_VIDEO_DURATION_SEC,
} from './constants/brand';
import {
  BatchItem,
  ContentPreset,
  EmptyBackdropMode,
  ExportedVideoResult,
  ExportSettings,
  OverlayContent,
  OverlayLayout,
  StudioTab,
  VideoSource,
} from './types/studio';
import { makeId } from './utils/batchParser';
import { loadVideoFile } from './utils/formatters';
import { exportReelVideo } from './utils/videoExporter';
import {
  clearPersistedVideo,
  loadPersistedVideo,
  savePersistedVideo,
} from './utils/videoStorage';

const STORAGE_KEY_CONTENT = 'bich_ngoc_studio_content_v2';
const STORAGE_KEY_LAYOUT = 'bich_ngoc_studio_layout_v5';
const STORAGE_KEY_EXPORT = 'bich_ngoc_studio_export_v1';

function loadSavedExportSettings(): ExportSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_EXPORT);
    if (!raw) return DEFAULT_EXPORT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<ExportSettings>;
    return {
      resolution: parsed.resolution === '720x1280' ? '720x1280' : '1080x1920',
      fps: parsed.fps === 24 ? 24 : 30,
      includeAudio: typeof parsed.includeAudio === 'boolean' ? parsed.includeAudio : true,
      fixedDurationSec: FIXED_VIDEO_DURATION_SEC,
      fallbackDurationSec: FIXED_VIDEO_DURATION_SEC,
    };
  } catch {
    return DEFAULT_EXPORT_SETTINGS;
  }
}

function loadSavedContent(): OverlayContent {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_CONTENT);
    if (!raw) return DEFAULT_OVERLAY_CONTENT;
    const parsed = JSON.parse(raw) as Partial<OverlayContent>;
    if (!parsed || typeof parsed.title !== 'string') return DEFAULT_OVERLAY_CONTENT;
    const rawBadge = typeof parsed.badgeText === 'string' ? parsed.badgeText.trim() : '';
    const migratedBadge =
      !rawBadge || rawBadge.toLocaleUpperCase('vi-VN') === 'BÍCH NGỌC'
        ? DEFAULT_OVERLAY_CONTENT.badgeText
        : parsed.badgeText!;
    return {
      badgeText: migratedBadge,
      showBadgeFlowers:
        typeof parsed.showBadgeFlowers === 'boolean' ? parsed.showBadgeFlowers : true,
      title: parsed.title,
      subtitle: typeof parsed.subtitle === 'string' ? parsed.subtitle : '',
      items: Array.isArray(parsed.items)
        ? parsed.items.filter((x): x is string => typeof x === 'string')
        : DEFAULT_OVERLAY_CONTENT.items,
      footer: typeof parsed.footer === 'string' ? parsed.footer : '',
      fontScales: parsed.fontScales,
    };
  } catch {
    return DEFAULT_OVERLAY_CONTENT;
  }
}

function loadSavedLayout(): OverlayLayout {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_LAYOUT);
    if (!raw) return DEFAULT_OVERLAY_LAYOUT;
    const parsed = JSON.parse(raw) as Partial<OverlayLayout>;
    return {
      ...DEFAULT_OVERLAY_LAYOUT,
      ...parsed,
      verticalOffset:
        typeof parsed.verticalOffset === 'number' && Number.isFinite(parsed.verticalOffset)
          ? Math.max(-0.18, Math.min(0.18, parsed.verticalOffset))
          : DEFAULT_OVERLAY_LAYOUT.verticalOffset,
      headerListGap:
        typeof parsed.headerListGap === 'number' && Number.isFinite(parsed.headerListGap)
          ? Math.max(0.5, Math.min(2.5, parsed.headerListGap))
          : DEFAULT_OVERLAY_LAYOUT.headerListGap,
      listFooterGap:
        typeof parsed.listFooterGap === 'number' && Number.isFinite(parsed.listFooterGap)
          ? Math.max(0.5, Math.min(2.5, parsed.listFooterGap))
          : DEFAULT_OVERLAY_LAYOUT.listFooterGap,
      videoDarken:
        typeof parsed.videoDarken === 'number' && Number.isFinite(parsed.videoDarken)
          ? Math.max(0, Math.min(0.75, parsed.videoDarken))
          : DEFAULT_OVERLAY_LAYOUT.videoDarken,
    };
  } catch {
    return DEFAULT_OVERLAY_LAYOUT;
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<StudioTab>('single');
  const [content, setContent] = useState<OverlayContent>(loadSavedContent);
  const [layout, setLayout] = useState<OverlayLayout>(loadSavedLayout);
  const [exportSettings, setExportSettings] = useState<ExportSettings>(loadSavedExportSettings);
  const [videoSource, setVideoSource] = useState<VideoSource | null>(null);
  const [isVideoSaved, setIsVideoSaved] = useState(false);
  const [emptyBackdropMode, setEmptyBackdropMode] =
    useState<EmptyBackdropMode>('studio-neutral');
  const [showSafeZones, setShowSafeZones] = useState(false);

  // Batch queue
  const [batchItems, setBatchItems] = useState<BatchItem[]>([]);
  const [editingBatchId, setEditingBatchId] = useState<string | null>(null);

  // Export state
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportStatusText, setExportStatusText] = useState('');
  const [exportResult, setExportResult] = useState<ExportedVideoResult | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const exportAbortRef = useRef<AbortController | null>(null);

  // Persist user text & layout draft locally
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_CONTENT, JSON.stringify(content));
    } catch {
      // ignore storage quota errors
    }
  }, [content]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_LAYOUT, JSON.stringify(layout));
    } catch {
      // ignore storage quota errors
    }
  }, [layout]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_EXPORT, JSON.stringify(exportSettings));
    } catch {
      // ignore storage quota errors
    }
  }, [exportSettings]);

  const handleToggleIncludeAudio = () => {
    setExportSettings((prev) => ({
      ...prev,
      includeAudio: !prev.includeAudio,
    }));
  };

  // Restore previously uploaded video from IndexedDB on startup
  useEffect(() => {
    let active = true;
    void loadPersistedVideo().then((saved) => {
      if (!active) {
        if (saved?.url) URL.revokeObjectURL(saved.url);
        return;
      }
      if (saved) {
        setVideoSource(saved);
        setIsVideoSaved(true);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const showTransientNotice = (type: 'success' | 'error', text: string) => {
    setNotice({ type, text });
    setTimeout(() => {
      setNotice((prev) => (prev?.text === text ? null : prev));
    }, 3800);
  };

  const handleUploadFile = async (file: File) => {
    try {
      const next = await loadVideoFile(file);
      setVideoSource((prev) => {
        if (prev?.url && !batchItems.some((item) => item.video?.url === prev.url)) {
          URL.revokeObjectURL(prev.url);
        }
        return next;
      });
      try {
        await savePersistedVideo(next);
        setIsVideoSaved(true);
        showTransientNotice('success', `Đã lưu video "${next.name}" để dùng cho những lần sau.`);
      } catch {
        setIsVideoSaved(false);
        showTransientNotice(
          'error',
          'Đã tải video nhưng trình duyệt không đủ dung lượng để lưu cố định.'
        );
      }
    } catch (err) {
      showTransientNotice(
        'error',
        err instanceof Error ? err.message : 'Không thể đọc tệp video đã chọn.'
      );
    }
  };

  const handleRemoveVideo = () => {
    const removedUrl = videoSource?.url;
    setVideoSource(null);
    setIsVideoSaved(false);
    // Clear any batch item referencing the deleted shared video URL
    if (removedUrl) {
      setBatchItems((prev) =>
        prev.map((item) =>
          item.video?.url === removedUrl ? { ...item, video: null } : item
        )
      );
      URL.revokeObjectURL(removedUrl);
    }
    void clearPersistedVideo();
    showTransientNotice('success', 'Đã xóa video đã lưu.');
  };

  const handleExportSingle = async () => {
    if (isExporting) return;
    setIsExporting(true);
    setExportProgress(2);
    setExportStatusText('Đang khởi tạo xuất video...');
    setNotice(null);

    const controller = new AbortController();
    exportAbortRef.current = controller;

    try {
      const result = await exportReelVideo({
        videoSource,
        content,
        layout,
        settings: exportSettings,
        emptyBackdropMode,
        signal: controller.signal,
        onProgress: (progress, statusText) => {
          setExportProgress(progress);
          setExportStatusText(statusText);
        },
      });
      setExportResult(result);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        showTransientNotice('success', 'Đã hủy quá trình xuất video.');
      } else {
        showTransientNotice(
          'error',
          err instanceof Error ? err.message : 'Không thể xuất video. Vui lòng thử lại.'
        );
      }
    } finally {
      exportAbortRef.current = null;
      setIsExporting(false);
      setExportProgress(0);
      setExportStatusText('');
    }
  };

  const handleCancelExport = () => {
    exportAbortRef.current?.abort();
  };

  const handleAddCurrentToBatch = () => {
    const newItem: BatchItem = {
      id: makeId('batch'),
      label: content.title.slice(0, 42) || 'Video mới',
      content: {
        ...content,
        items: [...content.items],
        fontScales: content.fontScales ? { ...content.fontScales } : undefined,
      },
      video: videoSource,
      status: 'pending',
      progress: 0,
    };
    setBatchItems((prev) => [...prev, newItem]);
    showTransientNotice('success', 'Đã thêm vào hàng đợi tạo hàng loạt.');
  };

  const handleLoadItemToEditor = (item: BatchItem) => {
    setContent({
      ...item.content,
      items: [...item.content.items],
      fontScales: item.content.fontScales ? { ...item.content.fontScales } : undefined,
    });
    if (item.video) {
      setVideoSource(item.video);
    }
    setEditingBatchId(item.id);
    setActiveTab('single');
  };

  const handleSaveToBatch = () => {
    if (!editingBatchId) return;
    setBatchItems((prev) =>
      prev.map((item) =>
        item.id === editingBatchId
          ? {
              ...item,
              label: content.title.slice(0, 46) || item.label,
              content: {
                ...content,
                items: [...content.items],
                fontScales: content.fontScales ? { ...content.fontScales } : undefined,
              },
              status: 'pending',
              progress: 0,
            }
          : item
      )
    );
    setEditingBatchId(null);
    setActiveTab('batch');
    showTransientNotice('success', 'Đã cập nhật nội dung và cỡ chữ vào bài trong hàng loạt.');
  };

  const editingBatchLabel = editingBatchId
    ? batchItems.find((i) => i.id === editingBatchId)?.label ?? null
    : null;

  const handleApplyPreset = (preset: ContentPreset) => {
    setContent({ ...preset.content, items: [...preset.content.items] });
    setActiveTab('single');
    showTransientNotice('success', `Đã áp dụng mẫu "${preset.name}".`);
  };

  const handleQueuePreset = (preset: ContentPreset) => {
    setBatchItems((prev) => [
      ...prev,
      {
        id: makeId('batch'),
        label: preset.name,
        content: { ...preset.content, items: [...preset.content.items] },
        video: null,
        status: 'pending',
        progress: 0,
      },
    ]);
    showTransientNotice('success', `Đã thêm mẫu "${preset.name}" vào hàng loạt.`);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F5F1] text-[#1C2120]">
      {/* Strict 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-white border-b border-[#E4E2DA]">
        <div className="max-w-[1280px] mx-auto px-5 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line brand wordmark */}
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('single');
            }}
            className="text-lg font-extrabold tracking-tight text-[#176B5B] whitespace-nowrap shrink-0"
          >
            Bích Ngọc Studio
          </a>

          {/* Zone 2: Clean single-line nav links */}
          <nav className="flex items-center gap-6 text-sm font-medium" aria-label="Điều hướng chính">
            <button
              type="button"
              onClick={() => setActiveTab('single')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'single'
                  ? 'border-[#176B5B] text-[#1C2120] font-semibold'
                  : 'border-transparent text-[#5C6562] hover:text-[#1C2120]'
              }`}
            >
              Video đơn
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('batch')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                activeTab === 'batch'
                  ? 'border-[#176B5B] text-[#1C2120] font-semibold'
                  : 'border-transparent text-[#5C6562] hover:text-[#1C2120]'
              }`}
            >
              Hàng loạt{batchItems.length > 0 ? ` (${batchItems.length})` : ''}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('presets')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'presets'
                  ? 'border-[#176B5B] text-[#1C2120] font-semibold'
                  : 'border-transparent text-[#5C6562] hover:text-[#1C2120]'
              }`}
            >
              Mẫu nội dung
            </button>
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => {
                if (activeTab !== 'single') {
                  setActiveTab('single');
                }
                void handleExportSingle();
              }}
              disabled={isExporting}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#176B5B] text-[#FFF9EF] text-xs font-semibold hover:bg-[#125649] transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isExporting ? `${exportProgress}%` : 'Xuất MP4'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Subtle inline notice bar */}
      {notice ? (
        <div className="max-w-[1280px] w-full mx-auto px-5 pt-4">
          <div
            className={`flex items-center gap-2 px-4 py-2.5 rounded-lg border text-xs font-medium ${
              notice.type === 'error'
                ? 'bg-red-50 border-red-200 text-red-800'
                : 'bg-[#176B5B]/8 border-[#176B5B]/25 text-[#176B5B]'
            }`}
          >
            {notice.type === 'error' ? (
              <AlertCircle className="w-4 h-4 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            )}
            <span>{notice.text}</span>
          </div>
        </div>
      ) : null}

      {/* Main Workspace */}
      <main className="flex-1 max-w-[1280px] w-full mx-auto px-5 py-6">
        {activeTab === 'single' ? (
          <div className="grid grid-cols-1 lg:grid-cols-[410px_1fr] gap-8 items-start">
            {/* Left sticky 9:16 live canvas preview */}
            <div className="lg:sticky lg:top-22 flex justify-center">
              <VideoPreview
                videoSource={videoSource}
                content={content}
                layout={layout}
                emptyBackdropMode={emptyBackdropMode}
                onEmptyBackdropChange={setEmptyBackdropMode}
                onFitModeChange={(fitMode) => setLayout({ ...layout, fitMode })}
                onUploadFile={handleUploadFile}
                onRemoveVideo={handleRemoveVideo}
                showSafeZones={showSafeZones}
                onToggleSafeZones={() => setShowSafeZones((v) => !v)}
                includeAudio={exportSettings.includeAudio}
                onToggleIncludeAudio={handleToggleIncludeAudio}
              />
            </div>

            {/* Right structured content & export editor */}
            <div className="min-w-0">
              <EditorPanel
                videoSource={videoSource}
                isVideoSaved={isVideoSaved}
                content={content}
                layout={layout}
                exportSettings={exportSettings}
                isExporting={isExporting}
                exportProgress={exportProgress}
                exportStatusText={exportStatusText}
                editingBatchLabel={editingBatchLabel}
                onUploadFile={handleUploadFile}
                onRemoveVideo={handleRemoveVideo}
                onContentChange={setContent}
                onLayoutChange={setLayout}
                onExportSettingsChange={setExportSettings}
                onExportClick={handleExportSingle}
                onCancelExport={handleCancelExport}
                onAddToBatch={handleAddCurrentToBatch}
                onSaveToBatch={handleSaveToBatch}
                onCancelBatchEdit={() => setEditingBatchId(null)}
              />
            </div>
          </div>
        ) : activeTab === 'batch' ? (
          <BatchStudio
            items={batchItems}
            sharedVideo={videoSource}
            isSharedVideoSaved={isVideoSaved}
            layout={layout}
            exportSettings={exportSettings}
            defaultContent={content}
            emptyBackdropMode={emptyBackdropMode}
            onItemsChange={setBatchItems}
            onLayoutChange={setLayout}
            onLoadItemToEditor={handleLoadItemToEditor}
            onPreviewResult={setExportResult}
            onUploadSharedVideo={handleUploadFile}
            onRemoveSharedVideo={handleRemoveVideo}
            onToggleIncludeAudio={handleToggleIncludeAudio}
          />
        ) : (
          <PresetsView
            onApplyPreset={handleApplyPreset}
            onQueuePreset={handleQueuePreset}
          />
        )}
      </main>

      {/* Exported MP4 Playback & Download Verification Modal */}
      <ExportResultModal result={exportResult} onClose={() => setExportResult(null)} />
    </div>
  );
}
