import React, { useEffect, useRef, useState } from 'react';
import { Music, Pause, Play, Plus, Trash2, Volume2 } from 'lucide-react';
import { MAX_SAVED_AUDIO_TRACKS } from '../constants/brand';
import { AudioTrack } from '../types/studio';
import { formatBytes, formatTimecode } from '../utils/formatters';

interface AudioLibraryPanelProps {
  tracks: AudioTrack[];
  selectedAudioId: string | null;
  audioVolume: number;
  onUploadAudio: (file: File) => void;
  onSelectAudio: (id: string | null) => void;
  onDeleteAudio: (id: string) => void;
  onVolumeChange: (volume: number) => void;
  /** Slightly tighter horizontal layout for Batch Studio toolbar card */
  compact?: boolean;
}

export function AudioLibraryPanel({
  tracks,
  selectedAudioId,
  audioVolume,
  onUploadAudio,
  onSelectAudio,
  onDeleteAudio,
  onVolumeChange,
  compact = false,
}: AudioLibraryPanelProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);

  const isFull = tracks.length >= MAX_SAVED_AUDIO_TRACKS;

  useEffect(() => {
    // Stop preview if the currently previewing track was deleted
    if (playingId && !tracks.some((t) => t.id === playingId)) {
      previewAudioRef.current?.pause();
      setPlayingId(null);
    }
  }, [tracks, playingId]);

  useEffect(() => {
    if (previewAudioRef.current) {
      previewAudioRef.current.volume = Math.min(1, Math.max(0, audioVolume));
    }
  }, [audioVolume]);

  useEffect(() => {
    return () => {
      previewAudioRef.current?.pause();
    };
  }, []);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) onUploadAudio(file);
    e.target.value = '';
  };

  const togglePreviewTrack = (track: AudioTrack) => {
    const el = previewAudioRef.current;
    if (!el) return;

    if (playingId === track.id) {
      el.pause();
      setPlayingId(null);
      return;
    }

    el.src = track.url;
    el.currentTime = 0;
    el.volume = Math.min(1, Math.max(0, audioVolume));
    el.play()
      .then(() => setPlayingId(track.id))
      .catch(() => setPlayingId(null));
  };

  return (
    <div className="flex flex-col gap-2.5">
      <audio
        ref={previewAudioRef}
        className="hidden"
        onEnded={() => setPlayingId(null)}
        onPause={() => setPlayingId(null)}
      />

      <input
        ref={inputRef}
        type="file"
        accept="audio/mpeg,audio/mp3,audio/wav,audio/mp4,audio/x-m4a,audio/aac,audio/ogg,audio/flac,audio/*,.mp3,.m4a,.wav,.aac,.ogg,.flac"
        className="hidden"
        onChange={handleFileChange}
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1C2120]">
          <Music className="w-3.5 h-3.5 text-[#176B5B]" />
          <span>
            Âm thanh / nhạc nền đã lưu ({tracks.length}/{MAX_SAVED_AUDIO_TRACKS})
          </span>
          <span className="font-normal text-[#5C6562]">· dùng chung đơn &amp; hàng loạt</span>
        </div>

        <button
          type="button"
          disabled={isFull}
          onClick={() => inputRef.current?.click()}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E4E2DA] bg-white text-xs font-semibold text-[#176B5B] hover:border-[#176B5B] hover:bg-[#176B5B]/5 transition-colors disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
          title={
            isFull
              ? `Đã lưu tối đa ${MAX_SAVED_AUDIO_TRACKS} âm thanh — xóa bớt 1 bản để thêm mới`
              : 'Thêm tệp nhạc/âm thanh (MP3, WAV, M4A...)'
          }
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Thêm âm thanh</span>
        </button>
      </div>

      {isFull ? (
        <p className="text-[11px] text-[#8E6A1C]">
          Đã lưu tối đa {MAX_SAVED_AUDIO_TRACKS} âm thanh. Xóa bớt 1 bản nếu bạn muốn tải thêm âm thanh mới.
        </p>
      ) : null}

      <div className={compact ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2' : 'flex flex-col gap-1.5'}>
        {/* Option: No added music */}
        <button
          type="button"
          onClick={() => onSelectAudio(null)}
          className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-left transition-colors ${
            selectedAudioId === null
              ? 'border-[#176B5B] bg-[#176B5B]/6 text-[#176B5B]'
              : 'border-[#E4E2DA] bg-[#F6F5F1]/60 text-[#5C6562] hover:border-[#C9C6BA]'
          }`}
        >
          <span className="text-xs font-medium truncate">Không chèn thêm nhạc</span>
          <span
            className={`w-3.5 h-3.5 rounded-full border-2 shrink-0 ${
              selectedAudioId === null
                ? 'border-[#176B5B] bg-[#176B5B] shadow-[inset_0_0_0_2px_white]'
                : 'border-[#C9C6BA] bg-white'
            }`}
          />
        </button>

        {/* Saved audio slots (up to 3) */}
        {tracks.map((track) => {
          const isSelected = selectedAudioId === track.id;
          const isPlayingThis = playingId === track.id;

          return (
            <div
              key={track.id}
              onClick={() => onSelectAudio(track.id)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectAudio(track.id);
                }
              }}
              className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border cursor-pointer transition-colors min-w-0 ${
                isSelected
                  ? 'border-[#176B5B] bg-[#176B5B]/6'
                  : 'border-[#E4E2DA] bg-white hover:border-[#176B5B]/40'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    togglePreviewTrack(track);
                  }}
                  className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                    isPlayingThis
                      ? 'bg-[#176B5B] text-[#FFF9EF]'
                      : 'bg-[#F0EFEA] text-[#176B5B] hover:bg-[#176B5B]/15'
                  }`}
                  aria-label={isPlayingThis ? 'Dừng nghe thử' : 'Nghe thử âm thanh'}
                  title={isPlayingThis ? 'Dừng nghe thử' : 'Nghe thử'}
                >
                  {isPlayingThis ? (
                    <Pause className="w-3 h-3" />
                  ) : (
                    <Play className="w-3 h-3 ml-0.5" />
                  )}
                </button>

                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-[#1C2120] truncate" title={track.name}>
                    {track.name}
                  </p>
                  <p className="text-[11px] text-[#5C6562] tabular-nums truncate">
                    {track.durationSec > 0 ? `${formatTimecode(track.durationSec)} · ` : ''}
                    {formatBytes(track.sizeBytes)}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteAudio(track.id);
                  }}
                  className="p-1 text-[#5C6562] hover:text-red-700 transition-colors"
                  aria-label={`Xóa âm thanh ${track.name}`}
                  title="Xóa âm thanh đã lưu"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
                <span
                  className={`w-3.5 h-3.5 rounded-full border-2 shrink-0 ${
                    isSelected
                      ? 'border-[#176B5B] bg-[#176B5B] shadow-[inset_0_0_0_2px_white]'
                      : 'border-[#C9C6BA] bg-white'
                  }`}
                />
              </div>
            </div>
          );
        })}
      </div>

      {tracks.length === 0 ? (
        <p className="text-[11px] text-[#5C6562]">
          Chưa lưu âm thanh nào. Nhấn &ldquo;Thêm âm thanh&rdquo; để chèn nhạc MP3/WAV/M4A và lưu lại cho các lần sau (tối đa {MAX_SAVED_AUDIO_TRACKS} bản).
        </p>
      ) : null}

      {selectedAudioId && tracks.some((t) => t.id === selectedAudioId) ? (
        <label className="flex items-center gap-3 pt-0.5 text-xs">
          <span className="inline-flex items-center gap-1 text-[#5C6562] whitespace-nowrap shrink-0">
            <Volume2 className="w-3.5 h-3.5 text-[#176B5B]" />
            <span>Âm lượng nhạc nền</span>
          </span>
          <input
            type="range"
            min={0.1}
            max={1.5}
            step={0.05}
            value={audioVolume}
            onChange={(e) => onVolumeChange(Number(e.target.value))}
            className="flex-1 max-w-[220px]"
          />
          <span className="font-semibold text-[#1C2120] tabular-nums w-10 text-right shrink-0">
            {Math.round(audioVolume * 100)}%
          </span>
        </label>
      ) : null}
    </div>
  );
}
