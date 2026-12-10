import type { ExamAnswerFormat, QuestionConfig } from "../types";
import { DOCUMENT_FORMAT_SSOT } from "./documentFormatConfig";
import {
  classifySectionHeading,
  extractExamAnswerKeyFromElements,
  extractQuestionNumber,
  flattenSectionContainerNodes,
  type ExamSectionKind,
} from "./examShuffler";
import {
  inferQuestionTypeFromLabel,
  LEVEL_ORDER,
  type QuestionTypeKey,
} from "./questionTypeUtils";
import {
  formatExamTitleHeading,
  formatSubjectGradeLine,
  getSchoolLevelPrefix,
  sanitizeVietnameseHtml,
} from "./textSanitizer";

export interface ExamFormatOptions {
  examType?: string;
  subject?: string;
  grade?: string;
  duration?: number;
  examCode?: string;
  hideLevelTags?: boolean;
  highlightAnswersForReview?: boolean;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function splitAtAnswerKey(body: HTMLElement): {
  examNodes: ChildNode[];
  keyNodes: ChildNode[];
} {
  const children = Array.from(body.childNodes);
  const keyStartIdx = children.findIndex((node) => {
    if (node.nodeType !== Node.ELEMENT_NODE) return false;
    const text = (node.textContent || "").replace(/\s+/g, " ").trim();
    return /^HƯỚNG DẪN CHẤM/i.test(text) && text.length < 160;
  });

  if (keyStartIdx === -1) {
    return { examNodes: children, keyNodes: [] };
  }
  return {
    examNodes: children.slice(0, keyStartIdx),
    keyNodes: children.slice(keyStartIdx),
  };
}

function isStudentOrKeyMcqGridTable(tbl: HTMLTableElement): boolean {
  const rows = Array.from(tbl.querySelectorAll("tr")).filter(
    (tr) => tr.closest("table") === tbl
  );
  if (rows.length < 2 || rows.length % 2 !== 0) return false;

  const r0Cells = Array.from(rows[0].children);
  const r1Cells = Array.from(rows[1].children);
  if (r0Cells.length < 2 || r0Cells.length !== r1Cells.length) return false;

  const firstHeader = (r0Cells[0].textContent || "").trim();
  const secondHeader = (r1Cells[0].textContent || "").trim();
  return /^câu$/i.test(firstHeader) && /^đáp án$/i.test(secondHeader);
}

/**
 * Splits wide MCQ grid tables (>10 questions) into balanced <=10-col blocks
 * and locks the "Câu" / "Đáp án" label column so it never wraps vertically.
 */
function normalizeMcqGridTables(container: HTMLElement, doc: Document): void {
  const tables = Array.from(container.querySelectorAll("table")).filter((tbl) =>
    isStudentOrKeyMcqGridTable(tbl)
  );

  for (const tbl of tables) {
    const rows = Array.from(tbl.querySelectorAll("tr")).filter(
      (tr) => tr.closest("table") === tbl
    );

    const pairs: Array<{ numHtml: string; ansHtml: string }> = [];
    for (let r = 0; r + 1 < rows.length; r += 2) {
      const topCells = Array.from(rows[r].children);
      const botCells = Array.from(rows[r + 1].children);
      const len = Math.min(topCells.length, botCells.length);
      for (let c = 1; c < len; c++) {
        const numText = (topCells[c].textContent || "").trim();
        if (!numText) continue;
        pairs.push({
          numHtml: (topCells[c].innerHTML || numText).trim() || "&nbsp;",
          ansHtml: (botCells[c].innerHTML || "").trim() || "&nbsp;",
        });
      }
    }

    if (pairs.length === 0) continue;

    // Split into balanced chunks of max 10 question columns per row-pair
    const {
      maxQuestionsPerTable,
      labelColWidthPct,
      labelColMinWidthPx,
    } = DOCUMENT_FORMAT_SSOT.examFormats.directAnswerGrid;
    const dataTotalPct = 100 - labelColWidthPct;
    const numRows = Math.max(1, Math.ceil(pairs.length / maxQuestionsPerTable));
    const chunkSize = Math.ceil(pairs.length / numRows);

    const fragment = doc.createDocumentFragment();
    for (let start = 0; start < pairs.length; start += chunkSize) {
      const chunk = pairs.slice(start, start + chunkSize);
      const colPct = (dataTotalPct / chunk.length).toFixed(2);

      const newTbl = doc.createElement("table");
      newTbl.className = "student-answer-grid";
      newTbl.setAttribute("border", "1");
      newTbl.setAttribute(
        "style",
        `width:100%; table-layout:fixed; border-collapse:collapse; border:${DOCUMENT_FORMAT_SSOT.portrait.borderCss}; margin:6pt 0;`
      );

      const colgroup = doc.createElement("colgroup");
      colgroup.innerHTML =
        `<col style="width:${labelColWidthPct}%;" />` +
        chunk.map(() => `<col style="width:${colPct}%;" />`).join("");
      newTbl.appendChild(colgroup);

      const tbody = doc.createElement("tbody");

      const trQ = doc.createElement("tr");
      trQ.innerHTML =
        `<th style="width:${labelColWidthPct}%; min-width:${labelColMinWidthPx}px; white-space:nowrap !important; border:${DOCUMENT_FORMAT_SSOT.portrait.borderCss}; padding:4px 6px; text-align:center; font-weight:bold; background:#f8fafc;">Câu</th>` +
        chunk
          .map(
            (p) =>
              `<th style="width:${colPct}%; white-space:nowrap; border:${DOCUMENT_FORMAT_SSOT.portrait.borderCss}; padding:4px 2px; text-align:center; font-weight:bold; background:#f8fafc;">${p.numHtml}</th>`
          )
          .join("");

      const trA = doc.createElement("tr");
      trA.innerHTML =
        `<td style="width:${labelColWidthPct}%; min-width:${labelColMinWidthPx}px; white-space:nowrap !important; border:${DOCUMENT_FORMAT_SSOT.portrait.borderCss}; padding:6px 6px; text-align:center; font-weight:bold;">Đáp án</td>` +
        chunk
          .map(
            (p) =>
              `<td style="width:${colPct}%; white-space:nowrap; border:${DOCUMENT_FORMAT_SSOT.portrait.borderCss}; padding:6px 2px; text-align:center; font-weight:bold;">${p.ansHtml}</td>`
          )
          .join("");

      tbody.appendChild(trQ);
      tbody.appendChild(trA);
      newTbl.appendChild(tbody);
      fragment.appendChild(newTbl);
    }

    tbl.replaceWith(fragment);
  }
}

function detectSectionPart(text: string): number | null {
  const clean = text.replace(/\s+/g, " ").trim();
  if (/^PHẦN\s+(?:I|1)\b(?![IVX\d])/i.test(clean)) return 1;
  if (/^PHẦN\s+(?:II|2)\b(?![IVX\d])/i.test(clean)) return 2;
  if (/^PHẦN\s+(?:III|3)\b(?![IVX\d])/i.test(clean)) return 3;
  if (/^PHẦN\s+(?:IV|4)\b(?![IVX\d])/i.test(clean)) return 4;
  if (/^PHẦN\s+(?:V|5)\b(?![IVX\d])/i.test(clean)) return 5;
  return null;
}

function isScoreAndCommentTable(tbl: HTMLTableElement): boolean {
  const txt = (tbl.textContent || "").replace(/\s+/g, " ").trim();
  return /điểm/i.test(txt) && /nhận xét/i.test(txt);
}

function isTrueFalseTable(tbl: HTMLTableElement): boolean {
  const rows = Array.from(tbl.querySelectorAll("tr")).filter(
    (tr) => tr.closest("table") === tbl
  );
  if (rows.length < 2) return false;
  const headerCells = Array.from(rows[0].children).map((c) =>
    (c.textContent || "").trim()
  );
  if (headerCells.length === 3) {
    const c1 = headerCells[1].toLowerCase();
    const c2 = headerCells[2].toLowerCase();
    if (
      (/^(đ|đúng)$/i.test(c1) && /^(s|sai)$/i.test(c2)) ||
      (/lệnh|mệnh đề|phương án|câu/i.test(headerCells[0]) && c1.includes("đ") && c2.includes("s"))
    ) {
      return true;
    }
  }
  // Fallback check: data rows start with a), b), c), d) in col 0 and 2 blank cols
  const bodyRows = rows.slice(1);
  return (
    bodyRows.length >= 2 &&
    headerCells.length === 3 &&
    bodyRows.every((r) => /^\s*[a-d]\s*[\.\)]/i.test((r.children[0]?.textContent || "").trim()))
  );
}

