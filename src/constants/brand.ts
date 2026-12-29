import {
  ContentPreset,
  ExportSettings,
  OverlayContent,
  OverlayLayout,
  SectionFontScales,
} from '../types/studio';

/**
 * Fixed Brand Color Palette — Bích Ngọc
 * Do NOT add unapproved colors inside the text overlay renderer.
 */
export const BRAND_COLORS = {
  jade: '#176B5B',
  cream: '#FFFFFF',
  champagne: '#FFD700',
  champagneLight: '#FFE869',
  outlineBlack: '#000000',
} as const;

/**
 * Delicate 5-petal Vietnamese apricot blossom (Hoa Mai) SVG.
 * Uses only the approved Bích Ngọc palette: bright metallic gold (#FFD700) petals,
 * subtle dark contour for crisp readability over any raw video frame,
 * and a tiny cream-white (#FFF9EF) pistil dot cluster.
 *
 * This exact SVG string is drawn onto BOTH the HTML preview UI and the MP4 export canvas
 * to guarantee 100% visual parity.
 */
export const HOA_MAI_SVG_STRING = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64" fill="none">
  <g stroke="#000000" stroke-opacity="0.45" stroke-width="1.4" stroke-linejoin="round">
    <path d="M32 30 C25.5 23 23.5 11.5 32 7.5 C40.5 11.5 38.5 23 32 30 Z" fill="#FFD700"/>
    <path d="M32 30 C25.5 23 23.5 11.5 32 7.5 C40.5 11.5 38.5 23 32 30 Z" fill="#FFD700" transform="rotate(72 32 32)"/>
    <path d="M32 30 C25.5 23 23.5 11.5 32 7.5 C40.5 11.5 38.5 23 32 30 Z" fill="#FFD700" transform="rotate(144 32 32)"/>
    <path d="M32 30 C25.5 23 23.5 11.5 32 7.5 C40.5 11.5 38.5 23 32 30 Z" fill="#FFD700" transform="rotate(216 32 32)"/>
    <path d="M32 30 C25.5 23 23.5 11.5 32 7.5 C40.5 11.5 38.5 23 32 30 Z" fill="#FFD700" transform="rotate(288 32 32)"/>
  </g>
  <circle cx="32" cy="32" r="4.6" fill="#176B5B" stroke="#000000" stroke-opacity="0.35" stroke-width="0.9"/>
  <circle cx="32" cy="32" r="2.2" fill="#FFF9EF"/>
  <circle cx="32" cy="24.2" r="1.25" fill="#FFF9EF"/>
  <circle cx="39.4" cy="29.6" r="1.25" fill="#FFF9EF"/>
  <circle cx="36.6" cy="38.3" r="1.25" fill="#FFF9EF"/>
  <circle cx="27.4" cy="38.3" r="1.25" fill="#FFF9EF"/>
  <circle cx="24.6" cy="29.6" r="1.25" fill="#FFF9EF"/>
</svg>`;

export const HOA_MAI_DATA_URI = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
  HOA_MAI_SVG_STRING
)}`;

export const DEFAULT_OVERLAY_CONTENT: OverlayContent = {
  badgeText: 'Góc Tết Nhà Ngọc',
  showBadgeFlowers: true,
  title: '5 THÓI QUEN SÁNG GIÚP DA CĂNG BÓNG TỰ NHIÊN',
  subtitle: 'ÁP DỤNG ĐỀU ĐẶN MỖI NGÀY',
  items: [
    'Uống 300ml nước ấm ngay sau khi thức dậy',
    'Rửa mặt nhẹ nhàng bằng nước mát trong 30 giây',
    'Thoa serum cấp ẩm khi da còn hơi ẩm',
    'Dùng kem chống nắng SPF 50+ trước khi ra ngoài 20 phút',
    'Bổ sung rau xanh và trái cây tươi vào bữa sáng',
  ],
  footer: 'Lưu lại để áp dụng mỗi ngày nhé',
};

export const DEFAULT_SECTION_FONT_SCALES: SectionFontScales = {
  badge: 1,
  title: 1,
  subtitle: 1,
  items: 1,
  footer: 1,
};

export const DEFAULT_OVERLAY_LAYOUT: OverlayLayout = {
  verticalOffset: 0,
  headerListGap: 1.2,
  listFooterGap: 1.2,
  videoDarken: 0.35,
  fontScale: 1,
  lineGapScale: 1.05,
  sidePadding: 0.08,
  strokeScale: 1,
  fitMode: 'cover',
};

export const FIXED_VIDEO_DURATION_SEC = 12;
export const MAX_SAVED_AUDIO_TRACKS = 3;

export const DEFAULT_EXPORT_SETTINGS: ExportSettings = {
  resolution: '1080x1920',
  fps: 30,
  includeAudio: true,
  selectedAudioId: null,
  audioVolume: 1,
  fixedDurationSec: FIXED_VIDEO_DURATION_SEC,
  fallbackDurationSec: FIXED_VIDEO_DURATION_SEC,
};

