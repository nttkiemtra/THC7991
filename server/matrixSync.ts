import * as cheerio from "cheerio";
import type { Element } from "domhandler";
import type { InputData, QuestionConfig } from "../types.ts";
import {
  getActiveQuestionTypes,
  buildSlotOrderForTypes,
  inferQuestionTypeFromLabel,
  getMatrixColWidths,
  getSpecsColWidths,
  QUESTION_TYPE_ORDER,
  LEVEL_ORDER,
  type ActiveQuestionTypeInfo,
  type QuestionTypeKey,
} from "../utils/questionTypeUtils.ts";

export interface QuestionSpecEntry {
  num: number;
  code: string;
  type: keyof QuestionConfig;
  level: "biet" | "hieu" | "van_dung";
  levelCode: "NB" | "TH" | "VD";
  levelLabel: string;
  lessonName: string;
  topicName: string;
  score: number;
  specRequirement?: string;
}

const SLOT_ORDER = buildSlotOrderForTypes(
  QUESTION_TYPE_ORDER.map((key) => ({ key }))
);

function getCanonicalSlotIndex(
  type: QuestionTypeKey,
  level: "biet" | "hieu" | "van_dung"
): number {
  const typeIdx = QUESTION_TYPE_ORDER.indexOf(type);
  const lvlIdx = level === "biet" ? 0 : level === "hieu" ? 1 : 2;
  return (typeIdx >= 0 ? typeIdx : 0) * 3 + lvlIdx;
}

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

function detectIncomingTableTypeMapping(
  $: cheerio.CheerioAPI,
  table: cheerio.Cheerio<Element>,
  kind: "matrix" | "specs",
  fallbackActiveTypes: ActiveQuestionTypeInfo[]
): QuestionTypeKey[] {
  const headerRows = table.find("thead tr").toArray();
  const rowsToCheck =
    headerRows.length >= 2 ? headerRows : table.find("tr").toArray().slice(0, 3);

  if (rowsToCheck.length >= 2) {
    const row2Cells = $(rowsToCheck[1]).children("th, td").toArray();
    const dangCells = row2Cells.filter((c) => {
      const colspan = parseInt($(c).attr("colspan") || "1", 10);
      const txt = $(c).text();
      return colspan === 3 || /dạng\s+[ivx]+/i.test(txt);
    });

    if (dangCells.length >= 1 && dangCells.length <= 5) {
      const inferred = dangCells.map((c) =>
        inferQuestionTypeFromLabel($(c).text())
      );
      if (inferred.every((k): k is QuestionTypeKey => k !== null)) {
        return inferred;
      }
    }
  }

  // Fallback: inspect row 1 "Mức độ nhận thức" / "Số câu hỏi theo mức độ nhận thức" colspan
  if (rowsToCheck.length >= 1) {
    const row1Cells = $(rowsToCheck[0]).children("th, td").toArray();
    for (const c of row1Cells) {
      const txt = $(c).text().toLowerCase();
      if (
        txt.includes("mức độ nhận thức") ||
        txt.includes("số câu hỏi")
      ) {
        const span = parseInt($(c).attr("colspan") || "0", 10);
        if (span === 15) return [...QUESTION_TYPE_ORDER];
        if (span > 0 && span % 3 === 0) {
          const cnt = span / 3;
          if (cnt === fallbackActiveTypes.length) {
            return fallbackActiveTypes.map((t) => t.key);
          }
          return QUESTION_TYPE_ORDER.slice(0, cnt);
        }
      }
    }
  }

  // Fallback: inspect body row length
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
    const fixedOverhead = kind === "matrix" ? 7 : 4; // matrix: 3 leading + 4 summary; specs: 4 leading
    const slotCount = maxCells - fixedOverhead;
    if (slotCount === 15) return [...QUESTION_TYPE_ORDER];
    if (slotCount > 0 && slotCount % 3 === 0) {
      const cnt = slotCount / 3;
      if (cnt === fallbackActiveTypes.length) {
        return fallbackActiveTypes.map((t) => t.key);
      }
      return QUESTION_TYPE_ORDER.slice(0, cnt);
    }
  }

  return fallbackActiveTypes.map((t) => t.key);
}

function formatScore(num: number): string {
  const rounded = Math.round(num * 100) / 100;
  if (Number.isInteger(rounded)) return `${rounded}.0`;
  return String(rounded);
}

function formatPercent(points: number, totalPoints = 10): string {
  if (totalPoints <= 0) return "0%";
  const pct = Math.round((points / totalPoints) * 1000) / 10;
  return Number.isInteger(pct) ? `${pct}%` : `${pct}%`;
}

function isFooterRowText(text: string): boolean {
  const lower = text.toLowerCase().trim();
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
  // Note: avoid splitting inside parentheses like "(1.5đ)"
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
        return `<span style="white-space:nowrap;">${m[1]}</span> <span style="white-space:nowrap; font-size:9.5px;">${m[2]}</span>`;
      }
      return `<span style="white-space:nowrap;">${code}</span>`;
    })
    .join(", ");
}

