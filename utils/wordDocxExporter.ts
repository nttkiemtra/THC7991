import {
  AlignmentType,
  BorderStyle,
  Document,
  ImageRun,
  Packer,
  PageOrientation,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  UnderlineType,
  VerticalAlign,
  VerticalMergeType,
  WidthType,
  convertMillimetersToTwip,
} from "docx";
import {
  normalizeExamHeaderDots,
  normalizeLandscapeTableHtml,
} from "../components/MarkdownView";
import type { ExamAnswerFormat, VisualConfig } from "../types";
import {
  DOCUMENT_FORMAT_SSOT,
  extractWordFontName,
  lineHeightToTwips,
  parseFontSizePt,
  parseLineHeight,
  ptToHalfPoints,
} from "./documentFormatConfig";
import {
  sanitizeVietnameseHtml,
  sanitizeVietnameseText,
} from "./textSanitizer";
import {
  applyExamAnswerFormat,
  type ExamFormatOptions,
} from "./examFormatTransformer";
import {
  LEGACY_SCRATCH_FENCE_REGEX,
  SCRATCH_TAG_REGEX,
  ScratchPngResult,
  scratchCodeToPngBuffer,
} from "./scratchblocksHelper";

const STANDARD_BORDER = {
  style: BorderStyle.SINGLE,
  size: DOCUMENT_FORMAT_SSOT.landscape.borderWordSize, // 0.5pt
  color: DOCUMENT_FORMAT_SSOT.typography.textColorWord,
} as const;

const NO_BORDER = {
  style: BorderStyle.NONE,
  size: 0,
  color: "auto",
} as const;

const DOTTED_BOTTOM_BORDER = {
  style: BorderStyle.DOTTED,
  size: 6,
  color: DOCUMENT_FORMAT_SSOT.typography.textColorWord,
} as const;

const STANDARD_TABLE_BORDERS = {
  top: STANDARD_BORDER,
  bottom: STANDARD_BORDER,
  left: STANDARD_BORDER,
  right: STANDARD_BORDER,
  insideHorizontal: STANDARD_BORDER,
  insideVertical: STANDARD_BORDER,
};

const BORDERLESS_TABLE_BORDERS = {
  top: NO_BORDER,
  bottom: NO_BORDER,
  left: NO_BORDER,
  right: NO_BORDER,
  insideHorizontal: NO_BORDER,
  insideVertical: NO_BORDER,
};

interface InlineStyle {
  bold?: boolean;
  italics?: boolean;
  underline?: boolean;
  superScript?: boolean;
  subScript?: boolean;
  size?: number;
  color?: string;
}

interface DocxRenderRuntime {
  fontName: string;
  baseFontSizeHalfPoints: number;
  lineSpacingTwips: number;
  paragraphAfterTwips: number;
  textColorHex: string;
  forceBlackForStudentExam?: boolean;
}

type DocxRun = TextRun | ImageRun;
type DocxBlock = Paragraph | Table;

export interface DocxExamOptions extends ExamFormatOptions {
  examFormat?: ExamAnswerFormat;
  visualConfig?: Partial<VisualConfig>;
  skipFormatTransform?: boolean;
}

function parseAlignment(
  rawAlign?: string | null,
  fallback: (typeof AlignmentType)[keyof typeof AlignmentType] = AlignmentType.LEFT
): (typeof AlignmentType)[keyof typeof AlignmentType] {
  const align = (rawAlign || "").toLowerCase().trim();
  if (align === "center") return AlignmentType.CENTER;
  if (align === "right") return AlignmentType.RIGHT;
  if (align === "justify") return AlignmentType.JUSTIFIED;
  if (align === "left") return AlignmentType.LEFT;
  return fallback;
}

function getInlineTextAlignFromStyle(
  el: HTMLElement,
  fallback: (typeof AlignmentType)[keyof typeof AlignmentType]
): (typeof AlignmentType)[keyof typeof AlignmentType] {
  if (el.classList.contains("omr-tf-item")) return AlignmentType.LEFT;
  const styleAlign = el.style?.textAlign;
  if (styleAlign) return parseAlignment(styleAlign, fallback);
  const attrAlign = el.getAttribute("align");
  if (attrAlign) return parseAlignment(attrAlign, fallback);
  if (el.closest(".exam-header-block")) return AlignmentType.CENTER;
  return fallback;
}

