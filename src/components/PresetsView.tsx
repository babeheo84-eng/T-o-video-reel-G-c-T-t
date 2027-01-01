import { ArrowRight, Plus } from 'lucide-react';
import { CONTENT_PRESETS } from '../constants/brand';
import { ContentPreset } from '../types/studio';
import { formatSubtitleParagraphs, formatTitleParagraphs, splitFooterSentences } from '../utils/vietnameseWrap';
import { HoaMaiIcon } from './HoaMaiIcon';

interface PresetsViewProps {
  onApplyPreset: (preset: ContentPreset) => void;
  onQueuePreset: (preset: ContentPreset) => void;
}

export function PresetsView({ onApplyPreset, onQueuePreset }: PresetsViewProps) {
  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-lg font-bold text-[#1C2120]">Mẫu nội dung Bích Ngọc</h1>
        <p className="text-sm text-[#5C6562] mt-0.5">
          Chọn nhanh cấu trúc nội dung chuẩn nhận diện thương hiệu (nhãn xanh ngọc, hoa mai 5 cánh vàng champagne, chữ trắng kem và dòng cuối tối giản).
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 items-stretch">
        {CONTENT_PRESETS.map((preset) => (
          <article
            key={preset.id}
            className="bg-white border border-[#E4E2DA] rounded-xl flex flex-col overflow-hidden"
          >
            {/* Clean miniature brand preview card */}
            <div className="bg-[#303937] px-5 py-6 flex flex-col items-center text-center gap-2.5 min-h-[240px] justify-center">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#176B5B] border border-[#FFD700]">
                {preset.content.showBadgeFlowers ? <HoaMaiIcon size={10} /> : null}
                <span className="text-[10px] font-extrabold tracking-[0.03em] text-white">
                  {preset.content.badgeText}
                </span>
                {preset.content.showBadgeFlowers ? <HoaMaiIcon size={10} /> : null}
              </div>

              <h3 className="font-display text-xl font-extrabold leading-tight uppercase text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.85)] whitespace-pre-line">
                {formatTitleParagraphs(preset.content.title).join('\n')}
              </h3>

              {preset.content.subtitle ? (
                <p className="text-[11px] font-extrabold text-[#FFE869] tracking-wide drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)] whitespace-pre-line">
                  {formatSubtitleParagraphs(preset.content.subtitle).join('\n')}
                </p>
              ) : null}

              <ul className="w-fit max-w-full mx-auto text-left flex flex-col items-start gap-1.5 mt-1">
                {preset.content.items.slice(0, 3).map((line, i) => (
                  <li key={i} className="flex items-start gap-2 text-[11px] font-semibold text-white leading-snug max-w-full">
                    <HoaMaiIcon size={13} className="shrink-0 mt-0.5" />
                    <span className="line-clamp-1">{line}</span>
                  </li>
                ))}
              </ul>

              {preset.content.footer ? (
                <p className="text-[11px] font-bold text-[#FFE869] mt-1 whitespace-pre-line">
                  {splitFooterSentences(preset.content.footer)}
                </p>
              ) : null}
            </div>

            <div className="p-4 flex flex-col gap-3 flex-1 justify-between">
              <div>
                <p className="text-xs text-[#5C6562]">{preset.category}</p>
                <h2 className="text-sm font-bold text-[#1C2120] mt-0.5">{preset.name}</h2>
                <p className="text-xs text-[#5C6562] mt-1 leading-relaxed">{preset.description}</p>
              </div>

              <div className="flex items-center gap-2 pt-2 border-t border-[#E4E2DA]">
                <button
                  type="button"
                  onClick={() => onApplyPreset(preset)}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#176B5B] text-[#FFF9EF] text-xs font-semibold hover:bg-[#125649] transition-colors whitespace-nowrap"
                >
                  <span>Dùng mẫu này</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onQueuePreset(preset)}
                  className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg border border-[#E4E2DA] bg-white text-xs font-medium text-[#1C2120] hover:border-[#176B5B]/50 transition-colors whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5 text-[#176B5B]" />
                  <span>Hàng loạt</span>
                </button>
              </div>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
