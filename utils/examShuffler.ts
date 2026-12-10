import * as XLSX from "xlsx";
import type { QuestionConfig } from "../types";
import { getActiveQuestionTypes } from "./questionTypeUtils";
import {
  formatExamTitleHeading,
  normalizeGradeLabel,
  sanitizeVietnameseHtml,
} from "./textSanitizer";

export type McqLetter = "A" | "B" | "C" | "D";
export type TfSubKey = "a" | "b" | "c" | "d";
export type TfValue = "Đ" | "S";
export type CognitiveLevel = "NB" | "TH" | "VD" | "VDC" | "UNKNOWN";

export type ExamSectionKind =
  | "mcq"
  | "true_false"
  | "matching"
  | "fill_blank"
  | "essay"
  | "other";

export interface TfAnswerMap {
  a?: TfValue;
  b?: TfValue;
  c?: TfValue;
  d?: TfValue;
}

export interface MatchingAnswerPair {
  leftNum: number;
  rightLetter: string;
}

export interface ExamVariant {
  code: string;
  isBase: boolean;
  /** Full HTML combining the shuffled student exam + its matching HƯỚNG DẪN CHẤM */
  fullHtml: string;
  /** Student exam portion only (before HƯỚNG DẪN CHẤM) */
  examOnlyHtml: string;
  /** Individual HƯỚNG DẪN CHẤM portion matching this specific exam code */
  keyOnlyHtml: string;
  /** Ordered MCQ answers: [{ questionNumber, answer }] */
  mcqAnswers: Array<{ questionNumber: number; answer: McqLetter }>;
  /** Ordered True/False answers per question */
  tfAnswers: Array<{
    questionNumber: number;
    items: TfAnswerMap;
  }>;
  /** Ordered Matching answers per question */
  matchingAnswers: Array<{
    questionNumber: number;
    pairs: MatchingAnswerPair[];
  }>;
  /** Ordered Fill-in-the-blank answers per question */
  fillBlankAnswers: Array<{
    questionNumber: number;
    answerHtml: string;
  }>;
  /** Essay grading rubric HTML (with updated question numbering if shifted) */
  essayKeyHtml: string;
  /** Diagnostic stats for quick UI display */
  stats: {
    mcqCount: number;
    tfCount: number;
    matchingCount: number;
    fillBlankCount: number;
    essayCount: number;
    mcqDistribution: Record<McqLetter, number>;
  };
}

export interface ShuffledExamBundle {
  codes: string[];
  variants: ExamVariant[];
  sectionHeadings: Partial<Record<ExamSectionKind, string>>;
  essayKeyHtml: string;
  hasMcq: boolean;
  hasTf: boolean;
  hasMatching: boolean;
  hasFillBlank: boolean;
  hasEssay: boolean;
}

export interface ShuffleExamOptions {
  examCodes: string[];
  /** If true, shuffles MCQs within each cognitive level bucket (NB -> TH -> VD) */
  shuffleMcqByLevel?: boolean;
  /** Optional integer offset to produce a fresh permutation ("Trộn lại") */
  seedOffset?: number;
  /** Optional custom DOM parser (for Node/automated test environments) */
  parseHtml?: (html: string) => Document;
}

export interface MultiCodeKeyMeta {
  subject?: string;
  grade?: string;
  examType?: string;
  duration?: number;
  questionConfig?: QuestionConfig;
  examSetLabel?: string;
}

// ---------------------------------------------------------------------------
// 1. Exam Code Generation & Parsing Helpers
// ---------------------------------------------------------------------------

/**
 * Generates an ordered list of 1..8 exam codes from a starting base code.
 * Examples:
 * - generateExamCodeList(4, "101") => ["101", "102", "103", "104"]
 * - generateExamCodeList(4, "201") => ["201", "202", "203", "204"]
 * - generateExamCodeList(3, "DE01") => ["DE01", "DE02", "DE03"]
 */
export function generateExamCodeList(
  count: number,
  baseCode: string = "101"
): string[] {
  const safeCount = Math.max(1, Math.min(8, Math.floor(Number(count) || 1)));
  const cleanedBase = (baseCode || "101").trim() || "101";

  const match = cleanedBase.match(/^(.*?)(\d+)$/);
  if (match) {
    const prefix = match[1];
    const numStr = match[2];
    const startNum = parseInt(numStr, 10);
    const padLen = numStr.length;
    return Array.from({ length: safeCount }, (_, idx) => {
      const nextNum = String(startNum + idx).padStart(padLen, "0");
      return `${prefix}${nextNum}`;
    });
  }

  return Array.from({ length: safeCount }, (_, idx) =>
    idx === 0 ? cleanedBase : `${cleanedBase}-${idx + 1}`
  );
}

/**
 * Parses a teacher-edited comma/semicolon/whitespace separated code string
 * such as "201, 202, 203, 204" into a deduplicated array of up to 8 codes.
 */