interface ParsedContentRow {
  tr: Element;
  leadingCells: Element[];
  slotCounts: number[]; // canonical length 15
  slotCodes: string[][]; // canonical length 15
  rowPoints: number;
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
      <th rowspan="3" style="padding:3px 2px; border:1px solid #000; width:3%; text-align:center; vertical-align:middle; white-space:nowrap; word-break:normal; overflow-wrap:normal; font-size:11px;">TT</th>
      <th rowspan="3" style="padding:4px; border:1px solid #000; width:${topicW}; text-align:center; vertical-align:middle;">Chủ đề</th>
      <th rowspan="3" style="padding:4px; border:1px solid #000; width:${lessonW}; text-align:center; vertical-align:middle;">Nội dung/Đơn vị kiến thức</th>
      <th colspan="${slotColSpan}" style="padding:4px; border:1px solid #000; text-align:center; vertical-align:middle;">Mức độ nhận thức</th>
      <th colspan="3" style="padding:3px 2px; border:1px solid #000; text-align:center; vertical-align:middle; white-space:nowrap; word-break:normal;">Tổng</th>
      <th rowspan="3" style="padding:3px 2px; border:1px solid #000; width:7.5%; text-align:center; vertical-align:middle; white-space:nowrap; word-break:normal; overflow-wrap:normal; font-size:11px;">Tỉ lệ % điểm</th>
    </tr>
    <tr style="background-color:#f2f2f2; font-weight:bold; text-align:center;">
      ${activeTypes
        .map(
          (t) =>
            `<th colspan="3" style="padding:3px; border:1px solid #000; text-align:center;">${t.dangLabel}<br>(${t.shortName})</th>`
        )
        .join("")}
      <th rowspan="2" style="padding:3px 1px; border:1px solid #000; width:3.8%; background-color:#e0f2fe; text-align:center; vertical-align:middle; white-space:nowrap; word-break:normal; overflow-wrap:normal; font-size:11px;">Biết</th>
      <th rowspan="2" style="padding:3px 1px; border:1px solid #000; width:3.8%; background-color:#f0fdf4; text-align:center; vertical-align:middle; white-space:nowrap; word-break:normal; overflow-wrap:normal; font-size:11px;">Hiểu</th>
      <th rowspan="2" style="padding:3px 1px; border:1px solid #000; width:3.8%; background-color:#fefce8; text-align:center; vertical-align:middle; white-space:nowrap; word-break:normal; overflow-wrap:normal; font-size:11px;">VD</th>
    </tr>
    <tr style="background-color:#f2f2f2; font-weight:bold; text-align:center;">
      ${activeSlots
        .map(
          (s) =>
            `<th style="padding:3px 1px; border:1px solid #000; width:${slotW}; background-color:${s.bgColor}; text-align:center; vertical-align:middle; white-space:nowrap; word-break:normal; overflow-wrap:normal; font-size:11px;">${s.level === "biet" ? "Biết" : s.level === "hieu" ? "Hiểu" : "VD"}</th>`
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
      <th rowspan="3" style="padding:3px 2px; border:1px solid #000; width:3%; text-align:center; vertical-align:middle; white-space:nowrap; word-break:normal; overflow-wrap:normal; font-size:11px;">TT</th>
      <th rowspan="3" style="padding:4px; border:1px solid #000; width:${topicW}; text-align:center; vertical-align:middle;">Chủ đề</th>
      <th rowspan="3" style="padding:4px; border:1px solid #000; width:${lessonW}; text-align:center; vertical-align:middle;">Nội dung/Đơn vị kiến thức</th>
      <th rowspan="3" style="padding:4px; border:1px solid #000; width:${specW}; text-align:center; vertical-align:middle;">Mức độ kiểm tra, đánh giá</th>
      <th colspan="${slotColSpan}" style="padding:4px; border:1px solid #000; text-align:center; vertical-align:middle;">Số câu hỏi theo mức độ nhận thức</th>
    </tr>
    <tr style="background-color:#f2f2f2; font-weight:bold; text-align:center;">
      ${activeTypes
        .map(
          (t) =>
            `<th colspan="3" style="padding:3px; border:1px solid #000; text-align:center;">${t.dangLabel} (${t.shortName})</th>`
        )
        .join("")}
    </tr>
    <tr style="background-color:#f2f2f2; font-weight:bold; text-align:center;">
      ${activeSlots
        .map(
          (s) =>
            `<th style="padding:3px 1px; border:1px solid #000; width:${slotW}; background-color:${s.bgColor}; text-align:center; vertical-align:middle; white-space:nowrap; word-break:normal; overflow-wrap:normal; font-size:11px;">${s.level === "biet" ? "Biết" : s.level === "hieu" ? "Hiểu" : "VD"}</th>`
        )
        .join("")}
    </tr>
  </thead>`;
}

function getSlotTargets(config: QuestionConfig): number[] {
  return SLOT_ORDER.map((s) => Math.max(0, Number(config[s.type]?.[s.level]) || 0));
}

function parseMatrixContentRows(
  $: cheerio.CheerioAPI,
  table: cheerio.Cheerio<Element>,
  fallbackActiveTypes: ActiveQuestionTypeInfo[]
): { contentRows: ParsedContentRow[]; footerRows: Element[] } {
  const incomingTypes = detectIncomingTableTypeMapping(
    $,
    table,
    "matrix",
    fallbackActiveTypes
  );
  const incomingSlotCount = incomingTypes.length * 3;
  const minRequiredCells = incomingSlotCount + 4 + 1; // at least 1 leading + incoming slots + 4 summary

  const allRows = table.find("tr").toArray();
  const contentRows: ParsedContentRow[] = [];
  const footerRows: Element[] = [];

  for (const tr of allRows) {
    const $tr = $(tr);
    if ($tr.closest("thead").length > 0) continue;
    const cells = $tr.children("td, th").toArray();
    if (cells.length === 0) continue;

    // Skip rows made purely of <th> header cells
    if (cells.every((c) => c.tagName.toLowerCase() === "th")) continue;

    const rowText = $tr.text();
    if ($tr.closest("tfoot").length > 0 || isFooterRowText(rowText)) {
      footerRows.push(tr);
      continue;
    }

    if (cells.length < minRequiredCells) continue;

    let rowTypes = incomingTypes;
    let rowSlotCount = incomingSlotCount;
    let leadingCount = cells.length - (rowSlotCount + 4);
    if (leadingCount > 3 && cells.length >= 19) {
      rowTypes = [...QUESTION_TYPE_ORDER];
      rowSlotCount = 15;
      leadingCount = cells.length - (rowSlotCount + 4);
    }
    if (leadingCount < 1 || leadingCount > 3) continue;

    const leadingCells = cells.slice(0, leadingCount);
    const rawSlotCells = cells.slice(leadingCount, leadingCount + rowSlotCount);

    const slotCounts = new Array<number>(15).fill(0);
    const slotCodes: string[][] = Array.from({ length: 15 }, () => []);

    for (let i = 0; i < rawSlotCells.length; i++) {
      const typeKey = rowTypes[Math.floor(i / 3)];
      const lvl = LEVEL_ORDER[i % 3].level;
      const canonicalIdx = getCanonicalSlotIndex(typeKey, lvl);
      const parsed = parseSlotTokens($(rawSlotCells[i]).text());
      slotCodes[canonicalIdx] = parsed;
      slotCounts[canonicalIdx] = parsed.length;
    }

    contentRows.push({
      tr,
      leadingCells,
      slotCounts,
      slotCodes,
      rowPoints: 0,
    });
  }

  return { contentRows, footerRows };
}

function getFallbackLessons(data: InputData, selectedLessonIdsList: string[]) {
  const idSet = new Set(selectedLessonIdsList);
  const rows: { tt: number; topic: string; lesson: string }[] = [];
  let idx = 1;
  (data.chapters || []).forEach((c) => {
    const active = (c.lessons || []).filter((l) => idSet.has(l.id));
    if (active.length > 0) {
      active.forEach((l) => rows.push({ tt: idx, topic: c.name, lesson: l.name }));
      idx++;
    }
  });
  return rows;
}

export function reconcileMatrixHtml(
  matrixHtml: string,
  data: InputData,
  selectedLessonIdsList: string[]
): string {
  const activeTypes = getEffectiveActiveTypes(data.questionConfig);
  const activeSlotIndices: number[] = [];
  activeTypes.forEach((t) => {
    activeSlotIndices.push(getCanonicalSlotIndex(t.key, "biet"));
    activeSlotIndices.push(getCanonicalSlotIndex(t.key, "hieu"));
    activeSlotIndices.push(getCanonicalSlotIndex(t.key, "van_dung"));
  });

  const $ = cheerio.load(matrixHtml || "");
  let table = $("table").first();

  if (table.length === 0) {
    const fallbackRows = getFallbackLessons(data, selectedLessonIdsList);
    const trailingEmptyCount = activeSlotIndices.length + 4;
    const rowsHtml = fallbackRows
      .map(
        (r, i) => `<tr>
          <td style="padding:3px; border:1px solid #000; text-align:center;">${i + 1}</td>
          <td style="padding:3px; border:1px solid #000; font-weight:bold;">${r.topic}</td>
          <td style="padding:3px; border:1px solid #000;">${r.lesson}</td>
          ${Array(trailingEmptyCount).fill('<td style="padding:3px; border:1px solid #000; text-align:center;"></td>').join("")}
        </tr>`
      )
      .join("");
    const fallbackDoc = `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body><table border="1" style="border-collapse:collapse; width:100%; table-layout:fixed; font-family:'Times New Roman', serif; font-size:10pt;">${buildMatrixHeaderHtml(activeTypes)}<tbody>${rowsHtml}</tbody></table></body></html>`;
    return reconcileMatrixHtml(fallbackDoc, data, selectedLessonIdsList);
  }

  // Parse incoming content rows BEFORE replacing thead so incoming column layout is accurately detected
  const { contentRows, footerRows } = parseMatrixContentRows(
    $,
    table,
    activeTypes
  );

  // Standardize table styling and inject dynamic colgroup
  table.attr("border", "1");
  table.attr(
    "style",
    "border-collapse:collapse; width:100%; table-layout:fixed; font-family:'Times New Roman', serif; font-size:10pt;"
  );
  table.find("colgroup").remove();
  table.prepend(buildColgroupHtml(getMatrixColWidths(activeTypes.length)));

  // Normalize thead with ONLY active question types
  const existingThead = table.find("thead");
  if (existingThead.length > 0) {
    existingThead.replaceWith(buildMatrixHeaderHtml(activeTypes));
  } else {
    table
      .find("tr")
      .toArray()
      .slice(0, 3)
      .forEach((tr) => {
        if ($(tr).children("th").length > 0) $(tr).remove();
      });
    table.find("colgroup").after(buildMatrixHeaderHtml(activeTypes));
  }

  if (contentRows.length === 0) {
    return $.html();
  }

  // Remove old footer rows & tfoot so we rebuild exact ones
  footerRows.forEach((fr) => $(fr).remove());
  table.find("tfoot").remove();

  // Reconcile 15 canonical slot counts against data.questionConfig
  const targets = getSlotTargets(data.questionConfig);
  const slotAllocatedCounts: number[][] = contentRows.map((r) => [...r.slotCounts]);

  for (let s = 0; s < 15; s++) {
    const target = targets[s];
    let current = slotAllocatedCounts.reduce((sum, r) => sum + r[s], 0);

    // Trim excess questions cleanly from rows with largest count in this slot (bottom-up)
    while (current > target) {
      let bestRow = -1;
      let maxInSlot = 0;
      for (let r = contentRows.length - 1; r >= 0; r--) {
        if (slotAllocatedCounts[r][s] > maxInSlot) {
          maxInSlot = slotAllocatedCounts[r][s];
          bestRow = r;
        }
      }
      if (bestRow === -1) break;
      slotAllocatedCounts[bestRow][s]--;
      current--;
    }

    // Add missing questions to rows with fewest total questions so lessons stay balanced
    while (current < target) {
      let bestRow = 0;
      let minTotal = Infinity;
      for (let r = 0; r < contentRows.length; r++) {
        const rowTotal = slotAllocatedCounts[r].reduce((a, b) => a + b, 0);
        if (rowTotal < minTotal) {
          minTotal = rowTotal;
          bestRow = r;
        }
      }
      slotAllocatedCounts[bestRow][s]++;
      current++;
    }
  }

  // Assign deterministic sequential question codes C1..CN across active types
  const essayDist = data.essayScoreDistribution || { biet: [], hieu: [], van_dung: [] };
  const essayIndices = { biet: 0, hieu: 0, van_dung: 0 };
  const slotRenderedCodes: string[][][] = contentRows.map(() =>
    Array.from({ length: 15 }, () => [])
  );
  const rowEssayPoints = new Array<number>(contentRows.length).fill(0);

  let qCounter = 1;
  for (const activeT of activeTypes) {
    for (let lvlIdx = 0; lvlIdx < 3; lvlIdx++) {
      const s = getCanonicalSlotIndex(activeT.key, LEVEL_ORDER[lvlIdx].level);
      const slotMeta = SLOT_ORDER[s];
      for (let r = 0; r < contentRows.length; r++) {
        const count = slotAllocatedCounts[r][s];
        for (let k = 0; k < count; k++) {
          let code = `C${qCounter}`;
          if (
            slotMeta.type === "type2" ||
            slotMeta.type === "type3" ||
            slotMeta.type === "type4"
          ) {
            code = `C${qCounter}*`;
          } else if (slotMeta.type === "essay") {
            const arr = essayDist[slotMeta.level] || [];
            const idx = essayIndices[slotMeta.level]++;
            const score =
              typeof arr[idx] === "number" && arr[idx] > 0 ? arr[idx] : 1.0;
            rowEssayPoints[r] += score;
            code = `C${qCounter} (${formatScore(score)}đ)`;
          }
          slotRenderedCodes[r][s].push(code);
          qCounter++;
        }
      }
    }
  }

  // Write exact active slot cells, row totals, and row % into each content row
  const colSlotTotals = new Array<number>(15).fill(0);
  const colSlotPoints = new Array<number>(15).fill(0);
  let grandTotalBiet = 0;
  let grandTotalHieu = 0;
  let grandTotalVd = 0;
  let grandTotalBietPts = 0;
  let grandTotalHieuPts = 0;
  let grandTotalVdPts = 0;

  for (let r = 0; r < contentRows.length; r++) {
    const row = contentRows[r];
    let rowBiet = 0;
    let rowHieu = 0;
    let rowVd = 0;
    let rowPoints = rowEssayPoints[r];

    const slotCellsHtmlParts: string[] = [];

    for (const s of activeSlotIndices) {
      const cnt = slotAllocatedCounts[r][s];
      const meta = SLOT_ORDER[s];
      const codes = slotRenderedCodes[r][s];

      colSlotTotals[s] += cnt;

      let slotPts = 0;
      if (meta.type === "type1") slotPts = cnt * 0.25;
      else if (meta.type === "type2" || meta.type === "type3" || meta.type === "type4")
        slotPts = cnt * 1.0;
      else if (meta.type === "essay") {
        slotPts = codes.reduce((acc, c) => {
          const m = c.match(/(\d+(?:\.\d+)?)\s*đ/i);
          return acc + (m ? parseFloat(m[1]) : 0);
        }, 0);
      }

      colSlotPoints[s] += slotPts;
      if (meta.type !== "essay") rowPoints += slotPts;

      if (meta.level === "biet") {
        rowBiet += cnt;
        grandTotalBietPts += slotPts;
      } else if (meta.level === "hieu") {
        rowHieu += cnt;
        grandTotalHieuPts += slotPts;
      } else {
        rowVd += cnt;
        grandTotalVdPts += slotPts;
      }

      const isSingleShortCode = codes.length <= 1 && !codes[0]?.includes("(");
      const cellStyle = `padding:3px 1px; border:1px solid #000; text-align:center; vertical-align:middle; background-color:${meta.bgColor}; font-size:11px; white-space:${isSingleShortCode ? "nowrap" : "normal"}; word-break:normal; overflow-wrap:normal;`;
      slotCellsHtmlParts.push(`<td style="${cellStyle}">${formatSlotCodesHtml(codes)}</td>`);
    }

    if (row.leadingCells.length >= 3) {
      $(row.leadingCells[0]).attr(
        "style",
        "padding:3px 2px; border:1px solid #000; text-align:center; vertical-align:middle; white-space:nowrap; word-break:normal;"
      );
    }

    grandTotalBiet += rowBiet;
    grandTotalHieu += rowHieu;
    grandTotalVd += rowVd;

    const totalRowCount = [rowBiet, rowHieu, rowVd];
    const totalColors = ["#e0f2fe", "#f0fdf4", "#fefce8"];
    const summaryCellsHtml = totalRowCount
      .map(
        (val, i) =>
          `<td style="padding:3px 2px; border:1px solid #000; text-align:center; vertical-align:middle; font-weight:bold; background-color:${totalColors[i]}; white-space:nowrap; word-break:normal; font-size:11px;">${val > 0 ? String(val) : "0"}</td>`
      )
      .join("");

    const pctCellHtml = `<td style="padding:3px 2px; border:1px solid #000; text-align:center; vertical-align:middle; font-weight:bold; white-space:nowrap; word-break:normal; font-size:11px;">${formatPercent(rowPoints, 10)}</td>`;

    // Rebuild row children cleanly so cell count strictly matches activeTypes
    const $tr = $(row.tr);
    $tr.children("td, th").slice(row.leadingCells.length).remove();
    $tr.append(slotCellsHtmlParts.join("") + summaryCellsHtml + pctCellHtml);
  }

