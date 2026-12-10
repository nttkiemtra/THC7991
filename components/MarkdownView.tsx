
import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { VisualConfig } from '../types';
import ScratchBlockRenderer from './ScratchBlockRenderer';
import {
  LEGACY_SCRATCH_FENCE_REGEX,
  SCRATCH_TAG_REGEX,
} from '../utils/scratchblocksHelper';
import {
  formatActiveQuestionSummary,
  getMatrixColWidths,
  getSpecsColWidths,
  inferQuestionTypeFromLabel,
  QUESTION_TYPE_META,
  type QuestionTypeKey,
} from '../utils/questionTypeUtils';
import { DOCUMENT_FORMAT_SSOT } from '../utils/documentFormatConfig';
import {
  formatExamTitleHeading,
  getSchoolLevelPrefix,
} from '../utils/textSanitizer';

export function parsePlainScratchToHtml(scratchCode: string): string {
  const lines = scratchCode.split('\n');
  let html = '';
  const stack: { indent: number; category: string }[] = [];

  const getCategory = (line: string): string => {
    const lower = line.toLowerCase();
    if (lower.includes('di chuyển') || lower.includes('xoay') || lower.includes('đi tới') || lower.includes('tọa độ') || lower.includes('hướng')) {
      return 'sc-motion';
    }
    if (lower.includes('nói') || lower.includes('nghĩ') || lower.includes('trang phục') || lower.includes('kích thước') || lower.includes('hiện') || lower.includes('ẩn')) {
      return 'sc-looks';
    }
    if (lower.includes('âm thanh') || lower.includes('tiếng') || lower.includes('phát nốt')) {
      return 'sc-sound';
    }
    if (lower.includes('khi nhận') || lower.includes('phát tin') || lower.includes('khi bấm vào') || lower.includes('khi click') || lower.includes('khi nhấn')) {
      return 'sc-events';
    }
    if (lower.includes('đặt') || lower.includes('thành') || lower.includes('thay đổi') || lower.includes('biến')) {
      return 'sc-variables';
    }
    if (lower.includes('chạm') || lower.includes('khoảng cách') || lower.includes('hỏi') || lower.includes('chuột')) {
      return 'sc-sensing';
    }
    if (lower.includes('+') || lower.includes('-') || lower.includes('*') || lower.includes('/') || lower.includes('>') || lower.includes('<') || lower.includes('=') || lower.includes('và') || lower.includes('hoặc') || lower.includes('không')) {
      return 'sc-operators';
    }
    return 'sc-control';
  };

  const parseInputs = (text: string): string => {
    let result = text;
    // Replace <condition> with hex-shape
    result = result.replace(/<([^>]+)>/g, '<span class="scratch-hex">$1</span>');
    // Replace [dropdown] with dropdown-shape
    result = result.replace(/\[([^\]]+)\]/g, '<span class="scratch-dropdown">$1</span>');
    // Replace (input) with input-shape
    result = result.replace(/\(([^)]+)\)/g, '<span class="scratch-input">$1</span>');
    return result;
  };

  lines.forEach((line) => {
    const trimmed = line.trim();
    if (!trimmed) return;

    // Calculate current line indent
    const lineIndent = line.length - line.trimStart().length;

    // Pop any open blocks that have greater or equal indentation
    while (stack.length > 0 && stack[stack.length - 1].indent >= lineIndent && !trimmed.toLowerCase().startsWith('nếu không thì') && !trimmed.toLowerCase().startsWith('else')) {
      stack.pop();
      html += '</div><div class="scratch-c-footer"></div></div>';
    }

    const lower = trimmed.toLowerCase();

    // Check for explicit end markers
    if (lower.startsWith('hết lặp') || lower.startsWith('hết nếu') || lower.startsWith('end') || lower.startsWith('đóng') || lower.startsWith('hết')) {
      if (stack.length > 0) {
        stack.pop();
        html += '</div><div class="scratch-c-footer"></div></div>';
      }
      return;
    }

    // Check for else
    if (lower.startsWith('nếu không thì') || lower.startsWith('else')) {
      const parentCat = stack.length > 0 ? stack[stack.length - 1].category : 'sc-control';
      html += `</div><div class="scratch-c-else ${parentCat}">nếu không thì</div><div class="scratch-c-body ${parentCat}">`;
      return;
    }

    // Check for C-block (Control blocks like Repeat, If)
    const isCBlock = lower.startsWith('lặp lại') || lower.startsWith('nếu') || lower.startsWith('repeat') || lower.startsWith('if');
    const category = getCategory(trimmed);
    const parsedText = parseInputs(trimmed);

    if (isCBlock) {
      html += `<div class="scratch-c-block ${category}"><div class="scratch-c-header">${parsedText}</div><div class="scratch-c-body ${category}">`;
      stack.push({ indent: lineIndent, category });
    } else {
      html += `<span class="scratch-block ${category}">${parsedText}</span>`;
    }
  });

  // Close any unclosed blocks
  while (stack.length > 0) {
    stack.pop();
    html += '</div><div class="scratch-c-footer"></div></div>';
  }

  return `<div class="scratch-canvas">${html}</div>`;
}