export function parseExamCodeInput(
  raw: string,
  fallbackCount: number = 1,
  baseCode: string = "101"
): string[] {
  const parts = (raw || "")
    .split(/[,;\s]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const unique: string[] = [];
  const seen = new Set<string>();
  for (const p of parts) {
    if (!seen.has(p)) {
      seen.add(p);
      unique.push(p);
    }
    if (unique.length >= 8) break;
  }

  if (unique.length === 0) {
    return generateExamCodeList(fallbackCount, baseCode);
  }
  return unique;
}

/**
 * Resolves the active list of exam codes from InputData fields.
 */
export function resolveExamCodes(
  count?: number,
  customCodes?: string[],
  baseCode?: string
): string[] {
  const safeCount = Math.max(1, Math.min(8, Math.floor(Number(count) || 1)));
  const cleanedBase = (baseCode || "101").trim() || "101";

  if (Array.isArray(customCodes) && customCodes.length > 0) {
    const valid = customCodes
      .map((c) => (c || "").trim())
      .filter(Boolean)
      .slice(0, 8);
    if (valid.length === safeCount) {
      return valid;
    }
    if (valid.length > safeCount) {
      return valid.slice(0, safeCount);
    }
    // Extend from the first custom code if user increased count
    return generateExamCodeList(safeCount, valid[0] || cleanedBase);
  }

  return generateExamCodeList(safeCount, cleanedBase);
}

// ---------------------------------------------------------------------------
// 2. Deterministic Seeded PRNG & Balanced Distribution Helpers
// ---------------------------------------------------------------------------

function hashStringToSeed(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function fisherYatesShuffle<T>(items: T[], rng: () => number): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Shuffles an array ensuring the result differs from the original order when length >= 2.
 */
function derangedShuffle<T>(items: T[], rng: () => number): T[] {
  if (items.length <= 1) return [...items];
  for (let attempt = 0; attempt < 8; attempt++) {
    const shuffled = fisherYatesShuffle(items, rng);
    const sameOrder = shuffled.every((item, idx) => item === items[idx]);
    if (!sameOrder) return shuffled;
  }
  // Fallback rotation guarantees a non-identity permutation
  return [...items.slice(1), items[0]];
}

/**
 * Permutes Column B items against an ordered Column A and original correct pairs so that
 * NO item in Column B sits on the same horizontal row as its matching Column A partner
 * (0 horizontal alignments whenever mathematically possible; <= 1 only on degenerate inputs).
 */
function derangeMatchingColumnB(
  orderedA: ParsedMatchingItem[],
  colBItems: ParsedMatchingItem[],
  origPairs: Map<number, string> | undefined,
  rng: () => number
): { orderedB: ParsedMatchingItem[]; pairs: MatchingAnswerPair[] } {
  const nB = colBItems.length;
  if (nB < 2 || !origPairs || origPairs.size === 0) {
    const fallbackB = nB >= 2 ? derangedShuffle(colBItems, rng) : [...colBItems];
    const bMap = new Map<string, string>();
    fallbackB.forEach((b, idx) => {
      bMap.set(b.origLabel.toUpperCase(), String.fromCharCode(65 + idx));
    });
    const fallbackPairs: MatchingAnswerPair[] = [];
    if (origPairs) {
      orderedA.forEach((itemA, idx) => {
        const origR = origPairs.get(itemA.origIndex);
        if (origR) {
          fallbackPairs.push({
            leftNum: idx + 1,
            rightLetter: bMap.get(origR.toUpperCase()) || origR,
          });
        }
      });
    }
    return { orderedB: fallbackB, pairs: fallbackPairs };
  }

  // targetOldBIdx[rowIdx] = index inside colBItems that matches orderedA[rowIdx]
  const targetOldBIdx = orderedA.map((a) => {
    const origR = origPairs.get(a.origIndex)?.toUpperCase();
    if (!origR) return -1;
    return colBItems.findIndex((b) => b.origLabel.toUpperCase() === origR);
  });

  const countHorizontalMatches = (perm: number[]) => {
    let cnt = 0;
    for (let i = 0; i < Math.min(orderedA.length, perm.length); i++) {
      if (targetOldBIdx[i] !== -1 && perm[i] === targetOldBIdx[i]) {
        cnt++;
      }
    }
    return cnt;
  };

  let chosenPerm: number[] = Array.from({ length: nB }, (_, i) => i);

  if (nB <= 5) {
    const allPerms: number[][] = [];
    const buildPerms = (cur: number[], usedMask: number) => {
      if (cur.length === nB) {
        allPerms.push(cur);
        return;
      }
      for (let v = 0; v < nB; v++) {
        if (!(usedMask & (1 << v))) {
          buildPerms([...cur, v], usedMask | (1 << v));
        }
      }
    };
    buildPerms([], 0);
    const zeroMatch = allPerms.filter((p) => countHorizontalMatches(p) === 0);
    const pool =
      zeroMatch.length > 0
        ? zeroMatch
        : allPerms.filter((p) => countHorizontalMatches(p) <= 1);
    const candidates = pool.length > 0 ? pool : allPerms;
    chosenPerm = candidates[Math.floor(rng() * candidates.length)];
  } else {
    let bestPerm = fisherYatesShuffle(chosenPerm, rng);
    let bestScore = countHorizontalMatches(bestPerm);
    for (let attempt = 0; attempt < 40 && bestScore > 0; attempt++) {
      const cand = fisherYatesShuffle(chosenPerm, rng);
      const sc = countHorizontalMatches(cand);
      if (sc < bestScore) {
        bestPerm = cand;
        bestScore = sc;
      }
    }
    chosenPerm = bestPerm;
  }

  const orderedB = chosenPerm.map((idx) => colBItems[idx]);
  const origBToNewLetter = new Map<string, string>();
  orderedB.forEach((item, idx) => {
    origBToNewLetter.set(item.origLabel.toUpperCase(), String.fromCharCode(65 + idx));
  });

  const pairs: MatchingAnswerPair[] = [];
  orderedA.forEach((itemA, idx) => {
    const newLeftNum = idx + 1;
    const origRightLetter = origPairs.get(itemA.origIndex);
    if (origRightLetter) {
      const newRightLetter =
        origBToNewLetter.get(origRightLetter.toUpperCase()) || origRightLetter;
      pairs.push({
        leftNum: newLeftNum,
        rightLetter: newRightLetter,
      });
    }
  });

  return { orderedB, pairs };
}

const MCQ_LETTERS: readonly McqLetter[] = ["A", "B", "C", "D"];
const TF_KEYS: readonly TfSubKey[] = ["a", "b", "c", "d"];

/**
 * Generates a balanced sequence of target MCQ answer letters (A/B/C/D) of length `count`
 * where letter frequencies differ by at most 1 and consecutive runs of 3 identical letters are avoided.
 */
function buildBalancedMcqTargets(count: number, rng: () => number): McqLetter[] {
  if (count <= 0) return [];
  const basePerLetter = Math.floor(count / 4);
  const remainder = count % 4;
  const extraLetters = fisherYatesShuffle([...MCQ_LETTERS], rng).slice(0, remainder);

  const pool: McqLetter[] = [];
  for (const letter of MCQ_LETTERS) {
    const freq = basePerLetter + (extraLetters.includes(letter) ? 1 : 0);
    for (let i = 0; i < freq; i++) pool.push(letter);
  }

  let best = fisherYatesShuffle(pool, rng);
  const countTripleRuns = (seq: McqLetter[]) => {
    let runs = 0;
    for (let i = 2; i < seq.length; i++) {
      if (seq[i] === seq[i - 1] && seq[i] === seq[i - 2]) runs++;
    }
    return runs;
  };

  let bestScore = countTripleRuns(best);
  for (let attempt = 0; attempt < 12 && bestScore > 0; attempt++) {
    const candidate = fisherYatesShuffle(pool, rng);
    const score = countTripleRuns(candidate);
    if (score < bestScore) {
      best = candidate;
      bestScore = score;
    }
  }
  return best;
}

// ---------------------------------------------------------------------------
// 3. Text & Option Lock Detection Helpers
// ---------------------------------------------------------------------------

function normalizeText(text: string): string {
  return (text || "").replace(/\s+/g, " ").trim();
}

function escapeHtml(text: string): string {
  return (text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function toRomanNumeral(num: number): string {
  const romans = ["I", "II", "III", "IV", "V", "VI"];
  return romans[num - 1] || String(num);
}

/**
 * Detects whether an MCQ option D must be locked in position D
 * (e.g., "Tất cả đều đúng", "Tất cả các đáp án trên", "Không có đáp án nào đúng"),
 * OR whether ANY option references specific letter labels (e.g., "Cả A và B đều đúng")
 * which requires keeping letter order intact to avoid breaking factual references.
 */
function analyzeMcqOptionLocks(optionTexts: string[]): {
  lockAll: boolean;
  lockD: boolean;
} {
  if (optionTexts.length !== 4) {
    return { lockAll: true, lockD: true };
  }

  const normalized = optionTexts.map((t) =>
    normalizeText(t).replace(/^[A-D]\s*[\.\:\)]\s*/i, "").trim()
  );

  // If ANY option explicitly references specific option letters like "Cả A và B", "A và C", "đáp án A",
  // locking all 4 positions prevents turning a true cross-reference into a false one.
  const letterRefPattern =
    /\b(?:cả\s+[A-D]\s*(?:và|,|&)\s*[A-D]|[A-D]\s*(?:và|,)\s*[A-D]\s*(?:đều|đúng|sai)|(?:đáp\s*án|phương\s*án|câu|ý)\s+[A-D]\b)/i;

  for (const txt of normalized) {
    if (letterRefPattern.test(txt)) {
      return { lockAll: true, lockD: true };
    }
  }

  // Check if Option D is an "All of the above / None of the above" umbrella option
  const optD = normalized[3];
  const lockDPattern =
    /(?:tất\s*cả\s*(?:đều|các|những)?(?:\s+(?:đáp\s*án|phương\s*án|ý|câu|lựa\s*chọn))?|cả\s*(?:ba|3|bốn|4|hai|2)\s*(?:đáp\s*án|phương\s*án|ý|câu)|không\s*(?:có|phải)\s*(?:đáp\s*án|phương\s*án|ý|câu)\s*nào|(?:các|những)\s*(?:đáp\s*án|phương\s*án|ý)\s*trên\s*(?:đều|đúng|sai))/i;

  if (lockDPattern.test(optD)) {
    return { lockAll: false, lockD: true };
  }

  return { lockAll: false, lockD: false };
}

function detectCognitiveLevel(stemText: string): CognitiveLevel {
  const txt = stemText || "";
  if (/\(\s*(?:VDC|Vận\s*dụng\s*cao)\b/i.test(txt)) return "VDC";
  if (/\(\s*(?:VD|Vận\s*dụng)\b/i.test(txt)) return "VD";
  if (/\(\s*(?:TH|Thông\s*hiểu|Hiểu)\b/i.test(txt)) return "TH";
  if (/\(\s*(?:NB|Nhận\s*biết|Biết)\b/i.test(txt)) return "NB";
  return "UNKNOWN";
}

export function classifySectionHeading(text: string): ExamSectionKind | null {
  const t = normalizeText(text);
  const isPartHeading =
    /^(?:PHẦN|Phần|DẠNG|Dạng)\s*(?:[IVX]+|\d+)\b/i.test(t) ||
    /^[IVX]+\s*[\.\:\-–]\s*(?:TRẮC\s*NGHIỆM|CÂU\s*(?:HỎI|TRẮC\s*NGHIỆM)|ĐÚNG|GHÉP|NỐI|ĐIỀN|TỰ\s*LUẬN)/i.test(
      t
    );
  if (!isPartHeading) {
    return null;
  }
  if (/đúng\s*[\/\-–—]?\s*sai/i.test(t)) return "true_false";
  if (/ghép\s*nối|nối\s*cột/i.test(t)) return "matching";
  if (/điền\s*khuyết|điền\s*(?:từ|vào)/i.test(t)) return "fill_blank";
  if (/tự\s*luận/i.test(t)) return "essay";
  if (/trắc\s*nghiệm|nhiều\s*lựa\s*chọn/i.test(t)) return "mcq";
  return "other";
}

export function extractQuestionNumber(text: string): number | null {
  const m = normalizeText(text).match(
    /^Câu\s*(\d+)\s*\*?(?=\s*[\.\:\(\-–]|\s+\S|\s*$)/i
  );
  if (!m) return null;
  return parseInt(m[1], 10);
}

/**
 * Replaces the leading "Câu X" (or "Câu X*") label inside a question's first element
 * while preserving all inline tags (<b>, <strong>, etc.), Scratch blocks, and styling.
 */
function replaceLeadingQuestionNumber(el: HTMLElement, newNumber: number): void {
  const doc = el.ownerDocument;
  if (!doc) return;

  // Walk text nodes in document order to find the first occurrence of "Câu <num>" (with optional "*")
  const walker = doc.createTreeWalker(el, 4 /* NodeFilter.SHOW_TEXT */);
  let node = walker.nextNode();
  const visited: Text[] = [];
  while (node) {
    const tNode = node as Text;
    const val = tNode.nodeValue || "";
    if (/Câu\s*\d+\s*\*?/i.test(val)) {
      tNode.nodeValue = val.replace(/Câu\s*\d+\s*\*?/i, `Câu ${newNumber}`);
      return;
    }
    visited.push(tNode);
    node = walker.nextNode();
  }

  // Fallback when "Câu" and "13*" are split across adjacent inline elements (e.g., <b>Câu</b> <b>13*.</b>)
  for (let i = 0; i < visited.length; i++) {
    const a = visited[i].nodeValue || "";
    if (!/Câu\s*$/i.test(a)) continue;
    let j = i + 1;
    let hadInterveningSpace = /\s$/.test(a);
    while (j < visited.length && /^\s*$/.test(visited[j].nodeValue || "")) {
      if ((visited[j].nodeValue || "").length > 0) hadInterveningSpace = true;
      j++;
    }
    if (j < visited.length) {
      const b = visited[j].nodeValue || "";
      if (/^\s*\d+\s*\*?/.test(b)) {
        visited[j].nodeValue = b.replace(
          /^\s*\d+\s*\*?/,
          hadInterveningSpace ? `${newNumber}` : ` ${newNumber}`
        );
        return;
      }
    }
  }
}

function updateSectionQuestionRangeText(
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

/**
 * Replaces a leading option/list prefix (e.g., "A.", "b)", "1.") inside an element's innerHTML
 * while preserving nested formatting, Scratch blocks, images, and formulas.
 */
function replaceLeadingPrefixHtml(
  rawHtml: string,
  pattern: RegExp,
  replacementPrefixHtml: string
): string {
  // Handle optional leading inline tags like <b>A.</b> or <strong>A.</strong>
  const stripped = rawHtml
    .replace(
      new RegExp(
        `^(\\s*(?:<(?:b|strong|span|em|i)[^>]*>\\s*)*)${pattern.source}(\\s*(?:<\\/(?:b|strong|span|em|i)>\\s*)*)`,
        "i"
      ),
      ""
    )
    .trim();
  return `${replacementPrefixHtml}${stripped}`;
}

function isStudentOrKeyMcqGridTable(tbl: HTMLTableElement): boolean {
  const rows = Array.from(tbl.querySelectorAll("tr")).filter(
    (tr) => tr.closest("table") === tbl
  );
  if (rows.length < 2) return false;
  const firstCellText = normalizeText(rows[0]?.children[0]?.textContent || "");
  const secondCellText = normalizeText(rows[1]?.children[0]?.textContent || "");
  return (
    /^Câu$/i.test(firstCellText) &&
    /^(Đáp\s*án|Trả\s*lời|Chọn)$/i.test(secondCellText)
  );
}

function isTrueFalseTableEl(tbl: HTMLTableElement): boolean {
  const rows = Array.from(tbl.querySelectorAll("tr")).filter(
    (tr) => tr.closest("table") === tbl
  );
  if (rows.length < 2) return false;
  const headerCells = Array.from(rows[0].children).map((c) =>
    normalizeText(c.textContent || "").toLowerCase()
  );
  if (headerCells.length < 3) return false;
  const h1 = headerCells[headerCells.length - 2] || "";
  const h2 = headerCells[headerCells.length - 1] || "";
  return (
    (h1 === "đ" || h1 === "đúng") &&
    (h2 === "s" || h2 === "sai")
  );
}

function isMatchingTableEl(tbl: HTMLTableElement): boolean {
  const rows = Array.from(tbl.querySelectorAll("tr")).filter(
    (tr) => tr.closest("table") === tbl
  );
  if (rows.length < 2) return false;
  const headerCells = Array.from(rows[0].children).map((c) =>
    normalizeText(c.textContent || "").toLowerCase()
  );
  if (headerCells.length < 2 || headerCells.length > 3) return false;
  return (
    /cột\s*a|cột\s*1|nội\s*dung|khái\s*niệm/i.test(headerCells[0] || "") &&
    /cột\s*b|cột\s*2|ý\s*nghĩa|mô\s*tả|đặc\s*điểm/i.test(headerCells[1] || "")
  );
}

// ---------------------------------------------------------------------------
// 4. DOM Extraction of Base Exam & Answer Key
// ---------------------------------------------------------------------------

interface ParsedMcqOption {
  origLetter: McqLetter;
  /** First element is the main <p> with "A. ...", followed by any sibling Scratch/img blocks belonging to this option */
  nodesHtml: string[];
  plainText: string;
}

interface ParsedMcqQuestion {
  origNumber: number;
  cognitiveLevel: CognitiveLevel;
  stemNodesHtml: string[];
  options: ParsedMcqOption[];
  /** True if options came from a 2x2 or 1x4 table rather than 4 separate paragraphs */
  optionLayout: "paragraphs" | "table-2x2" | "table-1x4";
  rawNodesHtml: string[];
}

interface ParsedTfSubItem {
  origKey: TfSubKey;
  contentHtml: string;
}

interface ParsedTfQuestion {
  origNumber: number;
  stemNodesHtml: string[];
  subItems: ParsedTfSubItem[];
  sourceFormat: "table" | "omr-list";
  rawNodesHtml: string[];
}

interface ParsedMatchingItem {
  origIndex: number; // 1-based for Col A, 0-based for Col B
  origLabel: string; // "1".."N" for Col A, "A".."Z" for Col B
  contentHtml: string;
}

interface ParsedMatchingQuestion {
  origNumber: number;
  stemNodesHtml: string[];
  colAHeaderHtml: string;
  colBHeaderHtml: string;
  colCHeaderHtml: string | null; // null if 2-col OMR table
  colAItems: ParsedMatchingItem[];
  colBItems: ParsedMatchingItem[];
  trailingNodesHtml: string[];
  rawNodesHtml: string[];
}

interface ParsedGenericQuestion {
  origNumber: number;
  nodesHtml: string[];
}

interface ParsedSection {
  kind: ExamSectionKind;
  headingHtml: string;
  headingText: string;
  introNodesHtml: string[];
  mcqQuestions?: ParsedMcqQuestion[];
  tfQuestions?: ParsedTfQuestion[];
  matchingQuestions?: ParsedMatchingQuestion[];
  genericQuestions?: ParsedGenericQuestion[];
}

interface ParsedBaseKey {
  mcqMap: Map<number, McqLetter>;
  tfMap: Map<number, TfAnswerMap>;
  matchingMap: Map<number, Map<number, string>>;
  fillBlankMap: Map<number, string>;
  essayKeyHtml: string;
  rawKeyHtml: string;
}

export function flattenSectionContainerNodes(nodes: HTMLElement[]): HTMLElement[] {
  const flat: HTMLElement[] = [];
  for (const el of nodes) {
    const tag = el.tagName?.toLowerCase();
    if (
      (tag === "div" || tag === "section" || tag === "article") &&
      !el.classList.contains("exam-header-block") &&
      !el.classList.contains("omr-header-block") &&
      !el.classList.contains("omr-tf-list") &&
      !el.classList.contains("scratch-block-mount") &&
      el.querySelector("h1, h2, h3, h4, p, table, div") !== null
    ) {
      flat.push(...flattenSectionContainerNodes(Array.from(el.children) as HTMLElement[]));
      continue;
    }
    flat.push(el);
  }
  return flat;
}

function splitBodyAtAnswerKey(body: HTMLElement): {
  examElements: HTMLElement[];
  keyElements: HTMLElement[];
} {
  const children = flattenSectionContainerNodes(
    Array.from(body.children) as HTMLElement[]
  );

  const keyStartIdx = children.findIndex((el) => {
    const txt = normalizeText(el.textContent || "");
    return /^HƯỚNG DẪN CHẤM/i.test(txt) && txt.length < 180;
  });

  if (keyStartIdx === -1) {
    return { examElements: children, keyElements: [] };
  }
  return {
    examElements: children.slice(0, keyStartIdx),
    keyElements: children.slice(keyStartIdx),
  };
}

/**
 * Parses an MCQ question's DOM elements into stem + 4 option objects.
 * Supports:
 * 1) Standard 4 separate <p>/<div> elements ("A. ...", "B. ...", "C. ...", "D. ...") with optional multi-node Scratch blocks per option
 * 2) Single <p> containing <br>-separated A/B/C/D options
 * 3) Option table (2x2 or 1x4) containing A., B., C., D. cells
 */
function parseMcqQuestionNodes(
  origNumber: number,
  nodes: HTMLElement[],
  doc: Document
): ParsedMcqQuestion {
  const rawNodesHtml = nodes.map((n) => n.outerHTML);
  const firstText = normalizeText(nodes[0]?.textContent || "");
  const cognitiveLevel = detectCognitiveLevel(firstText);

  // Case 1: Check for separate elements starting with A., B., C., D.
  const optionStartIndices: Array<{ letter: McqLetter; idx: number }> = [];
  for (let i = 1; i < nodes.length; i++) {
    const txt = normalizeText(nodes[i].textContent || "");
    const m = txt.match(/^([A-D])\s*[\.\:\)]\s*/);
    if (m) {
      const letter = m[1].toUpperCase() as McqLetter;
      // Avoid duplicate match for same letter
      if (!optionStartIndices.some((o) => o.letter === letter)) {
        optionStartIndices.push({ letter, idx: i });
      }
    }
  }

  if (optionStartIndices.length === 4) {
    const stemEnd = optionStartIndices[0].idx;
    const stemNodesHtml = nodes.slice(0, stemEnd).map((n) => n.outerHTML);
    const options: ParsedMcqOption[] = optionStartIndices.map((entry, oi) => {
      const nextIdx =
        oi + 1 < optionStartIndices.length
          ? optionStartIndices[oi + 1].idx
          : nodes.length;
      const optSlice = nodes.slice(entry.idx, nextIdx);
      return {
        origLetter: entry.letter,
        nodesHtml: optSlice.map((n) => n.outerHTML),
        plainText: normalizeText(optSlice.map((n) => n.textContent || "").join(" ")),
      };
    });
    return {
      origNumber,
      cognitiveLevel,
      stemNodesHtml,
      options,
      optionLayout: "paragraphs",
      rawNodesHtml,
    };
  }

  // Case 2: Check for an option table (2x2 or 1x4) inside nodes
  const optTableIdx = nodes.findIndex((n) => {
    if (n.tagName.toLowerCase() !== "table") return false;
    const cells = Array.from(n.querySelectorAll("td, th")).filter(
      (c) => c.closest("table") === n
    );
    if (cells.length !== 4) return false;
    return cells.every((c, ci) =>
      new RegExp(`^${MCQ_LETTERS[ci]}\\s*[\\.\\:\\)]`, "i").test(
        normalizeText(c.textContent || "")
      )
    );
  });

  if (optTableIdx !== -1) {
    const tbl = nodes[optTableIdx];
    const rows = Array.from(tbl.querySelectorAll("tr")).filter(
      (tr) => tr.closest("table") === tbl
    );
    const cells = Array.from(tbl.querySelectorAll("td, th")).filter(
      (c) => c.closest("table") === tbl
    );
    const stemNodesHtml = nodes.slice(0, optTableIdx).map((n) => n.outerHTML);
    const options: ParsedMcqOption[] = cells.map((cell, ci) => ({
      origLetter: MCQ_LETTERS[ci],
      nodesHtml: [cell.innerHTML],
      plainText: normalizeText(cell.textContent || ""),
    }));
    return {
      origNumber,
      cognitiveLevel,
      stemNodesHtml,
      options,
      optionLayout: rows.length === 1 ? "table-1x4" : "table-2x2",
      rawNodesHtml,
    };
  }

  // Case 3: Check if a single <p> contains <br>-separated A., B., C., D. lines
  for (let i = 0; i < nodes.length; i++) {
    const html = nodes[i].innerHTML;
    const parts = html.split(/<br\s*\/?>/i).map((p) => p.trim()).filter(Boolean);
    const optParts: Array<{ letter: McqLetter; html: string }> = [];
    const stemParts: string[] = [];
    for (const part of parts) {
      const tmp = doc.createElement("div");
      tmp.innerHTML = part;
      const txt = normalizeText(tmp.textContent || "");
      const m = txt.match(/^([A-D])\s*[\.\:\)]\s*/);
      if (m && optParts.length < 4) {
        optParts.push({ letter: m[1].toUpperCase() as McqLetter, html: part });
      } else if (optParts.length === 0) {
        stemParts.push(part);
      } else {
        optParts[optParts.length - 1].html += `<br />${part}`;
      }
    }
    if (optParts.length === 4) {
      const stemNodesHtml = nodes.slice(0, i).map((n) => n.outerHTML);
      if (stemParts.length > 0) {
        stemNodesHtml.push(`<p>${stemParts.join("<br />")}</p>`);
      }
      const options: ParsedMcqOption[] = optParts.map((op) => {
        const tmp = doc.createElement("div");
        tmp.innerHTML = op.html;
        return {
          origLetter: op.letter,
          nodesHtml: [`<p>${op.html}</p>`],
          plainText: normalizeText(tmp.textContent || ""),
        };
      });
      return {
        origNumber,
        cognitiveLevel,
        stemNodesHtml,
        options,
        optionLayout: "paragraphs",
        rawNodesHtml,
      };
    }
  }

  // Fallback: unparseable options — preserve verbatim as locked question
  return {
    origNumber,
    cognitiveLevel,
    stemNodesHtml: rawNodesHtml,
    options: [],
    optionLayout: "paragraphs",
    rawNodesHtml,
  };
}

/**
 * Parses a True/False question (supports both 3-col Đ|S table and Mẫu 2 a) b) c) d) list).
 */
function parseTfQuestionNodes(
  origNumber: number,
  nodes: HTMLElement[]
): ParsedTfQuestion {
  const rawNodesHtml = nodes.map((n) => n.outerHTML);

  // Format A: 3-column Đ/S table
  const tblIdx = nodes.findIndex(
    (n) =>
      n.tagName.toLowerCase() === "table" &&
      isTrueFalseTableEl(n as HTMLTableElement)
  );
  if (tblIdx !== -1) {
    const tbl = nodes[tblIdx] as HTMLTableElement;
    const rows = Array.from(tbl.querySelectorAll("tr")).filter(
      (tr) => tr.closest("table") === tbl
    );
    const dataRows = rows.slice(1);
    const subItems: ParsedTfSubItem[] = [];
    dataRows.forEach((tr, idx) => {
      const firstCell = tr.children[0] as HTMLElement | undefined;
      if (!firstCell) return;
      const cellTxt = normalizeText(firstCell.textContent || "");
      const m = cellTxt.match(/^([a-d])\s*[\.\)\:]/i);
      const origKey = ((m ? m[1].toLowerCase() : TF_KEYS[idx]) || "a") as TfSubKey;
      const cleanedHtml = replaceLeadingPrefixHtml(
        firstCell.innerHTML,
        /[a-d]\s*[\.\)\:]/,
        ""
      );
      if (cleanedHtml.trim()) {
        subItems.push({ origKey, contentHtml: cleanedHtml });
      }
    });

    if (subItems.length >= 2) {
      return {
        origNumber,
        stemNodesHtml: nodes.slice(0, tblIdx).map((n) => n.outerHTML),
        subItems,
        sourceFormat: "table",
        rawNodesHtml,
      };
    }
  }

  // Format B: .omr-tf-list container or individual a) b) c) d) paragraphs
  const omrListIdx = nodes.findIndex((n) => n.classList.contains("omr-tf-list"));
  if (omrListIdx !== -1) {
    const items = Array.from(nodes[omrListIdx].querySelectorAll(".omr-tf-item, p"));
    const subItems: ParsedTfSubItem[] = [];
    items.forEach((item, idx) => {
      const txt = normalizeText(item.textContent || "");
      const m = txt.match(/^([a-d])\s*[\.\)\:]/i);
      const origKey = ((m ? m[1].toLowerCase() : TF_KEYS[idx]) || "a") as TfSubKey;
      const cleanedHtml = replaceLeadingPrefixHtml(
        item.innerHTML,
        /[a-d]\s*[\.\)\:]/,
        ""
      );
      if (cleanedHtml.trim()) {
        subItems.push({ origKey, contentHtml: cleanedHtml });
      }
    });
    if (subItems.length >= 2) {
      return {
        origNumber,
        stemNodesHtml: nodes.slice(0, omrListIdx).map((n) => n.outerHTML),
        subItems,
        sourceFormat: "omr-list",
        rawNodesHtml,
      };
    }
  }

  // Format C: Separate <p> items starting with a), b), c), d)
  const itemIndices: Array<{ key: TfSubKey; idx: number }> = [];
  for (let i = 1; i < nodes.length; i++) {
    const txt = normalizeText(nodes[i].textContent || "");
    const m = txt.match(/^([a-d])\s*[\.\)\:]\s*/i);
    if (m) {
      const key = m[1].toLowerCase() as TfSubKey;
      if (!itemIndices.some((x) => x.key === key)) {
        itemIndices.push({ key, idx: i });
      }
    }
  }
  if (itemIndices.length >= 2) {
    const stemNodesHtml = nodes.slice(0, itemIndices[0].idx).map((n) => n.outerHTML);
    const subItems: ParsedTfSubItem[] = itemIndices.map((entry) => ({
      origKey: entry.key,
      contentHtml: replaceLeadingPrefixHtml(
        nodes[entry.idx].innerHTML,
        /[a-d]\s*[\.\)\:]/,
        ""
      ),
    }));
    return {
      origNumber,
      stemNodesHtml,
      subItems,
      sourceFormat: "omr-list",
      rawNodesHtml,
    };
  }

  return {
    origNumber,
    stemNodesHtml: rawNodesHtml,
    subItems: [],
    sourceFormat: "table",
    rawNodesHtml,
  };
}

/**
 * Parses a Matching (Ghép nối) question table (both 2-col OMR and 3-col Direct).
 */
function parseMatchingQuestionNodes(
  origNumber: number,
  nodes: HTMLElement[]
): ParsedMatchingQuestion {
  const rawNodesHtml = nodes.map((n) => n.outerHTML);
  const tblIdx = nodes.findIndex(
    (n) =>
      n.tagName.toLowerCase() === "table" &&
      isMatchingTableEl(n as HTMLTableElement)
  );

  if (tblIdx === -1) {
    return {
      origNumber,
      stemNodesHtml: rawNodesHtml,
      colAHeaderHtml: "Cột A",
      colBHeaderHtml: "Cột B",
      colCHeaderHtml: "Ghép nối",
      colAItems: [],
      colBItems: [],
      trailingNodesHtml: [],
      rawNodesHtml,
    };
  }

  const tbl = nodes[tblIdx] as HTMLTableElement;
  const rows = Array.from(tbl.querySelectorAll("tr")).filter(
    (tr) => tr.closest("table") === tbl
  );
  const headerCells = Array.from(rows[0].children) as HTMLElement[];
  const colAHeaderHtml = headerCells[0]?.innerHTML || "Cột A";
  const colBHeaderHtml = headerCells[1]?.innerHTML || "Cột B";
  const colCHeaderHtml =
    headerCells.length >= 3 ? headerCells[2]?.innerHTML || "Ghép nối" : null;

  const colAItems: ParsedMatchingItem[] = [];
  const colBItems: ParsedMatchingItem[] = [];

  rows.slice(1).forEach((tr, rowIdx) => {
    const cells = Array.from(tr.children) as HTMLElement[];
    const cellA = cells[0];
    const cellB = cells[1];

    if (cellA) {
      const txtA = normalizeText(cellA.textContent || "");
      if (txtA && txtA !== "\u00A0") {
        const mA = txtA.match(/^(\d+)\s*[\.\)\:\-]/);
        const origNum = mA ? parseInt(mA[1], 10) : rowIdx + 1;
        const cleanedA = replaceLeadingPrefixHtml(
          cellA.innerHTML,
          /\d+\s*[\.\)\:\-]/,
          ""
        );
        colAItems.push({
          origIndex: origNum,
          origLabel: String(origNum),
          contentHtml: cleanedA,
        });
      }
    }

    if (cellB) {
      const txtB = normalizeText(cellB.textContent || "");
      if (txtB && txtB !== "\u00A0") {
        const mB = txtB.match(/^([A-Za-z])\s*[\.\)\:\-]/);
        const origLetter = mB
          ? mB[1].toUpperCase()
          : String.fromCharCode(65 + rowIdx);
        const cleanedB = replaceLeadingPrefixHtml(
          cellB.innerHTML,
          /[A-Za-z]\s*[\.\)\:\-]/,
          ""
        );
        colBItems.push({
          origIndex: origLetter.charCodeAt(0) - 65,
          origLabel: origLetter,
          contentHtml: cleanedB,
        });
      }
    }
  });

  return {
    origNumber,
    stemNodesHtml: nodes.slice(0, tblIdx).map((n) => n.outerHTML),
    colAHeaderHtml,
    colBHeaderHtml,
    colCHeaderHtml,
    colAItems,
    colBItems,
    trailingNodesHtml: nodes.slice(tblIdx + 1).map((n) => n.outerHTML),
    rawNodesHtml,
  };
}

