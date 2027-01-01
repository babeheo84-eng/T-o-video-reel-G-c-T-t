/**
 * Vietnamese meaning-aware line wrapping for Reels / TikTok text overlays.
 *
 * Goals:
 * 1. Keep compound words ("từ ghép") together (e.g. "an yên", "bình an", "căng bóng", "tẩy trang").
 * 2. Keep codes/numbers with their paired unit or label (e.g. "SPF 50+", "300ml nước", "20 phút", "mùng 1", "Tết 2027").
 * 3. Never orphan lone dashes/punctuation or leave dangling connectors ("và", "của", "khi", "để", "cho", "với") at line ends.
 * 4. Honor user's explicit `\n` line breaks verbatim.
 * 5. Choose natural, meaningful breakpoints rather than forcing artificial equal widths that slice phrases in half.
 */

const VIETNAMESE_COMPOUNDS: string[] = [
  // 3-word fixed expressions (matched first so they take priority over 2-word subphrases)
  'kem chống nắng',
  'sữa rửa mặt',
  'nước hoa hồng',
  'bông tẩy trang',
  'làm sạch sâu',
  'lỗ chân lông',
  'vạn sự như ý',
  'an khang thịnh vượng',
  'từ hôm nay',
  'trước khi ngủ',
  'sau khi thức',
  'thật nhiều niềm',
  'chăm sóc da',
  'cân bằng ẩm',
  'chống lão hóa',
  'phục hồi da',
  'dưỡng ẩm sâu',
  'hạn chế đường',
  'ngay bây giờ',
  'mỗi buổi sáng',
  'mỗi buổi tối',
  'sáng mùng 1',
  'sáng mùng 2',
  'sáng mùng 3',
  'tốt cho sức',
  'giúp ngủ ngon',
  'trà hoa cúc',

  // 2-word compounds — Spiritual / Wishes / Tet / Emotion
  'an yên',
  'bình an',
  'bình yên',
  'an lành',
  'thiện lành',
  'tốt lành',
  'may mắn',
  'hạnh phúc',
  'viên mãn',
  'sung túc',
  'đủ đầy',
  'ấm áp',
  'thảnh thơi',
  'tĩnh tâm',
  'tài lộc',
  'phúc lộc',
  'thịnh vượng',
  'cát tường',
  'như ý',
  'vạn sự',
  'khởi đầu',
  'khai xuân',
  'tân niên',
  'đầu năm',
  'cuối năm',
  'giao thừa',
  'nguyên đán',
  'đinh mùi',
  'câu khấn',
  'lời khấn',
  'tổ tiên',
  'gia tiên',
  'ông bà',
  'cha mẹ',
  'gia đình',
  'người thân',
  'đoàn viên',
  'sum vầy',
  'đếm ngược',
  'hôm nay',
  'ngày mai',
  'hôm qua',
  'trọn vẹn',
  'vui vẻ',
  'tươi vui',
  'hoan hỷ',
  'yêu thương',
  'biết ơn',
  'trân trọng',
  'gìn giữ',
  'lan tỏa',
  'chia sẻ',
  'nhắn gửi',
  'chúc mừng',
  'chân thành',
  'lòng thành',
  'tâm niệm',
  'phước báu',
  'tích đức',
  'thành công',
  'thuận lợi',
  'hanh thông',
  'rạng ngời',
  'nhẹ lòng',
  'êm ấm',
  'ngọt ngào',
  'thong dong',
  'tự tại',
  'tử tế',
  'nhân hậu',
  'mạnh khỏe',
  'trường thọ',
  'lạc quan',
  'tích cực',
  'tĩnh lặng',
  'an nhiên',
  'thảnh thơi',

  // 2-word compounds — Skincare / Beauty
  'căng bóng',
  'tự nhiên',
  'dưỡng ẩm',
  'cấp ẩm',
  'khóa ẩm',
  'làm sạch',
  'làm đẹp',
  'tẩy trang',
  'chống nắng',
  'lão hóa',
  'nám sạm',
  'tàn nhang',
  'mụn ẩn',
  'mụn viêm',
  'dịu nhẹ',
  'phục hồi',
  'chuyên sâu',
  'mặt nạ',
  'da mặt',
  'da dầu',
  'da khô',
  'da mụn',
  'vùng mắt',
  'vùng má',
  'khỏe mạnh',
  'mịn màng',
  'rạng rỡ',
  'tươi trẻ',
  'trắng sáng',
  'săn chắc',
  'đều màu',
  'thông thoáng',
  'bảo vệ',
  'tái tạo',
  'nuôi dưỡng',
  'ngăn ngừa',
  'điện di',
  'dưỡng chất',
  'tinh chất',
  'hoạt chất',
  'liệu trình',
  'soi da',
  'tư vấn',
  'lộ trình',
  'chăm sóc',
  'thói quen',
  'nhẹ nhàng',
  'đều đặn',
  'đúng cách',
  'chà xát',
  'rửa mặt',
  'hơi ẩm',
  'kiến thức',
  'làn da',
  'nhạy cảm',
  'kích ứng',
  'tế bào',

  // 2-word compounds — Health / Nutrition / Daily life
  'sức khỏe',
  'ngủ ngon',
  'sâu giấc',
  'giấc ngủ',
  'tỉnh táo',
  'thư giãn',
  'cơ bắp',
  'cơ thể',
  'nước ấm',
  'nước mát',
  'nước lọc',
  'rau xanh',
  'trái cây',
  'hoa quả',
  'bữa sáng',
  'bữa trưa',
  'bữa tối',
  'buổi sáng',
  'buổi trưa',
  'buổi chiều',
  'buổi tối',
  'đánh thức',
  'hạn chế',
  'bổ sung',
  'hỗ trợ',
  'tại nhà',
  'mỗi ngày',
  'hằng ngày',
  'hàng ngày',
  'mỗi sáng',
  'mỗi tối',
  'hàng tuần',
  'cuối tuần',
  'đầu tuần',
  'thực phẩm',
  'dinh dưỡng',
  'giảm cân',
  'tiêu hóa',
  'miễn dịch',
  'huyết áp',
  'xương khớp',
  'tim mạch',
  'trí nhớ',
  'năng lượng',
  'cảm giác',
  'thèm ngọt',
  'cà phê',
  'trà đặc',
  'hoa cúc',
  'hạnh nhân',
  'chuối chín',
  'sữa ấm',
  'nắm nhỏ',
  'dễ nhớ',
  'dễ tìm',
  'dễ làm',
  'dễ đọc',
  'dễ hiểu',
  'thực hiện',
  'áp dụng',
  'tốt nhất',
  'nhanh chóng',
  'hiệu quả',
  'an toàn',
  'lành tính',
  'thức dậy',
  'nghỉ ngơi',
  'làm việc',
  'ra ngoài',
  'thời gian',
  'khung giờ',
  'định lượng',
  'rõ ràng',
  'ngắn gọn',
  'chậm rãi',
  'uống nước',
  'thức khuya',
  'dậy sớm',
  'tập thể',
  'thể dục',
  'hít thở',
  'thiên nhiên',
  'mùa xuân',
  'mùa hè',
  'mùa thu',
  'mùa đông',
  'cuộc sống',
  'niềm vui',
  'tâm trạng',
  'tinh thần',
  'trái tim',
  'tình yêu',
  'mọi người',
  'bản thân',
  'mỗi người',
  'từng ngày',
  'lâu dài',
  'bền vững',
  'ăn uống',
  'ngủ nghỉ',
  'đi lại',
  'sinh hoạt',
  'vận động',
  'luyện tập',
  'tập luyện',
  'chế độ',
  'bữa ăn',
  'thức ăn',
  'đồ ăn',
  'đồ uống',
  'nước uống',
  'nấu ăn',
  'dọn dẹp',
  'tắm rửa',
  'vệ sinh',
  'giặt giũ',
  'mua sắm',
  'đi chợ',
  'quét nhà',
  'rửa chén',
  'nội trợ',
  'chăm lo',
  'công việc',
  'sự nghiệp',
  'học tập',
  'học hỏi',
  'tìm hiểu',
  'kiếm tiền',
  'tiền bạc',
  'chi tiêu',
  'tiết kiệm',
  'tài chính',
  'kinh tế',
  'tâm trí',
  'thân tâm',
  'tuổi tác',
  'bệnh tật',
  'tâm linh',
  'vận may',
  'vận khí',
  'tài vận',
  'phong thủy',
  'phong tục',
  'truyền thống',
  'lễ nghĩa',
  'lễ vật',
  'cúng kiếng',
  'thờ cúng',
  'hương khói',
  'chúc tết',
  'lì xì',
  'năm mới',
  'năm cũ',
  'ngày tết',
  'dịp tết',
  'cả năm',
  'suốt năm',
  'đầu tháng',
  'cuối tháng',
  'giữa tháng',
  'đầu ngày',
  'cuối ngày',
  'sáng nay',
  'trưa nay',
  'chiều nay',
  'tối nay',
  'sáng tối',
  'ngày đêm',
  'đúng giờ',
  'đúng lúc',
  'khoa học',
  'hợp lý',
  'cân đối',
  'hài hòa',
  'đầy đủ',
  'dồi dào',
  'tươi mới',
  'khởi sắc',
  'đẹp đẽ',
  'mạnh mẽ',
  'tươi tắn',
  'ổn định',
  'cân bằng',
  'bình tĩnh',
  'kiên nhẫn',
  'tập trung',
  'chậm lại',
  'bớt lo',
  'thanh tịnh',
  'ấm cúng',
  'sum họp',
  'gắn kết',
  'hòa thuận',
  'yên ấm',
  'vững vàng',
  'trôi chảy',
  'quan tâm',
  'giúp đỡ',
  'lắng nghe',
  'thấu hiểu',
  'tha thứ',
  'buông bỏ',
  'tự tin',
  'động lực',
  'mục tiêu',
  'kế hoạch',
  'kết quả',
  'trải nghiệm',
  'giá trị',
  'nguyên nhân',
  'dấu hiệu',
  'cách làm',
  'bài học',
  'thông tin',
  'kiểm tra',
  'chuẩn bị',
  'sắp xếp',
  'giải quyết',
  'lựa chọn',
  'quyết định',
  'bắt đầu',
  'kết thúc',
  'duy trì',
  'cải thiện',
  'thay đổi',
  'phát triển',
  'xây dựng',
  'tránh xa',
  'cẩn thận',
  'chú ý',
  'để ý',
  'cảm ơn',
  'xin lỗi',
  'bạn bè',
  'đồng nghiệp',
  'hàng xóm',
  'anh em',
  'con cái',
  'vợ chồng',
  'bố mẹ',
  'cả nhà',
  'mọi nhà',
  'tình cảm',
  'nhân duyên',
  'tình duyên',
  'hiếu thảo',
  'trách nhiệm',
  'cầu an',
  'cầu tài',
  'cầu lộc',
  'cầu may',
  'phát tài',
  'phát lộc',
  'thăng tiến',
  'tâm an',
  'trí sáng',
  'thân khỏe',
  'mọi lúc',
  'mọi nơi',
  'nhất định',
  'luôn luôn',
  'ưu tiên',
  'chú trọng',

  // 2-word compounds — Actions / Promotions / Connectors / General
  'lưu lại',
  'theo dõi',
  'đăng ký',
  'đặt lịch',
  'giữ lịch',
  'nhắn tin',
  'bình luận',
  'liên hệ',
  'ghé thăm',
  'tặng kèm',
  'giảm ngay',
  'miễn phí',
  'giới hạn',
  'số lượng',
  'khách hàng',
  'quyền lợi',
  'ưu đãi',
  'khuyến mãi',
  'sớm nhất',
  'lần sau',
  'đừng quên',
  'nhớ nhé',
  'sai lầm',
  'cảnh báo',
  'bí quyết',
  'kinh nghiệm',
  'hướng dẫn',
  'gợi ý',
  'lưu ý',
  'quan trọng',
  'đặc biệt',
  'bỏ qua',
  'quá mạnh',
  'nhanh tay',
  'liên tục',
  'kiên trì',
  'chắc chắn',
  'thường xuyên',
  'cùng nhau',
  'ngay sau',
  'ngay khi',
  'trước khi',
  'sau khi',
  'trong khi',
  'tất cả',
  'nhất là',
  'rất nhiều',
  'một chút',
  'một lần',
  'một ngày',
  'rất dễ',
  'cực kỳ',
  'hoàn toàn',
  'thật sự',
  'thực sự',
  'đơn giản',
  'tiện lợi',
  'cần thiết',
  'phù hợp',
  'thú vị',
  'ý nghĩa',
  'sâu sắc',
  'tinh tế',
  'thanh lịch',
  'sang trọng',
  'chính hãng',
  'chất lượng',
  'bên cạnh',
  'từng bước',
  'thứ hai',
  'thứ ba',
  'thứ tư',
  'thứ năm',
  'thứ sáu',
  'thứ bảy',
  'chủ nhật',
  'bích ngọc',
];

