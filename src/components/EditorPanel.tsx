import React, { useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ClipboardList,
  Download,
  Loader2,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
  Upload,
  Video,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  BRAND_COLORS,
  DEFAULT_OVERLAY_CONTENT,
  DEFAULT_OVERLAY_LAYOUT,
  DEFAULT_SECTION_FONT_SCALES,
} from '../constants/brand';
import {
  AudioTrack,
  ExportFps,
  ExportResolution,
  ExportSettings,
  OverlayContent,
  OverlayLayout,
  SectionFontScales,
  VideoSource,
} from '../types/studio';
import { formatBytes, formatTimecode } from '../utils/formatters';
import {
  normalizePastedText,
  parseSinglePostContent,
  smartSplitTitleSubtitle,
  splitTitleByDash,
  stripBulletMarker,
} from '../utils/batchParser';
import { AudioLibraryPanel } from './AudioLibraryPanel';
import { HoaMaiIcon } from './HoaMaiIcon';

interface EditorPanelProps {
  videoSource: VideoSource | null;
  isVideoSaved: boolean;
  content: OverlayContent;
  layout: OverlayLayout;
  exportSettings: ExportSettings;
  isExporting: boolean;
  exportProgress: number;
  exportStatusText: string;
  editingBatchLabel?: string | null;
  onUploadFile: (file: File) => void;
  onRemoveVideo: () => void;
  onContentChange: (next: OverlayContent) => void;
  onLayoutChange: (next: OverlayLayout) => void;
  onExportSettingsChange: (next: ExportSettings) => void;
  onExportClick: () => void;
  onCancelExport: () => void;
  onAddToBatch: () => void;
  onSaveToBatch?: () => void;
  onCancelBatchEdit?: () => void;
  savedAudios: AudioTrack[];
  selectedAudioId: string | null;
  audioVolume: number;
  onUploadAudio: (file: File) => void;
  onSelectAudio: (id: string | null) => void;
  onDeleteAudio: (id: string) => void;
  onAudioVolumeChange: (volume: number) => void;
}

