import { Type } from "@google/genai";
import type { InputData } from "../types.ts";
import {
  LEVEL_ORDER,
  type ActiveQuestionTypeInfo,
  type QuestionTypeKey,
} from "../utils/questionTypeUtils.ts";
import {
  extractOfficialQuestionsStructured,
  type QuestionSpecEntry,
  type SpecsGroundTruth,
} from "./matrixSync.ts";
import {
  formatExamTitleHeading,
  formatSubjectGradeLine,
  getSchoolLevelPrefix,
  sanitizeVietnameseHtml,
  sanitizeVietnameseText,
} from "../utils/textSanitizer.ts";

export interface McqQuestionJson {
  questionNumber: number;
  stem: string;
  scratchCode?: string;
  optionA: string;
  optionB: string;
  optionC: string;
  optionD: string;
  correctOption: "A" | "B" | "C" | "D";
}

export interface TrueFalseStatementJson {
  label: "a" | "b" | "c" | "d";
  text: string;
  isTrue: boolean;
}

export interface TrueFalseQuestionJson {
  questionNumber: number;
  stem: string;
  scratchCode?: string;
  statements: TrueFalseStatementJson[];
}

export interface MatchingColumnAItemJson {
  index: number;
  text: string;
}

export interface MatchingColumnBItemJson {
  label: string;
  text: string;
}

export interface MatchingPairJson {
  leftIndex: number;
  rightLabel: string;
}

export interface MatchingQuestionJson {
  questionNumber: number;
  stem: string;
  columnAHeader?: string;
  columnBHeader?: string;
  columnA: MatchingColumnAItemJson[];
  columnB: MatchingColumnBItemJson[];
  correctPairs: MatchingPairJson[];
}

export interface FillBlankQuestionJson {
  questionNumber: number;
  stem: string;
  scratchCode?: string;
  answer: string;
}

export interface EssayRubricStepJson {
  stepLabel: string;
  content: string;
  points: number;
}

export interface EssayQuestionJson {
  questionNumber: number;
  stem: string;
  scratchCode?: string;
  gradingRubric: EssayRubricStepJson[];
}

export interface BackupSpecDescriptionUpdate {
  lessonName: string;
  bietAddition?: string;
  hieuAddition?: string;
  vanDungAddition?: string;
}

export interface StructuredExamJson {
  mcqQuestions?: McqQuestionJson[];
  trueFalseQuestions?: TrueFalseQuestionJson[];
  matchingQuestions?: MatchingQuestionJson[];
  fillBlankQuestions?: FillBlankQuestionJson[];
  essayQuestions?: EssayQuestionJson[];
  updatedSpecDescriptions?: BackupSpecDescriptionUpdate[];
}

export interface BlueprintQuestionSlot {
  num: number;
  type: QuestionTypeKey;
  levelCode: "NB" | "TH" | "VD";
  levelLabel: string;
  lessonName: string;
  score: number;
  specRequirement?: string;
}

export interface ExamRenderBlueprint {
  activeTypes: ActiveQuestionTypeInfo[];
  slotsByType: Map<QuestionTypeKey, BlueprintQuestionSlot[]>;
  allSlots: BlueprintQuestionSlot[];
  totalQuestions: number;
}

export interface StructuredExamValidationIssue {
  type: QuestionTypeKey;
  qNum?: number;
  message: string;
}

export interface StructuredExamValidationResult {
  valid: boolean;
  invalidTfQuestions: Array<{ qNum: number; dungCount: number; saiCount: number }>;
  issues: StructuredExamValidationIssue[];
}

/**
 * Builds a deterministic per-question blueprint (1..N) from SpecsGroundTruth,
 * guaranteeing 100% synchronization with Matrix/Specs active types, lessons,
 * cognitive levels, and locked essay points.
 */
export function buildExamRenderBlueprint(
  groundTruth: SpecsGroundTruth
): ExamRenderBlueprint {
  const activeTypes = groundTruth.activeTypes;
  const slotsByType = new Map<QuestionTypeKey, BlueprintQuestionSlot[]>();
  activeTypes.forEach((t) => slotsByType.set(t.key, []));

  if (groundTruth.manifest.length > 0) {
    // Group manifest entries strictly by active type order and assign continuous 1..N numbering
    const byTypeRaw = new Map<QuestionTypeKey, QuestionSpecEntry[]>();
    activeTypes.forEach((t) => byTypeRaw.set(t.key, []));
    for (const entry of groundTruth.manifest) {
      const bucket = byTypeRaw.get(entry.type);
      if (bucket) bucket.push(entry);
    }

    let globalNum = 1;
    for (const t of activeTypes) {
      const entries = (byTypeRaw.get(t.key) || []).sort((a, b) => a.num - b.num);
      const list = slotsByType.get(t.key)!;
      for (const e of entries) {
        list.push({
          num: globalNum++,
          type: t.key,
          levelCode: e.levelCode,
          levelLabel: e.levelLabel,
          lessonName: e.lessonName,
          score: e.score,
          specRequirement: e.specRequirement,
        });
      }
    }
  } else {
    // Fallback synthesis from activeTypes + essayScoreDistribution
    let globalNum = 1;
    const essayCursor: Record<"biet" | "hieu" | "van_dung", number> = {
      biet: 0,
      hieu: 0,
      van_dung: 0,
    };
    for (const t of activeTypes) {
      const list = slotsByType.get(t.key)!;
      for (const lvl of LEVEL_ORDER) {
        const count =
          lvl.level === "biet"
            ? t.biet
            : lvl.level === "hieu"
              ? t.hieu
              : t.van_dung;
        for (let i = 0; i < count; i++) {
          let score = t.pointsPerQuestion || 0.25;
          if (t.key === "essay") {
            const arr = groundTruth.essayScoreDistribution?.[lvl.level] || [];
            const idx = essayCursor[lvl.level]++;
            score =
              typeof arr[idx] === "number" && arr[idx] > 0
                ? arr[idx]
                : Math.round((3.0 / Math.max(1, t.total)) * 100) / 100;
          }
          list.push({
            num: globalNum++,
            type: t.key,
            levelCode: lvl.levelCode,
            levelLabel: lvl.levelLabel,
            lessonName: "",
            score,
          });
        }
      }
    }
  }

  const allSlots: BlueprintQuestionSlot[] = [];
  for (const t of activeTypes) {
    allSlots.push(...(slotsByType.get(t.key) || []));
  }

  return {
    activeTypes,
    slotsByType,
    allSlots,
    totalQuestions: allSlots.length,
  };
}

/**
 * Dynamically builds the @google/genai responseSchema including ONLY the question types
 * active in Matrix/Specs. Non-active types (e.g. Điền khuyết when count = 0) are completely
 * excluded from the schema so AI cannot invent extra sections.
 */