export const CONTENT_PRESETS: ContentPreset[] = [
  {
    id: 'skincare-morning',
    name: 'Thói quen sáng giúp da căng bóng',
    category: 'Chăm sóc da',
    description: 'Mẫu Reels hướng dẫn 5 bước buổi sáng ngắn gọn, dễ lưu lại.',
    content: DEFAULT_OVERLAY_CONTENT,
  },
  {
    id: 'nutrition-tips',
    name: '4 thực phẩm tốt cho giấc ngủ sâu',
    category: 'Dinh dưỡng',
    description: 'Danh sách thực phẩm dễ tìm kèm định lượng rõ ràng.',
    content: {
      badgeText: 'Góc Tết Nhà Ngọc',
      showBadgeFlowers: true,
      title: '4 THỰC PHẨM GIÚP NGỦ NGON VÀ SÂU GIẤC HƠN',
      subtitle: 'GỢI Ý CHO BUỔI TỐI',
      items: [
        '1 ly sữa ấm hoặc trà hoa cúc trước khi ngủ 45 phút',
        '1 nắm nhỏ hạnh nhân khoảng 20g giàu magie',
        '1 quả chuối chín giúp thư giãn cơ bắp tự nhiên',
        'Hạn chế cà phê và trà đặc sau 14:00 mỗi ngày',
      ],
      footer: 'Chúc bạn một giấc ngủ thật ngon',
    },
  },
  {
    id: 'spa-promotion',
    name: 'Ưu đãi liệu trình chăm sóc cuối tuần',
    category: 'Khuyến mãi',
    description: 'Thông báo lịch hẹn và quyền lợi khách hàng thanh lịch.',
    content: {
      badgeText: 'Góc Tết Nhà Ngọc',
      showBadgeFlowers: true,
      title: 'CHĂM SÓC DA CHUYÊN SÂU CUỐI TUẦN',
      subtitle: 'SỐ LƯỢNG GIỚI HẠN 15 SUẤT',
      items: [
        'Soi da và tư vấn lộ trình 1 kèm 1 miễn phí',
        'Làm sạch sâu kết hợp cấp ẩm phục hồi 75 phút',
        'Giảm ngay 20% cho khách đặt lịch trước 18:00',
        'Tặng kèm 1 lần điện di dưỡng chất cho lần sau',
      ],
      footer: 'Nhắn tin để giữ lịch hẹn sớm',
    },
  },
  {
    id: 'wellness-water',
    name: 'Khung giờ uống nước chuẩn mỗi ngày',
    category: 'Sức khỏe',
    description: 'Nhắc lịch uống nước theo 5 mốc giờ quen thuộc.',
    content: {
      badgeText: 'Góc Tết Nhà Ngọc',
      showBadgeFlowers: true,
      title: 'LỊCH UỐNG ĐỦ 2 LÍT NƯỚC MỖI NGÀY',
      subtitle: 'DỄ NHỚ VÀ DỄ THỰC HIỆN',
      items: [
        '07:00 — 300ml nước ấm đánh thức cơ thể',
        '10:00 — 400ml hỗ trợ tỉnh táo khi làm việc',
        '13:30 — 400ml sau bữa trưa 30 phút',
        '16:00 — 450ml hạn chế cảm giác thèm ngọt',
        '19:30 — 450ml trước khi nghỉ ngơi buổi tối',
      ],
      footer: 'Chia sẻ cho người thân cùng nhớ',
    },
  },
  {
    id: 'beauty-mistakes',
    name: '3 sai lầm khi tẩy trang tại nhà',
    category: 'Kiến thức làm đẹp',
    description: 'Nội dung cảnh báo ngắn gọn, giữ tỷ lệ đọc hết cao.',
    content: {
      badgeText: 'Góc Tết Nhà Ngọc',
      showBadgeFlowers: true,
      title: '3 SAI LẦM KHI TẨY TRANG KHIẾN DA NHANH LÃO HÓA',
      subtitle: 'NÊN SỬA NGAY TỪ HÔM NAY',
      items: [
        'Chà xát bông tẩy trang quá mạnh vùng mắt và má',
        'Chỉ rửa bằng nước khi có dùng kem chống nắng',
        'Bỏ qua bước làm sạch lại bằng sữa rửa mặt dịu nhẹ',
      ],
      footer: 'Làm nhẹ tay để da luôn khỏe',
    },
  },
];

export const EMPTY_BACKDROP_OPTIONS = [
  { id: 'studio-neutral' as const, label: 'Nền xám dịu' },
  { id: 'bright-test' as const, label: 'Nền sáng' },
  { id: 'dark-test' as const, label: 'Nền tối' },
];