function parseColorHex(rawColor?: string | null): string | undefined {
  if (!rawColor) return undefined;
  const trimmed = rawColor.trim();
  if (/^#[0-9a-f]{6}$/i.test(trimmed)) return trimmed.slice(1).toUpperCase();
  if (/^#[0-9a-f]{3}$/i.test(trimmed)) {
    const [, r, g, b] = trimmed.split("");
    return `${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  const rgb = trimmed.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (rgb) {
    return [rgb[1], rgb[2], rgb[3]]
      .map((n) => Math.max(0, Math.min(255, Number(n))).toString(16).padStart(2, "0"))
      .join("")
      .toUpperCase();
  }
  return undefined;
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

function buildTextRun(
  text: string,
  style: InlineStyle,
  runtime: DocxRenderRuntime
): TextRun {
  return new TextRun({
    text,
    font: runtime.fontName,
    size: style.size ?? runtime.baseFontSizeHalfPoints,
    bold: style.bold,
    italics: style.italics,
    underline: style.underline ? { type: UnderlineType.SINGLE } : undefined,
    superScript: style.superScript,
    subScript: style.subScript,
    color: style.color ?? runtime.textColorHex,
  });
}

function emitTextWithScratchTokens(
  text: string,
  style: InlineStyle,
  pngMap: Map<string, ScratchPngResult>,
  codeFallbackMap: Map<string, string>,
  runs: DocxRun[],
  runtime: DocxRenderRuntime
): void {
  const cleaned = text.replace(/\r\n/g, "\n").replace(/\u00a0/g, " ");
  const tokenRegex = /(__SCRATCH_PNG_TOKEN_\d+__)/g;
  const parts = cleaned.split(tokenRegex);

  for (const part of parts) {
    if (!part) continue;
    if (/^__SCRATCH_PNG_TOKEN_\d+__$/.test(part)) {
      const png = pngMap.get(part);
      if (png) {
        runs.push(
          new ImageRun({
            data: png.buffer,
            transformation: {
              width: png.width,
              height: png.height,
            },
          })
        );
      } else {
        const fallbackCode = codeFallbackMap.get(part) || "";
        if (fallbackCode) {
          const lines = fallbackCode.split("\n");
          lines.forEach((line, idx) => {
            if (idx > 0) runs.push(new TextRun({ break: 1 }));
            runs.push(buildTextRun(line, { ...style, size: 22 }, runtime));
          });
        }
      }
      continue;
    }

    const subLines = part.split("\n");
    subLines.forEach((sub, idx) => {
      if (idx > 0) {
        runs.push(new TextRun({ break: 1 }));
      }
      const normalizedSpace = sanitizeVietnameseText(sub);
      if (normalizedSpace.length > 0) {
        runs.push(buildTextRun(normalizedSpace, style, runtime));
      }
    });
  }
}

function collectInlineRuns(
  node: Node,
  inheritedStyle: InlineStyle,
  pngMap: Map<string, ScratchPngResult>,
  codeFallbackMap: Map<string, string>,
  runs: DocxRun[],
  runtime: DocxRenderRuntime
): void {
  if (node.nodeType === Node.TEXT_NODE) {
    const value = node.nodeValue || "";
    if (value) {
      emitTextWithScratchTokens(value, inheritedStyle, pngMap, codeFallbackMap, runs, runtime);
    }
    return;
  }

  if (node.nodeType !== Node.ELEMENT_NODE) return;
  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();

  if (tag === "style" || tag === "script" || tag === "meta" || tag === "title" || tag === "link") {
    return;
  }

  if (runtime.forceBlackForStudentExam && el.hasAttribute("data-review-hint")) {
    return;
  }

  if (tag === "br") {
    runs.push(new TextRun({ break: 1 }));
    return;
  }

  if (tag === "img") {
    const src = el.getAttribute("src") || "";
    const match = src.match(/^data:image\/(?:png|jpeg|jpg|gif);base64,(.+)$/i);
    if (match) {
      try {
        const bytes = base64ToUint8Array(match[1]);
        const attrW = parseInt(el.getAttribute("width") || "0", 10);
        const attrH = parseInt(el.getAttribute("height") || "0", 10);
        const width = attrW > 0 ? Math.min(DOCUMENT_FORMAT_SSOT.scratch.maxDocWidthPx, attrW) : 260;
        const height = attrH > 0 ? attrH : 120;
        runs.push(
          new ImageRun({
            data: bytes,
            transformation: { width, height },
          })
        );
      } catch {
        // Ignore corrupt embedded image data
      }
    }
    return;
  }

  const nextStyle: InlineStyle = { ...inheritedStyle };
  if (tag === "b" || tag === "strong") nextStyle.bold = true;
  if (tag === "i" || tag === "em") nextStyle.italics = true;
  if (tag === "u") nextStyle.underline = true;
  if (tag === "sup") nextStyle.superScript = true;
  if (tag === "sub") nextStyle.subScript = true;

  const isReviewHighlightEl = el.hasAttribute("data-review-highlight");
  if (el.style) {
    if (
      (el.style.fontWeight === "bold" || parseInt(el.style.fontWeight || "0", 10) >= 600) &&
      (!runtime.forceBlackForStudentExam || !isReviewHighlightEl)
    ) {
      nextStyle.bold = true;
    }
    if (el.style.fontStyle === "italic") {
      nextStyle.italics = true;
    }
    if (el.style.textDecoration?.includes("underline")) {
      nextStyle.underline = true;
    }
    if (!runtime.forceBlackForStudentExam) {
      const colorHex = parseColorHex(el.style.color);
      if (colorHex && colorHex !== "000000") {
        nextStyle.color = colorHex;
      }
    }
  }

  for (const child of Array.from(el.childNodes)) {
    collectInlineRuns(child, nextStyle, pngMap, codeFallbackMap, runs, runtime);
  }
}

function paragraphContainsImageRun(runs: DocxRun[]): boolean {
  return runs.some((r) => r instanceof ImageRun);
}

function hasOnlyScratchToken(text: string): boolean {
  const trimmed = text.trim();
  return /^(__SCRATCH_PNG_TOKEN_\d+__\s*)+$/.test(trimmed);
}

function nodeHasNonWhitespaceText(nodes: Node[]): boolean {
  for (const n of nodes) {
    if (n.nodeType === Node.TEXT_NODE) {
      if ((n.nodeValue || "").trim().length > 0) return true;
    } else if (n.nodeType === Node.ELEMENT_NODE) {
      const el = n as HTMLElement;
      const tag = el.tagName.toLowerCase();
      if (tag === "img" || tag === "br") return true;
      if ((el.textContent || "").trim().length > 0 || el.querySelector("img")) {
        return true;
      }
    }
  }
  return false;
}

function buildParagraphFromInlineNodes(
  nodes: Node[],
  options: {
    alignment?: (typeof AlignmentType)[keyof typeof AlignmentType];
    style?: InlineStyle;
    spacingBefore?: number;
    spacingAfter?: number;
    indentLeftTwips?: number;
    bulletLevel?: number;
  },
  pngMap: Map<string, ScratchPngResult>,
  codeFallbackMap: Map<string, string>,
  runtime: DocxRenderRuntime
): Paragraph | null {
  const runs: DocxRun[] = [];
  for (const node of nodes) {
    collectInlineRuns(node, options.style || {}, pngMap, codeFallbackMap, runs, runtime);
  }

  while (
    runs.length > 0 &&
    runs[0] instanceof TextRun &&
    !nodeHasNonWhitespaceText(nodes)
  ) {
    return null;
  }

  if (runs.length === 0) return null;

  const hasImage = paragraphContainsImageRun(runs);
  // Scratch images must stay left-aligned so Word never stretches them across a justified line
  const finalAlignment = hasImage
    ? AlignmentType.LEFT
    : options.alignment ?? AlignmentType.JUSTIFIED;

  const indentLeft =
    options.indentLeftTwips !== undefined
      ? options.indentLeftTwips
      : options.bulletLevel !== undefined
        ? convertMillimetersToTwip(6 * (options.bulletLevel + 1))
        : undefined;

  return new Paragraph({
    alignment: finalAlignment,
    spacing: {
      before: options.spacingBefore ?? (hasImage ? 40 : 0),
      after: options.spacingAfter ?? (hasImage ? 40 : runtime.paragraphAfterTwips),
      line: runtime.lineSpacingTwips,
    },
    indent: indentLeft !== undefined ? { left: indentLeft } : undefined,
    children: runs,
  });
}

const BLOCK_LEVEL_TAGS = new Set([
  "p",
  "div",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "table",
  "ul",
  "ol",
  "li",
  "blockquote",
  "pre",
  "hr",
]);

function convertExamTableElement(
  tableEl: HTMLTableElement,
  pngMap: Map<string, ScratchPngResult>,
  codeFallbackMap: Map<string, string>,
  runtime: DocxRenderRuntime
): Table | null {
  const isHeaderTable =
    tableEl.classList.contains("header-table") ||
    tableEl.classList.contains("header-fill-table") ||
    tableEl.style.border === "none" ||
    tableEl.style.borderStyle === "none";
  const isAnswerGrid = tableEl.classList.contains("student-answer-grid");
  const isOmrMatching = tableEl.classList.contains("omr-matching-table");

  const rows: TableRow[] = [];
  const rowElements = Array.from(tableEl.querySelectorAll("tr")).filter(
    (tr) => tr.closest("table") === tableEl
  );

  for (let rowIdx = 0; rowIdx < rowElements.length; rowIdx++) {
    const tr = rowElements[rowIdx];
    const inThead = tr.closest("thead") !== null;
    const cells: TableCell[] = [];
    const cellElements = Array.from(tr.children).filter(
      (c) => c.tagName.toLowerCase() === "td" || c.tagName.toLowerCase() === "th"
    ) as HTMLElement[];

    for (let cellIdx = 0; cellIdx < cellElements.length; cellIdx++) {
      const cellEl = cellElements[cellIdx];
      const tag = cellEl.tagName.toLowerCase();
      const isHeaderCell =
        tag === "th" ||
        inThead ||
        (!isHeaderTable &&
          rowIdx === 0 &&
          cellEl.querySelector("b, strong") !== null &&
          cellElements.length > 1);
      const isDottedFillCell = cellEl.classList.contains("header-dotted-cell");
      const isOmrExamCodeCell = cellEl.classList.contains("omr-exam-code-cell");

      const colSpan = parseInt(cellEl.getAttribute("colspan") || "1", 10) || 1;
      const rowSpan = parseInt(cellEl.getAttribute("rowspan") || "1", 10) || 1;

      const defaultAlign = isOmrExamCodeCell
        ? AlignmentType.CENTER
        : isHeaderTable
          ? AlignmentType.LEFT
          : isHeaderCell || isAnswerGrid
            ? AlignmentType.CENTER
            : AlignmentType.LEFT;
      const cellAlign = getInlineTextAlignFromStyle(cellEl, defaultAlign);
      const cellFontSize = isAnswerGrid
        ? DOCUMENT_FORMAT_SSOT.examFormats.directAnswerGrid.fontSizeWordHalfPoints
        : runtime.baseFontSizeHalfPoints;

      const cellColorHex = !runtime.forceBlackForStudentExam
        ? parseColorHex(cellEl.style?.color)
        : undefined;
      const cellWeightBold =
        !runtime.forceBlackForStudentExam &&
        (cellEl.style?.fontWeight === "bold" ||
          parseInt(cellEl.style?.fontWeight || "0", 10) >= 600);
      const cellStyle: InlineStyle = {
        bold:
          isHeaderCell || isOmrExamCodeCell || (isAnswerGrid && cellIdx === 0) || cellWeightBold
            ? true
            : undefined,
        size: cellFontSize,
        color: cellColorHex && cellColorHex !== "000000" ? cellColorHex : undefined,
      };

      const cellBlocks: DocxBlock[] = [];
      const hasBlockChild = Array.from(cellEl.children).some((c) =>
        BLOCK_LEVEL_TAGS.has(c.tagName.toLowerCase())
      );

      if (hasBlockChild) {
        for (const child of Array.from(cellEl.childNodes)) {
          convertNodeToDocxBlocks(
            child,
            {
              alignment: cellAlign,
              style: cellStyle,
            },
            pngMap,
            codeFallbackMap,
            cellBlocks,
            runtime
          );
        }
      } else {
        const p = buildParagraphFromInlineNodes(
          Array.from(cellEl.childNodes),
          {
            alignment: cellAlign,
            style: cellStyle,
            spacingBefore: 0,
            spacingAfter: 0,
          },
          pngMap,
          codeFallbackMap,
          runtime
        );
        if (p) cellBlocks.push(p);
      }

      if (cellBlocks.length === 0) {
        cellBlocks.push(
          new Paragraph({
            alignment: cellAlign,
            spacing: { before: 0, after: 0, line: runtime.lineSpacingTwips },
            children: [buildTextRun("", { size: cellFontSize }, runtime)],
          })
        );
      }

      const widthStyle = cellEl.style?.width || cellEl.getAttribute("width") || "";
      const pctMatch = widthStyle.match(/^([\d.]+)%$/);
      let cellWidth = pctMatch
        ? { size: parseFloat(pctMatch[1]), type: WidthType.PERCENTAGE }
        : undefined;

      if (isAnswerGrid) {
        const labelPct = DOCUMENT_FORMAT_SSOT.examFormats.directAnswerGrid.labelColWidthWordPct;
        if (cellIdx === 0) {
          cellWidth = { size: labelPct, type: WidthType.PERCENTAGE };
        } else {
          const numDataCols = Math.max(1, cellElements.length - 1);
          cellWidth = {
            size: Number(((100 - labelPct) / numDataCols).toFixed(2)),
            type: WidthType.PERCENTAGE,
          };
        }
      } else if (!cellWidth && isOmrMatching) {
        cellWidth = {
          size: DOCUMENT_FORMAT_SSOT.examFormats.omr.matchingColWidthPct,
          type: WidthType.PERCENTAGE,
        };
      } else if (isOmrExamCodeCell) {
        cellWidth = { size: 18, type: WidthType.PERCENTAGE };
      }

      const bgHex = parseColorHex(cellEl.style?.backgroundColor);

      const cellBorders = isOmrExamCodeCell
        ? {
            top: STANDARD_BORDER,
            bottom: STANDARD_BORDER,
            left: STANDARD_BORDER,
            right: STANDARD_BORDER,
          }
        : isDottedFillCell
          ? {
              top: NO_BORDER,
              left: NO_BORDER,
              right: NO_BORDER,
              bottom: DOTTED_BOTTOM_BORDER,
            }
          : isHeaderTable
            ? {
                top: NO_BORDER,
                left: NO_BORDER,
                right: NO_BORDER,
                bottom: NO_BORDER,
              }
            : undefined;

      cells.push(
        new TableCell({
          columnSpan: colSpan > 1 ? colSpan : undefined,
          rowSpan: rowSpan > 1 ? rowSpan : undefined,
          verticalAlign:
            isHeaderCell || isAnswerGrid || isOmrExamCodeCell
              ? VerticalAlign.CENTER
              : VerticalAlign.TOP,
          ...(cellBorders ? { borders: cellBorders } : {}),
          shading:
            bgHex && bgHex !== "FFFFFF"
              ? { type: ShadingType.CLEAR, fill: bgHex }
              : (isHeaderCell && !isHeaderTable) || (isAnswerGrid && rowIdx === 0)
                ? { type: ShadingType.CLEAR, fill: "F1F5F9" }
                : undefined,
          width: cellWidth,
          margins: isAnswerGrid
            ? { top: 40, bottom: 40, left: 30, right: 30 }
            : isHeaderTable && !isOmrExamCodeCell
              ? { top: 20, bottom: 20, left: 40, right: 40 }
              : { top: 60, bottom: 60, left: 80, right: 80 },
          children: cellBlocks,
        })
      );
    }

    if (cells.length > 0) {
      rows.push(
        new TableRow({
          tableHeader:
            inThead ||
            (!isHeaderTable &&
              !isAnswerGrid &&
              rowIdx === 0 &&
              cellElements.some((c) => c.tagName.toLowerCase() === "th")),
          cantSplit: true,
          children: cells,
        })
      );
    }
  }

  if (rows.length === 0) return null;

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    layout: isAnswerGrid || isOmrMatching ? TableLayoutType.FIXED : undefined,
    borders: isHeaderTable ? BORDERLESS_TABLE_BORDERS : STANDARD_TABLE_BORDERS,
    rows,
  });
}

function isBoxedContainer(el: HTMLElement): boolean {
  const cls = el.className || "";
  if (cls.includes("score-box") || cls.includes("comment-box")) return true;
  const border = (el.style?.border || "").toLowerCase();
  const borderWidth = (el.style?.borderWidth || "").toLowerCase();
  return (
    (border.includes("solid") || (borderWidth !== "" && borderWidth !== "0" && borderWidth !== "0px")) &&
    !el.querySelector("table")
  );
}

function convertNodeToDocxBlocks(
  node: Node,
  context: {
    alignment: (typeof AlignmentType)[keyof typeof AlignmentType];
    style?: InlineStyle;
  },
  pngMap: Map<string, ScratchPngResult>,
  codeFallbackMap: Map<string, string>,
  outBlocks: DocxBlock[],
  runtime: DocxRenderRuntime
): void {
  if (node.nodeType === Node.TEXT_NODE) {
    const raw = node.nodeValue || "";
    if (!raw.trim()) return;
    const align = hasOnlyScratchToken(raw) ? AlignmentType.LEFT : context.alignment;
    const p = buildParagraphFromInlineNodes(
      [node],
      { alignment: align, style: context.style },
      pngMap,
      codeFallbackMap,
      runtime
    );
    if (p) outBlocks.push(p);
    return;
  }

  if (node.nodeType !== Node.ELEMENT_NODE) return;
  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();

  if (tag === "style" || tag === "script" || tag === "meta" || tag === "title" || tag === "link") {
    return;
  }

  if (tag === "table") {
    const table = convertExamTableElement(el as HTMLTableElement, pngMap, codeFallbackMap, runtime);
    if (table) {
      outBlocks.push(table);
      outBlocks.push(new Paragraph({ spacing: { before: 0, after: 40, line: runtime.lineSpacingTwips }, children: [] }));
    }
    return;
  }

  if (tag === "hr") {
    outBlocks.push(
      new Paragraph({
        border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: "94A3B8" } },
        spacing: { before: 40, after: 40, line: runtime.lineSpacingTwips },
        children: [],
      })
    );
    return;
  }

  if (tag === "h1" || tag === "h2" || tag === "h3" || tag === "h4") {
    const headingSize =
      tag === "h1"
        ? runtime.baseFontSizeHalfPoints + 2
        : runtime.baseFontSizeHalfPoints;
    const p = buildParagraphFromInlineNodes(
      Array.from(el.childNodes),
      {
        alignment: getInlineTextAlignFromStyle(el, AlignmentType.CENTER),
        style: { ...(context.style || {}), bold: true, size: headingSize },
        spacingBefore: 80,
        spacingAfter: 40,
      },
      pngMap,
      codeFallbackMap,
      runtime
    );
    if (p) outBlocks.push(p);
    return;
  }

  if (tag === "ul" || tag === "ol") {
    const items = Array.from(el.children).filter((c) => c.tagName.toLowerCase() === "li");
    items.forEach((li, idx) => {
      const prefix = tag === "ol" ? `${idx + 1}. ` : "• ";
      const runs: DocxRun[] = [
        buildTextRun(prefix, { ...(context.style || {}), bold: tag === "ol" }, runtime),
      ];
      for (const child of Array.from(li.childNodes)) {
        collectInlineRuns(child, context.style || {}, pngMap, codeFallbackMap, runs, runtime);
      }
      outBlocks.push(
        new Paragraph({
          alignment: paragraphContainsImageRun(runs) ? AlignmentType.LEFT : AlignmentType.JUSTIFIED,
          indent: { left: convertMillimetersToTwip(6) },
          spacing: { before: 0, after: runtime.paragraphAfterTwips, line: runtime.lineSpacingTwips },
          children: runs,
        })
      );
    });
    return;
  }

  if (tag === "div" && isBoxedContainer(el)) {
    const innerBlocks: DocxBlock[] = [];
    const align = getInlineTextAlignFromStyle(el, AlignmentType.LEFT);
    for (const child of Array.from(el.childNodes)) {
      convertNodeToDocxBlocks(
        child,
        { alignment: align, style: context.style },
        pngMap,
        codeFallbackMap,
        innerBlocks,
        runtime
      );
    }
    if (innerBlocks.length === 0) {
      innerBlocks.push(new Paragraph({ spacing: { before: 0, after: 0 }, children: [] }));
    }
    outBlocks.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: STANDARD_TABLE_BORDERS,
        rows: [
          new TableRow({
            cantSplit: true,
            children: [
              new TableCell({
                margins: { top: 80, bottom: 80, left: 120, right: 120 },
                children: innerBlocks,
              }),
            ],
          }),
        ],
      })
    );
    outBlocks.push(new Paragraph({ spacing: { before: 0, after: 40, line: runtime.lineSpacingTwips }, children: [] }));
    return;
  }

  if (
    tag === "p" ||
    tag === "div" ||
    tag === "blockquote" ||
    tag === "section" ||
    tag === "article" ||
    tag === "header" ||
    tag === "main"
  ) {
    const isOmrTfItem = el.classList.contains("omr-tf-item");
    const localAlign = isOmrTfItem
      ? AlignmentType.LEFT
      : getInlineTextAlignFromStyle(el, context.alignment);
    const indentLeftTwips = isOmrTfItem
      ? DOCUMENT_FORMAT_SSOT.examFormats.omr.tfIndentTwips
      : undefined;

    const blockColorHex = !runtime.forceBlackForStudentExam
      ? parseColorHex(el.style?.color)
      : undefined;
    const blockWeightBold =
      !runtime.forceBlackForStudentExam &&
      (el.style?.fontWeight === "bold" ||
        parseInt(el.style?.fontWeight || "0", 10) >= 600);
    const localStyle: InlineStyle = {
      ...context.style,
      ...(blockWeightBold ? { bold: true } : {}),
      ...(blockColorHex && blockColorHex !== "000000" ? { color: blockColorHex } : {}),
    };

    const childList = Array.from(el.childNodes);
    const containsBlockChild = childList.some(
      (c) => c.nodeType === Node.ELEMENT_NODE && BLOCK_LEVEL_TAGS.has((c as HTMLElement).tagName.toLowerCase())
    );

    if (!containsBlockChild) {
      const p = buildParagraphFromInlineNodes(
        childList,
        {
          alignment: hasOnlyScratchToken(el.textContent || "") ? AlignmentType.LEFT : localAlign,
          style: localStyle,
          indentLeftTwips,
        },
        pngMap,
        codeFallbackMap,
        runtime
      );
      if (p) outBlocks.push(p);
      return;
    }

    let inlineBuffer: Node[] = [];
    const flushInlineBuffer = () => {
      if (inlineBuffer.length === 0) return;
      const p = buildParagraphFromInlineNodes(
        inlineBuffer,
        { alignment: localAlign, style: localStyle, indentLeftTwips },
        pngMap,
        codeFallbackMap,
        runtime
      );
      if (p) outBlocks.push(p);
      inlineBuffer = [];
    };

    for (const child of childList) {
      if (
        child.nodeType === Node.ELEMENT_NODE &&
        BLOCK_LEVEL_TAGS.has((child as HTMLElement).tagName.toLowerCase())
      ) {
        flushInlineBuffer();
        convertNodeToDocxBlocks(
          child,
          { alignment: localAlign, style: localStyle },
          pngMap,
          codeFallbackMap,
          outBlocks,
          runtime
        );
      } else {
        inlineBuffer.push(child);
      }
    }
    flushInlineBuffer();
    return;
  }

  const p = buildParagraphFromInlineNodes(
    [el],
    { alignment: context.alignment, style: context.style },
    pngMap,
    codeFallbackMap,
    runtime
  );
  if (p) outBlocks.push(p);
}

/**
 * Exports Exam / Answer Key HTML to native OOXML .docx (A4 Portrait).
 * Fully synchronized with DOCUMENT_FORMAT_SSOT & optional teacher VisualConfig overrides.
 */
export async function exportExamHtmlToDocxBlob(
  rawContent: string,
  fileName: string,
  splitMode: "full" | "exam" | "key" = "full",
  formatOptions?: DocxExamOptions
): Promise<Blob> {
  const { portrait, typography, scratch } = DOCUMENT_FORMAT_SSOT;
  const vc = formatOptions?.visualConfig;

  const forceBlackForStudentExam = splitMode === "exam";
  const fontSizePt = parseFontSizePt(vc?.fontSize, portrait.fontSizePt);
  const lineHeight = parseLineHeight(vc?.lineHeight, portrait.lineHeight);
  const runtime: DocxRenderRuntime = {
    fontName: extractWordFontName(vc?.fontFamily),
    baseFontSizeHalfPoints: ptToHalfPoints(fontSizePt),
    lineSpacingTwips: lineHeightToTwips(lineHeight),
    paragraphAfterTwips: portrait.paragraphAfterTwips,
    textColorHex: forceBlackForStudentExam
      ? "000000"
      : parseColorHex(vc?.primaryColor) || typography.textColorWord,
    forceBlackForStudentExam,
  };

  const marginTopMm = vc?.margins?.top !== undefined ? vc.margins.top * 10 : portrait.marginsMm.top;
  const marginRightMm = vc?.margins?.right !== undefined ? vc.margins.right * 10 : portrait.marginsMm.right;
  const marginBottomMm = vc?.margins?.bottom !== undefined ? vc.margins.bottom * 10 : portrait.marginsMm.bottom;
  const marginLeftMm = vc?.margins?.left !== undefined ? vc.margins.left * 10 : portrait.marginsMm.left;

  let contentToExport = rawContent || "";
  if (!formatOptions?.skipFormatTransform) {
    const keyHeadingRegex =
      /<(h[1-6]|p|div)\b[^>]*>(?:(?!<(?:div|p|table|tr|h[1-6])\b)[\s\S])*?HƯỚNG\s+DẪN\s+CHẤM(?:\s+VÀ\s+THANG\s+ĐIỂM)?(?:\s*\(MÃ\s+ĐỀ[^)]*\))?(?:(?!<(?:div|p|table|tr|h[1-6])\b)[\s\S])*?<\/\1>/i;
    const keyHeadingMatch = contentToExport.match(keyHeadingRegex);

    if (keyHeadingMatch && typeof keyHeadingMatch.index === "number") {
      if (splitMode === "exam") {
        contentToExport = contentToExport.substring(0, keyHeadingMatch.index);
      } else if (splitMode === "key") {
        const afterHeading = contentToExport
          .substring(keyHeadingMatch.index + keyHeadingMatch[0].length)
          .replace(
            /^\s*<(h[1-6]|p|div)\b[^>]*>(?:\s*<(?:b|strong|span|i|u)[^>]*>)*\s*(?:HƯỚNG\s+DẪN\s+CHẤM(?:\s+VÀ\s+THANG\s+ĐIỂM)?|VÀ\s+THANG\s+ĐIỂM)\s*(?:<\/(?:b|strong|span|i|u)>\s*)*<\/\1>/i,
            ""
          );
        contentToExport =
          `<h2 style="text-align: center; font-weight: bold;">HƯỚNG DẪN CHẤM VÀ THANG ĐIỂM</h2>` +
          afterHeading;
      }
    } else {
      const splitIndex = contentToExport.search(/HƯỚNG\s+DẪN\s+CHẤM/i);
      if (splitIndex !== -1) {
        if (splitMode === "exam") {
          contentToExport = contentToExport.substring(0, splitIndex);
        } else if (splitMode === "key") {
          const afterMarker = contentToExport
            .substring(splitIndex)
            .replace(
              /^HƯỚNG\s+DẪN\s+CHẤM(?:\s+VÀ\s+THANG\s+ĐIỂM)?(?:\s*\([^)]*\))?(?:\s*<\/[^>]+>)?/i,
              ""
            );
          contentToExport =
            `<h2 style="text-align: center; font-weight: bold;">HƯỚNG DẪN CHẤM VÀ THANG ĐIỂM</h2>` +
            afterMarker;
        }
      }
    }

    contentToExport = applyExamAnswerFormat(
      contentToExport,
      formatOptions?.examFormat || "direct",
      {
        ...formatOptions,
        hideLevelTags: forceBlackForStudentExam
          ? true
          : formatOptions?.hideLevelTags,
        highlightAnswersForReview: forceBlackForStudentExam
          ? false
          : Boolean(formatOptions?.highlightAnswersForReview),
      }
    );
  }

  // Extract all Scratch blocks & replace with tokens before HTML parsing
  const scratchEntries: Array<{ token: string; code: string }> = [];
  const registerScratchCode = (code: string) => {
    const token = `__SCRATCH_PNG_TOKEN_${scratchEntries.length}__`;
    scratchEntries.push({ token, code });
    return token;
  };

  let tokenizedContent = contentToExport.replace(SCRATCH_TAG_REGEX, (_m, code) =>
    registerScratchCode(code)
  );
  tokenizedContent = tokenizedContent.replace(LEGACY_SCRATCH_FENCE_REGEX, (_m, code) =>
    registerScratchCode(code)
  );

  const pngMap = new Map<string, ScratchPngResult>();
  const codeFallbackMap = new Map<string, string>();
  scratchEntries.forEach((e) => codeFallbackMap.set(e.token, e.code));

  if (scratchEntries.length > 0) {
    const rasterized = await Promise.all(
      scratchEntries.map(async (entry) => {
        try {
          const png = await scratchCodeToPngBuffer(
            entry.code,
            scratch.exportRasterScale,
            scratch.displayScale
          );
          return { token: entry.token, png };
        } catch (err) {
          console.error("Failed to rasterize Scratch block for .docx:", err);
          return { token: entry.token, png: null };
        }
      })
    );
    for (const item of rasterized) {
      if (item.png) {
        pngMap.set(item.token, item.png);
      }
    }
  }

  const normalizedHtml = sanitizeVietnameseHtml(
    normalizeExamHeaderDots(tokenizedContent, {
      grade: formatOptions?.grade,
      examType: formatOptions?.examType,
    })
  );

  const isHtmlContent =
    normalizedHtml.includes("<") &&
    /<(?:html|body|table|p|div|h[1-6]|tr)\b/i.test(normalizedHtml);

  const docChildren: DocxBlock[] = [];

  if (isHtmlContent && typeof DOMParser !== "undefined") {
    const parser = new DOMParser();
    const parsedDoc = parser.parseFromString(normalizedHtml, "text/html");
    if (forceBlackForStudentExam) {
      parsedDoc.body.querySelectorAll("[data-review-hint]").forEach((n) => n.remove());
      parsedDoc.body.querySelectorAll("[data-review-styled]").forEach((n) => {
        const styledEl = n as HTMLElement;
        styledEl.style.removeProperty("color");
        styledEl.style.removeProperty("font-weight");
        styledEl.removeAttribute("data-review-styled");
      });
      parsedDoc.body.querySelectorAll("span[data-review-highlight]").forEach((span) => {
        const parent = span.parentNode;
        if (!parent) return;
        while (span.firstChild) {
          parent.insertBefore(span.firstChild, span);
        }
        parent.removeChild(span);
      });
    }
    const rootNodes = Array.from(parsedDoc.body.childNodes);

    let topInlineBuffer: Node[] = [];
    const flushTopInline = () => {
      if (topInlineBuffer.length === 0) return;
      const p = buildParagraphFromInlineNodes(
        topInlineBuffer,
        { alignment: AlignmentType.JUSTIFIED },
        pngMap,
        codeFallbackMap,
        runtime
      );
      if (p) docChildren.push(p);
      topInlineBuffer = [];
    };

    for (const child of rootNodes) {
      if (
        child.nodeType === Node.ELEMENT_NODE &&
        BLOCK_LEVEL_TAGS.has((child as HTMLElement).tagName.toLowerCase())
      ) {
        flushTopInline();
        convertNodeToDocxBlocks(
          child,
          { alignment: AlignmentType.JUSTIFIED },
          pngMap,
          codeFallbackMap,
          docChildren,
          runtime
        );
      } else {
        topInlineBuffer.push(child);
      }
    }
    flushTopInline();
  } else {
    const lines = tokenizedContent.split("\n");
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) {
        docChildren.push(
          new Paragraph({ spacing: { before: 0, after: 0, line: runtime.lineSpacingTwips }, children: [] })
        );
        continue;
      }
      const runs: DocxRun[] = [];
      emitTextWithScratchTokens(line, {}, pngMap, codeFallbackMap, runs, runtime);
      docChildren.push(
        new Paragraph({
          alignment: paragraphContainsImageRun(runs) ? AlignmentType.LEFT : AlignmentType.JUSTIFIED,
          spacing: { before: 0, after: runtime.paragraphAfterTwips, line: runtime.lineSpacingTwips },
          children: runs,
        })
      );
    }
  }

  if (docChildren.length === 0) {
    docChildren.push(
      new Paragraph({
        spacing: { before: 0, after: 0, line: runtime.lineSpacingTwips },
        children: [buildTextRun(fileName || "Đề kiểm tra", {}, runtime)],
      })
    );
  }

  const doc = new Document({
    styles: {
      default: {
        document: {
          run: {
            font: runtime.fontName,
            size: runtime.baseFontSizeHalfPoints,
            color: runtime.textColorHex,
          },
          paragraph: {
            spacing: {
              before: 0,
              after: runtime.paragraphAfterTwips,
              line: runtime.lineSpacingTwips,
            },
          },
        },
      },
    },
    sections: [
      {
        properties: {
          page: {
            size: {
              width: convertMillimetersToTwip(portrait.widthMm),
              height: convertMillimetersToTwip(portrait.heightMm),
            },
            margin: {
              top: convertMillimetersToTwip(marginTopMm),
              right: convertMillimetersToTwip(marginRightMm),
              bottom: convertMillimetersToTwip(marginBottomMm),
              left: convertMillimetersToTwip(marginLeftMm),
            },
          },
        },
        children: docChildren,
      },
    ],
  });

  return Packer.toBlob(doc);
}

/**
 * Converts a Matrix or Specs HTML <table> to a fixed-layout OOXML Table with:
 * - Exact columnWidths summing to printable A4 Landscape width (262mm = 14854 twips)
 * - 0.5pt single black borders, 2pt 3pt cell padding
 * - cantSplit on every row and tableHeader (w:tblHeader) on all header rows
 * - Centered H/V headers & narrow numeric/code cells; Justified + Top-aligned body text cells
 */
function convertLandscapeTableElement(
  tableEl: HTMLTableElement,
  runtime: DocxRenderRuntime
): Table | null {
  const { landscape } = DOCUMENT_FORMAT_SSOT;
  const printableWidthTwips = convertMillimetersToTwip(landscape.printableWidthMm);
  const emptyPngMap = new Map<string, ScratchPngResult>();
  const emptyCodeMap = new Map<string, string>();

  const rowElements = Array.from(tableEl.querySelectorAll("tr")).filter(
    (tr) => tr.closest("table") === tableEl
  );
  if (rowElements.length === 0) return null;

  // Read percentage widths from normalized <colgroup>
  const colEls = Array.from(tableEl.querySelectorAll("colgroup col")).filter(
    (c) => c.closest("table") === tableEl
  );
  let colPercents: number[] = colEls
    .map((c) => {
      const m = ((c as HTMLElement).style?.width || c.getAttribute("style") || "").match(/([\d.]+)%/);
      return m ? parseFloat(m[1]) : 0;
    })
    .filter((v) => v > 0);

  if (colPercents.length === 0) {
    const firstRowSpan = Array.from(rowElements[0].children).reduce(
      (sum, el) => sum + (parseInt(el.getAttribute("colspan") || "1", 10) || 1),
      0
    );
    const totalCols = Math.max(1, firstRowSpan);
    colPercents = Array(totalCols).fill(100 / totalCols);
  }

  // Normalize percentages so they sum strictly to 100%, then compute exact twips
  const pctSum = colPercents.reduce((a, b) => a + b, 0) || 100;
  const columnWidths = colPercents.map((p) =>
    Math.max(120, Math.round((p / pctSum) * printableWidthTwips))
  );
  const widthDiff = printableWidthTwips - columnWidths.reduce((a, b) => a + b, 0);
  if (columnWidths.length > 0 && widthDiff !== 0) {
    columnWidths[columnWidths.length - 1] = Math.max(
      120,
      columnWidths[columnWidths.length - 1] + widthDiff
    );
  }

  // Determine how many contiguous header rows belong to the repeating table header
  let headerRowCount = 0;
  for (let i = 0; i < rowElements.length; i++) {
    const tr = rowElements[i];
    const inThead = tr.closest("thead") !== null;
    const directCells = Array.from(tr.children).filter(
      (c) => c.tagName.toLowerCase() === "td" || c.tagName.toLowerCase() === "th"
    );
    const allTh = directCells.length > 0 && directCells.every((c) => c.tagName.toLowerCase() === "th");
    if (inThead || allTh) {
      headerRowCount = i + 1;
    } else {
      break;
    }
  }

  // Build an exact 2D placement grid so vertical merges (rowSpan) emit explicit
  // VerticalMergeType.RESTART and VerticalMergeType.CONTINUE cells with exact DXA widths
  // at the exact column coordinates on every row — preventing broken vertical borders
  // and eliminating cell-level tcBorders conflicts (double/broken lines).
  interface PlacedLandscapeCell {
    colStart: number;
    colSpan: number;
    cellWidthTwips: number;
    isContinue: boolean;
    verticalMerge?: (typeof VerticalMergeType)[keyof typeof VerticalMergeType];
    cellEl?: HTMLElement;
    isHeaderRow: boolean;
    shadingFill?: string;
    cellMargins: { top: number; bottom: number; left: number; right: number };
  }

  const totalCols = columnWidths.length;
  const gridSlots: Array<Array<PlacedLandscapeCell | "spanned" | null>> = Array.from(
    { length: rowElements.length },
    () => Array(totalCols).fill(null)
  );

  const firstFooterRowIdx = rowElements.findIndex((tr, idx) => {
    if (idx < headerRowCount) return false;
    const txt = (tr.textContent || "").replace(/\u00a0/g, " ").toLowerCase();
    return (
      tr.closest("tfoot") !== null ||
      txt.includes("tổng số câu") ||
      txt.includes("tổng điểm") ||
      txt.includes("tỉ lệ %") ||
      txt.includes("tỷ lệ %") ||
      txt.includes("tổng cộng")
    );
  });
  const bodyEndRowIdx = firstFooterRowIdx !== -1 ? firstFooterRowIdx : rowElements.length;

  for (let rowIdx = 0; rowIdx < rowElements.length; rowIdx++) {
    const tr = rowElements[rowIdx];
    const isHeaderRow = rowIdx < headerRowCount || tr.closest("thead") !== null;
    const isFooterRow = firstFooterRowIdx !== -1 && rowIdx >= firstFooterRowIdx;
    const cellElements = Array.from(tr.children).filter(
      (c) => c.tagName.toLowerCase() === "td" || c.tagName.toLowerCase() === "th"
    ) as HTMLElement[];

    let colCursor = 0;

    for (const cellEl of cellElements) {
      while (colCursor < totalCols && gridSlots[rowIdx][colCursor] !== null) {
        colCursor++;
      }
      if (colCursor >= totalCols) break;

      const rawColSpan = Math.max(1, parseInt(cellEl.getAttribute("colspan") || "1", 10) || 1);
      const colSpan = Math.min(rawColSpan, totalCols - colCursor);
      const rawRowSpan = Math.max(1, parseInt(cellEl.getAttribute("rowspan") || "1", 10) || 1);
      const maxSpanLimit =
        !isHeaderRow && !isFooterRow
          ? bodyEndRowIdx - rowIdx
          : rowElements.length - rowIdx;
      const rowSpan = Math.max(1, Math.min(rawRowSpan, maxSpanLimit));

      let cellWidthTwips = 0;
      for (let c = colCursor; c < colCursor + colSpan; c++) {
        cellWidthTwips += columnWidths[c];
      }
      if (cellWidthTwips <= 0) {
        cellWidthTwips = Math.round(printableWidthTwips / Math.max(1, totalCols));
      }

      const isNowrapCell = cellEl.getAttribute("data-nowrap") === "true";
      const bgHex = parseColorHex(cellEl.style?.backgroundColor);
      const shadingFill = bgHex && bgHex !== "FFFFFF" ? bgHex : undefined;
      const cellMargins = isNowrapCell
        ? {
            top: landscape.cellMarginsTwips.top,
            bottom: landscape.cellMarginsTwips.bottom,
            left: 25,
            right: 25,
          }
        : landscape.cellMarginsTwips;

      gridSlots[rowIdx][colCursor] = {
        colStart: colCursor,
        colSpan,
        cellWidthTwips,
        isContinue: false,
        verticalMerge: rowSpan > 1 ? VerticalMergeType.RESTART : undefined,
        cellEl,
        isHeaderRow,
        shadingFill,
        cellMargins,
      };
      for (let c = colCursor + 1; c < colCursor + colSpan; c++) {
        gridSlots[rowIdx][c] = "spanned";
      }

      // Place explicit vMerge="continue" anchor cells in every spanned row below
      for (let r = rowIdx + 1; r < rowIdx + rowSpan; r++) {
        const contHeaderRow = r < headerRowCount || rowElements[r].closest("thead") !== null;
        gridSlots[r][colCursor] = {
          colStart: colCursor,
          colSpan,
          cellWidthTwips,
          isContinue: true,
          verticalMerge: VerticalMergeType.CONTINUE,
          isHeaderRow: contHeaderRow,
          shadingFill,
          cellMargins,
        };
        for (let c = colCursor + 1; c < colCursor + colSpan; c++) {
          gridSlots[r][c] = "spanned";
        }
      }

      colCursor += colSpan;
    }
  }

  const docxRows: TableRow[] = [];

  for (let rowIdx = 0; rowIdx < rowElements.length; rowIdx++) {
    const tr = rowElements[rowIdx];
    const isHeaderRow = rowIdx < headerRowCount || tr.closest("thead") !== null;
    const docxCells: TableCell[] = [];

    for (let colIdx = 0; colIdx < totalCols; colIdx++) {
      const slot = gridSlots[rowIdx][colIdx];
      if (slot === "spanned") continue;

      if (slot === null) {
        // Fill any missing trailing column cleanly so every row spans 100% of tblGrid
        docxCells.push(
          new TableCell({
            width: { size: columnWidths[colIdx], type: WidthType.DXA },
            verticalAlign: VerticalAlign.CENTER,
            margins: landscape.cellMarginsTwips,
            children: [
              new Paragraph({
                spacing: { before: 0, after: 0, line: runtime.lineSpacingTwips },
                children: [],
              }),
            ],
          })
        );
        continue;
      }

      if (slot.isContinue || !slot.cellEl) {
        // Explicit vMerge="continue" cell with exact width & columnSpan, inheriting table-level borders
        docxCells.push(
          new TableCell({
            columnSpan: slot.colSpan > 1 ? slot.colSpan : undefined,
            verticalMerge: VerticalMergeType.CONTINUE,
            width: { size: slot.cellWidthTwips, type: WidthType.DXA },
            verticalAlign: VerticalAlign.CENTER,
            shading: slot.shadingFill
              ? { type: ShadingType.CLEAR, fill: slot.shadingFill }
              : undefined,
            margins: slot.cellMargins,
            children: [
              new Paragraph({
                spacing: { before: 0, after: 0, line: runtime.lineSpacingTwips },
                children: [],
              }),
            ],
          })
        );
        continue;
      }

      const cellEl = slot.cellEl;
      const tag = cellEl.tagName.toLowerCase();
      const isHeaderCell = slot.isHeaderRow || tag === "th";
      const isNowrapCell = cellEl.getAttribute("data-nowrap") === "true";
      const rawText = (cellEl.textContent || "").replace(/\u00a0/g, " ").trim();
      const isNumericOrCodeCell =
        isNowrapCell ||
        (!isHeaderCell &&
          rawText.length > 0 &&
          rawText.length <= 16 &&
          (/^(?:C|Câu\s*)\d+\*?/i.test(rawText) || /^\d+(?:\.\d+)?%?$/.test(rawText)));

      const explicitAlign = (cellEl.style?.textAlign || cellEl.getAttribute("align") || "").toLowerCase().trim();
      let cellAlign: (typeof AlignmentType)[keyof typeof AlignmentType];
      if (isHeaderCell) {
        cellAlign = AlignmentType.CENTER;
      } else if (explicitAlign === "right") {
        cellAlign = AlignmentType.RIGHT;
      } else if (explicitAlign === "center" || isNumericOrCodeCell) {
        cellAlign = AlignmentType.CENTER;
      } else {
        cellAlign = AlignmentType.JUSTIFIED;
      }

      const verticalAlign =
        isHeaderCell || isNumericOrCodeCell || explicitAlign === "right" || explicitAlign === "center"
          ? VerticalAlign.CENTER
          : VerticalAlign.TOP;

      const cellBlocks: DocxBlock[] = [];
      const hasBlockChild = Array.from(cellEl.children).some((c) =>
        BLOCK_LEVEL_TAGS.has(c.tagName.toLowerCase())
      );
      const cellInlineStyle: InlineStyle = {
        bold: isHeaderCell ? true : undefined,
        size: runtime.baseFontSizeHalfPoints,
      };

      if (hasBlockChild) {
        for (const child of Array.from(cellEl.childNodes)) {
          convertNodeToDocxBlocks(
            child,
            { alignment: cellAlign, style: cellInlineStyle },
            emptyPngMap,
            emptyCodeMap,
            cellBlocks,
            runtime
          );
        }
      } else {
        const p = buildParagraphFromInlineNodes(
          Array.from(cellEl.childNodes),
          {
            alignment: cellAlign,
            style: cellInlineStyle,
            spacingBefore: 0,
            spacingAfter: 0,
          },
          emptyPngMap,
          emptyCodeMap,
          runtime
        );
        if (p) cellBlocks.push(p);
      }

      if (cellBlocks.length === 0) {
        cellBlocks.push(
          new Paragraph({
            alignment: cellAlign,
            spacing: { before: 0, after: 0, line: runtime.lineSpacingTwips },
            children: [buildTextRun("", cellInlineStyle, runtime)],
          })
        );
      }

      // Note: Do NOT pass per-cell `borders` here — table-level STANDARD_TABLE_BORDERS
      // renders a single unified 0.5pt black grid without double lines or vMerge artifacts.
      docxCells.push(
        new TableCell({
          columnSpan: slot.colSpan > 1 ? slot.colSpan : undefined,
          verticalMerge: slot.verticalMerge,
          width: { size: slot.cellWidthTwips, type: WidthType.DXA },
          verticalAlign,
          shading: slot.shadingFill
            ? { type: ShadingType.CLEAR, fill: slot.shadingFill }
            : undefined,
          margins: slot.cellMargins,
          children: cellBlocks,
        })
      );
    }

    if (docxCells.length > 0) {
      docxRows.push(
        new TableRow({
          tableHeader: isHeaderRow,
          cantSplit: true,
          children: docxCells,
        })
      );
    }
  }

  if (docxRows.length === 0) return null;

  return new Table({
    width: { size: printableWidthTwips, type: WidthType.DXA },
    columnWidths,
    layout: TableLayoutType.FIXED,
    borders: STANDARD_TABLE_BORDERS,
    rows: docxRows,
  });
}

/**
 * Exports Matrix or Specification HTML to native OOXML .docx (A4 Landscape: 297mm × 210mm).
 * Strictly enforces DOCUMENT_FORMAT_SSOT:
 * - Margins: Top 20mm, Right 15mm, Bottom 20mm, Left 20mm
 * - Font: Times New Roman, 9.5pt uniform, line-height 1.0, 0pt after, #000000
 * - Fixed table layout with dynamic column widths summing to 100%, 0.5pt borders, 2pt 3pt cell padding
 * - Native w:cantSplit on all rows and w:tblHeader on repeating table header rows
 */
export async function exportLandscapeHtmlToDocxBlob(
  rawContent: string,
  fileName: string,
  kind: "matrix" | "specs"
): Promise<Blob> {
  const { landscape, typography } = DOCUMENT_FORMAT_SSOT;
  const runtime: DocxRenderRuntime = {
    fontName: typography.fontNameWord,
    baseFontSizeHalfPoints: landscape.fontSizeHalfPoints, // 9.5pt = 19 half-points
    lineSpacingTwips: landscape.lineSpacingTwips, // 240 = 1.0
    paragraphAfterTwips: landscape.paragraphAfterTwips, // 0pt
    textColorHex: typography.textColorWord,
  };

  const normalizedHtml = sanitizeVietnameseHtml(
    normalizeLandscapeTableHtml(rawContent || "", kind)
  );
  const emptyPngMap = new Map<string, ScratchPngResult>();
  const emptyCodeMap = new Map<string, string>();
  const docChildren: DocxBlock[] = [];

  if (typeof DOMParser !== "undefined") {
    const parser = new DOMParser();
    const parsedDoc = parser.parseFromString(normalizedHtml, "text/html");
    const rootNodes = Array.from(parsedDoc.body.childNodes);

    const walkLandscapeNodes = (nodes: Node[]) => {
      let inlineBuffer: Node[] = [];
      const flushInline = () => {
        if (inlineBuffer.length === 0) return;
        const p = buildParagraphFromInlineNodes(
          inlineBuffer,
          { alignment: AlignmentType.JUSTIFIED },
          emptyPngMap,
          emptyCodeMap,
          runtime
        );
        if (p) docChildren.push(p);
        inlineBuffer = [];
      };

      for (const child of nodes) {
        if (child.nodeType === Node.ELEMENT_NODE) {
          const el = child as HTMLElement;
          const tag = el.tagName.toLowerCase();
          if (tag === "style" || tag === "script" || tag === "meta" || tag === "title" || tag === "link") {
            continue;
          }
          if (tag === "table") {
            flushInline();
            const tbl = convertLandscapeTableElement(el as HTMLTableElement, runtime);
            if (tbl) {
              docChildren.push(tbl);
              docChildren.push(
                new Paragraph({ spacing: { before: 0, after: 40, line: runtime.lineSpacingTwips }, children: [] })
              );
            }
            continue;
          }
          if (tag === "div" && el.querySelector("table")) {
            flushInline();
            walkLandscapeNodes(Array.from(el.childNodes));
            continue;
          }
          if (BLOCK_LEVEL_TAGS.has(tag)) {
            flushInline();
            convertNodeToDocxBlocks(
              el,
              { alignment: AlignmentType.JUSTIFIED },
              emptyPngMap,
              emptyCodeMap,
              docChildren,
              runtime
            );
            continue;
          }
        }
        inlineBuffer.push(child);
      }
      flushInline();
    };

    walkLandscapeNodes(rootNodes);
  }

  if (docChildren.length === 0) {
    docChildren.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 0, after: 0, line: runtime.lineSpacingTwips },
        children: [buildTextRun(fileName || (kind === "matrix" ? "MA TRẬN ĐỀ KIỂM TRA" : "BẢNG ĐẶC TẢ ĐỀ KIỂM TRA"), { bold: true }, runtime)],
      })
    );
  }

  const doc = new Document({
    styles: {
      default: {
        document: {
          run: {
            font: runtime.fontName,
            size: runtime.baseFontSizeHalfPoints,
            color: runtime.textColorHex,
          },
          paragraph: {
            spacing: {
              before: 0,
              after: runtime.paragraphAfterTwips,
              line: runtime.lineSpacingTwips,
            },
          },
        },
      },
    },
    sections: [
      {
        properties: {
          page: {
            // Note: `docx` swaps width/height when orientation is LANDSCAPE, so pass portrait dims (210mm x 297mm)
            // to emit valid OOXML <w:pgSz w:w="16837" w:h="11905" w:orient="landscape"/> (297mm x 210mm).
            size: {
              width: convertMillimetersToTwip(landscape.heightMm),
              height: convertMillimetersToTwip(landscape.widthMm),
              orientation: PageOrientation.LANDSCAPE,
            },
            margin: {
              top: convertMillimetersToTwip(landscape.marginsMm.top),
              right: convertMillimetersToTwip(landscape.marginsMm.right),
              bottom: convertMillimetersToTwip(landscape.marginsMm.bottom),
              left: convertMillimetersToTwip(landscape.marginsMm.left),
            },
          },
        },
        children: docChildren,
      },
    ],
  });

  return Packer.toBlob(doc);
}