export function buildExamResponseSchema(
  activeTypeKeys: Set<QuestionTypeKey>,
  isBackupMode = false
): Record<string, any> {
  const properties: Record<string, any> = {};
  const required: string[] = [];

  if (activeTypeKeys.has("type1")) {
    properties.mcqQuestions = {
      type: Type.ARRAY,
      description:
        "Danh sách câu hỏi Trắc nghiệm nhiều lựa chọn (4 phương án A, B, C, D) theo đúng số thứ tự và số lượng trong khung đề.",
      items: {
        type: Type.OBJECT,
        properties: {
          questionNumber: {
            type: Type.INTEGER,
            description: "Số thứ tự câu hỏi liên tục (ví dụ: 1, 2, ...)",
          },
          stem: {
            type: Type.STRING,
            description:
              "Nội dung lời dẫn câu hỏi (KHÔNG viết 'Câu X.' hoặc '(NB - Bài Y)' ở đầu). Có thể chứa khối lệnh [SCRATCH]...[/SCRATCH] nếu cần.",
          },
          scratchCode: {
            type: Type.STRING,
            description:
              "Tùy chọn: Mã lệnh Scratch 3.0 thuần túy (mỗi lệnh 1 dòng, KHÔNG bọc thẻ HTML) nếu câu hỏi cần hiển thị khối lệnh Scratch minh họa.",
          },
          optionA: {
            type: Type.STRING,
            description: "Nội dung phương án A (KHÔNG viết chữ 'A.' ở đầu).",
          },
          optionB: {
            type: Type.STRING,
            description: "Nội dung phương án B (KHÔNG viết chữ 'B.' ở đầu).",
          },
          optionC: {
            type: Type.STRING,
            description: "Nội dung phương án C (KHÔNG viết chữ 'C.' ở đầu).",
          },
          optionD: {
            type: Type.STRING,
            description: "Nội dung phương án D (KHÔNG viết chữ 'D.' ở đầu).",
          },
          correctOption: {
            type: Type.STRING,
            enum: ["A", "B", "C", "D"],
            description: "Chữ cái đáp án đúng duy nhất: A, B, C hoặc D.",
          },
        },
        required: [
          "questionNumber",
          "stem",
          "optionA",
          "optionB",
          "optionC",
          "optionD",
          "correctOption",
        ],
      },
    };
    required.push("mcqQuestions");
  }

  if (activeTypeKeys.has("type2")) {
    properties.trueFalseQuestions = {
      type: Type.ARRAY,
      description:
        "Danh sách câu hỏi Đúng/Sai. Mỗi câu gồm đúng 4 mệnh đề a, b, c, d và BẮT BUỘC có ít nhất 1 mệnh đề isTrue=true và ít nhất 1 mệnh đề isTrue=false (tỷ lệ 2Đ-2S, 3Đ-1S hoặc 1Đ-3S; TUYỆT ĐỐI CẤM 4 Đúng hoặc 4 Sai).",
      items: {
        type: Type.OBJECT,
        properties: {
          questionNumber: {
            type: Type.INTEGER,
            description: "Số thứ tự câu hỏi liên tục theo khung đề.",
          },
          stem: {
            type: Type.STRING,
            description:
              "Ngữ cảnh / lời dẫn câu hỏi Đúng/Sai (KHÔNG viết 'Câu X.' hoặc '(NB - Bài Y)' ở đầu).",
          },
          scratchCode: {
            type: Type.STRING,
            description:
              "Tùy chọn: Mã lệnh Scratch 3.0 thuần túy nếu lời dẫn câu hỏi Đúng/Sai sử dụng chương trình Scratch.",
          },
          statements: {
            type: Type.ARRAY,
            description:
              "Đúng 4 mệnh đề a, b, c, d (BẮT BUỘC có từ 1 đến 3 mệnh đề isTrue=true).",
            items: {
              type: Type.OBJECT,
              properties: {
                label: {
                  type: Type.STRING,
                  enum: ["a", "b", "c", "d"],
                  description: "Ký hiệu mệnh đề: a, b, c hoặc d.",
                },
                text: {
                  type: Type.STRING,
                  description:
                    "Nội dung mệnh đề (KHÔNG viết 'a)' ở đầu).",
                },
                isTrue: {
                  type: Type.BOOLEAN,
                  description:
                    "true nếu mệnh đề Đúng, false nếu mệnh đề Sai.",
                },
              },
              required: ["label", "text", "isTrue"],
            },
          },
        },
        required: ["questionNumber", "stem", "statements"],
      },
    };
    required.push("trueFalseQuestions");
  }

  if (activeTypeKeys.has("type3")) {
    properties.matchingQuestions = {
      type: Type.ARRAY,
      description:
        "Danh sách câu hỏi Ghép nối. Mỗi câu gồm đúng 4 mục ở Cột A (1..4), 4 mục ở Cột B (A..D) và đúng 4 cặp ghép nối chính xác.",
      items: {
        type: Type.OBJECT,
        properties: {
          questionNumber: {
            type: Type.INTEGER,
            description: "Số thứ tự câu hỏi liên tục theo khung đề.",
          },
          stem: {
            type: Type.STRING,
            description:
              "Lời dẫn yêu cầu ghép nối (KHÔNG viết 'Câu X.' hoặc '(NB - Bài Y)' ở đầu).",
          },
          columnAHeader: {
            type: Type.STRING,
            description: "Tiêu đề Cột A (ví dụ: 'Cột A' hoặc 'Cột A (Khái niệm)').",
          },
          columnBHeader: {
            type: Type.STRING,
            description: "Tiêu đề Cột B (ví dụ: 'Cột B' hoặc 'Cột B (Chức năng)').",
          },
          columnA: {
            type: Type.ARRAY,
            description: "Đúng 4 mục Cột A đánh số 1, 2, 3, 4.",
            items: {
              type: Type.OBJECT,
              properties: {
                index: { type: Type.INTEGER, description: "Số thứ tự 1, 2, 3 hoặc 4." },
                text: {
                  type: Type.STRING,
                  description: "Nội dung mục ở Cột A (KHÔNG viết '1.' ở đầu).",
                },
              },
              required: ["index", "text"],
            },
          },
          columnB: {
            type: Type.ARRAY,
            description: "Đúng 4 mục Cột B đánh chữ A, B, C, D (đã xáo trộn so với Cột A).",
            items: {
              type: Type.OBJECT,
              properties: {
                label: {
                  type: Type.STRING,
                  enum: ["A", "B", "C", "D"],
                  description: "Chữ cái A, B, C hoặc D.",
                },
                text: {
                  type: Type.STRING,
                  description: "Nội dung mục ở Cột B (KHÔNG viết 'A.' ở đầu).",
                },
              },
              required: ["label", "text"],
            },
          },
          correctPairs: {
            type: Type.ARRAY,
            description: "Đúng 4 cặp ghép nối tương ứng 1-1 giữa Cột A (1..4) và Cột B (A..D).",
            items: {
              type: Type.OBJECT,
              properties: {
                leftIndex: { type: Type.INTEGER, description: "Số thứ tự bên Cột A (1..4)." },
                rightLabel: {
                  type: Type.STRING,
                  enum: ["A", "B", "C", "D"],
                  description: "Chữ cái đáp án tương ứng bên Cột B (A..D).",
                },
              },
              required: ["leftIndex", "rightLabel"],
            },
          },
        },
        required: [
          "questionNumber",
          "stem",
          "columnA",
          "columnB",
          "correctPairs",
        ],
      },
    };
    required.push("matchingQuestions");
  }

  if (activeTypeKeys.has("type4")) {
    properties.fillBlankQuestions = {
      type: Type.ARRAY,
      description:
        "Danh sách câu hỏi Điền khuyết (chỉ sinh khi Ma trận/Đặc tả có câu Điền khuyết).",
      items: {
        type: Type.OBJECT,
        properties: {
          questionNumber: {
            type: Type.INTEGER,
            description: "Số thứ tự câu hỏi liên tục theo khung đề.",
          },
          stem: {
            type: Type.STRING,
            description:
              "Nội dung câu hỏi Điền khuyết có chỗ trống '.............' rõ ràng (KHÔNG viết 'Câu X.' ở đầu).",
          },
          scratchCode: {
            type: Type.STRING,
            description: "Tùy chọn: Mã lệnh Scratch 3.0 thuần túy nếu cần.",
          },
          answer: {
            type: Type.STRING,
            description: "Từ khóa / đáp án điền vào chỗ trống chính xác.",
          },
        },
        required: ["questionNumber", "stem", "answer"],
      },
    };
    required.push("fillBlankQuestions");
  }

  if (activeTypeKeys.has("essay")) {
    properties.essayQuestions = {
      type: Type.ARRAY,
      description:
        "Danh sách câu hỏi Tự luận kèm biểu điểm chấm chi tiết chia đến 0.25đ hoặc 0.5đ sao cho tổng điểm từng câu KHỚP CHÍNH XÁC điểm đã khóa trong khung đề.",
      items: {
        type: Type.OBJECT,
        properties: {
          questionNumber: {
            type: Type.INTEGER,
            description: "Số thứ tự câu hỏi liên tục theo khung đề.",
          },
          stem: {
            type: Type.STRING,
            description:
              "Nội dung đề bài câu Tự luận (KHÔNG viết 'Câu X.', '(VD - Bài Y)' hay '(x.x điểm)' ở đầu vì hệ thống sẽ tự gắn chuẩn xác).",
          },
          scratchCode: {
            type: Type.STRING,
            description:
              "Tùy chọn: Mã lệnh Scratch 3.0 thuần túy nếu đề bài Tự luận cho sẵn đoạn lệnh Scratch.",
          },
          gradingRubric: {
            type: Type.ARRAY,
            description:
              "Các bước/ý chấm điểm chi tiết trong Hướng dẫn chấm Tự luận (chia nhỏ đến 0.25 hoặc 0.5 điểm, tổng các bước bằng đúng điểm của câu).",
            items: {
              type: Type.OBJECT,
              properties: {
                stepLabel: {
                  type: Type.STRING,
                  description: "Tên ý hoặc bước giải (ví dụ: 'Ý 1', 'Bước 1', 'a)').",
                },
                content: {
                  type: Type.STRING,
                  description:
                    "Nội dung đáp án chi tiết (có thể chứa khối lệnh [SCRATCH]...[/SCRATCH] nếu là đáp án lập trình Scratch).",
                },
                points: {
                  type: Type.NUMBER,
                  description: "Số điểm của ý này (ví dụ: 0.25, 0.5, 1.0).",
                },
              },
              required: ["stepLabel", "content", "points"],
            },
          },
        },
        required: ["questionNumber", "stem", "gradingRubric"],
      },
    };
    required.push("essayQuestions");
  }

  if (isBackupMode) {
    properties.updatedSpecDescriptions = {
      type: Type.ARRAY,
      description:
        "Tùy chọn: Chỉ điền cho những bài học mà câu hỏi Đề dự phòng khai thác một khía cạnh Yêu cầu cần đạt (YCCĐ) mới hợp lệ của GDPT 2018 nhưng chưa được ghi rõ trong Bảng đặc tả hiện tại. Hệ thống sẽ tự động ghép bổ sung vào ô 'Mức độ kiểm tra, đánh giá' của Bảng đặc tả.",
      items: {
        type: Type.OBJECT,
        properties: {
          lessonName: {
            type: Type.STRING,
            description: "Tên bài học tương ứng trong Bảng đặc tả (khớp chính xác tên bài).",
          },
          bietAddition: {
            type: Type.STRING,
            description: "Bổ sung ngắn gọn YCCĐ mức Biết (nếu có điểm mới).",
          },
          hieuAddition: {
            type: Type.STRING,
            description: "Bổ sung ngắn gọn YCCĐ mức Hiểu (nếu có điểm mới).",
          },
          vanDungAddition: {
            type: Type.STRING,
            description: "Bổ sung ngắn gọn YCCĐ mức Vận dụng (nếu có điểm mới).",
          },
        },
        required: ["lessonName"],
      },
    };
  }

  return {
    type: Type.OBJECT,
    properties,
    required,
  };
}

/**
 * Validates parsed StructuredExamJson against the ground-truth blueprint before rendering.
 */