/**
 * Parses all answer keys from the base exam's HƯỚNG DẪN CHẤM elements.
 */
function parseBaseAnswerKey(
  keyElements: HTMLElement[],
  sections: ParsedSection[]
): ParsedBaseKey {
  const mcqMap = new Map<number, McqLetter>();
  const tfMap = new Map<number, TfAnswerMap>();
  const matchingMap = new Map<number, Map<number, string>>();
  const fillBlankMap = new Map<number, string>();
  const essayNodesHtml: string[] = [];

  const tfOrderedQNums = sections
    .filter((s) => s.kind === "true_false")
    .flatMap((s) => (s.tfQuestions || []).map((q) => q.origNumber));
  const matchingOrderedQNums = sections
    .filter((s) => s.kind === "matching")
    .flatMap((s) => (s.matchingQuestions || []).map((q) => q.origNumber));
  const fillBlankOrderedQNums = sections
    .filter((s) => s.kind === "fill_blank")
    .flatMap((s) => (s.genericQuestions || []).map((q) => q.origNumber));

  let currentKind: ExamSectionKind | null = null;
  let lastSeenQuestionNum: number | null = null;
  let tfSeqIdx = 0;
  let matchingSeqIdx = 0;
  let fillSeqIdx = 0;

  const parseTfValue = (val: string): TfValue | null => {
    const t = normalizeText(val).toUpperCase();
    if (!t) return null;
    if (t === "Đ" || t === "D" || t.startsWith("ĐÚNG") || t === "TRUE") return "Đ";
    if (t === "S" || t.startsWith("SAI") || t === "FALSE") return "S";
    return null;
  };

  for (const el of keyElements) {
    const tag = el.tagName.toLowerCase();
    const txt = normalizeText(el.textContent || "");

    const detectedHeading = classifySectionHeading(txt);
    if (detectedHeading !== null) {
      currentKind = detectedHeading;
      lastSeenQuestionNum = null;
      if (currentKind === "essay") {
        essayNodesHtml.push(el.outerHTML);
      }
      continue;
    }

    if (currentKind === "essay") {
      essayNodesHtml.push(el.outerHTML);
      continue;
    }

    // Track explicit "Câu X" markers inside HƯỚNG DẪN CHẤM
    const qMatch = txt.match(/Câu\s*(\d+)/i);
    if (qMatch && tag !== "table") {
      lastSeenQuestionNum = parseInt(qMatch[1], 10);
    }

    // ---- 1) MCQ key parsing ----
    if (currentKind === "mcq" || currentKind === null) {
      if (tag === "table") {
        const tbl = el as HTMLTableElement;
        const rows = Array.from(tbl.querySelectorAll("tr")).filter(
          (tr) => tr.closest("table") === tbl
        );
        // Horizontal paired rows (supports wrapped 10-col tables: rows 0&1, 2&3, ...)
        for (let r = 0; r + 1 < rows.length; r += 2) {
          const topCells = Array.from(rows[r].children).map((c) =>
            normalizeText(c.textContent || "")
          );
          const botCells = Array.from(rows[r + 1].children).map((c) =>
            normalizeText(c.textContent || "")
          );
          if (
            /^Câu$/i.test(topCells[0] || "") &&
            /^(Đáp\s*án|Trả\s*lời|Chọn)/i.test(botCells[0] || "")
          ) {
            for (let c = 1; c < Math.min(topCells.length, botCells.length); c++) {
              const qNum = parseInt(topCells[c].replace(/\D+/g, ""), 10);
              const ansMatch = botCells[c].toUpperCase().match(/\b([A-D])\b/);
              if (!Number.isNaN(qNum) && ansMatch) {
                mcqMap.set(qNum, ansMatch[1] as McqLetter);
              }
            }
          }
        }
        // Fallback: vertical 2-col table (Câu | Đáp án)
        if (mcqMap.size === 0 && rows.length >= 2) {
          for (const tr of rows) {
            const cells = Array.from(tr.children).map((c) =>
              normalizeText(c.textContent || "")
            );
            if (cells.length === 2) {
              const qNum = parseInt(cells[0].replace(/\D+/g, ""), 10);
              const ansMatch = cells[1].toUpperCase().match(/^([A-D])$/);
              if (!Number.isNaN(qNum) && ansMatch) {
                mcqMap.set(qNum, ansMatch[1] as McqLetter);
              }
            }
          }
        }
      } else if (currentKind === "mcq") {
        // Inline MCQ answers like "1-A, 2-B" or "Câu 1: A"
        const pairs = txt.matchAll(/(?:Câu\s*)?(\d+)\s*[\.\:\-–]\s*([A-D])\b/gi);
        for (const p of pairs) {
          mcqMap.set(parseInt(p[1], 10), p[2].toUpperCase() as McqLetter);
        }
      }
    }

    // ---- 2) True/False key parsing ----
    if (currentKind === "true_false") {
      const TF_PAIR_REGEX =
        /(?<![a-zA-ZÀ-ỹ0-9_])([a-d])\s*[\)\.\:\-–]\s*(Đúng|Sai|True|False|Đ|S)(?![a-zA-ZÀ-ỹ0-9_])/gi;

      if (tag === "table") {
        const tbl = el as HTMLTableElement;
        const rows = Array.from(tbl.querySelectorAll("tr")).filter(
          (tr) => tr.closest("table") === tbl
        );

        // Locate real header row (handles optional leading title row like <th colspan="3">Câu 13</th>)
        let headerRowIdx = 0;
        for (let ri = 0; ri < Math.min(2, rows.length); ri++) {
          const rCells = Array.from(rows[ri].children).map((c) =>
            normalizeText(c.textContent || "").toLowerCase()
          );
          if (
            rCells.length >= 2 &&
            (/phương\s*án|lệnh\s*hỏi|^ý\b|^câu\b|nội\s*dung/i.test(rCells[0] || "") ||
              rCells.some((h) => h === "đ" || h.includes("đúng") || h === "s" || h.includes("sai")))
          ) {
            headerRowIdx = ri;
            break;
          }
        }

        const headerCells = Array.from(rows[headerRowIdx]?.children || []).map((c) =>
          normalizeText(c.textContent || "").toLowerCase()
        );
        const firstHeaderRowText = normalizeText(rows[0]?.textContent || "");
        const headerQMatch = firstHeaderRowText.match(/Câu\s*(\d+)/i);
        if (headerQMatch && headerRowIdx > 0) {
          lastSeenQuestionNum = parseInt(headerQMatch[1], 10);
        }

        // Format 2a: Wide summary table (Câu | a | b | c | d  OR  Câu | Ý a) | Ý b) | Ý c) | Ý d))
        if (
          headerCells.length >= 5 &&
          /câu/i.test(headerCells[0] || "") &&
          /^(?:ý\s*)?a\b/i.test(headerCells[1] || "")
        ) {
          for (const tr of rows.slice(headerRowIdx + 1)) {
            const cells = Array.from(tr.children).map((c) =>
              normalizeText(c.textContent || "")
            );
            const qNum = parseInt((cells[0] || "").replace(/\D+/g, ""), 10);
            if (Number.isNaN(qNum)) continue;
            const entry: TfAnswerMap = {};
            TF_KEYS.forEach((k, ki) => {
              const v = parseTfValue(cells[ki + 1] || "");
              if (v) entry[k] = v;
            });
            if (Object.keys(entry).length > 0) {
              tfMap.set(qNum, entry);
              tfSeqIdx++;
            }
          }
          lastSeenQuestionNum = null;
        } else {
          // Format 2c: Combined rubric table (| Câu 13 | a) Đúng, b) Sai, c) Đúng, d) Sai | 1,0đ |)
          let parsedCombinedRows = false;
          for (const tr of rows.slice(headerRowIdx + 1)) {
            const cells = Array.from(tr.children).map((c) =>
              normalizeText(c.textContent || "")
            );
            const c0 = cells[0] || "";
            const rowQMatch = c0.match(/^Câu\s*(\d+)\b/i);
            const joinedRest = cells.slice(1).join(" ");
            const inlinePairs = Array.from(joinedRest.matchAll(TF_PAIR_REGEX));
            if (rowQMatch && inlinePairs.length >= 2) {
              const qNum = parseInt(rowQMatch[1], 10);
              const entry: TfAnswerMap = tfMap.get(qNum) || {};
              for (const pm of inlinePairs) {
                const k = pm[1].toLowerCase() as TfSubKey;
                const v = parseTfValue(pm[2]);
                if (v) entry[k] = v;
              }
              if (Object.keys(entry).length > 0) {
                tfMap.set(qNum, entry);
                tfSeqIdx++;
                parsedCombinedRows = true;
              }
            }
          }

          if (!parsedCombinedRows) {
            // Format 2b: Per-question 3-col (Phương án | Đúng | Sai) OR 2-col (Phương án | Đáp án) OR multi-question grouped table
            const dungColIdx = headerCells.findIndex(
              (h) => h === "đ" || h.includes("đúng")
            );
            const saiColIdx = headerCells.findIndex(
              (h) => h === "s" || h.includes("sai")
            );
            const hasExplicitDsCols =
              dungColIdx !== -1 && saiColIdx !== -1 && headerCells.length >= 3;

            let activeTableQNum =
              lastSeenQuestionNum ?? tfOrderedQNums[tfSeqIdx] ?? null;
            let currentEntry: TfAnswerMap = {};

            const commitTableEntry = () => {
              if (activeTableQNum !== null && Object.keys(currentEntry).length > 0) {
                tfMap.set(activeTableQNum, { ...currentEntry });
                tfSeqIdx++;
              }
              currentEntry = {};
            };

            const isBlankMark = (s: string) =>
              !s || /^(?:[-–—_\s☐○]+|\[\s*\])$/.test(s);
            const isExplicitDungMark = (s: string) =>
              /^(?:x|✓|✔|✔️|☑|☒|✅|●|•|đ|đúng|true|1)$/i.test(s);
            const isExplicitSaiText = (s: string) =>
              /^(?:sai|false|s|0)$/i.test(s);
            const isExplicitDungText = (s: string) =>
              /^(?:đ|đúng|true)$/i.test(s);

            rows.slice(headerRowIdx + 1).forEach((tr, ri) => {
              const cells = Array.from(tr.children).map((c) =>
                normalizeText(c.textContent || "")
              );
              const rowTxt = cells.join(" ");
              // Check if a sub-header row introduces a new Câu X inside a single table
              const subQMatch = (cells[0] || "").match(/^Câu\s*(\d+)\b/i);
              if (subQMatch && cells.length <= 2) {
                commitTableEntry();
                activeTableQNum = parseInt(subQMatch[1], 10);
                return;
              }
              if (/tổng|lưu ý|quy đổi/i.test(rowTxt) && !/^[a-d]\b/i.test(cells[0] || "")) {
                return;
              }

              const mKey = (cells[0] || "").match(/^(?:ý\s*)?([a-d])\b/i);
              const subKey = (
                mKey ? mKey[1].toLowerCase() : TF_KEYS[Object.keys(currentEntry).length] ?? TF_KEYS[ri]
              ) as TfSubKey | undefined;
              if (!subKey || !TF_KEYS.includes(subKey)) return;

              if (hasExplicitDsCols) {
                const dungMark = normalizeText(cells[dungColIdx] || "");
                const saiMark = normalizeText(cells[saiColIdx] || "");
                const dungEmpty = isBlankMark(dungMark);
                const saiEmpty = isBlankMark(saiMark);
                if (isExplicitSaiText(dungMark) && saiEmpty) currentEntry[subKey] = "S";
                else if (isExplicitDungText(saiMark) && dungEmpty) currentEntry[subKey] = "Đ";
                else if (!dungEmpty && saiEmpty) currentEntry[subKey] = "Đ";
                else if (!saiEmpty && dungEmpty) currentEntry[subKey] = "S";
                else if (isExplicitDungMark(dungMark) && !isExplicitDungMark(saiMark)) currentEntry[subKey] = "Đ";
                else if (isExplicitDungMark(saiMark) && !isExplicitDungMark(dungMark)) currentEntry[subKey] = "S";
              } else if (cells.length >= 2) {
                for (let ci = 1; ci < cells.length; ci++) {
                  const v = parseTfValue(cells[ci] || "");
                  if (v) {
                    currentEntry[subKey] = v;
                    break;
                  }
                }
              }
            });

            commitTableEntry();
            lastSeenQuestionNum = null;
          }
        }
      } else {
        // Inline or multi-line text: "Câu 13: a) Đúng, b) Sai..." OR separate lines "a) Đúng" ... "d) Sai"
        const subMatches = Array.from(txt.matchAll(TF_PAIR_REGEX));
        if (subMatches.length >= 1) {
          const targetQNum =
            lastSeenQuestionNum ?? tfOrderedQNums[tfSeqIdx] ?? null;
          if (targetQNum !== null) {
            const existing = tfMap.get(targetQNum);
            const isNewEntry = !existing;
            const entry: TfAnswerMap = existing || {};
            for (const m of subMatches) {
              const k = m[1].toLowerCase() as TfSubKey;
              const v = parseTfValue(m[2]);
              if (v) entry[k] = v;
            }
            tfMap.set(targetQNum, entry);
            if (isNewEntry) tfSeqIdx++;
            if (Object.keys(entry).length >= 4 || entry.d !== undefined) {
              lastSeenQuestionNum = null;
            }
          }
        }
      }
    }

    // ---- 3) Matching key parsing ----
    if (currentKind === "matching") {
      if (tag === "table") {
        const tbl = el as HTMLTableElement;
        const rows = Array.from(tbl.querySelectorAll("tr")).filter(
          (tr) => tr.closest("table") === tbl
        );

        // First check if this table encodes multiple questions (row-per-question: | Câu 15 | 1-B, 2-A |)
        let parsedMultiRowMatching = false;
        for (const tr of rows) {
          const cells = Array.from(tr.children).map((c) =>
            normalizeText(c.textContent || "")
          );
          const rowQMatch = (cells[0] || "").match(/^Câu\s*(\d+)\b/i);
          if (rowQMatch && cells.length >= 2) {
            const rowQNum = parseInt(rowQMatch[1], 10);
            const restTxt = cells.slice(1).join(" ");
            const rowPairs = matchingMap.get(rowQNum) || new Map<number, string>();
            for (const pm of restTxt.matchAll(
              /\b(\d+)\s*(?:[-–—→:]|nối\s*với)\s*([A-Z])\b/gi
            )) {
              rowPairs.set(parseInt(pm[1], 10), pm[2].toUpperCase());
            }
            if (rowPairs.size > 0) {
              matchingMap.set(rowQNum, rowPairs);
              matchingSeqIdx++;
              parsedMultiRowMatching = true;
            }
          }
        }

        if (!parsedMultiRowMatching) {
          const targetQNum =
            lastSeenQuestionNum ?? matchingOrderedQNums[matchingSeqIdx] ?? null;
          if (targetQNum !== null) {
            const pairMap = matchingMap.get(targetQNum) || new Map<number, string>();
            for (const tr of rows) {
              const cells = Array.from(tr.children).map((c) =>
                normalizeText(c.textContent || "")
              );
              if (cells.length >= 2) {
                // Check cell pair like "1 | B" or "1-B" inside cells
                const leftNum = parseInt(cells[0].replace(/\D+/g, ""), 10);
                const rightMatch = cells[cells.length - 1]
                  .toUpperCase()
                  .match(/^([A-Z])\b/);
                if (!Number.isNaN(leftNum) && rightMatch) {
                  pairMap.set(leftNum, rightMatch[1]);
                  continue;
                }
                const joined = cells.join(" ");
                for (const pm of joined.matchAll(/(\d+)\s*[-–—→:]\s*([A-Z])\b/gi)) {
                  pairMap.set(parseInt(pm[1], 10), pm[2].toUpperCase());
                }
              }
            }
            if (pairMap.size > 0) {
              matchingMap.set(targetQNum, pairMap);
              matchingSeqIdx++;
              lastSeenQuestionNum = null;
            }
          }
        } else {
          lastSeenQuestionNum = null;
        }
      } else {
        // Support single or multi-question inline paragraphs ("Câu 15: 1-B, 2-A ... Câu 16: 1-A, 2-B")
        const segments = /Câu\s*\d+/i.test(txt)
          ? txt.split(/(?=Câu\s*\d+\b)/i).filter((s) => s.trim())
          : [txt];

        for (const seg of segments) {
          const segQMatch = seg.match(/^Câu\s*(\d+)/i);
          const targetQNum =
            (segQMatch ? parseInt(segQMatch[1], 10) : null) ??
            lastSeenQuestionNum ??
            matchingOrderedQNums[matchingSeqIdx] ??
            null;
          if (targetQNum === null) continue;
          const pairMap = matchingMap.get(targetQNum) || new Map<number, string>();
          // Strip leading "Câu X:" or "Câu X*:" so question number isn't mistaken for pair 1
          const bodyTxt = seg.replace(/^Câu\s*\d+\s*\*?\s*[\.\:\-–]?\s*/i, "");
          for (const pm of bodyTxt.matchAll(
            /\b(\d+)\s*(?:[-–—→:]|nối\s*với)\s*([A-Z])\b/gi
          )) {
            pairMap.set(parseInt(pm[1], 10), pm[2].toUpperCase());
          }
          if (pairMap.size > 0) {
            matchingMap.set(targetQNum, pairMap);
            matchingSeqIdx++;
            lastSeenQuestionNum = null;
          }
        }
      }
    }

    // ---- 4) Fill-in-the-blank key parsing ----
    if (currentKind === "fill_blank") {
      if (tag === "table") {
        const tbl = el as HTMLTableElement;
        const rows = Array.from(tbl.querySelectorAll("tr")).filter(
          (tr) => tr.closest("table") === tbl
        );
        for (const tr of rows.slice(1)) {
          const cells = Array.from(tr.children) as HTMLElement[];
          if (cells.length >= 2) {
            const qNum = parseInt(
              normalizeText(cells[0].textContent || "").replace(/\D+/g, ""),
              10
            );
            if (!Number.isNaN(qNum)) {
              fillBlankMap.set(qNum, cells[1].innerHTML.trim());
            }
          }
        }
      } else if (txt) {
        const qNum =
          extractQuestionNumber(txt) ??
          lastSeenQuestionNum ??
          fillBlankOrderedQNums[fillSeqIdx] ??
          null;
        if (qNum !== null) {
          const cleaned = replaceLeadingPrefixHtml(
            el.innerHTML,
            /Câu\s*\d+\s*\*?\s*[\.\:\-–]?/,
            ""
          );
          if (cleaned) {
            fillBlankMap.set(qNum, cleaned);
            fillSeqIdx++;
          }
        }
      }
    }
  }

  return {
    mcqMap,
    tfMap,
    matchingMap,
    fillBlankMap,
    essayKeyHtml: essayNodesHtml.join("\n"),
    rawKeyHtml: keyElements.map((el) => el.outerHTML).join("\n"),
  };
}

