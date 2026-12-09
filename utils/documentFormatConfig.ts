import type { VisualConfig } from "../types";

/**
 * EXAMCRAFT AI — Document Formatting Single Source of Truth (SSOT)
 *
 * Shared across Preview UI, Editor UI, Word (.docx / .doc) exporters,
 * and Excel (.xlsx) exporter to guarantee 100% WYSIWYG parity.
 */
export const DOCUMENT_FORMAT_SSOT = {
  typography: {
    fontFamilyCss: "'Times New Roman', serif",
    fontNameWord: "Times New Roman",
    textColorHex: "#000000",
    textColorWord: "000000",
  },

  /** Khổ A4 Ngang — Ma trận & Bảng đặc tả (297mm × 210mm, lề 2/2/2/1.5cm) */
  landscape: {
    widthMm: 297,
    heightMm: 210,
    widthPx: 1122, // 297mm @ 96dpi
    minHeightPx: 794, // 210mm @ 96dpi
    marginsMm: {
      top: 20,
      right: 15,
      bottom: 20,
      left: 20,
    },
    paddingCss: "20mm 15mm 20mm 20mm",
    printableWidthMm: 262, // 297 - 20 - 15
    fontSizePt: 9.5,
    fontSizeCss: "9.5pt",
    fontSizeHalfPoints: 19, // 9.5pt * 2
    lineHeight: 1.0,
    lineHeightCss: "1.0",
    lineSpacingTwips: 240, // 1.0x single spacing
    paragraphAfterPt: 0,
    paragraphAfterTwips: 0,
    borderPt: 0.5,
    borderCss: "1px solid #000000",
    borderWordSize: 4, // 4 eighths of a point = 0.5pt
    cellPaddingCss: "2pt 3pt",
    cellMarginsTwips: {
      top: 40, // 2pt
      bottom: 40, // 2pt
      left: 60, // 3pt
      right: 60, // 3pt
    },
  },

  /** Khổ A4 Dọc — Đề thi & Hướng dẫn chấm (210mm × 297mm, lề 2/2/2/1.5cm) */
  portrait: {
    widthMm: 210,
    heightMm: 297,
    widthPx: 794, // 210mm @ 96dpi
    minHeightPx: 1123, // 297mm @ 96dpi
    marginsMm: {
      top: 20,
      right: 15,
      bottom: 20,
      left: 20,
    },
    marginsCm: {
      top: 2,
      right: 1.5,
      bottom: 2,
      left: 2,
    },
    paddingCss: "20mm 15mm 20mm 20mm",
    printableWidthMm: 175, // 210 - 20 - 15
    fontSizePt: 14,
    fontSizeCss: "14pt",
    fontSizeHalfPoints: 28, // 14pt * 2
    alternateFontSizePt: 13,
    lineHeight: 1.0,
    lineHeightCss: "1.0",
    lineSpacingTwips: 240, // 1.0x single spacing
    paragraphAfterPt: 0,
    paragraphAfterTwips: 0,
    borderPt: 0.5,
    borderCss: "1px solid #000000",
    borderWordSize: 4, // 0.5pt
  },

  /** Quy cách Đề thi Mẫu 1 (Trực tiếp) & Mẫu 2 (Phiếu tô đáp án) */
  examFormats: {
    directAnswerGrid: {
      maxQuestionsPerTable: 10,
      labelColWidthPct: 15,
      labelColWidthWordPct: 15,
      labelColMinWidthPx: 68,
      fontSizeWordHalfPoints: 22, // 11pt so 10 columns fit cleanly without wrapping
    },
    omr: {
      tfIndentPx: 16,
      tfIndentTwips: 240, // 16px = 12pt = 240 twips
      matchingColWidthPct: 50,
    },
  },

  /** Khối lệnh Scratch (căn trái, PNG độ phân giải cao >= 2x) */
  scratch: {
    exportRasterScale: 2.5,
    displayScale: 0.85,
    maxDocWidthPx: 540,
  },

  /** Độ rộng cột chuẩn khi xuất Excel (.xlsx) */
  excel: {
    matrix: {
      tt: 5,
      topic: 22,
      lesson: 28,
      slot: 7,
      total: 7,
      percent: 12,
    },
    specs: {
      tt: 5,
      topic: 20,
      lesson: 24,
      spec: 52,
      slot: 7,
    },
  },
} as const;

