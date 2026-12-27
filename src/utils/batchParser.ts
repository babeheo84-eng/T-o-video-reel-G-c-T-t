import { DEFAULT_OVERLAY_CONTENT } from '../constants/brand';
import { BatchItem, OverlayContent } from '../types/studio';

/**
 * Generates a simple unique ID safe across browser contexts.
 */
export function makeId(prefix = 'id'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Normalizes copied text (Windows CRLF, zero-width chars, stray non-breaking spaces).
 */
export function normalizePastedText(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/\u00A0/g, ' ');
}

/**
 * Checks whether a line has mostly uppercase letters (ignoring numbers/punctuation).
 * Great for recognizing Vietnamese uppercase subtitles like "CÂU KHẤN NGẮN SÁNG MÙNG 1 TẾT".
 */
function isMostlyUppercase(text: string): boolean {
  const letters = text.match(/\p{L}/gu);
  if (!letters || letters.length < 2) return false;
  const upperCount = letters.filter(
    (ch) => ch === ch.toLocaleUpperCase('vi-VN') && ch !== ch.toLocaleLowerCase('vi-VN')
  ).length;
  return upperCount / letters.length >= 0.78;
}

/**
 * Checks whether a line is a Vietnamese "Save / Lưu" CTA line.
 */
function looksLikeSaveLine(line: string): boolean {
  const clean = line.trim().toLocaleLowerCase('vi-VN');
  if (!clean) return false;
  return /^(?:hãy\s+|nhớ\s+|đừng\s+quên\s+)?lưu(?:\s+lại|\s+ngay|\s+bài|\s+video|\s+về|\s+để|\s+cho|\s+nhé|\s+nha|\s+giúp|\s+khi|\s*$)/i.test(
    clean
  );
}

/**
 * Checks whether a line is a closing engagement question (ends with `?`).
 */
function looksLikeQuestionLine(line: string): boolean {
  const clean = line.trim();
  if (!clean) return false;
  return /\?\s*$/.test(clean);
}

/**
 * Checks common Vietnamese closing/CTA phrases so footer lines aren't misread as subtitles or bullets.
 * Kept intentionally strict so ordinary body tips (e.g. "Áp dụng đúng giờ", "Giữ gìn sức khỏe") stay in items.
 */
function looksLikeFooter(line: string): boolean {
  const clean = line.trim().toLocaleLowerCase('vi-VN');
  if (!clean) return false;
  if (looksLikeSaveLine(clean)) return true;
  return /^(chia sẻ|nhắn tin|ghi nhớ|theo dõi|follow|chúc bạn|chúc gia đình|chúc mọi người|chúc cả nhà|bình luận|comment|inbox|liên hệ|đừng quên|hãy lưu|hãy chia sẻ|gửi ngay|tag bạn)/i.test(
    clean
  );
}

/**
 * Strips bullet symbols, checkmarks, colored squares, emojis, or leading numbering from a line,
 * while strictly preserving all text, numbers, dates, and Vietnamese diacritics inside the line.
 */
export function stripBulletMarker(line: string): { isBullet: boolean; text: string } {
  const trimmed = line.trim();
  if (!trimmed) return { isBullet: false, text: '' };

  // Dash / typographic bullet prefixes (require whitespace after symbol so negative numbers stay intact)
  const symbolMatch = trimmed.match(/^(?:[-–—*+•●○▪▸►→⇒✓✔☑✅🟩🟦🟨🟧⬜⬛🔹🔸▪️▫️👉📌🌸🌼✨⭐🔥💡❗▶]\uFE0F?)\s+(.+)$/u);
  if (symbolMatch) {
    return { isBullet: true, text: symbolMatch[1].trim() };
  }

  // Tightly attached emoji checkmark/square with no space (e.g. "✅Uống 300ml nước")
  const tightEmojiMatch = trimmed.match(/^(?:[✓✔☑✅🟩🟦🟨🟧⬜⬛🔹🔸▪️▫️👉📌🌸🌼✨▶]\uFE0F?)(.+)$/u);
  if (tightEmojiMatch && tightEmojiMatch[1].trim().length > 0) {
    return { isBullet: true, text: tightEmojiMatch[1].trim() };
  }

  // Leading numbered marker like "1. " or "2) "
  const numberedMatch = trimmed.match(/^(\d{1,2})[.)]\s+(.+)$/);
  if (numberedMatch) {
    return { isBullet: true, text: numberedMatch[2].trim() };
  }

  return { isBullet: false, text: trimmed };
}