export function extractExamAnswerKeyFromElements(
  keyElements: HTMLElement[],
  examElements?: HTMLElement[]
): Pick<ParsedBaseKey, "mcqMap" | "tfMap" | "matchingMap" | "fillBlankMap"> {
  const sections: ParsedSection[] = [];
  if (examElements && examElements.length > 0) {
    let currentKind: ExamSectionKind | null = null;
    const tfNums: number[] = [];
    const matchingNums: number[] = [];
    const fillNums: number[] = [];
    for (const el of examElements) {
      const txt = normalizeText(el.textContent || "");
      const sec = classifySectionHeading(txt);
      if (sec !== null) {
        currentKind = sec;
        continue;
      }
      if (el.tagName?.toLowerCase() === "table") continue;
      const qNum = extractQuestionNumber(txt);
      if (qNum !== null) {
        if (currentKind === "true_false") tfNums.push(qNum);
        else if (currentKind === "matching") matchingNums.push(qNum);
        else if (currentKind === "fill_blank") fillNums.push(qNum);
      }
    }
    if (tfNums.length > 0) {
      sections.push({
        kind: "true_false",
        headingHtml: "",
        headingText: "",
        introNodesHtml: [],
        tfQuestions: tfNums.map((origNumber) => ({
          origNumber,
          stemNodesHtml: [],
          subItems: [],
          sourceFormat: "table",
          rawNodesHtml: [],
        })),
      });
    }
    if (matchingNums.length > 0) {
      sections.push({
        kind: "matching",
        headingHtml: "",
        headingText: "",
        introNodesHtml: [],
        matchingQuestions: matchingNums.map((origNumber) => ({
          origNumber,
          stemNodesHtml: [],
          colCount: 2,
          colAHeaderHtml: "",
          colBHeaderHtml: "",
          colCHeaderHtml: "",
          colAItems: [],
          colBItems: [],
          trailingNodesHtml: [],
          rawNodesHtml: [],
        })),
      });
    }
    if (fillNums.length > 0) {
      sections.push({
        kind: "fill_blank",
        headingHtml: "",
        headingText: "",
        introNodesHtml: [],
        genericQuestions: fillNums.map((origNumber) => ({
          origNumber,
          nodesHtml: [],
        })),
      });
    }
  }

  const parsed = parseBaseAnswerKey(keyElements, sections);
  return {
    mcqMap: parsed.mcqMap,
    tfMap: parsed.tfMap,
    matchingMap: parsed.matchingMap,
    fillBlankMap: parsed.fillBlankMap,
  };
}

// ---------------------------------------------------------------------------
// 5. Render Helpers for Shuffled Questions & Per-Code Answer Key
// ---------------------------------------------------------------------------