function isMatchingTable(tbl: HTMLTableElement): boolean {
  const rows = Array.from(tbl.querySelectorAll("tr")).filter(
    (tr) => tr.closest("table") === tbl
  );
  if (rows.length < 2) return false;
  const headerCells = Array.from(rows[0].children).map((c) =>
    (c.textContent || "").trim()
  );
  const hJoined = headerCells.join(" ").toLowerCase();
  return (
    headerCells.length >= 2 &&
    (hJoined.includes("cột a") ||
      hJoined.includes("cột b") ||
      hJoined.includes("ghép"))
  );
}

function stripLeadingListPrefix(
  html: string,
  pattern: RegExp
): string {
  return html
    .trim()
    .replace(
      new RegExp(`^(?:<(?:b|strong|span)[^>]*>\\s*)*${pattern.source}\\s*(?:<\\/(?:b|strong|span)>\\s*)*`, "i"),
      ""
    )
    .trim();
}

function extractHeaderMetadata(
  examContainer: HTMLElement,
  options?: ExamFormatOptions
): {
  schoolLine: string;
  schoolPrefix: string;
  examTitle: string;
  subjectUpper: string;
  subjectGradeLine: string;
  duration: number;
  examCode: string;
} {
  const headerText = (
    examContainer.querySelector(".exam-header-block")?.textContent ||
    examContainer.querySelector("table.header-table")?.textContent ||
    ""
  ).replace(/\s+/g, " ");

  const inferredGrade =
    (options?.grade || "").trim() ||
    headerText.match(/MÔN\s*:[^T\n]{1,60}?(?:-|–|—)\s*(?:LỚP|KHỐI)?\s*(1[0-2]|[1-9])\b/i)?.[1] ||
    headerText.match(/LỚP\s*(1[0-2]|[1-9])\b/i)?.[1] ||
    "";

  const schoolPrefix = getSchoolLevelPrefix(inferredGrade);
  let schoolLine = `${schoolPrefix} .............................`;
  const schoolMatch = headerText.match(
    /TRƯỜNG\s+(?:TIỂU\s+HỌC|THCS|THPT)?\s*([^\nLĐM]+)/i
  );
  if (schoolMatch) {
    const candidate = schoolMatch[0]
      .replace(/Lớp:.*$/i, "")
      .replace(/Họ và tên.*$/i, "")
      .replace(/BÀI KIỂM TRA.*$/i, "")
      .trim();
    if (candidate.length >= 6 && !/\.{3,}/.test(candidate) && !/^TRƯỜNG\s+(?:TIỂU\s+HỌC|THCS|THPT)$/i.test(candidate)) {
      schoolLine = candidate.toUpperCase();
    }
  }

  const examTypeRaw = (options?.examType || "").trim();
  let examTitle = examTypeRaw
    ? formatExamTitleHeading(examTypeRaw)
    : "BÀI KIỂM TRA ĐỊNH KỲ";

  if (!examTypeRaw) {
    const titleMatch = headerText.match(/BÀI\s+KIỂM\s+TRA\s+([^\nM]+?)(?=\s+MÔN|$)/i);
    if (titleMatch && titleMatch[1] && !/\.{3,}/.test(titleMatch[1])) {
      examTitle = formatExamTitleHeading(titleMatch[1]);
    }
  }

  const parsedSubjectFromHeader =
    headerText.match(
      /MÔN\s*:\s*(.+?)(?=\s*(?:-|–|—)\s*(?:LỚP|KHỐI|\d)|\s+Thời gian|$)/i
    )?.[1] || "TIN HỌC";
  const subjectUpper = ((options?.subject || "").trim() || parsedSubjectFromHeader)
    .trim()
    .toUpperCase();
  const subjectGradeLine = formatSubjectGradeLine(subjectUpper, inferredGrade);

  const duration =
    options?.duration ||
    parseInt(headerText.match(/Thời gian[^:]*:\s*(\d+)/i)?.[1] || "45", 10) ||
    45;

  const examCode = (options?.examCode ?? "").trim();

  return {
    schoolLine,
    schoolPrefix,
    examTitle,
    subjectUpper,
    subjectGradeLine,
    duration,
    examCode,
  };
}

function buildOmrHeaderBlock(
  doc: Document,
  meta: ReturnType<typeof extractHeaderMetadata>
): HTMLElement {
  const wrapper = doc.createElement("div");
  wrapper.className = "exam-header-block omr-header-block";
  wrapper.setAttribute("style", "text-align:center; margin-bottom:10px;");

  const codeCellHtml = meta.examCode
    ? `<td class="omr-exam-code-cell" style="width:1%; white-space:nowrap; border:1px solid #000 !important; text-align:center !important; vertical-align:middle; padding:3px 10px; font-weight:bold;">Mã đề: ${escapeHtml(meta.examCode)}</td>`
    : "";

  wrapper.innerHTML = `
    <table class="header-table omr-header-table" border="0" cellpadding="0" cellspacing="0" style="width:100%; border:none !important; border-collapse:collapse; margin-bottom:6px;">
      <tr>
        <td style="width:42%; border:none !important; text-align:center !important; vertical-align:top; padding:2px 6px;">
          <b>${escapeHtml(meta.schoolLine)}</b><br />
          <i>Năm học 20.... - 20....</i>
        </td>
        <td style="width:58%; border:none !important; text-align:center !important; vertical-align:top; padding:2px 6px;">
          <b>${escapeHtml(meta.examTitle)}</b><br />
          <b>${escapeHtml(meta.subjectGradeLine)}</b><br />
          <i>Thời gian làm bài: ${meta.duration} phút</i>
        </td>
      </tr>
    </table>
    <table class="header-table omr-candidate-table" border="0" cellpadding="0" cellspacing="0" style="width:100%; border:none !important; border-collapse:collapse; margin-bottom:8px;">
      <tr>
        <td style="border:none !important; text-align:left !important; vertical-align:middle; padding:3px 2px;">
          Họ và tên thí sinh: ........................................... Số báo danh: ...................
        </td>
        ${codeCellHtml}
      </tr>
    </table>
    <h2 style="text-align: center; font-weight: bold; margin: 12px 0;"><b>ĐỀ BÀI</b></h2>
  `;
  return wrapper;
}