export function validateStructuredExamJson(
  parsed: StructuredExamJson | null | undefined,
  blueprint: ExamRenderBlueprint
): StructuredExamValidationResult {
  const issues: StructuredExamValidationIssue[] = [];
  const invalidTfQuestions: Array<{
    qNum: number;
    dungCount: number;
    saiCount: number;
  }> = [];

  if (!parsed || typeof parsed !== "object") {
    return {
      valid: false,
      invalidTfQuestions: [],
      issues: [
        {
          type: blueprint.activeTypes[0]?.key || "type1",
          message: "AI không trả về dữ liệu JSON hợp lệ.",
        },
      ],
    };
  }

  for (const t of blueprint.activeTypes) {
    const slots = blueprint.slotsByType.get(t.key) || [];
    if (t.key === "type1") {
      const items = Array.isArray(parsed.mcqQuestions) ? parsed.mcqQuestions : [];
      if (items.length < slots.length) {
        issues.push({
          type: "type1",
          message: `Phần Trắc nghiệm thiếu câu hỏi (nhận được ${items.length}/${slots.length} câu).`,
        });
      }
      slots.forEach((slot, idx) => {
        const q = items[idx];
        if (!q) return;
        const opt = String(q.correctOption || "").trim().toUpperCase();
        if (!["A", "B", "C", "D"].includes(opt)) {
          issues.push({
            type: "type1",
            qNum: slot.num,
            message: `Câu ${slot.num} có đáp án đúng không hợp lệ (${q.correctOption}).`,
          });
        }
        if (!q.stem?.trim() || !q.optionA?.trim() || !q.optionB?.trim() || !q.optionC?.trim() || !q.optionD?.trim()) {
          issues.push({
            type: "type1",
            qNum: slot.num,
            message: `Câu ${slot.num} bị thiếu lời dẫn hoặc phương án A/B/C/D.`,
          });
        }
      });
    } else if (t.key === "type2") {
      const items = Array.isArray(parsed.trueFalseQuestions)
        ? parsed.trueFalseQuestions
        : [];
      if (items.length < slots.length) {
        issues.push({
          type: "type2",
          message: `Phần Đúng/Sai thiếu câu hỏi (nhận được ${items.length}/${slots.length} câu).`,
        });
      }
      slots.forEach((slot, idx) => {
        const q = items[idx];
        if (!q) return;
        const stmts = Array.isArray(q.statements) ? q.statements.slice(0, 4) : [];
        if (stmts.length < 4) {
          issues.push({
            type: "type2",
            qNum: slot.num,
            message: `Câu ${slot.num} (Đúng/Sai) không đủ 4 mệnh đề a, b, c, d.`,
          });
          return;
        }
        const dungCount = stmts.filter((s) => Boolean(s?.isTrue)).length;
        const saiCount = stmts.length - dungCount;
        if (dungCount === 0 || saiCount === 0) {
          invalidTfQuestions.push({ qNum: slot.num, dungCount, saiCount });
          issues.push({
            type: "type2",
            qNum: slot.num,
            message: `Câu ${slot.num} vi phạm tỷ lệ Đúng/Sai (${dungCount} Đúng - ${saiCount} Sai).`,
          });
        }
      });
    } else if (t.key === "type3") {
      const items = Array.isArray(parsed.matchingQuestions)
        ? parsed.matchingQuestions
        : [];
      if (items.length < slots.length) {
        issues.push({
          type: "type3",
          message: `Phần Ghép nối thiếu câu hỏi (nhận được ${items.length}/${slots.length} câu).`,
        });
      }
      slots.forEach((slot, idx) => {
        const q = items[idx];
        if (!q) return;
        const colA = Array.isArray(q.columnA) ? q.columnA : [];
        const colB = Array.isArray(q.columnB) ? q.columnB : [];
        if (colA.length < 4 || colB.length < 4) {
          issues.push({
            type: "type3",
            qNum: slot.num,
            message: `Câu ${slot.num} (Ghép nối) cần đủ 4 mục ở Cột A và 4 mục ở Cột B.`,
          });
        }
      });
    } else if (t.key === "type4") {
      const items = Array.isArray(parsed.fillBlankQuestions)
        ? parsed.fillBlankQuestions
        : [];
      if (items.length < slots.length) {
        issues.push({
          type: "type4",
          message: `Phần Điền khuyết thiếu câu hỏi (nhận được ${items.length}/${slots.length} câu).`,
        });
      }
    } else if (t.key === "essay") {
      const items = Array.isArray(parsed.essayQuestions)
        ? parsed.essayQuestions
        : [];
      if (items.length < slots.length) {
        issues.push({
          type: "essay",
          message: `Phần Tự luận thiếu câu hỏi (nhận được ${items.length}/${slots.length} câu).`,
        });
      }
    }
  }

  return {
    valid: issues.length === 0,
    invalidTfQuestions,
    issues,
  };
}

function escapeHtmlBasic(str: string): string {
  return (str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Escapes Scratch code inside [SCRATCH]...[/SCRATCH] so HTML parsers never swallow
 * Scratch boolean reporters like `<(SL) > (10)>`, while `scratchblocksHelper.ts`
 * cleanly decodes `&lt;`/`&gt;` back to `<`/`>` during SVG rendering.
 */
function formatScratchTagBlock(rawScratch: string): string {
  const cleaned = (rawScratch || "")
    .replace(/^\s*\[SCRATCH\]\s*/i, "")
    .replace(/\s*\[\/SCRATCH\]\s*$/i, "")
    .replace(/\r\n/g, "\n")
    .trim();
  if (!cleaned) return "";
  return `[SCRATCH]\n${escapeHtmlBasic(cleaned)}\n[/SCRATCH]`;
}

/**
 * Safely formats rich text from AI JSON:
 * - Preserves `[SCRATCH]...[/SCRATCH]` blocks with HTML-escaped inner Scratch lines
 * - Preserves safe inline formatting tags (`b`, `strong`, `i`, `em`, `u`, `sub`, `sup`, `code`, `br`)
 * - Converts newlines outside Scratch blocks to `<br>`
 * - Escapes unsafe HTML / raw angle brackets (like `x < 5` or `<a>`) so no broken DOM occurs
 */
function formatSafeRichText(raw: string): string {
  if (!raw) return "";
  const input = sanitizeVietnameseText(String(raw).replace(/\r\n/g, "\n"), { trim: true });
  if (!input) return "";

  const scratchPlaceholders: string[] = [];
  const withScratchTokens = input.replace(
    /\[SCRATCH\]([\s\S]*?)\[\/SCRATCH\]/gi,
    (_m, inner) => {
      const idx = scratchPlaceholders.length;
      scratchPlaceholders.push(formatScratchTagBlock(inner));
      return `@@SCRATCH_TOKEN_${idx}@@`;
    }
  );

  // Temporarily protect safe inline HTML tags
  const safeTagPlaceholders: string[] = [];
  const withSafeTags = withScratchTokens.replace(
    /<(\/?)(b|strong|i|em|u|sub|sup|code|br)\s*\/?>/gi,
    (_m, slash, tagName) => {
      const idx = safeTagPlaceholders.length;
      const lower = tagName.toLowerCase();
      safeTagPlaceholders.push(
        lower === "br" ? "<br>" : `<${slash ? "/" : ""}${lower}>`
      );
      return `@@SAFE_TAG_${idx}@@`;
    }
  );

  let escaped = escapeHtmlBasic(withSafeTags);
  // Support basic markdown **bold** if AI emitted markdown inside JSON strings
  escaped = escaped.replace(/\*\*([^*\n]+)\*\*/g, "<b>$1</b>");
  escaped = escaped.replace(/\n/g, "<br>");

  // Restore safe inline HTML tags
  escaped = escaped.replace(/@@SAFE_TAG_(\d+)@@/g, (_m, i) => {
    return safeTagPlaceholders[parseInt(i, 10)] || "";
  });

  // Restore Scratch blocks
  escaped = escaped.replace(/@@SCRATCH_TOKEN_(\d+)@@/g, (_m, i) => {
    return scratchPlaceholders[parseInt(i, 10)] || "";
  });

  return escaped;
}

function stripLeadingQuestionPrefix(stem: string): string {
  return (stem || "")
    .trim()
    .replace(
      /^(?:<b>|<strong>)?\s*Câu\s*\d+\s*\*?\s*[\.\:\-–]?\s*(?:<\/b>|<\/strong>)?\s*/i,
      ""
    )
    .replace(
      /^\(\s*(?:NB|TH|VD|VDC|Nhận\s*biết|Thông\s*hiểu|Vận\s*dụng(?:\s*cao)?|Biết|Hiểu)(?:\s*[-–—:,]\s*[^()]{1,80})?\s*\)\s*/i,
      ""
    )
    .replace(/^\(\s*\d+(?:[.,]\d+)?\s*(?:điểm|đ)\s*\)\s*/i, "")
    .trim();
}

function stripLeadingOptionPrefix(text: string, expectedLetter?: string): string {
  const cleaned = (text || "").trim();
  if (expectedLetter) {
    const re = new RegExp(
      `^(?:<b>|<strong>)?\\s*${expectedLetter}\\s*[\\.\\)\\:]\\s*(?:<\\/b>|<\\/strong>)?\\s*`,
      "i"
    );
    return cleaned.replace(re, "").trim();
  }
  return cleaned
    .replace(/^(?:<b>|<strong>)?\s*[A-D]\s*[\.\)\:]\s*(?:<\/b>|<\/strong>)?\s*/i, "")
    .trim();
}

function stripLeadingSubPrefix(text: string): string {
  return (text || "")
    .trim()
    .replace(/^(?:<b>|<strong>)?\s*[a-d]\s*[\)\.\:]\s*(?:<\/b>|<\/strong>)?\s*/i, "")
    .trim();
}

function stripLeadingIndexPrefix(text: string): string {
  return (text || "")
    .trim()
    .replace(/^(?:<b>|<strong>)?\s*\d+\s*[\.\)\:\-–]\s*(?:<\/b>|<\/strong>)?\s*/i, "")
    .trim();
}

function shortenLessonTag(lessonName: string): string {
  const clean = (lessonName || "").replace(/\s+/g, " ").trim();
  if (!clean) return "";
  const baiMatch = clean.match(/^(Bài\s+\d+[a-z]?)/i);
  if (baiMatch) return baiMatch[1];
  const cdMatch = clean.match(/^(Chủ\s*đề\s+\d+[a-z]?)/i);
  if (cdMatch) return cdMatch[1];
  return clean.length > 35 ? clean.slice(0, 35).trim() : clean;
}

function formatQuestionMetaTag(slot: BlueprintQuestionSlot): string {
  const shortLesson = shortenLessonTag(slot.lessonName);
  return shortLesson ? `(${slot.levelCode} - ${shortLesson})` : `(${slot.levelCode})`;
}

function formatScoreVi(score: number): string {
  const rounded = Math.round(score * 100) / 100;
  if (Number.isInteger(rounded)) return `${rounded}.0`;
  return String(rounded);
}

const OPTION_LOCK_REGEX =
  /cả\s*[abc]|tất\s*cả|phương\s*án\s*trên|đáp\s*án\s*trên|ý\s*trên|câu\s*trên|không\s*có\s*(?:phương\s*án|đáp\s*án)|hai\s*(?:phương\s*án|đáp\s*án)|[ab]\s*và\s*[bc]/i;