export function EditorPanel({
  videoSource,
  isVideoSaved,
  content,
  layout,
  exportSettings,
  isExporting,
  exportProgress,
  exportStatusText,
  editingBatchLabel,
  onUploadFile,
  onRemoveVideo,
  onContentChange,
  onLayoutChange,
  onExportSettingsChange,
  onExportClick,
  onCancelExport,
  onAddToBatch,
  onSaveToBatch,
  onCancelBatchEdit,
  savedAudios,
  selectedAudioId,
  audioVolume,
  onUploadAudio,
  onSelectAudio,
  onDeleteAudio,
  onAudioVolumeChange,
}: EditorPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [showBulkPaste, setShowBulkPaste] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [showFullPostPaste, setShowFullPostPaste] = useState(false);
  const [fullPostText, setFullPostText] = useState('');
  const [showLayoutControls, setShowLayoutControls] = useState(true);

  const fontScales: SectionFontScales = {
    badge: content.fontScales?.badge ?? DEFAULT_SECTION_FONT_SCALES.badge,
    title: content.fontScales?.title ?? DEFAULT_SECTION_FONT_SCALES.title,
    subtitle: content.fontScales?.subtitle ?? DEFAULT_SECTION_FONT_SCALES.subtitle,
    items: content.fontScales?.items ?? DEFAULT_SECTION_FONT_SCALES.items,
    footer: content.fontScales?.footer ?? DEFAULT_SECTION_FONT_SCALES.footer,
  };

  const updateSectionScale = (key: keyof SectionFontScales, value: number) => {
    onContentChange({
      ...content,
      fontScales: {
        ...fontScales,
        [key]: value,
      },
    });
  };

  const resetSectionScales = () => {
    onContentChange({
      ...content,
      fontScales: { ...DEFAULT_SECTION_FONT_SCALES },
    });
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) onUploadFile(file);
    e.target.value = '';
  };

  const updateItem = (idx: number, value: string) => {
    const next = [...content.items];
    next[idx] = value;
    onContentChange({ ...content, items: next });
  };

  const addItem = () => {
    onContentChange({ ...content, items: [...content.items, ''] });
  };

  const removeItem = (idx: number) => {
    const next = content.items.filter((_, i) => i !== idx);
    onContentChange({ ...content, items: next });
  };

  const moveItem = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= content.items.length) return;
    const next = [...content.items];
    const tmp = next[idx];
    next[idx] = next[target];
    next[target] = tmp;
    onContentChange({ ...content, items: next });
  };

  const applyBulkPaste = () => {
    const lines = normalizePastedText(bulkText)
      .split('\n')
      .map((line) => stripBulletMarker(line).text)
      .filter(Boolean);
    if (lines.length > 0) {
      onContentChange({ ...content, items: lines });
    }
    setBulkText('');
    setShowBulkPaste(false);
  };

  const applyFullPostPaste = () => {
    if (!fullPostText.trim()) return;
    const parsed = parseSinglePostContent(
      fullPostText,
      content.badgeText || DEFAULT_OVERLAY_CONTENT.badgeText
    );
    onContentChange({
      ...parsed,
      showBadgeFlowers: content.showBadgeFlowers,
      items: parsed.items.length > 0 ? parsed.items : content.items,
      fontScales: content.fontScales,
    });
    setFullPostText('');
    setShowFullPostPaste(false);
  };

  const canSplitTitle =
    content.title.includes('\n') || Boolean(splitTitleByDash(content.title));

  const handleSplitCurrentTitle = () => {
    const split = smartSplitTitleSubtitle(content.title);
    if (split.subtitle) {
      onContentChange({
        ...content,
        title: split.title,
        subtitle: split.subtitle,
      });
    }
  };

  const handleTitlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const raw = e.clipboardData.getData('text');
    const normalized = normalizePastedText(raw).trim();
    if (!normalized) return;

    const lines = normalized
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);

    // If pasting a full multi-line post (3+ lines), auto-populate all fields cleanly
    if (lines.length >= 3) {
      e.preventDefault();
      const parsed = parseSinglePostContent(
        normalized,
        content.badgeText || DEFAULT_OVERLAY_CONTENT.badgeText
      );
      onContentChange({
        ...parsed,
        showBadgeFlowers: content.showBadgeFlowers,
        items: parsed.items.length > 0 ? parsed.items : content.items,
        fontScales: content.fontScales,
      });
      return;
    }

    // If pasting 2 lines (e.g. "Thứ Bảy 06/02/2027 · Sáng mùng 1\nCÂU KHẤN NGẮN SÁNG MÙNG 1 TẾT")
    if (lines.length === 2) {
      e.preventDefault();
      const split = smartSplitTitleSubtitle(normalized);
      onContentChange({
        ...content,
        title: split.title,
        subtitle: split.subtitle,
      });
      return;
    }

    // If pasting a single line with dash separator (e.g. "ĐẾM NGƯỢC TẾT 2027 – TÍNH TỪ HÔM NAY 25/12/2026")
    const dashSplit = splitTitleByDash(normalized);
    if (dashSplit) {
      e.preventDefault();
      onContentChange({
        ...content,
        title: dashSplit.title,
        subtitle: dashSplit.subtitle,
      });
    }
  };

  return (
    <div className="flex flex-col divide-y divide-[#E4E2DA] bg-white border border-[#E4E2DA] rounded-xl">
      {editingBatchLabel ? (
        <div className="px-5 py-3 bg-[#176B5B]/8 flex flex-wrap items-center justify-between gap-2 rounded-t-xl">
          <span className="text-xs font-semibold text-[#176B5B] truncate">
            Đang sửa bài trong hàng loạt: {editingBatchLabel}
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onCancelBatchEdit}
              className="px-2.5 py-1 text-xs font-medium text-[#5C6562] hover:text-[#1C2120]"
            >
              Hủy
            </button>
            <button
              type="button"
              onClick={onSaveToBatch}
              className="px-3 py-1 rounded-md bg-[#176B5B] text-[#FFF9EF] text-xs font-semibold hover:bg-[#125649] transition-colors whitespace-nowrap"
            >
              Lưu về hàng loạt
            </button>
          </div>
        </div>
      ) : null}

      {/* 1. Video nguồn */}
      <section className="p-5 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-[#1C2120]">1. Video nền</h2>
          <span className="text-xs text-[#5C6562]">Áp dụng chung bản đơn & hàng loạt</span>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="video/mp4,video/quicktime,video/webm,video/*"
          className="hidden"
          onChange={handleFileChange}
        />

        {videoSource ? (
          <div className="flex items-center justify-between gap-3 px-3.5 py-3 rounded-lg bg-[#F6F5F1] border border-[#E4E2DA]">
            <div className="flex items-center gap-3 min-w-0">
              <Video className="w-5 h-5 text-[#176B5B] shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#1C2120] truncate" title={videoSource.name}>
                  {videoSource.name}
                </p>
                <p className="text-xs text-[#5C6562] tabular-nums">
                  {videoSource.width}×{videoSource.height} · {formatTimecode(videoSource.durationSec)} ·{' '}
                  {formatBytes(videoSource.sizeBytes)}
                  {isVideoSaved ? ' · Đã lưu sẵn cho lần sau' : ''}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-3 py-1.5 text-xs font-medium bg-white border border-[#E4E2DA] rounded-md text-[#1C2120] hover:border-[#176B5B]/50 transition-colors whitespace-nowrap"
              >
                Thay video
              </button>
              <button
                type="button"
                onClick={onRemoveVideo}
                className="p-1.5 text-[#5C6562] hover:text-red-700 transition-colors"
                aria-label="Gỡ video"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="w-full px-4 py-4 rounded-lg border border-dashed border-[#C9C6BA] bg-[#F6F5F1]/60 hover:bg-[#F6F5F1] hover:border-[#176B5B] transition-colors flex items-center justify-center gap-2.5 text-sm font-medium text-[#1C2120]"
          >
            <Upload className="w-4 h-4 text-[#176B5B]" />
            <span>Chọn video từ thiết bị (MP4, MOV, WebM)</span>
          </button>
        )}

        <label className="flex flex-col gap-1.5 pt-1">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-[#5C6562]">Độ phủ tối video nền</span>
            <span className="font-semibold text-[#1C2120] tabular-nums">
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

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <span className="text-xs font-medium text-[#5C6562]">
            Âm thanh clip gốc (áp dụng cả đơn & hàng loạt)
          </span>
          <button
            type="button"
            onClick={() =>
              onExportSettingsChange({
                ...exportSettings,
                includeAudio: !exportSettings.includeAudio,
              })
            }
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap ${
              !exportSettings.includeAudio
                ? 'bg-red-50 border-red-200 text-red-700 hover:bg-red-100'
                : 'bg-white border-[#E4E2DA] text-[#1C2120] hover:border-[#176B5B]/50'
            }`}
          >
            {!exportSettings.includeAudio ? (
              <>
                <VolumeX className="w-3.5 h-3.5" />
                <span>Đã tắt tiếng clip</span>
              </>
            ) : (
              <>
                <Volume2 className="w-3.5 h-3.5 text-[#176B5B]" />
                <span>Tắt tiếng clip</span>
              </>
            )}
          </button>
        </div>

        <div className="pt-3 border-t border-[#E4E2DA]">
          <AudioLibraryPanel
            tracks={savedAudios}
            selectedAudioId={selectedAudioId}
            audioVolume={audioVolume}
            onUploadAudio={onUploadAudio}
            onSelectAudio={onSelectAudio}
            onDeleteAudio={onDeleteAudio}
            onVolumeChange={onAudioVolumeChange}
          />
        </div>
      </section>

      {/* 2. Nhận diện thương hiệu & Tiêu đề */}
      <section className="p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-[#1C2120]">2. Nhãn thương hiệu & Tiêu đề</h2>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setShowFullPostPaste((v) => !v)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-[#176B5B] bg-[#176B5B]/8 border border-[#176B5B]/25 rounded-md hover:bg-[#176B5B]/15 transition-colors whitespace-nowrap"
            >
              <ClipboardList className="w-3.5 h-3.5" />
              <span>Dán bài tự tách</span>
            </button>
            <div className="flex items-center gap-1.5 text-[11px] text-[#5C6562]">
              <span
                className="w-3 h-3 rounded-full inline-block border border-black/10"
                style={{ backgroundColor: BRAND_COLORS.jade }}
                title="Xanh ngọc đậm #176B5B"
              />
              <span
                className="w-3 h-3 rounded-full inline-block border border-black/15"
                style={{ backgroundColor: BRAND_COLORS.cream }}
                title="Trắng kem #FFF9EF"
              />
              <span
                className="w-3 h-3 rounded-full inline-block border border-black/10"
                style={{ backgroundColor: BRAND_COLORS.champagne }}
                title="Vàng kim sáng #FFD700"
              />
            </div>
          </div>
        </div>

        {showFullPostPaste ? (
          <div className="p-3 rounded-lg bg-[#F6F5F1] border border-[#E4E2DA] flex flex-col gap-2">
            <p className="text-xs text-[#5C6562]">
              Dán toàn bộ nội dung 1 bài viết — <strong>Dòng 1 là tiêu đề chính</strong>, <strong>Dòng 2 là tiêu đề phụ</strong> (hoặc tách bằng dấu &ldquo;–&rdquo;), tiếp theo là danh sách ý và dòng cuối.
            </p>
            <textarea
              rows={5}
              value={fullPostText}
              onChange={(e) => setFullPostText(e.target.value)}
              placeholder={'Tiêu đề chính (Dòng 1)\nTiêu đề phụ (Dòng 2)\n- Nội dung 1...\n- Nội dung 2...\nLưu lại nhé'}
              className="w-full px-3 py-2 text-sm text-[#1C2120] bg-white border border-[#E4E2DA] rounded-md focus:outline-none focus:ring-2 focus:ring-[#176B5B]/30 focus:border-[#176B5B]"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowFullPostPaste(false)}
                className="px-3 py-1.5 text-xs font-medium text-[#5C6562] hover:text-[#1C2120]"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={applyFullPostPaste}
                className="px-3 py-1.5 text-xs font-semibold text-[#FFF9EF] bg-[#176B5B] rounded-md hover:bg-[#125649]"
              >
                Tự điền nội dung
              </button>
            </div>
          </div>
        ) : null}

        <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-3 items-end">
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-[#5C6562]">Nhãn phía trên tiêu đề</span>
            <input
              type="text"
              value={content.badgeText}
              onChange={(e) => onContentChange({ ...content, badgeText: e.target.value })}
              placeholder={DEFAULT_OVERLAY_CONTENT.badgeText}
              className="w-full px-3.5 py-2 text-sm font-semibold text-[#1C2120] bg-[#F6F5F1] border border-[#E4E2DA] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#176B5B]/30 focus:border-[#176B5B]"
            />
          </label>

          <label className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-lg border border-[#E4E2DA] bg-white text-xs font-medium text-[#1C2120] cursor-pointer select-none whitespace-nowrap">
            <input
              type="checkbox"
              checked={content.showBadgeFlowers}
              onChange={(e) => onContentChange({ ...content, showBadgeFlowers: e.target.checked })}
              className="accent-[#176B5B] w-4 h-4"
            />
            <HoaMaiIcon size={15} />
            <span>Hoa mai hai bên nhãn</span>
          </label>
        </div>

        <label className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[#5C6562]">
              Tiêu đề chính (dán 2 dòng hoặc có dấu &ldquo;–&rdquo; sẽ tự tách phụ)
            </span>
            {canSplitTitle ? (
              <button
                type="button"
                onClick={handleSplitCurrentTitle}
                className="text-xs font-semibold text-[#176B5B] hover:underline whitespace-nowrap shrink-0"
              >
                Tách tiêu đề phụ
              </button>
            ) : null}
          </div>
          <textarea
            rows={2}
            value={content.title}
            onChange={(e) => onContentChange({ ...content, title: e.target.value })}
            onPaste={handleTitlePaste}
            placeholder="Nhập tiêu đề chính nổi bật..."
            className="w-full px-3.5 py-2 text-sm font-semibold text-[#1C2120] bg-[#F6F5F1] border border-[#E4E2DA] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#176B5B]/30 focus:border-[#176B5B] resize-y"
          />
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-[#5C6562]">
            Tiêu đề phụ (dòng 1 in hoa · dòng 2 viết thường, tự ẩn dấu chấm ngăn câu · #FFE869)
          </span>
          <textarea
            rows={2}
            value={content.subtitle}
            onChange={(e) => onContentChange({ ...content, subtitle: e.target.value })}
            placeholder="Nhập tiêu đề phụ..."
            className="w-full px-3.5 py-2 text-sm font-medium text-[#1C2120] bg-[#F6F5F1] border border-[#E4E2DA] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#176B5B]/30 focus:border-[#176B5B] resize-y"
          />
        </label>
      </section>

      {/* 3. Danh sách nội dung */}
      <section className="p-5 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[#1C2120]">3. Danh sách nội dung</h2>
            <p className="text-xs text-[#5C6562] mt-0.5">
              Biểu tượng hoa mai 5 cánh SVG · Chữ trắng kem đồng nhất
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setShowBulkPaste((v) => !v)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#1C2120] bg-white border border-[#E4E2DA] rounded-md hover:border-[#176B5B]/50 transition-colors whitespace-nowrap"
            >
              <ClipboardList className="w-3.5 h-3.5 text-[#176B5B]" />
              <span>Dán nhanh</span>
            </button>
            <button
              type="button"
              onClick={addItem}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#FFF9EF] bg-[#176B5B] rounded-md hover:bg-[#125649] transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Thêm dòng</span>
            </button>
          </div>
        </div>

        {showBulkPaste ? (
          <div className="p-3 rounded-lg bg-[#F6F5F1] border border-[#E4E2DA] flex flex-col gap-2">
            <p className="text-xs text-[#5C6562]">
              Dán nhiều dòng (mỗi dòng là một mục). Ứng dụng sẽ giữ nguyên số liệu và dấu tiếng Việt.
            </p>
            <textarea
              rows={4}
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
              placeholder={'Dòng 1...\nDòng 2...\nDòng 3...'}
              className="w-full px-3 py-2 text-sm text-[#1C2120] bg-white border border-[#E4E2DA] rounded-md focus:outline-none focus:ring-2 focus:ring-[#176B5B]/30 focus:border-[#176B5B]"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowBulkPaste(false)}
                className="px-3 py-1.5 text-xs font-medium text-[#5C6562] hover:text-[#1C2120]"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={applyBulkPaste}
                className="px-3 py-1.5 text-xs font-semibold text-[#FFF9EF] bg-[#176B5B] rounded-md hover:bg-[#125649]"
              >
                Thay thế danh sách
              </button>
            </div>
          </div>
        ) : null}

        <div className="flex flex-col gap-2">
          {content.items.map((item, idx) => (
            <div key={idx} className="flex items-center gap-2">
              <span className="shrink-0 pl-0.5" aria-hidden="true">
                <HoaMaiIcon size={18} />
              </span>
              <input
                type="text"
                value={item}
                onChange={(e) => updateItem(idx, e.target.value)}
                placeholder={`Nội dung dòng ${idx + 1}...`}
                className="flex-1 min-w-0 px-3 py-2 text-sm text-[#1C2120] bg-[#F6F5F1] border border-[#E4E2DA] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#176B5B]/30 focus:border-[#176B5B]"
              />
              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  onClick={() => moveItem(idx, -1)}
                  disabled={idx === 0}
                  className="p-1.5 text-[#5C6562] hover:text-[#1C2120] disabled:opacity-30 transition-colors"
                  aria-label="Di chuyển lên"
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => moveItem(idx, 1)}
                  disabled={idx === content.items.length - 1}
                  className="p-1.5 text-[#5C6562] hover:text-[#1C2120] disabled:opacity-30 transition-colors"
                  aria-label="Di chuyển xuống"
                >
                  <ArrowDown className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => removeItem(idx)}
                  className="p-1.5 text-[#5C6562] hover:text-red-700 transition-colors"
                  aria-label="Xóa dòng"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}

          {content.items.length === 0 ? (
            <p className="text-xs text-[#5C6562] py-2">
              Chưa có dòng nội dung nào. Nhấn &ldquo;Thêm dòng&rdquo; hoặc &ldquo;Dán nhanh&rdquo; để bắt đầu.
            </p>
          ) : null}
        </div>
      </section>

      {/* 4. Dòng cuối video */}
      <section className="p-5 flex flex-col gap-2">
        <label className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-bold text-[#1C2120]">4. Dòng cuối video</span>
            <span className="text-xs text-[#5C6562]">Không bắt buộc · Vàng kim sáng #FFE869 (tự bỏ dấu - khi dán)</span>
          </div>
          <textarea
            rows={2}
            value={content.footer}
            onChange={(e) => onContentChange({ ...content, footer: e.target.value })}
            placeholder={'Bạn thường áp dụng bước nào trước?\nLưu lại để dùng mỗi ngày nhé!'}
            className="w-full px-3.5 py-2 text-sm font-medium text-[#1C2120] bg-[#F6F5F1] border border-[#E4E2DA] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#176B5B]/30 focus:border-[#176B5B] resize-y"
          />
        </label>
      </section>

      {/* 5. Căn chỉnh bố cục (collapsible) */}
      <section className="p-5 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setShowLayoutControls((v) => !v)}
            className="inline-flex items-center gap-2 text-sm font-bold text-[#1C2120] hover:text-[#176B5B] transition-colors"
          >
            <SlidersHorizontal className="w-4 h-4 text-[#176B5B]" />
            <span>5. Tùy chỉnh vị trí & cỡ chữ</span>
          </button>
          <button
            type="button"
            onClick={() => onLayoutChange({ ...DEFAULT_OVERLAY_LAYOUT, fitMode: layout.fitMode })}
            className="inline-flex items-center gap-1 text-xs font-medium text-[#5C6562] hover:text-[#176B5B] transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Mặc định</span>
          </button>
        </div>

        {showLayoutControls ? (
          <div className="flex flex-col gap-4 pt-2">
            {/* Per-post individual font size overrides */}
            <div className="p-3.5 rounded-lg bg-[#FAF9F6] border border-[#E4E2DA] flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#1C2120]">
                  Cỡ chữ riêng của bài này
                </span>
                <button
                  type="button"
                  onClick={resetSectionScales}
                  className="text-[11px] font-medium text-[#5C6562] hover:text-[#176B5B]"
                >
                  Đặt lại 100%
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-2.5">
                <label className="flex flex-col gap-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-[#5C6562]">Nhãn {DEFAULT_OVERLAY_CONTENT.badgeText}</span>
                    <span className="font-semibold text-[#1C2120] tabular-nums">
                      {Math.round(fontScales.badge * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.7}
                    max={1.4}
                    step={0.05}
                    value={fontScales.badge}
                    onChange={(e) => updateSectionScale('badge', Number(e.target.value))}
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-[#5C6562]">Tiêu đề chính</span>
                    <span className="font-semibold text-[#1C2120] tabular-nums">
                      {Math.round(fontScales.title * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.65}
                    max={1.45}
                    step={0.05}
                    value={fontScales.title}
                    onChange={(e) => updateSectionScale('title', Number(e.target.value))}
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-[#5C6562]">Tiêu đề phụ</span>
                    <span className="font-semibold text-[#1C2120] tabular-nums">
                      {Math.round(fontScales.subtitle * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.65}
                    max={1.45}
                    step={0.05}
                    value={fontScales.subtitle}
                    onChange={(e) => updateSectionScale('subtitle', Number(e.target.value))}
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-[#5C6562]">Danh sách nội dung</span>
                    <span className="font-semibold text-[#1C2120] tabular-nums">
                      {Math.round(fontScales.items * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.65}
                    max={1.45}
                    step={0.05}
                    value={fontScales.items}
                    onChange={(e) => updateSectionScale('items', Number(e.target.value))}
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-[#5C6562]">Dòng cuối video</span>
                    <span className="font-semibold text-[#1C2120] tabular-nums">
                      {Math.round(fontScales.footer * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.65}
                    max={1.45}
                    step={0.05}
                    value={fontScales.footer}
                    onChange={(e) => updateSectionScale('footer', Number(e.target.value))}
                  />
                </label>
              </div>
            </div>

            {/* Global shared layout sliders */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-3.5">
              <label className="flex flex-col gap-1">
                <div className="flex justify-between text-xs">
                  <span className="text-[#5C6562]">Dịch dọc (0% = Chính giữa)</span>
                  <span className="font-medium text-[#1C2120] tabular-nums">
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
                  <span className="text-[#5C6562]">Cách tiêu đề → nội dung</span>
                  <span className="font-medium text-[#1C2120] tabular-nums">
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
                  <span className="text-[#5C6562]">Cách nội dung → dòng cuối</span>
                  <span className="font-medium text-[#1C2120] tabular-nums">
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
                  <span className="text-[#5C6562]">Cỡ chữ chung (đơn & hàng loạt)</span>
                  <span className="font-medium text-[#1C2120] tabular-nums">
                    {Math.round(layout.fontScale * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.78}
                  max={1.22}
                  step={0.02}
                  value={layout.fontScale}
                  onChange={(e) => onLayoutChange({ ...layout, fontScale: Number(e.target.value) })}
                />
              </label>

              <label className="flex flex-col gap-1">
                <div className="flex justify-between text-xs">
                  <span className="text-[#5C6562]">Khoảng cách dòng</span>
                  <span className="font-medium text-[#1C2120] tabular-nums">
                    {Math.round(layout.lineGapScale * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.65}
                  max={1.65}
                  step={0.05}
                  value={layout.lineGapScale}
                  onChange={(e) => onLayoutChange({ ...layout, lineGapScale: Number(e.target.value) })}
                />
              </label>

              <label className="flex flex-col gap-1">
                <div className="flex justify-between text-xs">
                  <span className="text-[#5C6562]">Độ dày viền đen</span>
                  <span className="font-medium text-[#1C2120] tabular-nums">
                    {Math.round(layout.strokeScale * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.6}
                  max={1.5}
                  step={0.05}
                  value={layout.strokeScale}
                  onChange={(e) => onLayoutChange({ ...layout, strokeScale: Number(e.target.value) })}
                />
              </label>
            </div>

            <p className="text-xs text-[#5C6562]">
              Mọi thông số bố cục và phủ tối ở đây được áp dụng chung cho cả chế độ Video đơn và Hàng loạt.
            </p>
          </div>
        ) : null}
      </section>

      {/* 6. Thiết lập xuất MP4 */}
      <section className="p-5 flex flex-col gap-4 bg-[#FAF9F6] rounded-b-xl">
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-[#5C6562]">Độ phân giải</span>
            <select
              value={exportSettings.resolution}
              onChange={(e) =>
                onExportSettingsChange({
                  ...exportSettings,
                  resolution: e.target.value as ExportResolution,
                })
              }
              className="px-2.5 py-2 text-xs font-semibold text-[#1C2120] bg-white border border-[#E4E2DA] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#176B5B]/30"
            >
              <option value="1080x1920">1080 × 1920 (Full HD)</option>
              <option value="720x1280">720 × 1280 (HD nhanh)</option>
            </select>
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-[#5C6562]">Khung hình</span>
            <select
              value={exportSettings.fps}
              onChange={(e) =>
                onExportSettingsChange({
                  ...exportSettings,
                  fps: Number(e.target.value) as ExportFps,
                })
              }
              className="px-2.5 py-2 text-xs font-semibold text-[#1C2120] bg-white border border-[#E4E2DA] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#176B5B]/30"
            >
              <option value={30}>30 FPS</option>
              <option value={24}>24 FPS</option>
            </select>
          </label>

          <label className="col-span-2 sm:col-span-1 flex items-center gap-2 self-end px-3 py-2 rounded-lg border border-[#E4E2DA] bg-white text-xs font-medium text-[#1C2120] cursor-pointer select-none whitespace-nowrap">
            <input
              type="checkbox"
              checked={exportSettings.includeAudio}
              onChange={(e) =>
                onExportSettingsChange({ ...exportSettings, includeAudio: e.target.checked })
              }
              className="accent-[#176B5B] w-4 h-4"
            />
            <span>Giữ âm thanh gốc</span>
          </label>
        </div>

        <div className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-white border border-[#E4E2DA] text-xs">
          <span className="text-[#5C6562]">
            Thời lượng xuất (áp dụng cả đơn & hàng loạt): tự lặp nếu video ngắn hơn, tự cắt nếu dài hơn.
          </span>
          <span className="font-bold text-[#176B5B] whitespace-nowrap shrink-0 tabular-nums">
            Cố định {exportSettings.fixedDurationSec}s
          </span>
        </div>

        {isExporting ? (
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[#1C2120] truncate flex items-center gap-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#176B5B]" />
                {exportStatusText || 'Đang xử lý video...'}
              </span>
              <span className="font-semibold text-[#176B5B] tabular-nums">{exportProgress}%</span>
            </div>
            <div className="w-full h-2 bg-[#E4E2DA] rounded-full overflow-hidden">
              <div
                className="h-full bg-[#176B5B] transition-all duration-150"
                style={{ width: `${Math.max(2, exportProgress)}%` }}
              />
            </div>
            <button
              type="button"
              onClick={onCancelExport}
              className="self-end inline-flex items-center gap-1 text-xs font-medium text-[#5C6562] hover:text-red-700"
            >
              <X className="w-3.5 h-3.5" />
              <span>Hủy xuất</span>
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onExportClick}
              className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#176B5B] text-[#FFF9EF] text-sm font-semibold hover:bg-[#125649] transition-colors whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              <span>{videoSource ? 'Xuất video MP4' : 'Xuất thử MP4'}</span>
            </button>
            <button
              type="button"
              onClick={onAddToBatch}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg border border-[#E4E2DA] bg-white text-sm font-medium text-[#1C2120] hover:border-[#176B5B]/50 transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4 text-[#176B5B]" />
              <span>Thêm vào hàng loạt</span>
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