function buildDirectHeaderBlock(
  doc: Document,
  meta: ReturnType<typeof extractHeaderMetadata>
): HTMLElement {
  const wrapper = doc.createElement("div");
  wrapper.className = "exam-header-block";
  wrapper.setAttribute("style", "text-align:center; margin-bottom:10px;");
  wrapper.innerHTML = `
    <table class="header-table" border="0" cellpadding="0" cellspacing="0" style="width:100%; border:none !important; border-collapse:collapse; margin-bottom:8px;">
      <tr>
        <td style="width:45%; border:none !important; padding:2px 10px 2px 0; vertical-align:top;">
          <table border="0" cellpadding="0" cellspacing="0" class="header-fill-table" style="width:100%; border:none !important; border-collapse:collapse;">
            <tr>
              <td style="border:none !important; width:1%; white-space:nowrap; font-weight:bold; padding:2px 6px 2px 0; text-align:left !important;">${escapeHtml(meta.schoolPrefix)}</td>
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
          </table>
        </td>
        <td style="width:55%; border:none !important; padding:2px 0 2px 10px; vertical-align:top; text-align:center !important;">
          <b>${escapeHtml(meta.examTitle)}</b><br />
          <b>${escapeHtml(meta.subjectGradeLine)}</b><br />
          <i>Thời gian làm bài: ${meta.duration} phút</i>${
            meta.examCode
              ? `<br /><span class="direct-exam-code" style="display:inline-block; margin-top:3px; padding:1px 10px; border:1px solid #000; font-weight:bold;">Mã đề: ${escapeHtml(meta.examCode)}</span>`
              : ""
          }
        </td>
      </tr>
    </table>
    <table border="1" style="width:100%; border-collapse:collapse; margin-bottom:10px;">
      <tr>
        <td style="width:30%; height:70px; border:1px solid black; padding:5px; vertical-align:top; text-align:left;"><b>Điểm</b></td>
        <td style="width:70%; height:70px; border:1px solid black; padding:5px; vertical-align:top; text-align:left;"><b>Lời nhận xét của thầy (cô) giáo:</b></td>
      </tr>
    </table>
    <h2 style="text-align: center; font-weight: bold; margin: 12px 0;"><b>ĐỀ BÀI</b></h2>
  `;
  return wrapper;
}

function transformExamToOmrSheet(
  examContainer: HTMLElement,
  doc: Document,
  options?: ExamFormatOptions
): void {
  const meta = extractHeaderMetadata(examContainer, options);

  // 1. Replace Header block & remove Score/Comment box
  const existingHeaderBlock = examContainer.querySelector(".exam-header-block");
  const existingHeaderTable = examContainer.querySelector("table.header-table");

  Array.from(examContainer.querySelectorAll("table")).forEach((tbl) => {
    if (isScoreAndCommentTable(tbl)) {
      tbl.remove();
    }
  });

  if (existingHeaderBlock) {
    existingHeaderBlock.replaceWith(buildOmrHeaderBlock(doc, meta));
  } else if (existingHeaderTable) {
    existingHeaderTable.replaceWith(buildOmrHeaderBlock(doc, meta));
  } else {
    examContainer.prepend(buildOmrHeaderBlock(doc, meta));
  }

  // Avoid duplicate "ĐỀ BÀI" if one existed immediately outside .exam-header-block
  const headings = Array.from(examContainer.querySelectorAll("h1, h2, h3, p"));
  let seenDeBai = false;
  for (const el of headings) {
    const txt = (el.textContent || "").replace(/\s+/g, " ").trim().toUpperCase();
    if (txt === "ĐỀ BÀI") {
      if (seenDeBai) {
        el.remove();
      } else {
        seenDeBai = true;
      }
    }
  }

  // 2. Walk section by section (Phần I, II, III) depth-first to enforce format rules
  let currentPart = 0;
  const orderedElements: Element[] = [];
  const collectElements = (parent: Element) => {
    for (const child of Array.from(parent.children)) {
      const tag = child.tagName.toLowerCase();
      if (tag === "table") {
        orderedElements.push(child);
        continue;
      }
      orderedElements.push(child);
      if (child.children.length > 0) {
        collectElements(child);
      }
    }
  };
  collectElements(examContainer);

  for (const el of orderedElements) {
    if (!el.isConnected && !examContainer.contains(el)) continue;
    const tag = el.tagName.toLowerCase();
    if (tag !== "table") {
      const firstLine = (el.textContent || "").trim();
      const detected = detectSectionPart(firstLine);
      if (detected !== null) {
        currentPart = detected;
      }
      continue;
    }

    const tbl = el as HTMLTableElement;
    // Rule Part I: remove student answer grid completely
    if (
      isStudentOrKeyMcqGridTable(tbl) &&
      (currentPart === 1 || currentPart === 0)
    ) {
      tbl.remove();
      continue;
    }

    // Rule Part II: replace Đúng/Sai table with clean a) b) c) d) list lines
    if (isTrueFalseTable(tbl)) {
      const rows = Array.from(tbl.querySelectorAll("tr")).filter(
        (tr) => tr.closest("table") === tbl
      );
      const dataRows = rows.slice(1);
      const listDiv = doc.createElement("div");
      listDiv.className = "omr-tf-list";
      listDiv.setAttribute("style", "margin: 0;");

      dataRows.forEach((tr, idx) => {
        const firstCell = tr.children[0] as HTMLElement | undefined;
        if (!firstCell) return;
        const rawHtml = (firstCell.innerHTML || "").trim();
        if (!rawHtml) return;
        const letter = String.fromCharCode(97 + idx); // a, b, c, d
        const stripped = stripLeadingListPrefix(rawHtml, /[a-d]\s*[\.\)]/);
        const p = doc.createElement("p");
        p.className = "omr-tf-item";
        p.setAttribute(
          "style",
          `margin: 0 0 0 ${DOCUMENT_FORMAT_SSOT.examFormats.omr.tfIndentPx}px; text-align: left; line-height: ${DOCUMENT_FORMAT_SSOT.portrait.lineHeightCss};`
        );
        p.innerHTML = `<b>${letter})</b> ${stripped}`;
        listDiv.appendChild(p);
      });

      tbl.replaceWith(listDiv);
      continue;
    }

    // Rule Part III: convert Matching table to strict 2 columns (Cột A: 1., 2... | Cột B: A., B...) at 50% - 50%
    if (isMatchingTable(tbl)) {
      const rows = Array.from(tbl.querySelectorAll("tr")).filter(
        (tr) => tr.closest("table") === tbl
      );
      const dataRows = rows.slice(1);

      const newTbl = doc.createElement("table");
      newTbl.className = "omr-matching-table";
      newTbl.setAttribute("border", "1");
      newTbl.setAttribute(
        "style",
        "width:100%; table-layout:fixed; border-collapse:collapse; border:1px solid black; margin:6pt 0;"
      );

      const colgroup = doc.createElement("colgroup");
      colgroup.innerHTML = `<col style="width:50%;" /><col style="width:50%;" />`;
      newTbl.appendChild(colgroup);

      const thead = doc.createElement("thead");
      thead.innerHTML = `
        <tr>
          <th style="width:50%; border:1px solid black; padding:5px 8px; text-align:center; font-weight:bold; background:#f8fafc;">Cột A</th>
          <th style="width:50%; border:1px solid black; padding:5px 8px; text-align:center; font-weight:bold; background:#f8fafc;">Cột B</th>
        </tr>
      `;
      newTbl.appendChild(thead);

      const tbody = doc.createElement("tbody");
      dataRows.forEach((tr, idx) => {
        const cells = Array.from(tr.children) as HTMLElement[];
        if (cells.length < 2) return;
        const colAHtml = (cells[0].innerHTML || "").trim();
        const colBHtml = (cells[1].innerHTML || "").trim();
        if (!colAHtml && !colBHtml) return;

        const cleanA = stripLeadingListPrefix(colAHtml, /\d+\s*[\.\)\:]/);
        const cleanB = stripLeadingListPrefix(colBHtml, /[A-Za-z]\s*[\.\)\:]/);
        const letterB = String.fromCharCode(65 + idx);

        const newTr = doc.createElement("tr");
        newTr.innerHTML = `
          <td style="width:50%; border:1px solid black; padding:5px 8px; vertical-align:top; text-align:left;"><b>${idx + 1}.</b> ${cleanA}</td>
          <td style="width:50%; border:1px solid black; padding:5px 8px; vertical-align:top; text-align:left;"><b>${letterB}.</b> ${cleanB}</td>
        `;
        tbody.appendChild(newTr);
      });
      newTbl.appendChild(tbody);

      tbl.replaceWith(newTbl);
    }
  }
}