/**
 * Splits a single line containing a dash separator into { title, subtitle }.
 *
 * Examples:
 * - "ĐẾM NGƯỢC TẾT 2027 – TÍNH TỪ HÔM NAY 25/12/2026"
 *   → { title: "ĐẾM NGƯỢC TẾT 2027", subtitle: "TÍNH TỪ HÔM NAY 25/12/2026" }
 * - "ĐẾM NGƯỢC TẾT 2027 - TÍNH TỪ HÔM NAY 25/12/2026"
 *   → { title: "ĐẾM NGƯỢC TẾT 2027", subtitle: "TÍNH TỪ HÔM NAY 25/12/2026" }
 *
 * Safely ignores hyphenated words ("SPF-50", "e-mail") and numeric/date ranges ("20-30 phút", "25-12-2026").
 */
export function splitTitleByDash(line: string): { title: string; subtitle: string } | null {
  const clean = line.trim();
  if (!clean) return null;

  // Prefer en-dash (–) or em-dash (—), with or without spaces
  const enEmMatch = clean.match(/^(.+?)\s+[–—]\s+(.+)$/) || clean.match(/^(.+?)\s*[–—]\s*(.+)$/);
  if (enEmMatch) {
    const left = enEmMatch[1].trim();
    const right = enEmMatch[2].trim();
    if (left.length >= 2 && right.length >= 2) {
      return { title: left, subtitle: right };
    }
  }

  // Spaced hyphen (" - ") — avoids breaking dates like "25-12-2026" or ranges like "20-30"
  const hyphenMatch = clean.match(/^(.+?)\s+-\s+(.+)$/);
  if (hyphenMatch) {
    const left = hyphenMatch[1].trim();
    const right = hyphenMatch[2].trim();
    if (left.length >= 2 && right.length >= 2) {
      return { title: left, subtitle: right };
    }
  }

  return null;
}

/**
 * Smartly splits raw header text (1 or 2 lines) into main title + subtitle.
 * Handles:
 * 1. "ĐẾM NGƯỢC TẾT 2027 – TÍNH TỪ HÔM NAY 25/12/2026"
 * 2. "Thứ Bảy 06/02/2027 · Sáng mùng 1\nCÂU KHẤN NGẮN SÁNG MÙNG 1 TẾT"
 */
export function smartSplitTitleSubtitle(rawText: string): { title: string; subtitle: string } {
  const lines = normalizePastedText(rawText)
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) {
    return { title: '', subtitle: '' };
  }

  if (lines.length === 1) {
    const dashSplit = splitTitleByDash(lines[0]);
    if (dashSplit) return dashSplit;
    return { title: lines[0], subtitle: '' };
  }

  // Two or more lines: line 1 is title, line 2 (if not a dash-split title on line 1) is subtitle
  return {
    title: lines[0],
    subtitle: lines.slice(1).join(' '),
  };
}

/**
 * Checks if a line is a pure divider between batch posts (---, ===, ***, ___).
 */
function isDividerLine(line: string): boolean {
  const trimmed = line.trim();
  return /^(?:-{3,}|={3,}|\*{3,}|_{3,})$/.test(trimmed);
}

/**
 * Checks if a line marks the start of a numbered article/video block (e.g. "BÀI 1:", "VIDEO 2:", "Bài 3 -").
 */
function isArticleMarkerLine(line: string): boolean {
  return /^(?:BÀI|BAI|VIDEO|POST|KỊCH BẢN|KICH BAN|REEL)\s+\d+\s*(?:[:.\-–—]|$)/i.test(line.trim());
}

/**
 * Splits a multi-post paste into clean individual post blocks.
 * Supports:
 * - Divider lines: ---, ===, ***, ___
 * - Article headings: "BÀI 1:", "VIDEO 2:", "Post 3:"
 * - Repeated "NHÃN:" or "TIÊU ĐỀ:" prefixes without dividers
 * - Double blank lines separating independent posts
 */