const COMPOUND_SEQUENCES: string[][] = VIETNAMESE_COMPOUNDS.map((phrase) =>
  phrase.toLocaleLowerCase('vi-VN').split(/\s+/)
).sort((a, b) => b.length - a.length);

// Words that read awkwardly when stranded alone at the END of a wrapped line
const DANGLING_LINE_END_WORDS = new Set([
  'và',
  'của',
  'cho',
  'với',
  'trong',
  'trên',
  'dưới',
  'từ',
  'đến',
  'khi',
  'để',
  'bằng',
  'như',
  'hay',
  'hoặc',
  'vì',
  'nên',
  'nhưng',
  'mà',
  'thì',
  'là',
  'có',
  'không',
  'chưa',
  'đã',
  'đang',
  'sẽ',
  'rất',
  'quá',
  'cực',
  'hãy',
  'đừng',
  'một',
  'những',
  'các',
  'mỗi',
  'từng',
  'còn',
  'chỉ',
  'tại',
  'ở',
  'về',
  'theo',
  'qua',
  'bị',
  'được',
  'bởi',
  'nếu',
  'dù',
]);

// Words that glue tightly to a following number (e.g. "mùng 1", "Tết 2027", "tháng 12", "số 1")
const NUMBER_PREFIX_WORDS = new Set([
  'mùng',
  'mồng',
  'ngày',
  'tháng',
  'năm',
  'tết',
  'bước',
  'phần',
  'mục',
  'chương',
  'số',
  'hạng',
  'top',
  'tầng',
  'phòng',
  'quận',
  'lớp',
  'bài',
  'câu',
  'lần',
  'suất',
  'điều',
  'ý',
  'loại',
  'mẫu',
  'đời',
  'thứ',
  'tuần',
  'giờ',
  'phút',
  'tối',
  'sáng',
  'trưa',
  'chiều',
  'đêm',
]);