interface NormalizedMcqItem {
  slot: BlueprintQuestionSlot;
  stem: string;
  scratchCode: string;
  options: [string, string, string, string];
  correctIdx: number; // 0..3
}

/**
 * Deterministically balances Part I MCQ answers across A/B/C/D (never locking option D
 * phrases like "Cả A, B, C" out of position D, and avoiding >2 identical answers in a row).
 */
function balanceMcqOptions(items: NormalizedMcqItem[]): void {
  const n = items.length;
  if (n < 4) return;

  const baseTarget = Math.floor(n / 4);
  const rem = n % 4;
  const targetCounts = [0, 1, 2, 3].map((i) => baseTarget + (i < rem ? 1 : 0));

  const isLocked = items.map((item) =>
    item.options.some((opt) => OPTION_LOCK_REGEX.test(opt))
  );

  // Build balanced letter schedule with no >2 consecutive identical letters
  const assigned: Array<number | null> = items.map((item, idx) =>
    isLocked[idx] ? item.correctIdx : null
  );
  const remaining = [...targetCounts];
  assigned.forEach((v) => {
    if (v !== null && remaining[v] > 0) remaining[v]--;
  });

  const pool: number[] = [];
  for (let l = 0; l < 4; l++) {
    for (let k = 0; k < remaining[l]; k++) pool.push(l);
  }
  while (pool.length < assigned.filter((x) => x === null).length) {
    pool.push(pool.length % 4);
  }

  // Deterministic pseudo-random permutation seeded by question count & stems
  let seed = n * 2654435761;
  for (const item of items) {
    for (let i = 0; i < Math.min(20, item.stem.length); i++) {
      seed = (seed * 31 + item.stem.charCodeAt(i)) >>> 0;
    }
  }
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0xffffffff;
  };
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(nextRand() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }

  for (let i = 0; i < n; i++) {
    if (assigned[i] !== null) continue;
    let pickIdx = 0;
    if (i >= 2 && assigned[i - 1] !== null && assigned[i - 1] === assigned[i - 2]) {
      const alt = pool.findIndex((v) => v !== assigned[i - 1]);
      if (alt !== -1) pickIdx = alt;
    }
    const chosen = pool.splice(pickIdx, 1)[0] ?? (i % 4);
    assigned[i] = chosen;
  }

  // Swap options inside each unlocked MCQ so correct option sits at assigned[i]
  for (let i = 0; i < n; i++) {
    if (isLocked[i]) continue;
    const desired = assigned[i];
    if (desired === null || desired === items[i].correctIdx) continue;
    const cur = items[i].correctIdx;
    const tmp = items[i].options[cur];
    items[i].options[cur] = items[i].options[desired];
    items[i].options[desired] = tmp;
    items[i].correctIdx = desired;
  }
}

/**
 * Normalizes essay rubric step points so they ALWAYS sum strictly to the locked question score
 * from Matrix/Specs/Official Exam (rounded cleanly to 0.25 increments where possible).
 */
function normalizeEssayRubricPoints(
  rubric: EssayRubricStepJson[],
  lockedScore: number
): EssayRubricStepJson[] {
  const safeSteps: EssayRubricStepJson[] =
    Array.isArray(rubric) && rubric.length > 0
      ? rubric.map((r, idx) => ({
          stepLabel: (r?.stepLabel || `Ý ${idx + 1}`).trim(),
          content: (r?.content || "").trim(),
          points:
            typeof r?.points === "number" && Number.isFinite(r.points) && r.points > 0
              ? Math.round(r.points * 100) / 100
              : 0.25,
        }))
      : [
          {
            stepLabel: "Đáp án chuẩn",
            content: "Học sinh trình bày đầy đủ, chính xác theo yêu cầu đề bài.",
            points: lockedScore,
          },
        ];

  const currentSum =
    Math.round(safeSteps.reduce((acc, s) => acc + s.points, 0) * 100) / 100;
  if (Math.abs(currentSum - lockedScore) < 0.005) {
    return safeSteps;
  }

  // Proportionally scale to lockedScore in 0.25 steps while preserving exact total
  const quarterUnits = Math.max(safeSteps.length, Math.round(lockedScore * 4));
  const rawUnits = safeSteps.map((s) =>
    currentSum > 0 ? (s.points / currentSum) * quarterUnits : quarterUnits / safeSteps.length
  );
  const floored = rawUnits.map((u) => Math.max(1, Math.floor(u)));
  let assignedUnits = floored.reduce((a, b) => a + b, 0);

  // If total lockedScore is smaller than safeSteps.length * 0.25, use exact 0.01 math instead
  if (Math.round(lockedScore * 4) < safeSteps.length) {
    let running = 0;
    return safeSteps.map((s, idx) => {
      if (idx === safeSteps.length - 1) {
        return {
          ...s,
          points: Math.max(0.05, Math.round((lockedScore - running) * 100) / 100),
        };
      }
      const p =
        currentSum > 0
          ? Math.round(((s.points / currentSum) * lockedScore) * 100) / 100
          : Math.round((lockedScore / safeSteps.length) * 100) / 100;
      running = Math.round((running + p) * 100) / 100;
      return { ...s, points: p };
    });
  }

  const targetUnits = Math.round(lockedScore * 4);
  const remainders = rawUnits
    .map((u, idx) => ({ idx, rem: u - floored[idx] }))
    .sort((a, b) => b.rem - a.rem);

  while (assignedUnits < targetUnits) {
    for (const r of remainders) {
      if (assignedUnits >= targetUnits) break;
      floored[r.idx] += 1;
      assignedUnits += 1;
    }
  }
  while (assignedUnits > targetUnits) {
    const rev = [...remainders].reverse();
    let changed = false;
    for (const r of rev) {
      if (assignedUnits <= targetUnits) break;
      if (floored[r.idx] > 1) {
        floored[r.idx] -= 1;
        assignedUnits -= 1;
        changed = true;
      }
    }
    if (!changed) break;
  }

  return safeSteps.map((s, idx) => ({
    ...s,
    points: Math.round((floored[idx] / 4) * 100) / 100,
  }));
}

function buildMcqHorizontalGridTableHtml(
  entries: Array<{ qNum: number; answerText: string }>,
  isKeyTable: boolean
): string {
  const MAX_COLS = 10;
  const rowsHtml: string[] = [];
  for (let i = 0; i < entries.length; i += MAX_COLS) {
    const chunk = entries.slice(i, i + MAX_COLS);
    const padCount =
      entries.length > MAX_COLS && chunk.length < MAX_COLS
        ? MAX_COLS - chunk.length
        : 0;
    const headerCells = chunk
      .map(
        (e) =>
          `<th style="border:1px solid #000000; padding:4px 2px; text-align:center; font-weight:bold;">${e.qNum}</th>`
      )
      .join("");
    const padHeaderCells = Array.from(
      { length: padCount },
      () => `<th style="border:1px solid #000000; padding:4px 2px; text-align:center;">&nbsp;</th>`
    ).join("");
    const valueCells = chunk
      .map(
        (e) =>
          `<td style="border:1px solid #000000; padding:4px 2px; text-align:center;${isKeyTable ? " font-weight:bold;" : ""}">${e.answerText || "&nbsp;"}</td>`
      )
      .join("");
    const padValueCells = Array.from(
      { length: padCount },
      () => `<td style="border:1px solid #000000; padding:4px 2px; text-align:center;">&nbsp;</td>`
    ).join("");

    rowsHtml.push(
      `<tr><th style="border:1px solid #000000; padding:4px 6px; text-align:center; font-weight:bold; white-space:nowrap; width:1%; min-width:72px;">Câu</th>${headerCells}${padHeaderCells}</tr>`
    );
    rowsHtml.push(
      `<tr><td style="border:1px solid #000000; padding:4px 6px; text-align:center; font-weight:bold; white-space:nowrap; width:1%; min-width:72px;">Đáp án</td>${valueCells}${padValueCells}</tr>`
    );
  }

  return `<table${isKeyTable ? "" : ' class="student-answer-grid"'} border="1" cellspacing="0" cellpadding="4" style="width:100%; border-collapse:collapse; border:1px solid #000000; margin:6pt 0 10pt 0; table-layout:auto;"><tbody>${rowsHtml.join("")}</tbody></table>`;
}

function buildRangeText(slots: BlueprintQuestionSlot[]): string {
  if (slots.length === 0) return "";
  const first = slots[0].num;
  const last = slots[slots.length - 1].num;
  return first === last ? `Câu ${first}` : `từ câu ${first} đến câu ${last}`;
}