export function splitPostBlocks(rawText: string): string[] {
  const normalized = normalizePastedText(rawText).trim();
  if (!normalized) return [];

  const allLines = normalized.split('\n');

  // 1. If explicit divider lines exist (---, ===, ***, ___), split by them
  if (allLines.some((line) => isDividerLine(line))) {
    const blocks: string[] = [];
    let current: string[] = [];
    for (const line of allLines) {
      if (isDividerLine(line)) {
        if (current.some((l) => l.trim().length > 0)) {
          blocks.push(current.join('\n').trim());
        }
        current = [];
      } else {
        current.push(line);
      }
    }
    if (current.some((l) => l.trim().length > 0)) {
      blocks.push(current.join('\n').trim());
    }
    return blocks.filter(Boolean);
  }

  // 2. If explicit article markers ("BÀI 1:", "VIDEO 2:") appear >= 2 times, split by them
  const markerIndices = allLines
    .map((line, i) => (isArticleMarkerLine(line) ? i : -1))
    .filter((i) => i >= 0);
  if (markerIndices.length >= 2) {
    const blocks: string[] = [];
    for (let m = 0; m < markerIndices.length; m++) {
      const start = markerIndices[m];
      const end = m + 1 < markerIndices.length ? markerIndices[m + 1] : allLines.length;
      const chunkLines = allLines.slice(start, end);
      // Drop standalone marker line if it's purely "BÀI 1:" with nothing after the colon
      const firstClean = chunkLines[0].trim();
      const afterMarker = firstClean
        .replace(/^(?:BÀI|BAI|VIDEO|POST|KỊCH BẢN|KICH BAN|REEL)\s+\d+\s*(?:[:.\-–—]\s*)?/i, '')
        .trim();
      if (afterMarker) {
        chunkLines[0] = afterMarker;
      } else {
        chunkLines.shift();
      }
      const chunk = chunkLines.join('\n').trim();
      if (chunk) blocks.push(chunk);
    }
    return blocks;
  }

  // 3. If repeated "NHÃN:" or "TIÊU ĐỀ:" tags exist without dividers, split before each new post header
  const headerStarts = allLines
    .map((line, i) => {
      const trimmed = line.trim();
      if (/^(?:NHÃN|NHAN|BADGE)\s*:/i.test(trimmed)) return i;
      if (/^(?:TIÊU ĐỀ|TIEU DE|TITLE)\s*:/i.test(trimmed)) {
        // Don't double-split when immediately preceded by NHÃN:
        const prev = i > 0 ? allLines[i - 1].trim() : '';
        if (/^(?:NHÃN|NHAN|BADGE)\s*:/i.test(prev)) return -1;
        return i;
      }
      return -1;
    })
    .filter((i) => i >= 0);

  if (headerStarts.length >= 2) {
    const blocks: string[] = [];
    for (let h = 0; h < headerStarts.length; h++) {
      const start = headerStarts[h];
      const end = h + 1 < headerStarts.length ? headerStarts[h + 1] : allLines.length;
      const chunk = allLines.slice(start, end).join('\n').trim();
      if (chunk) blocks.push(chunk);
    }
    return blocks;
  }

  // 4. If separated by 2+ blank lines, split into distinct posts
  const doubleBlankChunks = normalized
    .split(/\n[ \t]*\n[ \t]*\n+/)
    .map((c) => c.trim())
    .filter(Boolean);
  if (doubleBlankChunks.length >= 2) {
    return doubleBlankChunks;
  }

  // 5. Smart split for single blank line between complete posts (e.g. copied from Zalo/Facebook/Notes)
  const paragraphs = normalized
    .split(/\n[ \t]*\n+/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (paragraphs.length >= 2) {
    const isFreshPostStart = (para: string): boolean => {
      const lines = para
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
      if (lines.length === 0) return false;
      const first = lines[0];
      if (stripBulletMarker(first).isBullet) return false;
      if (looksLikeFooter(first)) return false;
      if (lines.length === 1) return false; // lone line might be footer or standalone heading
      const hasDashTitle = Boolean(splitTitleByDash(first));
      const hasDateContextAndUpper =
        /[·|]|\d{2}\/\d{2}\/\d{4}/.test(first) &&
        lines.length >= 2 &&
        isMostlyUppercase(lines[1]);
      const hasUpperTitleAndContent = isMostlyUppercase(first) && lines.length >= 2;
      return hasDashTitle || hasDateContextAndUpper || hasUpperTitleAndContent;
    };

    const grouped: string[] = [paragraphs[0]];
    for (let i = 1; i < paragraphs.length; i++) {
      const prevLines = grouped[grouped.length - 1]
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
      const prevHasBody =
        prevLines.some((l) => stripBulletMarker(l).isBullet) || prevLines.length >= 3;

      if (prevHasBody && isFreshPostStart(paragraphs[i])) {
        grouped.push(paragraphs[i]);
      } else {
        grouped[grouped.length - 1] = `${grouped[grouped.length - 1]}\n${paragraphs[i]}`;
      }
    }
    if (grouped.length >= 2) {
      return grouped;
    }
  }

  // 6. Fallback: treat entire input as a single post
  return [normalized];
}

/**
 * Parses ONE Vietnamese post block into structured OverlayContent with smart
 * title/subtitle separation, bullet normalization, and footer detection.
 */
export function parseSinglePostContent(
  rawBlock: string,
  defaultBadge = DEFAULT_OVERLAY_CONTENT.badgeText
): OverlayContent {
  const cleanedLines = normalizePastedText(rawBlock)
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !isDividerLine(line));

  if (cleanedLines.length === 0) {
    return {
      badgeText: defaultBadge || DEFAULT_OVERLAY_CONTENT.badgeText,
      showBadgeFlowers: true,
      title: '',
      subtitle: '',
      items: [],
      footer: '',
    };
  }

  // Strip a lone "BÀI 1:" heading line at the top if present
  if (isArticleMarkerLine(cleanedLines[0])) {
    const after = cleanedLines[0]
      .replace(/^(?:BÀI|BAI|VIDEO|POST|KỊCH BẢN|KICH BAN|REEL)\s+\d+\s*(?:[:.\-–—]\s*)?/i, '')
      .trim();
    if (after) {
      cleanedLines[0] = after;
    } else {
      cleanedLines.shift();
    }
  }

  let badgeText = defaultBadge || DEFAULT_OVERLAY_CONTENT.badgeText;
  let title = '';
  let subtitle = '';
  let footer = '';
  const items: string[] = [];

  interface ParsedLine {
    text: string;
    isBullet: boolean;
  }
  const unlabeledLines: ParsedLine[] = [];

  for (const line of cleanedLines) {
    if (/^(?:NHÃN|NHAN|BADGE|THƯƠNG HIỆU)\s*:/i.test(line)) {
      badgeText = line.replace(/^(?:NHÃN|NHAN|BADGE|THƯƠNG HIỆU)\s*:/i, '').trim() || badgeText;
      continue;
    }
    if (/^(?:TIÊU ĐỀ CHÍNH|TIÊU ĐỀ|TIEU DE|TITLE)\s*:/i.test(line)) {
      const val = line.replace(/^(?:TIÊU ĐỀ CHÍNH|TIÊU ĐỀ|TIEU DE|TITLE)\s*:/i, '').trim();
      const dashSplit = splitTitleByDash(val);
      if (dashSplit && !subtitle) {
        title = dashSplit.title;
        subtitle = dashSplit.subtitle;
      } else {
        title = val;
      }
      continue;
    }
    if (/^(?:TIÊU ĐỀ PHỤ|TIEU DE PHU|PHỤ|SUBTITLE)\s*:/i.test(line)) {
      subtitle = line.replace(/^(?:TIÊU ĐỀ PHỤ|TIEU DE PHU|PHỤ|SUBTITLE)\s*:/i, '').trim();
      continue;
    }
    if (/^(?:CUỐI|DÒNG CUỐI|DONG CUOI|FOOTER|KẾT|KET|CTA)\s*:/i.test(line)) {
      footer = line.replace(/^(?:CUỐI|DÒNG CUỐI|DONG CUOI|FOOTER|KẾT|KET|CTA)\s*:/i, '').trim();
      continue;
    }
    if (/^(?:NỘI DUNG|NOI DUNG|DANH SÁCH|DANH SACH)\s*:/i.test(line)) {
      const rest = line.replace(/^(?:NỘI DUNG|NOI DUNG|DANH SÁCH|DANH SACH)\s*:/i, '').trim();
      if (rest) {
        const stripped = stripBulletMarker(rest);
        unlabeledLines.push({ text: stripped.text, isBullet: true });
      }
      continue;
    }

    // Detect standalone brand badge line at the very top (e.g., "Góc Tết Nhà Ngọc" or "BÍCH NGỌC")
    const upperLine = line.replace(/^[🌸🌼✨\s]+|[🌸🌼✨\s]+$/gu, '').trim().toLocaleUpperCase('vi-VN');
    if (
      !title &&
      unlabeledLines.length === 0 &&
      line.length <= 36 &&
      cleanedLines.length >= 3 &&
      (upperLine === badgeText.toLocaleUpperCase('vi-VN') ||
        upperLine === 'GÓC TẾT NHÀ NGỌC' ||
        upperLine === 'BÍCH NGỌC')
    ) {
      badgeText =
        upperLine === 'BÍCH NGỌC'
          ? badgeText
          : line.replace(/^[🌸🌼✨\s]+|[🌸🌼✨\s]+$/gu, '').trim() || badgeText;
      continue;
    }

    const stripped = stripBulletMarker(line);
    unlabeledLines.push(stripped);
  }

  // Separate explicit bullets from plain lines while keeping order context
  let cursor = 0;

  // 1) Resolve main title from first unlabeled non-bullet line if not explicitly prefixed
  if (!title && cursor < unlabeledLines.length) {
    const first = unlabeledLines[cursor];
    cursor += 1;

    const dashSplit = splitTitleByDash(first.text);
    if (dashSplit && !subtitle) {
      title = dashSplit.title;
      subtitle = dashSplit.subtitle;
    } else {
      title = first.text;
    }
  }

  // 2) Resolve subtitle if still empty and user placed subtitle on its own line right below title
  if (!subtitle && cursor < unlabeledLines.length) {
    const candidate = unlabeledLines[cursor];
    const remainingAfter = unlabeledLines.length - cursor - 1;
    const isShort = candidate.text.length <= 120;
    const candidateHasUpperHeading = isMostlyUppercase(candidate.text);
    const titleHasDateOrSeparator = /[·|]|\d{2}\/\d{2}\/\d{4}/.test(title);
    const candidateIsNotFooter = !looksLikeFooter(candidate.text);

    // Clear newline-based rule:
    // - If there are body lines remaining after line 2 (3+ total lines), line 2 is treated as subtitle
    //   unless it is explicitly a bullet item (so subtitles like "Áp dụng đều đặn mỗi ngày" work properly!).
    // - If there are only 2 lines total, still treat line 2 as subtitle when it's an uppercase heading,
    //   when line 1 is a date/context line, or when line 2 is concise (<= 80 chars) and not a footer.
    const isPlainNewlineSubtitle =
      !candidate.isBullet &&
      isShort &&
      (remainingAfter >= 1 ||
        (candidateIsNotFooter &&
          (candidateHasUpperHeading ||
            titleHasDateOrSeparator ||
            candidate.text.length <= 80)));

    if (isPlainNewlineSubtitle) {
      subtitle = candidate.text;
      cursor += 1;
    }
  }

  const remaining = unlabeledLines.slice(cursor);

  // 3) Resolve optional footer line(s):
  //    - Some posts have NO footer (leave footer = '' and keep all remaining lines as body items).
  //    - When footer lines are prefixed with a dash ("- ..."), strip the marker and treat them as footer:
  //      (a) If body lines are plain (non-bullet) and only the last 1–2 lines are dashed, those trailing dashed lines are the footer.
  //      (b) Works for both dashed and plain trailing Save / CTA / Question lines (1 line or 2-line Question + Save pair).
  if (!footer && remaining.length > 0) {
    let trailingBulletCount = 0;
    for (let i = remaining.length - 1; i >= 0; i -= 1) {
      if (remaining[i].isBullet) {
        trailingBulletCount += 1;
      } else {
        break;
      }
    }
    const plainPrefixCount = remaining.length - trailingBulletCount;
    const prefixHasOnlyPlain = remaining.slice(0, plainPrefixCount).every((r) => !r.isBullet);

    // (a) Plain body items followed strictly by 1–2 dashed footer lines
    if (
      trailingBulletCount >= 1 &&
      trailingBulletCount <= 2 &&
      plainPrefixCount >= 1 &&
      prefixHasOnlyPlain
    ) {
      const footerSlice = remaining.splice(plainPrefixCount, trailingBulletCount);
      footer = footerSlice.map((r) => r.text).join('\n');
    } else {
      // (b) Explicit CTA / Save / Question at the end (accepts both dashed "- ..." and plain lines)
      const last = remaining[remaining.length - 1];
      const lastIsClearFooter =
        looksLikeFooter(last.text) || (looksLikeQuestionLine(last.text) && remaining.length >= 2);

      if (lastIsClearFooter) {
        footer = last.text;
        remaining.pop();

        // Keep closing question + Save/CTA pair together on 2 lines inside footer
        if (remaining.length >= 1) {
          const prevLast = remaining[remaining.length - 1];
          if (
            (looksLikeQuestionLine(prevLast.text) && looksLikeSaveLine(footer)) ||
            (looksLikeSaveLine(prevLast.text) && looksLikeQuestionLine(footer)) ||
            (looksLikeQuestionLine(prevLast.text) && looksLikeFooter(footer))
          ) {
            footer = `${prevLast.text}\n${footer}`;
            remaining.pop();
          }
        }
      }
    }
  }

  // 4) All remaining lines become content bullets
  for (const r of remaining) {
    if (r.text) {
      items.push(r.text);
    }
  }

  return {
    badgeText: badgeText || DEFAULT_OVERLAY_CONTENT.badgeText,
    showBadgeFlowers: true,
    title: title || '',
    subtitle,
    items,
    footer,
  };
}