// Short Latin codes/acronyms that must stay attached to following numbers/grades (e.g. "SPF 50+", "PA +++", "pH 5.5", "UV 400")
const CODE_PREFIX_REGEX = /^(spf|pa|uv|ph|ha|bha|aha|b3|b5|c|d|e|k|omega|vitamin|vit|no|id|v|size|kèm)$/i;

// Units that stay glued to the preceding number (e.g. "30 giây", "20 phút", "2 lít", "300ml nước", "5 bước")
const UNIT_SUFFIX_WORDS = new Set([
  'giây',
  'phút',
  'giờ',
  'ngày',
  'tuần',
  'tháng',
  'năm',
  'lần',
  'bước',
  'suất',
  'ml',
  'lít',
  'l',
  'g',
  'gr',
  'gram',
  'kg',
  'mg',
  'kcal',
  'độ',
  'tuổi',
  'cốc',
  'ly',
  'bát',
  'chén',
  'quả',
  'trái',
  'viên',
  'gói',
  'chai',
  'hộp',
  'lọ',
  'tuýp',
  'miếng',
  'tờ',
  'giọt',
  'thìa',
  'muỗng',
  'nắm',
  'chút',
  'bài',
  'câu',
  'ý',
  'điều',
  'người',
  'khách',
  'cách',
  'mẹo',
  'đồng',
  'nghìn',
  'ngàn',
  'triệu',
  'kèm',
  'nước',
  'mức',
  'loại',
  'cỡ',
]);