function buildMcqOptionHtml(
  opt: ParsedMcqOption,
  newLetter: McqLetter
): string[] {
  if (opt.nodesHtml.length === 0) return [];
  const firstHtml = opt.nodesHtml[0];
  // Extract outer tag wrapper (<p ...>inner</p>)
  const m = firstHtml.match(/^(\s*<([a-z0-9]+)([^>]*)>)([\s\S]*)(<\/\2>\s*)$/i);
  if (m) {
    const openTag = m[1];
    const inner = m[4];
    const closeTag = m[5];
    const updatedInner = replaceLeadingPrefixHtml(
      inner,
      /[A-D]\s*[\.\:\)]/,
      `<b>${newLetter}.</b> `
    );
    return [`${openTag}${updatedInner}${closeTag}`, ...opt.nodesHtml.slice(1)];
  }
  return [
    `<p><b>${newLetter}.</b> ${replaceLeadingPrefixHtml(
      firstHtml,
      /[A-D]\s*[\.\:\)]/,
      ""
    )}</p>`,
    ...opt.nodesHtml.slice(1),
  ];
}

function buildMcqOptionsTableHtml(
  orderedOptions: Array<{ opt: ParsedMcqOption; newLetter: McqLetter }>,
  layout: "table-2x2" | "table-1x4"
): string {
  const cellHtmls = orderedOptions.map(({ opt, newLetter }) => {
    const inner = replaceLeadingPrefixHtml(
      opt.nodesHtml[0] || "",
      /[A-D]\s*[\.\:\)]/,
      `<b>${newLetter}.</b> `
    );
    return `<td style="border:none !important; padding:2px 6px; vertical-align:top;">${inner}</td>`;
  });

  if (layout === "table-1x4") {
    return `<table border="0" style="width:100%; border:none !important; border-collapse:collapse; margin:2pt 0;"><tr>${cellHtmls.join("")}</tr></table>`;
  }
  return `<table border="0" style="width:100%; border:none !important; border-collapse:collapse; margin:2pt 0;"><tr>${cellHtmls[0]}${cellHtmls[1]}</tr><tr>${cellHtmls[2]}${cellHtmls[3]}</tr></table>`;
}

function buildTfSubItemsHtml(
  orderedItems: Array<{ item: ParsedTfSubItem; newKey: TfSubKey }>,
  sourceFormat: "table" | "omr-list"
): string {
  if (sourceFormat === "omr-list") {
    const ps = orderedItems
      .map(
        ({ item, newKey }) =>
          `<p class="omr-tf-item" style="margin:0 0 0 16px; text-align:left;"><b>${newKey})</b> ${item.contentHtml}</p>`
      )
      .join("\n");
    return `<div class="omr-tf-list" style="margin:0;">\n${ps}\n</div>`;
  }

  const rows = orderedItems
    .map(
      ({ item, newKey }) => `<tr>
        <td style="width:78%; border:1px solid black; padding:5px; text-align:justify;"><b>${newKey})</b> ${item.contentHtml}</td>
        <td style="width:11%; border:1px solid black; padding:5px; text-align:center;">&nbsp;</td>
        <td style="width:11%; border:1px solid black; padding:5px; text-align:center;">&nbsp;</td>
      </tr>`
    )
    .join("\n");

  return `<table border="1" style="width:100%; border-collapse:collapse; border:1px solid black; margin:6pt 0;">
    <thead>
      <tr>
        <th style="width:78%; border:1px solid black; padding:5px; text-align:center;">Lệnh hỏi</th>
        <th style="width:11%; border:1px solid black; padding:5px; text-align:center;">Đ</th>
        <th style="width:11%; border:1px solid black; padding:5px; text-align:center;">S</th>
      </tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>`;
}

function buildMatchingTableHtml(
  q: ParsedMatchingQuestion,
  orderedA: ParsedMatchingItem[],
  orderedB: ParsedMatchingItem[]
): string {
  const rowCount = Math.max(orderedA.length, orderedB.length);
  const wA = "50%";
  const wB = "50%";

  const bodyRows = Array.from({ length: rowCount }, (_, idx) => {
    const itemA = orderedA[idx];
    const itemB = orderedB[idx];
    const htmlA = itemA ? `<b>${idx + 1}.</b> ${itemA.contentHtml}` : "&nbsp;";
    const htmlB = itemB
      ? `<b>${String.fromCharCode(65 + idx)}.</b> ${itemB.contentHtml}`
      : "&nbsp;";
    return `<tr>
      <td style="width:${wA}; border:1px solid black; padding:5px; vertical-align:top; text-align:justify;">${htmlA}</td>
      <td style="width:${wB}; border:1px solid black; padding:5px; vertical-align:top; text-align:justify;">${htmlB}</td>
    </tr>`;
  }).join("\n");

  return `<table class="omr-matching-table" border="1" style="width:100%; border-collapse:collapse; border:1px solid black; table-layout:fixed; margin:6pt 0;">
    <colgroup>
      <col style="width:${wA};" />
      <col style="width:${wB};" />
    </colgroup>
    <thead>
      <tr>
        <th style="width:${wA}; border:1px solid black; padding:5px; text-align:center; font-weight:bold;">${q.colAHeaderHtml}</th>
        <th style="width:${wB}; border:1px solid black; padding:5px; text-align:center; font-weight:bold;">${q.colBHeaderHtml}</th>
      </tr>
    </thead>
    <tbody>${bodyRows}</tbody>
  </table>`;
}

function buildSingleVariantKeyHtml(
  code: string,
  sections: ParsedSection[],
  mcqAnswers: Array<{ questionNumber: number; answer: McqLetter }>,
  tfAnswers: Array<{ questionNumber: number; items: TfAnswerMap }>,
  matchingAnswers: Array<{ questionNumber: number; pairs: MatchingAnswerPair[] }>,
  fillBlankAnswers: Array<{ questionNumber: number; answerHtml: string }>,
  essayKeyHtml: string
): string {
  const blocks: string[] = [
    `<h2 style="text-align: center; font-weight: bold; margin: 16px 0 8px 0; text-transform: uppercase;">HƯỚNG DẪN CHẤM VÀ THANG ĐIỂM (MÃ ĐỀ: ${escapeHtml(code)})</h2>`,
  ];

  let partCounter = 0;

  for (const sec of sections) {
    if (sec.kind === "mcq" && mcqAnswers.length > 0) {
      partCounter++;
      const roman = toRomanNumeral(partCounter);
      blocks.push(
        `<p><b>PHẦN ${roman}. TRẮC NGHIỆM NHIỀU LỰA CHỌN (Mã đề ${escapeHtml(code)})</b></p>`
      );
      // Chunk into rows of max 10 columns
      for (let start = 0; start < mcqAnswers.length; start += 10) {
        const chunk = mcqAnswers.slice(start, start + 10);
        const qCells = chunk
          .map(
            (a) =>
              `<th style="border:1px solid black; padding:4px; text-align:center; font-weight:bold;">${a.questionNumber}</th>`
          )
          .join("");
        const aCells = chunk
          .map(
            (a) =>
              `<td style="border:1px solid black; padding:4px; text-align:center; font-weight:bold;">${a.answer}</td>`
          )
          .join("");
        blocks.push(`<table border="1" style="width:100%; border-collapse:collapse; border:1px solid black; margin:6pt 0;">
          <tr><th style="border:1px solid black; padding:4px; text-align:center; white-space:nowrap;">Câu</th>${qCells}</tr>
          <tr><td style="border:1px solid black; padding:4px; text-align:center; font-weight:bold; white-space:nowrap;">Đáp án</td>${aCells}</tr>
        </table>`);
      }
    } else if (sec.kind === "true_false" && tfAnswers.length > 0) {
      partCounter++;
      const roman = toRomanNumeral(partCounter);
      blocks.push(
        `<p><b>PHẦN ${roman}. ĐÚNG / SAI (Mã đề ${escapeHtml(code)})</b></p>`
      );
      for (const tf of tfAnswers) {
        blocks.push(`<p><b>Câu ${tf.questionNumber}:</b></p>`);
        const rows = TF_KEYS.filter((k) => tf.items[k])
          .map((k) => {
            const val = tf.items[k];
            return `<tr>
              <td style="border:1px solid black; padding:4px; text-align:center; font-weight:bold;">${k})</td>
              <td style="border:1px solid black; padding:4px; text-align:center; font-weight:bold;">${val === "Đ" ? "X" : ""}</td>
              <td style="border:1px solid black; padding:4px; text-align:center; font-weight:bold;">${val === "S" ? "X" : ""}</td>
            </tr>`;
          })
          .join("");
        blocks.push(`<table border="1" style="width:100%; border-collapse:collapse; border:1px solid black; margin:4pt 0 8pt 0;">
          <thead>
            <tr>
              <th style="width:40%; border:1px solid black; padding:4px; text-align:center;">Phương án</th>
              <th style="width:30%; border:1px solid black; padding:4px; text-align:center;">Đúng</th>
              <th style="width:30%; border:1px solid black; padding:4px; text-align:center;">Sai</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>`);
      }
    } else if (sec.kind === "matching" && matchingAnswers.length > 0) {
      partCounter++;
      const roman = toRomanNumeral(partCounter);
      blocks.push(
        `<p><b>PHẦN ${roman}. GHÉP NỐI (Mã đề ${escapeHtml(code)})</b></p>`
      );
      for (const m of matchingAnswers) {
        const pairStr = m.pairs
          .map((p) => `${p.leftNum}-${p.rightLetter}`)
          .join(", ");
        blocks.push(
          `<p><b>Câu ${m.questionNumber}:</b> ${escapeHtml(pairStr || "(Xem đề gốc)")}</p>`
        );
      }
    } else if (sec.kind === "fill_blank" && fillBlankAnswers.length > 0) {
      partCounter++;
      const roman = toRomanNumeral(partCounter);
      blocks.push(
        `<p><b>PHẦN ${roman}. ĐIỀN KHUYẾT (Mã đề ${escapeHtml(code)})</b></p>`
      );
      for (const fb of fillBlankAnswers) {
        blocks.push(`<p><b>Câu ${fb.questionNumber}:</b> ${fb.answerHtml}</p>`);
      }
    } else if (sec.kind === "essay" && essayKeyHtml) {
      partCounter++;
      blocks.push(essayKeyHtml);
    }
  }

  return blocks.join("\n");
}

function updateQuestionNumbersInHtml(
  htmlList: string[],
  newNumber: number,
  parseDoc: (html: string) => Document
): string[] {
  if (htmlList.length === 0) return [];
  const doc = parseDoc(`<div>${htmlList[0]}</div>`);
  const wrapper = doc.body.firstElementChild as HTMLElement | null;
  const firstEl = wrapper?.firstElementChild as HTMLElement | null;
  if (firstEl) {
    replaceLeadingQuestionNumber(firstEl, newNumber);
    return [firstEl.outerHTML, ...htmlList.slice(1)];
  }
  return htmlList;
}

/**
 * Final safeguard sweep across assembled exam body HTML:
 * Guarantees a single continuous globalQuestionIndex (1 -> N) across ALL sections
 * without ever resetting or duplicating numbers across sections, and updates section
 * range instructions ("từ câu X đến câu Y") to match the exact new range.
 */
function enforceContinuousExamQuestionNumbering(
  blocksHtml: string[],
  parseDoc: (html: string) => Document
): string[] {
  const joined = blocksHtml.join("\n");
  const doc = parseDoc(joined);
  const children = Array.from(doc.body.children) as HTMLElement[];

  let globalQuestionIndex = 1;
  let curHeadingEl: HTMLElement | null = null;
  let curIntroEls: HTMLElement[] = [];
  let curStartQ: number | null = null;
  let curEndQ: number | null = null;

  const flushRange = () => {
    if (curStartQ === null || curEndQ === null) return;
    if (curHeadingEl) {
      const updated = updateSectionQuestionRangeText(
        curHeadingEl.innerHTML,
        curStartQ,
        curEndQ
      );
      if (updated !== curHeadingEl.innerHTML) curHeadingEl.innerHTML = updated;
    }
    for (const introEl of curIntroEls) {
      const updated = updateSectionQuestionRangeText(
        introEl.innerHTML,
        curStartQ,
        curEndQ
      );
      if (updated !== introEl.innerHTML) introEl.innerHTML = updated;
    }
  };

  for (const el of children) {
    const tag = el.tagName.toLowerCase();
    if (tag === "table") continue;
    if (
      el.classList.contains("exam-header-block") ||
      el.classList.contains("omr-header-block")
    ) {
      continue;
    }
    const txt = normalizeText(el.textContent || "");
    if (!txt) continue;

    if (classifySectionHeading(txt) !== null) {
      flushRange();
      curHeadingEl = el;
      curIntroEls = [];
      curStartQ = null;
      curEndQ = null;
      continue;
    }

    if (extractQuestionNumber(txt) !== null) {
      const assigned = globalQuestionIndex++;
      if (curStartQ === null) curStartQ = assigned;
      curEndQ = assigned;
      replaceLeadingQuestionNumber(el, assigned);
      continue;
    }

    if (curStartQ === null) {
      curIntroEls.push(el);
    }
  }
  flushRange();

  return Array.from(doc.body.children).map((c) => c.outerHTML);
}

function updateExamCodeInPreamble(
  preambleHtml: string[],
  examCode: string,
  parseDoc: (html: string) => Document
): string[] {
  const joined = preambleHtml.join("\n");
  const doc = parseDoc(`<div>${joined}</div>`);
  const root = doc.body.firstElementChild as HTMLElement | null;
  if (!root) return preambleHtml;

  const omrCodeCell = root.querySelector(".omr-exam-code-cell");
  if (omrCodeCell) {
    omrCodeCell.innerHTML = `Mã đề:<br />${escapeHtml(examCode)}`;
  }

  const directCodeEl = root.querySelector(".direct-exam-code");
  if (directCodeEl) {
    directCodeEl.textContent = `Mã đề: ${examCode}`;
  }

  return Array.from(root.children).map((c) => c.outerHTML);
}

// ---------------------------------------------------------------------------
// 6. Main Client-Side Shuffle Engine
// ---------------------------------------------------------------------------

/**
 * Generates multiple shuffled exam variants + synchronized answer keys purely on the client side
 * with zero AI API calls. Preserves 100% of Scratch blocks ([SCRATCH]...[/SCRATCH]), SVG/images,
 * mathematical notation, and formatting.
 */
