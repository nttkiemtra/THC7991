/**
 * Shared SSOT helpers for:
 * 1. Administrative exam headers (Title, Grade, Subject, School prefix)
 * 2. Vietnamese text typo / duplication / spacing sanitization
 */

export interface NormalizedGradeInfo {
  raw: string;
  shortNum: string;
  display: string; // e.g., "Lớp 9"
  lopUpper: string; // e.g., "LỚP 9"
  khoiUpper: string; // e.g., "KHỐI 9"
}

/**
 * Normalizes any grade input ("9", "Lớp 9", "Khối 9", "Đại học", etc.) into canonical labels.
 */
export function normalizeGradeLabel(grade?: string | number | null): NormalizedGradeInfo {
  const raw = String(grade ?? "").replace(/\s+/g, " ").trim();
  if (!raw) {
    return {
      raw: "",
      shortNum: "",
      display: "",
      lopUpper: "",
      khoiUpper: "",
    };
  }

  const numMatch = raw.match(/\b(1[0-2]|[1-9])\b/);
  if (numMatch) {
    const num = numMatch[1];
    return {
      raw,
      shortNum: num,
      display: `Lớp ${num}`,
      lopUpper: `LỚP ${num}`,
      khoiUpper: `KHỐI ${num}`,
    };
  }

  const upper = raw.toUpperCase();
  return {
    raw,
    shortNum: raw,
    display: raw,
    lopUpper: upper,
    khoiUpper: upper,
  };
}

/**
 * Returns the school level prefix based on grade (1-5: Tiểu học, 6-9: THCS, 10-12: THPT).
 */
export function getSchoolLevelPrefix(grade?: string | number | null): string {
  const info = normalizeGradeLabel(grade);
  const n = parseInt(info.shortNum, 10);
  if (Number.isFinite(n)) {
    if (n >= 1 && n <= 5) return "TRƯỜNG TIỂU HỌC";
    if (n >= 6 && n <= 9) return "TRƯỜNG THCS";
    if (n >= 10 && n <= 12) return "TRƯỜNG THPT";
  }
  return "TRƯỜNG THCS";
}

/**
 * Formats an exam title cleanly without EVER duplicating "KIỂM TRA"
 * (e.g., "Kiểm tra Giữa kì I" -> "BÀI KIỂM TRA GIỮA KÌ I").
 */
export function formatExamTitleHeading(examType?: string | null): string {
  const raw = sanitizeVietnameseText(String(examType ?? ""), { trim: true });
  if (!raw) return "BÀI KIỂM TRA ĐỊNH KỲ";

  // Collapse repeated "BÀI KIỂM TRA" / "KIỂM TRA" prefixes
  let stripped = raw
    .replace(/^(?:BÀI\s+KIỂM\s+TRA|KIỂM\s+TRA)\s*[:–-]?\s*/i, "")
    .replace(/^(?:BÀI\s+KIỂM\s+TRA|KIỂM\s+TRA)\s*[:–-]?\s*/i, "")
    .trim();

  if (!stripped) {
    return "BÀI KIỂM TRA ĐỊNH KỲ";
  }

  // Collapse any inner accidental "KIỂM TRA KIỂM TRA"
  stripped = stripped.replace(/(?<=^|[^\p{L}\p{N}_])(KIỂM\s+TRA)\s+\1(?=$|[^\p{L}\p{N}_])/giu, "$1").trim();

  return `BÀI KIỂM TRA ${stripped.toUpperCase()}`;
}

/**
 * Builds canonical subject + grade line, e.g., "MÔN: TIN HỌC - LỚP 9".
 */
export function formatSubjectGradeLine(
  subject?: string | null,
  grade?: string | number | null
): string {
  const cleanSubject = sanitizeVietnameseText(String(subject ?? ""), { trim: true });
  const subjectUpper = (cleanSubject || "TIN HỌC").toUpperCase();
  const gradeInfo = normalizeGradeLabel(grade);
  return gradeInfo.lopUpper
    ? `MÔN: ${subjectUpper} - ${gradeInfo.lopUpper}`
    : `MÔN: ${subjectUpper}`;
}

/**
 * Legitimate Vietnamese full-reduplicative words (từ láy toàn phần)
 * that must NOT be collapsed when written as "X X" in standalone prose.
 */
const VI_VALID_REDUPLICATIVES = new Set([
  "xanh",
  "nho",
  "nhỏ",
  "nhẹ",
  "nhè",
  "khe",
  "từ",
  "đều",
  "dần",
  "lần",
  "ngày",
  "người",
  "nhà",
  "nơi",
  "đời",
  "tầng",
  "lớp",
  "chầm",
  "chậm",
  "vừa",
  "tròn",
  "vuông",
  "cao",
  "thấp",
  "xa",
  "gần",
  "sát",
  "lâu",
  "luôn",
  "thường",
  "song",
  "trùng",
  "điệp",
  "nhanh",
  "sớm",
  "tối",
  "chiều",
  "sáng",
  "đêm",
  "từng",
  "khác",
  "khang",
  "lâng",
  "im",
  "lơ",
  "lặng",
  "hằng",
  "mãi",
  "hoài",
  "khít",
  "sạch",
  "ào",
  "ầm",
  "rầm",
  "xào",
  "tỉ",
]);

