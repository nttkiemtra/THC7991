import * as cheerio from "cheerio";
import type { Element } from "domhandler";
import type { InputData, QuestionConfig } from "../types.ts";
import {
  getActiveQuestionTypes,
  buildSlotOrderForTypes,
  inferQuestionTypeFromLabel,
  getMatrixColWidths,
  getSpecsColWidths,
  createEmptySlotMap,
  formatActiveQuestionSummary,
  QUESTION_TYPE_ORDER,
  LEVEL_ORDER,
  type ActiveQuestionTypeInfo,
  type QuestionTypeKey,
  type QuestionLevelKey,
  type KeyedSlotMap,
} from "../utils/questionTypeUtils.ts";
import {
  formatExamTitleHeading,
  formatSubjectGradeLine,
  getSchoolLevelPrefix,
  normalizeGradeLabel,
  sanitizeVietnameseHtml,
  sanitizeVietnameseText,
} from "../utils/textSanitizer.ts";

export interface QuestionSpecEntry {
  num: number;
  code: string;
  type: keyof QuestionConfig;
  level: QuestionLevelKey;
  levelCode: "NB" | "TH" | "VD";
  levelLabel: string;
  lessonName: string;
  topicName: string;
  score: number;
  specRequirement?: string;
}

const BORDER_CSS = "1px solid #000000";

function getEffectiveActiveTypes(config?: QuestionConfig | null): ActiveQuestionTypeInfo[] {
  const active = getActiveQuestionTypes(config);
  if (active.length > 0) return active;
  return getActiveQuestionTypes({
    type1: { biet: 1, hieu: 0, van_dung: 0 },
    type2: { biet: 0, hieu: 0, van_dung: 0 },
    type3: { biet: 0, hieu: 0, van_dung: 0 },
    type4: { biet: 0, hieu: 0, van_dung: 0 },
    essay: { biet: 0, hieu: 0, van_dung: 0 },
  });
}