export function injectScratchInlineStyles(html: string): string {
  const colors: Record<string, { bg: string, brd: string }> = {
    'sc-motion': { bg: '#4C97FF', brd: '#3373CC' },
    'sc-looks': { bg: '#9966FF', brd: '#774DCB' },
    'sc-sound': { bg: '#CF63CF', brd: '#BD43BD' },
    'sc-events': { bg: '#FFBF00', brd: '#CC9900' },
    'sc-control': { bg: '#FFAB19', brd: '#CF8B17' },
    'sc-sensing': { bg: '#5CB1D6', brd: '#2E8EB8' },
    'sc-operators': { bg: '#59C059', brd: '#389438' },
    'sc-variables': { bg: '#FF8C1A', brd: '#DB6E00' },
    'sc-myblocks': { bg: '#FF6680', brd: '#D94D63' }
  };

  const tagRegex = /<([a-z1-6]+)\s+([^>]*?)class=(['"])(.*?)\3([^>]*?)>/gi;

  return html.replace(tagRegex, (match, tagName, before, quote, classStr, after) => {
    const classes = classStr.split(/\s+/);
    
    // Determine category color
    let bg = '#cccccc';
    let brd = '#aaaaaa';
    for (const cls of classes) {
      if (colors[cls]) {
        bg = colors[cls].bg;
        brd = colors[cls].brd;
        break;
      }
    }

    let addedStyles = '';

    if (classes.includes('scratch-canvas')) {
      addedStyles += `background-color: #f9f9f9; border: 2px solid #d0d0d0; border-radius: 8px; padding: 15px; margin: 10px 0; display: block; font-family: Arial, Helvetica, sans-serif; min-width: 300px; text-align: left;`;
    }
    if (classes.includes('scratch-block')) {
      addedStyles += `display: inline-flex; align-items: center; gap: 4px; padding: 5px 10px; margin: 3px; border-radius: 4px; border: 2px solid ${brd}; background-color: ${bg}; color: #ffffff; font-weight: bold; font-family: Arial, Helvetica, sans-serif; font-size: 11px; white-space: nowrap;`;
    }
    if (classes.includes('scratch-c-block')) {
      addedStyles += `display: block; margin: 4px 0; font-family: Arial, Helvetica, sans-serif; font-size: 11px; font-weight: bold; text-align: left;`;
    }
    if (classes.includes('scratch-c-header')) {
      addedStyles += `background-color: ${bg}; border: 2px solid ${brd}; border-bottom: none; padding: 5px 10px; border-top-left-radius: 4px; border-top-right-radius: 4px; border-bottom-right-radius: 4px; display: inline-flex; align-items: center; gap: 4px; min-height: 26px; color: #ffffff;`;
    }
    if (classes.includes('scratch-c-body')) {
      addedStyles += `border-left: 14px solid ${bg}; padding-left: 10px; min-height: 18px; display: block; margin-top: -2px; margin-bottom: -2px;`;
    }
    if (classes.includes('scratch-c-else')) {
      addedStyles += `background-color: ${bg}; border: 2px solid ${brd}; padding: 5px 10px; margin-top: -2px; margin-bottom: -2px; display: inline-flex; align-items: center; border-top-right-radius: 4px; border-bottom-right-radius: 4px; color: #ffffff; min-width: 80px;`;
    }
    if (classes.includes('scratch-c-footer')) {
      addedStyles += `background-color: ${bg}; border: 2px solid ${brd}; border-top: none; height: 12px; width: 45px; border-bottom-left-radius: 4px; border-bottom-right-radius: 4px; display: block; margin-top: -2px;`;
    }
    if (classes.includes('scratch-input')) {
      addedStyles += `background-color: #ffffff; color: #000000; border-radius: 10px; padding: 1px 6px; min-width: 15px; text-align: center; border: 1px solid rgba(0,0,0,0.15); font-weight: bold; font-size: 10px; display: inline-block;`;
    }
    if (classes.includes('scratch-dropdown')) {
      addedStyles += `background-color: rgba(0,0,0,0.15); color: #ffffff; border-radius: 10px; padding: 1px 6px; display: inline-block; font-size: 10px; font-weight: bold;`;
    }
    if (classes.includes('scratch-hex')) {
      addedStyles += `background-color: rgba(0,0,0,0.2); color: #ffffff; padding: 1px 6px; border-radius: 4px; display: inline-block; font-size: 10px; font-weight: bold;`;
    }
    if (classes.includes('scratch-variable')) {
      addedStyles += `background-color: #ff8c1a; border: 1px solid rgba(0,0,0,0.15); border-radius: 10px; padding: 1px 6px; display: inline-block; font-size: 10px; font-weight: bold;`;
    }

    if (!addedStyles) {
      return match;
    }

    // Now merge with any existing style attribute
    const rest = (before + ' ' + after).trim();
    const styleMatch = rest.match(/style=(['"])(.*?)\1/i);
    if (styleMatch) {
      const existingStyle = styleMatch[2];
      const mergedStyle = `${existingStyle}${existingStyle.endsWith(';') ? '' : ';'} ${addedStyles}`;
      const newRest = rest.replace(/style=(['"])(.*?)\1/gi, `style=$1${mergedStyle}$1`);
      return `<${tagName} ${newRest} class=${quote}${classStr}${quote}>`;
    } else {
      return `<${tagName} style="${addedStyles}" ${rest} class=${quote}${classStr}${quote}>`;
    }
  });
}

export function normalizeExamHeaderDots(
  content: string,
  options?: { grade?: string; examType?: string }
): string {
  if (!content || typeof document === "undefined") return content;
  if (!content.includes("header-table") || !/\.{3,}/.test(content)) return content;

  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(content, "text/html");
    const headerTable = doc.querySelector("table.header-table");
    if (!headerTable) return content;

    const firstRow = headerTable.querySelector("tr");
    const cells = firstRow ? Array.from(firstRow.children) : [];
    if (cells.length >= 2) {
      const leftTd = cells[0] as HTMLElement;
      const rightTd = cells[1] as HTMLElement;
      const leftText = leftTd.textContent || "";

      if (/\.{3,}/.test(leftText)) {
        const existingSchoolMatch = leftText.match(
          /TRƯỜNG\s+(?:TIỂU\s+HỌC|THCS|THPT)/i
        );
        const schoolPrefix = options?.grade
          ? getSchoolLevelPrefix(options.grade)
          : existingSchoolMatch
            ? existingSchoolMatch[0].replace(/\s+/g, " ").toUpperCase()
            : "TRƯỜNG THCS";

        leftTd.innerHTML = `
          <table border="0" cellpadding="0" cellspacing="0" class="header-fill-table" style="width:100%; border:none !important; border-collapse:collapse;">
            <tr>
              <td style="border:none !important; width:1%; white-space:nowrap; font-weight:bold; padding:2px 6px 2px 0; text-align:left !important;">${schoolPrefix}</td>
              <td class="header-dotted-cell" style="border:none !important; border-bottom:1pt dotted #000 !important; padding:2px 0; text-align:left !important;">&nbsp;</td>
            </tr>
            <tr>
              <td style="border:none !important; width:1%; white-space:nowrap; padding:2px 6px 2px 0; text-align:left !important;">Lớp:</td>
              <td class="header-dotted-cell" style="border:none !important; border-bottom:1pt dotted #000 !important; padding:2px 0; text-align:left !important;">&nbsp;</td>
            </tr>
            <tr>
              <td style="border:none !important; width:1%; white-space:nowrap; padding:2px 6px 2px 0; text-align:left !important;">Họ và tên:</td>
              <td class="header-dotted-cell" style="border:none !important; border-bottom:1pt dotted #000 !important; padding:2px 0; text-align:left !important;">&nbsp;</td>
            </tr>
          </table>`;
        leftTd.setAttribute("style", "width:45%; border:none !important; padding:2px 10px 2px 0; vertical-align:top;");
      }

      if (/\.{3,}/.test(rightTd.innerHTML)) {
        const fallbackTitle = options?.examType
          ? formatExamTitleHeading(options.examType)
          : "BÀI KIỂM TRA ĐỊNH KỲ";
        rightTd.innerHTML = rightTd.innerHTML
          .replace(/BÀI KIỂM TRA\s*\.{3,}/gi, fallbackTitle)
          .replace(/\.{4,}/g, "");
      }
      rightTd.setAttribute("style", "width:55%; border:none !important; padding:2px 0 2px 10px; vertical-align:top; text-align:center !important;");

      const headStyles = Array.from(doc.head?.querySelectorAll("style") || [])
        .map((s) => s.outerHTML)
        .join("\n");
      return `${headStyles}${doc.body.innerHTML}`;
    }
  } catch {
    // fallback if parsing fails
  }
  return content;
}

export interface ExtractedScratchItem {
  idx: number;
  code: string;
  inline: boolean;
}

function isLikelyInlineScratchContext(prefixHtml: string): boolean {
  const tail = prefixHtml
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .trimEnd();
  if (!tail) return false;
  // Option prefixes like "A.", "B.", "C.", "D." or "a)", "b)"
  if (/(?:^|\s)[A-Da-d1-4][\.\)]\s*$/.test(tail)) return true;
  // Trailing colon/label on same line inside table cell or paragraph
  if (/[A-Za-zÀ-ỹ0-9:]$/.test(tail) && !/\n\s*$/.test(prefixHtml.slice(-20))) {
    const lastLine = tail.split(/\n/).pop() || "";
    return lastLine.length > 0 && lastLine.length <= 24;
  }
  return false;
}

export function extractScratchBlocksForPreview(content: string): {
  html: string;
  items: ExtractedScratchItem[];
} {
  if (!content) return { html: content, items: [] };
  const items: ExtractedScratchItem[] = [];

  const replaceWithMount = (rawCode: string, offset: number, fullStr: string) => {
    const idx = items.length;
    const prefix = fullStr.slice(Math.max(0, offset - 120), offset);
    const inline = isLikelyInlineScratchContext(prefix);
    items.push({ idx, code: rawCode, inline });
    return `<span class="scratch-block-mount" data-scratch-idx="${idx}" data-inline="${inline ? "true" : "false"}"></span>`;
  };

  let result = content.replace(SCRATCH_TAG_REGEX, (_match, code, offset, full) =>
    replaceWithMount(code, offset, full)
  );

  result = result.replace(LEGACY_SCRATCH_FENCE_REGEX, (_match, code, offset, full) =>
    replaceWithMount(code, offset, full)
  );

  // Support legacy SCRATCH CAPTURE blocks if present
  const scratchCaptureRegex = /SCRATCH CAPTURE:\s*\n?([\s\S]*?)(?=(?:\n\s*\n|\n[A-Z\d\s]{3,}:|$))/gi;
  result = result.replace(scratchCaptureRegex, (_match, code, offset, full) =>
    replaceWithMount(code, offset, full)
  );

  return { html: result, items };
}

export function preprocessScratchMarkdown(content: string): string {
  if (!content) return content;
  let result = content;

  // 1. Process legacy ```scratch code blocks when called outside React preview
  const scratchBlockRegex = /```scratch\s*([\s\S]*?)```/g;
  result = result.replace(scratchBlockRegex, (_match, code) => {
    return parsePlainScratchToHtml(code);
  });

  // 2. Process SCRATCH CAPTURE blocks
  const scratchCaptureRegex = /SCRATCH CAPTURE:\s*\n?([\s\S]*?)(?=(?:\n\s*\n|\n[A-Z\d\s]{3,}:|$))/gi;
  result = result.replace(scratchCaptureRegex, (_match, code) => {
    return parsePlainScratchToHtml(code);
  });

  // 3. Inject inline styles for any legacy scratch elements
  result = injectScratchInlineStyles(result);

  // 4. Normalize legacy dotted exam header tables into borderless aligned rows
  result = normalizeExamHeaderDots(result);

  return result;
}

export const MATRIX_LANDSCAPE_COL_WIDTHS = getMatrixColWidths(5);

export const SPECS_LANDSCAPE_COL_WIDTHS = getSpecsColWidths(5);

export function buildLandscapeColgroupHtml(
  kind: "matrix" | "specs",
  activeCount: number = 5
): string {
  const widths =
    kind === "matrix"
      ? getMatrixColWidths(activeCount)
      : getSpecsColWidths(activeCount);
  return `<colgroup>${widths.map((w) => `<col style="width:${w};" />`).join("")}</colgroup>`;
}

export function normalizeLandscapeTableHtml(
  html: string,
  kindHint?: "matrix" | "specs"
): string {
  if (!html || typeof DOMParser === "undefined") return html;
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, "text/html");
    const table = doc.querySelector("table");
    if (!table) return html;

    const fullHeaderText = (table.querySelector("thead")?.textContent || table.textContent || "").toLowerCase();
    const allRows = Array.from(table.querySelectorAll("tr"));
    const firstRow = allRows[0];
    const colSpanSum = firstRow
      ? Array.from(firstRow.children).reduce(
          (sum, el) => sum + (parseInt(el.getAttribute("colspan") || "1", 10) || 1),
          0
        )
      : 22;

    let kind: "matrix" | "specs" = kindHint || "matrix";
    if (!kindHint) {
      if (
        fullHeaderText.includes("mức độ kiểm tra") ||
        fullHeaderText.includes("số câu hỏi theo mức độ nhận thức") ||
        fullHeaderText.includes("mức độ đánh giá")
      ) {
        kind = "specs";
      } else if (
        fullHeaderText.includes("tỉ lệ % điểm") ||
        fullHeaderText.includes("mức độ nhận thức")
      ) {
        kind = "matrix";
      } else {
        kind = colSpanSum === 19 || colSpanSum === 16 || colSpanSum === 13 ? "specs" : "matrix";
      }
    }

    // Detect active question types (1..5) and their semantic keys from row 2 Dạng headers
    let activeCount = 0;
    let detectedTypeKeys: QuestionTypeKey[] = [];
    const secondRow = allRows[1];
    if (secondRow) {
      const dangEls = Array.from(secondRow.children).filter((el) => {
        const cs = parseInt(el.getAttribute("colspan") || "1", 10) || 1;
        return cs === 3 || /dạng\s+[ivx]+/i.test(el.textContent || "");
      });
      if (dangEls.length >= 1 && dangEls.length <= 5) {
        activeCount = dangEls.length;
        const inferred = dangEls.map((el) =>
          inferQuestionTypeFromLabel(el.textContent || "")
        );
        if (inferred.every((k): k is QuestionTypeKey => k !== null)) {
          detectedTypeKeys = inferred;
        }
      }
    }
    if (activeCount === 0 && firstRow) {
      for (const el of Array.from(firstRow.children)) {
        const t = (el.textContent || "").toLowerCase();
        if (t.includes("mức độ nhận thức") || t.includes("số câu hỏi")) {
          const cs = parseInt(el.getAttribute("colspan") || "0", 10) || 0;
          if (cs >= 3 && cs % 3 === 0) {
            activeCount = Math.min(5, cs / 3);
            break;
          }
        }
      }
    }
    if (activeCount === 0) {
      const fixedCols = kind === "matrix" ? 7 : 4;
      const inferred = Math.round((colSpanSum - fixedCols) / 3);
      activeCount = inferred >= 1 && inferred <= 5 ? inferred : 5;
    }

    const widths =
      kind === "matrix"
        ? getMatrixColWidths(activeCount)
        : getSpecsColWidths(activeCount);
    const totalExpectedCols = widths.length;
    const slotW = kind === "matrix" ? widths[3] || "3.3%" : widths[4] || "2.9%";

    const { landscape, typography } = DOCUMENT_FORMAT_SSOT;
    table.setAttribute("border", "1");
    table.setAttribute("cellspacing", "0");
    table.setAttribute("cellpadding", "0");
    table.setAttribute(
      "style",
      `border-collapse:collapse; border-spacing:0; width:100%; table-layout:fixed; mso-table-layout-alt:fixed; mso-table-lspace:0pt; mso-table-rspace:0pt; mso-border-alt:solid windowtext .5pt; font-family:${typography.fontFamilyCss}; font-size:${landscape.fontSizeCss}; line-height:${landscape.lineHeightCss}; color:${typography.textColorHex}; border:${landscape.borderCss};`
    );
    table.querySelectorAll("colgroup").forEach((cg) => cg.remove());
    table.insertAdjacentHTML("afterbegin", buildLandscapeColgroupHtml(kind, activeCount));

    // Structural guard: identify header rows & footer rows, clamp body rowspans so they
    // never bleed into footer rows, seal Specs colspan="4" footers, and pad any short row.
    const isFooterRowEl = (tr: Element): boolean => {
      if (tr.closest("thead")) return false;
      const txt = (tr.textContent || "").replace(/\u00a0/g, " ").toLowerCase();
      return (
        tr.closest("tfoot") !== null ||
        txt.includes("tổng số câu") ||
        txt.includes("tổng điểm") ||
        txt.includes("tỉ lệ %") ||
        txt.includes("tỷ lệ %") ||
        txt.includes("tổng cộng")
      );
    };

    const directRows = Array.from(table.querySelectorAll("tr")).filter(
      (tr) => tr.closest("table") === table
    );
    let headerRowCount = 0;
    for (let i = 0; i < directRows.length; i++) {
      const tr = directRows[i];
      const cells = Array.from(tr.children).filter(
        (c) => c.tagName.toLowerCase() === "td" || c.tagName.toLowerCase() === "th"
      );
      const allTh = cells.length > 0 && cells.every((c) => c.tagName.toLowerCase() === "th");
      if (tr.closest("thead") !== null || allTh) {
        headerRowCount = i + 1;
      } else {
        break;
      }
    }

    const firstFooterRowIdx = directRows.findIndex(
      (tr, idx) => idx >= headerRowCount && isFooterRowEl(tr)
    );
    const bodyEndIdx = firstFooterRowIdx !== -1 ? firstFooterRowIdx : directRows.length;

    // 1. Clamp any body cell rowspan that would cross into footer rows
    for (let r = headerRowCount; r < bodyEndIdx; r++) {
      const cells = Array.from(directRows[r].children).filter(
        (c) => c.tagName.toLowerCase() === "td" || c.tagName.toLowerCase() === "th"
      );
      for (const cell of cells) {
        const rs = parseInt(cell.getAttribute("rowspan") || "1", 10) || 1;
        if (rs > 1 && r + rs > bodyEndIdx) {
          const clamped = bodyEndIdx - r;
          if (clamped > 1) {
            cell.setAttribute("rowspan", String(clamped));
          } else {
            cell.removeAttribute("rowspan");
          }
        }
      }
    }

    // 2. Enforce complete bordered colspan="4" (Specs) or colspan="3" (Matrix) on all footer rows
    const expectedFooterLabelSpan = kind === "specs" ? 4 : 3;
    for (let r = bodyEndIdx; r < directRows.length; r++) {
      const tr = directRows[r];
      if (!isFooterRowEl(tr)) continue;
      const cells = Array.from(tr.children).filter(
        (c) => c.tagName.toLowerCase() === "td" || c.tagName.toLowerCase() === "th"
      ) as HTMLElement[];
      if (cells.length === 0) continue;

      // If footer row has leading empty cells before the label cell (e.g. <td></td><td></td><td></td><td>Tổng số câu</td>),
      // collapse them into one complete bordered <td colspan="4"> (Specs) or <td colspan="3"> (Matrix).
      const labelIdx = cells.findIndex((c) =>
        /tổng số câu|tổng điểm|tỉ lệ %|tỷ lệ %|tổng cộng/i.test(c.textContent || "")
      );
      if (labelIdx > 0 && labelIdx < expectedFooterLabelSpan) {
        const labelText = (cells[labelIdx].textContent || "").trim();
        let removedSpan = 0;
        for (let k = 0; k < labelIdx; k++) {
          removedSpan += parseInt(cells[k].getAttribute("colspan") || "1", 10) || 1;
          cells[k].remove();
        }
        const labelOwnSpan = parseInt(cells[labelIdx].getAttribute("colspan") || "1", 10) || 1;
        cells[labelIdx].setAttribute(
          "colspan",
          String(Math.max(expectedFooterLabelSpan, removedSpan + labelOwnSpan))
        );
        cells[labelIdx].textContent = labelText;
      }

      const firstFooterCell = tr.querySelector("td, th") as HTMLElement | null;
      if (firstFooterCell) {
        const currentSpan = parseInt(firstFooterCell.getAttribute("colspan") || "1", 10) || 1;
        if (currentSpan < expectedFooterLabelSpan) {
          firstFooterCell.setAttribute("colspan", String(expectedFooterLabelSpan));
        }
        firstFooterCell.style.border = landscape.borderCss;
        firstFooterCell.style.textAlign = "right";
        firstFooterCell.style.verticalAlign = "middle";
        firstFooterCell.style.fontWeight = "bold";
        firstFooterCell.style.backgroundColor = "#f9f9f9";
      }
    }

    // 3. Track 2D occupancy for body rows and pad any missing trailing cells so right border
    //    (e.g. Tổng - VD | Tỉ lệ % điểm) is never dropped
    const occupiedGrid: boolean[][] = Array.from({ length: directRows.length }, () =>
      Array(totalExpectedCols).fill(false)
    );
    for (let r = 0; r < directRows.length; r++) {
      const cells = Array.from(directRows[r].children).filter(
        (c) => c.tagName.toLowerCase() === "td" || c.tagName.toLowerCase() === "th"
      );
      let colCursor = 0;
      for (const cell of cells) {
        while (colCursor < totalExpectedCols && occupiedGrid[r][colCursor]) {
          colCursor++;
        }
        const cs = Math.max(1, parseInt(cell.getAttribute("colspan") || "1", 10) || 1);
        const rs = Math.max(1, parseInt(cell.getAttribute("rowspan") || "1", 10) || 1);
        for (let dr = 0; dr < rs && r + dr < directRows.length; dr++) {
          for (let dc = 0; dc < cs && colCursor + dc < totalExpectedCols; dc++) {
            occupiedGrid[r + dr][colCursor + dc] = true;
          }
        }
        colCursor += cs;
      }

      if (r >= headerRowCount && r < bodyEndIdx) {
        let filledCount = 0;
        for (let c = 0; c < totalExpectedCols; c++) {
          if (occupiedGrid[r][c]) filledCount++;
        }
        if (filledCount > 0 && filledCount < totalExpectedCols) {
          for (let missing = filledCount; missing < totalExpectedCols; missing++) {
            const padTd = doc.createElement("td");
            padTd.setAttribute(
              "style",
              `padding:2pt 1.5pt; border:${landscape.borderCss}; text-align:center; vertical-align:middle; font-size:${landscape.fontSizeCss};`
            );
            padTd.innerHTML = "&nbsp;";
            directRows[r].appendChild(padTd);
            occupiedGrid[r][missing] = true;
          }
        }
      }
    }

    // 4. Sync Matrix bottom-right summary breakdown dynamically from the actual "Tổng số câu" row
    if (kind === "matrix" && detectedTypeKeys.length === activeCount && firstFooterRowIdx !== -1) {
      const countRow = directRows[firstFooterRowIdx];
      if (countRow && /tổng số câu/i.test(countRow.textContent || "")) {
        const countCells = Array.from(countRow.children).filter(
          (c) => c.tagName.toLowerCase() === "td" || c.tagName.toLowerCase() === "th"
        );
        // Cell 0 is "Tổng số câu" (colspan=3), followed by activeCount * 3 slot count cells
        if (countCells.length >= 1 + activeCount * 3) {
          const countsByType: Partial<Record<QuestionTypeKey, number>> = {};
          for (let tIdx = 0; tIdx < activeCount; tIdx++) {
            const key = detectedTypeKeys[tIdx];
            const b = parseInt((countCells[1 + tIdx * 3]?.textContent || "0").trim(), 10) || 0;
            const h = parseInt((countCells[1 + tIdx * 3 + 1]?.textContent || "0").trim(), 10) || 0;
            const v = parseInt((countCells[1 + tIdx * 3 + 2]?.textContent || "0").trim(), 10) || 0;
            countsByType[key] = b + h + v;
          }
          const dynamicSummary = formatActiveQuestionSummary(
            detectedTypeKeys.map((key) => ({ key, abbrev: QUESTION_TYPE_META[key].abbrev })),
            countsByType
          );

          const breakdownRegex = /\d+\s*\((?:TN|ĐS|GN|ĐK|TL)\)[\s\S]*?(?:=\s*\d+\s*câu|câu)/i;
          let updatedExisting = false;
          doc.body.querySelectorAll("p, div, span").forEach((node) => {
            if (node.closest("table") || node.querySelector("table")) return;
            const txt = (node.textContent || "").replace(/\u00a0/g, " ").trim();
            if (node.classList.contains("matrix-question-summary") || (breakdownRegex.test(txt) && txt.length < 220)) {
              if (!updatedExisting) {
                node.classList.add("matrix-question-summary");
                (node as HTMLElement).setAttribute(
                  "style",
                  `text-align:right; font-family:${typography.fontFamilyCss}; font-size:${landscape.fontSizeCss}; line-height:1.1; color:${typography.textColorHex}; margin:4pt 0 0 0;`
                );
                node.innerHTML = `<strong>Tổng số câu:</strong> ${dynamicSummary}`;
                updatedExisting = true;
              } else {
                node.remove();
              }
            }
          });
        }
      }
    }

    const headerNarrowWidths =
      kind === "matrix"
        ? { tt: widths[0], biet: slotW, hieu: slotW, vd: slotW, pct: widths[widths.length - 1] }
        : { tt: widths[0], biet: slotW, hieu: slotW, vd: slotW, pct: "7.5%" };

    table.querySelectorAll("td, th").forEach((cell) => {
      const el = cell as HTMLElement;
      const tag = el.tagName.toLowerCase();
      const rawText = (el.textContent || "").replace(/\u00a0/g, " ").trim();
      el.style.border = landscape.borderCss;
      el.style.fontFamily = typography.fontFamilyCss;
      el.style.fontSize = landscape.fontSizeCss;
      el.style.lineHeight = landscape.lineHeightCss;
      el.style.color = typography.textColorHex;

      const isNarrowHeader =
        tag === "th" && /^(TT|Biết|Hiểu|VD|Tổng|Tỉ lệ % điểm)$/i.test(rawText);
      const isSingleShortCode =
        tag === "td" &&
        rawText.length > 0 &&
        rawText.length <= 10 &&
        (/^(?:C|Câu\s*)\d+\*?$/i.test(rawText) || /^\d+(?:\.\d+)?%?$/.test(rawText));
      const isMultiOrEssayCode =
        tag === "td" &&
        rawText.length > 0 &&
        /^(?:(?:C|Câu\s*)\d+\*?(?:\s*\([^)]*\))?(?:\s*,\s*)?)+$/i.test(rawText);

      if (isNarrowHeader || isSingleShortCode) {
        el.setAttribute("data-nowrap", "true");
        el.style.whiteSpace = "nowrap";
        el.style.wordBreak = "normal";
        el.style.overflowWrap = "normal";
        el.style.fontSize = landscape.fontSizeCss;
        el.style.padding = "2pt 1.5pt";
        el.style.textAlign = "center";
        el.style.verticalAlign = "middle";

        if (tag === "th") {
          if (/^TT$/i.test(rawText)) el.style.width = headerNarrowWidths.tt;
          else if (/^Tỉ lệ % điểm$/i.test(rawText)) el.style.width = headerNarrowWidths.pct;
          else if (/^Biết$/i.test(rawText) && !el.hasAttribute("rowspan"))
            el.style.width = headerNarrowWidths.biet;
          else if (/^Hiểu$/i.test(rawText) && !el.hasAttribute("rowspan"))
            el.style.width = headerNarrowWidths.hieu;
          else if (/^VD$/i.test(rawText) && !el.hasAttribute("rowspan"))
            el.style.width = headerNarrowWidths.vd;
        }
      } else if (isMultiOrEssayCode) {
        el.removeAttribute("data-nowrap");
        el.style.whiteSpace = "normal";
        el.style.wordBreak = "normal";
        el.style.overflowWrap = "normal";
        el.style.fontSize = landscape.fontSizeCss;
        el.style.padding = "2pt 1.5pt";
        el.style.textAlign = "center";
        el.style.verticalAlign = "middle";
        if (!el.querySelector("span")) {
          el.innerHTML = rawText.replace(
            /((?:C|Câu\s*)\d+\*?)|(\([^)]*\))/gi,
            (_m, codePart, scorePart) =>
              codePart
                ? `<span style="white-space:nowrap;">${codePart}</span>`
                : `<span style="white-space:nowrap;">${scorePart}</span>`
          );
        }
      } else {
        el.removeAttribute("data-nowrap");
        el.style.whiteSpace = "normal";
        el.style.wordBreak = "normal";
        el.style.overflowWrap = "break-word";
        el.style.fontSize = landscape.fontSizeCss;
        el.style.padding = landscape.cellPaddingCss;
        if (tag === "th") {
          if (/^Mức độ kiểm tra/i.test(rawText)) el.style.width = widths[3];
          if (/^Chủ đề$/i.test(rawText)) el.style.width = widths[1];
          if (/^Nội dung/i.test(rawText)) el.style.width = widths[2];
          el.style.textAlign = "center";
          el.style.verticalAlign = "middle";
        } else {
          const isFooterLabel = /^(Tổng số câu|Tổng điểm|Tỉ lệ %|Tỷ lệ %|Tổng cộng)$/i.test(rawText);
          el.style.verticalAlign = isFooterLabel ? "middle" : "top";
          const currentAlign = (el.style.textAlign || "").toLowerCase();
          if (isFooterLabel) {
            el.style.textAlign = "right";
          } else if (currentAlign !== "right" && currentAlign !== "center") {
            el.style.textAlign = "justify";
          }
        }
      }
    });

    const headStyles = Array.from(doc.head?.querySelectorAll("style") || [])
      .map((s) => s.outerHTML)
      .join("\n");
    return `${headStyles}${doc.body.innerHTML}`;
  } catch {
    return html;
  }
}

interface Props {
  content: string;
  config?: VisualConfig;
  isMatrixOrSpecs?: boolean;
  embeddedInPaper?: boolean;
  examMeta?: { grade?: string; examType?: string };
}

const MarkdownView: React.FC<Props> = ({
  content,
  config,
  isMatrixOrSpecs,
  embeddedInPaper,
  examMeta,
}) => {
  const previewContainerRef = useRef<HTMLDivElement>(null);

  const { processedContent, scratchItems } = useMemo(() => {
    const extracted = extractScratchBlocksForPreview(content);
    const normalizedDots = normalizeExamHeaderDots(extracted.html, examMeta);
    const injectedLegacy = injectScratchInlineStyles(normalizedDots);
    const finalHtml = isMatrixOrSpecs
      ? normalizeLandscapeTableHtml(injectedLegacy)
      : injectedLegacy;
    return {
      processedContent: finalHtml,
      scratchItems: extracted.items,
    };
  }, [content, isMatrixOrSpecs, examMeta?.grade, examMeta?.examType]);

  const [portalState, setPortalState] = useState<{
    html: string;
    targets: Array<{ key: string; el: HTMLElement; code: string; inline: boolean }>;
  }>({ html: '', targets: [] });

  // Robust detection of HTML content
  const isHtml = (text: string) => {
    const trimmed = text.trim();
    return (
      trimmed.includes('<!DOCTYPE html>') ||
      trimmed.includes('<html') ||
      trimmed.includes('<table') ||
      trimmed.includes('class="scratch-block-mount"') ||
      trimmed.includes('class="scratch-canvas"') ||
      trimmed.includes('class="scratch-block"') ||
      (trimmed.includes('<tr>') && trimmed.includes('</tr>'))
    );
  };

  const htmlMode = isHtml(processedContent);

  useLayoutEffect(() => {
    if (!htmlMode || !previewContainerRef.current) {
      setPortalState({ html: processedContent, targets: [] });
      return;
    }

    const mountNodes = previewContainerRef.current.querySelectorAll<HTMLElement>(
      '.scratch-block-mount[data-scratch-idx]'
    );

    const targets: Array<{ key: string; el: HTMLElement; code: string; inline: boolean }> = [];
    mountNodes.forEach((el, domOrder) => {
      const idxAttr = el.getAttribute('data-scratch-idx');
      const idx = idxAttr ? parseInt(idxAttr, 10) : -1;
      const item = scratchItems[idx];
      if (!item) return;
      el.innerHTML = '';
      targets.push({
        key: `sb-${idx}-${domOrder}`,
        el,
        code: item.code,
        inline: item.inline || el.getAttribute('data-inline') === 'true',
      });
    });

    setPortalState({ html: processedContent, targets });
  }, [htmlMode, processedContent, scratchItems]);

  const renderHtmlContent = () => {
    const activePortals =
      portalState.html === processedContent ? portalState.targets : [];

    const { typography, landscape, portrait, examFormats } = DOCUMENT_FORMAT_SSOT;
    const effectiveFontFamily = isMatrixOrSpecs
      ? typography.fontFamilyCss
      : config?.fontFamily || typography.fontFamilyCss;
    const effectiveFontSize = isMatrixOrSpecs
      ? landscape.fontSizeCss
      : config?.fontSize || portrait.fontSizeCss;
    const effectiveLineHeight = isMatrixOrSpecs
      ? landscape.lineHeightCss
      : config?.lineHeight || portrait.lineHeightCss;
    const effectiveColor = config?.primaryColor || typography.textColorHex;

    return (
      <div className="w-full bg-white text-black">
        <style>{`
                /* Scoped styles for the document preview — SSOT WYSIWYG */
                .doc-preview-container {
                    font-family: ${effectiveFontFamily};
                    font-size: ${effectiveFontSize};
                    line-height: ${effectiveLineHeight};
                    color: ${effectiveColor};
                }

                .doc-preview-container .scratch-block-mount {
                    display: inline-block;
                    vertical-align: top;
                    max-width: 100%;
                    text-align: left !important;
                }

                .doc-preview-container .scratchblocks-wrapper {
                    max-width: 100%;
                    overflow-x: auto;
                    overflow-y: visible;
                    text-align: left !important;
                }

                .doc-preview-container .scratchblocks svg {
                    max-width: 100%;
                    height: auto;
                    overflow: visible;
                }
                
                /* Standard Table Styling */
                .doc-preview-container table { 
                    border-collapse: collapse !important; 
                    width: 100% !important; 
                    min-width: 0 !important;
                    margin-bottom: 6pt; 
                    margin-left: auto;
                    margin-right: auto;
                    border: ${isMatrixOrSpecs ? landscape.borderCss : portrait.borderCss} !important;
                    ${isMatrixOrSpecs ? `table-layout: fixed !important; font-size: ${landscape.fontSizeCss} !important; line-height: ${landscape.lineHeightCss} !important;` : ''}
                }
                
                /* Enforce borders for standard tables (Matrix, Specs, Answer Key) */
                .doc-preview-container table th, 
                .doc-preview-container table td { 
                    border: ${isMatrixOrSpecs ? landscape.borderCss : portrait.borderCss} !important; 
                    padding: ${isMatrixOrSpecs ? landscape.cellPaddingCss : '3pt 5pt'} !important; 
                    vertical-align: top;
                    text-align: justify;
                    line-height: ${effectiveLineHeight} !important;
                    ${isMatrixOrSpecs ? `font-size: ${landscape.fontSizeCss} !important; word-break: normal !important; overflow-wrap: break-word !important; white-space: normal;` : ''}
                }

                ${isMatrixOrSpecs ? `
                .doc-preview-container table [data-nowrap="true"],
                .doc-preview-container table thead tr:nth-child(3) th,
                .doc-preview-container table thead tr:first-child th:first-child {
                    white-space: nowrap !important;
                    word-break: normal !important;
                    overflow-wrap: normal !important;
                    font-size: ${landscape.fontSizeCss} !important;
                    line-height: ${landscape.lineHeightCss} !important;
                    padding: 2pt 1.5pt !important;
                    text-align: center !important;
                    vertical-align: middle !important;
                }
                ` : ''}

                /* Table header row (thead or first tr) must be absolutely centered */
                .doc-preview-container table thead tr,
                .doc-preview-container table tr:first-child {
                    text-align: center !important;
                }
                .doc-preview-container table thead th,
                .doc-preview-container table thead td,
                .doc-preview-container table tr:first-child th,
                .doc-preview-container table tr:first-child td {
                    text-align: center !important;
                    vertical-align: middle !important;
                }

                /* Khối Tiêu đề: Bọc toàn bộ phần thông tin từ đầu trang cho đến chữ 'ĐỀ BÀI' */
                .doc-preview-container .exam-header-block,
                .doc-preview-container .exam-header-block p,
                .doc-preview-container .exam-header-block td,
                .doc-preview-container .exam-header-block th {
                    text-align: center !important;
                }

                /* EXCEPTION: Header Table (Exam Step) must NOT have borders and should be left-aligned */
                .doc-preview-container table.header-table,
                .doc-preview-container table.header-table td:not(.omr-exam-code-cell),
                .doc-preview-container table.header-table th,
                .doc-preview-container table.header-table p,
                .doc-preview-container table.header-fill-table,
                .doc-preview-container table.header-fill-table td { 
                    border: none !important;
                    vertical-align: top;
                    text-align: left !important;
                }

                .doc-preview-container table.header-fill-table td.header-dotted-cell {
                    border: none !important;
                    border-bottom: 1pt dotted #000 !important;
                    padding: 2px 0 !important;
                }

                /* OMR Sheet Header & Candidate Table */
                .doc-preview-container table.omr-header-table,
                .doc-preview-container table.omr-header-table td,
                .doc-preview-container table.omr-header-table p {
                    border: none !important;
                    text-align: center !important;
                    vertical-align: middle !important;
                }
                .doc-preview-container table.omr-candidate-table,
                .doc-preview-container table.omr-candidate-table td:not(.omr-exam-code-cell) {
                    border: none !important;
                    text-align: left !important;
                    vertical-align: middle !important;
                }
                .doc-preview-container td.omr-exam-code-cell {
                    border: 1.5px solid #000 !important;
                    text-align: center !important;
                    vertical-align: middle !important;
                    padding: 4px 10px !important;
                    font-weight: bold !important;
                    white-space: nowrap !important;
                }

                /* Fixed-layout Part I Student & Key Answer Grids (max 10 cols, 14%-15% label col, nowrap) */
                .doc-preview-container table.student-answer-grid {
                    table-layout: fixed !important;
                    width: 100% !important;
                    border-collapse: collapse !important;
                    margin: 6pt 0 !important;
                }
                .doc-preview-container table.student-answer-grid th,
                .doc-preview-container table.student-answer-grid td {
                    text-align: center !important;
                    vertical-align: middle !important;
                    padding: 4px 2px !important;
                    white-space: nowrap !important;
                    word-break: normal !important;
                    overflow-wrap: normal !important;
                }
                .doc-preview-container table.student-answer-grid th:first-child,
                .doc-preview-container table.student-answer-grid td:first-child {
                    width: ${examFormats.directAnswerGrid.labelColWidthPct}% !important;
                    min-width: ${examFormats.directAnswerGrid.labelColMinWidthPx}px !important;
                    padding: 4px 6px !important;
                    font-weight: bold !important;
                }

                /* OMR 2-Column Matching Table (50%-50%) & True-False List (16px left indent, left aligned) */
                .doc-preview-container table.omr-matching-table {
                    table-layout: fixed !important;
                    width: 100% !important;
                }
                .doc-preview-container table.omr-matching-table th {
                    width: ${examFormats.omr.matchingColWidthPct}% !important;
                    text-align: center !important;
                    font-weight: bold !important;
                }
                .doc-preview-container table.omr-matching-table td {
                    width: ${examFormats.omr.matchingColWidthPct}% !important;
                    text-align: left !important;
                    vertical-align: top !important;
                    padding: 4px 8px !important;
                }
                .doc-preview-container .omr-tf-item {
                    margin: 0 0 0 ${examFormats.omr.tfIndentPx}px !important;
                    text-align: left !important;
                    line-height: ${effectiveLineHeight} !important;
                }

                /* Header Text Styling */
                .doc-preview-container h1,
                .doc-preview-container h2,
                .doc-preview-container h3, 
                .doc-preview-container h4 { 
                    text-align: center !important; 
                    font-weight: bold !important; 
                    margin: 6pt 0 4pt 0; 
                    text-transform: uppercase; 
                    line-height: ${effectiveLineHeight} !important;
                }
                
                .doc-preview-container p { 
                    margin-top: 0 !important;
                    margin-bottom: 0 !important; 
                    text-align: justify !important;
                    line-height: ${effectiveLineHeight} !important;
                }
            `}</style>
        <div
          ref={previewContainerRef}
          className={`doc-preview-container ${isMatrixOrSpecs || embeddedInPaper ? 'p-0' : 'p-4 sm:p-8 shadow-sm border border-slate-100 overflow-x-auto'}`}
          dangerouslySetInnerHTML={{ __html: processedContent }}
        />
        {activePortals.map((target) =>
          createPortal(
            <ScratchBlockRenderer
              code={target.code}
              scale={0.85}
              inline={target.inline}
            />,
            target.el,
            target.key
          )
        )}
      </div>
    );
  };

  if (htmlMode) {
    return renderHtmlContent();
  }

  // Fallback for non-HTML (Markdown)
  const renderMarkdownWithInlineScratch = (text: string, lineKey: string | number) => {
    const tokenSplit = text.split(/(<span class="scratch-block-mount" data-scratch-idx="\d+" data-inline="(?:true|false)"><\/span>)/g);
    return tokenSplit.map((chunk, idx) => {
      const mountMatch = chunk.match(/^<span class="scratch-block-mount" data-scratch-idx="(\d+)" data-inline="(true|false)"><\/span>$/);
      if (mountMatch) {
        const scratchIdx = parseInt(mountMatch[1], 10);
        const item = scratchItems[scratchIdx];
        if (!item) return null;
        return (
          <ScratchBlockRenderer
            key={`${lineKey}-sb-${idx}`}
            code={item.code}
            scale={0.85}
            inline={item.inline}
          />
        );
      }

      const parts = chunk.split(/(\*\*.*?\*\*)/g);
      return parts.map((part, i) => {
        if (part.startsWith('**') && part.endsWith('**')) {
          return <strong key={`${lineKey}-${idx}-${i}`} className="font-bold text-blue-900">{part.slice(2, -2)}</strong>;
        }
        return <span key={`${lineKey}-${idx}-${i}`}>{part}</span>;
      });
    });
  };

  const lines = processedContent.split('\n');
  const elements: React.ReactNode[] = [];
  let inCodeBlock = false;
  let codeBlockContent: string[] = [];
  let codeBlockLanguage = '';

  lines.forEach((line, index) => {
    // 1. Handle Code Blocks
    if (line.trim().startsWith('```')) {
      if (inCodeBlock) {
        if (codeBlockLanguage.toLowerCase() === 'scratch') {
          elements.push(
            <ScratchBlockRenderer
              key={`scratch-code-${index}`}
              code={codeBlockContent.join('\n')}
              scale={0.85}
            />
          );
        } else {
          elements.push(
            <div key={`code-${index}`} className="my-4 bg-slate-900 rounded-lg overflow-hidden shadow-sm">
              <div className="bg-slate-800 px-4 py-1 text-xs text-slate-400 font-mono uppercase tracking-wider border-b border-slate-700">
                {codeBlockLanguage || 'Code'}
              </div>
              <pre className="p-4 text-sm text-blue-300 font-mono overflow-x-auto whitespace-pre">
                {codeBlockContent.join('\n')}
              </pre>
            </div>
          );
        }
        codeBlockContent = [];
        inCodeBlock = false;
      } else {
        inCodeBlock = true;
        codeBlockLanguage = line.replace('```', '').trim();
      }
      return;
    }

    if (inCodeBlock) {
      codeBlockContent.push(line);
      return;
    }

    // 2. Normal Markdown Rendering
    if (line.startsWith('# ')) {
      elements.push(<h1 key={index} className="text-2xl font-bold text-primary mt-6 mb-3 border-b border-blue-100 pb-2">{line.replace('# ', '')}</h1>);
      return;
    }
    if (line.startsWith('## ')) {
      elements.push(<h2 key={index} className="text-xl font-bold text-blue-800 mt-5 mb-2">{line.replace('## ', '')}</h2>);
      return;
    }
    if (line.startsWith('### ')) {
      elements.push(<h3 key={index} className="text-lg font-semibold text-blue-700 mt-4 mb-2">{line.replace('### ', '')}</h3>);
      return;
    }

    // Legacy Markdown Table Row (fallback)
    if (line.trim().startsWith('|')) {
      elements.push(
        <div key={index} className="font-mono text-xs sm:text-sm whitespace-pre text-slate-700 bg-white border-b border-slate-200 hover:bg-blue-50 px-1 overflow-x-auto">
          {line}
        </div>
      );
      return;
    }

    if (line.trim() === '') {
      elements.push(<div key={index} className="h-2"></div>);
      return;
    }

    elements.push(
      <div key={index} className="min-h-[1.5em] mb-1 leading-relaxed text-slate-800 font-sans">
        {renderMarkdownWithInlineScratch(line, index)}
      </div>
    );
  });

  return (
    <div className="prose prose-slate max-w-none p-6 bg-white h-auto overflow-visible">
      <div className="text-sm">
        {elements}
      </div>
    </div>
  );
};

export default MarkdownView;
