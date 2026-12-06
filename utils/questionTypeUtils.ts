import type { QuestionConfig } from "../types";

export const ROMAN_NUMERALS = ["I", "II", "III", "IV", "V"] as const;

export type QuestionTypeKey = keyof QuestionConfig;
export type QuestionLevelKey = "biet" | "hieu" | "van_dung";

export interface ActiveQuestionTypeInfo {
  key: QuestionTypeKey;
  index: number;
  roman: string;
  dangLabel: string;
  phanLabel: string;
  shortName: string;
  fullName: string;
  biet: number;
  hieu: number;
  van_dung: number;
  total: number;
  pointsPerQuestion: number | null;
}

export interface QuestionSlotMeta {
  type: QuestionTypeKey;
  level: QuestionLevelKey;
  levelCode: "NB" | "TH" | "VD";
  levelLabel: string;
  bgColor: string;
}

export const QUESTION_TYPE_ORDER: readonly QuestionTypeKey[] = [
  "type1",
  "type2",
  "type3",
  "type4",
  "essay",
] as const;

export const QUESTION_TYPE_META: Record<
  QuestionTypeKey,
  { shortName: string; fullName: string; pointsPerQuestion: number | null }
> = {
  type1: {
    shortName: "Trắc nghiệm",
    fullName: "Trắc nghiệm nhiều lựa chọn",
    pointsPerQuestion: 0.25,
  },
  type2: {
    shortName: "Đúng/Sai",
    fullName: "Đúng/Sai",
    pointsPerQuestion: 1.0,
  },
  type3: {
    shortName: "Ghép nối",
    fullName: "Ghép nối",
    pointsPerQuestion: 1.0,
  },
  type4: {
    shortName: "Điền khuyết",
    fullName: "Điền khuyết",
    pointsPerQuestion: 1.0,
  },
  essay: {
    shortName: "Tự luận",
    fullName: "Tự luận",
    pointsPerQuestion: null,
  },
};

export const LEVEL_ORDER: readonly {
  level: QuestionLevelKey;
  levelCode: "NB" | "TH" | "VD";
  levelLabel: string;
  shortLabel: string;
  bgColor: string;
}[] = [
  {
    level: "biet",
    levelCode: "NB",
    levelLabel: "Nhận biết",
    shortLabel: "Biết",
    bgColor: "#e0f2fe",
  },
  {
    level: "hieu",
    levelCode: "TH",
    levelLabel: "Thông hiểu",
    shortLabel: "Hiểu",
    bgColor: "#f0fdf4",
  },
  {
    level: "van_dung",
    levelCode: "VD",
    levelLabel: "Vận dụng",
    shortLabel: "VD",
    bgColor: "#fefce8",
  },
] as const;

/**
 * Filters question types to only those with total > 0 and re-indexes
 * their Roman numerals (I, II, III, IV, V) sequentially.
 */
export function getActiveQuestionTypes(
  config?: QuestionConfig | null
): ActiveQuestionTypeInfo[] {
  if (!config) return [];
  const active: ActiveQuestionTypeInfo[] = [];

  for (const key of QUESTION_TYPE_ORDER) {
    const group = config[key];
    if (!group) continue;
    const biet = Math.max(0, Number(group.biet) || 0);
    const hieu = Math.max(0, Number(group.hieu) || 0);
    const van_dung = Math.max(0, Number(group.van_dung) || 0);
    const total = biet + hieu + van_dung;
    if (total <= 0) continue;

    const index = active.length;
    const roman = ROMAN_NUMERALS[index] || String(index + 1);
    const meta = QUESTION_TYPE_META[key];

    active.push({
      key,
      index,
      roman,
      dangLabel: `Dạng ${roman}`,
      phanLabel: `PHẦN ${roman}`,
      shortName: meta.shortName,
      fullName: meta.fullName,
      biet,
      hieu,
      van_dung,
      total,
      pointsPerQuestion: meta.pointsPerQuestion,
    });
  }

  return active;
}

export function buildSlotOrderForTypes(
  types: readonly { key: QuestionTypeKey }[]
): QuestionSlotMeta[] {
  const slots: QuestionSlotMeta[] = [];
  for (const t of types) {
    for (const lvl of LEVEL_ORDER) {
      slots.push({
        type: t.key,
        level: lvl.level,
        levelCode: lvl.levelCode,
        levelLabel: lvl.levelLabel,
        bgColor: lvl.bgColor,
      });
    }
  }
  return slots;
}

export function inferQuestionTypeFromLabel(label: string): QuestionTypeKey | null {
  const text = (label || "").replace(/\s+/g, " ").trim().toLowerCase();
  if (!text) return null;
  if (/trắc\s*nghiệm|nhiều\s*lựa\s*chọn/i.test(text)) return "type1";
  if (/đúng\s*\/?\s*sai/i.test(text)) return "type2";
  if (/ghép\s*nối/i.test(text)) return "type3";
  if (/điền\s*khuyết/i.test(text)) return "type4";
  if (/tự\s*luận/i.test(text)) return "essay";
  return null;
}

export function getMatrixColWidths(activeCount: number): string[] {
  const count = Math.max(1, Math.min(5, activeCount));
  if (count === 5) {
    return [
      "3%",
      "13%",
      "15.6%",
      ...Array(15).fill("3.3%"),
      "3.8%",
      "3.8%",
      "3.8%",
      "7.5%",
    ];
  }

  const slotCount = count * 3;
  const slotW = count === 4 ? 4.1 : count === 3 ? 4.5 : count === 2 ? 4.8 : 5.0;
  const remaining = 100 - 3 - 18.9 - slotCount * slotW;
  const topicW = Math.round(remaining * 0.45 * 100) / 100;
  const lessonW = Math.round((remaining - topicW) * 100) / 100;

  return [
    "3%",
    `${topicW}%`,
    `${lessonW}%`,
    ...Array(slotCount).fill(`${slotW}%`),
    "3.8%",
    "3.8%",
    "3.8%",
    "7.5%",
  ];
}

export function getSpecsColWidths(activeCount: number): string[] {
  const count = Math.max(1, Math.min(5, activeCount));
  if (count === 5) {
    return ["3%", "9%", "9.5%", "35%", ...Array(15).fill("2.9%")];
  }

  const slotCount = count * 3;
  const slotW = count === 4 ? 3.5 : count === 3 ? 3.8 : count === 2 ? 4.2 : 4.6;
  const remaining = 100 - 3 - slotCount * slotW;
  const topicW = Math.round(remaining * 0.165 * 100) / 100;
  const lessonW = Math.round(remaining * 0.185 * 100) / 100;
  const specW = Math.round((remaining - topicW - lessonW) * 100) / 100;

  return [
    "3%",
    `${topicW}%`,
    `${lessonW}%`,
    `${specW}%`,
    ...Array(slotCount).fill(`${slotW}%`),
  ];
}