function renderHeaderHtml(data: InputData): string {
  const isOmrSheet = data.examFormat === "omr-sheet";
  const schoolPrefix = escapeHtmlBasic(getSchoolLevelPrefix(data.grade));
  const examTitleLabel = escapeHtmlBasic(formatExamTitleHeading(data.examType));
  const subjectGradeLine = escapeHtmlBasic(
    formatSubjectGradeLine(data.subject, data.grade)
  );
  const duration = Number(data.duration) || 45;
  const examCode = (data.examCode || "").trim();

  if (isOmrSheet) {
    const codeBoxCell = examCode
      ? `<td class="omr-exam-code-cell" style="width:22%; border:1.5px solid #000000 !important; text-align:center !important; vertical-align:middle !important; padding:6px 10px !important; font-weight:bold !important;">Mã đề: ${escapeHtmlBasic(examCode)}</td>`
      : "";
    return `
<div class="exam-header-block" style="text-align: center;">
  <table class="omr-header-table header-table" border="0" cellpadding="0" cellspacing="0" style="width:100%; border:none !important; border-collapse:collapse; margin-bottom:4px;">
    <tbody>
      <tr>
        <td style="width:45%; border:none !important; text-align:center !important; vertical-align:top; padding:2px;">
          <b>${schoolPrefix} ........................</b><br>
          <i>Năm học 20.... - 20....</i>
        </td>
        <td style="width:55%; border:none !important; text-align:center !important; vertical-align:top; padding:2px;">
          <b>${examTitleLabel}</b><br>
          <b>${subjectGradeLine}</b><br>
          <i>Thời gian làm bài: ${duration} phút (không kể thời gian phát đề)</i>
        </td>
      </tr>
    </tbody>
  </table>
  <table class="omr-candidate-table" border="0" cellpadding="0" cellspacing="0" style="width:100%; border:none !important; border-collapse:collapse; margin-top:6px; margin-bottom:8px;">
    <tbody>
      <tr>
        <td style="border:none !important; text-align:left !important; vertical-align:middle; padding:4px 2px;">
          <b>Họ và tên thí sinh:</b> ................................................... &nbsp;&nbsp; <b>Số báo danh:</b> ......................
        </td>
        ${codeBoxCell}
      </tr>
    </tbody>
  </table>
  <h2 style="text-align: center; font-weight: bold; margin: 10px 0 8px 0; text-transform: uppercase;"><b>ĐỀ BÀI</b></h2>
</div>`;
  }

  return `
<div class="exam-header-block" style="text-align: center;">
  <table class="header-table" border="0" cellpadding="0" cellspacing="0" style="width:100%; border:none !important; border-collapse:collapse; margin-bottom:6px;">
    <tbody>
      <tr>
        <td style="width:45%; border:none !important; vertical-align:top; padding:2px 8px 2px 0; text-align:left !important;">
          <table border="0" cellpadding="0" cellspacing="0" class="header-fill-table" style="width:100%; border:none !important; border-collapse:collapse; margin-bottom:0;">
            <tbody>
              <tr>
                <td style="border:none !important; width:1%; white-space:nowrap; font-weight:bold; padding:2px 6px 2px 0; text-align:left !important;">${schoolPrefix}</td>
                <td class="header-dotted-cell" style="border:none !important; border-bottom:1pt dotted #000000 !important; padding:2px 0;">&nbsp;</td>
              </tr>
              <tr>
                <td style="border:none !important; width:1%; white-space:nowrap; padding:2px 6px 2px 0; text-align:left !important;">Lớp:</td>
                <td class="header-dotted-cell" style="border:none !important; border-bottom:1pt dotted #000000 !important; padding:2px 0;">&nbsp;</td>
              </tr>
              <tr>
                <td style="border:none !important; width:1%; white-space:nowrap; padding:2px 6px 2px 0; text-align:left !important;">Họ và tên:</td>
                <td class="header-dotted-cell" style="border:none !important; border-bottom:1pt dotted #000000 !important; padding:2px 0;">&nbsp;</td>
              </tr>
            </tbody>
          </table>
        </td>
        <td style="width:55%; border:none !important; text-align:center !important; vertical-align:top; padding:2px;">
          <b>${examTitleLabel}</b><br>
          <b>${subjectGradeLine}</b><br>
          <i>Thời gian làm bài: ${duration} phút</i>${examCode ? `<br><span class="direct-exam-code" style="display:inline-block; margin-top:3px; padding:1px 8px; border:1px solid #000000; font-weight:bold;">Mã đề: ${escapeHtmlBasic(examCode)}</span>` : ""}
        </td>
      </tr>
    </tbody>
  </table>
  <table border="1" cellspacing="0" cellpadding="5" style="width:100%; border-collapse:collapse; border:1px solid #000000; margin:6px 0 10px 0;">
    <tbody>
      <tr>
        <td style="width:30%; height:72px; border:1px solid #000000; padding:5px; text-align:center !important; vertical-align:top;"><b>Điểm</b></td>
        <td style="width:70%; height:72px; border:1px solid #000000; padding:5px; text-align:left !important; vertical-align:top;"><b>Lời nhận xét của thầy (cô) giáo:</b></td>
      </tr>
    </tbody>
  </table>
  <h2 style="text-align: center; font-weight: bold; margin: 12px 0 8px 0; text-transform: uppercase;"><b>ĐỀ BÀI</b></h2>
</div>`;
}

function appendScratchIfNeeded(stemHtml: string, scratchCode?: string): string {
  const sc = (scratchCode || "").trim();
  if (!sc) return stemHtml;
  // Avoid duplicating if AI already put [SCRATCH]...[/SCRATCH] inside stem
  if (/\[SCRATCH\]/i.test(stemHtml)) return stemHtml;
  return `${stemHtml}<p style="margin:4pt 0;">${formatScratchTagBlock(sc)}</p>`;
}

/**
 * Single deterministic HTML renderer shared by BOTH Official Exam and Backup Exam.
 * Guarantees:
 * - Only active sections from Matrix/Specs are rendered (never phantom Điền khuyết)
 * - Continuous 1..N question numbering
 * - Exactly 1 Part I student answer grid in Mẫu 1 (direct) and 0 in Mẫu 2 (omr-sheet)
 * - Strict 2-column × 5-row Matching tables (`Cột A | Cột B`, 50%/50%)
 * - Exact locked Essay scores from Specs/Official Exam
 * - 100% canonical HƯỚNG DẪN CHẤM compatible with review highlighting, shuffler & Word export
 */