function stripEdgePunctuation(word: string): string {
  return word.replace(/^[\s"'“”‘’()[\]{},.;:!?…·•–—-]+|[\s"'“”‘’()[\]{},.;:!?…·•–—-]+$/g, '');
}

function normalizeWord(word: string): string {
  return stripEdgePunctuation(word).toLocaleLowerCase('vi-VN');
}

function isNumericToken(word: string): boolean {
  const core = stripEdgePunctuation(word);
  return /^\d+([.,:/-]\d+)*([a-zA-Z%+°]*)$/.test(core);
}

function isDashSeparator(word: string): boolean {
  return /^[-–—·|•]$/.test(word.trim());
}

/**
 * Checks whether a single space-separated word contains clause-ending punctuation
 * (making it a strong, natural line-break point).
 */
function hasBreakPunctuation(tokenText: string): boolean {
  return /[,.;:!?…)–—·]$/.test(tokenText.trim());
}

function hasStrongClausePunctuation(tokenText: string): boolean {
  return /[.;:!?–—·]$/.test(tokenText.trim());
}

/**
 * Matches a leading Vietnamese weekday immediately preceding a date:
 * - Abbreviated: "T2", "T3", "T4", "T5", "T6", "T7", "CN" (case-insensitive, optional trailing comma)
 * - Full: "Thứ 2".."Thứ 7", "Thứ Hai".."Thứ Bảy", "Chủ Nhật"
 */
function tryMatchWeekdayPrefix(rawWords: string[], start: number): number {
  const w = (offset: number) =>
    start + offset < rawWords.length ? rawWords[start + offset] : '';
  const norm = (offset: number) => normalizeWord(w(offset));
  const hasHardStop = (offset: number) => /[.;:!?]/.test(w(offset));

  const w0 = norm(0);
  if (hasHardStop(0)) return 0;

  // Abbreviated single-token weekday: t2..t7, cn
  if (/^(?:t[2-7]|cn)$/.test(w0)) {
    return 1;
  }

  // Two-token full weekday: "thứ 2".."thứ 7", "thứ hai".."thứ bảy", "chủ nhật"
  const w1 = norm(1);
  if (
    w0 === 'thứ' &&
    !hasHardStop(1) &&
    /^(?:[2-7]|hai|ba|tư|tu|năm|nam|sáu|sau|bảy|bay)$/.test(w1)
  ) {
    return 2;
  }
  if (w0 === 'chủ' && !hasHardStop(1) && w1 === 'nhật') {
    return 2;
  }

  return 0;
}

/**
 * Matches a full Vietnamese date sequence (with optional leading weekday like T6, T7, CN,
 * Thứ Sáu, Chủ Nhật) starting at rawWords[start] so the entire weekday + date stays intact
 * on one line (wrapping as a whole unit if it doesn't fit).
 *
 * Examples matched as ONE indivisible token:
 * - "01/01/2027", "01 / 01 / 2027"
 * - "T6 25/12/2026", "T7, 06/02/2027", "CN 07/02/2027"
 * - "Thứ Sáu 25/12/2026", "Chủ Nhật 07/02/2027"
 * - "ngày 01/01/2027", "T6 ngày 25/12/2026"
 * - "ngày 01 tháng 01 năm 2027", "01 tháng 01 năm 2027", "tháng 12 năm 2026"
 */
function tryMatchVietnameseDateCore(rawWords: string[], start: number): number {
  const w = (offset: number) =>
    start + offset < rawWords.length ? rawWords[start + offset] : '';
  const norm = (offset: number) => normalizeWord(w(offset));
  const isPureNum = (offset: number) => /^\d{1,4}$/.test(stripEdgePunctuation(w(offset)));
  const isDateSep = (offset: number) => /^[/.–—-]$/.test(w(offset).trim());
  const isNumericDate = (offset: number) =>
    /^\d{1,2}[/.-]\d{1,2}(?:[/.-]\d{2,4})?$/.test(stripEdgePunctuation(w(offset)));
  const hasStop = (offset: number) => /[,.;:!?]/.test(w(offset));

  // Case A: "(ngày|mùng|mồng) DD/MM/YYYY" or "(tháng) MM/YYYY"
  if (
    (norm(0) === 'ngày' || norm(0) === 'mùng' || norm(0) === 'mồng' || norm(0) === 'tháng') &&
    !hasStop(0) &&
    isNumericDate(1)
  ) {
    return 2;
  }

  // Case B: "ngày D tháng M năm YYYY" (5..6 tokens) or "ngày D tháng M" (4 tokens)
  if (
    (norm(0) === 'ngày' || norm(0) === 'mùng' || norm(0) === 'mồng') &&
    !hasStop(0) &&
    isPureNum(1) &&
    !hasStop(1) &&
    norm(2) === 'tháng' &&
    !hasStop(2) &&
    isPureNum(3)
  ) {
    if (!hasStop(3) && norm(4) === 'năm' && !hasStop(4) && isPureNum(5)) {
      return 6;
    }
    return 4;
  }

  // Case C: "D tháng M năm YYYY" (4..5 tokens)
  if (isPureNum(0) && !hasStop(0) && norm(1) === 'tháng' && !hasStop(1) && isPureNum(2)) {
    if (!hasStop(2) && norm(3) === 'năm' && !hasStop(3) && isPureNum(4)) {
      return 5;
    }
    return 3;
  }

  // Case D: "tháng M năm YYYY" (4 tokens)
  if (
    norm(0) === 'tháng' &&
    !hasStop(0) &&
    isPureNum(1) &&
    !hasStop(1) &&
    norm(2) === 'năm' &&
    !hasStop(2) &&
    isPureNum(3)
  ) {
    return 4;
  }

  // Case E: Spaced numeric date "01 / 01 / 2027" or "01 - 01 - 2027" (optionally preceded by "ngày")
  if (
    (norm(0) === 'ngày' || norm(0) === 'mùng' || norm(0) === 'mồng') &&
    !hasStop(0) &&
    isPureNum(1) &&
    isDateSep(2) &&
    isPureNum(3)
  ) {
    if (isDateSep(4) && isPureNum(5)) return 6;
    return 4;
  }
  if (isPureNum(0) && isDateSep(1) && isPureNum(2)) {
    if (isDateSep(3) && isPureNum(4)) return 5;
    return 3;
  }

  return 0;
}

function tryMatchVietnameseDate(rawWords: string[], start: number): number {
  const weekdayLen = tryMatchWeekdayPrefix(rawWords, start);
  if (weekdayLen > 0) {
    const afterWeekday = start + weekdayLen;
    // Check full date pattern (e.g. "T6 ngày 25/12/2026", "CN ngày 07 tháng 02 năm 2027")
    const coreLen = tryMatchVietnameseDateCore(rawWords, afterWeekday);
    if (coreLen > 0) {
      return weekdayLen + coreLen;
    }
    // Check bare numeric date directly after weekday (e.g. "T6 25/12/2026", "T7, 06/02/2027", "CN 07/02")
    if (
      afterWeekday < rawWords.length &&
      /^\d{1,2}[/.-]\d{1,2}(?:[/.-]\d{2,4})?$/.test(stripEdgePunctuation(rawWords[afterWeekday]))
    ) {
      return weekdayLen + 1;
    }
    // Check "T6 25/12/2026" with spaces around slash is already covered by coreLen above
  }

  return tryMatchVietnameseDateCore(rawWords, start);
}

interface PhraseToken {
  text: string;
  trailingWord: string;
  endsWithCommaOrClause: boolean;
  endsWithStrongClause: boolean;
}

/**
 * Groups raw whitespace-delimited words into indivisible Vietnamese phrase tokens.
 * Dates ("01/01/2027", "ngày 1 tháng 1 năm 2027"), compound words ("ăn uống", "an yên"),
 * codes+numbers ("SPF 50+"), and numbers+units ("20 phút") become one atomic token
 * so they never get split across lines unless wider than maxWidth.
 */
function groupIntoAtomicTokens(paragraph: string): PhraseToken[] {
  const rawWords = paragraph.trim().split(/\s+/).filter(Boolean);
  if (rawWords.length === 0) return [];

  const tokens: PhraseToken[] = [];
  let i = 0;

  while (i < rawWords.length) {
    // 0. Check full Vietnamese date patterns FIRST so day/month/year stay together
    const dateLen = tryMatchVietnameseDate(rawWords, i);
    if (dateLen > 1) {
      const group = rawWords.slice(i, i + dateLen);
      i += dateLen;
      const text = group.join(' ');
      tokens.push({
        text,
        trailingWord: normalizeWord(group[group.length - 1]),
        endsWithCommaOrClause: hasBreakPunctuation(text),
        endsWithStrongClause: hasStrongClausePunctuation(text),
      });
      continue;
    }

    // 1. Check compound phrase list (longest match first)
    let matchedLen = 0;
    for (const seq of COMPOUND_SEQUENCES) {
      if (i + seq.length > rawWords.length) continue;
      let ok = true;
      for (let k = 0; k < seq.length; k++) {
        // Don't cross over a strong clause punctuation mark inside a phrase
        if (k < seq.length - 1 && /[,.;:!?–—·]/.test(rawWords[i + k])) {
          ok = false;
          break;
        }
        if (normalizeWord(rawWords[i + k]) !== seq[k]) {
          ok = false;
          break;
        }
      }
      if (ok) {
        matchedLen = seq.length;
        break;
      }
    }

    if (matchedLen > 1) {
      const group = rawWords.slice(i, i + matchedLen);
      i += matchedLen;
      // Extend forward if trailing number/unit attaches to last word (e.g. "mùng 1", "tháng 12")
      while (i < rawWords.length) {
        const prev = group[group.length - 1];
        const prevNorm = normalizeWord(prev);
        const next = rawWords[i];
        const nextNorm = normalizeWord(next);
        if (
          !/[,.;:!?–—·]/.test(prev) &&
          ((NUMBER_PREFIX_WORDS.has(prevNorm) && isNumericToken(next)) ||
            (isNumericToken(prev) && UNIT_SUFFIX_WORDS.has(nextNorm)))
        ) {
          group.push(next);
          i++;
        } else {
          break;
        }
      }
      const text = group.join(' ');
      tokens.push({
        text,
        trailingWord: normalizeWord(group[group.length - 1]),
        endsWithCommaOrClause: hasBreakPunctuation(text),
        endsWithStrongClause: hasStrongClausePunctuation(text),
      });
      continue;
    }

    // 2. Group code + number/grade (e.g. "SPF 50+", "pH 5.5", "PA ++++", "Vitamin C", "1 kèm 1")
    const group: string[] = [rawWords[i]];
    i++;

    while (i < rawWords.length) {
      const prev = group[group.length - 1];
      const prevCore = stripEdgePunctuation(prev);
      const prevNorm = prevCore.toLocaleLowerCase('vi-VN');
      const next = rawWords[i];
      const nextCore = stripEdgePunctuation(next);
      const nextNorm = nextCore.toLocaleLowerCase('vi-VN');

      // Don't cross strong punctuation
      if (/[,.;:!?]/.test(prev)) break;

      // Never leave a standalone dash/dot separator starting the next line
      if (isDashSeparator(next)) {
        group.push(next);
        i++;
        break; // Break naturally *after* the dash separator if needed
      }

      // Code + number/value: "SPF 50+", "PA ++++", "UV 400", "Vitamin C", "pH 5.5"
      if (
        CODE_PREFIX_REGEX.test(prevNorm) &&
        (/^[0-9+.,/%-]+$/.test(nextCore) ||
          /^[a-zA-Z0-9+]{1,3}$/.test(nextCore) ||
          nextNorm === 'c' ||
          nextNorm === 'e' ||
          nextNorm === 'd')
      ) {
        group.push(next);
        i++;
        continue;
      }

      // Number prefix + number: "mùng 1", "Tết 2027", "tháng 12", "số 1", "bước 2", "1 kèm 1"
      if (NUMBER_PREFIX_WORDS.has(prevNorm) && isNumericToken(next)) {
        group.push(next);
        i++;
        continue;
      }

      // Number + unit/noun: "300ml nước", "20 phút", "30 giây", "2 lít", "5 thói quen", "15 suất"
      if (isNumericToken(prev) && UNIT_SUFFIX_WORDS.has(nextNorm)) {
        group.push(next);
        i++;
        continue;
      }

      // Glue "kèm 1" after "1 kèm"
      if (prevNorm === 'kèm' && isNumericToken(next)) {
        group.push(next);
        i++;
        continue;
      }

      // Single-digit number + short paired number/percent: "giảm 20%"
      if ((prevNorm === 'giảm' || prevNorm === 'tăng' || prevNorm === 'chỉ' || prevNorm === 'đủ') && isNumericToken(next)) {
        group.push(next);
        i++;
        continue;
      }

      // Single-letter or ultra-short symbol stuck to preceding word (e.g. "20 %", "50 +")
      if (/^[%+°]$/.test(nextCore)) {
        group.push(next);
        i++;
        continue;
      }

      break;
    }

    const text = group.join(' ');
    tokens.push({
      text,
      trailingWord: normalizeWord(group[group.length - 1]),
      endsWithCommaOrClause: hasBreakPunctuation(text),
      endsWithStrongClause: hasStrongClausePunctuation(text),
    });
  }

  // Merge leading standalone dash separator into previous token so a line never starts with "–"
  const merged: PhraseToken[] = [];
  for (const tok of tokens) {
    if (isDashSeparator(tok.text) && merged.length > 0) {
      const prev = merged[merged.length - 1];
      prev.text = `${prev.text} ${tok.text}`;
      prev.endsWithCommaOrClause = true;
      prev.endsWithStrongClause = true;
    } else {
      merged.push(tok);
    }
  }

  return merged;
}

/**
 * Fallback splitter only when a single indivisible token is genuinely wider than maxWidth.
 */
function splitOversizedToken(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length <= 1) return [text];

  const lines: string[] = [];
  let current = words[0];
  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  lines.push(current);
  return lines;
}