function transformExamToDirect(
  examContainer: HTMLElement,
  doc: Document,
  options?: ExamFormatOptions
): void {
  const meta = extractHeaderMetadata(examContainer, options);

  // If currently formatted as OMR sheet, restore direct header + score box
  const omrHeader = examContainer.querySelector(".omr-header-block");
  if (omrHeader) {
    omrHeader.replaceWith(buildDirectHeaderBlock(doc, meta));
  } else {
    // Synchronize Direct header left school prefix & right administrative info (title, subject + grade, duration, exam code)
    const headerTable = examContainer.querySelector("table.header-table");
    if (headerTable) {
      const firstRow = headerTable.querySelector("tr");
      const cells = firstRow
        ? Array.from(firstRow.children).filter((c) => c.closest("table") === headerTable)
        : [];
      const leftCell = cells[0] as HTMLElement | undefined;
      if (leftCell) {
        leftCell.innerHTML = leftCell.innerHTML.replace(
          /TRƯỜNG\s+(?:TIỂU\s+HỌC|THCS|THPT)/gi,
          escapeHtml(meta.schoolPrefix)
        );
      }
      const rightCell = cells.length >= 2 ? (cells[cells.length - 1] as HTMLElement) : undefined;
      if (rightCell) {
        rightCell.innerHTML = `<b>${escapeHtml(meta.examTitle)}</b><br /><b>${escapeHtml(meta.subjectGradeLine)}</b><br /><i>Thời gian làm bài: ${meta.duration} phút</i>${
          meta.examCode
            ? `<br /><span class="direct-exam-code" style="display:inline-block; margin-top:3px; padding:1px 10px; border:1px solid #000; font-weight:bold;">Mã đề: ${escapeHtml(meta.examCode)}</span>`
            : ""
        }`;
      }
    }
  }

  // Wrap any standalone contiguous .omr-tf-item elements (e.g. natively generated by AI) into .omr-tf-list
  const allTfItems = Array.from(examContainer.querySelectorAll(".omr-tf-item"));
  for (const item of allTfItems) {
    if (item.closest(".omr-tf-list")) continue;
    const wrapper = doc.createElement("div");
    wrapper.className = "omr-tf-list";
    item.parentNode?.insertBefore(wrapper, item);
    let cursor: Element | null = item;
    while (cursor && cursor.classList.contains("omr-tf-item")) {
      const nextEl = cursor.nextElementSibling;
      wrapper.appendChild(cursor);
      cursor = nextEl;
    }
  }

  // Restore any .omr-tf-list back to 3-column Đ/S table
  const tfLists = Array.from(examContainer.querySelectorAll(".omr-tf-list"));
  for (const listEl of tfLists) {
    const items = Array.from(listEl.querySelectorAll(".omr-tf-item"));
    if (items.length === 0) continue;

    const tbl = doc.createElement("table");
    tbl.setAttribute("border", "1");
    tbl.setAttribute(
      "style",
      "width:100%; border-collapse:collapse; border:1px solid black; margin:6pt 0;"
    );
    tbl.innerHTML = `
      <thead>
        <tr>
          <th style="width:78%; border:1px solid black; padding:5px; text-align:center;">Lệnh hỏi</th>
          <th style="width:11%; border:1px solid black; padding:5px; text-align:center;">Đ</th>
          <th style="width:11%; border:1px solid black; padding:5px; text-align:center;">S</th>
        </tr>
      </thead>
    `;
    const tbody = doc.createElement("tbody");
    items.forEach((item) => {
      const tr = doc.createElement("tr");
      tr.innerHTML = `
        <td style="width:78%; border:1px solid black; padding:5px; text-align:justify;">${item.innerHTML}</td>
        <td style="width:11%; border:1px solid black; padding:5px; text-align:center;">&nbsp;</td>
        <td style="width:11%; border:1px solid black; padding:5px; text-align:center;">&nbsp;</td>
      `;
      tbody.appendChild(tr);
    });
    tbl.appendChild(tbody);
    listEl.replaceWith(tbl);
  }

  // Always normalize ALL matching tables to strict 2-column (Cột A 50% | Cột B 50%) — NEVER add a 3rd column
  const allExamTablesForMatching = Array.from(
    examContainer.querySelectorAll("table")
  );
  for (const tbl of allExamTablesForMatching) {
    if (!isMatchingTable(tbl) && !tbl.classList.contains("omr-matching-table")) {
      continue;
    }
    const rows = Array.from(tbl.querySelectorAll("tr")).filter(
      (tr) => tr.closest("table") === tbl
    );
    rows.forEach((tr) => {
      while (tr.children.length > 2) {
        tr.lastElementChild?.remove();
      }
      Array.from(tr.children).forEach((c) => {
        (c as HTMLElement).style.width = "50%";
      });
    });
    let colgroup = tbl.querySelector("colgroup");
    if (!colgroup) {
      colgroup = doc.createElement("colgroup");
      tbl.insertBefore(colgroup, tbl.firstChild);
    }
    colgroup.innerHTML = `<col style="width:50%;" /><col style="width:50%;" />`;
    tbl.style.tableLayout = "fixed";
    tbl.style.width = "100%";
    tbl.classList.add("omr-matching-table");
  }

  // Deduplicate Part I student answer grids so at most ONE grid exists in examContainer
  const existingStudentGrids = Array.from(
    examContainer.querySelectorAll("table")
  ).filter((t) => isStudentOrKeyMcqGridTable(t));
  if (existingStudentGrids.length > 1) {
    existingStudentGrids.slice(1).forEach((dup) => dup.remove());
  }

  // If switching back from OMR-only HTML that lacked a Part I student answer grid, insert one
  const hasStudentGrid = existingStudentGrids.length > 0;
  if (!hasStudentGrid) {
    let part1Heading: Element | null = null;
    let part1IsMcq = false;
    let part1Count = 0;
    let inPart1 = false;

    const flatEls: Element[] = [];
    const walkEls = (parent: Element) => {
      for (const child of Array.from(parent.children)) {
        const tag = child.tagName.toLowerCase();
        if (tag === "table") continue;
        if (child.children.length === 0 || /^(?:h[1-6]|p|li)$/i.test(tag)) {
          flatEls.push(child);
        } else {
          walkEls(child);
        }
      }
    };
    walkEls(examContainer);

    for (const el of flatEls) {
      const txt = (el.textContent || "").trim();
      const part = detectSectionPart(txt);
      if (part === 1) {
        const isNonMcq = /đúng\s*\/?\s*sai|ghép\s*nối|điền\s*khuyết|tự\s*luận/i.test(txt);
        part1IsMcq =
          !isNonMcq &&
          (/trắc\s*nghiệm|nhiều\s*lựa\s*chọn/i.test(txt) || !isNonMcq);
        part1Heading = part1IsMcq ? el : null;
        inPart1 = part1IsMcq;
        continue;
      }
      if (part !== null && part !== 1) {
        inPart1 = false;
        continue;
      }
      if (inPart1 && /^(?:Câu|C)\s*\d+\s*\*?(?:\s*[\.\:\(]|\s+\S)/i.test(txt)) {
        part1Count++;
      }
    }

    if (part1Heading && part1IsMcq && part1Count > 0) {
      const gridTbl = doc.createElement("table");
      gridTbl.setAttribute("border", "1");
      const headers = Array.from(
        { length: part1Count },
        (_, i) => `<th>${i + 1}</th>`
      ).join("");
      const blanks = Array.from({ length: part1Count }, () => `<td>&nbsp;</td>`).join(
        ""
      );
      gridTbl.innerHTML = `<tbody><tr><th>Câu</th>${headers}</tr><tr><td>Đáp án</td>${blanks}</tr></tbody>`;
      part1Heading.insertAdjacentElement("afterend", gridTbl);
    }
  }

  // Always normalize wide Part I answer grids (<=10 cols per row + nowrap "Đáp án")
  normalizeMcqGridTables(examContainer, doc);
}

const COGNITIVE_TAG_REGEX =
  /\s*\(\s*(?:NB|TH|VD|VDC|Nhận\s*biết|Thông\s*hiểu|Vận\s*dụng(?:\s*cao)?|Biết|Hiểu)(?:\s*[-–—:,]\s*[^()]{1,60})?\s*\)/gi;

/**
 * Strips cognitive level / lesson reference tags such as (NB - Bài 2), (TH - Bài 3),
 * (VD - Chủ đề 1), (NB) from student exam question stems while preserving Scratch blocks,
 * score tags like (1,0 điểm), and all HTML markup.
 */
export function stripCognitiveLevelTagsFromExam(container: HTMLElement): void {
  const doc = container.ownerDocument;
  if (!doc || typeof NodeFilter === "undefined") return;

  const walker = doc.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  const textNodes: Text[] = [];
  let node = walker.nextNode();
  while (node) {
    textNodes.push(node as Text);
    node = walker.nextNode();
  }

  for (const textNode of textNodes) {
    const parentEl = textNode.parentElement;
    if (!parentEl) continue;
    if (
      parentEl.closest(
        ".scratch-block-mount, .scratch-block, svg, script, style, pre, code"
      )
    ) {
      continue;
    }
    const raw = textNode.nodeValue || "";
    if (!raw || raw.includes("[SCRATCH]") || raw.includes("[/SCRATCH]")) continue;
    if (!COGNITIVE_TAG_REGEX.test(raw)) {
      COGNITIVE_TAG_REGEX.lastIndex = 0;
      continue;
    }
    COGNITIVE_TAG_REGEX.lastIndex = 0;
    const cleaned = raw
      .replace(COGNITIVE_TAG_REGEX, "")
      .replace(/[ \t]{2,}/g, " ");
    textNode.nodeValue = cleaned;
  }

  // Clean up any empty <i> / <em> / <span> wrappers left behind after stripping a tag
  const inlineEls = Array.from(container.querySelectorAll("i, em, span"));
  for (const el of inlineEls) {
    if (
      el.children.length === 0 &&
      !(el.textContent || "").trim() &&
      !el.classList.contains("direct-exam-code") &&
      !el.classList.contains("scratch-block-mount")
    ) {
      el.remove();
    }
  }
}

const REVIEW_HIGHLIGHT_RED = "#DC2626";
const MATCHING_PAIR_PALETTE = [
  "#DC2626", // Cặp 1: Đỏ
  "#2563EB", // Cặp 2: Xanh dương
  "#059669", // Cặp 3: Xanh lá đậm
  "#D97706", // Cặp 4: Vàng cam đậm / Vàng hổ phách (thay thế màu tím cũ)
  "#0891B2", // Cặp 5 (nếu >4): Xanh ngọc
  "#B91C1C", // Cặp 6 (nếu >5): Đỏ sẫm
] as const;

export function stripAnswerReviewHighlighting(container: HTMLElement): void {
  // 1. Remove any hint badges ([→ B], etc.)
  const hints = Array.from(container.querySelectorAll("[data-review-hint]"));
  for (const h of hints) h.remove();

  // 2. Unwrap highlight spans cleanly
  const highlightSpans = Array.from(
    container.querySelectorAll('span[data-review-highlight="1"]')
  );
  for (const span of highlightSpans) {
    const parent = span.parentNode;
    if (!parent) continue;
    while (span.firstChild) {
      parent.insertBefore(span.firstChild, span);
    }
    parent.removeChild(span);
  }

  // 3. Reset any inline color/fontWeight applied by review highlighter
  const styledEls = Array.from(container.querySelectorAll("[data-review-styled]"));
  for (const el of styledEls) {
    const htmlEl = el as HTMLElement;
    htmlEl.style.removeProperty("color");
    htmlEl.style.removeProperty("font-weight");
    htmlEl.removeAttribute("data-review-styled");
  }
}

function isProtectedNonTextElement(node: Node): boolean {
  if (node.nodeType !== Node.ELEMENT_NODE) return false;
  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();
  if (tag === "svg" || tag === "img" || tag === "script" || tag === "style") {
    return true;
  }
  return (
    el.classList.contains("scratch-block-mount") ||
    el.classList.contains("scratch-block") ||
    el.classList.contains("scratch-canvas")
  );
}

function applyColorToInlineSpanNodes(
  nodes: Node[],
  color: string,
  doc: Document
): void {
  if (nodes.length === 0) return;

  const span = doc.createElement("span");
  span.setAttribute("data-review-highlight", "1");
  span.setAttribute("style", `color: ${color}; font-weight: 600;`);

  const first = nodes[0];
  const parent = first.parentNode;
  if (!parent) return;
  parent.insertBefore(span, first);

  for (const n of nodes) {
    if (isProtectedNonTextElement(n)) {
      // Keep Scratch/SVG outside colored span or insert after
      parent.insertBefore(n, span.nextSibling);
      continue;
    }
    if (n.nodeType === Node.ELEMENT_NODE) {
      const el = n as HTMLElement;
      const styledDescendants = [el, ...Array.from(el.querySelectorAll("*"))];
      for (const desc of styledDescendants) {
        if (isProtectedNonTextElement(desc)) continue;
        const dEl = desc as HTMLElement;
        if (dEl.style && dEl.style.color) {
          dEl.style.color = color;
          dEl.setAttribute("data-review-styled", "1");
        }
      }
    }
    span.appendChild(n);
  }

  if (span.childNodes.length === 0) {
    span.remove();
  }
}

function highlightElementContent(
  el: HTMLElement,
  color: string,
  doc: Document,
  hintBadge?: string
): void {
  const children = Array.from(el.childNodes);
  // Group contiguous non-protected inline nodes inside a highlight span
  let segment: Node[] = [];
  const flushSegment = () => {
    if (segment.length > 0) {
      applyColorToInlineSpanNodes(segment, color, doc);
      segment = [];
    }
  };
  for (const child of children) {
    if (isProtectedNonTextElement(child)) {
      flushSegment();
    } else {
      segment.push(child);
    }
  }
  flushSegment();

  el.setAttribute("data-review-styled", "1");
  if (hintBadge) {
    const badge = doc.createElement("span");
    badge.setAttribute("data-review-hint", "1");
    badge.setAttribute(
      "style",
      `color: ${color}; font-size: 0.85em; opacity: 0.8; font-weight: 600; margin-left: 4px;`
    );
    badge.textContent = hintBadge;
    el.appendChild(badge);
  }
}

function highlightMcqQuestionNodes(
  qNodes: HTMLElement[],
  correctLetter: string,
  doc: Document
): void {
  const target = correctLetter.toUpperCase();

  // Case 1: Separate option blocks starting with A./B./C./D.
  const optionStartIndices: Array<{ letter: string; idx: number }> = [];
  for (let i = 1; i < qNodes.length; i++) {
    const txt = (qNodes[i].textContent || "").replace(/\s+/g, " ").trim();
    const m = txt.match(/^([A-D])\s*[\.\:\)]/i);
    if (m) {
      const ltr = m[1].toUpperCase();
      if (!optionStartIndices.some((o) => o.letter === ltr)) {
        optionStartIndices.push({ letter: ltr, idx: i });
      }
    }
  }
  if (optionStartIndices.length >= 2) {
    const targetIdxPos = optionStartIndices.findIndex((o) => o.letter === target);
    if (targetIdxPos !== -1) {
      const start = optionStartIndices[targetIdxPos].idx;
      const end =
        targetIdxPos + 1 < optionStartIndices.length
          ? optionStartIndices[targetIdxPos + 1].idx
          : qNodes.length;
      for (let i = start; i < end; i++) {
        if (!isProtectedNonTextElement(qNodes[i]) && qNodes[i].tagName.toLowerCase() !== "table") {
          highlightElementContent(qNodes[i], REVIEW_HIGHLIGHT_RED, doc);
        }
      }
      return;
    }
  }

  // Case 2: 2x2 or 1x4 options inside a table
  for (const node of qNodes) {
    if (node.tagName.toLowerCase() === "table") {
      const cells = Array.from(node.querySelectorAll("td, th")).filter(
        (c) => c.closest("table") === node
      ) as HTMLElement[];
      if (cells.length === 4) {
        const matchCell = cells.find((c) => {
          const t = (c.textContent || "").replace(/\s+/g, " ").trim();
          return new RegExp(`^${target}\\s*[\\.\\:\\)]`, "i").test(t);
        });
        if (matchCell) {
          highlightElementContent(matchCell, REVIEW_HIGHLIGHT_RED, doc);
          return;
        }
      }
    }
  }

  // Case 3: <br>-separated options inside a single <p>
  for (const node of qNodes) {
    if (node.querySelector("br") === null) continue;
    const segments: Node[][] = [[]];
    for (const child of Array.from(node.childNodes)) {
      if (
        child.nodeType === Node.ELEMENT_NODE &&
        (child as HTMLElement).tagName.toLowerCase() === "br"
      ) {
        segments.push([]);
      } else {
        segments[segments.length - 1].push(child);
      }
    }
    let matched = false;
    for (const seg of segments) {
      const segText = seg
        .map((n) => n.textContent || "")
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();
      const m = segText.match(/^([A-D])\s*[\.\:\)]/i);
      if (m && m[1].toUpperCase() === target) {
        applyColorToInlineSpanNodes(seg, REVIEW_HIGHLIGHT_RED, doc);
        matched = true;
      }
    }
    if (matched) return;
  }
}