/**
 * Parses one or multiple Vietnamese posts pasted by the user into BatchItem entries.
 * Never throws or silently drops valid posts.
 */
export function parseBatchScripts(
  rawText: string,
  defaultBadge = DEFAULT_OVERLAY_CONTENT.badgeText
): BatchItem[] {
  const blocks = splitPostBlocks(rawText);
  const results: BatchItem[] = [];

  blocks.forEach((block, index) => {
    const content = parseSinglePostContent(block, defaultBadge);
    const hasAnyContent =
      Boolean(content.title.trim()) ||
      Boolean(content.subtitle.trim()) ||
      content.items.length > 0 ||
      Boolean(content.footer.trim());

    if (!hasAnyContent) return;

    const finalTitle = content.title.trim() || `VIDEO #${index + 1}`;
    const safeContent: OverlayContent = {
      ...content,
      title: finalTitle,
      items: content.items.length > 0 ? content.items : content.subtitle ? [] : ['Nội dung chính'],
    };

    results.push({
      id: makeId('batch'),
      label: finalTitle.slice(0, 46),
      content: safeContent,
      video: null,
      status: 'pending',
      progress: 0,
    });
  });

  return results;
}

export const BATCH_SCRIPT_EXAMPLE = `ĐẾM NGƯỢC TẾT 2027 – TÍNH TỪ HÔM NAY 25/12/2026
Hôm nay T6 25/12/2026
Còn 43 ngày nữa tới mùng 1 Tết Đinh Mùi
Mùng 1 Tết rơi vào T7 06/02/2027
- Nhà bạn đã chuẩn bị gì cho Tết chưa?
- Lưu lại để cùng đếm ngược nhé!
---
Thứ Bảy 06/02/2027
CÂU KHẤN NGẮN SÁNG MÙNG 1 TẾT
Con kính lạy tổ tiên ông bà chứng giám
Cầu chúc gia đình năm mới bình an, khỏe mạnh
Mọi sự hanh thông, vạn điều như ý
- Lưu lại để sáng mùng 1 đọc nhé
---
3 VIỆC NHẸ NHÀNG DỌN NHÀ ĐÓN TẾT
Làm trước từ cuối tháng 12
Dọn tủ quần áo và bỏ đồ cũ không dùng tới
Lau sạch khu vực bếp và bàn ăn
Sắp xếp lại góc tiếp khách gọn gàng`;