/**
 * Known compound second-syllables where a preceding doubled first-syllable
 * (even if in VI_VALID_REDUPLICATIVES, e.g. "nhanh nhanh chóng", "từ từ khóa", "người người dùng")
 * is a stutter typo rather than a reduplicative.
 */
const COMPOUND_SECOND_SYLLABLE_STUTTERS = new Map<string, Set<string>>([
  ["nhanh", new Set(["chóng", "nhạy", "hơn", "nhất"])],
  ["từ", new Set(["khóa", "khoá", "điển", "ngữ", "vựng", "loại"])],
  ["người", new Set(["dùng", "học", "chơi", "làm", "xem", "đọc", "viết", "quản"])],
  ["ngày", new Set(["tháng", "càng", "nay", "xưa", "hội"])],
  ["lần", new Set(["lượt", "đầu", "cuối", "sau", "trước", "nữa"])],
  ["cao", new Set(["cấp", "hơn", "nhất", "điểm", "trào", "tầng"])],
  ["thấp", new Set(["hơn", "nhất", "kém", "thoáng"])],
  ["nhỏ", new Set(["gọn", "nhắn", "nhất", "hơn", "xíu", "lẻ"])],
  ["xa", new Set(["xôi", "vời", "hơn", "nhất"])],
  ["gần", new Set(["gũi", "nhất", "hơn", "đây", "xa"])],
  ["khác", new Set(["nhau", "biệt", "lạ", "thường"])],
]);

export interface SanitizeTextOptions {
  /** Whether to trim leading/trailing horizontal spaces. Default: false (preserves single boundary space for inline HTML/Word runs). */
  trim?: boolean;
}