export function renderExamFromJson(
  parsed: StructuredExamJson,
  blueprint: ExamRenderBlueprint,
  data: InputData
): string {
  const isOmrSheet = data.examFormat === "omr-sheet";
  const examPartsHtml: string[] = [];
  const keyPartsHtml: string[] = [];

  for (const typeInfo of blueprint.activeTypes) {
    const slots = blueprint.slotsByType.get(typeInfo.key) || [];
    if (slots.length === 0) continue;
    const rangeTxt = buildRangeText(slots);

    if (typeInfo.key === "type1") {
      const rawMcqs = Array.isArray(parsed.mcqQuestions) ? parsed.mcqQuestions : [];
      const normalizedMcqs: NormalizedMcqItem[] = slots.map((slot, idx) => {
        const raw = rawMcqs[idx] || ({} as McqQuestionJson);
        const letter = String(raw.correctOption || "A").trim().toUpperCase();
        const correctIdx = Math.max(0, ["A", "B", "C", "D"].indexOf(letter));
        return {
          slot,
          stem: stripLeadingQuestionPrefix(raw.stem || ""),
          scratchCode: (raw.scratchCode || "").trim(),
          options: [
            stripLeadingOptionPrefix(raw.optionA || "", "A"),
            stripLeadingOptionPrefix(raw.optionB || "", "B"),
            stripLeadingOptionPrefix(raw.optionC || "", "C"),
            stripLeadingOptionPrefix(raw.optionD || "", "D"),
          ],
          correctIdx,
        };
      });

      balanceMcqOptions(normalizedMcqs);

      const totalPts = formatScoreVi(slots.reduce((s, x) => s + x.score, 0));
      const sectionBlocks: string[] = [];
      sectionBlocks.push(
        `<p style="margin:10pt 0 4pt 0;"><b>${typeInfo.phanLabel}. TRẮC NGHIỆM NHIỀU LỰA CHỌN (${totalPts} điểm)</b></p>`
      );
      sectionBlocks.push(
        `<p style="margin:0 0 6pt 0;"><i>Thí sinh trả lời ${rangeTxt}. Mỗi câu hỏi thí sinh chỉ chọn một phương án.</i></p>`
      );

      // EXACTLY 1 student answer grid in Mẫu 1 (direct); 0 in Mẫu 2 (omr-sheet)
      if (!isOmrSheet) {
        sectionBlocks.push(
          buildMcqHorizontalGridTableHtml(
            normalizedMcqs.map((m) => ({ qNum: m.slot.num, answerText: "" })),
            false
          )
        );
      }

      const LETTERS = ["A", "B", "C", "D"] as const;
      for (const item of normalizedMcqs) {
        const metaTag = formatQuestionMetaTag(item.slot);
        const stemParagraph = `<p style="margin:6pt 0 2pt 0;"><b>Câu ${item.slot.num}.</b> ${escapeHtmlBasic(metaTag)} ${formatSafeRichText(item.stem)}</p>`;
        sectionBlocks.push(appendScratchIfNeeded(stemParagraph, item.scratchCode));
        LETTERS.forEach((ltr, oi) => {
          sectionBlocks.push(
            `<p style="margin:1pt 0 1pt 14pt;"><b>${ltr}.</b> ${formatSafeRichText(item.options[oi])}</p>`
          );
        });
      }
      examPartsHtml.push(sectionBlocks.join("\n"));

      // Answer Key for Part I
      const keyBlocks: string[] = [];
      keyBlocks.push(
        `<p style="margin:10pt 0 4pt 0;"><b>${typeInfo.phanLabel}. TRẮC NGHIỆM NHIỀU LỰA CHỌN (${totalPts} điểm)</b></p>`
      );
      keyBlocks.push(
        `<p style="margin:0 0 4pt 0;"><i>Mỗi câu trả lời đúng được 0.25 điểm.</i></p>`
      );
      keyBlocks.push(
        buildMcqHorizontalGridTableHtml(
          normalizedMcqs.map((m) => ({
            qNum: m.slot.num,
            answerText: LETTERS[m.correctIdx] || "A",
          })),
          true
        )
      );
      keyPartsHtml.push(keyBlocks.join("\n"));
    } else if (typeInfo.key === "type2") {
      const rawTfs = Array.isArray(parsed.trueFalseQuestions)
        ? parsed.trueFalseQuestions
        : [];
      const totalPts = formatScoreVi(slots.reduce((s, x) => s + x.score, 0));
      const tfLabels = ["a", "b", "c", "d"] as const;

      const sectionBlocks: string[] = [];
      sectionBlocks.push(
        `<p style="margin:10pt 0 4pt 0;"><b>${typeInfo.phanLabel}. ĐÚNG/SAI (${totalPts} điểm)</b></p>`
      );
      sectionBlocks.push(
        `<p style="margin:0 0 6pt 0;"><i>${
          isOmrSheet
            ? `Thí sinh trả lời ${rangeTxt}. Trong mỗi ý a), b), c), d) ở mỗi câu, thí sinh chọn Đúng hoặc Sai và tô vào Phiếu trả lời trắc nghiệm.`
            : `Thí sinh trả lời ${rangeTxt}. Trong mỗi ý a), b), c), d) ở mỗi câu, thí sinh đánh dấu X vào cột Đúng (Đ) hoặc Sai (S).`
        }</i></p>`
      );

      const keyBlocks: string[] = [];
      keyBlocks.push(
        `<p style="margin:10pt 0 4pt 0;"><b>${typeInfo.phanLabel}. ĐÚNG/SAI (${totalPts} điểm)</b></p>`
      );
      keyBlocks.push(
        `<p style="margin:0 0 4pt 0;"><i>Điểm tối đa của 01 câu hỏi là 1.0 điểm (đúng 1 ý: 0.1đ; đúng 2 ý: 0.25đ; đúng 3 ý: 0.5đ; đúng 4 ý: 1.0đ).</i></p>`
      );

      slots.forEach((slot, idx) => {
        const raw = rawTfs[idx] || ({} as TrueFalseQuestionJson);
        const metaTag = formatQuestionMetaTag(slot);
        const stemClean = stripLeadingQuestionPrefix(raw.stem || "");
        const stemParagraph = `<p style="margin:6pt 0 3pt 0;"><b>Câu ${slot.num}.</b> ${escapeHtmlBasic(metaTag)} ${formatSafeRichText(stemClean)}</p>`;
        sectionBlocks.push(appendScratchIfNeeded(stemParagraph, raw.scratchCode));

        const stmts = tfLabels.map((lbl, si) => {
          const found =
            (Array.isArray(raw.statements)
              ? raw.statements.find(
                  (s) => String(s?.label || "").trim().toLowerCase() === lbl
                )
              : undefined) || raw.statements?.[si];
          return {
            label: lbl,
            text: stripLeadingSubPrefix(found?.text || ""),
            isTrue: Boolean(found?.isTrue),
          };
        });

        if (isOmrSheet) {
          const itemPs = stmts
            .map(
              (st) =>
                `<p class="omr-tf-item" style="margin:2pt 0 2pt 16pt; text-align:justify;"><b>${st.label})</b> ${formatSafeRichText(st.text)}</p>`
            )
            .join("\n");
          sectionBlocks.push(`<div class="omr-tf-list" style="margin:2pt 0 6pt 0;">\n${itemPs}\n</div>`);
        } else {
          const rows = stmts
            .map(
              (st) => `<tr>
                <td style="width:78%; border:1px solid #000000; padding:5px; text-align:justify;"><b>${st.label})</b> ${formatSafeRichText(st.text)}</td>
                <td style="width:11%; border:1px solid #000000; padding:5px; text-align:center;">&nbsp;</td>
                <td style="width:11%; border:1px solid #000000; padding:5px; text-align:center;">&nbsp;</td>
              </tr>`
            )
            .join("\n");
          sectionBlocks.push(
            `<table border="1" cellspacing="0" cellpadding="5" style="width:100%; border-collapse:collapse; border:1px solid #000000; margin:4pt 0 8pt 0;">
              <thead>
                <tr>
                  <th style="width:78%; border:1px solid #000000; padding:5px; text-align:center; font-weight:bold;">Lệnh hỏi</th>
                  <th style="width:11%; border:1px solid #000000; padding:5px; text-align:center; font-weight:bold;">Đ</th>
                  <th style="width:11%; border:1px solid #000000; padding:5px; text-align:center; font-weight:bold;">S</th>
                </tr>
              </thead>
              <tbody>${rows}</tbody>
            </table>`
          );
        }

        // Answer Key table for this True/False question
        keyBlocks.push(`<p style="margin:6pt 0 2pt 0;"><b>Câu ${slot.num}:</b></p>`);
        const keyRows = stmts
          .map(
            (st) => `<tr>
              <td style="width:50%; border:1px solid #000000; padding:4px; text-align:center;"><b>${st.label})</b></td>
              <td style="width:25%; border:1px solid #000000; padding:4px; text-align:center; font-weight:bold;">${st.isTrue ? "X" : "&nbsp;"}</td>
              <td style="width:25%; border:1px solid #000000; padding:4px; text-align:center; font-weight:bold;">${!st.isTrue ? "X" : "&nbsp;"}</td>
            </tr>`
          )
          .join("\n");
        keyBlocks.push(
          `<table border="1" cellspacing="0" cellpadding="4" style="width:60%; border-collapse:collapse; border:1px solid #000000; margin:2pt 0 8pt 0;">
            <thead>
              <tr>
                <th style="width:50%; border:1px solid #000000; padding:4px; text-align:center; font-weight:bold;">Phương án</th>
                <th style="width:25%; border:1px solid #000000; padding:4px; text-align:center; font-weight:bold;">Đúng</th>
                <th style="width:25%; border:1px solid #000000; padding:4px; text-align:center; font-weight:bold;">Sai</th>
              </tr>
            </thead>
            <tbody>${keyRows}</tbody>
          </table>`
        );
      });

      examPartsHtml.push(sectionBlocks.join("\n"));
      keyPartsHtml.push(keyBlocks.join("\n"));
    } else if (typeInfo.key === "type3") {
      const rawMatches = Array.isArray(parsed.matchingQuestions)
        ? parsed.matchingQuestions
        : [];
      const totalPts = formatScoreVi(slots.reduce((s, x) => s + x.score, 0));

      const sectionBlocks: string[] = [];
      sectionBlocks.push(
        `<p style="margin:10pt 0 4pt 0;"><b>${typeInfo.phanLabel}. GHÉP NỐI (${totalPts} điểm)</b></p>`
      );
      sectionBlocks.push(
        `<p style="margin:0 0 6pt 0;"><i>Thí sinh trả lời ${rangeTxt}. Ghép mỗi nội dung ở Cột A với một nội dung tương ứng ở Cột B.</i></p>`
      );

      const keyBlocks: string[] = [];
      keyBlocks.push(
        `<p style="margin:10pt 0 4pt 0;"><b>${typeInfo.phanLabel}. GHÉP NỐI (${totalPts} điểm)</b></p>`
      );
      keyBlocks.push(
        `<p style="margin:0 0 4pt 0;"><i>Mỗi cặp ghép đúng được 0.25 điểm (đúng cả 4 cặp được 1.0 điểm).</i></p>`
      );

      const LETTERS = ["A", "B", "C", "D"] as const;

      slots.forEach((slot, idx) => {
        const raw = rawMatches[idx] || ({} as MatchingQuestionJson);
        const metaTag = formatQuestionMetaTag(slot);
        const stemClean = stripLeadingQuestionPrefix(raw.stem || "");
        sectionBlocks.push(
          `<p style="margin:6pt 0 3pt 0;"><b>Câu ${slot.num}.</b> ${escapeHtmlBasic(metaTag)} ${formatSafeRichText(stemClean)}</p>`
        );

        const colAHeader = escapeHtmlBasic(
          sanitizeVietnameseText(raw.columnAHeader || "Cột A", { trim: true })
        );
        const colBHeader = escapeHtmlBasic(
          sanitizeVietnameseText(raw.columnBHeader || "Cột B", { trim: true })
        );

        const colA = [1, 2, 3, 4].map((numIdx, i) => {
          const found =
            (Array.isArray(raw.columnA)
              ? raw.columnA.find((c) => Number(c?.index) === numIdx)
              : undefined) || raw.columnA?.[i];
          return {
            index: numIdx,
            text: stripLeadingIndexPrefix(found?.text || ""),
          };
        });

        const rawColB = LETTERS.map((ltr, i) => {
          const found =
            (Array.isArray(raw.columnB)
              ? raw.columnB.find(
                  (c) => String(c?.label || "").trim().toUpperCase() === ltr
                )
              : undefined) || raw.columnB?.[i];
          return {
            label: ltr,
            text: stripLeadingOptionPrefix(found?.text || "", ltr),
          };
        });

        // Normalize 4 pairs (ensuring valid 1-to-1 fallback if AI missed a pair)
        const rawPairMap = new Map<number, string>();
        const usedRight = new Set<string>();
        if (Array.isArray(raw.correctPairs)) {
          for (const p of raw.correctPairs) {
            const left = Number(p?.leftIndex);
            const right = String(p?.rightLabel || "").trim().toUpperCase();
            if (
              left >= 1 &&
              left <= 4 &&
              LETTERS.includes(right as any) &&
              !rawPairMap.has(left) &&
              !usedRight.has(right)
            ) {
              rawPairMap.set(left, right);
              usedRight.add(right);
            }
          }
        }
        const unusedRight = LETTERS.filter((l) => !usedRight.has(l));
        for (const left of [1, 2, 3, 4]) {
          if (!rawPairMap.has(left)) {
            rawPairMap.set(left, unusedRight.shift() || LETTERS[left - 1]);
          }
        }

        // Strict derangement of Column B so 0 pairs sit horizontally aligned (NEVER 1-A, 2-B, 3-C, 4-D)
        const targetColBIdxForRow = [0, 1, 2, 3].map((ri) => {
          const ltr = rawPairMap.get(ri + 1) || LETTERS[ri];
          return Math.max(0, LETTERS.indexOf(ltr as any));
        });
        const allPerms4: number[][] = [];
        const genPerms4 = (cur: number[], usedMask: number) => {
          if (cur.length === 4) {
            allPerms4.push(cur);
            return;
          }
          for (let v = 0; v < 4; v++) {
            if (!(usedMask & (1 << v))) {
              genPerms4([...cur, v], usedMask | (1 << v));
            }
          }
        };
        genPerms4([], 0);
        const zeroMatchPerms = allPerms4.filter((p) =>
          p.every((oldBIdx, rowIdx) => oldBIdx !== targetColBIdxForRow[rowIdx])
        );
        const validPerms =
          zeroMatchPerms.length > 0
            ? zeroMatchPerms
            : allPerms4.filter(
                (p) =>
                  p.reduce(
                    (cnt, oldBIdx, rowIdx) =>
                      cnt + (oldBIdx === targetColBIdxForRow[rowIdx] ? 1 : 0),
                    0
                  ) <= 1
              );
        let mSeed = slot.num * 2654435761 + stemClean.length * 97;
        for (let ci = 0; ci < Math.min(16, stemClean.length); ci++) {
          mSeed = (mSeed * 31 + stemClean.charCodeAt(ci)) >>> 0;
        }
        const chosenPerm =
          validPerms[mSeed % validPerms.length] || [1, 2, 3, 0];

        const colB = [0, 1, 2, 3].map((ri) => ({
          label: LETTERS[ri],
          text: rawColB[chosenPerm[ri]]?.text || "",
        }));
        const pairMap = new Map<number, string>();
        for (let ri = 0; ri < 4; ri++) {
          const oldBIdx = targetColBIdxForRow[ri];
          const newPos = chosenPerm.indexOf(oldBIdx);
          pairMap.set(ri + 1, LETTERS[newPos >= 0 ? newPos : ri]);
        }

        // ALWAYS strict 2-column × 5-row table (Cột A 50% | Cột B 50%) — NEVER a 3rd column
        const bodyRows = [0, 1, 2, 3]
          .map((ri) => {
            const a = colA[ri];
            const b = colB[ri];
            return `<tr>
              <td style="width:50%; border:1px solid #000000; padding:5px; vertical-align:top; text-align:justify;"><b>${a.index}.</b> ${formatSafeRichText(a.text)}</td>
              <td style="width:50%; border:1px solid #000000; padding:5px; vertical-align:top; text-align:justify;"><b>${b.label}.</b> ${formatSafeRichText(b.text)}</td>
            </tr>`;
          })
          .join("\n");

        sectionBlocks.push(
          `<table class="omr-matching-table" border="1" cellspacing="0" cellpadding="5" style="width:100%; border-collapse:collapse; border:1px solid #000000; table-layout:fixed; margin:4pt 0 8pt 0;">
            <colgroup>
              <col style="width:50%;" />
              <col style="width:50%;" />
            </colgroup>
            <thead>
              <tr>
                <th style="width:50%; border:1px solid #000000; padding:5px; text-align:center; font-weight:bold;">${colAHeader}</th>
                <th style="width:50%; border:1px solid #000000; padding:5px; text-align:center; font-weight:bold;">${colBHeader}</th>
              </tr>
            </thead>
            <tbody>${bodyRows}</tbody>
          </table>`
        );

        const pairLine = [1, 2, 3, 4]
          .map((left) => `${left} - ${pairMap.get(left)}`)
          .join("; ");
        keyBlocks.push(
          `<p style="margin:3pt 0;"><b>Câu ${slot.num}:</b> ${pairLine}</p>`
        );
      });

      examPartsHtml.push(sectionBlocks.join("\n"));
      keyPartsHtml.push(keyBlocks.join("\n"));
    } else if (typeInfo.key === "type4") {
      const rawFbs = Array.isArray(parsed.fillBlankQuestions)
        ? parsed.fillBlankQuestions
        : [];
      const totalPts = formatScoreVi(slots.reduce((s, x) => s + x.score, 0));

      const sectionBlocks: string[] = [];
      sectionBlocks.push(
        `<p style="margin:10pt 0 4pt 0;"><b>${typeInfo.phanLabel}. ĐIỀN KHUYẾT (${totalPts} điểm)</b></p>`
      );
      sectionBlocks.push(
        `<p style="margin:0 0 6pt 0;"><i>Thí sinh trả lời ${rangeTxt}. Điền từ hoặc cụm từ thích hợp vào chỗ trống.</i></p>`
      );

      const keyBlocks: string[] = [];
      keyBlocks.push(
        `<p style="margin:10pt 0 4pt 0;"><b>${typeInfo.phanLabel}. ĐIỀN KHUYẾT (${totalPts} điểm)</b></p>`
      );

      slots.forEach((slot, idx) => {
        const raw = rawFbs[idx] || ({} as FillBlankQuestionJson);
        const metaTag = formatQuestionMetaTag(slot);
        const stemClean = stripLeadingQuestionPrefix(raw.stem || "");
        const stemParagraph = `<p style="margin:6pt 0 3pt 0;"><b>Câu ${slot.num}.</b> ${escapeHtmlBasic(metaTag)} ${formatSafeRichText(stemClean)}</p>`;
        sectionBlocks.push(appendScratchIfNeeded(stemParagraph, raw.scratchCode));
        keyBlocks.push(
          `<p style="margin:3pt 0;"><b>Câu ${slot.num}:</b> ${formatSafeRichText(raw.answer || "")} (${formatScoreVi(slot.score)} điểm)</p>`
        );
      });

      examPartsHtml.push(sectionBlocks.join("\n"));
      keyPartsHtml.push(keyBlocks.join("\n"));
    } else if (typeInfo.key === "essay") {
      const rawEssays = Array.isArray(parsed.essayQuestions)
        ? parsed.essayQuestions
        : [];
      const totalPts = formatScoreVi(slots.reduce((s, x) => s + x.score, 0));

      const sectionBlocks: string[] = [];
      sectionBlocks.push(
        `<p style="margin:10pt 0 4pt 0;"><b>${typeInfo.phanLabel}. TỰ LUẬN (${totalPts} điểm)</b></p>`
      );
      sectionBlocks.push(
        `<p style="margin:0 0 6pt 0;"><i>Thí sinh trả lời ${rangeTxt}.</i></p>`
      );

      const keyBlocks: string[] = [];
      keyBlocks.push(
        `<p style="margin:10pt 0 4pt 0;"><b>${typeInfo.phanLabel}. TỰ LUẬN (${totalPts} điểm)</b></p>`
      );

      slots.forEach((slot, idx) => {
        const raw = rawEssays[idx] || ({} as EssayQuestionJson);
        const metaTag = formatQuestionMetaTag(slot);
        const lockedPtsStr = formatScoreVi(slot.score);
        const stemClean = stripLeadingQuestionPrefix(raw.stem || "");
        const stemParagraph = `<p style="margin:6pt 0 4pt 0;"><b>Câu ${slot.num}.</b> ${escapeHtmlBasic(metaTag)} <b>(${lockedPtsStr} điểm)</b> ${formatSafeRichText(stemClean)}</p>`;
        sectionBlocks.push(appendScratchIfNeeded(stemParagraph, raw.scratchCode));

        // Normalize grading rubric points to EXACT locked score
        const normalizedRubric = normalizeEssayRubricPoints(
          raw.gradingRubric || [],
          slot.score
        );

        keyBlocks.push(
          `<p style="margin:6pt 0 3pt 0;"><b>Câu ${slot.num} (${lockedPtsStr} điểm):</b></p>`
        );
        const rubricRows = normalizedRubric
          .map(
            (step) => `<tr>
              <td style="width:18%; border:1px solid #000000; padding:5px; text-align:center; font-weight:bold;">${escapeHtmlBasic(sanitizeVietnameseText(step.stepLabel, { trim: true }))}</td>
              <td style="width:68%; border:1px solid #000000; padding:5px; text-align:justify;">${formatSafeRichText(step.content)}</td>
              <td style="width:14%; border:1px solid #000000; padding:5px; text-align:center; font-weight:bold;">${formatScoreVi(step.points)}</td>
            </tr>`
          )
          .join("\n");

        keyBlocks.push(
          `<table border="1" cellspacing="0" cellpadding="5" style="width:100%; border-collapse:collapse; border:1px solid #000000; margin:2pt 0 10pt 0;">
            <thead>
              <tr>
                <th style="width:18%; border:1px solid #000000; padding:5px; text-align:center; font-weight:bold;">Ý/Bước giải</th>
                <th style="width:68%; border:1px solid #000000; padding:5px; text-align:center; font-weight:bold;">Nội dung trả lời chi tiết</th>
                <th style="width:14%; border:1px solid #000000; padding:5px; text-align:center; font-weight:bold;">Điểm</th>
              </tr>
            </thead>
            <tbody>${rubricRows}</tbody>
          </table>`
        );
      });

      examPartsHtml.push(sectionBlocks.join("\n"));
      keyPartsHtml.push(keyBlocks.join("\n"));
    }
  }

  const grandTotalPts = formatScoreVi(
    blueprint.allSlots.reduce((sum, s) => sum + s.score, 0)
  );

  return sanitizeVietnameseHtml(`<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="UTF-8" />
<style>
  body { font-family: 'Times New Roman', serif; font-size: 14pt; line-height: 1.15; color: #000000; }
  p { text-align: justify; margin-top: 0pt; margin-bottom: 4pt; line-height: 1.15; }
  .exam-header-block, .exam-header-block p, .exam-header-block td, .exam-header-block th { text-align: center !important; }
  .header-table td:not(.omr-exam-code-cell), .header-table p, .header-fill-table td, .omr-header-table td, .omr-candidate-table td:not(.omr-exam-code-cell) { border: none !important; padding: 2px; text-align: left !important; vertical-align: top; }
  .omr-exam-code-cell { border: 1.5px solid #000000 !important; text-align: center !important; padding: 6px 10px !important; font-weight: bold !important; }
  .header-dotted-cell { border: none !important; border-bottom: 1pt dotted #000000 !important; }
  h1, h2, h3, h4, .exam-title { text-align: center !important; font-weight: bold !important; margin: 12px 0 8px 0; text-transform: uppercase; }
  table { width: 100%; border-collapse: collapse !important; margin-bottom: 10px; border: 1px solid #000000 !important; margin-left: auto; margin-right: auto; }
  td, th { border: 1px solid #000000 !important; padding: 5px; vertical-align: top; text-align: justify; }
  thead th, thead td { text-align: center !important; vertical-align: middle !important; font-weight: bold; }
</style>
</head>
<body>
${renderHeaderHtml(data)}
${examPartsHtml.join("\n")}
<p style="text-align:center; font-style:italic; margin:12pt 0 16pt 0;">----- HẾT -----</p>
<h2 style="text-align: center; font-weight: bold; margin: 16px 0 8px 0; text-transform: uppercase;">HƯỚNG DẪN CHẤM VÀ THANG ĐIỂM</h2>
${keyPartsHtml.join("\n")}
<p style="text-align:right; font-weight:bold; margin-top:8pt;">Tổng điểm toàn bài: ${grandTotalPts} điểm</p>
</body>
</html>`);
}