export function generateShuffledExamVariants(
  baseExamHtml: string,
  options: ShuffleExamOptions
): ShuffledExamBundle {
  const codes =
    options.examCodes && options.examCodes.length > 0
      ? options.examCodes.slice(0, 8)
      : ["101"];

  const parseDoc = (html: string): Document => {
    if (options.parseHtml) return options.parseHtml(html);
    if (typeof DOMParser !== "undefined") {
      return new DOMParser().parseFromString(html, "text/html");
    }
    throw new Error("DOMParser is not available in this environment.");
  };

  if (!baseExamHtml || !baseExamHtml.trim()) {
    return {
      codes,
      variants: [],
      sectionHeadings: {},
      essayKeyHtml: "",
      hasMcq: false,
      hasTf: false,
      hasMatching: false,
      hasFillBlank: false,
      hasEssay: false,
    };
  }

  const doc = parseDoc(baseExamHtml);
  const headStyles = Array.from(doc.head?.querySelectorAll("style") || [])
    .map((s) => s.outerHTML)
    .join("\n");

  const { examElements, keyElements } = splitBodyAtAnswerKey(doc.body);

  // Split examElements into preamble + ordered sections
  const preambleHtml: string[] = [];
  const rawSections: Array<{
    kind: ExamSectionKind;
    headingEl: HTMLElement;
    elements: HTMLElement[];
  }> = [];

  for (const el of examElements) {
    const txt = normalizeText(el.textContent || "");
    const detected = classifySectionHeading(txt);
    if (detected !== null) {
      rawSections.push({ kind: detected, headingEl: el, elements: [] });
    } else if (rawSections.length === 0) {
      preambleHtml.push(el.outerHTML);
    } else {
      rawSections[rawSections.length - 1].elements.push(el);
    }
  }

  // Parse each section into intro + structured questions
  const parsedSections: ParsedSection[] = rawSections.map((sec) => {
    const introEls: HTMLElement[] = [];
    const groupedQuestions: Array<{ origNumber: number; nodes: HTMLElement[] }> =
      [];

    for (const el of sec.elements) {
      const txt = normalizeText(el.textContent || "");
      const qNum =
        el.tagName.toLowerCase() !== "table" ? extractQuestionNumber(txt) : null;
      if (qNum !== null) {
        groupedQuestions.push({ origNumber: qNum, nodes: [el] });
      } else if (groupedQuestions.length === 0) {
        introEls.push(el);
      } else {
        groupedQuestions[groupedQuestions.length - 1].nodes.push(el);
      }
    }

    const base: ParsedSection = {
      kind: sec.kind,
      headingHtml: sec.headingEl.outerHTML,
      headingText: normalizeText(sec.headingEl.textContent || ""),
      introNodesHtml: introEls.map((e) => e.outerHTML),
    };

    if (sec.kind === "mcq") {
      base.mcqQuestions = groupedQuestions.map((g) =>
        parseMcqQuestionNodes(g.origNumber, g.nodes, doc)
      );
    } else if (sec.kind === "true_false") {
      base.tfQuestions = groupedQuestions.map((g) =>
        parseTfQuestionNodes(g.origNumber, g.nodes)
      );
    } else if (sec.kind === "matching") {
      base.matchingQuestions = groupedQuestions.map((g) =>
        parseMatchingQuestionNodes(g.origNumber, g.nodes)
      );
    } else {
      base.genericQuestions = groupedQuestions.map((g) => ({
        origNumber: g.origNumber,
        nodesHtml: g.nodes.map((n) => n.outerHTML),
      }));
    }

    return base;
  });

  // Parse base answer key from HƯỚNG DẪN CHẤM
  const baseKey = parseBaseAnswerKey(keyElements, parsedSections);
  const seedOffset = options.seedOffset ?? 0;

  const sectionHeadings: Partial<Record<ExamSectionKind, string>> = {};
  parsedSections.forEach((s) => {
    sectionHeadings[s.kind] = s.headingText;
  });

  // Generate each exam variant
  const variants: ExamVariant[] = codes.map((code, codeIdx) => {
    const isBase = codeIdx === 0;
    const rng = mulberry32(
      hashStringToSeed(`${code}::${seedOffset}::${codeIdx}`)
    );

    const updatedPreamble = updateExamCodeInPreamble(
      preambleHtml,
      code,
      parseDoc
    );
    const bodyBlocks: string[] = [...updatedPreamble];

    const mcqAnswers: Array<{ questionNumber: number; answer: McqLetter }> = [];
    const tfAnswers: Array<{ questionNumber: number; items: TfAnswerMap }> = [];
    const matchingAnswers: Array<{
      questionNumber: number;
      pairs: MatchingAnswerPair[];
    }> = [];
    const fillBlankAnswers: Array<{
      questionNumber: number;
      answerHtml: string;
    }> = [];
    const mcqDistribution: Record<McqLetter, number> = { A: 0, B: 0, C: 0, D: 0 };

    let globalQuestionIndex = 1;
    let essayCount = 0;
    let hadAnyNumberShift = false;
    const essayRenumberMap = new Map<number, number>();

    for (const sec of parsedSections) {
      const sectionStartIdx = bodyBlocks.length;
      const sectionStartQ = globalQuestionIndex;
      bodyBlocks.push(sec.headingHtml);
      bodyBlocks.push(...sec.introNodesHtml);

      // ---- SECTION: MCQ ----
      if (sec.kind === "mcq" && sec.mcqQuestions) {
        let orderedMcqs: ParsedMcqQuestion[];
        if (isBase) {
          orderedMcqs = [...sec.mcqQuestions];
        } else if (options.shuffleMcqByLevel) {
          const levelOrder: CognitiveLevel[] = [
            "NB",
            "TH",
            "VD",
            "VDC",
            "UNKNOWN",
          ];
          orderedMcqs = [];
          for (const lvl of levelOrder) {
            const bucket = sec.mcqQuestions.filter(
              (q) => q.cognitiveLevel === lvl
            );
            if (bucket.length > 0) {
              orderedMcqs.push(...derangedShuffle(bucket, rng));
            }
          }
        } else {
          orderedMcqs = derangedShuffle(sec.mcqQuestions, rng);
        }

        const balancedTargets = isBase
          ? []
          : buildBalancedMcqTargets(orderedMcqs.length, rng);
        const remainingTargetPool = [...balancedTargets];

        for (let qi = 0; qi < orderedMcqs.length; qi++) {
          const q = orderedMcqs[qi];
          const assignedQNum = globalQuestionIndex++;
          if (assignedQNum !== q.origNumber) hadAnyNumberShift = true;
          const origAns = baseKey.mcqMap.get(q.origNumber);

          if (isBase || q.options.length !== 4 || !origAns) {
            const renumbered = updateQuestionNumbersInHtml(
              q.rawNodesHtml,
              assignedQNum,
              parseDoc
            );
            bodyBlocks.push(...renumbered);
            if (origAns) {
              mcqAnswers.push({ questionNumber: assignedQNum, answer: origAns });
              mcqDistribution[origAns]++;
            }
            continue;
          }

          const { lockAll, lockD } = analyzeMcqOptionLocks(
            q.options.map((o) => o.plainText)
          );

          const correctOptIdx = q.options.findIndex(
            (o) => o.origLetter === origAns
          );
          if (correctOptIdx === -1 || lockAll) {
            const renumbered = updateQuestionNumbersInHtml(
              q.rawNodesHtml,
              assignedQNum,
              parseDoc
            );
            bodyBlocks.push(...renumbered);
            mcqAnswers.push({ questionNumber: assignedQNum, answer: origAns });
            mcqDistribution[origAns]++;
            continue;
          }

          let arrangedOpts: ParsedMcqOption[];
          let newAnsLetter: McqLetter;

          if (lockD) {
            // Option D stays locked at index 3; only shuffle A, B, C
            const lockedDOpt = q.options[3];
            const abcOpts = q.options.slice(0, 3);
            if (origAns === "D") {
              const shuffledAbc = derangedShuffle(abcOpts, rng);
              arrangedOpts = [...shuffledAbc, lockedDOpt];
              newAnsLetter = "D";
              const idxInPool = remainingTargetPool.indexOf("D");
              if (idxInPool !== -1) remainingTargetPool.splice(idxInPool, 1);
            } else {
              // Pick target among A/B/C preferring balanced pool & avoiding 3-in-a-row
              const prev1 = mcqAnswers[mcqAnswers.length - 1]?.answer;
              const prev2 = mcqAnswers[mcqAnswers.length - 2]?.answer;
              const forbidden = prev1 && prev1 === prev2 ? prev1 : null;

              let targetIdxInPool = remainingTargetPool.findIndex(
                (l) => l !== "D" && l !== forbidden
              );
              if (targetIdxInPool === -1) {
                targetIdxInPool = remainingTargetPool.findIndex((l) => l !== "D");
              }
              const targetLetter: McqLetter =
                targetIdxInPool !== -1
                  ? remainingTargetPool.splice(targetIdxInPool, 1)[0]
                  : (["A", "B", "C"][Math.floor(rng() * 3)] as McqLetter);

              const targetPos = MCQ_LETTERS.indexOf(targetLetter); // 0, 1, or 2
              const correctOpt = q.options[correctOptIdx];
              const otherTwo = fisherYatesShuffle(
                abcOpts.filter((o) => o !== correctOpt),
                rng
              );
              const slots: ParsedMcqOption[] = new Array(3);
              slots[targetPos] = correctOpt;
              let cursor = 0;
              for (let s = 0; s < 3; s++) {
                if (!slots[s]) slots[s] = otherTwo[cursor++];
              }
              arrangedOpts = [...slots, lockedDOpt];
              newAnsLetter = targetLetter;
            }
          } else {
            // Unlocked 4-option MCQ: place correct option at balanced target slot, shuffle 3 distractors
            const prev1 = mcqAnswers[mcqAnswers.length - 1]?.answer;
            const prev2 = mcqAnswers[mcqAnswers.length - 2]?.answer;
            const forbidden = prev1 && prev1 === prev2 ? prev1 : null;

            let targetIdxInPool = remainingTargetPool.findIndex(
              (l) => l !== forbidden
            );
            if (targetIdxInPool === -1) targetIdxInPool = 0;

            const targetLetter: McqLetter =
              remainingTargetPool.length > 0
                ? remainingTargetPool.splice(targetIdxInPool, 1)[0]
                : MCQ_LETTERS[Math.floor(rng() * 4)];

            const targetPos = MCQ_LETTERS.indexOf(targetLetter);
            const correctOpt = q.options[correctOptIdx];
            const distractors = fisherYatesShuffle(
              q.options.filter((o) => o !== correctOpt),
              rng
            );
            const slots: ParsedMcqOption[] = new Array(4);
            slots[targetPos] = correctOpt;
            let cursor = 0;
            for (let s = 0; s < 4; s++) {
              if (!slots[s]) slots[s] = distractors[cursor++];
            }
            arrangedOpts = slots;
            newAnsLetter = targetLetter;
          }

          // Render renumbered stem + shuffled options
          const stemHtml = updateQuestionNumbersInHtml(
            q.stemNodesHtml,
            assignedQNum,
            parseDoc
          );
          bodyBlocks.push(...stemHtml);

          if (q.optionLayout === "paragraphs") {
            arrangedOpts.forEach((opt, oi) => {
              bodyBlocks.push(...buildMcqOptionHtml(opt, MCQ_LETTERS[oi]));
            });
          } else {
            bodyBlocks.push(
              buildMcqOptionsTableHtml(
                arrangedOpts.map((opt, oi) => ({
                  opt,
                  newLetter: MCQ_LETTERS[oi],
                })),
                q.optionLayout
              )
            );
          }

          mcqAnswers.push({
            questionNumber: assignedQNum,
            answer: newAnsLetter,
          });
          mcqDistribution[newAnsLetter]++;
        }
        continue;
      }

      // ---- SECTION: TRUE / FALSE ----
      if (sec.kind === "true_false" && sec.tfQuestions) {
        const orderedTf =
          isBase || sec.tfQuestions.length <= 1
            ? [...sec.tfQuestions]
            : derangedShuffle(sec.tfQuestions, rng);

        orderedTf.forEach((q) => {
          const origTfPos = sec.tfQuestions!.indexOf(q);
          const assignedQNum = globalQuestionIndex++;
          if (assignedQNum !== q.origNumber) hadAnyNumberShift = true;
          const origKey =
            baseKey.tfMap.get(q.origNumber) ||
            (origTfPos >= 0 ? Array.from(baseKey.tfMap.values())[origTfPos] : undefined);

          if (isBase || q.subItems.length < 2) {
            bodyBlocks.push(
              ...updateQuestionNumbersInHtml(
                q.rawNodesHtml,
                assignedQNum,
                parseDoc
              )
            );
            tfAnswers.push({
              questionNumber: assignedQNum,
              items: origKey ? { ...origKey } : {},
            });
            return;
          }

          const shuffledSubs = derangedShuffle(q.subItems, rng);
          const mappedSubs = shuffledSubs.map((item, idx) => ({
            item,
            newKey: TF_KEYS[idx] || "a",
          }));

          bodyBlocks.push(
            ...updateQuestionNumbersInHtml(
              q.stemNodesHtml,
              assignedQNum,
              parseDoc
            )
          );
          bodyBlocks.push(buildTfSubItemsHtml(mappedSubs, q.sourceFormat));

          const newKeyItems: TfAnswerMap = {};
          if (origKey) {
            for (const { item, newKey } of mappedSubs) {
              const origVal = origKey[item.origKey];
              if (origVal) newKeyItems[newKey] = origVal;
            }
          }
          tfAnswers.push({
            questionNumber: assignedQNum,
            items: newKeyItems,
          });
        });
        const sectionEndQ = globalQuestionIndex - 1;
        if (sectionEndQ >= sectionStartQ) {
          for (let bi = sectionStartIdx; bi < sectionStartIdx + 1 + sec.introNodesHtml.length; bi++) {
            bodyBlocks[bi] = updateSectionQuestionRangeText(bodyBlocks[bi], sectionStartQ, sectionEndQ);
          }
        }
        continue;
      }

      // ---- SECTION: MATCHING ----
      if (sec.kind === "matching" && sec.matchingQuestions) {
        const orderedMatching =
          isBase || sec.matchingQuestions.length <= 1
            ? [...sec.matchingQuestions]
            : derangedShuffle(sec.matchingQuestions, rng);

        orderedMatching.forEach((q) => {
          const origMPos = sec.matchingQuestions!.indexOf(q);
          const assignedQNum = globalQuestionIndex++;
          if (assignedQNum !== q.origNumber) hadAnyNumberShift = true;
          const origPairs =
            (origMPos >= 0 ? Array.from(baseKey.matchingMap.values())[origMPos] : undefined) ||
            baseKey.matchingMap.get(q.origNumber);

          if (
            isBase ||
            q.colAItems.length < 2 ||
            q.colBItems.length < 2
          ) {
            let alignedCount = 0;
            if (origPairs && q.colAItems.length >= 2 && q.colBItems.length >= 2) {
              q.colAItems.forEach((itemA, idx) => {
                const expectedLetter = origPairs.get(itemA.origIndex)?.toUpperCase();
                const rowBLetter = q.colBItems[idx]?.origLabel?.toUpperCase();
                if (expectedLetter && rowBLetter && expectedLetter === rowBLetter) {
                  alignedCount++;
                }
              });
            }

            if (
              isBase &&
              origPairs &&
              q.colAItems.length >= 2 &&
              q.colBItems.length >= 2 &&
              alignedCount > 1
            ) {
              // Repair base exam matching tables where Column B aligned row-by-row with Column A (e.g. 1-A, 2-B, 3-C, 4-D)
              const { orderedB, pairs } = derangeMatchingColumnB(
                q.colAItems,
                q.colBItems,
                origPairs,
                rng
              );
              hadAnyNumberShift = true;
              bodyBlocks.push(
                ...updateQuestionNumbersInHtml(
                  q.stemNodesHtml,
                  assignedQNum,
                  parseDoc
                )
              );
              bodyBlocks.push(buildMatchingTableHtml(q, q.colAItems, orderedB));
              bodyBlocks.push(...q.trailingNodesHtml);
              matchingAnswers.push({ questionNumber: assignedQNum, pairs });
              return;
            }

            bodyBlocks.push(
              ...updateQuestionNumbersInHtml(
                q.rawNodesHtml,
                assignedQNum,
                parseDoc
              )
            );
            const pairs: MatchingAnswerPair[] = [];
            if (origPairs) {
              Array.from(origPairs.entries())
                .sort((a, b) => a[0] - b[0])
                .forEach(([leftNum, rightLetter]) =>
                  pairs.push({ leftNum, rightLetter })
                );
            }
            matchingAnswers.push({ questionNumber: assignedQNum, pairs });
            return;
          }

          // Independently shuffle Column A and strictly derange Column B so 0 pairs align horizontally
          const shuffledA = derangedShuffle(q.colAItems, rng);
          const { orderedB: shuffledB, pairs: newPairs } = derangeMatchingColumnB(
            shuffledA,
            q.colBItems,
            origPairs,
            rng
          );

          bodyBlocks.push(
            ...updateQuestionNumbersInHtml(
              q.stemNodesHtml,
              assignedQNum,
              parseDoc
            )
          );
          bodyBlocks.push(buildMatchingTableHtml(q, shuffledA, shuffledB));
          bodyBlocks.push(...q.trailingNodesHtml);

          matchingAnswers.push({
            questionNumber: assignedQNum,
            pairs: newPairs,
          });
        });
        const sectionEndQ = globalQuestionIndex - 1;
        if (sectionEndQ >= sectionStartQ) {
          for (let bi = sectionStartIdx; bi < sectionStartIdx + 1 + sec.introNodesHtml.length; bi++) {
            bodyBlocks[bi] = updateSectionQuestionRangeText(bodyBlocks[bi], sectionStartQ, sectionEndQ);
          }
        }
        continue;
      }

      // ---- SECTION: FILL IN THE BLANK ----
      if (sec.kind === "fill_blank" && sec.genericQuestions) {
        const orderedFb =
          isBase || sec.genericQuestions.length <= 1
            ? [...sec.genericQuestions]
            : derangedShuffle(sec.genericQuestions, rng);

        orderedFb.forEach((q) => {
          const origFbPos = sec.genericQuestions!.indexOf(q);
          const assignedQNum = globalQuestionIndex++;
          if (assignedQNum !== q.origNumber) hadAnyNumberShift = true;
          bodyBlocks.push(
            ...updateQuestionNumbersInHtml(q.nodesHtml, assignedQNum, parseDoc)
          );
          const ansHtml =
            (origFbPos >= 0 ? Array.from(baseKey.fillBlankMap.values())[origFbPos] : undefined) ||
            baseKey.fillBlankMap.get(q.origNumber);
          if (ansHtml) {
            fillBlankAnswers.push({
              questionNumber: assignedQNum,
              answerHtml: ansHtml,
            });
          }
        });
        const sectionEndQ = globalQuestionIndex - 1;
        if (sectionEndQ >= sectionStartQ) {
          for (let bi = sectionStartIdx; bi < sectionStartIdx + 1 + sec.introNodesHtml.length; bi++) {
            bodyBlocks[bi] = updateSectionQuestionRangeText(bodyBlocks[bi], sectionStartQ, sectionEndQ);
          }
        }
        continue;
      }

      // ---- SECTION: ESSAY (Keep unchanged at end, update continuous numbering if needed) ----
      if (sec.kind === "essay" && sec.genericQuestions) {
        for (const q of sec.genericQuestions) {
          const assignedQNum = globalQuestionIndex++;
          if (assignedQNum !== q.origNumber) hadAnyNumberShift = true;
          essayCount++;
          essayRenumberMap.set(q.origNumber, assignedQNum);
          bodyBlocks.push(
            ...updateQuestionNumbersInHtml(q.nodesHtml, assignedQNum, parseDoc)
          );
        }
        const sectionEndQ = globalQuestionIndex - 1;
        if (sectionEndQ >= sectionStartQ) {
          for (let bi = sectionStartIdx; bi < sectionStartIdx + 1 + sec.introNodesHtml.length; bi++) {
            bodyBlocks[bi] = updateSectionQuestionRangeText(bodyBlocks[bi], sectionStartQ, sectionEndQ);
          }
        }
        continue;
      }

      // ---- OTHER SECTIONS ----
      if (sec.genericQuestions) {
        for (const q of sec.genericQuestions) {
          const assignedQNum = globalQuestionIndex++;
          if (assignedQNum !== q.origNumber) hadAnyNumberShift = true;
          bodyBlocks.push(
            ...updateQuestionNumbersInHtml(q.nodesHtml, assignedQNum, parseDoc)
          );
        }
        const sectionEndQ = globalQuestionIndex - 1;
        if (sectionEndQ >= sectionStartQ) {
          for (let bi = sectionStartIdx; bi < sectionStartIdx + 1 + sec.introNodesHtml.length; bi++) {
            bodyBlocks[bi] = updateSectionQuestionRangeText(bodyBlocks[bi], sectionStartQ, sectionEndQ);
          }
        }
      }
    }

    // Update section range descriptions for MCQ section as well (in case of trailing adjustment)
    const finalBodyBlocks = enforceContinuousExamQuestionNumbering(
      bodyBlocks,
      parseDoc
    );

    // Update any essay question number references in essayKeyHtml if essay numbers shifted
    let variantEssayKeyHtml = baseKey.essayKeyHtml;
    const hasEssayShift = Array.from(essayRenumberMap.entries()).some(
      ([orig, next]) => orig !== next
    );
    if (variantEssayKeyHtml && hasEssayShift) {
      const expectedEssayNums = Array.from(essayRenumberMap.values());
      const existingEssayMatches = Array.from(
        variantEssayKeyHtml.matchAll(/Câu\s*(\d+)\s*\*?(?=\s*[\.\:\(\-–]|\s|$)/gi)
      ).map((m) => parseInt(m[1], 10));
      const alreadyAligned =
        expectedEssayNums.length > 0 &&
        expectedEssayNums.every((n) => existingEssayMatches.includes(n)) &&
        existingEssayMatches.length >= expectedEssayNums.length &&
        expectedEssayNums.every((n, i) => existingEssayMatches[i] === n);

      if (!alreadyAligned) {
        // Use temporary placeholder tokens to avoid cascade replacement collisions
        essayRenumberMap.forEach((next, orig) => {
          variantEssayKeyHtml = variantEssayKeyHtml.replace(
            new RegExp(`Câu\\s*${orig}(?:\\s*\\*)?(?=\\s*[\\.\\:\\(\\-–]|\\s|$)`, "gi"),
            `__ESSAY_Q_NUM_${next}__`
          );
        });
        variantEssayKeyHtml = variantEssayKeyHtml.replace(
          /__ESSAY_Q_NUM_(\d+)__/g,
          "Câu $1"
        );
      }
    }

    const examOnlyHtml = sanitizeVietnameseHtml(`${headStyles}${finalBodyBlocks.join("\n")}`);

    // For base exam (101), keep original rich HƯỚNG DẪN CHẤM only if all question numbers matched verbatim;
    // if any duplicate/missing numbering or matching alignment was repaired, rebuild synchronized HƯỚNG DẪN CHẤM automatically!
    const rawKeyOut =
      isBase && baseKey.rawKeyHtml && !hadAnyNumberShift
        ? baseKey.rawKeyHtml
        : buildSingleVariantKeyHtml(
            code,
            parsedSections,
            mcqAnswers,
            tfAnswers,
            matchingAnswers,
            fillBlankAnswers,
            variantEssayKeyHtml
          );
    const keyOnlyHtml = sanitizeVietnameseHtml(rawKeyOut);
    const fullHtml = sanitizeVietnameseHtml(`${examOnlyHtml}\n${keyOnlyHtml}`);

    return {
      code,
      isBase,
      fullHtml,
      examOnlyHtml,
      keyOnlyHtml,
      mcqAnswers,
      tfAnswers,
      matchingAnswers,
      fillBlankAnswers,
      essayKeyHtml: variantEssayKeyHtml,
      stats: {
        mcqCount: mcqAnswers.length,
        tfCount: tfAnswers.length,
        matchingCount: matchingAnswers.length,
        fillBlankCount: fillBlankAnswers.length,
        essayCount,
        mcqDistribution,
      },
    };
  });

  return {
    codes,
    variants,
    sectionHeadings,
    essayKeyHtml: variants[0]?.essayKeyHtml || baseKey.essayKeyHtml,
    hasMcq: variants.some((v) => v.mcqAnswers.length > 0),
    hasTf: variants.some((v) => v.tfAnswers.length > 0),
    hasMatching: variants.some((v) => v.matchingAnswers.length > 0),
    hasFillBlank: variants.some((v) => v.fillBlankAnswers.length > 0),
    hasEssay: Boolean(baseKey.essayKeyHtml) || variants.some((v) => v.stats.essayCount > 0),
  };
}

// ---------------------------------------------------------------------------
// 7. Multi-Code Combined Answer Key HTML & Excel Builders
// ---------------------------------------------------------------------------

function normalizeEssayHeadingRoman(
  essayHtml: string,
  roman: string
): string {
  if (!essayHtml || !essayHtml.trim()) return "";
  const hasPartHeading = /(?:PHẦN|Phần)\s+[IVX]+\b/i.test(essayHtml);
  if (hasPartHeading) {
    return essayHtml.replace(
      /(PHẦN|Phần)(\s+)[IVX]+\b/i,
      (_m, word, ws) => `${word}${ws}${roman}`
    );
  }
  return `<p style="margin:10px 0 6px 0;"><b>PHẦN ${roman}. HƯỚNG DẪN CHẤM TỰ LUẬN (DÙNG CHUNG CÁC MÃ ĐỀ)</b></p>\n${essayHtml}`;
}

function formatTfOmrSummary(items: TfAnswerMap): string {
  const parts = TF_KEYS.map((k) => {
    const val = items[k];
    return val ? `${k}-${val}` : `${k}-?`;
  });
  return parts.join(", ");
}

function stripHtmlTagsForExcel(html: string): string {
  return (html || "")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<\/(?:p|div|li|tr)>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Generates a print-ready, Word-export-ready HTML document containing:
 * - Horizontal MCQ cross-reference table: Câu | Mã 101 | Mã 102 | Mã 103 | ...
 * - Synchronized True/False answers per exam code (Ý a..d + OMR summary + GDPT 2018 scale)
 * - Synchronized Matching pairs per exam code
 * - Synchronized Fill-in-the-blank answers per exam code
 * - Detailed Essay grading rubric with sequential Roman part numbering
 */
export function buildMultiCodeAnswerKeyHtml(
  bundle: ShuffledExamBundle,
  meta?: MultiCodeKeyMeta
): string {
  const { variants } = bundle;
  if (variants.length === 0) return "";

  const activeConfigTypes = meta?.questionConfig
    ? new Set(getActiveQuestionTypes(meta.questionConfig).map((t) => t.key))
    : null;

  const includeMcq = bundle.hasMcq || Boolean(activeConfigTypes?.has("type1") && variants.some((v) => v.mcqAnswers.length > 0));
  const includeTf = bundle.hasTf || Boolean(activeConfigTypes?.has("type2"));
  const includeMatching = bundle.hasMatching || Boolean(activeConfigTypes?.has("type3") && variants.some((v) => v.matchingAnswers.length > 0));
  const includeFillBlank = bundle.hasFillBlank || Boolean(activeConfigTypes?.has("type4") && variants.some((v) => v.fillBlankAnswers.length > 0));
  const includeEssay = Boolean(bundle.essayKeyHtml) || bundle.hasEssay || Boolean(activeConfigTypes?.has("essay"));

  const subjectLabel = meta?.subject ? `MÔN: ${meta.subject.toUpperCase()}` : "";
  const gradeInfo = normalizeGradeLabel(meta?.grade);
  const gradeLabel = gradeInfo.khoiUpper || "";
  const examTypeLabel = formatExamTitleHeading(meta?.examType);
  const subtitleParts = [subjectLabel, gradeLabel].filter(Boolean).join(" – ");
  const codesListStr = variants.map((v) => v.code).join(", ");

  const examSetSuffix = meta?.examSetLabel ? ` (${meta.examSetLabel.toUpperCase()})` : "";
  const blocks: string[] = [
    `<div style="text-align:center; margin-bottom:12px;">
      <h2 style="text-align:center; font-weight:bold; margin:0 0 4px 0; text-transform:uppercase;">BẢNG ĐÁP ÁN VÀ HƯỚNG DẪN CHẤM CÁC MÃ ĐỀ${escapeHtml(examSetSuffix)}</h2>
      <p style="text-align:center; font-weight:bold; margin:0 0 2px 0;">${escapeHtml(examTypeLabel)}${subtitleParts ? ` – ${escapeHtml(subtitleParts)}` : ""}</p>
      <p style="text-align:center; font-style:italic; margin:0;">Danh sách mã đề: ${escapeHtml(codesListStr)}</p>
    </div>`,
  ];

  let partNum = 0;

  // 1) MCQ Horizontal Cross-Reference Matrix (Câu | Mã 101 | Mã 102 | ...)
  if (includeMcq) {
    partNum++;
    const roman = toRomanNumeral(partNum);
    blocks.push(
      `<p style="margin:10px 0 6px 0;"><b>PHẦN ${roman}. BẢNG ĐÁP ÁN TRẮC NGHIỆM NHIỀU LỰA CHỌN (TRA CỨU NHANH / CHẤM MÁY OMR)</b></p>`
    );

    const maxMcq = Math.max(...variants.map((v) => v.mcqAnswers.length));
    const colWidth = Math.floor(88 / Math.max(1, variants.length));
    const headerCells = variants
      .map(
        (v) =>
          `<th style="width:${colWidth}%; border:1px solid black; padding:4px; text-align:center; font-weight:bold;">Mã ${escapeHtml(v.code)}</th>`
      )
      .join("");

    const rowsHtml = Array.from({ length: maxMcq }, (_, idx) => {
      const qNum = variants[0]?.mcqAnswers[idx]?.questionNumber ?? idx + 1;
      const cells = variants
        .map((v) => {
          const found =
            v.mcqAnswers.find((a) => a.questionNumber === qNum) ||
            v.mcqAnswers[idx];
          return `<td style="border:1px solid black; padding:4px; text-align:center; font-weight:bold;">${found ? found.answer : "-"}</td>`;
        })
        .join("");
      return `<tr>
        <td style="width:12%; border:1px solid black; padding:4px; text-align:center; font-weight:bold;">Câu ${qNum}</td>
        ${cells}
      </tr>`;
    }).join("\n");

    blocks.push(`<table border="1" style="width:100%; border-collapse:collapse; border:1px solid black; margin:4pt 0 12pt 0;">
      <thead>
        <tr>
          <th style="width:12%; border:1px solid black; padding:4px; text-align:center; font-weight:bold;">Câu</th>
          ${headerCells}
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>`);
  }

  // 2) True / False Matrix per Exam Code (immediately after MCQ and before Matching)
  if (includeTf) {
    partNum++;
    const roman = toRomanNumeral(partNum);
    blocks.push(
      `<p style="margin:10px 0 6px 0;"><b>PHẦN ${roman}. ĐÁP ÁN CÂU HỎI ĐÚNG / SAI THEO TỪNG MÃ ĐỀ</b></p>`
    );

    const rowsHtml: string[] = [];
    for (const v of variants) {
      const tfList = v.tfAnswers;
      if (tfList.length === 0) {
        rowsHtml.push(`<tr>
          <td style="width:13%; border:1px solid black; padding:4px; text-align:center; vertical-align:middle; font-weight:bold;">Mã ${escapeHtml(v.code)}</td>
          <td colspan="6" style="width:87%; border:1px solid black; padding:4px; text-align:center; font-style:italic;">(Chưa có dữ liệu đáp án Đúng/Sai)</td>
        </tr>`);
        continue;
      }
      tfList.forEach((tf, idx) => {
        const formatVal = (val?: TfValue) =>
          val === "Đ" ? "Đúng" : val === "S" ? "Sai" : "-";
        const omrSummary = formatTfOmrSummary(tf.items);
        const codeCell =
          idx === 0
            ? `<td rowspan="${tfList.length}" style="width:13%; border:1px solid black; padding:4px; text-align:center; vertical-align:middle; font-weight:bold;">Mã ${escapeHtml(v.code)}</td>`
            : "";
        rowsHtml.push(`<tr>
          ${codeCell}
          <td style="width:10%; border:1px solid black; padding:4px; text-align:center; font-weight:bold;">Câu ${tf.questionNumber}</td>
          <td style="width:12%; border:1px solid black; padding:4px; text-align:center;">${formatVal(tf.items.a)}</td>
          <td style="width:12%; border:1px solid black; padding:4px; text-align:center;">${formatVal(tf.items.b)}</td>
          <td style="width:12%; border:1px solid black; padding:4px; text-align:center;">${formatVal(tf.items.c)}</td>
          <td style="width:12%; border:1px solid black; padding:4px; text-align:center;">${formatVal(tf.items.d)}</td>
          <td style="width:29%; border:1px solid black; padding:4px; text-align:center; font-weight:bold;">${escapeHtml(omrSummary)}</td>
        </tr>`);
      });
    }

    blocks.push(`<table border="1" style="width:100%; border-collapse:collapse; border:1px solid black; margin:4pt 0 6pt 0;">
      <thead>
        <tr>
          <th style="width:13%; border:1px solid black; padding:4px; text-align:center; font-weight:bold;">Mã đề</th>
          <th style="width:10%; border:1px solid black; padding:4px; text-align:center; font-weight:bold;">Câu</th>
          <th style="width:12%; border:1px solid black; padding:4px; text-align:center; font-weight:bold;">Ý a)</th>
          <th style="width:12%; border:1px solid black; padding:4px; text-align:center; font-weight:bold;">Ý b)</th>
          <th style="width:12%; border:1px solid black; padding:4px; text-align:center; font-weight:bold;">Ý c)</th>
          <th style="width:12%; border:1px solid black; padding:4px; text-align:center; font-weight:bold;">Ý d)</th>
          <th style="width:29%; border:1px solid black; padding:4px; text-align:center; font-weight:bold;">Chuỗi OMR</th>
        </tr>
      </thead>
      <tbody>${rowsHtml.join("\n")}</tbody>
    </table>`);

    blocks.push(
      `<p style="margin:2px 0 12px 0; font-style:italic;"><b>Thang điểm quy đổi chuẩn:</b> Đúng 1 ý: 0,1đ; Đúng 2 ý: 0,25đ; Đúng 3 ý: 0,5đ; Đúng 4 ý: 1,0đ.</p>`
    );
  }

  // 3) Matching Pairs Table per Exam Code
  if (includeMatching) {
    partNum++;
    const roman = toRomanNumeral(partNum);
    blocks.push(
      `<p style="margin:10px 0 6px 0;"><b>PHẦN ${roman}. ĐÁP ÁN GHÉP NỐI THEO TỪNG MÃ ĐỀ</b></p>`
    );

    const rowsHtml: string[] = [];
    for (const v of variants) {
      v.matchingAnswers.forEach((m, idx) => {
        const pairStr = m.pairs
          .map((p) => `${p.leftNum}-${p.rightLetter}`)
          .join(", ");
        const codeCell =
          idx === 0
            ? `<td rowspan="${v.matchingAnswers.length}" style="width:18%; border:1px solid black; padding:4px; text-align:center; vertical-align:middle; font-weight:bold;">Mã ${escapeHtml(v.code)}</td>`
            : "";
        rowsHtml.push(`<tr>
          ${codeCell}
          <td style="width:16%; border:1px solid black; padding:4px; text-align:center; font-weight:bold;">Câu ${m.questionNumber}</td>
          <td style="width:66%; border:1px solid black; padding:4px; text-align:left; font-weight:bold;">${escapeHtml(pairStr || "-")}</td>
        </tr>`);
      });
    }

    blocks.push(`<table border="1" style="width:100%; border-collapse:collapse; border:1px solid black; margin:4pt 0 12pt 0;">
      <thead>
        <tr>
          <th style="width:18%; border:1px solid black; padding:4px; text-align:center; font-weight:bold;">Mã đề</th>
          <th style="width:16%; border:1px solid black; padding:4px; text-align:center; font-weight:bold;">Câu</th>
          <th style="width:66%; border:1px solid black; padding:4px; text-align:center; font-weight:bold;">Cặp ghép nối đúng</th>
        </tr>
      </thead>
      <tbody>${rowsHtml.join("\n")}</tbody>
    </table>`);
  }

  // 4) Fill-in-the-blank Table per Exam Code
  if (includeFillBlank) {
    partNum++;
    const roman = toRomanNumeral(partNum);
    blocks.push(
      `<p style="margin:10px 0 6px 0;"><b>PHẦN ${roman}. ĐÁP ÁN ĐIỀN KHUYẾT THEO TỪNG MÃ ĐỀ</b></p>`
    );

    const rowsHtml: string[] = [];
    for (const v of variants) {
      v.fillBlankAnswers.forEach((fb, idx) => {
        const codeCell =
          idx === 0
            ? `<td rowspan="${v.fillBlankAnswers.length}" style="width:18%; border:1px solid black; padding:4px; text-align:center; vertical-align:middle; font-weight:bold;">Mã ${escapeHtml(v.code)}</td>`
            : "";
        rowsHtml.push(`<tr>
          ${codeCell}
          <td style="width:16%; border:1px solid black; padding:4px; text-align:center; font-weight:bold;">Câu ${fb.questionNumber}</td>
          <td style="width:66%; border:1px solid black; padding:4px; text-align:left;">${fb.answerHtml}</td>
        </tr>`);
      });
    }

    blocks.push(`<table border="1" style="width:100%; border-collapse:collapse; border:1px solid black; margin:4pt 0 12pt 0;">
      <thead>
        <tr>
          <th style="width:18%; border:1px solid black; padding:4px; text-align:center; font-weight:bold;">Mã đề</th>
          <th style="width:16%; border:1px solid black; padding:4px; text-align:center; font-weight:bold;">Câu</th>
          <th style="width:66%; border:1px solid black; padding:4px; text-align:center; font-weight:bold;">Đáp án</th>
        </tr>
      </thead>
      <tbody>${rowsHtml.join("\n")}</tbody>
    </table>`);
  }

  // 5) Essay Grading Rubric (shared across all codes, normalized sequential Roman numeral)
  if (includeEssay && bundle.essayKeyHtml) {
    partNum++;
    const roman = toRomanNumeral(partNum);
    const normalizedEssayHtml = normalizeEssayHeadingRoman(bundle.essayKeyHtml, roman);
    blocks.push(
      `<div style="margin-top:12px;">${normalizedEssayHtml}</div>`
    );
  }

  return sanitizeVietnameseHtml(blocks.join("\n"));
}

/**
 * Generates an Excel (.xlsx) workbook with:
 * - Sheet 1 "Dap_an_Trac_nghiem": Câu | Mã 101 | Mã 102 | ... (OMR scanner ready)
 * - Sheet 2 "Dung_Sai_Ghep_noi": Detailed per-code T/F (with OMR string & GDPT 2018 scale), Matching & Fill-blank answers
 * - Sheet 3 "Huong_dan_Tu_luan": Shared Essay grading rubric (when present)
 */
export function buildMultiCodeAnswerKeyExcelBlob(
  bundle: ShuffledExamBundle,
  meta?: MultiCodeKeyMeta
): Blob {
  const wb = XLSX.utils.book_new();
  const { variants } = bundle;

  const activeConfigTypes = meta?.questionConfig
    ? new Set(getActiveQuestionTypes(meta.questionConfig).map((t) => t.key))
    : null;

  const includeMcq = bundle.hasMcq || Boolean(activeConfigTypes?.has("type1") && variants.some((v) => v.mcqAnswers.length > 0));
  const includeTf = bundle.hasTf || Boolean(activeConfigTypes?.has("type2"));
  const includeMatching = bundle.hasMatching || Boolean(activeConfigTypes?.has("type3") && variants.some((v) => v.matchingAnswers.length > 0));
  const includeFillBlank = bundle.hasFillBlank || Boolean(activeConfigTypes?.has("type4") && variants.some((v) => v.fillBlankAnswers.length > 0));
  const includeEssay = Boolean(bundle.essayKeyHtml) || bundle.hasEssay || Boolean(activeConfigTypes?.has("essay"));

  let partNum = 0;
  const mcqRoman = includeMcq ? toRomanNumeral(++partNum) : "";
  const tfRoman = includeTf ? toRomanNumeral(++partNum) : "";
  const matchRoman = includeMatching ? toRomanNumeral(++partNum) : "";
  const fbRoman = includeFillBlank ? toRomanNumeral(++partNum) : "";
  const essayRoman = includeEssay ? toRomanNumeral(++partNum) : "";

  // Sheet 1: MCQ Cross-Reference Matrix
  const mcqRows: (string | number)[][] = [];
  const excelSetSuffix = meta?.examSetLabel ? ` [${meta.examSetLabel.toUpperCase()}]` : "";
  const excelGradeInfo = normalizeGradeLabel(meta?.grade);
  mcqRows.push([
    `${mcqRoman ? `PHẦN ${mcqRoman}. ` : ""}BẢNG ĐÁP ÁN TRẮC NGHIỆM${excelSetSuffix} - ${(meta?.subject || "").toUpperCase()} ${excelGradeInfo.khoiUpper}`.trim(),
  ]);
  mcqRows.push(["Câu", ...variants.map((v) => `Mã ${v.code}`)]);

  const maxMcq = Math.max(0, ...variants.map((v) => v.mcqAnswers.length));
  for (let i = 0; i < maxMcq; i++) {
    const qNum = variants[0]?.mcqAnswers[i]?.questionNumber ?? i + 1;
    mcqRows.push([
      qNum,
      ...variants.map((v) => {
        const found =
          v.mcqAnswers.find((a) => a.questionNumber === qNum) ||
          v.mcqAnswers[i];
        return found ? found.answer : "";
      }),
    ]);
  }

  const wsMcq = XLSX.utils.aoa_to_sheet(mcqRows);
  wsMcq["!cols"] = [{ wch: 10 }, ...variants.map(() => ({ wch: 12 }))];
  XLSX.utils.book_append_sheet(wb, wsMcq, "Dap_an_Trac_nghiem");

  // Sheet 2: True/False, Matching & Fill-in-the-blank per Exam Code
  if (includeTf || includeMatching || includeFillBlank) {
    const detailRows: (string | number)[][] = [];
    if (includeTf) {
      detailRows.push([`PHẦN ${tfRoman}. ĐÁP ÁN ĐÚNG / SAI THEO TỪNG MÃ ĐỀ`]);
      detailRows.push([
        "Thang điểm quy đổi chuẩn: Đúng 1 ý: 0,1đ; Đúng 2 ý: 0,25đ; Đúng 3 ý: 0,5đ; Đúng 4 ý: 1,0đ.",
      ]);
      detailRows.push(["Mã đề", "Câu", "Ý a)", "Ý b)", "Ý c)", "Ý d)", "Chuỗi OMR"]);
      for (const v of variants) {
        for (const tf of v.tfAnswers) {
          const fmt = (val?: TfValue) =>
            val === "Đ" ? "Đúng" : val === "S" ? "Sai" : "-";
          detailRows.push([
            `Mã ${v.code}`,
            `Câu ${tf.questionNumber}`,
            fmt(tf.items.a),
            fmt(tf.items.b),
            fmt(tf.items.c),
            fmt(tf.items.d),
            formatTfOmrSummary(tf.items),
          ]);
        }
      }
      detailRows.push([]);
    }

    if (includeMatching) {
      detailRows.push([`PHẦN ${matchRoman}. ĐÁP ÁN GHÉP NỐI THEO TỪNG MÃ ĐỀ`]);
      detailRows.push(["Mã đề", "Câu", "Đáp án ghép nối"]);
      for (const v of variants) {
        for (const m of v.matchingAnswers) {
          detailRows.push([
            `Mã ${v.code}`,
            `Câu ${m.questionNumber}`,
            m.pairs.map((p) => `${p.leftNum}-${p.rightLetter}`).join(", "),
          ]);
        }
      }
      detailRows.push([]);
    }

    if (includeFillBlank) {
      detailRows.push([`PHẦN ${fbRoman}. ĐÁP ÁN ĐIỀN KHUYẾT THEO TỪNG MÃ ĐỀ`]);
      detailRows.push(["Mã đề", "Câu", "Đáp án"]);
      for (const v of variants) {
        for (const fb of v.fillBlankAnswers) {
          detailRows.push([
            `Mã ${v.code}`,
            `Câu ${fb.questionNumber}`,
            stripHtmlTagsForExcel(fb.answerHtml),
          ]);
        }
      }
    }

    const wsDetail = XLSX.utils.aoa_to_sheet(detailRows);
    wsDetail["!cols"] = [
      { wch: 12 },
      { wch: 10 },
      { wch: 12 },
      { wch: 12 },
      { wch: 12 },
      { wch: 12 },
      { wch: 30 },
    ];
    XLSX.utils.book_append_sheet(wb, wsDetail, "Dung_Sai_Ghep_noi");
  }

  // Sheet 3: Essay Rubric (when present)
  if (includeEssay && bundle.essayKeyHtml) {
    const essayRows: (string | number)[][] = [];
    essayRows.push([`PHẦN ${essayRoman}. HƯỚNG DẪN CHẤM TỰ LUẬN (DÙNG CHUNG CÁC MÃ ĐỀ)`]);
    const normalizedEssayHtml = normalizeEssayHeadingRoman(bundle.essayKeyHtml, essayRoman);
    const blockLines = normalizedEssayHtml
      .replace(/<\/tr>/gi, "\n")
      .replace(/<\/(?:p|div|li|h[1-6])>/gi, "\n")
      .replace(/<\/(?:td|th)>/gi, " | ")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<[^>]+>/g, "")
      .replace(/&nbsp;/gi, " ")
      .replace(/&amp;/gi, "&")
      .replace(/&lt;/gi, "<")
      .replace(/&gt;/gi, ">")
      .split("\n")
      .map((line) => line.replace(/\s+/g, " ").trim())
      .filter(Boolean);

    for (const line of blockLines) {
      if (line.includes("|")) {
        essayRows.push(line.split("|").map((c) => c.trim()).filter(Boolean));
      } else {
        essayRows.push([line]);
      }
    }

    const wsEssay = XLSX.utils.aoa_to_sheet(essayRows);
    wsEssay["!cols"] = [{ wch: 18 }, { wch: 65 }, { wch: 14 }];
    XLSX.utils.book_append_sheet(wb, wsEssay, "Huong_dan_Tu_luan");
  }

  const wbout = XLSX.write(wb, { bookType: "xlsx", type: "array" });
  return new Blob([wbout], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}