  const grandTotalQuestions = grandTotalBiet + grandTotalHieu + grandTotalVd;
  const grandTotalPoints = grandTotalBietPts + grandTotalHieuPts + grandTotalVdPts;

  const activeTypePoints = activeTypes.map((t) => {
    const bIdx = getCanonicalSlotIndex(t.key, "biet");
    const hIdx = getCanonicalSlotIndex(t.key, "hieu");
    const vIdx = getCanonicalSlotIndex(t.key, "van_dung");
    return colSlotPoints[bIdx] + colSlotPoints[hIdx] + colSlotPoints[vIdx];
  });

  // Append canonical footer rows to tbody
  const tbody = table.find("tbody").first();
  const targetParent = tbody.length > 0 ? tbody : table;

  const footerRow1 = `<tr style="background-color:#f9f9f9; font-weight:bold; text-align:center;">
    <td colspan="3" style="padding:4px; border:1px solid #000; text-align:right; font-weight:bold;">Tổng số câu</td>
    ${activeSlotIndices
      .map(
        (sIdx) =>
          `<td style="padding:3px 1px; border:1px solid #000; text-align:center; background-color:${SLOT_ORDER[sIdx].bgColor}; white-space:nowrap; font-size:11px;">${colSlotTotals[sIdx]}</td>`
      )
      .join("")}
    <td style="padding:3px 2px; border:1px solid #000; text-align:center; background-color:#e0f2fe; white-space:nowrap; font-size:11px;">${grandTotalBiet}</td>
    <td style="padding:3px 2px; border:1px solid #000; text-align:center; background-color:#f0fdf4; white-space:nowrap; font-size:11px;">${grandTotalHieu}</td>
    <td style="padding:3px 2px; border:1px solid #000; text-align:center; background-color:#fefce8; white-space:nowrap; font-size:11px;">${grandTotalVd}</td>
    <td style="padding:3px 2px; border:1px solid #000; text-align:center; white-space:nowrap; font-size:11px;">${grandTotalQuestions}</td>
  </tr>`;