function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}

function joinTokens(tokens: PhraseToken[]): string {
  return tokens.map((t) => t.text).join(' ');
}

/**
 * Wraps Vietnamese text strictly left-to-right (greedy):
 * - Fills each line to `maxWidth` before breaking onto the next line (consistent across all posts & lines).
 * - Never splits inside a compound word ("ăn uống", "an yên", "căng bóng"), code/unit pair ("SPF 50+", "20 phút"),
 *   or full date/weekday group ("T6 25/12/2026", "01/01/2027").
 * - Never leaves a single orphan word alone on a wrapped line: pulls the previous atomic phrase down
 *   so every wrapped line carries at least 2 words whenever it fits cleanly within `maxWidth`
 *   without leaving a 1-word line above it.
 * - Preserves explicit user `\n` line breaks verbatim.
 */
export function wrapVietnameseLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const clean = text.trim();
  if (!clean) return [];

  const paragraphs = clean.split('\n');
  const result: string[] = [];

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) continue;

    // Single-line fast path: never wrap if the whole paragraph fits on one line
    if (ctx.measureText(trimmed).width <= maxWidth) {
      result.push(trimmed);
      continue;
    }

    const tokens = groupIntoAtomicTokens(trimmed);
    if (tokens.length === 0) continue;

    // Only split an atomic token if that single unit alone is wider than maxWidth
    const expanded: PhraseToken[] = [];
    for (const tok of tokens) {
      if (ctx.measureText(tok.text).width <= maxWidth) {
        expanded.push(tok);
      } else {
        const parts = splitOversizedToken(ctx, tok.text, maxWidth);
        parts.forEach((part, idx) => {
          expanded.push({
            text: part,
            trailingWord: normalizeWord(part.split(/\s+/).pop() || part),
            endsWithCommaOrClause: idx === parts.length - 1 ? tok.endsWithCommaOrClause : false,
            endsWithStrongClause: idx === parts.length - 1 ? tok.endsWithStrongClause : false,
          });
        });
      }
    }

    // Strict greedy left-to-right packing while preserving atomic token boundaries per line
    const lineGroups: PhraseToken[][] = [[expanded[0]]];
    for (let i = 1; i < expanded.length; i++) {
      const currentGroup = lineGroups[lineGroups.length - 1];
      const candidate = `${joinTokens(currentGroup)} ${expanded[i].text}`;
      if (ctx.measureText(candidate).width <= maxWidth) {
        currentGroup.push(expanded[i]);
      } else {
        lineGroups.push([expanded[i]]);
      }
    }

    // Rebalance orphan lines: if a wrapped line has only 1 word, pull down atomic token(s)
    // from the previous line so at least 2 words drop down together (never leaving 1 word above either)
    for (let i = lineGroups.length - 1; i >= 1; i--) {
      while (countWords(joinTokens(lineGroups[i])) < 2 && lineGroups[i - 1].length > 1) {
        const prevGroup = lineGroups[i - 1];
        const candidatePrev = prevGroup.slice(0, -1);
        const movedToken = prevGroup[prevGroup.length - 1];

        if (countWords(joinTokens(candidatePrev)) < 2) {
          break;
        }

        const nextLineText = `${movedToken.text} ${joinTokens(lineGroups[i])}`;
        if (ctx.measureText(nextLineText).width > maxWidth) {
          break;
        }

        prevGroup.pop();
        lineGroups[i].unshift(movedToken);
      }
    }

    for (const group of lineGroups) {
      const lineText = joinTokens(group).trim();
      if (lineText) {
        result.push(lineText);
      }
    }
  }

  return result;
}