function escapeHtmlText(text: string): string {
  return (text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function normalizeMatchKey(text: string): string {
  return (text || "")
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function formatScore(num: number): string {
  const rounded = Math.round(num * 100) / 100;
  if (Number.isInteger(rounded)) return `${rounded}.0`;
  return String(rounded);
}

function formatPercent(points: number, totalPoints = 10): string {
  if (totalPoints <= 0) return "0%";
  const pct = Math.round((points / totalPoints) * 1000) / 10;
  return `${pct}%`;
}

function isFooterRowText(text: string): boolean {
  const lower = text.replace(/\u00a0/g, " ").toLowerCase().trim();
  return (
    lower.includes("tổng số câu") ||
    lower.includes("tổng điểm") ||
    lower.includes("tỉ lệ %") ||
    lower.includes("tỷ lệ %") ||
    lower.includes("tổng cộng")
  );
}

function parseSlotTokens(cellText: string): string[] {
  const cleaned = cellText.replace(/\u00a0/g, " ").trim();
  if (!cleaned || cleaned === "-" || cleaned === "0" || cleaned === "0.0") return [];

  // Handle plain integer count if AI put "2" instead of "C1, C2"
  if (/^\d+$/.test(cleaned)) {
    const n = parseInt(cleaned, 10);
    return Array.from({ length: Math.min(n, 50) }, (_, i) => `Q${i + 1}`);
  }

  // Match question tokens like C1, C13*, C17 (1.5đ), Câu 1
  const matches = cleaned.match(/(?:C|Câu\s*)\d+\*?(?:\s*\([^)]*\))?/gi);
  if (matches && matches.length > 0) {
    return matches.map((m) => m.trim());
  }

  return cleaned
    .split(/[,;\n]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && s !== "0");
}

function buildColgroupHtml(widths: string[]): string {
  return `<colgroup>${widths.map((w) => `<col style="width:${w};" />`).join("")}</colgroup>`;
}

function formatSlotCodesHtml(codes: string[]): string {
  if (!codes || codes.length === 0) return "";
  return codes
    .map((code) => {
      const m = code.match(/^((?:C|Câu\s*)\d+\*?)\s*(\([^)]*\))$/i);
      if (m) {
        return `<span style="white-space:nowrap;">${m[1]}</span> <span style="white-space:nowrap; font-size:9.5pt;">${m[2]}</span>`;
      }
      return `<span style="white-space:nowrap;">${code}</span>`;
    })
    .join(", ");
}

function computePointsForSlot(typeKey: QuestionTypeKey, codes: string[]): number {
  const cnt = codes.length;
  if (cnt <= 0) return 0;
  if (typeKey === "type1") return cnt * 0.25;
  if (typeKey === "type2" || typeKey === "type3" || typeKey === "type4") return cnt * 1.0;
  return codes.reduce((acc, c) => {
    const m = c.match(/(\d+(?:\.\d+)?)\s*đ/i);
    return acc + (m ? parseFloat(m[1]) : 0);
  }, 0);
}

/**
 * 2D rowspan/colspan-aware grid cell representation for safe HTML table parsing.
 */
interface GridCellRef {
  el: Element;
  isOrigin: boolean;
  colSpan: number;
  rowSpan: number;
}

interface ParsedGridRow {
  tr: Element;
  isHeader: boolean;
  isFooter: boolean;
  directCells: Element[];
  cells: Array<GridCellRef | null>;
}

function parseTableTo2DGrid(
  $: cheerio.CheerioAPI,
  table: cheerio.Cheerio<Element>
): ParsedGridRow[] {
  const trList = table
    .find("tr")
    .toArray()
    .filter((tr) => $(tr).closest("table")[0] === table[0]);

  const occupied: Array<Array<GridCellRef | null>> = Array.from(
    { length: trList.length },
    () => []
  );

  const result: ParsedGridRow[] = [];

  for (let r = 0; r < trList.length; r++) {
    const tr = trList[r];
    const $tr = $(tr);
    const directCells = $tr.children("td, th").toArray();
    const inThead = $tr.closest("thead").length > 0;
    const allTh =
      directCells.length > 0 &&
      directCells.every((c) => c.tagName.toLowerCase() === "th");
    const isFooter =
      !inThead &&
      !allTh &&
      ($tr.closest("tfoot").length > 0 || isFooterRowText($tr.text()));
    const isHeader = inThead || (allTh && result.every((prev) => prev.isHeader));

    let colCursor = 0;
    for (const cell of directCells) {
      while (occupied[r][colCursor]) {
        colCursor++;
      }
      const rawColSpan = Math.max(1, parseInt($(cell).attr("colspan") || "1", 10) || 1);
      const rawRowSpan = Math.max(1, parseInt($(cell).attr("rowspan") || "1", 10) || 1);
      // Never let a body cell span into footer rows
      const maxRowSpan = Math.min(rawRowSpan, trList.length - r);

      for (let dr = 0; dr < maxRowSpan; dr++) {
        const targetRow = r + dr;
        if (dr > 0 && !isHeader) {
          const targetTr = trList[targetRow];
          const $targetTr = $(targetTr);
          if ($targetTr.closest("tfoot").length > 0 || isFooterRowText($targetTr.text())) {
            break;
          }
        }
        for (let dc = 0; dc < rawColSpan; dc++) {
          if (!occupied[targetRow][colCursor + dc]) {
            occupied[targetRow][colCursor + dc] = {
              el: cell,
              isOrigin: dr === 0 && dc === 0,
              colSpan: rawColSpan,
              rowSpan: maxRowSpan,
            };
          }
        }
      }
      colCursor += rawColSpan;
    }

    result.push({
      tr,
      isHeader,
      isFooter,
      directCells,
      cells: occupied[r],
    });
  }

  return result;
}

/**
 * Detects which QuestionTypeKey corresponds to each 3-column group in an incoming table.
 * NEVER uses QUESTION_TYPE_ORDER.slice(0, cnt) because disabling an earlier type (e.g. type4)
 * would mis-map essay onto type4. Always resolves by header label or fallbackActiveTypes.
 */
function detectIncomingTableTypeMapping(
  $: cheerio.CheerioAPI,
  table: cheerio.Cheerio<Element>,
  kind: "matrix" | "specs",
  fallbackActiveTypes: ActiveQuestionTypeInfo[]
): QuestionTypeKey[] {
  const headerRows = table.find("thead tr").toArray();
  const rowsToCheck =
    headerRows.length >= 2 ? headerRows : table.find("tr").toArray().slice(0, 3);

  // 1. Primary: Inspect row 2 Dạng headers by semantic label (Trắc nghiệm, Đúng/Sai, Ghép nối, Điền khuyết, Tự luận)
  if (rowsToCheck.length >= 2) {
    const row2Cells = $(rowsToCheck[1]).children("th, td").toArray();
    const dangCells = row2Cells.filter((c) => {
      const colspan = parseInt($(c).attr("colspan") || "1", 10);
      const txt = $(c).text();
      return colspan === 3 || /dạng\s+[ivx]+/i.test(txt);
    });

    if (dangCells.length >= 1 && dangCells.length <= 5) {
      const inferred = dangCells.map((c) => inferQuestionTypeFromLabel($(c).text()));
      if (inferred.every((k): k is QuestionTypeKey => k !== null)) {
        return inferred;
      }
      if (dangCells.length === fallbackActiveTypes.length) {
        return fallbackActiveTypes.map((t) => t.key);
      }
    }
  }

  // 2. Fallback: inspect row 1 "Mức độ nhận thức" / "Số câu hỏi" colspan
  if (rowsToCheck.length >= 1) {
    const row1Cells = $(rowsToCheck[0]).children("th, td").toArray();
    for (const c of row1Cells) {
      const txt = $(c).text().toLowerCase();
      if (txt.includes("mức độ nhận thức") || txt.includes("số câu hỏi")) {
        const span = parseInt($(c).attr("colspan") || "0", 10);
        if (span === 15) return [...QUESTION_TYPE_ORDER];
        if (span > 0 && span % 3 === 0) {
          const cnt = span / 3;
          if (cnt === fallbackActiveTypes.length) {
            return fallbackActiveTypes.map((t) => t.key);
          }
          // Prefer matching active types first before appending remaining canonical types
          const fallbackKeys = fallbackActiveTypes.map((t) => t.key);
          if (cnt < fallbackKeys.length) return fallbackKeys.slice(0, cnt);
          const extra = QUESTION_TYPE_ORDER.filter((k) => !fallbackKeys.includes(k));
          return [...fallbackKeys, ...extra].slice(0, cnt);
        }
      }
    }
  }

  // 3. Fallback: inspect body row length
  const bodyRows = table
    .find("tr")
    .toArray()
    .filter((tr) => {
      const $tr = $(tr);
      if ($tr.closest("thead, tfoot").length > 0) return false;
      if (isFooterRowText($tr.text())) return false;
      const cells = $tr.children("td, th").toArray();
      return cells.length > 0 && !cells.every((c) => c.tagName.toLowerCase() === "th");
    });

  if (bodyRows.length > 0) {
    const maxCells = Math.max(
      ...bodyRows.map((tr) => $(tr).children("td, th").length)
    );
    const fixedOverhead = kind === "matrix" ? 7 : 4;
    const slotCount = maxCells - fixedOverhead;
    if (slotCount === 15) return [...QUESTION_TYPE_ORDER];
    if (slotCount > 0 && slotCount % 3 === 0) {
      const cnt = slotCount / 3;
      if (cnt === fallbackActiveTypes.length) {
        return fallbackActiveTypes.map((t) => t.key);
      }
    }
  }

  return fallbackActiveTypes.map((t) => t.key);
}

function buildMatrixHeaderHtml(activeTypes: ActiveQuestionTypeInfo[]): string {
  const widths = getMatrixColWidths(activeTypes.length);
  const topicW = widths[1];
  const lessonW = widths[2];
  const slotW = widths[3];
  const activeSlots = buildSlotOrderForTypes(activeTypes);
  const slotColSpan = activeTypes.length * 3;

  return `<thead>
    <tr style="background-color:#f2f2f2; font-weight:bold; text-align:center;">
      <th rowspan="3" style="padding:2pt 1.5pt; border:${BORDER_CSS}; width:3%; text-align:center; vertical-align:middle; white-space:nowrap; word-break:normal; overflow-wrap:normal; font-size:9.5pt;">TT</th>
      <th rowspan="3" style="padding:2pt 3pt; border:${BORDER_CSS}; width:${topicW}; text-align:center; vertical-align:middle; font-size:9.5pt;">Chủ đề</th>
      <th rowspan="3" style="padding:2pt 3pt; border:${BORDER_CSS}; width:${lessonW}; text-align:center; vertical-align:middle; font-size:9.5pt;">Nội dung/Đơn vị kiến thức</th>
      <th colspan="${slotColSpan}" style="padding:2pt 3pt; border:${BORDER_CSS}; text-align:center; vertical-align:middle; font-size:9.5pt;">Mức độ nhận thức</th>
      <th colspan="3" style="padding:2pt 1.5pt; border:${BORDER_CSS}; text-align:center; vertical-align:middle; white-space:nowrap; word-break:normal; font-size:9.5pt;">Tổng</th>
      <th rowspan="3" style="padding:2pt 1.5pt; border:${BORDER_CSS}; width:7.5%; text-align:center; vertical-align:middle; white-space:nowrap; word-break:normal; overflow-wrap:normal; font-size:9.5pt;">Tỉ lệ % điểm</th>
    </tr>
    <tr style="background-color:#f2f2f2; font-weight:bold; text-align:center;">
      ${activeTypes
        .map(
          (t) =>
            `<th colspan="3" data-question-type="${t.id}" style="padding:2pt 2pt; border:${BORDER_CSS}; text-align:center; vertical-align:middle; font-size:9.5pt;">${t.dangLabel}<br>(${t.shortName})</th>`
        )
        .join("")}
      <th rowspan="2" style="padding:2pt 1.5pt; border:${BORDER_CSS}; width:3.8%; background-color:#e0f2fe; text-align:center; vertical-align:middle; white-space:nowrap; word-break:normal; overflow-wrap:normal; font-size:9.5pt;">Biết</th>
      <th rowspan="2" style="padding:2pt 1.5pt; border:${BORDER_CSS}; width:3.8%; background-color:#f0fdf4; text-align:center; vertical-align:middle; white-space:nowrap; word-break:normal; overflow-wrap:normal; font-size:9.5pt;">Hiểu</th>
      <th rowspan="2" style="padding:2pt 1.5pt; border:${BORDER_CSS}; width:3.8%; background-color:#fefce8; text-align:center; vertical-align:middle; white-space:nowrap; word-break:normal; overflow-wrap:normal; font-size:9.5pt;">VD</th>
    </tr>
    <tr style="background-color:#f2f2f2; font-weight:bold; text-align:center;">
      ${activeSlots
        .map(
          (s) =>
            `<th data-question-type="${s.id}" data-level="${s.levelCode}" style="padding:2pt 1.5pt; border:${BORDER_CSS}; width:${slotW}; background-color:${s.bgColor}; text-align:center; vertical-align:middle; white-space:nowrap; word-break:normal; overflow-wrap:normal; font-size:9.5pt;">${s.level === "biet" ? "Biết" : s.level === "hieu" ? "Hiểu" : "VD"}</th>`
        )
        .join("")}
    </tr>
  </thead>`;
}

function buildSpecsHeaderHtml(activeTypes: ActiveQuestionTypeInfo[]): string {
  const widths = getSpecsColWidths(activeTypes.length);
  const topicW = widths[1];
  const lessonW = widths[2];
  const specW = widths[3];
  const slotW = widths[4];
  const activeSlots = buildSlotOrderForTypes(activeTypes);
  const slotColSpan = activeTypes.length * 3;

  return `<thead>
    <tr style="background-color:#f2f2f2; font-weight:bold; text-align:center;">
      <th rowspan="3" style="padding:2pt 1.5pt; border:${BORDER_CSS}; width:3%; text-align:center; vertical-align:middle; white-space:nowrap; word-break:normal; overflow-wrap:normal; font-size:9.5pt;">TT</th>
      <th rowspan="3" style="padding:2pt 3pt; border:${BORDER_CSS}; width:${topicW}; text-align:center; vertical-align:middle; font-size:9.5pt;">Chủ đề</th>
      <th rowspan="3" style="padding:2pt 3pt; border:${BORDER_CSS}; width:${lessonW}; text-align:center; vertical-align:middle; font-size:9.5pt;">Nội dung/Đơn vị kiến thức</th>
      <th rowspan="3" style="padding:2pt 3pt; border:${BORDER_CSS}; width:${specW}; text-align:center; vertical-align:middle; font-size:9.5pt;">Mức độ kiểm tra, đánh giá</th>
      <th colspan="${slotColSpan}" style="padding:2pt 3pt; border:${BORDER_CSS}; text-align:center; vertical-align:middle; font-size:9.5pt;">Số câu hỏi theo mức độ nhận thức</th>
    </tr>
    <tr style="background-color:#f2f2f2; font-weight:bold; text-align:center;">
      ${activeTypes
        .map(
          (t) =>
            `<th colspan="3" data-question-type="${t.id}" style="padding:2pt 2pt; border:${BORDER_CSS}; text-align:center; vertical-align:middle; font-size:9.5pt;">${t.dangLabel}<br>(${t.shortName})</th>`
        )
        .join("")}
    </tr>
    <tr style="background-color:#f2f2f2; font-weight:bold; text-align:center;">
      ${activeSlots
        .map(
          (s) =>
            `<th data-question-type="${s.id}" data-level="${s.levelCode}" style="padding:2pt 1.5pt; border:${BORDER_CSS}; width:${slotW}; background-color:${s.bgColor}; text-align:center; vertical-align:middle; white-space:nowrap; word-break:normal; overflow-wrap:normal; font-size:9.5pt;">${s.level === "biet" ? "Biết" : s.level === "hieu" ? "Hiểu" : "VD"}</th>`
        )
        .join("")}
    </tr>
  </thead>`;
}

interface StructuredMatrixRow {
  topicName: string;
  lessonName: string;
  slotCounts: KeyedSlotMap<number>;
  slotCodes: KeyedSlotMap<string[]>;
}

interface StructuredSpecsRow {
  topicName: string;
  lessonName: string;
  specHtml: string;
  slotCodes: KeyedSlotMap<string[]>;
}

function getFallbackLessons(data: InputData, selectedLessonIdsList: string[]) {
  const idSet = new Set(selectedLessonIdsList);
  const rows: {
    topic: string;
    lesson: string;
    objectives?: { biet?: string; hieu?: string; van_dung?: string };
  }[] = [];
  (data.chapters || []).forEach((c) => {
    const active = (c.lessons || []).filter((l) => idSet.has(l.id));
    active.forEach((l) =>
      rows.push({
        topic: c.name,
        lesson: l.name,
        objectives: l.objectives,
      })
    );
  });
  return rows;
}

/**
 * Extracts structured Matrix rows using 2D rowspan-aware coordinates and semantic QuestionTypeKey mapping.
 * Also self-heals rows where AI omitted TT/Chủ đề due to a miscounted rowspan.
 */
function parseMatrixStructuredRows(
  $: cheerio.CheerioAPI,
  table: cheerio.Cheerio<Element>,
  fallbackActiveTypes: ActiveQuestionTypeInfo[]
): StructuredMatrixRow[] {
  const incomingTypes = detectIncomingTableTypeMapping(
    $,
    table,
    "matrix",
    fallbackActiveTypes
  );
  const incomingSlotCount = incomingTypes.length * 3;
  const expectedTotalCols = 3 + incomingSlotCount + 4;
  const grid = parseTableTo2DGrid($, table);

  const rows: StructuredMatrixRow[] = [];
  let lastTopicName = "";

  for (const gRow of grid) {
    if (gRow.isHeader || gRow.isFooter) continue;
    if (gRow.directCells.length === 0) continue;

    // Extract visual cells (handling missing TT / Chủ đề when AI miscounted rowspan)
    let visualCells = [...gRow.cells];
    const visualLen = visualCells.length;

    // Check if row is 5-type body inside a 4-type table or vice versa
    let rowTypes = incomingTypes;
    let rowSlotCount = incomingSlotCount;
    let rowExpectedCols = expectedTotalCols;

    if (
      visualLen === 22 &&
      incomingTypes.length !== 5 &&
      gRow.directCells.length >= 19
    ) {
      rowTypes = [...QUESTION_TYPE_ORDER];
      rowSlotCount = 15;
      rowExpectedCols = 22;
    }

    // If visual row is shorter by 1 or 2 columns than expected (broken rowspan omitted TT / Chủ đề),
    // left-pad with null so the lesson name aligns at col 2 and slots align at col 3!
    const deficit = rowExpectedCols - visualLen;
    if ((deficit === 1 || deficit === 2) && gRow.directCells.length >= rowSlotCount + 1) {
      const firstText = (visualCells[0]?.el ? $(visualCells[0].el).text() : "").trim();
      const looksLikeTtNumber = /^\d+$/.test(firstText);
      if (!looksLikeTtNumber) {
        visualCells = [...Array(deficit).fill(null), ...visualCells];
      }
    }

    // Skip rows that still don't have enough cells for lesson + slots
    if (visualCells.length < 3 + rowSlotCount) continue;

    const topicText = visualCells[1]?.el
      ? $(visualCells[1].el).text().replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim()
      : "";
    if (topicText) {
      lastTopicName = topicText;
    }
    const lessonText = visualCells[2]?.el
      ? $(visualCells[2].el).text().replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim()
      : "";

    if (!lessonText && !lastTopicName) continue;

    const slotCounts = createEmptySlotMap<number>(() => 0);
    const slotCodes = createEmptySlotMap<string[]>(() => []);

    const hasEssayFallback = fallbackActiveTypes.some((t) => t.key === "essay");

    for (let tIdx = 0; tIdx < rowTypes.length; tIdx++) {
      const typeKey = rowTypes[tIdx];
      for (let lIdx = 0; lIdx < LEVEL_ORDER.length; lIdx++) {
        const levelKey = LEVEL_ORDER[lIdx].level;
        const colIdx = 3 + tIdx * 3 + lIdx;
        const cellRef = visualCells[colIdx];
        const rawText = cellRef?.el ? $(cellRef.el).text() : "";
        const tokens = parseSlotTokens(rawText);
        for (const tok of tokens) {
          const isEssayScoredToken = /\(\s*\d+(?:\.\d+)?\s*đ\s*\)/i.test(tok);
          const targetTypeKey: QuestionTypeKey =
            isEssayScoredToken && hasEssayFallback ? "essay" : typeKey;
          slotCodes[targetTypeKey][levelKey].push(tok);
          slotCounts[targetTypeKey][levelKey] += 1;
        }
      }
    }

    rows.push({
      topicName: lastTopicName || "Chủ đề",
      lessonName: lessonText || lastTopicName || "Bài học",
      slotCounts,
      slotCodes,
    });
  }

  return rows;
}

/**
 * Extracts structured Specs rows using 2D rowspan-aware coordinates and semantic QuestionTypeKey mapping.
 */
function parseSpecsStructuredRows(
  $: cheerio.CheerioAPI,
  table: cheerio.Cheerio<Element>,
  fallbackActiveTypes: ActiveQuestionTypeInfo[]
): StructuredSpecsRow[] {
  const incomingTypes = detectIncomingTableTypeMapping(
    $,
    table,
    "specs",
    fallbackActiveTypes
  );
  const incomingSlotCount = incomingTypes.length * 3;
  const expectedTotalCols = 4 + incomingSlotCount;
  const grid = parseTableTo2DGrid($, table);

  const rows: StructuredSpecsRow[] = [];
  let lastTopicName = "";

  for (const gRow of grid) {
    if (gRow.isHeader || gRow.isFooter) continue;
    if (gRow.directCells.length === 0) continue;

    let visualCells = [...gRow.cells];
    let rowTypes = incomingTypes;
    let rowSlotCount = incomingSlotCount;
    let rowExpectedCols = expectedTotalCols;

    if (
      visualCells.length === 19 &&
      incomingTypes.length !== 5 &&
      gRow.directCells.length >= 16
    ) {
      rowTypes = [...QUESTION_TYPE_ORDER];
      rowSlotCount = 15;
      rowExpectedCols = 19;
    }

    const deficit = rowExpectedCols - visualCells.length;
    if ((deficit === 1 || deficit === 2) && gRow.directCells.length >= rowSlotCount + 2) {
      const firstText = (visualCells[0]?.el ? $(visualCells[0].el).text() : "").trim();
      if (!/^\d+$/.test(firstText)) {
        visualCells = [...Array(deficit).fill(null), ...visualCells];
      }
    }

    if (visualCells.length < 4 + rowSlotCount) continue;

    const topicText = visualCells[1]?.el
      ? $(visualCells[1].el).text().replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim()
      : "";
    if (topicText) {
      lastTopicName = topicText;
    }

    const lessonText = visualCells[2]?.el
      ? $(visualCells[2].el).text().replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim()
      : "";
    const specHtml = visualCells[3]?.el ? ($(visualCells[3].el).html() || "").trim() : "";

    if (!lessonText && !specHtml) continue;

    const slotCodes = createEmptySlotMap<string[]>(() => []);

    for (let tIdx = 0; tIdx < rowTypes.length; tIdx++) {
      const typeKey = rowTypes[tIdx];
      for (let lIdx = 0; lIdx < LEVEL_ORDER.length; lIdx++) {
        const levelKey = LEVEL_ORDER[lIdx].level;
        const colIdx = 4 + tIdx * 3 + lIdx;
        const cellRef = visualCells[colIdx];
        const rawText = cellRef?.el ? $(cellRef.el).text() : "";
        const tokens = parseSlotTokens(rawText);
        if (tokens.length > 0) {
          slotCodes[typeKey][levelKey].push(...tokens);
        }
      }
    }

    rows.push({
      topicName: lastTopicName || "Chủ đề",
      lessonName: lessonText || lastTopicName || "Bài học",
      specHtml,
      slotCodes,
    });
  }

  return rows;
}

function groupRowsByContiguousTopic<T extends { topicName: string }>(
  rows: T[]
): Array<{ topicName: string; items: T[] }> {
  const groups: Array<{ topicName: string; items: T[] }> = [];
  for (const row of rows) {
    const key = normalizeMatchKey(row.topicName);
    const prev = groups[groups.length - 1];
    if (prev && normalizeMatchKey(prev.topicName) === key) {
      prev.items.push(row);
    } else {
      groups.push({ topicName: row.topicName, items: [row] });
    }
  }
  return groups;
}

function getRowQuestionTotal(
  slotCounts: KeyedSlotMap<number>,
  activeTypes: ActiveQuestionTypeInfo[]
): number {
  let total = 0;
  for (const t of activeTypes) {
    for (const lvl of LEVEL_ORDER) {
      total += slotCounts[t.key][lvl.level];
    }
  }
  return total;
}

/**
 * Removes stale AI-generated breakdown lines (e.g. "8 (TN) + 2 (ĐS) + 1 (GN) + 2 (TL) = 13 câu")
 * outside the Matrix table and appends a single dynamically computed right-aligned summary line.
 */
function syncMatrixSummaryParagraph(
  $: cheerio.CheerioAPI,
  table: cheerio.Cheerio<Element>,
  summaryText: string
): void {
  const breakdownPattern = /\d+\s*\((?:TN|ĐS|GN|ĐK|TL)\)[\s\S]*?(?:=\s*\d+\s*câu|câu)/i;

  $("p, div, span").each((_, el) => {
    const $el = $(el);
    if ($el.closest("table").length > 0) return;
    if ($el.find("table").length > 0) return;
    if ($el.hasClass("matrix-question-summary")) {
      $el.remove();
      return;
    }
    const text = $el.text().replace(/\u00a0/g, " ").trim();
    if (breakdownPattern.test(text) && text.length < 220) {
      $el.remove();
    }
  });

  const summaryHtml = `<p class="matrix-question-summary" style="text-align:right; font-family:'Times New Roman', serif; font-size:9.5pt; line-height:1.1; color:#000000; margin:4pt 0 0 0;"><strong>Tổng số câu:</strong> ${summaryText}</p>`;
  table.after(summaryHtml);
}

/**
 * Synchronizes non-table heading/title elements (e.g. MA TRẬN ĐỀ KIỂM TRA..., MÔN: ... - LỚP X)
 * against `InputData` SSOT so stale grade/examType labels from AI never persist.
 */
function syncNonTableDocumentHeaders(
  $: cheerio.CheerioAPI,
  data: InputData
): void {
  const gradeInfo = normalizeGradeLabel(data.grade);
  const canonicalTitle = formatExamTitleHeading(data.examType);
  const canonicalSubjectGrade = formatSubjectGradeLine(data.subject, data.grade);

  $("h1, h2, h3, h4, p, div").each((_, el) => {
    const $el = $(el);
    if ($el.closest("table").length > 0) return;
    if ($el.find("table").length > 0) return;
    const tag = el.tagName?.toLowerCase();
    if ((tag === "div" || tag === "p") && $el.children("h1, h2, h3, h4, p, div").length > 0) {
      return;
    }
    const rawHtml = $el.html() || "";
    if (!rawHtml.trim()) return;

    let updated = rawHtml;
    if (gradeInfo.lopUpper) {
      updated = updated.replace(/(?<![\p{L}\p{N}])LỚP\s+(?:1[0-2]|[1-9])(?![\p{L}\p{N}])/gu, gradeInfo.lopUpper);
      updated = updated.replace(/(?<![\p{L}\p{N}])Lớp\s+(?:1[0-2]|[1-9])(?![\p{L}\p{N}])/gu, gradeInfo.display);
      updated = updated.replace(/(?<![\p{L}\p{N}])KHỐI\s+(?:1[0-2]|[1-9])(?![\p{L}\p{N}])/gu, gradeInfo.khoiUpper);
    }
    if (/BÀI\s+KIỂM\s+TRA|KIỂM\s+TRA\s+KIỂM\s+TRA/i.test(updated)) {
      updated = updated.replace(
        /(?:BÀI\s+)?(?:KIỂM\s+TRA\s+)+[^\n<]{0,60}/gi,
        (m) => {
          if (/MA\s+TRẬN|BẢNG\s+ĐẶC\s+TẢ|HƯỚNG\s+DẪN/i.test(m)) {
            return m.replace(/KIỂM\s+TRA\s+KIỂM\s+TRA/gi, "KIỂM TRA");
          }
          if (/^BÀI\s+KIỂM\s+TRA/i.test(m)) {
            return canonicalTitle;
          }
          return m.replace(/KIỂM\s+TRA\s+KIỂM\s+TRA/gi, "KIỂM TRA");
        }
      );
    }
    if (/MÔN\s*:/i.test($el.text())) {
      updated = updated.replace(
        /MÔN\s*:\s*[^<\n]+/gi,
        canonicalSubjectGrade
      );
    }
    if (updated !== rawHtml) {
      $el.html(updated);
    }
  });
}

export function reconcileMatrixHtml(
  matrixHtml: string,
  data: InputData,
  selectedLessonIdsList: string[]
): string {
  const activeTypes = getEffectiveActiveTypes(data.questionConfig);
  const activeTypeKeys = new Set<QuestionTypeKey>(activeTypes.map((t) => t.key));

  const $ = cheerio.load(matrixHtml || "");
  let table = $("table").first();

  if (table.length === 0) {
    const fallbackRows = getFallbackLessons(data, selectedLessonIdsList);
    const trailingEmptyCount = activeTypes.length * 3 + 4;
    const rowsHtml = fallbackRows
      .map(
        (r, i) => `<tr>
          <td style="padding:2pt 3pt; border:${BORDER_CSS}; text-align:center;">${i + 1}</td>
          <td style="padding:2pt 3pt; border:${BORDER_CSS}; font-weight:bold;">${escapeHtmlText(r.topic)}</td>
          <td style="padding:2pt 3pt; border:${BORDER_CSS};">${escapeHtmlText(r.lesson)}</td>
          ${Array(trailingEmptyCount).fill(`<td style="padding:2pt 1.5pt; border:${BORDER_CSS}; text-align:center;"></td>`).join("")}
        </tr>`
      )
      .join("");
    const fallbackDoc = `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body><table border="1" cellspacing="0" cellpadding="0" style="border-collapse:collapse; width:100%; table-layout:fixed; font-family:'Times New Roman', serif; font-size:9.5pt;">${buildMatrixHeaderHtml(activeTypes)}<tbody>${rowsHtml}</tbody></table></body></html>`;
    return reconcileMatrixHtml(fallbackDoc, data, selectedLessonIdsList);
  }

  // 1. Parse incoming Matrix rows BEFORE modifying thead (2D rowspan-aware + semantic QuestionTypeKey)
  let rows = parseMatrixStructuredRows($, table, activeTypes);

  if (rows.length === 0) {
    const fallbackLessons = getFallbackLessons(data, selectedLessonIdsList);
    rows = fallbackLessons.map((r) => ({
      topicName: r.topic,
      lessonName: r.lesson,
      slotCounts: createEmptySlotMap<number>(() => 0),
      slotCodes: createEmptySlotMap<string[]>(() => []),
    }));
  }

  if (rows.length === 0) {
    return $.html();
  }

  // 2. Zero out any inactive question types so they never contribute counts or shift slots
  for (const row of rows) {
    for (const typeKey of QUESTION_TYPE_ORDER) {
      if (!activeTypeKeys.has(typeKey)) {
        for (const lvl of LEVEL_ORDER) {
          row.slotCounts[typeKey][lvl.level] = 0;
          row.slotCodes[typeKey][lvl.level] = [];
        }
      }
    }
  }

  // 3. Reconcile slot counts strictly per (activeType.key, level) against data.questionConfig
  for (const activeT of activeTypes) {
    for (const lvl of LEVEL_ORDER) {
      const target = Math.max(0, Number(data.questionConfig?.[activeT.key]?.[lvl.level]) || 0);
      let current = rows.reduce(
        (sum, row) => sum + row.slotCounts[activeT.key][lvl.level],
        0
      );

      // Trim excess from rows with highest count in this (type, level)
      while (current > target) {
        let bestRow = -1;
        let maxInSlot = 0;
        for (let r = rows.length - 1; r >= 0; r--) {
          const val = rows[r].slotCounts[activeT.key][lvl.level];
          if (val > maxInSlot) {
            maxInSlot = val;
            bestRow = r;
          }
        }
        if (bestRow === -1) break;
        rows[bestRow].slotCounts[activeT.key][lvl.level]--;
        current--;
      }

      // Add missing questions to rows with fewest total questions so all lessons stay covered
      while (current < target) {
        let bestRow = 0;
        let minTotal = Infinity;
        for (let r = 0; r < rows.length; r++) {
          const rowTotal = getRowQuestionTotal(rows[r].slotCounts, activeTypes);
          if (rowTotal < minTotal) {
            minTotal = rowTotal;
            bestRow = r;
          }
        }
        rows[bestRow].slotCounts[activeT.key][lvl.level]++;
        current++;
      }
    }
  }

  // 4. Lesson Coverage Constraint: Ensure EVERY lesson listed in Matrix has >= 1 question (> 0%)
  //    whenever total questions >= number of lessons (preserving exact column/type/level totals!).
  const totalConfiguredQuestions = activeTypes.reduce((sum, t) => sum + t.total, 0);
  if (totalConfiguredQuestions >= rows.length) {
    const donorTypePriority: QuestionTypeKey[] = [
      "type1",
      "type2",
      "type3",
      "type4",
      "essay",
    ].filter((k): k is QuestionTypeKey => activeTypeKeys.has(k as QuestionTypeKey));

    for (let r = 0; r < rows.length; r++) {
      if (getRowQuestionTotal(rows[r].slotCounts, activeTypes) > 0) continue;

      let transferred = false;
      // Try donating 1 question within the SAME (typeKey, levelKey) column from a row with >= 2 questions
      for (const typeKey of donorTypePriority) {
        let bestDonorRow = -1;
        let bestDonorLevel: QuestionLevelKey | null = null;
        let bestScore = -1;

        for (let d = 0; d < rows.length; d++) {
          if (d === r) continue;
          const donorRowTotal = getRowQuestionTotal(rows[d].slotCounts, activeTypes);
          if (donorRowTotal < 2) continue;

          for (const lvl of LEVEL_ORDER) {
            const slotVal = rows[d].slotCounts[typeKey][lvl.level];
            if (slotVal <= 0) continue;
            // Prefer donor with largest row total & largest slot count
            const priorityScore = donorRowTotal * 10 + slotVal;
            if (priorityScore > bestScore) {
              bestScore = priorityScore;
              bestDonorRow = d;
              bestDonorLevel = lvl.level;
            }
          }
        }

        if (bestDonorRow !== -1 && bestDonorLevel) {
          rows[bestDonorRow].slotCounts[typeKey][bestDonorLevel]--;
          rows[r].slotCounts[typeKey][bestDonorLevel]++;
          transferred = true;
          break;
        }
      }

      if (!transferred) break;
    }
  }

  // 5. Assign deterministic sequential codes C1..CN by looping strictly over activeTypes -> LEVEL_ORDER
  const essayDist = data.essayScoreDistribution || { biet: [], hieu: [], van_dung: [] };
  const essayIndices: Record<QuestionLevelKey, number> = {
    biet: 0,
    hieu: 0,
    van_dung: 0,
  };
  const rowEssayPoints = new Array<number>(rows.length).fill(0);

  for (const row of rows) {
    row.slotCodes = createEmptySlotMap<string[]>(() => []);
  }

  let qCounter = 1;
  for (const activeT of activeTypes) {
    for (const lvl of LEVEL_ORDER) {
      for (let r = 0; r < rows.length; r++) {
        const count = rows[r].slotCounts[activeT.key][lvl.level];
        for (let k = 0; k < count; k++) {
          let code = `C${qCounter}`;
          if (
            activeT.key === "type2" ||
            activeT.key === "type3" ||
            activeT.key === "type4"
          ) {
            code = `C${qCounter}*`;
          } else if (activeT.key === "essay") {
            const arr = essayDist[lvl.level] || [];
            const idx = essayIndices[lvl.level]++;
            const score =
              typeof arr[idx] === "number" && arr[idx] > 0 ? arr[idx] : 1.0;
            rowEssayPoints[r] += score;
            code = `C${qCounter} (${formatScore(score)}đ)`;
          }
          rows[r].slotCodes[activeT.key][lvl.level].push(code);
          qCounter++;
        }
      }
    }
  }

  // 6. Compute column/type/level totals dynamically from the ACTUAL rendered cells
  const colSlotTotals = createEmptySlotMap<number>(() => 0);
  const colSlotPoints = createEmptySlotMap<number>(() => 0);
  let grandTotalBiet = 0;
  let grandTotalHieu = 0;
  let grandTotalVd = 0;
  let grandTotalBietPts = 0;
  let grandTotalHieuPts = 0;
  let grandTotalVdPts = 0;

  // 7. Rebuild tbody cleanly grouped by contiguous topic with EXACT rowspan (zero drift/missing borders)
  const topicGroups = groupRowsByContiguousTopic(rows);
  const bodyRowsHtml: string[] = [];
  let flatRowIndex = 0;

  topicGroups.forEach((group, groupIdx) => {
    const groupSpan = group.items.length;

    group.items.forEach((row, itemIdx) => {
      const r = flatRowIndex++;
      let rowBiet = 0;
      let rowHieu = 0;
      let rowVd = 0;
      let rowPoints = rowEssayPoints[r];

      const leadingCellsHtml =
        itemIdx === 0
          ? `<td${groupSpan > 1 ? ` rowspan="${groupSpan}"` : ""} style="padding:2pt 1.5pt; border:${BORDER_CSS}; text-align:center; vertical-align:middle; white-space:nowrap; word-break:normal; font-size:9.5pt;">${groupIdx + 1}</td>` +
            `<td${groupSpan > 1 ? ` rowspan="${groupSpan}"` : ""} style="padding:2pt 3pt; border:${BORDER_CSS}; text-align:justify; vertical-align:top; font-weight:bold; font-size:9.5pt;">${escapeHtmlText(group.topicName)}</td>` +
            `<td style="padding:2pt 3pt; border:${BORDER_CSS}; text-align:justify; vertical-align:top; font-size:9.5pt;">${escapeHtmlText(row.lessonName)}</td>`
          : `<td style="padding:2pt 3pt; border:${BORDER_CSS}; text-align:justify; vertical-align:top; font-size:9.5pt;">${escapeHtmlText(row.lessonName)}</td>`;

      const slotCellsHtmlParts: string[] = [];

      // Loop strictly over activeTypes & LEVEL_ORDER (keyed by activeT.key & lvl.level)
      for (const activeT of activeTypes) {
        for (const lvl of LEVEL_ORDER) {
          const codes = row.slotCodes[activeT.key][lvl.level];
          const cnt = codes.length;
          const slotPts = computePointsForSlot(activeT.key, codes);

          colSlotTotals[activeT.key][lvl.level] += cnt;
          colSlotPoints[activeT.key][lvl.level] += slotPts;
          if (activeT.key !== "essay") rowPoints += slotPts;

          if (lvl.level === "biet") {
            rowBiet += cnt;
            grandTotalBietPts += slotPts;
          } else if (lvl.level === "hieu") {
            rowHieu += cnt;
            grandTotalHieuPts += slotPts;
          } else {
            rowVd += cnt;
            grandTotalVdPts += slotPts;
          }

          const isSingleShortCode = codes.length <= 1 && !codes[0]?.includes("(");
          const cellStyle = `padding:2pt 1.5pt; border:${BORDER_CSS}; text-align:center; vertical-align:middle; background-color:${lvl.bgColor}; font-size:9.5pt; white-space:${isSingleShortCode ? "nowrap" : "normal"}; word-break:normal; overflow-wrap:normal;`;
          slotCellsHtmlParts.push(
            `<td data-question-type="${activeT.id}" data-level="${lvl.levelCode}" style="${cellStyle}">${formatSlotCodesHtml(codes)}</td>`
          );
        }
      }

      grandTotalBiet += rowBiet;
      grandTotalHieu += rowHieu;
      grandTotalVd += rowVd;

      const summaryCellsHtml = [
        { val: rowBiet, bg: "#e0f2fe" },
        { val: rowHieu, bg: "#f0fdf4" },
        { val: rowVd, bg: "#fefce8" },
      ]
        .map(
          (item) =>
            `<td style="padding:2pt 1.5pt; border:${BORDER_CSS}; text-align:center; vertical-align:middle; font-weight:bold; background-color:${item.bg}; white-space:nowrap; word-break:normal; font-size:9.5pt;">${item.val}</td>`
        )
        .join("");

      const pctCellHtml = `<td style="padding:2pt 1.5pt; border:${BORDER_CSS}; text-align:center; vertical-align:middle; font-weight:bold; white-space:nowrap; word-break:normal; font-size:9.5pt;">${formatPercent(rowPoints, 10)}</td>`;

      bodyRowsHtml.push(
        `<tr>${leadingCellsHtml}${slotCellsHtmlParts.join("")}${summaryCellsHtml}${pctCellHtml}</tr>`
      );
    });
  });

  const grandTotalQuestions = grandTotalBiet + grandTotalHieu + grandTotalVd;
  const grandTotalPoints = grandTotalBietPts + grandTotalHieuPts + grandTotalVdPts;

  const actualCountsByType: Partial<Record<QuestionTypeKey, number>> = {};
  const activeTypePoints: number[] = [];

  for (const activeT of activeTypes) {
    const typeCount =
      colSlotTotals[activeT.key].biet +
      colSlotTotals[activeT.key].hieu +
      colSlotTotals[activeT.key].van_dung;
    const typePts =
      colSlotPoints[activeT.key].biet +
      colSlotPoints[activeT.key].hieu +
      colSlotPoints[activeT.key].van_dung;
    actualCountsByType[activeT.key] = typeCount;
    activeTypePoints.push(typePts);
  }

  const footerRow1 = `<tr style="background-color:#f9f9f9; font-weight:bold; text-align:center;">
    <td colspan="3" style="padding:2pt 3pt; border:${BORDER_CSS}; text-align:right; vertical-align:middle; font-weight:bold; font-size:9.5pt;">Tổng số câu</td>
    ${activeTypes
      .map((activeT) =>
        LEVEL_ORDER.map(
          (lvl) =>
            `<td style="padding:2pt 1.5pt; border:${BORDER_CSS}; text-align:center; vertical-align:middle; background-color:${lvl.bgColor}; white-space:nowrap; font-size:9.5pt;">${colSlotTotals[activeT.key][lvl.level]}</td>`
        ).join("")
      )
      .join("")}
    <td style="padding:2pt 1.5pt; border:${BORDER_CSS}; text-align:center; vertical-align:middle; background-color:#e0f2fe; white-space:nowrap; font-size:9.5pt;">${grandTotalBiet}</td>
    <td style="padding:2pt 1.5pt; border:${BORDER_CSS}; text-align:center; vertical-align:middle; background-color:#f0fdf4; white-space:nowrap; font-size:9.5pt;">${grandTotalHieu}</td>
    <td style="padding:2pt 1.5pt; border:${BORDER_CSS}; text-align:center; vertical-align:middle; background-color:#fefce8; white-space:nowrap; font-size:9.5pt;">${grandTotalVd}</td>
    <td style="padding:2pt 1.5pt; border:${BORDER_CSS}; text-align:center; vertical-align:middle; white-space:nowrap; font-size:9.5pt;">${grandTotalQuestions}</td>
  </tr>`;

  const footerRow2 = `<tr style="background-color:#f9f9f9; font-weight:bold; text-align:center;">
    <td colspan="3" style="padding:2pt 3pt; border:${BORDER_CSS}; text-align:right; vertical-align:middle; font-weight:bold; font-size:9.5pt;">Tổng điểm</td>
    ${activeTypePoints
      .map(
        (pts) =>
          `<td colspan="3" style="padding:2pt 1.5pt; border:${BORDER_CSS}; text-align:center; vertical-align:middle; white-space:nowrap; font-size:9.5pt;">${formatScore(pts)}</td>`
      )
      .join("")}
    <td style="padding:2pt 1.5pt; border:${BORDER_CSS}; text-align:center; vertical-align:middle; background-color:#e0f2fe; white-space:nowrap; font-size:9.5pt;">${formatScore(grandTotalBietPts)}</td>
    <td style="padding:2pt 1.5pt; border:${BORDER_CSS}; text-align:center; vertical-align:middle; background-color:#f0fdf4; white-space:nowrap; font-size:9.5pt;">${formatScore(grandTotalHieuPts)}</td>
    <td style="padding:2pt 1.5pt; border:${BORDER_CSS}; text-align:center; vertical-align:middle; background-color:#fefce8; white-space:nowrap; font-size:9.5pt;">${formatScore(grandTotalVdPts)}</td>
    <td style="padding:2pt 1.5pt; border:${BORDER_CSS}; text-align:center; vertical-align:middle; white-space:nowrap; font-size:9.5pt;">${formatScore(grandTotalPoints)}</td>
  </tr>`;

  const footerRow3 = `<tr style="background-color:#f9f9f9; font-weight:bold; text-align:center;">
    <td colspan="3" style="padding:2pt 3pt; border:${BORDER_CSS}; text-align:right; vertical-align:middle; font-weight:bold; font-size:9.5pt;">Tỉ lệ %</td>
    ${activeTypePoints
      .map(
        (pts) =>
          `<td colspan="3" style="padding:2pt 1.5pt; border:${BORDER_CSS}; text-align:center; vertical-align:middle; white-space:nowrap; font-size:9.5pt;">${formatPercent(pts, grandTotalPoints || 10)}</td>`
      )
      .join("")}
    <td style="padding:2pt 1.5pt; border:${BORDER_CSS}; text-align:center; vertical-align:middle; background-color:#e0f2fe; white-space:nowrap; font-size:9.5pt;">${formatPercent(grandTotalBietPts, grandTotalPoints || 10)}</td>
    <td style="padding:2pt 1.5pt; border:${BORDER_CSS}; text-align:center; vertical-align:middle; background-color:#f0fdf4; white-space:nowrap; font-size:9.5pt;">${formatPercent(grandTotalHieuPts, grandTotalPoints || 10)}</td>
    <td style="padding:2pt 1.5pt; border:${BORDER_CSS}; text-align:center; vertical-align:middle; background-color:#fefce8; white-space:nowrap; font-size:9.5pt;">${formatPercent(grandTotalVdPts, grandTotalPoints || 10)}</td>
    <td style="padding:2pt 1.5pt; border:${BORDER_CSS}; text-align:center; vertical-align:middle; white-space:nowrap; font-size:9.5pt;">100%</td>
  </tr>`;

  // 8. Replace table contents cleanly with exact colgroup, thead, tbody, and dynamic summary line
  table.attr("border", "1");
  table.attr("cellspacing", "0");
  table.attr("cellpadding", "0");
  table.attr(
    "style",
    `border-collapse:collapse; border-spacing:0; width:100%; table-layout:fixed; font-family:'Times New Roman', serif; font-size:9.5pt; line-height:1.0; color:#000000; border:${BORDER_CSS};`
  );
  table.html(
    `${buildColgroupHtml(getMatrixColWidths(activeTypes.length))}${buildMatrixHeaderHtml(activeTypes)}<tbody>${bodyRowsHtml.join("")}${footerRow1}${footerRow2}${footerRow3}</tbody>`
  );

  const dynamicSummaryText = formatActiveQuestionSummary(activeTypes, actualCountsByType);
  syncMatrixSummaryParagraph($, table, dynamicSummaryText);
  syncNonTableDocumentHeaders($, data);

  return sanitizeVietnameseHtml($.html());
}

function buildFallbackSpecHtmlForLesson(
  lessonName: string,
  data: InputData
): string {
  const targetKey = normalizeMatchKey(lessonName);
  for (const ch of data.chapters || []) {
    for (const l of ch.lessons || []) {
      const lk = normalizeMatchKey(l.name);
      if (lk === targetKey || lk.includes(targetKey) || targetKey.includes(lk)) {
        const b = l.objectives?.biet?.trim() || `Nhận biết được các kiến thức cơ bản của ${l.name}.`;
        const h = l.objectives?.hieu?.trim() || `Hiểu và giải thích được nội dung trọng tâm của ${l.name}.`;
        const v = l.objectives?.van_dung?.trim() || `Vận dụng được kiến thức của ${l.name} vào bài tập và thực tiễn.`;
        return `<strong>Biết:</strong> ${escapeHtmlText(b)}<br/><strong>Hiểu:</strong> ${escapeHtmlText(h)}<br/><strong>Vận dụng:</strong> ${escapeHtmlText(v)}`;
      }
    }
  }
  return `<strong>Biết:</strong> Nhận biết được các kiến thức cơ bản của ${escapeHtmlText(lessonName)}.<br/><strong>Hiểu:</strong> Hiểu và giải thích được nội dung trọng tâm của ${escapeHtmlText(lessonName)}.<br/><strong>Vận dụng:</strong> Vận dụng được kiến thức của ${escapeHtmlText(lessonName)} vào tình huống thực tế.`;
}

export function reconcileSpecsHtml(
  specsHtml: string,
  matrixHtml: string,
  data: InputData
): string {
  const activeTypes = getEffectiveActiveTypes(data.questionConfig);

  const $m = cheerio.load(matrixHtml || "");
  const mTable = $m("table").first();
  const mRows =
    mTable.length > 0
      ? parseMatrixStructuredRows($m, mTable, activeTypes)
      : [];

  const $s = cheerio.load(specsHtml || "");
  const sTable = $s("table").first();

  if (sTable.length === 0) {
    return specsHtml;
  }

  const parsedSpecRows = parseSpecsStructuredRows($s, sTable, activeTypes);

  // Align Specs rows 1:1 with Matrix rows (matching by normalized lesson name first, then unused index)
  const finalRows: Array<{
    topicName: string;
    lessonName: string;
    specHtml: string;
    slotCodes: KeyedSlotMap<string[]>;
  }> = [];

  if (mRows.length > 0) {
    const usedSpecIndices = new Set<number>();

    const findBestSpecRow = (lessonName: string, fallbackIdx: number): StructuredSpecsRow | null => {
      const targetKey = normalizeMatchKey(lessonName);
      // 1. Exact normalized match
      for (let i = 0; i < parsedSpecRows.length; i++) {
        if (usedSpecIndices.has(i)) continue;
        if (normalizeMatchKey(parsedSpecRows[i].lessonName) === targetKey) {
          usedSpecIndices.add(i);
          return parsedSpecRows[i];
        }
      }
      // 2. Substring match
      for (let i = 0; i < parsedSpecRows.length; i++) {
        if (usedSpecIndices.has(i)) continue;
        const sk = normalizeMatchKey(parsedSpecRows[i].lessonName);
        if (sk && targetKey && (sk.includes(targetKey) || targetKey.includes(sk))) {
          usedSpecIndices.add(i);
          return parsedSpecRows[i];
        }
      }
      // 3. Same positional index if unused
      if (fallbackIdx < parsedSpecRows.length && !usedSpecIndices.has(fallbackIdx)) {
        usedSpecIndices.add(fallbackIdx);
        return parsedSpecRows[fallbackIdx];
      }
      // 4. First remaining unused row
      for (let i = 0; i < parsedSpecRows.length; i++) {
        if (!usedSpecIndices.has(i)) {
          usedSpecIndices.add(i);
          return parsedSpecRows[i];
        }
      }
      return null;
    };

    mRows.forEach((mRow, idx) => {
      const matched = findBestSpecRow(mRow.lessonName, idx);
      const specHtml =
        matched && matched.specHtml.trim().length > 0
          ? matched.specHtml
          : buildFallbackSpecHtmlForLesson(mRow.lessonName, data);
      finalRows.push({
        topicName: mRow.topicName,
        lessonName: mRow.lessonName,
        specHtml,
        slotCodes: mRow.slotCodes,
      });
    });
  } else if (parsedSpecRows.length > 0) {
    parsedSpecRows.forEach((sRow) => {
      finalRows.push({
        topicName: sRow.topicName,
        lessonName: sRow.lessonName,
        specHtml: sRow.specHtml || buildFallbackSpecHtmlForLesson(sRow.lessonName, data),
        slotCodes: sRow.slotCodes,
      });
    });
  } else {
    return $s.html();
  }

  // Compute exact column totals and points directly from finalRows (keyed by activeT.key & lvl.level)
  const colSlotTotals = createEmptySlotMap<number>(() => 0);
  const colSlotPoints = createEmptySlotMap<number>(() => 0);

  const topicGroups = groupRowsByContiguousTopic(finalRows);
  const bodyRowsHtml: string[] = [];

  topicGroups.forEach((group, groupIdx) => {
    const groupSpan = group.items.length;

    group.items.forEach((row, itemIdx) => {
      const leadingCellsHtml =
        itemIdx === 0
          ? `<td${groupSpan > 1 ? ` rowspan="${groupSpan}"` : ""} style="padding:2pt 1.5pt; border:${BORDER_CSS}; text-align:center; vertical-align:middle; white-space:nowrap; word-break:normal; font-size:9.5pt;">${groupIdx + 1}</td>` +
            `<td${groupSpan > 1 ? ` rowspan="${groupSpan}"` : ""} style="padding:2pt 3pt; border:${BORDER_CSS}; text-align:justify; vertical-align:top; font-weight:bold; word-break:normal; overflow-wrap:break-word; white-space:normal; font-size:9.5pt;">${escapeHtmlText(group.topicName)}</td>` +
            `<td style="padding:2pt 3pt; border:${BORDER_CSS}; text-align:justify; vertical-align:top; word-break:normal; overflow-wrap:break-word; white-space:normal; font-size:9.5pt;">${escapeHtmlText(row.lessonName)}</td>` +
            `<td style="padding:2pt 3pt; border:${BORDER_CSS}; text-align:justify; vertical-align:top; word-break:normal; overflow-wrap:break-word; white-space:normal; line-height:1.0; font-size:9.5pt;">${row.specHtml}</td>`
          : `<td style="padding:2pt 3pt; border:${BORDER_CSS}; text-align:justify; vertical-align:top; word-break:normal; overflow-wrap:break-word; white-space:normal; font-size:9.5pt;">${escapeHtmlText(row.lessonName)}</td>` +
            `<td style="padding:2pt 3pt; border:${BORDER_CSS}; text-align:justify; vertical-align:top; word-break:normal; overflow-wrap:break-word; white-space:normal; line-height:1.0; font-size:9.5pt;">${row.specHtml}</td>`;

      const slotCellsHtmlParts: string[] = [];

      // Loop strictly over activeTypes & LEVEL_ORDER (zero fixed-index access)
      for (const activeT of activeTypes) {
        for (const lvl of LEVEL_ORDER) {
          const codes = row.slotCodes[activeT.key][lvl.level] || [];
          const cnt = codes.length;
          colSlotTotals[activeT.key][lvl.level] += cnt;
          colSlotPoints[activeT.key][lvl.level] += computePointsForSlot(activeT.key, codes);

          const isSingleShortCode = codes.length <= 1 && !codes[0]?.includes("(");
          const cellStyle = `padding:2pt 1.5pt; border:${BORDER_CSS}; text-align:center; vertical-align:middle; background-color:${lvl.bgColor}; font-size:9.5pt; white-space:${isSingleShortCode ? "nowrap" : "normal"}; word-break:normal; overflow-wrap:normal;`;
          slotCellsHtmlParts.push(
            `<td data-question-type="${activeT.id}" data-level="${lvl.levelCode}" style="${cellStyle}">${formatSlotCodesHtml(codes)}</td>`
          );
        }
      }

      bodyRowsHtml.push(`<tr>${leadingCellsHtml}${slotCellsHtmlParts.join("")}</tr>`);
    });
  });

  const activeTypePoints = activeTypes.map(
    (activeT) =>
      colSlotPoints[activeT.key].biet +
      colSlotPoints[activeT.key].hieu +
      colSlotPoints[activeT.key].van_dung
  );
  const grandTotalPoints = activeTypePoints.reduce((a, b) => a + b, 0) || 10;

  // Complete bordered colspan="4" footer cells on all 3 summary rows (seals bottom-left rectangle)
  const footerRow1 = `<tr style="background-color:#f9f9f9; font-weight:bold; text-align:center;">
    <td colspan="4" style="padding:2pt 3pt; border:${BORDER_CSS}; text-align:right; vertical-align:middle; font-weight:bold; background-color:#f9f9f9; font-size:9.5pt;">Tổng số câu</td>
    ${activeTypes
      .map((activeT) =>
        LEVEL_ORDER.map(
          (lvl) =>
            `<td style="padding:2pt 1.5pt; border:${BORDER_CSS}; text-align:center; vertical-align:middle; background-color:${lvl.bgColor}; white-space:nowrap; font-size:9.5pt;">${colSlotTotals[activeT.key][lvl.level]}</td>`
        ).join("")
      )
      .join("")}
  </tr>`;

  const footerRow2 = `<tr style="background-color:#f9f9f9; font-weight:bold; text-align:center;">
    <td colspan="4" style="padding:2pt 3pt; border:${BORDER_CSS}; text-align:right; vertical-align:middle; font-weight:bold; background-color:#f9f9f9; font-size:9.5pt;">Tổng điểm</td>
    ${activeTypePoints
      .map(
        (pts) =>
          `<td colspan="3" style="padding:2pt 1.5pt; border:${BORDER_CSS}; text-align:center; vertical-align:middle; white-space:nowrap; font-size:9.5pt;">${formatScore(pts)}</td>`
      )
      .join("")}
  </tr>`;

  const footerRow3 = `<tr style="background-color:#f9f9f9; font-weight:bold; text-align:center;">
    <td colspan="4" style="padding:2pt 3pt; border:${BORDER_CSS}; text-align:right; vertical-align:middle; font-weight:bold; background-color:#f9f9f9; font-size:9.5pt;">Tỉ lệ %</td>
    ${activeTypePoints
      .map(
        (pts) =>
          `<td colspan="3" style="padding:2pt 1.5pt; border:${BORDER_CSS}; text-align:center; vertical-align:middle; white-space:nowrap; font-size:9.5pt;">${formatPercent(pts, grandTotalPoints)}</td>`
      )
      .join("")}
  </tr>`;

  sTable.attr("border", "1");
  sTable.attr("cellspacing", "0");
  sTable.attr("cellpadding", "0");
  sTable.attr(
    "style",
    `border-collapse:collapse; border-spacing:0; width:100%; table-layout:fixed; font-family:'Times New Roman', serif; font-size:9.5pt; line-height:1.0; color:#000000; border:${BORDER_CSS};`
  );
  sTable.html(
    `${buildColgroupHtml(getSpecsColWidths(activeTypes.length))}${buildSpecsHeaderHtml(activeTypes)}<tbody>${bodyRowsHtml.join("")}${footerRow1}${footerRow2}${footerRow3}</tbody>`
  );
  syncNonTableDocumentHeaders($s, data);

  return sanitizeVietnameseHtml($s.html());
}

export interface BackupSpecUpdateEntry {
  lessonName: string;
  bietAddition?: string;
  hieuAddition?: string;
  vanDungAddition?: string;
}

/**
 * Bidirectional Spec Auto-Sync:
 * Merges new GDPT 2018 indicator additions returned during Backup Exam generation
 * into the corresponding lesson's "Mức độ kiểm tra, đánh giá" cell in `specsHtml`,
 * without duplicating existing requirements or breaking rowspan/formatting.
 */
export function mergeBackupSpecUpdatesIntoSpecsHtml(
  specsHtml: string,
  updates?: BackupSpecUpdateEntry[]
): { updatedSpecsHtml: string; didUpdate: boolean } {
  if (!specsHtml || !specsHtml.trim() || !Array.isArray(updates) || updates.length === 0) {
    return { updatedSpecsHtml: specsHtml, didUpdate: false };
  }

  const $ = cheerio.load(specsHtml);
  const table = $("table").first();
  if (table.length === 0) {
    return { updatedSpecsHtml: specsHtml, didUpdate: false };
  }

  const grid = parseTableTo2DGrid($, table);
  const bodyRows: Array<{ lessonName: string; specEl: Element }> = [];
  for (const gRow of grid) {
    if (gRow.isHeader || gRow.isFooter) continue;
    const lessonCell = gRow.cells[2];
    const specCell = gRow.cells[3];
    if (!lessonCell?.el || !specCell?.el) continue;
    const lessonText = $(lessonCell.el)
      .text()
      .replace(/\u00a0/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (lessonText) {
      bodyRows.push({ lessonName: lessonText, specEl: specCell.el });
    }
  }

  if (bodyRows.length === 0) {
    return { updatedSpecsHtml: specsHtml, didUpdate: false };
  }

  const stripPrefixForMatch = (s: string) =>
    normalizeMatchKey(s).replace(/^(?:bài|chủ\s*đề)\s*\d+[a-z]?\s*[\.\:\-–]?\s*/i, "");

  const findTargetRow = (targetLesson: string) => {
    const targetKey = normalizeMatchKey(targetLesson);
    const targetShort = stripPrefixForMatch(targetLesson);
    if (!targetKey) return null;

    // 1. Exact match
    for (const r of bodyRows) {
      if (normalizeMatchKey(r.lessonName) === targetKey) return r;
    }
    // 2. Substring match
    for (const r of bodyRows) {
      const rk = normalizeMatchKey(r.lessonName);
      if (rk.includes(targetKey) || targetKey.includes(rk)) return r;
    }
    // 3. Stripped lesson title match
    if (targetShort) {
      for (const r of bodyRows) {
        const rs = stripPrefixForMatch(r.lessonName);
        if (rs && (rs === targetShort || rs.includes(targetShort) || targetShort.includes(rs))) {
          return r;
        }
      }
    }
    return null;
  };

  const isAlreadyCovered = (existingPlain: string, addition: string): boolean => {
    const existNorm = normalizeMatchKey(existingPlain);
    const addNorm = normalizeMatchKey(addition);
    if (!addNorm) return true;
    if (existNorm.includes(addNorm)) return true;

    const addWords = addNorm.split(" ").filter((w) => w.length >= 2);
    if (addWords.length >= 4) {
      const hitCount = addWords.filter((w) => existNorm.includes(w)).length;
      if (hitCount / addWords.length >= 0.85) return true;
    }
    return false;
  };

  const appendToLevelSection = (
    cellHtml: string,
    level: QuestionLevelKey,
    addition: string
  ): { nextHtml: string; changed: boolean } => {
    const cleanAddition = sanitizeVietnameseText(addition, { trim: true })
      .replace(/^(?:Nhận\s*biết|Thông\s*hiểu|Vận\s*dụng(?:\s*cao)?|Biết|Hiểu)\s*[:：]\s*/i, "")
      .replace(/[;\s]+$/, "")
      .trim();
    if (!cleanAddition) return { nextHtml: cellHtml, changed: false };

    const plainCell = cheerio.load(`<div>${cellHtml}</div>`)("div").text();
    if (isAlreadyCovered(plainCell, cleanAddition)) {
      return { nextHtml: cellHtml, changed: false };
    }

    const labelDisplay =
      level === "biet" ? "Biết" : level === "hieu" ? "Hiểu" : "Vận dụng";
    const escapedAddition = escapeHtmlText(cleanAddition);

    // Match existing section up to the next level marker or end of cell
    const nextMarkerLookahead =
      level === "biet"
        ? "(?=<br\\s*\\/?>\\s*(?:<(?:strong|b)[^>]*>\\s*)?(?:Thông\\s*hiểu|Hiểu|Vận\\s*dụng)|<(?:p|div)[^>]*>\\s*(?:<(?:strong|b)[^>]*>\\s*)?(?:Thông\\s*hiểu|Hiểu|Vận\\s*dụng)|$)"
        : level === "hieu"
          ? "(?=<br\\s*\\/?>\\s*(?:<(?:strong|b)[^>]*>\\s*)?(?:Vận\\s*dụng)|<(?:p|div)[^>]*>\\s*(?:<(?:strong|b)[^>]*>\\s*)?(?:Vận\\s*dụng)|$)"
          : "$";

    const sectionRegex = new RegExp(
      `((?:<(?:strong|b)[^>]*>\\s*)?(?:${
        level === "biet"
          ? "Nhận\\s*biết|Biết"
          : level === "hieu"
            ? "Thông\\s*hiểu|Hiểu"
            : "Vận\\s*dụng(?:\\s*cao)?"
      })\\s*[:：]?\\s*(?:<\\/(?:strong|b)>\\s*)?[:：]?\\s*)([\\s\\S]*?)${nextMarkerLookahead}`,
      "i"
    );

    if (sectionRegex.test(cellHtml)) {
      const nextHtml = cellHtml.replace(sectionRegex, (_m, head, body) => {
        const cleanBody = String(body || "").replace(/(?:<br\s*\/?>|\s|;|\.)+$/i, "").trim();
        const sep = cleanBody ? "; " : "";
        return `${head}${cleanBody}${sep}${escapedAddition}.`;
      });
      return { nextHtml, changed: nextHtml !== cellHtml };
    }

    // Section missing -> append neatly at the end
    const prefix = cellHtml.trim() ? "<br/>" : "";
    return {
      nextHtml: `${cellHtml.trim()}${prefix}<strong>${labelDisplay}:</strong> ${escapedAddition}.`,
      changed: true,
    };
  };

  let didUpdate = false;
  for (const upd of updates) {
    if (!upd?.lessonName) continue;
    const target = findTargetRow(upd.lessonName);
    if (!target) continue;

    let curHtml = $(target.specEl).html() || "";
    let rowChanged = false;

    if (upd.bietAddition?.trim()) {
      const r = appendToLevelSection(curHtml, "biet", upd.bietAddition);
      curHtml = r.nextHtml;
      rowChanged = rowChanged || r.changed;
    }
    if (upd.hieuAddition?.trim()) {
      const r = appendToLevelSection(curHtml, "hieu", upd.hieuAddition);
      curHtml = r.nextHtml;
      rowChanged = rowChanged || r.changed;
    }
    if (upd.vanDungAddition?.trim()) {
      const r = appendToLevelSection(curHtml, "van_dung", upd.vanDungAddition);
      curHtml = r.nextHtml;
      rowChanged = rowChanged || r.changed;
    }

    if (rowChanged) {
      $(target.specEl).html(curHtml);
      didUpdate = true;
    }
  }

  return {
    updatedSpecsHtml: didUpdate ? sanitizeVietnameseHtml($.html()) : specsHtml,
    didUpdate,
  };
}

function extractLevelRequirementFromSpecCell(
  rawText: string,
  level: QuestionLevelKey
): string {
  const normalized = rawText.replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
  if (!normalized) return "";

  const patterns: Record<QuestionLevelKey, RegExp> = {
    biet: /(?:Nhận\s*biết|Biết)\s*[:：]\s*([\s\S]*?)(?=(?:Thông\s*hiểu|Hiểu|Vận\s*dụng(?:\s*cao)?)\s*[:：]|$)/i,
    hieu: /(?:Thông\s*hiểu|Hiểu)\s*[:：]\s*([\s\S]*?)(?=(?:Vận\s*dụng(?:\s*cao)?)\s*[:：]|$)/i,
    van_dung: /(?:Vận\s*dụng(?:\s*cao)?)\s*[:：]\s*([\s\S]*?)$/i,
  };

  const match = normalized.match(patterns[level]);
  if (match && match[1]) {
    const extracted = match[1].trim();
    if (extracted.length > 0) return extracted;
  }
  return normalized;
}

const DATA_QUESTION_TYPE_TO_KEY: Record<string, QuestionTypeKey> = {
  multiple_choice: "type1",
  true_false: "type2",
  matching: "type3",
  fill_blank: "type4",
  essay: "essay",
};

/**
 * Extracts explicit essay question scores (e.g. Câu 17 ... (2,0 điểm) -> 2.0)
 * from the Official Exam HTML (before HƯỚNG DẪN CHẤM) so Backup Exam locks identical scores.
 */
export function extractEssayScoresFromExamHtml(
  examHtml?: string
): Map<number, number> {
  const result = new Map<number, number>();
  if (!examHtml || !examHtml.trim()) return result;

  const $ = cheerio.load(examHtml);
  $("style, script, noscript").remove();
  const blocks = $("body").find("p, h1, h2, h3, h4, div, li").toArray();

  for (const el of blocks) {
    const txt = $(el).text().replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
    if (!txt) continue;
    if (/^HƯỚNG\s*DẪN\s*CHẤM/i.test(txt) && txt.length < 180) break;

    const qMatch = txt.match(/^Câu\s*(\d+)\s*[\.\:\(]/i);
    if (!qMatch) continue;
    const qNum = parseInt(qMatch[1], 10);
    if (!Number.isFinite(qNum) || qNum <= 0) continue;

    // Look for explicit point annotation like (2,0 điểm), (2.0 điểm), (1 điểm), (1,5 đ)
    const scoreMatch = txt.match(/\(\s*(\d+(?:[.,]\d+)?)\s*(?:điểm|đ)\s*\)/i);
    if (scoreMatch) {
      const val = parseFloat(scoreMatch[1].replace(",", "."));
      if (Number.isFinite(val) && val > 0 && val <= 10) {
        result.set(qNum, Math.round(val * 100) / 100);
      }
    }
  }
  return result;
}

/**
 * Resolves the actual QuestionTypeKey[] columns present in a Specs HTML table,
 * prioritizing explicit `data-question-type` attributes and semantic column headers
 * rather than trusting potentially stale `data.questionConfig`.
 */
function detectSpecsActualTypes(
  $: cheerio.CheerioAPI,
  table: cheerio.Cheerio<Element>,
  fallbackActiveTypes: ActiveQuestionTypeInfo[]
): QuestionTypeKey[] {
  // 1. Check explicit data-question-type on thead row-2 headers
  const headerTypeAttrs: QuestionTypeKey[] = [];
  table.find("thead tr").each((_ri, tr) => {
    $(tr)
      .children("th[data-question-type], td[data-question-type]")
      .each((_ci, cell) => {
        const attr = ($(cell).attr("data-question-type") || "").trim().toLowerCase();
        const mapped = DATA_QUESTION_TYPE_TO_KEY[attr];
        if (mapped && !headerTypeAttrs.includes(mapped)) {
          headerTypeAttrs.push(mapped);
        }
      });
  });
  if (headerTypeAttrs.length > 0) {
    return headerTypeAttrs;
  }

  // 2. Fallback to semantic header/colspan detection
  return detectIncomingTableTypeMapping($, table, "specs", fallbackActiveTypes);
}

export interface SpecsGroundTruth {
  questionConfig: QuestionConfig;
  essayScoreDistribution: { biet: number[]; hieu: number[]; van_dung: number[] };
  activeTypes: ActiveQuestionTypeInfo[];
  manifest: QuestionSpecEntry[];
  derivedFromSpecsTable: boolean;
}

/**
 * Derives the 100% authoritative question structure, active types, per-question cognitive
 * levels, lessons, and locked essay scores directly from `specsHtml` (+ optional `officialExamHtml`),
 * preventing stale/default `data.questionConfig` from injecting non-existent sections (like Điền khuyết)
 * or altering essay score splits (e.g., 2.0 + 1.0 vs 1.5 + 1.5).
 */
export function resolveSpecsGroundTruth(
  specsHtml: string,
  data: InputData,
  officialExamHtml?: string
): SpecsGroundTruth {
  const fallbackConfig = data.questionConfig;
  const fallbackEssayDist = data.essayScoreDistribution || {
    biet: [],
    hieu: [],
    van_dung: [],
  };

  const $ = cheerio.load(specsHtml || "");
  const table = $("table").first();
  if (table.length === 0) {
    return {
      questionConfig: fallbackConfig,
      essayScoreDistribution: fallbackEssayDist,
      activeTypes: getEffectiveActiveTypes(fallbackConfig),
      manifest: [],
      derivedFromSpecsTable: false,
    };
  }

  const fallbackActiveTypes = getEffectiveActiveTypes(fallbackConfig);
  const detectedTypeKeys = detectSpecsActualTypes($, table, fallbackActiveTypes);
  const specRows = parseSpecsStructuredRows($, table, fallbackActiveTypes);

  // Build lookup of explicit essay scores from Official Exam (if provided)
  const officialEssayScores = extractEssayScoresFromExamHtml(officialExamHtml);

  // Check if any tokens were actually parsed from the table
  const derivedConfig: QuestionConfig = {
    type1: { biet: 0, hieu: 0, van_dung: 0 },
    type2: { biet: 0, hieu: 0, van_dung: 0 },
    type3: { biet: 0, hieu: 0, van_dung: 0 },
    type4: { biet: 0, hieu: 0, van_dung: 0 },
    essay: { biet: 0, hieu: 0, van_dung: 0 },
  };
  const derivedEssayDist: { biet: number[]; hieu: number[]; van_dung: number[] } = {
    biet: [],
    hieu: [],
    van_dung: [],
  };

  const entries: QuestionSpecEntry[] = [];
  const typeLoopOrder: QuestionTypeKey[] = QUESTION_TYPE_ORDER.filter((k) =>
    detectedTypeKeys.includes(k)
  );
  // Also include any type that actually holds parsed tokens in specRows
  for (const k of QUESTION_TYPE_ORDER) {
    if (typeLoopOrder.includes(k)) continue;
    const hasTokens = specRows.some((r) =>
      LEVEL_ORDER.some((lvl) => (r.slotCodes[k][lvl.level] || []).length > 0)
    );
    if (hasTokens) typeLoopOrder.push(k);
  }

  // Track whether each essay entry had an explicit score in the Specs cell token
  const explicitScoreFlags = new WeakMap<QuestionSpecEntry, boolean>();

  for (const typeKey of typeLoopOrder) {
    for (const lvl of LEVEL_ORDER) {
      for (const sRow of specRows) {
        const tokens = sRow.slotCodes[typeKey][lvl.level] || [];
        if (tokens.length === 0) continue;

        const specPlainText = cheerio
          .load(`<div>${sRow.specHtml}</div>`)("div")
          .text()
          .replace(/\s+/g, " ")
          .trim();
        const specRequirement = extractLevelRequirementFromSpecCell(
          specPlainText,
          lvl.level
        );

        tokens.forEach((tok) => {
          const numMatch = tok.match(/\d+/);
          const num = numMatch ? parseInt(numMatch[0], 10) : 0;
          const scoreMatch = tok.match(/(\d+(?:[.,]\d+)?)\s*(?:đ|điểm)/i);
          let score = 0.25;
          let hasExplicitScore = false;
          if (typeKey === "type1") {
            score = 0.25;
            hasExplicitScore = true;
          } else if (typeKey === "type2" || typeKey === "type3" || typeKey === "type4") {
            score = 1.0;
            hasExplicitScore = true;
          } else if (typeKey === "essay") {
            if (scoreMatch) {
              score = parseFloat(scoreMatch[1].replace(",", "."));
              hasExplicitScore = true;
            } else if (num > 0 && officialEssayScores.has(num)) {
              score = officialEssayScores.get(num)!;
              hasExplicitScore = true;
            } else {
              score = 1.0;
            }
          }

          derivedConfig[typeKey][lvl.level] += 1;

          const entry: QuestionSpecEntry = {
            num,
            code: tok,
            type: typeKey,
            level: lvl.level,
            levelCode: lvl.levelCode,
            levelLabel: lvl.levelLabel,
            lessonName: sRow.lessonName,
            topicName: sRow.topicName,
            score,
            specRequirement,
          };
          explicitScoreFlags.set(entry, hasExplicitScore);
          entries.push(entry);
        });
      }
    }
  }

  if (entries.length === 0) {
    return {
      questionConfig: fallbackConfig,
      essayScoreDistribution: fallbackEssayDist,
      activeTypes: fallbackActiveTypes,
      manifest: [],
      derivedFromSpecsTable: false,
    };
  }

  // Sort by question number when all entries carry a positive number; otherwise assign sequential 1..N
  if (entries.every((e) => e.num > 0)) {
    entries.sort((a, b) => a.num - b.num);
  }
  entries.forEach((entry, idx) => {
    entry.num = idx + 1;
  });

  // Finalize essay scores:
  // Priority 1: Explicit score in Official Exam HTML (guarantees Backup matches Official 100%)
  // Priority 2: Explicit score parsed from Specs cell token e.g. "C17 (2đ)"
  // Priority 3: Fallback to data.essayScoreDistribution ONLY when no explicit score was found
  const fallbackIdxMap: Record<QuestionLevelKey, number> = {
    biet: 0,
    hieu: 0,
    van_dung: 0,
  };
  for (const entry of entries) {
    if (entry.type !== "essay") continue;
    const officialOverride = officialEssayScores.get(entry.num);
    if (typeof officialOverride === "number" && officialOverride > 0) {
      entry.score = officialOverride;
    } else if (!explicitScoreFlags.get(entry)) {
      const arr = fallbackEssayDist[entry.level] || [];
      const i = fallbackIdxMap[entry.level];
      if (typeof arr[i] === "number" && arr[i] > 0) {
        entry.score = arr[i];
      }
    }
    fallbackIdxMap[entry.level]++;
    derivedEssayDist[entry.level].push(entry.score);
  }

  const derivedActiveTypes = getActiveQuestionTypes(derivedConfig);

  return {
    questionConfig: derivedConfig,
    essayScoreDistribution: derivedEssayDist,
    activeTypes:
      derivedActiveTypes.length > 0 ? derivedActiveTypes : fallbackActiveTypes,
    manifest: entries,
    derivedFromSpecsTable: true,
  };
}

export function extractSpecsManifest(
  specsHtml: string,
  data: InputData,
  officialExamHtml?: string
): QuestionSpecEntry[] {
  return resolveSpecsGroundTruth(specsHtml, data, officialExamHtml).manifest;
}

export interface CompactExamQuestionSpec {
  cau: number;
  dang: string;
  mucDo: "NB" | "TH" | "VD";
  diem: number;
}

export interface CompactExamLessonSpec {
  tenBai: string;
  yeuCauCanDat: string;
  danhSachCauHoiCanTao: CompactExamQuestionSpec[];
}

export function buildCompactSpecsForExamPrompt(
  specsHtml: string,
  data: InputData,
  officialExamHtml?: string
): CompactExamLessonSpec[] {
  const $ = cheerio.load(specsHtml || "");
  const table = $("table").first();
  if (table.length === 0) return [];

  const groundTruth = resolveSpecsGroundTruth(specsHtml, data, officialExamHtml);
  const activeTypes = groundTruth.activeTypes;
  const specRows = parseSpecsStructuredRows($, table, activeTypes);
  const manifest = groundTruth.manifest;

  const typeShortMap: Record<string, string> = {};
  activeTypes.forEach((t) => {
    typeShortMap[t.key] = `${t.phanLabel} (${t.shortName})`;
  });

  // Group plain-text requirements by lesson from parsed specs rows
  const reqByLesson = new Map<string, string>();
  specRows.forEach((sRow) => {
    const plainReq = cheerio
      .load(`<div>${sRow.specHtml}</div>`)("div")
      .text()
      .replace(/\u00a0/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    const key = normalizeMatchKey(sRow.lessonName);
    if (plainReq && !reqByLesson.has(key)) {
      reqByLesson.set(key, plainReq);
    }
  });

  // Fallback to data.chapters objectives if spec cell had placeholder text
  const fallbackReqByLesson = new Map<string, string>();
  (data.chapters || []).forEach((ch) => {
    (ch.lessons || []).forEach((l) => {
      const obj = l.objectives;
      if (obj) {
        const parts: string[] = [];
        if (obj.biet?.trim()) parts.push(`Biết: ${obj.biet.trim()}`);
        if (obj.hieu?.trim()) parts.push(`Hiểu: ${obj.hieu.trim()}`);
        if (obj.van_dung?.trim()) parts.push(`Vận dụng: ${obj.van_dung.trim()}`);
        if (parts.length > 0) {
          fallbackReqByLesson.set(normalizeMatchKey(l.name), parts.join(" | "));
        }
      }
    });
  });

  const grouped = new Map<string, CompactExamLessonSpec>();

  for (const m of manifest) {
    const key = normalizeMatchKey(m.lessonName);
    let item = grouped.get(key);
    if (!item) {
      const reqText =
        reqByLesson.get(key) ||
        fallbackReqByLesson.get(key) ||
        m.specRequirement ||
        "";
      item = {
        tenBai: m.lessonName,
        yeuCauCanDat: reqText,
        danhSachCauHoiCanTao: [],
      };
      grouped.set(key, item);
    }
    item.danhSachCauHoiCanTao.push({
      cau: m.num,
      dang: typeShortMap[m.type] || m.type,
      mucDo: m.levelCode,
      diem: m.score,
    });
  }

  return Array.from(grouped.values());
}

export interface CompactMatrixLessonRow {
  chuDe: string;
  tenBai: string;
  phanBoCauHoi: Record<string, Record<string, string[]>>;
}

export function buildCompactMatrixForSpecsPrompt(
  matrixHtml: string,
  data: InputData
): CompactMatrixLessonRow[] {
  const $ = cheerio.load(matrixHtml || "");
  const table = $("table").first();
  if (table.length === 0) return [];

  const activeTypes = getEffectiveActiveTypes(data.questionConfig);
  const mRows = parseMatrixStructuredRows($, table, activeTypes);

  return mRows.map((row) => {
    const phanBoCauHoi: Record<string, Record<string, string[]>> = {};
    for (const activeT of activeTypes) {
      const levelMap: Record<string, string[]> = {};
      for (const lvl of LEVEL_ORDER) {
        const codes = row.slotCodes[activeT.key][lvl.level];
        if (codes && codes.length > 0) {
          levelMap[lvl.levelCode] = codes;
        }
      }
      if (Object.keys(levelMap).length > 0) {
        phanBoCauHoi[activeT.shortName] = levelMap;
      }
    }
    return {
      chuDe: row.topicName,
      tenBai: row.lessonName,
      phanBoCauHoi,
    };
  });
}

/**
 * Structured representation of an Official Exam question extracted before "HƯỚNG DẪN CHẤM".
 */
export interface ExtractedOfficialQuestion {
  qNum: number;
  sectionType: QuestionTypeKey | "other";
  fullText: string;
}

export interface ExtractedOfficialExamData {
  allQuestions: ExtractedOfficialQuestion[];
  essayQuestions: ExtractedOfficialQuestion[];
}

/**
 * Extracts every student-facing question (grouped by question number and section type)
 * from an Official Exam HTML document before "HƯỚNG DẪN CHẤM".
 * Used by both the Backup Exam anti-duplication prompt and the server-side similarity validator.
 */
export function extractOfficialQuestionsStructured(
  officialExamHtml: string
): ExtractedOfficialExamData {
  if (!officialExamHtml || !officialExamHtml.trim()) {
    return { allQuestions: [], essayQuestions: [] };
  }

  const $ = cheerio.load(officialExamHtml);
  $("style, script, noscript, svg").remove();

  const rawChildren = $("body").children().toArray();
  const blocks: any[] = [];
  const collectBlocks = (nodes: any[]) => {
    for (const el of nodes) {
      const tag = (el as any).tagName?.toLowerCase?.() || "";
      if (!tag) continue;
      if (
        tag === "div" &&
        !$(el).hasClass("exam-header-block") &&
        !$(el).hasClass("omr-tf-list")
      ) {
        const inner = $(el).children().toArray();
        if (inner.length > 0) {
          collectBlocks(inner);
          continue;
        }
      }
      blocks.push(el);
    }
  };
  collectBlocks(rawChildren);

  const allQuestions: ExtractedOfficialQuestion[] = [];
  let currentSection: QuestionTypeKey | "other" = "other";
  let currentQ: {
    qNum: number;
    sectionType: QuestionTypeKey | "other";
    parts: string[];
  } | null = null;

  const flushQ = () => {
    if (!currentQ) return;
    const text = currentQ.parts.join("\n").replace(/\s+\n/g, "\n").trim();
    if (text) {
      allQuestions.push({
        qNum: currentQ.qNum,
        sectionType: currentQ.sectionType,
        fullText: text,
      });
    }
    currentQ = null;
  };

  for (const el of blocks) {
    const $el = $(el);
    if ($el.hasClass("exam-header-block")) continue;
    const tag = (el as any).tagName?.toLowerCase?.() || "";

    const rawText = $el
      .text()
      .replace(/\u00a0/g, " ")
      .replace(/[ \t]+/g, " ")
      .trim();
    if (!rawText) continue;

    if (/^HƯỚNG\s*DẪN\s*CHẤM/i.test(rawText) && rawText.length < 180) {
      break;
    }
    if (/^-+\s*HẾT\s*-+$/i.test(rawText)) {
      break;
    }

    if (tag !== "table" && /^(?:PHẦN|Phần)\s*[IVXLC1-5]+\b/i.test(rawText) && rawText.length < 220) {
      flushQ();
      currentSection = inferQuestionTypeFromLabel(rawText) || "other";
      continue;
    }

    if (tag === "table") {
      // Skip student quick answer grid ("Câu | 1 | 2..." / "Đáp án")
      const firstRowTxt = $el.find("tr").first().text().replace(/\s+/g, " ").trim();
      const rowCount = $el.find("tr").length;
      if (
        $el.hasClass("student-answer-grid") ||
        (rowCount <= 4 && /^Câu\b/i.test(firstRowTxt))
      ) {
        continue;
      }
      if (currentQ) {
        const tableRows: string[] = [];
        $el.find("tr").each((_ri, tr) => {
          const cellTexts = $(tr)
            .children("td, th")
            .toArray()
            .map((c) => $(c).text().replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim())
            .filter(Boolean);
          if (cellTexts.length > 0) tableRows.push(cellTexts.join(" | "));
        });
        if (tableRows.length > 0) {
          currentQ.parts.push(tableRows.join(" || "));
        }
      }
      continue;
    }

    const qMatch = rawText.match(/^Câu\s*(\d+)\s*\*?(?=\s*[\.\:\(\-–]|\s+\S)/i);
    if (qMatch) {
      flushQ();
      currentQ = {
        qNum: parseInt(qMatch[1], 10),
        sectionType: currentSection,
        parts: [rawText],
      };
      continue;
    }

    if (currentQ) {
      currentQ.parts.push(rawText);
    }
  }
  flushQ();

  const essayQuestions = allQuestions.filter((q) => q.sectionType === "essay");
  return { allQuestions, essayQuestions };
}

/**
 * Extracts a compact plain-text summary of Official Exam questions (excluding header and
 * HƯỚNG DẪN CHẤM) with GUARANTEED full preservation of Essay questions so the Backup Exam
 * generator never misses or copies Official Essay questions.
 */
export function extractCompactExamSummaryForBackupPrompt(
  officialExamHtml: string,
  maxChars = 16000
): string {
  if (!officialExamHtml || !officialExamHtml.trim()) return "";

  const extracted = extractOfficialQuestionsStructured(officialExamHtml);
  if (extracted.allQuestions.length > 0) {
    const nonEssayLines = extracted.allQuestions
      .filter((q) => q.sectionType !== "essay")
      .map((q) => `[${q.sectionType.toUpperCase()} - Câu ${q.qNum}] ${q.fullText.replace(/\n+/g, " | ")}`);

    const essayLines = extracted.essayQuestions.map(
      (q) => `[TỰ LUẬN CẤM TRÙNG - Câu ${q.qNum}] ${q.fullText.replace(/\n+/g, " | ")}`
    );

    const essayBlock =
      essayLines.length > 0
        ? `\n=== CÁC CÂU TỰ LUẬN ĐỀ CHÍNH THỨC (BẮT BUỘC ĐỔI HOÀN TOÀN 100%, CẤM LẤY LẠI) ===\n${essayLines.join("\n")}`
        : "";

    const budgetForNonEssay = Math.max(4000, maxChars - essayBlock.length - 120);
    let nonEssayJoined = nonEssayLines.join("\n");
    if (nonEssayJoined.length > budgetForNonEssay) {
      nonEssayJoined =
        nonEssayJoined.slice(0, budgetForNonEssay) +
        "\n... (rút gọn bớt câu trắc nghiệm cũ)";
    }
    return `${nonEssayJoined}${essayBlock}`.trim();
  }

  // Fallback raw text extraction if non-standard HTML
  const $ = cheerio.load(officialExamHtml);
  $("style, script, noscript, svg").remove();
  const bodyTxt = $("body").text().replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
  const keyIdx = bodyTxt.search(/HƯỚNG\s*DẪN\s*CHẤM/i);
  const sliced = keyIdx > 0 ? bodyTxt.slice(0, keyIdx) : bodyTxt;
  return sliced.slice(0, maxChars).trim();
}

function generateBalancedLetters(n: number): ("A" | "B" | "C" | "D")[] {
  const letters: ("A" | "B" | "C" | "D")[] = ["A", "B", "C", "D"];
  if (n <= 0) return [];

  // Build exact balanced pool: counts differ by at most 1
  const pool: ("A" | "B" | "C" | "D")[] = [];
  const offset = Math.floor(Math.random() * 4);
  for (let i = 0; i < n; i++) {
    pool.push(letters[(i + offset) % 4]);
  }

  // Fisher-Yates shuffle
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }

  // Break any runs of >2 identical consecutive letters when n >= 4
  if (n >= 4) {
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 2; i < pool.length; i++) {
        if (pool[i] === pool[i - 1] && pool[i] === pool[i - 2]) {
          // Find a swap candidate that differs from pool[i]
          const swapIdx = pool.findIndex(
            (ch, idx) =>
              ch !== pool[i] &&
              idx !== i &&
              (idx === 0 || pool[idx - 1] !== pool[i]) &&
              (idx === pool.length - 1 || pool[idx + 1] !== pool[i])
          );
          if (swapIdx !== -1) {
            [pool[i], pool[swapIdx]] = [pool[swapIdx], pool[i]];
          }
        }
      }
    }
  }

  return pool;
}

function isOrderSensitiveMcq(options: Record<"A" | "B" | "C" | "D", string>): boolean {
  const joined = Object.values(options).join(" ").toLowerCase();
  return (
    /cả\s*(a|b|c|2|hai|3|ba|4|bốn|phương án|đáp án)/i.test(joined) ||
    /tất cả\s*(các|đều|đáp án|phương án|ý trên)/i.test(joined) ||
    /a\s*(,|và)\s*b/i.test(joined) ||
    /b\s*(,|và)\s*c/i.test(joined) ||
    /a\s*(,|và)\s*c/i.test(joined) ||
    /không có đáp án nào/i.test(joined) ||
    /câu [a-d] đúng/i.test(joined)
  );
}

/**
 * Replaces manual dot strings (....) in .header-table with borderless aligned fill rows
 */
export function normalizeExamHeaderHtml(
  $: cheerio.CheerioAPI,
  examType?: string,
  grade?: string,
  subject?: string
): void {
  const headerTable = $("table.header-table").first();
  if (headerTable.length === 0) return;

  const firstRow = headerTable.find("tr").first();
  const tds = firstRow.children("td, th");
  if (tds.length < 2) return;

  const leftTd = $(tds[0]);
  const rightTd = $(tds[1]);
  const schoolPrefix = escapeHtmlText(getSchoolLevelPrefix(grade));
  const canonicalTitle = escapeHtmlText(formatExamTitleHeading(examType));

  // Replace literal dot placeholders in left cell if present
  const leftText = leftTd.text();
  if (/\.{3,}/.test(leftText) || /TRƯỜNG|Họ và tên/i.test(leftText)) {
    const leftHtml = `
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
    leftTd.html(leftHtml);
    leftTd.attr("style", "width:45%; border:none !important; padding:2px 10px 2px 0; vertical-align:top;");
  } else if (grade) {
    // Sync school prefix if header-fill-table already exists
    const leftHtml = leftTd.html() || "";
    const syncedLeft = leftHtml.replace(
      /TRƯỜNG\s+(?:TIỂU\s+HỌC|THCS|THPT)/gi,
      schoolPrefix
    );
    if (syncedLeft !== leftHtml) leftTd.html(syncedLeft);
  }

  // Normalize exam title, subject/grade line, and remove literal dot placeholders in right cell
  let rightHtml = rightTd.html() || "";
  if (/\.{3,}/.test(rightHtml)) {
    rightHtml = rightHtml.replace(/BÀI\s+KIỂM\s+TRA\s*\.{3,}/gi, canonicalTitle);
    rightHtml = rightHtml.replace(/\.{4,}/g, canonicalTitle.replace(/^BÀI\s+KIỂM\s+TRA\s+/i, ""));
  }
  if (examType) {
    rightHtml = rightHtml.replace(
      /(?:BÀI\s+)?(?:KIỂM\s+TRA\s+)+[^\n<]{0,60}/gi,
      canonicalTitle
    );
  }
  if (subject || grade) {
    const canonicalSubjectLine = escapeHtmlText(formatSubjectGradeLine(subject, grade));
    rightHtml = rightHtml.replace(/MÔN\s*:\s*[^<\n]+/gi, canonicalSubjectLine);
  }
  rightTd.html(sanitizeVietnameseHtml(rightHtml));
  rightTd.attr("style", "width:55%; border:none !important; padding:2px 0 2px 10px; vertical-align:top; text-align:center !important;");
}

function rebalancePart1McqHtml(
  $: cheerio.CheerioAPI,
  expectedPart1Count: number
): void {
  if (expectedPart1Count <= 0) return;

  const fullHtml = $.html();
  const keyMarkerIdx = fullHtml.search(/HƯỚNG DẪN CHẤM/i);
  if (keyMarkerIdx === -1) return;

  // Locate Part I Answer Key table inside HƯỚNG DẪN CHẤM
  // Find all tables appearing after HƯỚNG DẪN CHẤM heading
  const allTables = $("table").toArray();
  let answerKeyTable: Element | null = null;
  const answerLettersByQ = new Map<number, "A" | "B" | "C" | "D">();
  const answerCellsByQ = new Map<number, Element>();

  for (const tbl of allTables) {
    const tblHtml = $.html(tbl);
    const tblIdx = fullHtml.indexOf(tblHtml);
    if (tblIdx === -1 || tblIdx < keyMarkerIdx) continue;

    // Inspect rows: typical Part I answer key has pairs of rows: [Câu | 1 | 2 ...] and [Đáp án | A | B ...]
    const rows = $(tbl).find("tr").toArray();
    let matchedInThisTable = false;
    for (let r = 0; r < rows.length - 1; r++) {
      const topCells = $(rows[r]).children("td, th").toArray();
      const botCells = $(rows[r + 1]).children("td, th").toArray();
      if (topCells.length !== botCells.length || topCells.length < 2) continue;

      let pairMatches = 0;
      for (let c = 0; c < topCells.length; c++) {
        const qTxt = $(topCells[c]).text().trim().replace(/^(?:Câu|C)\s*/i, "");
        const aTxt = $(botCells[c]).text().trim().toUpperCase();
        if (/^\d+$/.test(qTxt) && /^[A-D]$/.test(aTxt)) {
          const qNum = parseInt(qTxt, 10);
          if (qNum >= 1 && qNum <= expectedPart1Count + 2) {
            answerLettersByQ.set(qNum, aTxt as "A" | "B" | "C" | "D");
            answerCellsByQ.set(qNum, botCells[c]);
            pairMatches++;
          }
        }
      }
      if (pairMatches >= 2) {
        matchedInThisTable = true;
      }
    }

    if (matchedInThisTable) {
      answerKeyTable = tbl;
    }
  }

  if (!answerKeyTable || answerLettersByQ.size === 0) return;

  // Generate balanced target answers for questions 1..expectedPart1Count
  const qNums = Array.from(answerLettersByQ.keys())
    .filter((n) => n >= 1 && n <= expectedPart1Count)
    .sort((a, b) => a - b);

  if (qNums.length < 4) return;

  const targetPool = generateBalancedLetters(qNums.length);

  // Locate question option nodes for each qNum before HƯỚNG DẪN CHẤM
  // Walk text/element blocks sequentially inside body before HƯỚNG DẪN CHẤM
  const bodyChildren = $("body").children().toArray();
  const rootNodes =
    bodyChildren.length > 0 ? bodyChildren : $.root().children().toArray();

  // Flatten block-level elements (<p>, <div>, <li>) before HƯỚNG DẪN CHẤM
  const blockNodes: Element[] = [];
  let reachedKey = false;
  const walk = (el: Element) => {
    if (reachedKey) return;
    const tag = el.tagName?.toLowerCase();
    if (!tag) return;
    const text = $(el).text().trim();
    if (/^HƯỚNG DẪN CHẤM/i.test(text) && ["h1", "h2", "h3", "h4", "p", "div"].includes(tag)) {
      reachedKey = true;
      return;
    }
    if (tag === "p" || tag === "li") {
      blockNodes.push(el);
      return;
    }
    const children = $(el).children().toArray();
    if (tag === "div" && children.length === 0) {
      blockNodes.push(el);
      return;
    }
    if (tag === "div" && /^(?:Câu|C)\s*\d+/i.test(text) && !$(el).find("div, p, table").length) {
      blockNodes.push(el);
      return;
    }
    for (const ch of children) {
      walk(ch);
      if (reachedKey) break;
    }
  };
  rootNodes.forEach(walk);

  // Group option nodes by question number 1..expectedPart1Count
  let currentQ: number | null = null;
  const optionNodesByQ = new Map<number, Partial<Record<"A" | "B" | "C" | "D", Element>>>();

  for (const node of blockNodes) {
    const txt = $(node).text().replace(/\u00a0/g, " ").trim();
    const qMatch = txt.match(/^(?:Câu|C)\s*(\d+)(?:\s*[\.\:\(]|\s*$)/i);
    if (qMatch) {
      const qn = parseInt(qMatch[1], 10);
      currentQ = qn <= expectedPart1Count ? qn : null;
      continue;
    }

    if (currentQ !== null && currentQ <= expectedPart1Count) {
      // Check if node is a single option line: "A. ..."
      const singleOpt = txt.match(/^([A-D])\s*[\.\)]\s+([\s\S]+)$/);
      if (singleOpt) {
        const letter = singleOpt[1] as "A" | "B" | "C" | "D";
        const strippedScratch = singleOpt[2].replace(
          /\[SCRATCH\][\s\S]*?\[\/SCRATCH\]/gi,
          " "
        );
        // Verify it does not cram B., C., D. inside the same <p>
        const hasOtherInline = /\s+[B-D]\s*[\.\)]\s+/.test(strippedScratch);
        if (!hasOtherInline) {
          const map = optionNodesByQ.get(currentQ) || {};
          if (!map[letter]) {
            map[letter] = node;
            optionNodesByQ.set(currentQ, map);
          }
        }
      }
    }
  }

  // Helper to strip leading "A. " / "<b>A.</b> " from an option node's innerHTML
  const extractOptionBodyHtml = (el: Element, letter: string): string => {
    const rawHtml = ($(el).html() || "").trim();
    const cleaned = rawHtml.replace(
      new RegExp(`^(?:<(?:b|strong|span)[^>]*>\\s*)*${letter}\\s*[\\.\\)]\\s*(?:<\\/(?:b|strong|span)>\\s*)*`, "i"),
      ""
    );
    return cleaned.trim();
  };

  // Swap option bodies to achieve balanced targetPool while respecting order-sensitive items
  qNums.forEach((qNum, idx) => {
    const currentAns = answerLettersByQ.get(qNum);
    const targetAns = targetPool[idx];
    const optMap = optionNodesByQ.get(qNum);

    if (!currentAns || !targetAns || !optMap) return;
    if (!optMap.A || !optMap.B || !optMap.C || !optMap.D) return;
    if (currentAns === targetAns) return;

    const optionTexts: Record<"A" | "B" | "C" | "D", string> = {
      A: $(optMap.A).text(),
      B: $(optMap.B).text(),
      C: $(optMap.C).text(),
      D: $(optMap.D).text(),
    };

    if (isOrderSensitiveMcq(optionTexts)) {
      return; // Never scramble "Cả A và B đều đúng"
    }

    const bodies: Record<"A" | "B" | "C" | "D", string> = {
      A: extractOptionBodyHtml(optMap.A, "A"),
      B: extractOptionBodyHtml(optMap.B, "B"),
      C: extractOptionBodyHtml(optMap.C, "C"),
      D: extractOptionBodyHtml(optMap.D, "D"),
    };

    // Swap currentAns <-> targetAns (and permute remaining distractors for randomness)
    const others = (["A", "B", "C", "D"] as const).filter(
      (l) => l !== currentAns && l !== targetAns
    );
    const newBodies: Record<"A" | "B" | "C" | "D", string> = { ...bodies };
    newBodies[targetAns] = bodies[currentAns];
    newBodies[currentAns] = bodies[targetAns];
    if (others.length === 2 && Math.random() > 0.5) {
      newBodies[others[0]] = bodies[others[1]];
      newBodies[others[1]] = bodies[others[0]];
    }

    (["A", "B", "C", "D"] as const).forEach((letter) => {
      $(optMap[letter]!).html(`<b>${letter}.</b> ${newBodies[letter]}`);
    });

    const keyCell = answerCellsByQ.get(qNum);
    if (keyCell) {
      $(keyCell).text(targetAns);
    }
  });
}

function syncExamLevelTagsAndStudentGrid(
  $: cheerio.CheerioAPI,
  manifest: QuestionSpecEntry[],
  data: InputData
): string[] {
  const warnings: string[] = [];
  if (manifest.length === 0) return warnings;

  const manifestByNum = new Map<number, QuestionSpecEntry>();
  manifest.forEach((m) => manifestByNum.set(m.num, m));

  const type1Count =
    data.questionConfig.type1.biet +
    data.questionConfig.type1.hieu +
    data.questionConfig.type1.van_dung;

  // Sync student answer grid in PHẦN I if count differs (skip for OMR-sheet format)
  if (type1Count > 0 && data.examFormat !== "omr-sheet") {
    const tables = $("table").toArray();
    for (const tbl of tables) {
      const $tbl = $(tbl);
      const rows = $tbl.find("tr").toArray();
      if (rows.length !== 2) continue;
      const r0Text = $(rows[0]).text();
      const r1Text = $(rows[1]).text();
      // Student answer grid: row 0 has "Câu" & numbers, row 1 has "Đáp án" and blank cells
      if (/câu/i.test(r0Text) && /đáp án/i.test(r1Text)) {
        const currentCols = $(rows[0]).children("td, th").length - 1;
        if (currentCols > 0 && currentCols !== type1Count) {
          const headers = Array.from(
            { length: type1Count },
            (_, i) =>
              `<th style="border:1px solid black; padding:4px; text-align:center;">${i + 1}</th>`
          ).join("");
          const blanks = Array.from(
            { length: type1Count },
            () => `<td style="border:1px solid black; padding:8px; text-align:center;">&nbsp;</td>`
          ).join("");
          $tbl.html(
            `<tbody><tr><th style="border:1px solid black; padding:4px; text-align:center;">Câu</th>${headers}</tr><tr><td style="border:1px solid black; padding:8px; text-align:center; font-weight:bold;">Đáp án</td>${blanks}</tr></tbody>`
          );
        }
        break;
      }
    }
  }

  // Sync (Level - Bài Y) tag in exam question headings before HƯỚNG DẪN CHẤM
  const foundQuestionNums = new Set<number>();
  let reachedKey = false;
  const nodesToCheck = $("p, div, h3, h4, li").toArray();

  for (const el of nodesToCheck) {
    if (reachedKey) break;
    const $el = $(el);
    // Avoid parent wrapper divs that contain child <p>
    if (el.tagName.toLowerCase() === "div" && $el.children("p, div").length > 0) {
      continue;
    }
    const text = $el.text().trim();
    if (/^HƯỚNG DẪN CHẤM/i.test(text)) {
      reachedKey = true;
      break;
    }

    const qMatch = text.match(/^(?:Câu|C)\s*(\d+)\s*\*?(?:\s*[\.\:\(]|\s*$)/i);
    if (!qMatch) continue;
    const qNum = parseInt(qMatch[1], 10);
    foundQuestionNums.add(qNum);

    const specEntry = manifestByNum.get(qNum);
    if (!specEntry) continue;

    // Extract short lesson label e.g. "Bài 8a" from "Bài 8a. Làm việc với danh sách"
    const lessonShortMatch = specEntry.lessonName.match(/(Bài\s*\d+[a-z]?|Chủ đề\s*\d+[a-z]?)/i);
    const shortLesson = lessonShortMatch
      ? lessonShortMatch[1]
      : specEntry.lessonName.slice(0, 35);

    const html = $el.html() || "";
    const tagRegex = /\(\s*(NB|TH|VD|VDC)(?:\s*[-–]\s*([^)]+))?\s*\)/i;
    if (tagRegex.test(html)) {
      const updated = html.replace(tagRegex, (_m, _lvl, existingLesson) => {
        const cleanLesson = shortLesson || (existingLesson ? existingLesson.trim() : "");
        return cleanLesson
          ? `(${specEntry.levelCode} - ${cleanLesson})`
          : `(${specEntry.levelCode})`;
      });
      $el.html(updated);
    }
  }

  // Check if total question count in exam matches manifest count
  if (foundQuestionNums.size > 0 && foundQuestionNums.size !== manifest.length) {
    warnings.push(
      `Số lượng câu hỏi nhận diện được trong đề (${foundQuestionNums.size}) khác với Ma trận (${manifest.length}).`
    );
  }

  return warnings;
}

function normalizeExamSectionRomanNumerals(
  $: cheerio.CheerioAPI,
  config?: QuestionConfig | null
): void {
  const activeTypes = getActiveQuestionTypes(config);
  if (activeTypes.length === 0) return;

  const activeByKey = new Map<QuestionTypeKey, ActiveQuestionTypeInfo>();
  activeTypes.forEach((t) => activeByKey.set(t.key, t));

  const candidates = $("h1, h2, h3, h4, p, div, strong, b, span").toArray();
  for (const el of candidates) {
    const $el = $(el);
    const tag = el.tagName?.toLowerCase();
    // Skip container divs/paragraphs that hold other block elements (avoid replacing parent wrappers twice)
    if (
      (tag === "div" || tag === "p") &&
      $el.children("h1, h2, h3, h4, p, div, table").length > 0
    ) {
      continue;
    }

    const txt = $el.text().replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
    if (!txt || txt.length > 160) continue;

    // Match section headings like "PHẦN V. TỰ LUẬN", "Phần III - Ghép nối", "Phần II: Đúng/Sai"
    const secMatch = txt.match(/^(PHẦN|Phần)\s+([IVX]+)\b([\s\.\:\-–]+)?(.*)$/i);
    if (!secMatch) continue;

    const restText = secMatch[4] || "";
    const inferredType = inferQuestionTypeFromLabel(restText || txt);
    if (!inferredType) continue;

    const activeInfo = activeByKey.get(inferredType);
    if (!activeInfo) {
      // Type has 0 questions configured — if this is an orphan empty heading (no Câu N before next PHẦN/table), remove it
      if (tag !== "strong" && tag !== "b" && tag !== "span") {
        let nextEl = $el.next();
        let hasBody = false;
        while (nextEl.length > 0) {
          const nTxt = nextEl.text().trim();
          if (/^(PHẦN|Phần|HƯỚNG DẪN CHẤM)/i.test(nTxt)) break;
          if (/^(?:Câu|C)\s*\d+/i.test(nTxt) || nextEl.is("table") || nextEl.find("table").length > 0) {
            hasBody = true;
            break;
          }
          nextEl = nextEl.next();
        }
        if (!hasBody) {
          $el.remove();
        }
      }
      continue;
    }

    if (secMatch[2].toUpperCase() === activeInfo.roman) continue;

    const rawHtml = $el.html() || "";
    const updatedHtml = rawHtml.replace(
      /(PHẦN|Phần)(\s+)[IVX]+\b/i,
      (_m, word, ws) => `${word}${ws}${activeInfo.roman}`
    );
    if (updatedHtml !== rawHtml) {
      $el.html(updatedHtml);
    }
  }
}

function updateQuestionRangePhraseInHtml(
  html: string,
  startQ: number,
  endQ: number
): string {
  if (!html || endQ < startQ) return html;
  return html.replace(
    /(từ\s+câu\s+)\d+(\s*(?:đến(?:\s+câu)?|\-|–)\s*(?:câu\s*)?)\d+/gi,
    (_m, p1, p2) => `${p1}${startQ}${p2}${endQ}`
  );
}

function replaceLeadingQuestionNumberInEl(
  el: Element,
  newNumber: number
): void {
  const textNodes: Array<{ data: string; type: string }> = [];
  const collectTextNodes = (node: Element) => {
    for (const child of node.children || []) {
      if (child.type === "text") {
        textNodes.push(child as unknown as { data: string; type: string });
      } else if (child.type === "tag") {
        collectTextNodes(child as Element);
      }
    }
  };
  collectTextNodes(el);

  for (const tNode of textNodes) {
    const val = tNode.data || "";
    if (/Câu\s*\d+\s*\*?/i.test(val)) {
      tNode.data = val.replace(/Câu\s*\d+\s*\*?/i, `Câu ${newNumber}`);
      return;
    }
  }

  for (let i = 0; i < textNodes.length; i++) {
    const a = textNodes[i].data || "";
    if (!/Câu\s*$/i.test(a)) continue;
    let j = i + 1;
    let hadInterveningSpace = /\s$/.test(a);
    while (j < textNodes.length && /^\s*$/.test(textNodes[j].data || "")) {
      if ((textNodes[j].data || "").length > 0) hadInterveningSpace = true;
      j++;
    }
    if (j < textNodes.length) {
      const b = textNodes[j].data || "";
      if (/^\s*\d+\s*\*?/.test(b)) {
        textNodes[j].data = b.replace(
          /^\s*\d+\s*\*?/,
          hadInterveningSpace ? `${newNumber}` : ` ${newNumber}`
        );
        return;
      }
    }
  }
}

/**
 * Enforces one single continuous globalQuestionIndex (1 -> N) across all sections of the
 * Exam body (PHẦN I -> PHẦN II -> PHẦN III -> PHẦN IV -> PHẦN V), synchronizes every section's
 * range instruction ("từ câu X đến câu Y"), and syncs shifted numbers inside HƯỚNG DẪN CHẤM.
 */
function normalizeGlobalQuestionNumbering($: cheerio.CheerioAPI): void {
  const bodyRoot = $("body").length > 0 ? $("body").first() : $.root();
  const leafNodes: Element[] = [];
  let reachedKey = false;
  let keyStartEl: Element | null = null;

  const collectExamLeafBlocks = (parent: Element) => {
    for (const child of $(parent).children().toArray()) {
      const tag = child.tagName?.toLowerCase();
      if (!tag) continue;
      if (tag === "style" || tag === "script" || tag === "table") continue;
      const $child = $(child);
      const txt = $child.text().replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();

      if (!reachedKey && /^HƯỚNG DẪN CHẤM/i.test(txt) && txt.length < 180) {
        reachedKey = true;
        keyStartEl = child;
        return;
      }
      if (reachedKey) return;

      if (
        tag === "div" &&
        !$child.hasClass("exam-header-block") &&
        !$child.hasClass("omr-header-block") &&
        !$child.hasClass("omr-tf-list") &&
        $child.children("h1, h2, h3, h4, p, div, table").length > 0
      ) {
        collectExamLeafBlocks(child);
        continue;
      }
      leafNodes.push(child);
    }
  };

  if (bodyRoot.length > 0) {
    collectExamLeafBlocks(bodyRoot[0] as Element);
  }

  let globalQuestionIndex = 1;
  let activeSection: {
    kind: QuestionTypeKey | "other";
    headingEl: Element | null;
    introEls: Element[];
    startQ: number | null;
    endQ: number | null;
    origToNew: Array<{ orig: number; next: number }>;
  } | null = null;

  const sectionMaps: Array<{
    kind: QuestionTypeKey | "other";
    origToNew: Array<{ orig: number; next: number }>;
  }> = [];

  const flushSection = () => {
    if (!activeSection) return;
    if (activeSection.startQ !== null && activeSection.endQ !== null) {
      if (activeSection.headingEl) {
        const h = $(activeSection.headingEl).html() || "";
        const updated = updateQuestionRangePhraseInHtml(
          h,
          activeSection.startQ,
          activeSection.endQ
        );
        if (updated !== h) $(activeSection.headingEl).html(updated);
      }
      for (const introEl of activeSection.introEls) {
        const h = $(introEl).html() || "";
        const updated = updateQuestionRangePhraseInHtml(
          h,
          activeSection.startQ,
          activeSection.endQ
        );
        if (updated !== h) $(introEl).html(updated);
      }
    }
    sectionMaps.push({
      kind: activeSection.kind,
      origToNew: activeSection.origToNew,
    });
  };

  for (const el of leafNodes) {
    const $el = $(el);
    const txt = $el.text().replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
    if (!txt) continue;

    if (/^(?:PHẦN|Phần)\s+[IVX]+\b/i.test(txt) && txt.length < 220) {
      flushSection();
      const inferred = inferQuestionTypeFromLabel(txt) || "other";
      activeSection = {
        kind: inferred,
        headingEl: el,
        introEls: [],
        startQ: null,
        endQ: null,
        origToNew: [],
      };
      continue;
    }

    const qMatch = txt.match(/^Câu\s*(\d+)\s*\*?(?=\s*[\.\:\(\-–]|\s+\S|\s*$)/i);
    if (qMatch) {
      const origNum = parseInt(qMatch[1], 10);
      const assignedNum = globalQuestionIndex++;
      if (!activeSection) {
        activeSection = {
          kind: "other",
          headingEl: null,
          introEls: [],
          startQ: assignedNum,
          endQ: assignedNum,
          origToNew: [],
        };
      }
      if (activeSection.startQ === null) activeSection.startQ = assignedNum;
      activeSection.endQ = assignedNum;
      activeSection.origToNew.push({ orig: origNum, next: assignedNum });

      replaceLeadingQuestionNumberInEl(el, assignedNum);
      continue;
    }

    if (activeSection && activeSection.startQ === null) {
      activeSection.introEls.push(el);
    }
  }
  flushSection();

  // Sync shifted numbers inside HƯỚNG DẪN CHẤM if any section's numbering shifted
  const hasAnyShift = sectionMaps.some((s) =>
    s.origToNew.some((pair) => pair.orig !== pair.next)
  );
  if (hasAnyShift && keyStartEl) {
    let keySectionKind: QuestionTypeKey | "other" | null = null;
    let keySeqCursor = 0;

    let cursor = $(keyStartEl).next();
    while (cursor.length > 0) {
      const cTxt = cursor.text().replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
      if (/^(?:PHẦN|Phần)\s+[IVX]+\b/i.test(cTxt) && cTxt.length < 220) {
        keySectionKind = inferQuestionTypeFromLabel(cTxt) || "other";
        keySeqCursor = 0;
        cursor = cursor.next();
        continue;
      }

      const secMap = sectionMaps.find((s) => s.kind === keySectionKind);
      if (secMap && secMap.origToNew.length > 0) {
        if (cursor.is("table") && keySectionKind === "type1") {
          const rows = cursor.find("tr").toArray();
          for (let r = 0; r + 1 < rows.length; r += 2) {
            const topCells = $(rows[r]).children("td, th").toArray();
            if (/^câu$/i.test($(topCells[0]).text().trim())) {
              for (let c = 1; c < topCells.length; c++) {
                const pair = secMap.origToNew[c - 1];
                if (pair) $(topCells[c]).text(String(pair.next));
              }
            }
          }
        } else if (cursor.is("table")) {
          // Handle summary / rubric tables whose first column cells start with "Câu X"
          const rows = cursor.find("tr").toArray();
          for (const tr of rows) {
            const firstCell = $(tr).children("td, th").first();
            const cellTxt = firstCell.text().replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
            if (/^Câu\s*\d+/i.test(cellTxt)) {
              const pair = secMap.origToNew[keySeqCursor];
              if (pair && firstCell[0]) {
                replaceLeadingQuestionNumberInEl(firstCell[0], pair.next);
                keySeqCursor++;
              }
            }
          }
        } else if (/^Câu\s*\d+/i.test(cTxt) && cursor[0]) {
          const pair = secMap.origToNew[keySeqCursor];
          if (pair) {
            replaceLeadingQuestionNumberInEl(cursor[0], pair.next);
            keySeqCursor++;
          }
        }
      }
      cursor = cursor.next();
    }
  }
}

export interface TrueFalseRatioIssue {
  qNum: number;
  dungCount: number;
  saiCount: number;
  answeredCount: number;
}

export interface TrueFalseValidationResult {
  valid: boolean;
  checkedCount: number;
  invalidQuestions: TrueFalseRatioIssue[];
}

export function validateTrueFalseDistribution(
  $: cheerio.CheerioAPI
): TrueFalseValidationResult {
  const bodyRoot = $("body").length > 0 ? $("body").first() : $.root();
  const examNodes: Element[] = [];
  const keyNodes: Element[] = [];
  let reachedKey = false;

  const collectNodes = (parent: Element) => {
    for (const child of $(parent).children().toArray()) {
      const tag = child.tagName?.toLowerCase();
      if (!tag || tag === "style" || tag === "script") continue;
      const $child = $(child);
      const txt = $child.text().replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
      if (!reachedKey && /^HƯỚNG DẪN CHẤM/i.test(txt) && txt.length < 180) {
        reachedKey = true;
        keyNodes.push(child);
        continue;
      }
      if (
        tag === "div" &&
        !$child.hasClass("exam-header-block") &&
        !$child.hasClass("omr-header-block") &&
        !$child.hasClass("omr-tf-list") &&
        $child.children("h1, h2, h3, h4, p, div, table").length > 0
      ) {
        collectNodes(child);
        continue;
      }
      if (reachedKey) keyNodes.push(child);
      else examNodes.push(child);
    }
  };

  if (bodyRoot.length > 0) {
    collectNodes(bodyRoot[0] as Element);
  }

  const tfOrderedQNums: number[] = [];
  let examKind: QuestionTypeKey | "other" | null = null;
  for (const el of examNodes) {
    const tag = el.tagName?.toLowerCase();
    if (tag === "table") continue;
    const txt = $(el).text().replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
    if (/^(?:PHẦN|Phần)\s+[IVX0-9]+/i.test(txt)) {
      examKind = inferQuestionTypeFromLabel(txt) || "other";
      continue;
    }
    if (examKind === "type2") {
      const qm = txt.match(/^(?:Câu|C)\s*(\d+)\s*\*?(?=\s*[\.\:\(\-–]|\s+\S|\s*$)/i);
      if (qm) tfOrderedQNums.push(parseInt(qm[1], 10));
    }
  }

  const tfMap = new Map<number, Partial<Record<"a" | "b" | "c" | "d", "Đ" | "S">>>();
  const tfKeys = ["a", "b", "c", "d"] as const;
  let keyKind: QuestionTypeKey | "other" | null = null;
  let lastSeenQNum: number | null = null;
  let tfSeqIdx = 0;

  const parseTfToken = (raw: string): "Đ" | "S" | null => {
    const t = raw.replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim().toUpperCase();
    if (!t) return null;
    if (t === "Đ" || t === "D" || t.startsWith("ĐÚNG") || t === "TRUE") return "Đ";
    if (t === "S" || t.startsWith("SAI") || t === "FALSE") return "S";
    return null;
  };

  const TF_PAIR_REGEX =
    /(?<![a-zA-ZÀ-ỹ0-9_])([a-d])\s*[\)\.\:\-–]\s*(Đúng|Sai|True|False|Đ|S)(?![a-zA-ZÀ-ỹ0-9_])/gi;

  for (const el of keyNodes) {
    const tag = el.tagName?.toLowerCase();
    const txt = $(el).text().replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();

    if (/^(?:PHẦN|Phần)\s+[IVX0-9]+/i.test(txt)) {
      keyKind = inferQuestionTypeFromLabel(txt) || "other";
      lastSeenQNum = null;
      continue;
    }
    if (keyKind !== "type2") continue;

    if (tag !== "table") {
      const qm = txt.match(/Câu\s*(\d+)/i);
      if (qm) lastSeenQNum = parseInt(qm[1], 10);
      const pairs = Array.from(txt.matchAll(TF_PAIR_REGEX));
      if (pairs.length >= 1) {
        const targetQ = lastSeenQNum ?? tfOrderedQNums[tfSeqIdx] ?? null;
        if (targetQ !== null) {
          const existing = tfMap.get(targetQ);
          const isNew = !existing;
          const entry = existing || {};
          for (const pm of pairs) {
            const val = parseTfToken(pm[2]);
            if (val) entry[pm[1].toLowerCase() as "a" | "b" | "c" | "d"] = val;
          }
          tfMap.set(targetQ, entry);
          if (isNew) tfSeqIdx++;
          if (Object.keys(entry).length >= 4 || entry.d !== undefined) {
            lastSeenQNum = null;
          }
        }
      }
      continue;
    }

    const rows = $(el).find("tr").toArray().filter((tr) => $(tr).closest("table")[0] === el);
    if (rows.length < 2) continue;

    let headerRowIdx = 0;
    for (let ri = 0; ri < Math.min(2, rows.length); ri++) {
      const rCells = $(rows[ri])
        .children("td, th")
        .toArray()
        .map((c) => $(c).text().replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim().toLowerCase());
      if (
        rCells.length >= 2 &&
        (/phương\s*án|lệnh\s*hỏi|^ý\b|^câu\b|nội\s*dung/i.test(rCells[0] || "") ||
          rCells.some((h) => h === "đ" || h.includes("đúng") || h === "s" || h.includes("sai")))
      ) {
        headerRowIdx = ri;
        break;
      }
    }

    const firstHeaderTxt = $(rows[0]).text().replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
    const hdrQMatch = firstHeaderTxt.match(/Câu\s*(\d+)/i);
    if (hdrQMatch && headerRowIdx > 0) {
      lastSeenQNum = parseInt(hdrQMatch[1], 10);
    }

    const headerCells = $(rows[headerRowIdx])
      .children("td, th")
      .toArray()
      .map((c) => $(c).text().replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim().toLowerCase());

    if (
      headerCells.length >= 5 &&
      /câu/i.test(headerCells[0] || "") &&
      /^(?:ý\s*)?a\b/i.test(headerCells[1] || "")
    ) {
      for (const tr of rows.slice(headerRowIdx + 1)) {
        const cells = $(tr)
          .children("td, th")
          .toArray()
          .map((c) => $(c).text().replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim());
        const qNum = parseInt((cells[0] || "").replace(/\D+/g, ""), 10);
        if (Number.isNaN(qNum)) continue;
        const entry: Partial<Record<"a" | "b" | "c" | "d", "Đ" | "S">> = {};
        tfKeys.forEach((k, ki) => {
          const v = parseTfToken(cells[ki + 1] || "");
          if (v) entry[k] = v;
        });
        if (Object.keys(entry).length > 0) {
          tfMap.set(qNum, entry);
          tfSeqIdx++;
        }
      }
      lastSeenQNum = null;
      continue;
    }

    let parsedCombined = false;
    for (const tr of rows.slice(headerRowIdx + 1)) {
      const cells = $(tr)
        .children("td, th")
        .toArray()
        .map((c) => $(c).text().replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim());
      const rowQMatch = (cells[0] || "").match(/^Câu\s*(\d+)\b/i);
      const inlinePairs = Array.from(cells.slice(1).join(" ").matchAll(TF_PAIR_REGEX));
      if (rowQMatch && inlinePairs.length >= 2) {
        const qNum = parseInt(rowQMatch[1], 10);
        const entry = tfMap.get(qNum) || {};
        for (const pm of inlinePairs) {
          const val = parseTfToken(pm[2]);
          if (val) entry[pm[1].toLowerCase() as "a" | "b" | "c" | "d"] = val;
        }
        if (Object.keys(entry).length > 0) {
          tfMap.set(qNum, entry);
          tfSeqIdx++;
          parsedCombined = true;
        }
      }
    }
    if (parsedCombined) {
      lastSeenQNum = null;
      continue;
    }

    const dungColIdx = headerCells.findIndex((h) => h === "đ" || h.includes("đúng"));
    const saiColIdx = headerCells.findIndex((h) => h === "s" || h.includes("sai"));
    const hasExplicitDsCols = dungColIdx !== -1 && saiColIdx !== -1 && headerCells.length >= 3;
    let activeQNum = lastSeenQNum ?? tfOrderedQNums[tfSeqIdx] ?? null;
    let curEntry: Partial<Record<"a" | "b" | "c" | "d", "Đ" | "S">> = {};

    const commit = () => {
      if (activeQNum !== null && Object.keys(curEntry).length > 0) {
        tfMap.set(activeQNum, { ...curEntry });
        tfSeqIdx++;
      }
      curEntry = {};
    };

    const isBlankMark = (s: string) => !s || /^(?:[-–—_\s☐○]+|\[\s*\])$/.test(s);
    const isExplicitDungMark = (s: string) =>
      /^(?:x|✓|✔|✔️|☑|☒|✅|●|•|đ|đúng|true|1)$/i.test(s);
    const isExplicitSaiText = (s: string) => /^(?:sai|false|s|0)$/i.test(s);
    const isExplicitDungText = (s: string) => /^(?:đ|đúng|true)$/i.test(s);

    rows.slice(headerRowIdx + 1).forEach((tr, ri) => {
      const cells = $(tr)
        .children("td, th")
        .toArray()
        .map((c) => $(c).text().replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim());
      const rowTxt = cells.join(" ");
      const subQMatch = (cells[0] || "").match(/^Câu\s*(\d+)\b/i);
      if (subQMatch && cells.length <= 2) {
        commit();
        activeQNum = parseInt(subQMatch[1], 10);
        return;
      }
      if (/tổng|lưu ý|quy đổi/i.test(rowTxt) && !/^[a-d]\b/i.test(cells[0] || "")) {
        return;
      }
      const mKey = (cells[0] || "").match(/^(?:ý\s*)?([a-d])\b/i);
      const subKey = (
        mKey ? mKey[1].toLowerCase() : tfKeys[Object.keys(curEntry).length] ?? tfKeys[ri]
      ) as "a" | "b" | "c" | "d" | undefined;
      if (!subKey || !tfKeys.includes(subKey)) return;

      if (hasExplicitDsCols) {
        const dMark = cells[dungColIdx] || "";
        const sMark = cells[saiColIdx] || "";
        const dEmpty = isBlankMark(dMark);
        const sEmpty = isBlankMark(sMark);
        if (isExplicitSaiText(dMark) && sEmpty) curEntry[subKey] = "S";
        else if (isExplicitDungText(sMark) && dEmpty) curEntry[subKey] = "Đ";
        else if (!dEmpty && sEmpty) curEntry[subKey] = "Đ";
        else if (!sEmpty && dEmpty) curEntry[subKey] = "S";
        else if (isExplicitDungMark(dMark) && !isExplicitDungMark(sMark)) curEntry[subKey] = "Đ";
        else if (isExplicitDungMark(sMark) && !isExplicitDungMark(dMark)) curEntry[subKey] = "S";
      } else if (cells.length >= 2) {
        for (let ci = 1; ci < cells.length; ci++) {
          const v = parseTfToken(cells[ci] || "");
          if (v) {
            curEntry[subKey] = v;
            break;
          }
        }
      }
    });
    commit();
    lastSeenQNum = null;
  }

  const invalidQuestions: TrueFalseRatioIssue[] = [];
  for (const [qNum, entry] of tfMap.entries()) {
    const vals = tfKeys.map((k) => entry[k]).filter((v): v is "Đ" | "S" => v === "Đ" || v === "S");
    const dungCount = vals.filter((v) => v === "Đ").length;
    const saiCount = vals.filter((v) => v === "S").length;
    if (vals.length >= 2 && (dungCount === 0 || saiCount === 0)) {
      invalidQuestions.push({
        qNum,
        dungCount,
        saiCount,
        answeredCount: vals.length,
      });
    }
  }

  return {
    valid: invalidQuestions.length === 0,
    checkedCount: tfMap.size,
    invalidQuestions,
  };
}

export function validateTrueFalseDistributionInHtml(
  examHtml: string
): TrueFalseValidationResult {
  const $ = cheerio.load(examHtml || "");
  return validateTrueFalseDistribution($);
}

export function postProcessExamHtml(
  examHtml: string,
  specsHtml: string,
  data: InputData
): {
  html: string;
  warnings: string[];
  tfValidation: TrueFalseValidationResult;
} {
  const $ = cheerio.load(examHtml || "");
  const type1Count =
    (data.questionConfig?.type1?.biet || 0) +
    (data.questionConfig?.type1?.hieu || 0) +
    (data.questionConfig?.type1?.van_dung || 0);

  // 1. Synchronize exam administrative header SSOT (school level, title without doubled KIỂM TRA, MÔN - LỚP)
  if (data.examFormat !== "omr-sheet") {
    normalizeExamHeaderHtml($, data.examType, data.grade, data.subject);
  } else {
    const headerTable = $("table.header-table, table.omr-header-table").first();
    if (headerTable.length > 0) {
      const tds = headerTable.find("tr").first().children("td, th");
      if (tds.length >= 2) {
        const schoolPrefix = escapeHtmlText(getSchoolLevelPrefix(data.grade));
        const canonicalTitle = escapeHtmlText(formatExamTitleHeading(data.examType));
        const canonicalSubjectLine = escapeHtmlText(
          formatSubjectGradeLine(data.subject, data.grade)
        );
        const leftHtml = $(tds[0]).html() || "";
        $(tds[0]).html(
          leftHtml.replace(/TRƯỜNG\s+(?:TIỂU\s+HỌC|THCS|THPT)/gi, schoolPrefix)
        );
        let rightHtml = $(tds[1]).html() || "";
        if (data.examType) {
          rightHtml = rightHtml.replace(
            /(?:BÀI\s+)?(?:KIỂM\s+TRA\s+)+[^\n<]{0,60}/gi,
            canonicalTitle
          );
        }
        rightHtml = rightHtml.replace(/MÔN\s*:\s*[^<\n]+/gi, canonicalSubjectLine);
        $(tds[1]).html(sanitizeVietnameseHtml(rightHtml));
      }
    }
  }

  // 2. Normalize dynamic PHẦN I..N headings for active question types (Exam & Answer Key)
  normalizeExamSectionRomanNumerals($, data.questionConfig);

  // 3. Enforce single continuous globalQuestionIndex (1..N) across all sections & range labels
  normalizeGlobalQuestionNumbering($);

  // 4. Balance A/B/C/D correct answers across Part I MCQs & sync answer key table
  rebalancePart1McqHtml($, type1Count);

  // 5. Verify & synchronize (Level - Bài Y) tags and student grid against Specs/Matrix manifest
  const manifest = extractSpecsManifest(specsHtml, data);
  const warnings = syncExamLevelTagsAndStudentGrid($, manifest, data);

  // 6. Post-validate True/False proposition distribution (must have >=1 Đúng and >=1 Sai; forbid 4-0 or 0-4)
  const tfValidation = validateTrueFalseDistribution($);
  if (!tfValidation.valid) {
    tfValidation.invalidQuestions.forEach((issue) => {
      warnings.push(
        `Câu Đúng/Sai số ${issue.qNum} vi phạm quy tắc tỷ lệ (${issue.dungCount} Đúng - ${issue.saiCount} Sai; bắt buộc phải có ít nhất 1 Đúng và 1 Sai).`
      );
    });
  }

  return {
    html: sanitizeVietnameseHtml($.html()),
    warnings,
    tfValidation,
  };
}