  const footerRow2 = `<tr style="background-color:#f9f9f9; font-weight:bold; text-align:center;">
    <td colspan="3" style="padding:4px; border:1px solid #000; text-align:right; font-weight:bold;">Tổng điểm</td>
    ${activeTypePoints
      .map(
        (pts) =>
          `<td colspan="3" style="padding:3px 2px; border:1px solid #000; text-align:center; white-space:nowrap; font-size:11px;">${formatScore(pts)}</td>`
      )
      .join("")}
    <td style="padding:3px 2px; border:1px solid #000; text-align:center; background-color:#e0f2fe; white-space:nowrap; font-size:11px;">${formatScore(grandTotalBietPts)}</td>
    <td style="padding:3px 2px; border:1px solid #000; text-align:center; background-color:#f0fdf4; white-space:nowrap; font-size:11px;">${formatScore(grandTotalHieuPts)}</td>
    <td style="padding:3px 2px; border:1px solid #000; text-align:center; background-color:#fefce8; white-space:nowrap; font-size:11px;">${formatScore(grandTotalVdPts)}</td>
    <td style="padding:3px 2px; border:1px solid #000; text-align:center; white-space:nowrap; font-size:11px;">${formatScore(grandTotalPoints)}</td>
  </tr>`;

  const footerRow3 = `<tr style="background-color:#f9f9f9; font-weight:bold; text-align:center;">
    <td colspan="3" style="padding:4px; border:1px solid #000; text-align:right; font-weight:bold;">Tỉ lệ %</td>
    ${activeTypePoints
      .map(
        (pts) =>
          `<td colspan="3" style="padding:3px 2px; border:1px solid #000; text-align:center; white-space:nowrap; font-size:11px;">${formatPercent(pts, grandTotalPoints || 10)}</td>`
      )
      .join("")}
    <td style="padding:3px 2px; border:1px solid #000; text-align:center; background-color:#e0f2fe; white-space:nowrap; font-size:11px;">${formatPercent(grandTotalBietPts, grandTotalPoints || 10)}</td>
    <td style="padding:3px 2px; border:1px solid #000; text-align:center; background-color:#f0fdf4; white-space:nowrap; font-size:11px;">${formatPercent(grandTotalHieuPts, grandTotalPoints || 10)}</td>
    <td style="padding:3px 2px; border:1px solid #000; text-align:center; background-color:#fefce8; white-space:nowrap; font-size:11px;">${formatPercent(grandTotalVdPts, grandTotalPoints || 10)}</td>
    <td style="padding:3px 2px; border:1px solid #000; text-align:center; white-space:nowrap; font-size:11px;">100%</td>
  </tr>`;