/**
 * Splits a footer string into separate lines whenever it contains multiple sentences
 * (separated by `.`, `!`, `?`, or `…` followed by whitespace and the next sentence),
 * while safely preserving decimals (e.g. `5.5`) and dates (e.g. `25.12.2026`) and any explicit `\n`.
 */
export function splitFooterSentences(text: string): string {
  const clean = text.trim();
  if (!clean) return '';

  return clean
    .split('\n')
    .map((line) =>
      line
        .trim()
        // Strip leading dash/bullet marker used in source input for footer lines
        .replace(/^(?:[-–—*+•]\s+)/, '')
        // Insert newline after sentence-ending punctuation (. ! ? …) followed by space + non-digit start
        .replace(/([.!?…]+)[ \t]+(?=[^\s\d])/g, '$1\n')
    )
    .filter(Boolean)
    .join('\n');
}

/**
 * Converts a Vietnamese line to sentence case: lowercase everything except
 * the first alphabetic letter (Unicode-safe for Đ, Ă, Â, Ê, Ô, Ơ, Ư, etc.).
 */
export function toSentenceCaseVi(line: string): string {
  const trimmed = line.trim();
  if (!trimmed) return '';
  const lower = trimmed.toLocaleLowerCase('vi-VN');
  const chars = Array.from(lower);
  const firstLetterIdx = chars.findIndex((ch) => /\p{L}/u.test(ch));
  if (firstLetterIdx === -1) return lower;
  chars[firstLetterIdx] = chars[firstLetterIdx].toLocaleUpperCase('vi-VN');
  return chars.join('');
}