function highlightTrueFalseQuestionNodes(
  qNodes: HTMLElement[],
  tfAns: Partial<Record<"a" | "b" | "c" | "d", "Đ" | "S">>,
  doc: Document
): void {
  const tfKeys = ["a", "b", "c", "d"] as const;

  // Case A: Mẫu 1 — 3-col Đ/S table (tuyệt đối chỉ tô đỏ #DC2626 mệnh đề có đáp án Đúng)
  for (const node of qNodes) {
    if (node.tagName.toLowerCase() === "table" && isTrueFalseTable(node as HTMLTableElement)) {
      const rows = Array.from(node.querySelectorAll("tr")).filter(
        (tr) => tr.closest("table") === node
      );
      let headerRowIdx = 0;
      for (let ri = 0; ri < Math.min(2, rows.length); ri++) {
        const hdrCells = Array.from(rows[ri].children).map((c) =>
          (c.textContent || "").replace(/\s+/g, " ").trim().toLowerCase()
        );
        if (
          hdrCells.some((h) => h === "đ" || h.includes("đúng")) &&
          hdrCells.some((h) => h === "s" || h.includes("sai"))
        ) {
          headerRowIdx = ri;
          break;
        }
      }
      rows.slice(headerRowIdx + 1).forEach((tr, ri) => {
        const firstCell = tr.children[0] as HTMLElement | undefined;
        if (!firstCell) return;
        const txt = (firstCell.textContent || "").replace(/\s+/g, " ").trim();
        const m = txt.match(/^([a-d])\s*[\.\)\:]/i);
        const subKey = (m ? m[1].toLowerCase() : tfKeys[ri]) as "a" | "b" | "c" | "d" | undefined;
        if (subKey && tfAns[subKey] === "Đ") {
          highlightElementContent(firstCell, REVIEW_HIGHLIGHT_RED, doc);
        }
      });
      return;
    }
  }

  // Case B: Mẫu 2 — .omr-tf-list / .omr-tf-item / standalone a) b) c) d) <p>
  const tfItemEls: HTMLElement[] = [];
  for (const node of qNodes) {
    if (node.classList.contains("omr-tf-list")) {
      tfItemEls.push(
        ...(Array.from(node.querySelectorAll(".omr-tf-item, p")) as HTMLElement[])
      );
    } else {
      const txt = (node.textContent || "").replace(/\s+/g, " ").trim();
      if (/^[a-d]\s*[\.\)\:]/i.test(txt)) {
        tfItemEls.push(node);
      }
    }
  }

  tfItemEls.forEach((itemEl, ri) => {
    const txt = (itemEl.textContent || "").replace(/\s+/g, " ").trim();
    const m = txt.match(/^([a-d])\s*[\.\)\:]/i);
    const subKey = (m ? m[1].toLowerCase() : tfKeys[ri]) as "a" | "b" | "c" | "d" | undefined;
    if (subKey && tfAns[subKey] === "Đ") {
      highlightElementContent(itemEl, REVIEW_HIGHLIGHT_RED, doc);
    }
  });

  if (tfItemEls.length <= 1) {
    // Fallback: <br>-separated a) ... <br> b) ... <br> c) ... <br> d) ... inside one <p>
    for (const node of qNodes) {
      if (node.querySelector("br") === null) continue;
      const segments: Node[][] = [[]];
      for (const child of Array.from(node.childNodes)) {
        if (
          child.nodeType === Node.ELEMENT_NODE &&
          (child as HTMLElement).tagName.toLowerCase() === "br"
        ) {
          segments.push([]);
        } else {
          segments[segments.length - 1].push(child);
        }
      }
      let matchedAny = false;
      for (const seg of segments) {
        const segText = seg
          .map((n) => n.textContent || "")
          .join(" ")
          .replace(/\s+/g, " ")
          .trim();
        const m = segText.match(/^([a-d])\s*[\.\)\:]/i);
        const subKey = m ? (m[1].toLowerCase() as "a" | "b" | "c" | "d") : undefined;
        if (subKey && tfAns[subKey] === "Đ") {
          applyColorToInlineSpanNodes(seg, REVIEW_HIGHLIGHT_RED, doc);
          matchedAny = true;
        }
      }
      if (matchedAny) return;
    }
  }
}

