export type StudioTab = 'single' | 'batch' | 'presets';

export type VideoFitMode = 'cover' | 'contain';

export type ExportResolution = '720x1280' | '1080x1920';

export type ExportFps = 24 | 30;

export type EmptyBackdropMode = 'studio-neutral' | 'bright-test' | 'dark-test';

export interface SectionFontScales {
  badge: number;
  title: number;
  subtitle: number;
  items: number;
  footer: number;
}

export interface OverlayContent {
  badgeText: string;
  showBadgeFlowers: boolean;
  title: string;
  subtitle: string;
  items: string[];
  footer: string;
  /** Optional per-post font size overrides for each individual section */
  fontScales?: Partial<SectionFontScales>;
}

export interface OverlayLayout {
  /** Fine vertical nudge from exact center of safe area (-0.18..0.18, 0 = dead center) */
  verticalOffset: number;
  /** Vertical gap between header (title/subtitle) and bullet list in line-height multiples (0.5..2.5) */
  headerListGap: number;
  /** Vertical gap between bullet list and footer line in line-height multiples (0.5..2.5) */
  listFooterGap: number;
  /** Uniform dark overlay opacity applied on top of background video (0..0.75) */
  videoDarken: number;
  /** Global font scale multiplier (0.75..1.25) */
  fontScale: number;
  /** Extra vertical gap ratio between bullet lines (0.7..1.6) */
  lineGapScale: number;
  /** Horizontal safe padding ratio on each side (0.06..0.14) */
  sidePadding: number;
  /** Outline thickness multiplier (0.6..1.5) */
  strokeScale: number;
  /** How the user video fits into the 9:16 frame */
  fitMode: VideoFitMode;
}

export interface ExportSettings {
  resolution: ExportResolution;
  fps: ExportFps;
  includeAudio: boolean;
  /** Currently selected saved audio track ID applied to both Single & Batch exports (null = none) */
  selectedAudioId?: string | null;
  /** Volume multiplier for the added audio track (0..1.5, default 1) */
  audioVolume?: number;
  /** Fixed output duration in seconds (loops shorter source videos, trims longer ones) */
  fixedDurationSec: number;
  /** Fallback duration (seconds) when exporting without a source video */
  fallbackDurationSec: number;
}

export interface AudioTrack {
  id: string;
  file: File;
  url: string;
  name: string;
  sizeBytes: number;
  durationSec: number;
  mimeType: string;
  savedAt: number;
}

export interface VideoSource {
  id: string;
  file: File;
  url: string;
  name: string;
  sizeBytes: number;
  durationSec: number;
  width: number;
  height: number;
  hasAudio: boolean;
}

export interface ExportedVideoResult {
  blob: Blob;
  url: string;
  fileName: string;
  mimeType: string;
  extension: 'mp4' | 'webm';
  width: number;
  height: number;
  durationSec: number;
  sizeBytes: number;
  encoderLabel: string;
}

export type BatchItemStatus = 'pending' | 'processing' | 'done' | 'error';

export interface BatchItem {
  id: string;
  label: string;
  content: OverlayContent;
  /** Optional per-item video; if null, uses the shared batch video */
  video: VideoSource | null;
  status: BatchItemStatus;
  progress: number;
  errorMessage?: string;
  result?: ExportedVideoResult;
}

export interface ContentPreset {
  id: string;
  name: string;
  category: string;
  description: string;
  content: OverlayContent;
}