/**
 * Formats subtitle paragraphs/sentences:
 * - Splits sentences on `.`, `!`, `?`, or `…` followed by whitespace (preserving internal date dots like `25.12.2026` and decimals like `5.5`).
 * - Removes trailing separating `.` markers on display so periods in the source only indicate a sentence break (keeps `?`, `!`, and `...`).
 * - Line 1 (first sentence): ALL UPPERCASE
 * - Line 2+ (subsequent sentences/lines): sentence case (only first letter capitalized)
 */
export function formatSubtitleParagraphs(rawSubtitle: string): string[] {
  const clean = rawSubtitle.trim();
  if (!clean) return [];

  const rawLines = clean
    .split('\n')
    .map((line) =>
      line
        .trim()
        .replace(/([.!?…]+)[ \t]+(?=[^\s])/g, '$1\n')
    )
    .flatMap((block) => block.split('\n'))
    .map((line) => line.trim())
    .filter(Boolean);

  return rawLines
    .map((line, idx) => {
      const stripped = line.replace(/(?<!\.)\.\s*$/, '').trim();
      const displayLine = stripped || line;
      return idx === 0
        ? displayLine.toLocaleUpperCase('vi-VN')
        : toSentenceCaseVi(displayLine);
    })
    .filter(Boolean);
}