function highlightMatchingQuestionNodes(
  qNodes: HTMLElement[],
  pairMap: Map<number, string>,
  doc: Document
): void {
  if (pairMap.size === 0) return;

  const sortedEntries = Array.from(pairMap.entries()).sort((a, b) => a[0] - b[0]);
  const colorByLeft = new Map<number, string>();
  const colorByRight = new Map<string, string>();
  sortedEntries.forEach(([leftNum, rightLetter], idx) => {
    const color = MATCHING_PAIR_PALETTE[idx % MATCHING_PAIR_PALETTE.length];
    colorByLeft.set(leftNum, color);
    colorByRight.set(rightLetter.toUpperCase(), color);
  });

  for (const node of qNodes) {
    if (node.tagName.toLowerCase() !== "table") continue;
    const tbl = node as HTMLTableElement;
    if (!isMatchingTable(tbl) && !tbl.classList.contains("omr-matching-table")) continue;

    const rows = Array.from(tbl.querySelectorAll("tr")).filter(
      (tr) => tr.closest("table") === tbl
    );
    for (const tr of rows.slice(1)) {
      const cells = Array.from(tr.children) as HTMLElement[];
      const cellA = cells[0];
      const cellB =
        cells.slice(1).find((c) => {
          const t = (c.textContent || "").replace(/\s+/g, " ").trim();
          return /^[A-Za-z]\s*[\.\)\:\-]/.test(t);
        }) || cells[cells.length - 1];

      if (cellA) {
        const txtA = (cellA.textContent || "").replace(/\s+/g, " ").trim();
        const mA = txtA.match(/^(\d+)\s*[\.\)\:\-]/);
        if (mA) {
          const leftNum = parseInt(mA[1], 10);
          const rightLetter = pairMap.get(leftNum);
          const color = colorByLeft.get(leftNum);
          if (color && rightLetter) {
            highlightElementContent(cellA, color, doc);
          }
        }
      }

      if (cellB && cellB !== cellA) {
        const txtB = (cellB.textContent || "").replace(/\s+/g, " ").trim();
        const mB = txtB.match(/^([A-Za-z])\s*[\.\)\:\-]/);
        if (mB) {
          const rightLetter = mB[1].toUpperCase();
          const color = colorByRight.get(rightLetter);
          if (color) {
            highlightElementContent(cellB, color, doc);
          }
        }
      }
    }
    return;
  }
}