function sanitizePlainSegment(segment: string, trim: boolean): string {
  if (!segment) return segment;

  let text = segment.normalize("NFC");
  // Normalize NBSP to space and remove zero-width characters
  text = text.replace(/\u00a0/g, " ").replace(/[\u200B-\u200D\uFEFF]/g, "");

  const hadLeadingWs = /^[ \t]/.test(text);
  const hadTrailingWs = /[ \t]$/.test(text);

  // Collapse multiple horizontal spaces/tabs per line, preserving newlines
  text = text.replace(/\r\n/g, "\n").replace(/[ \t]{2,}/g, " ");
  text = text.replace(/\n{3,}/g, "\n\n");

  // Clean stray spaces immediately inside parentheses/brackets
  text = text.replace(/\(\s+/g, "(").replace(/\s+\)/g, ")");

  // Remove stray space before punctuation (, ; ? ! :)
  // (Preserve ellipsis/fill dots `...` and leading `- ` list markers)
  text = text.replace(/([\p{L}\p{N})\]])\s+([,;?!])/gu, "$1$2");
  text = text.replace(/([\p{L}\p{N})\]])\s+:(?=\s|$)/gu, "$1:");
  // Remove stray space before a single sentence-ending period (not ellipsis `...`)
  text = text.replace(/([\p{L})\]])\s+\.(?!\.)/gu, "$1.");

  // Collapse accidental doubled punctuation (keep `...` ellipsis or `....` blanks intact)
  text = text.replace(/,{2,}/g, ",").replace(/;{2,}/g, ";").replace(/:{2,}/g, ":");
  text = text.replace(/(?<!\.)\.\.(?!\.)/g, ".");

  // Ensure a single space after comma/semicolon/colon when followed immediately by a Vietnamese/Latin letter
  // (Safe for decimals like 3,5 or 0.25, and safe for time 12:30; skip URLs like http:// and HTML entities)
  text = text.replace(/,(\p{L})/gu, ", $1");
  text = text.replace(/(?<!&[a-zA-Z0-9#]{1,12});(\p{L})/gu, "; $1");
  text = text.replace(/:(\p{L})/gu, (match, nextChar, offset, full) => {
    const before = full.slice(Math.max(0, offset - 6), offset).toLowerCase();
    if (/https?$/.test(before) || /ftp$/.test(before)) return match;
    return `: ${nextChar}`;
  });

  // 1. Collapse repeated 2-to-5 word adjacent phrases (case-insensitive, Unicode word boundaries)
  // Example: "KIỂM TRA KIỂM TRA" -> "KIỂM TRA", "bài làm bài làm" -> "bài làm"
  const multiWordDupRe =
    /(?<=^|[^\p{L}\p{N}_])([\p{L}\p{N}_-]+(?:\s+[\p{L}\p{N}_-]+){1,4})\s+\1(?=$|[^\p{L}\p{N}_])/giu;
  for (let pass = 0; pass < 4; pass++) {
    const next = text.replace(multiWordDupRe, "$1");
    if (next === text) break;
    text = next;
  }

  // 2. Collapse unintended single-word adjacent duplication (e.g. "ngắn ngắn gọn" -> "ngắn gọn",
  // "được được" -> "được", "của của" -> "của") while preserving genuine Vietnamese reduplicatives
  const singleWordDupRe =
    /(?<=^|[^\p{L}\p{N}_])([\p{L}]{1,20})\s+\1(?=$|[^\p{L}\p{N}_])/giu;
  for (let pass = 0; pass < 4; pass++) {
    const next = text.replace(
      singleWordDupRe,
      (fullMatch, w1: string, offset: number, fullStr: string) => {
        // Keep single uppercase letters (e.g. exam options or Roman I) untouched
        if (w1.length === 1 && w1 === w1.toUpperCase()) {
          return fullMatch;
        }
        const lower = w1.toLowerCase();
        const afterStr = fullStr.slice(offset + fullMatch.length);
        const nextWordMatch = afterStr.match(/^\s+([\p{L}]{1,20})(?=$|[^\p{L}\p{N}_])/u);
        const nextLower = (nextWordMatch?.[1] || "").toLowerCase();

        if (VI_VALID_REDUPLICATIVES.has(lower)) {
          const compoundFollowers = COMPOUND_SECOND_SYLLABLE_STUTTERS.get(lower);
          if (compoundFollowers && nextLower && compoundFollowers.has(nextLower)) {
            return w1;
          }
          return fullMatch;
        }

        return w1;
      }
    );
    if (next === text) break;
    text = next;
  }

  // Re-normalize spaces created during replacements
  text = text.replace(/[ \t]{2,}/g, " ");

  if (trim) {
    return text.trim();
  }

  let trimmed = text.trim();
  if (!trimmed) {
    return hadLeadingWs || hadTrailingWs ? " " : "";
  }
  if (hadLeadingWs && !/^\n/.test(text)) {
    trimmed = " " + trimmed;
  }
  if (hadTrailingWs && !/\n$/.test(text)) {
    trimmed = trimmed + " ";
  }
  return trimmed;
}

/**
 * Sanitizes Vietnamese text (fixes repeated words/phrases, stray spaces, punctuation)
 * while leaving `[SCRATCH]...[/SCRATCH]` and fenced code blocks completely untouched.
 */
export function sanitizeVietnameseText(
  rawText: string,
  options?: SanitizeTextOptions
): string {
  if (!rawText || typeof rawText !== "string") return rawText || "";
  const trim = Boolean(options?.trim);

  // Protect [SCRATCH]...[/SCRATCH], ```...```, and __SCRATCH_PNG_TOKEN_N__
  const protectedTokens: string[] = [];
  const withTokens = rawText.replace(
    /(\[SCRATCH\][\s\S]*?\[\/SCRATCH\]|```[\s\S]*?```|__SCRATCH_PNG_TOKEN_\d+__)/gi,
    (m) => {
      const idx = protectedTokens.length;
      protectedTokens.push(m);
      return `@@PROTECTED_SEG_${idx}@@`;
    }
  );

  // Split around placeholders so each text segment is sanitized cleanly without touching tokens
  const parts = withTokens.split(/(@@PROTECTED_SEG_\d+@@)/g);
  const cleaned = parts
    .map((part) => {
      const tokenMatch = part.match(/^@@PROTECTED_SEG_(\d+)@@$/);
      if (tokenMatch) {
        return protectedTokens[parseInt(tokenMatch[1], 10)] || "";
      }
      return sanitizePlainSegment(part, false);
    })
    .join("");

  return trim ? cleaned.trim() : cleaned;
}

/**
 * Sanitizes Vietnamese text inside HTML strings while strictly preserving:
 * - All HTML tags & attributes (`<...>`) and HTML entities (`&nbsp;`, `&lt;`, etc.)
 * - `<style>`, `<script>`, `<svg>` blocks
 * - `[SCRATCH]...[/SCRATCH]` blocks
 */
export function sanitizeVietnameseHtml(rawHtml: string): string {
  if (!rawHtml || typeof rawHtml !== "string") return rawHtml || "";

  const protectedBlocks: string[] = [];
  let tokenized = rawHtml.replace(
    /(<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>|<svg[\s\S]*?<\/svg>|\[SCRATCH\][\s\S]*?\[\/SCRATCH\]|```[\s\S]*?```|&(?:#?\w+);)/gi,
    (m) => {
      const idx = protectedBlocks.length;
      protectedBlocks.push(m);
      return `@@HTML_PROTECTED_${idx}@@`;
    }
  );

  // Split by HTML tags and protected tokens so ONLY text nodes between tags are cleaned
  const segments = tokenized.split(/(<[^>]+>|@@HTML_PROTECTED_\d+@@)/g);
  const result = segments
    .map((seg) => {
      if (!seg) return "";
      if (seg.startsWith("<")) return seg;
      const protMatch = seg.match(/^@@HTML_PROTECTED_(\d+)@@$/);
      if (protMatch) {
        return protectedBlocks[parseInt(protMatch[1], 10)] || "";
      }
      return sanitizePlainSegment(seg, false);
    })
    .join("");

  return result;
}