export function getDefaultVisualConfig(): VisualConfig {
  return {
    fontFamily: DOCUMENT_FORMAT_SSOT.typography.fontFamilyCss,
    fontSize: DOCUMENT_FORMAT_SSOT.portrait.fontSizeCss,
    lineHeight: DOCUMENT_FORMAT_SSOT.portrait.lineHeightCss,
    margins: {
      top: DOCUMENT_FORMAT_SSOT.portrait.marginsCm.top,
      bottom: DOCUMENT_FORMAT_SSOT.portrait.marginsCm.bottom,
      left: DOCUMENT_FORMAT_SSOT.portrait.marginsCm.left,
      right: DOCUMENT_FORMAT_SSOT.portrait.marginsCm.right,
    },
    primaryColor: DOCUMENT_FORMAT_SSOT.typography.textColorHex,
    headerStyle: "standard",
  };
}

export function parseFontSizePt(raw?: string | number | null, fallbackPt: number = DOCUMENT_FORMAT_SSOT.portrait.fontSizePt): number {
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) return raw;
  if (typeof raw === "string") {
    const match = raw.trim().match(/^([\d.]+)\s*(pt|px)?$/i);
    if (match) {
      const val = parseFloat(match[1]);
      if (Number.isFinite(val) && val > 0) {
        const unit = (match[2] || "pt").toLowerCase();
        return unit === "px" ? Math.round(val * 0.75 * 10) / 10 : val;
      }
    }
  }
  return fallbackPt;
}

export function ptToHalfPoints(pt: number): number {
  return Math.max(12, Math.round(pt * 2));
}

export function parseLineHeight(raw?: string | number | null, fallback: number = DOCUMENT_FORMAT_SSOT.portrait.lineHeight): number {
  if (typeof raw === "number" && Number.isFinite(raw) && raw >= 0.8 && raw <= 3) {
    return raw;
  }
  if (typeof raw === "string") {
    const val = parseFloat(raw.trim());
    if (Number.isFinite(val) && val >= 0.8 && val <= 3) return val;
  }
  return fallback;
}

export function lineHeightToTwips(lineHeight: number): number {
  return Math.max(200, Math.round(lineHeight * 240));
}

export function extractWordFontName(fontFamilyCss?: string | null): string {
  if (!fontFamilyCss) return DOCUMENT_FORMAT_SSOT.typography.fontNameWord;
  const first = fontFamilyCss.split(",")[0]?.replace(/['"]/g, "").trim();
  return first || DOCUMENT_FORMAT_SSOT.typography.fontNameWord;
}

export function buildExcelColumnWidths(
  kind: "matrix" | "specs",
  colCount: number
): Array<{ wch: number }> {
  if (kind === "specs") {
    const slotCols = Math.max(0, colCount - 4);
    const { tt, topic, lesson, spec, slot } = DOCUMENT_FORMAT_SSOT.excel.specs;
    return [
      { wch: tt },
      { wch: topic },
      { wch: lesson },
      { wch: spec },
      ...Array(slotCols).fill({ wch: slot }),
    ];
  }

  const slotCols = Math.max(0, colCount - 7);
  const { tt, topic, lesson, slot, total, percent } = DOCUMENT_FORMAT_SSOT.excel.matrix;
  return [
    { wch: tt },
    { wch: topic },
    { wch: lesson },
    ...Array(slotCols).fill({ wch: slot }),
    { wch: total },
    { wch: total },
    { wch: total },
    { wch: percent },
  ];
}