export function applyAnswerReviewHighlighting(
  examContainer: HTMLElement,
  keyContainer: HTMLElement,
  doc: Document
): void {
  stripAnswerReviewHighlighting(examContainer);

  const flatKeyEls = flattenSectionContainerNodes(
    Array.from(keyContainer.children) as HTMLElement[]
  );
  if (flatKeyEls.length === 0) return;

  const flatExamEls = flattenSectionContainerNodes(
    Array.from(examContainer.children) as HTMLElement[]
  );

  const { mcqMap, tfMap, matchingMap } = extractExamAnswerKeyFromElements(
    flatKeyEls,
    flatExamEls
  );
  if (mcqMap.size === 0 && tfMap.size === 0 && matchingMap.size === 0) return;

  let currentSectionKind: ExamSectionKind | null = null;
  let currentQNum: number | null = null;
  let currentQNodes: HTMLElement[] = [];

  const flushQuestion = () => {
    if (currentQNum === null || currentQNodes.length === 0) {
      currentQNodes = [];
      return;
    }

    if (currentSectionKind === "mcq") {
      const correctLetter = mcqMap.get(currentQNum);
      if (correctLetter) {
        highlightMcqQuestionNodes(currentQNodes, correctLetter, doc);
      }
    } else if (currentSectionKind === "true_false") {
      const tfAns = tfMap.get(currentQNum);
      if (tfAns) {
        highlightTrueFalseQuestionNodes(currentQNodes, tfAns, doc);
      }
    } else if (currentSectionKind === "matching") {
      const pairMap = matchingMap.get(currentQNum);
      if (pairMap && pairMap.size > 0) {
        highlightMatchingQuestionNodes(currentQNodes, pairMap, doc);
      }
    }

    currentQNodes = [];
  };

  for (const el of flatExamEls) {
    if (
      el.classList.contains("exam-header-block") ||
      el.classList.contains("omr-header-block")
    ) {
      continue;
    }
    if (
      el.tagName.toLowerCase() === "table" &&
      isStudentOrKeyMcqGridTable(el as HTMLTableElement)
    ) {
      continue;
    }

    const txt = (el.textContent || "").replace(/\s+/g, " ").trim();
    const detectedSection = classifySectionHeading(txt);
    if (detectedSection !== null) {
      flushQuestion();
      currentSectionKind = detectedSection;
      currentQNum = null;
      continue;
    }

    const qNum =
      el.tagName.toLowerCase() !== "table" ? extractQuestionNumber(txt) : null;
    if (qNum !== null) {
      flushQuestion();
      currentQNum = qNum;
      currentQNodes = [el];
      continue;
    }

    if (currentQNum !== null) {
      currentQNodes.push(el);
    }
  }
  flushQuestion();
}

export function toggleAnswerReviewHighlightingOnHtml(
  rawHtml: string,
  enabled: boolean
): string {
  if (!rawHtml || typeof DOMParser === "undefined") return rawHtml;
  const trimmed = rawHtml.trim();
  if (!trimmed.includes("<")) return rawHtml;
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(rawHtml, "text/html");
    const { examNodes, keyNodes } = splitAtAnswerKey(doc.body);
    const examContainer = doc.createElement("div");
    examNodes.forEach((n) => examContainer.appendChild(n));
    const keyContainer = doc.createElement("div");
    keyNodes.forEach((n) => keyContainer.appendChild(n));

    if (enabled) {
      applyAnswerReviewHighlighting(examContainer, keyContainer, doc);
    } else {
      stripAnswerReviewHighlighting(examContainer);
    }

    const headStyles = Array.from(doc.head?.querySelectorAll("style") || [])
      .map((s) => s.outerHTML)
      .join("\n");
    return `${headStyles}${examContainer.innerHTML}${keyContainer.innerHTML}`;
  } catch {
    return rawHtml;
  }
}

/**
 * Applies the selected Exam Answer Format ('direct' vs 'omr-sheet') cleanly on exam HTML
 * while leaving HƯỚNG DẪN CHẤM intact (and fixing any wide MCQ grids).
 */
export function applyExamAnswerFormat(
  rawHtml: string,
  format: ExamAnswerFormat = "direct",
  options?: ExamFormatOptions
): string {
  if (!rawHtml || typeof DOMParser === "undefined") return rawHtml;
  const trimmed = rawHtml.trim();
  const looksLikeHtml =
    trimmed.includes("<") &&
    /<(?:html|body|table|p|div|h[1-6]|tr)\b/i.test(trimmed);
  if (!looksLikeHtml) return rawHtml;

  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(rawHtml, "text/html");
    const { examNodes, keyNodes } = splitAtAnswerKey(doc.body);

    const examContainer = doc.createElement("div");
    examNodes.forEach((n) => examContainer.appendChild(n));

    const keyContainer = doc.createElement("div");
    keyNodes.forEach((n) => keyContainer.appendChild(n));

    const hasExamBody =
      (examContainer.textContent || "").trim().length > 0 ||
      examContainer.querySelector("table, p, h1, h2") !== null;

    if (hasExamBody) {
      if (format === "omr-sheet") {
        transformExamToOmrSheet(examContainer, doc, options);
      } else {
        transformExamToDirect(examContainer, doc, options);
      }
      if (options?.hideLevelTags) {
        stripCognitiveLevelTagsFromExam(examContainer);
      }
      if (options?.highlightAnswersForReview) {
        applyAnswerReviewHighlighting(examContainer, keyContainer, doc);
      } else {
        stripAnswerReviewHighlighting(examContainer);
      }
    }

    // Also normalize wide Part I answer key grids inside HƯỚNG DẪN CHẤM
    normalizeMcqGridTables(keyContainer, doc);

    const headStyles = Array.from(doc.head?.querySelectorAll("style") || [])
      .map((s) => s.outerHTML)
      .join("\n");

    return sanitizeVietnameseHtml(
      `${headStyles}${examContainer.innerHTML}${keyContainer.innerHTML}`
    );
  } catch (err) {
    console.error("applyExamAnswerFormat error:", err);
    return rawHtml;
  }
}

/**
 * Browser-side helper that synchronizes `questionConfig` and `essayScoreDistribution`
 * directly from a saved/existing Specs HTML table (+ optional Official Exam HTML)
 * so loading a saved exam never retains stale default config (e.g. phantom Điền khuyết
 * or mismatched essay score distribution).
 */