  targetParent.append(footerRow1 + footerRow2 + footerRow3);

  return $.html();
}

export function reconcileSpecsHtml(
  specsHtml: string,
  matrixHtml: string,
  data: InputData
): string {
  const activeTypes = getEffectiveActiveTypes(data.questionConfig);
  const activeSlotIndices: number[] = [];
  activeTypes.forEach((t) => {
    activeSlotIndices.push(getCanonicalSlotIndex(t.key, "biet"));
    activeSlotIndices.push(getCanonicalSlotIndex(t.key, "hieu"));
    activeSlotIndices.push(getCanonicalSlotIndex(t.key, "van_dung"));
  });

  const $m = cheerio.load(matrixHtml || "");
  const mTable = $m("table").first();
  const { contentRows: mRows } =
    mTable.length > 0
      ? parseMatrixContentRows($m, mTable, activeTypes)
      : { contentRows: [] };

  const $s = cheerio.load(specsHtml || "");
  let sTable = $s("table").first();

  if (sTable.length === 0) {
    return specsHtml;
  }

  // Detect incoming Specs slot mapping before modifying thead
  const incomingSpecsTypes = detectIncomingTableTypeMapping(
    $s,
    sTable,
    "specs",
    activeTypes
  );
  const incomingSpecsSlotCount = incomingSpecsTypes.length * 3;

  // Enforce fixed 100% width and dynamic <colgroup>
  sTable.attr("border", "1");
  sTable.attr(
    "style",
    "border-collapse:collapse; width:100%; table-layout:fixed; font-family:'Times New Roman', serif; font-size:10pt;"
  );
  sTable.find("colgroup").remove();
  sTable.prepend(buildColgroupHtml(getSpecsColWidths(activeTypes.length)));

  // Standardize thead with ONLY active question types
  const existingThead = sTable.find("thead");
  if (existingThead.length > 0) {
    existingThead.replaceWith(buildSpecsHeaderHtml(activeTypes));
  } else {
    sTable
      .find("tr")
      .toArray()
      .slice(0, 3)
      .forEach((tr) => {
        if ($s(tr).children("th").length > 0) $s(tr).remove();
      });
    sTable.find("colgroup").after(buildSpecsHeaderHtml(activeTypes));
  }

  // Collect specs content rows and remove old footers
  const allSpecRows = sTable.find("tr").toArray();
  const specContentRows: {
    tr: Element;
    leadingCells: Element[];
  }[] = [];

  for (const tr of allSpecRows) {
    const $tr = $s(tr);
    if ($tr.closest("thead").length > 0) continue;
    const cells = $tr.children("td, th").toArray();
    if (cells.length === 0) continue;
    if (cells.every((c) => c.tagName.toLowerCase() === "th")) continue;

    if ($tr.closest("tfoot").length > 0 || isFooterRowText($tr.text())) {
      $tr.remove();
      continue;
    }

    if (cells.length < incomingSpecsSlotCount + 1) continue;
    let leadingCount = cells.length - incomingSpecsSlotCount;
    if (leadingCount > 4 && cells.length >= 16) {
      leadingCount = cells.length - 15;
    }
    if (leadingCount < 1 || leadingCount > 4) continue;
    const leadingCells = cells.slice(0, leadingCount);
    specContentRows.push({ tr, leadingCells });
  }
  sTable.find("tfoot").remove();

  // Copy exact slot codes from Matrix rows into Specs rows (1:1 alignment for active slots)
  const colSlotTotals = new Array<number>(15).fill(0);
  const colSlotPoints = new Array<number>(15).fill(0);

  if (mRows.length > 0) {
    const syncCount = Math.min(specContentRows.length, mRows.length);
    for (let r = 0; r < syncCount; r++) {
      const mRow = mRows[r];
      const sRow = specContentRows[r];
      const slotCellsHtmlParts: string[] = [];

      for (const s of activeSlotIndices) {
        const codes = mRow.slotCodes[s];
        const meta = SLOT_ORDER[s];
        const cnt = codes.length;
        colSlotTotals[s] += cnt;

        let slotPts = 0;
        if (meta.type === "type1") slotPts = cnt * 0.25;
        else if (meta.type === "type2" || meta.type === "type3" || meta.type === "type4")
          slotPts = cnt * 1.0;
        else if (meta.type === "essay") {
          slotPts = codes.reduce((acc, c) => {
            const m = c.match(/(\d+(?:\.\d+)?)\s*đ/i);
            return acc + (m ? parseFloat(m[1]) : 0);
          }, 0);
        }
        colSlotPoints[s] += slotPts;

        const isSingleShortCode = codes.length <= 1 && !codes[0]?.includes("(");
        const cellStyle = `padding:3px 1px; border:1px solid #000; text-align:center; vertical-align:middle; background-color:${meta.bgColor}; font-size:11px; white-space:${isSingleShortCode ? "nowrap" : "normal"}; word-break:normal; overflow-wrap:normal;`;
        slotCellsHtmlParts.push(`<td style="${cellStyle}">${formatSlotCodesHtml(codes)}</td>`);
      }

      const $tr = $s(sRow.tr);
      $tr.children("td, th").slice(sRow.leadingCells.length).remove();
      $tr.append(slotCellsHtmlParts.join(""));
    }

    // Also include any excess Matrix rows if AI omitted rows in Specs
    for (let r = syncCount; r < mRows.length; r++) {
      const mRow = mRows[r];
      for (const s of activeSlotIndices) {
        const codes = mRow.slotCodes[s];
        const meta = SLOT_ORDER[s];
        const cnt = codes.length;
        colSlotTotals[s] += cnt;
        if (meta.type === "type1") colSlotPoints[s] += cnt * 0.25;
        else if (meta.type !== "essay") colSlotPoints[s] += cnt * 1.0;
        else {
          colSlotPoints[s] += codes.reduce((acc, c) => {
            const m = c.match(/(\d+(?:\.\d+)?)\s*đ/i);
            return acc + (m ? parseFloat(m[1]) : 0);
          }, 0);
        }
      }
    }
  } else {
    // Fallback compute from data.questionConfig
    const targets = getSlotTargets(data.questionConfig);
    activeSlotIndices.forEach((s) => {
      const cnt = targets[s];
      colSlotTotals[s] = cnt;
      const meta = SLOT_ORDER[s];
      if (meta.type === "type1") colSlotPoints[s] = cnt * 0.25;
      else if (meta.type !== "essay") colSlotPoints[s] = cnt * 1.0;
    });
    const dist = data.essayScoreDistribution;
    if (dist) {
      colSlotPoints[12] = (dist.biet || []).reduce((a, b) => a + b, 0);
      colSlotPoints[13] = (dist.hieu || []).reduce((a, b) => a + b, 0);
      colSlotPoints[14] = (dist.van_dung || []).reduce((a, b) => a + b, 0);
    }
  }

  // Style leading cells in Specs nicely so long text wraps cleanly without pushing columns
  for (const sRow of specContentRows) {
    const leadingCount = sRow.leadingCells.length;
    for (let i = 0; i < leadingCount; i++) {
      const $c = $s(sRow.leadingCells[i]);
      const isTtCell = i === 0 && leadingCount === 4;
      const align = isTtCell ? "center" : "left";
      $c.attr(
        "style",
        isTtCell
          ? "padding:4px 2px; border:1px solid #000; text-align:center; vertical-align:middle; white-space:nowrap; word-break:normal;"
          : `padding:5px 6px; border:1px solid #000; text-align:${align}; vertical-align:top; word-break:normal; overflow-wrap:break-word; white-space:normal; line-height:1.4;`
      );
    }
  }

  const activeTypePoints = activeTypes.map((t) => {
    const bIdx = getCanonicalSlotIndex(t.key, "biet");
    const hIdx = getCanonicalSlotIndex(t.key, "hieu");
    const vIdx = getCanonicalSlotIndex(t.key, "van_dung");
    return colSlotPoints[bIdx] + colSlotPoints[hIdx] + colSlotPoints[vIdx];
  });
  const grandTotalPoints = activeTypePoints.reduce((a, b) => a + b, 0) || 10;

  const tbody = sTable.find("tbody").first();
  const targetParent = tbody.length > 0 ? tbody : sTable;

  const footerRow1 = `<tr style="background-color:#f9f9f9; font-weight:bold; text-align:center;">
    <td colspan="4" style="padding:4px; border:1px solid #000; text-align:right; font-weight:bold;">Tổng số câu</td>
    ${activeSlotIndices
      .map(
        (sIdx) =>
          `<td style="padding:3px 1px; border:1px solid #000; text-align:center; background-color:${SLOT_ORDER[sIdx].bgColor}; white-space:nowrap; font-size:11px;">${colSlotTotals[sIdx]}</td>`
      )
      .join("")}
  </tr>`;

  const footerRow2 = `<tr style="background-color:#f9f9f9; font-weight:bold; text-align:center;">
    <td colspan="4" style="padding:4px; border:1px solid #000; text-align:right; font-weight:bold;">Tổng điểm</td>
    ${activeTypePoints
      .map(
        (pts) =>
          `<td colspan="3" style="padding:3px 2px; border:1px solid #000; text-align:center; white-space:nowrap; font-size:11px;">${formatScore(pts)}</td>`
      )
      .join("")}
  </tr>`;

  const footerRow3 = `<tr style="background-color:#f9f9f9; font-weight:bold; text-align:center;">
    <td colspan="4" style="padding:4px; border:1px solid #000; text-align:right; font-weight:bold;">Tỉ lệ %</td>
    ${activeTypePoints
      .map(
        (pts) =>
          `<td colspan="3" style="padding:3px 2px; border:1px solid #000; text-align:center; white-space:nowrap; font-size:11px;">${formatPercent(pts, grandTotalPoints)}</td>`
      )
      .join("")}
  </tr>`;

  targetParent.append(footerRow1 + footerRow2 + footerRow3);

  return $s.html();
}

