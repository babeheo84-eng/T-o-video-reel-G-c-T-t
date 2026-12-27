import { CheckCircle2, Download, X } from 'lucide-react';
import { ExportedVideoResult } from '../types/studio';
import { formatBytes, formatTimecode, triggerBlobDownload } from '../utils/formatters';

interface ExportResultModalProps {
  result: ExportedVideoResult | null;
  onClose: () => void;
}

export function ExportResultModal({ result, onClose }: ExportResultModalProps) {
  if (!result) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1C2120]/60 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
    >
      <div className="w-full max-w-[680px] bg-white rounded-xl border border-[#E4E2DA] shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-[#E4E2DA]">
          <div className="flex items-center gap-2.5 min-w-0">
            <CheckCircle2 className="w-5 h-5 text-[#176B5B] shrink-0" />
            <h2 id="export-modal-title" className="text-base font-bold text-[#1C2120] truncate">
              Video đã xuất thành công
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-md flex items-center justify-center text-[#5C6562] hover:bg-[#F6F5F1] hover:text-[#1C2120] transition-colors shrink-0"
            aria-label="Đóng"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto studio-scroll grid grid-cols-1 md:grid-cols-[240px_1fr] gap-5 items-start">
          <div className="w-full aspect-[9/16] max-w-[260px] mx-auto rounded-lg overflow-hidden bg-[#1C2120] ring-1 ring-[#E4E2DA]">
            <video
              src={result.url}
              controls
              playsInline
              loop
              className="w-full h-full object-contain bg-[#1C2120]"
            />
          </div>

          <div className="flex flex-col gap-4">
            <p className="text-sm text-[#5C6562] leading-relaxed">
              Kiểm tra trực tiếp màu sắc nhãn <strong className="text-[#1C2120]">Góc Tết Nhà Ngọc</strong>, biểu tượng hoa mai vàng champagne, font chữ tiếng Việt và vị trí các dòng trên bản phát lại bên trái trước khi tải về.
            </p>

            <div className="border-t border-[#E4E2DA] divide-y divide-[#E4E2DA] text-sm">
              <div className="flex items-center justify-between py-2.5 gap-3">
                <span className="text-[#5C6562]">Tên tệp</span>
                <span className="font-medium text-[#1C2120] truncate max-w-[210px]" title={result.fileName}>
                  {result.fileName}
                </span>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <span className="text-[#5C6562]">Định dạng</span>
                <span className="font-medium text-[#1C2120] uppercase">{result.extension}</span>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <span className="text-[#5C6562]">Độ phân giải</span>
                <span className="font-medium text-[#1C2120] tabular-nums">
                  {result.width} × {result.height} (9:16)
                </span>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <span className="text-[#5C6562]">Thời lượng</span>
                <span className="font-medium text-[#1C2120] tabular-nums">
                  {formatTimecode(result.durationSec)} ({result.durationSec.toFixed(1)}s)
                </span>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <span className="text-[#5C6562]">Dung lượng</span>
                <span className="font-medium text-[#1C2120] tabular-nums">
                  {formatBytes(result.sizeBytes)}
                </span>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <span className="text-[#5C6562]">Bộ mã hóa</span>
                <span className="font-medium text-[#1C2120]">{result.encoderLabel}</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => triggerBlobDownload(result.blob, result.fileName)}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#176B5B] text-[#FFF9EF] text-sm font-semibold hover:bg-[#125649] transition-colors whitespace-nowrap"
              >
                <Download className="w-4 h-4" />
                <span>Tải {result.extension.toUpperCase()} về máy</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-lg border border-[#E4E2DA] bg-white text-sm font-medium text-[#1C2120] hover:bg-[#F6F5F1] transition-colors whitespace-nowrap"
              >
                Tiếp tục chỉnh sửa
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