/**
 * Splits a main title into separate lines using `.` as a hidden manual line-break marker:
 * - Breaks on explicit `\n` or on `.` markers (e.g. "TẾT. ĐINH MÙI" or "TẾT.ĐINH MÙI").
 * - Removes the single `.` marker so it never renders on the exported video.
 * - Safely preserves ellipses (`...`), `?`, `!`, and numeric dates/decimals (e.g. `25.12.2026`, `5.5`).
 * - Returns all lines in Vietnamese uppercase.
 */
export function formatTitleParagraphs(rawTitle: string): string[] {
  const clean = rawTitle.trim();
  if (!clean) return [];

  const result: string[] = [];

  for (const rawLine of clean.split('\n')) {
    const line = rawLine.trim();
    if (!line) continue;

    let current = '';
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '.') {
        const prev = i > 0 ? line[i - 1] : '';
        const next = i + 1 < line.length ? line[i + 1] : '';
        const isPartOfEllipsis = prev === '.' || next === '.';
        const isNumericDot = /\d/.test(prev) && /\d/.test(next);

        if (!isPartOfEllipsis && !isNumericDot) {
          const piece = current.trim();
          if (piece) {
            result.push(piece.toLocaleUpperCase('vi-VN'));
          }
          current = '';
          // Skip spaces right after the hidden break marker
          while (i + 1 < line.length && (line[i + 1] === ' ' || line[i + 1] === '\t')) {
            i++;
          }
          continue;
        }
      }
      current += ch;
    }

    const tail = current.trim();
    if (tail) {
      result.push(tail.toLocaleUpperCase('vi-VN'));
    }
  }

  return result;
}