function extractLevelRequirementFromSpecCell(
  rawText: string,
  level: "biet" | "hieu" | "van_dung"
): string {
  const normalized = rawText.replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
  if (!normalized) return "";

  const patterns: Record<"biet" | "hieu" | "van_dung", RegExp> = {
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

export function extractSpecsManifest(
  specsHtml: string,
  data: InputData
): QuestionSpecEntry[] {
  const $ = cheerio.load(specsHtml || "");
  const table = $("table").first();
  const entries: QuestionSpecEntry[] = [];

  if (table.length === 0) return entries;

  const activeTypes = getEffectiveActiveTypes(data.questionConfig);
  const incomingTypes = detectIncomingTableTypeMapping(
    $,
    table,
    "specs",
    activeTypes
  );
  const incomingSlotCount = incomingTypes.length * 3;

  let activeTopic = "";
  const rawEntriesBySlot: QuestionSpecEntry[][] = Array.from({ length: 15 }, () => []);

  table.find("tr").each((_, tr) => {
    const $tr = $(tr);
    if ($tr.closest("thead").length > 0 || $tr.closest("tfoot").length > 0) return;
    if (isFooterRowText($tr.text())) return;

    const cells = $tr.children("td, th").toArray();
    if (cells.length === 0 || cells.every((c) => c.tagName.toLowerCase() === "th")) return;
    if (cells.length < incomingSlotCount + 1) return;

    const leadingCount = cells.length - incomingSlotCount;
    let lessonName = "";
    if (leadingCount >= 4) {
      activeTopic = $(cells[1]).text().trim() || activeTopic;
      lessonName = $(cells[2]).text().trim();
    } else if (leadingCount === 3) {
      activeTopic = $(cells[0]).text().trim() || activeTopic;
      lessonName = $(cells[1]).text().trim();
    } else if (leadingCount === 2) {
      lessonName = $(cells[0]).text().trim();
    } else if (leadingCount === 1) {
      lessonName = activeTopic;
    }

    const specCellRawText =
      leadingCount >= 1
        ? $(cells[leadingCount - 1]).text().replace(/\s+/g, " ").trim()
        : "";

    const slotCells = cells.slice(leadingCount, leadingCount + incomingSlotCount);
    for (let i = 0; i < incomingSlotCount; i++) {
      const typeKey = incomingTypes[Math.floor(i / 3)];
      const lvl = LEVEL_ORDER[i % 3].level;
      const canonicalIdx = getCanonicalSlotIndex(typeKey, lvl);
      const meta = SLOT_ORDER[canonicalIdx];

      const specRequirement = extractLevelRequirementFromSpecCell(
        specCellRawText,
        meta.level
      );
      const tokens = parseSlotTokens($(slotCells[i]).text());
      tokens.forEach((tok) => {
        const numMatch = tok.match(/\d+/);
        const num = numMatch ? parseInt(numMatch[0], 10) : 0;
        const scoreMatch = tok.match(/(\d+(?:\.\d+)?)\s*đ/i);
        let score = 0.25;
        if (meta.type === "type1") score = 0.25;
        else if (meta.type === "type2" || meta.type === "type3" || meta.type === "type4")
          score = 1.0;
        else if (meta.type === "essay") score = scoreMatch ? parseFloat(scoreMatch[1]) : 1.0;

        rawEntriesBySlot[canonicalIdx].push({
          num,
          code: tok,
          type: meta.type,
          level: meta.level,
          levelCode: meta.levelCode,
          levelLabel: meta.levelLabel,
          lessonName,
          topicName: activeTopic,
          score,
          specRequirement,
        });
      });
    }
  });

  // Flatten sorted cleanly by question number (or slot order)
  const flattened = rawEntriesBySlot.flat();
  if (flattened.every((e) => e.num > 0)) {
    flattened.sort((a, b) => a.num - b.num);
  }

  // Ensure essay scores match essayScoreDistribution if available
  const essayDist = data.essayScoreDistribution;
  if (essayDist) {
    const idxMap = { biet: 0, hieu: 0, van_dung: 0 };
    flattened.forEach((entry) => {
      if (entry.type === "essay") {
        const arr = essayDist[entry.level] || [];
        const i = idxMap[entry.level]++;
        if (typeof arr[i] === "number" && arr[i] > 0) {
          entry.score = arr[i];
        }
      }
    });
  }

  return flattened;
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
export function normalizeExamHeaderHtml($: cheerio.CheerioAPI, examType?: string): void {
  const headerTable = $("table.header-table").first();
  if (headerTable.length === 0) return;

  const firstRow = headerTable.find("tr").first();
  const tds = firstRow.children("td, th");
  if (tds.length < 2) return;

  const leftTd = $(tds[0]);
  const rightTd = $(tds[1]);

  // Replace literal dot placeholders in left cell if present
  const leftText = leftTd.text();
  if (/\.{3,}/.test(leftText) || /TRƯỜNG|Họ và tên/i.test(leftText)) {
    // Preserve custom school name if the teacher typed one (not dots)
    const schoolMatch = leftText.match(/TRƯỜNG\s+([^\n\rL]+)/i);
    const rawSchool = schoolMatch ? schoolMatch[1].replace(/\.+/g, "").trim() : "";
    const schoolValue =
      rawSchool && !/^THCS$/i.test(rawSchool) && !/^THPT$/i.test(rawSchool)
        ? ""
        : "";

    const leftHtml = `
      <table border="0" cellpadding="0" cellspacing="0" class="header-fill-table" style="width:100%; border:none !important; border-collapse:collapse;">
        <tr>
          <td style="border:none !important; width:1%; white-space:nowrap; font-weight:bold; padding:2px 6px 2px 0; text-align:left !important;">TRƯỜNG THCS</td>
          <td class="header-dotted-cell" style="border:none !important; border-bottom:1pt dotted #000 !important; padding:2px 0; text-align:left !important;">${schoolValue || "&nbsp;"}</td>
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
  }

  // Replace literal dots in right cell ("BÀI KIỂM TRA .......") with actual examType
  let rightHtml = rightTd.html() || "";
  if (/\.{3,}/.test(rightHtml)) {
    const label = examType ? examType.toUpperCase() : "ĐỊNH KỲ";
    rightHtml = rightHtml.replace(/BÀI KIỂM TRA\s*\.{3,}/gi, `BÀI KIỂM TRA ${label}`);
    rightHtml = rightHtml.replace(/\.{4,}/g, label);
    rightTd.html(rightHtml);
  }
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

    const qMatch = text.match(/^(?:Câu|C)\s*(\d+)(?:\s*[\.\:\(]|\s*$)/i);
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

export function postProcessExamHtml(
  examHtml: string,
  specsHtml: string,
  data: InputData
): { html: string; warnings: string[] } {
  const $ = cheerio.load(examHtml || "");
  const type1Count =
    (data.questionConfig?.type1?.biet || 0) +
    (data.questionConfig?.type1?.hieu || 0) +
    (data.questionConfig?.type1?.van_dung || 0);

  // 1. Replace literal dots in exam header with clean aligned borderless fill cells (for direct format)
  if (data.examFormat !== "omr-sheet") {
    normalizeExamHeaderHtml($, data.examType);
  }

  // 2. Balance A/B/C/D correct answers across Part I MCQs & sync answer key table
  rebalancePart1McqHtml($, type1Count);

  // 3. Normalize dynamic PHẦN I..N headings for active question types (Exam & Answer Key)
  normalizeExamSectionRomanNumerals($, data.questionConfig);

  // 4. Verify & synchronize (Level - Bài Y) tags and student grid against Specs/Matrix manifest
  const manifest = extractSpecsManifest(specsHtml, data);
  const warnings = syncExamLevelTagsAndStudentGrid($, manifest, data);

  return {
    html: $.html(),
    warnings,
  };
}