export interface BackupOverlapItem {
  backupQNum: number;
  type: QuestionTypeKey;
  matchedOfficialQNum: number;
  similarity: number;
  backupPreview: string;
  officialPreview: string;
}

export interface BackupDistinctnessResult {
  passed: boolean;
  totalChecked: number;
  distinctCount: number;
  distinctPercent: number;
  meets70PercentRule: boolean;
  allEssaysDistinct: boolean;
  overlappingQuestions: BackupOverlapItem[];
  overlappingEssays: BackupOverlapItem[];
}

const VI_STOP_WORDS = new Set([
  "câu", "hỏi", "hãy", "em", "cho", "biết", "sau", "đây", "nào", "là", "của",
  "và", "các", "trong", "một", "những", "được", "với", "khi", "để", "có",
  "không", "phương", "án", "đáp", "chọn", "đúng", "sai", "vào", "từ", "đến",
  "theo", "trên", "dưới", "như", "về", "tại", "bằng", "nếu", "thì", "hoặc",
  "hay", "còn", "nhưng", "mà", "đã", "đang", "sẽ", "rất", "hơn", "nhất",
  "này", "đó", "kia", "gì", "sao", "nhiều", "ít", "cột", "lệnh", "bài",
  "điểm", "nb", "th", "vd", "vdc", "mệnh", "đề", "ghép", "nối", "tương",
  "ứng", "trả", "lời", "viết", "chương", "trình", "scratch", "phần", "dạng",
  "thực", "hiện", "sử", "dụng", "dùng", "giá", "trị", "kết", "quả",
]);