export function deriveQuestionConfigFromSpecsHtml(
  specsHtml: string,
  examHtml?: string,
  fallbackConfig?: QuestionConfig,
  fallbackEssayDist?: { biet: number[]; hieu: number[]; van_dung: number[] }
): {
  questionConfig: QuestionConfig;
  essayScoreDistribution: { biet: number[]; hieu: number[]; van_dung: number[] };
} | null {
  if (!specsHtml || typeof DOMParser === "undefined") return null;
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(specsHtml, "text/html");
    const table = doc.querySelector("table");
    if (!table) return null;

    const DATA_TYPE_MAP: Record<string, QuestionTypeKey> = {
      type1: "type1",
      mcq: "type1",
      type2: "type2",
      true_false: "type2",
      type3: "type3",
      matching: "type3",
      type4: "type4",
      fill_blank: "type4",
      essay: "essay",
    };

    // 1. Detect active question types in order from thead row 2
    const detectedTypes: QuestionTypeKey[] = [];
    const headerRows = Array.from(table.querySelectorAll("thead tr"));
    const rowsToInspect =
      headerRows.length >= 2
        ? headerRows
        : Array.from(table.querySelectorAll("tr")).slice(0, 3);

    for (const tr of rowsToInspect) {
      const cells = Array.from(tr.children);
      for (const cell of cells) {
        const attr = (cell.getAttribute("data-question-type") || "")
          .trim()
          .toLowerCase();
        const mapped = DATA_TYPE_MAP[attr];
        if (mapped && !detectedTypes.includes(mapped)) {
          detectedTypes.push(mapped);
        }
      }
    }

    if (detectedTypes.length === 0 && rowsToInspect.length >= 2) {
      const row2Cells = Array.from(rowsToInspect[1].children);
      for (const cell of row2Cells) {
        const colspan = parseInt(cell.getAttribute("colspan") || "1", 10);
        const txt = (cell.textContent || "").trim();
        if (colspan === 3 || /dạng\s+[ivx]+/i.test(txt)) {
          const inferred = inferQuestionTypeFromLabel(txt);
          if (inferred && !detectedTypes.includes(inferred)) {
            detectedTypes.push(inferred);
          }
        }
      }
    }

    if (detectedTypes.length === 0) return null;

    // 2. Parse explicit essay scores from examHtml (if available)
    const examEssayScores = new Map<number, number>();
    if (examHtml) {
      const examDoc = parser.parseFromString(examHtml, "text/html");
      const blocks = Array.from(
        examDoc.body.querySelectorAll("p, h1, h2, h3, h4, div, li")
      );
      for (const el of blocks) {
        const txt = (el.textContent || "").replace(/\s+/g, " ").trim();
        if (/^HƯỚNG\s*DẪN\s*CHẤM/i.test(txt) && txt.length < 180) break;
        const qm = txt.match(/^Câu\s*(\d+)\s*[\.\:\(]/i);
        if (!qm) continue;
        const sm = txt.match(/\(\s*(\d+(?:[.,]\d+)?)\s*(?:điểm|đ)\s*\)/i);
        if (sm) {
          const val = parseFloat(sm[1].replace(",", "."));
          if (Number.isFinite(val) && val > 0 && val <= 10) {
            examEssayScores.set(parseInt(qm[1], 10), Math.round(val * 100) / 100);
          }
        }
      }
    }

    // 3. Build 2D occupancy grid for tbody rows so rowspan is respected
    const tbodyRows = Array.from(table.querySelectorAll("tbody tr")).filter(
      (tr) => {
        if (tr.closest("table") !== table) return false;
        const t = (tr.textContent || "").toLowerCase();
        return (
          !t.includes("tổng số câu") &&
          !t.includes("tổng điểm") &&
          !t.includes("tỉ lệ %") &&
          !t.includes("tỷ lệ %")
        );
      }
    );
    if (tbodyRows.length === 0) return null;

    const totalSlotCols = detectedTypes.length * 3;
    const grid: Array<Array<Element | null>> = Array.from(
      { length: tbodyRows.length },
      () => []
    );

    tbodyRows.forEach((tr, r) => {
      let col = 0;
      for (const cell of Array.from(tr.children)) {
        while (grid[r][col]) col++;
        const cs = Math.max(1, parseInt(cell.getAttribute("colspan") || "1", 10) || 1);
        const rs = Math.max(1, parseInt(cell.getAttribute("rowspan") || "1", 10) || 1);
        for (let dr = 0; dr < rs && r + dr < tbodyRows.length; dr++) {
          for (let dc = 0; dc < cs; dc++) {
            grid[r + dr][col + dc] = dr === 0 && dc === 0 ? cell : null;
          }
        }
        col += cs;
      }
    });

    const derivedConfig: QuestionConfig = {
      type1: { biet: 0, hieu: 0, van_dung: 0 },
      type2: { biet: 0, hieu: 0, van_dung: 0 },
      type3: { biet: 0, hieu: 0, van_dung: 0 },
      type4: { biet: 0, hieu: 0, van_dung: 0 },
      essay: { biet: 0, hieu: 0, van_dung: 0 },
    };
    const essayTokensByLevel: Record<
      "biet" | "hieu" | "van_dung",
      Array<{ num: number; score: number | null }>
    > = {
      biet: [],
      hieu: [],
      van_dung: [],
    };

    let totalFound = 0;
    for (let r = 0; r < tbodyRows.length; r++) {
      const rowCells = grid[r];
      const slotStartCol = Math.max(4, rowCells.length - totalSlotCols);
      for (let ti = 0; ti < detectedTypes.length; ti++) {
        const typeKey = detectedTypes[ti];
        for (let li = 0; li < 3; li++) {
          const levelKey = LEVEL_ORDER[li].level;
          const cell = rowCells[slotStartCol + ti * 3 + li];
          if (!cell) continue;
          const txt = (cell.textContent || "").replace(/\u00a0/g, " ").trim();
          if (!txt || txt === "-" || txt === "0") continue;
          const tokens =
            txt.match(/(?:C|Câu\s*)\d+\*?(?:\s*\([^)]*\))?/gi) ||
            (/^\d+$/.test(txt)
              ? Array.from({ length: parseInt(txt, 10) }, (_, i) => `Q${i + 1}`)
              : []);
          for (const tok of tokens) {
            derivedConfig[typeKey][levelKey] += 1;
            totalFound += 1;
            if (typeKey === "essay") {
              const nm = tok.match(/\d+/);
              const num = nm ? parseInt(nm[0], 10) : 0;
              const sm = tok.match(/(\d+(?:[.,]\d+)?)\s*(?:đ|điểm)/i);
              const parsedScore = sm
                ? parseFloat(sm[1].replace(",", "."))
                : num > 0 && examEssayScores.has(num)
                  ? examEssayScores.get(num)!
                  : null;
              essayTokensByLevel[levelKey].push({ num, score: parsedScore });
            }
          }
        }
      }
    }

    if (totalFound === 0) return null;

    const derivedEssayDist: { biet: number[]; hieu: number[]; van_dung: number[] } = {
      biet: [],
      hieu: [],
      van_dung: [],
    };
    (["biet", "hieu", "van_dung"] as const).forEach((lvl) => {
      const list = essayTokensByLevel[lvl].sort((a, b) => a.num - b.num);
      const fb = fallbackEssayDist?.[lvl] || [];
      derivedEssayDist[lvl] = list.map((item, idx) => {
        if (item.num > 0 && examEssayScores.has(item.num)) {
          return examEssayScores.get(item.num)!;
        }
        if (typeof item.score === "number" && item.score > 0) {
          return item.score;
        }
        return typeof fb[idx] === "number" && fb[idx] > 0 ? fb[idx] : 1.0;
      });
    });

    return {
      questionConfig: derivedConfig,
      essayScoreDistribution: derivedEssayDist,
    };
  } catch {
    return fallbackConfig
      ? {
          questionConfig: fallbackConfig,
          essayScoreDistribution: fallbackEssayDist || {
            biet: [],
            hieu: [],
            van_dung: [],
          },
        }
      : null;
  }
}