function normalizeTextToContentTokens(raw: string): string[] {
  const cleaned = (raw || "")
    .toLowerCase()
    .replace(/\[\/?scratch\]/gi, " ")
    .replace(/\b(?:câu|bài)\s*\d+\b/gi, " ")
    .replace(/\(\s*(?:nb|th|vd|vdc)[^)]*\)/gi, " ")
    .replace(/\(\s*\d+(?:[.,]\d+)?\s*(?:điểm|đ)\s*\)/gi, " ")
    .replace(/[^a-zà-ỹ0-9\s]/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return [];
  return cleaned
    .split(" ")
    .filter((w) => w.length >= 2 && !VI_STOP_WORDS.has(w));
}

function computeTextSimilarityScore(textA: string, textB: string): number {
  const tokensA = normalizeTextToContentTokens(textA);
  const tokensB = normalizeTextToContentTokens(textB);
  if (tokensA.length === 0 || tokensB.length === 0) return 0;

  const setA = new Set(tokensA);
  const setB = new Set(tokensB);
  let intersectWords = 0;
  for (const w of setA) {
    if (setB.has(w)) intersectWords++;
  }
  const unionWords = setA.size + setB.size - intersectWords;
  const jaccard = unionWords > 0 ? intersectWords / unionWords : 0;

  // Word bigram Dice coefficient catches copied sentences/phrases even when reordered
  const bigramsA = new Set<string>();
  for (let i = 0; i + 1 < tokensA.length; i++) {
    bigramsA.add(`${tokensA[i]} ${tokensA[i + 1]}`);
  }
  const bigramsB = new Set<string>();
  for (let i = 0; i + 1 < tokensB.length; i++) {
    bigramsB.add(`${tokensB[i]} ${tokensB[i + 1]}`);
  }
  let intersectBi = 0;
  for (const bg of bigramsA) {
    if (bigramsB.has(bg)) intersectBi++;
  }
  const diceBigram =
    bigramsA.size + bigramsB.size > 0
      ? (2 * intersectBi) / (bigramsA.size + bigramsB.size)
      : 0;

  // Overlap coefficient (catches when one question is a shortened copy of another)
  const minSetSize = Math.min(setA.size, setB.size);
  const overlapCoeff = minSetSize >= 5 ? intersectWords / minSetSize : jaccard;

  return Math.max(
    jaccard,
    diceBigram,
    0.5 * jaccard + 0.5 * overlapCoeff
  );
}

/**
 * Validates that a generated Backup Exam is genuinely distinct from the Official Exam:
 * 1. At least 70% of all questions must be distinct (not copied, paraphrased, or merely reordered).
 * 2. 100% of Essay questions must be completely distinct from every Official Essay question.
 */
export function validateBackupExamDistinctness(
  parsed: StructuredExamJson | null | undefined,
  blueprint: ExamRenderBlueprint,
  officialExamHtml: string
): BackupDistinctnessResult {
  if (!parsed || !officialExamHtml?.trim()) {
    return {
      passed: true,
      totalChecked: 0,
      distinctCount: 0,
      distinctPercent: 100,
      meets70PercentRule: true,
      allEssaysDistinct: true,
      overlappingQuestions: [],
      overlappingEssays: [],
    };
  }

  const official = extractOfficialQuestionsStructured(officialExamHtml);
  if (official.allQuestions.length === 0) {
    return {
      passed: true,
      totalChecked: 0,
      distinctCount: 0,
      distinctPercent: 100,
      meets70PercentRule: true,
      allEssaysDistinct: true,
      overlappingQuestions: [],
      overlappingEssays: [],
    };
  }

  const officialEssays =
    official.essayQuestions.length > 0
      ? official.essayQuestions
      : official.allQuestions;

  const overlappingQuestions: BackupOverlapItem[] = [];
  const overlappingEssays: BackupOverlapItem[] = [];
  let totalChecked = 0;

  const checkAgainstOfficial = (
    backupQNum: number,
    type: QuestionTypeKey,
    backupFullText: string,
    backupStemOnly?: string
  ) => {
    totalChecked++;
    const threshold = type === "essay" ? 0.3 : type === "type1" ? 0.45 : 0.42;
    const pool = type === "essay" ? officialEssays : official.allQuestions;

    let bestSim = 0;
    let bestMatch = pool[0];

    for (const off of pool) {
      const simFull = computeTextSimilarityScore(backupFullText, off.fullText);
      const simStem =
        backupStemOnly && backupStemOnly.length >= 15
          ? computeTextSimilarityScore(backupStemOnly, off.fullText)
          : 0;
      const sim = Math.max(simFull, simStem);
      if (sim > bestSim) {
        bestSim = sim;
        bestMatch = off;
      }
    }

    if (bestMatch && bestSim >= threshold) {
      const item: BackupOverlapItem = {
        backupQNum,
        type,
        matchedOfficialQNum: bestMatch.qNum,
        similarity: Math.round(bestSim * 100) / 100,
        backupPreview: backupFullText.replace(/\s+/g, " ").slice(0, 140),
        officialPreview: bestMatch.fullText.replace(/\s+/g, " ").slice(0, 140),
      };
      overlappingQuestions.push(item);
      if (type === "essay") {
        overlappingEssays.push(item);
      }
    }
  };

  for (const typeInfo of blueprint.activeTypes) {
    const slots = blueprint.slotsByType.get(typeInfo.key) || [];
    if (typeInfo.key === "type1") {
      const items = Array.isArray(parsed.mcqQuestions) ? parsed.mcqQuestions : [];
      slots.forEach((slot, idx) => {
        const q = items[idx];
        if (!q) return;
        const full = [
          q.stem,
          q.scratchCode || "",
          q.optionA,
          q.optionB,
          q.optionC,
          q.optionD,
        ].join(" ");
        checkAgainstOfficial(
          slot.num,
          "type1",
          full,
          `${q.stem || ""} ${q.scratchCode || ""}`.trim()
        );
      });
    } else if (typeInfo.key === "type2") {
      const items = Array.isArray(parsed.trueFalseQuestions)
        ? parsed.trueFalseQuestions
        : [];
      slots.forEach((slot, idx) => {
        const q = items[idx];
        if (!q) return;
        const full = [
          q.stem,
          q.scratchCode || "",
          ...(Array.isArray(q.statements) ? q.statements.map((s) => s.text) : []),
        ].join(" ");
        checkAgainstOfficial(slot.num, "type2", full);
      });
    } else if (typeInfo.key === "type3") {
      const items = Array.isArray(parsed.matchingQuestions)
        ? parsed.matchingQuestions
        : [];
      slots.forEach((slot, idx) => {
        const q = items[idx];
        if (!q) return;
        const full = [
          q.stem,
          ...(Array.isArray(q.columnA) ? q.columnA.map((c) => c.text) : []),
          ...(Array.isArray(q.columnB) ? q.columnB.map((c) => c.text) : []),
        ].join(" ");
        checkAgainstOfficial(slot.num, "type3", full);
      });
    } else if (typeInfo.key === "type4") {
      const items = Array.isArray(parsed.fillBlankQuestions)
        ? parsed.fillBlankQuestions
        : [];
      slots.forEach((slot, idx) => {
        const q = items[idx];
        if (!q) return;
        checkAgainstOfficial(
          slot.num,
          "type4",
          `${q.stem || ""} ${q.scratchCode || ""} ${q.answer || ""}`
        );
      });
    } else if (typeInfo.key === "essay") {
      const items = Array.isArray(parsed.essayQuestions)
        ? parsed.essayQuestions
        : [];
      slots.forEach((slot, idx) => {
        const q = items[idx];
        if (!q) return;
        checkAgainstOfficial(
          slot.num,
          "essay",
          `${q.stem || ""} ${q.scratchCode || ""}`.trim()
        );
      });
    }
  }

  const distinctCount = Math.max(0, totalChecked - overlappingQuestions.length);
  const distinctPercent =
    totalChecked > 0 ? Math.round((distinctCount / totalChecked) * 100) : 100;
  const meets70PercentRule = distinctPercent >= 70;
  const allEssaysDistinct = overlappingEssays.length === 0;

  return {
    passed: meets70PercentRule && allEssaysDistinct,
    totalChecked,
    distinctCount,
    distinctPercent,
    meets70PercentRule,
    allEssaysDistinct,
    overlappingQuestions,
    overlappingEssays,
  };
}

