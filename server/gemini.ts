import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
import { SYSTEM_INSTRUCTION } from "../constants.ts";
import { INFORMATICS_SPECS_REFERENCE } from "../services/informaticsSpecs.ts";
import {
  extractSpecsManifest,
  postProcessExamHtml,
  reconcileMatrixHtml,
  reconcileSpecsHtml,
} from "./matrixSync.ts";
import type { InputData, QuestionBankItem } from "../types.ts";
import {
  getActiveQuestionTypes,
  getMatrixColWidths,
  getSpecsColWidths,
  LEVEL_ORDER,
  type ActiveQuestionTypeInfo,
  type QuestionTypeKey,
} from "../utils/questionTypeUtils.ts";

export type AIModeId = "smart-auto" | "pro-priority" | "flash-economy";
export type AITaskType = "matrix" | "specs" | "exam" | "extract";
export type ThinkingStrategy = "none" | "low" | "medium" | "high";

const FLASH_FAST_CHAIN = [
  "gemini-2.5-flash",
  "gemini-4-hydrogen",
  "gemini-3.1-flash-lite",
  "gemini-flash-latest",
];

const FLASH_ECONOMY_CHAIN = [
  "gemini-3.1-flash-lite",
  "gemini-2.5-flash",
  "gemini-4-hydrogen",
  "gemini-flash-latest",
];

const PRO_PRIMARY_CHAIN = [
  "gemini-2.5-pro",
  "gemini-3.1-pro-preview",
  "gemini-4-neon",
];

let cachedAi: GoogleGenAI | null = null;

function getAI(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    const err = new Error(
      "Chưa cấu hình GEMINI_API_KEY trên máy chủ. Trên AI Studio: kiểm tra Settings > Secrets; trên Vercel: thêm biến môi trường GEMINI_API_KEY trong Project Settings > Environment Variables rồi Redeploy."
    ) as Error & { statusCode?: number };
    err.statusCode = 500;
    throw err;
  }
  if (!cachedAi) {
    cachedAi = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return cachedAi;
}

function normalizeAIMode(requested?: unknown): AIModeId {
  if (
    requested === "smart-auto" ||
    requested === "pro-priority" ||
    requested === "flash-economy"
  ) {
    return requested;
  }
  if (typeof requested === "string") {
    if (/pro|neon/i.test(requested)) return "pro-priority";
    if (/flash-lite|economy/i.test(requested)) return "flash-economy";
  }
  return "smart-auto";
}

function getCandidateModelsForTask(
  requestedMode: unknown,
  task: AITaskType
): { candidates: string[]; thinkingStrategy: ThinkingStrategy } {
  const mode = normalizeAIMode(requestedMode);

  if (mode === "pro-priority") {
    if (task === "extract") {
      return {
        candidates: [...FLASH_FAST_CHAIN],
        thinkingStrategy: "none",
      };
    }
    return {
      candidates: Array.from(
        new Set([...PRO_PRIMARY_CHAIN, ...FLASH_FAST_CHAIN])
      ),
      thinkingStrategy: task === "exam" ? "medium" : "low",
    };
  }

  if (mode === "flash-economy") {
    return {
      candidates:
        task === "exam" ? [...FLASH_FAST_CHAIN] : [...FLASH_ECONOMY_CHAIN],
      thinkingStrategy: task === "exam" ? "low" : "none",
    };
  }

  // smart-auto (default): Flash-first with adaptive thinking to ensure speed and avoid 504 timeouts
  if (task === "exam") {
    return {
      candidates: [...FLASH_FAST_CHAIN],
      thinkingStrategy: "medium",
    };
  }
  if (task === "matrix" || task === "specs") {
    return {
      candidates: [...FLASH_FAST_CHAIN],
      thinkingStrategy: "low",
    };
  }
  return {
    candidates: [...FLASH_FAST_CHAIN],
    thinkingStrategy: "none",
  };
}

function isApiKeyInvalidError(err: any): boolean {
  const msg = String(err?.message || "");
  return (
    msg.includes("API_KEY_INVALID") ||
    msg.includes("PERMISSION_DENIED") ||
    err?.status === 401
  );
}

function isTimeoutError(err: any): boolean {
  const msg = String(err?.message || "").toLowerCase();
  const status = err?.status || err?.statusCode;
  return (
    err?.name === "AbortError" ||
    status === 408 ||
    status === 504 ||
    msg.includes("timed out") ||
    msg.includes("timeout") ||
    msg.includes("aborted") ||
    msg.includes("etimedout")
  );
}

function isFallbackableError(err: any): boolean {
  if (isApiKeyInvalidError(err)) return false;
  if (isTimeoutError(err)) return true;
  const status = err?.status || err?.statusCode;
  const msg = String(err?.message || "");
  return (
    status === 429 ||
    status === 404 ||
    status === 503 ||
    status === 500 ||
    status === 400 ||
    msg.includes("RESOURCE_EXHAUSTED") ||
    msg.includes("NOT_FOUND") ||
    msg.includes("UNAVAILABLE") ||
    msg.includes("overloaded") ||
    msg.includes("quota") ||
    msg.includes("limit: 0")
  );
}

function isZeroQuotaLimitError(err: any): boolean {
  const msg = String(err?.message || "");
  return msg.includes("limit: 0") || msg.includes("free_tier");
}

function isThinkingConfigError(err: any): boolean {
  const status = err?.status || err?.statusCode;
  const msg = String(err?.message || "").toLowerCase();
  return (
    status === 400 &&
    (msg.includes("thinking") ||
      msg.includes("thinking_level") ||
      msg.includes("thinking_budget"))
  );
}

function buildConfigForModel(
  model: string,
  baseConfig?: Record<string, any>,
  thinkingStrategy: ThinkingStrategy = "low",
  stripThinking = false,
  abortSignal?: AbortSignal
): Record<string, any> | undefined {
  const cfg: Record<string, any> = baseConfig ? { ...baseConfig } : {};

  if (model.startsWith("gemini-4-")) {
    delete cfg.temperature;
    delete cfg.topP;
    delete cfg.topK;
    delete cfg.candidateCount;
  }

  if (stripThinking) {
    delete cfg.thinkingConfig;
  } else if (model === "gemini-3.1-flash-lite") {
    const levelMap: Record<ThinkingStrategy, ThinkingLevel> = {
      none: ThinkingLevel.MINIMAL,
      low: ThinkingLevel.LOW,
      medium: ThinkingLevel.MEDIUM,
      high: ThinkingLevel.HIGH,
    };
    cfg.thinkingConfig = { thinkingLevel: levelMap[thinkingStrategy] };
  } else if (model.startsWith("gemini-4-") || model.startsWith("gemini-3.")) {
    // Gemini 4 models do not support ThinkingLevel.MINIMAL (400 error); use LOW as fastest floor.
    const levelMap: Record<ThinkingStrategy, ThinkingLevel> = {
      none: ThinkingLevel.LOW,
      low: ThinkingLevel.LOW,
      medium: ThinkingLevel.MEDIUM,
      high: ThinkingLevel.HIGH,
    };
    cfg.thinkingConfig = { thinkingLevel: levelMap[thinkingStrategy] };
  } else if (model === "gemini-2.5-pro") {
    // gemini-2.5-pro cannot disable thinking (minimum budget is 128); keep bounded to avoid 60s timeouts.
    const budgetMap: Record<ThinkingStrategy, number> = {
      none: 512,
      low: 512,
      medium: 2048,
      high: 4096,
    };
    cfg.thinkingConfig = { thinkingBudget: budgetMap[thinkingStrategy] };
  } else if (model.startsWith("gemini-2.5-")) {
    // Explicitly bound thinkingBudget so 2.5-flash does not spend 30-50s on dynamic thinking.
    const budgetMap: Record<ThinkingStrategy, number> = {
      none: 0,
      low: 512,
      medium: 1536,
      high: 4096,
    };
    cfg.thinkingConfig = { thinkingBudget: budgetMap[thinkingStrategy] };
  }

  if (abortSignal) {
    cfg.abortSignal = abortSignal;
  }

  return Object.keys(cfg).length > 0 ? cfg : undefined;
}

async function withRetry<T>(
  fn: () => Promise<T>,
  deadline: number,
  maxRetries = 1
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err: any) {
      lastError = err;
      const status = err?.status || err?.statusCode;
      if (
        isZeroQuotaLimitError(err) ||
        isApiKeyInvalidError(err) ||
        isTimeoutError(err) ||
        status === 400 ||
        status === 403 ||
        status === 404
      ) {
        throw err;
      }
      const isRetryable = status === 429 || status === 503 || status === 500;
      const delayMs = 700 * Math.pow(2, attempt);
      if (
        !isRetryable ||
        attempt === maxRetries ||
        deadline - Date.now() <= delayMs + 8000
      ) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}

async function generateContentWithFallback(
  requestedMode: unknown,
  task: AITaskType,
  contents: any,
  config?: Record<string, any>
) {
  const { candidates, thinkingStrategy } = getCandidateModelsForTask(
    requestedMode,
    task
  );

  const isVercel = Boolean(process.env.VERCEL);
  const totalBudgetMs = isVercel ? 52_000 : 95_000;
  const deadline = Date.now() + totalBudgetMs;

  let lastError: unknown;
  for (let i = 0; i < candidates.length; i++) {
    const model = candidates[i];
    const hasNext = i < candidates.length - 1;
    const remainingMs = deadline - Date.now();
    if (remainingMs <= 3_000) {
      break;
    }

    const isProModel = /pro|neon/i.test(model);
    let attemptTimeoutMs = remainingMs;
    if (hasNext) {
      if (isProModel) {
        attemptTimeoutMs = Math.min(
          isVercel ? 20_000 : 35_000,
          Math.max(8_000, remainingMs - 18_000)
        );
      } else {
        attemptTimeoutMs = Math.min(
          isVercel ? 26_000 : 45_000,
          Math.max(10_000, remainingMs - 12_000)
        );
      }
    }

    const runAttempt = async (stripThinking: boolean) => {
      const controller = new AbortController();
      const timeoutError = Object.assign(
        new Error(`Model "${model}" timed out after ${attemptTimeoutMs}ms`),
        { statusCode: 504 }
      );
      const timer = setTimeout(
        () => controller.abort(timeoutError),
        attemptTimeoutMs
      );
      try {
        const sanitizedConfig = buildConfigForModel(
          model,
          config,
          thinkingStrategy,
          stripThinking,
          controller.signal
        );
        const callFn = () =>
          getAI().models.generateContent({
            model,
            contents,
            ...(sanitizedConfig ? { config: sanitizedConfig } : {}),
          });
        // When fallback models are still available, switch immediately on error without stalling
        return hasNext ? await callFn() : await withRetry(callFn, deadline, 1);
      } catch (err: any) {
        if (controller.signal.aborted && !isTimeoutError(err)) {
          throw timeoutError;
        }
        throw err;
      } finally {
        clearTimeout(timer);
      }
    };

    try {
      return await runAttempt(false);
    } catch (err: any) {
      if (isThinkingConfigError(err)) {
        try {
          return await runAttempt(true);
        } catch (retryErr: any) {
          lastError = retryErr;
          if (hasNext && isFallbackableError(retryErr)) {
            console.warn(
              `[Gemini:${task}] Model "${model}" unavailable (${retryErr?.status || retryErr?.statusCode || "error"}), switching to "${candidates[i + 1]}".`
            );
            continue;
          }
          throw retryErr;
        }
      }

      lastError = err;
      if (hasNext && isFallbackableError(err)) {
        console.warn(
          `[Gemini:${task}] Model "${model}" unavailable (${err?.status || err?.statusCode || (isTimeoutError(err) ? "timeout" : "error")}), switching to "${candidates[i + 1]}".`
        );
        continue;
      }
      throw err;
    }
  }
  throw lastError;
}

export interface UploadedFilePayload {
  name: string;
  type: string;
  base64?: string;
  docxText?: string;
}

function normalizeMimeType(name: string, type: string): string {
  const lower = (name || "").toLowerCase();
  let mimeType = type || "";
  if (lower.endsWith(".pdf")) mimeType = "application/pdf";
  else if (lower.endsWith(".xlsx"))
    mimeType =
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  else if (lower.endsWith(".xls")) mimeType = "application/vnd.ms-excel";
  else if (mimeType.startsWith("image/")) mimeType = "image/jpeg";
  else if (!mimeType || mimeType === "application/octet-stream")
    mimeType = "text/plain";
  return mimeType;
}

export async function serverConvertMatrixFileToHtml(
  file: UploadedFilePayload
): Promise<string> {
  const isDocx =
    file.name.toLowerCase().endsWith(".docx") ||
    file.name.toLowerCase().endsWith(".doc");

  const prompt = `
    Bạn là một chuyên gia chuyển đổi dữ liệu.
    Tài liệu đính kèm là một **MA TRẬN ĐỀ THI** (dạng ảnh, PDF hoặc Word).
    Nhiệm vụ của bạn là:
    1. Đọc nội dung bảng ma trận trong tài liệu.
    2. Chuyển đổi toàn bộ nội dung đó thành một bảng **HTML Table** chuẩn.
    
    YÊU CẦU KỸ THUẬT:
    - Giữ nguyên cấu trúc merge cells (rowspan, colspan) của bản gốc.
    - Font chữ: Times New Roman, size 13pt.
    - Table border: 1px solid black.
    - Output: Chỉ trả về mã HTML của bảng (<table>...</table>) hoặc (<!DOCTYPE html>...), KHÔNG bao gồm markdown \`\`\`.
    - Nếu không đọc được, hãy trả về thông báo lỗi trong thẻ <p>.
  `;

  const parts: any[] = [];
  if (isDocx) {
    parts.push({
      text: `NỘI DUNG MA TRẬN ĐỀ THI TRÍCH XUẤT TỪ FILE WORD:\n\n${file.docxText || ""}`,
    });
  } else {
    if (!file.base64) {
      throw new Error("Thiếu dữ liệu file tải lên.");
    }
    parts.push({
      inlineData: {
        mimeType: file.type || "application/pdf",
        data: file.base64,
      },
    });
  }
  parts.push({ text: prompt });

  const response = await generateContentWithFallback(
    "smart-auto",
    "extract",
    { parts }
  );

  const text = response.text || "";
  if (!text || text.length < 50) {
    throw new Error("Nội dung phản hồi quá ngắn hoặc không đọc được file.");
  }
  return text.replace(/```html/g, "").replace(/```/g, "");
}

export async function serverExtractInfoFromDocuments(
  files: UploadedFilePayload[]
): Promise<{ subject: string; grade: string; chapters: any[] }> {
  const parts: any[] = [];
  const wordContents: string[] = [];

  for (const f of files) {
    const isDocx =
      f.name.toLowerCase().endsWith(".docx") ||
      f.name.toLowerCase().endsWith(".doc");

    if (isDocx) {
      if (f.docxText) {
        wordContents.push(
          `--- NỘI DUNG TÀI LIỆU (${f.name}) ---\n${f.docxText}\n--- HẾT NỘI DUNG TÀI LIỆU (${f.name}) ---`
        );
      }
    } else if (f.base64) {
      parts.push({
        inlineData: {
          mimeType: normalizeMimeType(f.name, f.type),
          data: f.base64,
        },
      });
    }
  }

  const wordContentsText = wordContents.join("\n\n");

  const prompt = `
    Bạn là chuyên gia phân tích chương trình giáo dục và biên soạn tài liệu. Hãy đọc các file đính kèm và thực hiện nhiệm vụ sau:

    ${wordContentsText ? `Dưới đây là nội dung văn bản được trích xuất trực tiếp từ các file tài liệu Word (.docx/.doc) của người dùng:\n${wordContentsText}\n` : ""}

    NHIỆM VỤ: TRÍCH XUẤT CẤU TRÚC (MỤC LỤC)
    - Tìm kiếm thông tin về môn học, khối lớp và danh sách các chương/bài học.
    - Nếu không có file mục lục rõ ràng, hãy tự suy luận từ nội dung tài liệu.
    - Với mỗi bài học, hãy trích xuất hoặc tự soạn thảo "objectives" (Yêu cầu cần đạt) chi tiết cho 3 mức độ: Biết, Hiểu, Vận dụng. KHÔNG ĐƯỢC để trống.
  `;

  parts.push({ text: prompt });

  const response = await generateContentWithFallback(
    "smart-auto",
    "extract",
    { parts },
    {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          subject: {
            type: Type.STRING,
            description: "Tên môn học (ví dụ: Toán, Ngữ văn, Vật lí...)",
          },
          grade: {
            type: Type.STRING,
            description: "Khối lớp (ví dụ: Khối 6, Khối 7, Khối 8, Khối 9...)",
          },
          chapters: {
            type: Type.ARRAY,
            description: "Danh sách các chương hoặc chủ đề lớn",
            items: {
              type: Type.OBJECT,
              properties: {
                id: {
                  type: Type.STRING,
                  description:
                    "Mã định danh chương độc nhất (ví dụ: c1, c2, ...)",
                },
                name: {
                  type: Type.STRING,
                  description: "Tên chương hoặc chủ đề lớn",
                },
                totalPeriods: {
                  type: Type.INTEGER,
                  description: "Tổng số tiết học của cả chương",
                },
                lessons: {
                  type: Type.ARRAY,
                  description: "Danh sách các bài học thuộc chương này",
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      id: {
                        type: Type.STRING,
                        description: "Mã định danh bài học độc nhất",
                      },
                      name: {
                        type: Type.STRING,
                        description: "Tên bài học cụ thể",
                      },
                      periods: {
                        type: Type.INTEGER,
                        description: "Số tiết học của bài học",
                      },
                      objectives: {
                        type: Type.OBJECT,
                        description:
                          "Yêu cầu cần đạt chi tiết cho 3 mức độ (Biết, Hiểu, Vận dụng). Không được để trống.",
                        properties: {
                          biet: {
                            type: Type.STRING,
                            description: "Yêu cầu cần đạt mức độ Nhận biết",
                          },
                          hieu: {
                            type: Type.STRING,
                            description: "Yêu cầu cần đạt mức độ Thông hiểu",
                          },
                          van_dung: {
                            type: Type.STRING,
                            description:
                              "Yêu cầu cần đạt mức độ Vận dụng hoặc Vận dụng cao",
                          },
                        },
                        required: ["biet", "hieu", "van_dung"],
                      },
                    },
                    required: ["id", "name", "periods", "objectives"],
                  },
                },
              },
              required: ["id", "name", "totalPeriods", "lessons"],
            },
          },
        },
        required: ["subject", "grade", "chapters"],
      },
    }
  );

  const text = response.text || "{}";
  let parsed: any = {};

  try {
    parsed = JSON.parse(text);
  } catch {
    const cleaned = text.replace(/```json/g, "").replace(/```/g, "");
    try {
      parsed = JSON.parse(cleaned);
    } catch {
      throw new Error(
        "AI không trả về đúng định dạng JSON. Vui lòng thử file rõ ràng hơn."
      );
    }
  }

  if (
    !parsed.chapters ||
    !Array.isArray(parsed.chapters) ||
    parsed.chapters.length === 0
  ) {
    throw new Error(
      "Không tìm thấy nội dung bài học/chương trong tài liệu. Hãy kiểm tra lại file đầu vào."
    );
  }

  return {
    subject: parsed.subject || "",
    grade: parsed.grade || "",
    chapters: parsed.chapters,
  };
}

export async function serverBatchExtractQuestions(
  files: UploadedFilePayload[]
): Promise<Partial<QuestionBankItem>[]> {
  const parts: any[] = [];
  const wordContents: string[] = [];

  for (const f of files) {
    const isDocx =
      f.name.toLowerCase().endsWith(".docx") ||
      f.name.toLowerCase().endsWith(".doc");
    if (isDocx) {
      if (f.docxText) {
        wordContents.push(
          `--- NỘI DUNG CÂU HỎI TRÍCH XUẤT TỪ FILE WORD (${f.name}) ---\n${f.docxText}\n--- HẾT NỘI DUNG FILE (${f.name}) ---`
        );
      }
    } else if (f.base64) {
      parts.push({
        inlineData: {
          mimeType: normalizeMimeType(f.name, f.type),
          data: f.base64,
        },
      });
    }
  }

  const wordContentsText = wordContents.join("\n\n");

  const prompt = `
    Bạn là chuyên gia số hóa học liệu. Hãy đọc các file đính kèm (có thể là văn bản hoặc hình ảnh chụp từ bản in/giấy) và thực hiện nhiệm vụ sau:

    ${wordContentsText ? `Dưới đây là nội dung văn bản được trích xuất trực tiếp từ các file tài liệu Word (.docx/.doc) của người dùng:\n${wordContentsText}\n` : ""}

    NHIỆM VỤ: TRÍCH XUẤT CẤU TRÚC CÁC CÂU HỎI
    - Nhận diện tất cả các câu hỏi có trong tài liệu.
    - Phân loại từng câu hỏi theo:
      + Dạng (type): type1 (Trắc nghiệm 4 lựa chọn), type2 (Đúng/Sai), type3 (Ghép nối), type4 (Điền khuyết), essay (Tự luận).
      + Mức độ (level): biet (Nhận biết), hieu (Thông hiểu), van_dung (Vận dụng), van_dung_cao (Vận dụng cao).
      + Môn học (subject) và Khối lớp (grade) nếu có thông tin, nếu không hãy để trống.
      + Bài học/Chủ đề (lesson) nếu có thông tin.
    - Trích xuất nội dung câu hỏi (content) và đáp án/hướng dẫn giải (answer) nếu có.
    - Giữ nguyên định dạng HTML cơ bản cho nội dung (ví dụ: công thức, in đậm, xuống dòng).
  `;

  parts.push({ text: prompt });

  const response = await generateContentWithFallback(
    "smart-auto",
    "extract",
    { parts },
    {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.ARRAY,
        description: "Danh sách các câu hỏi trích xuất được",
        items: {
          type: Type.OBJECT,
          properties: {
            subject: {
              type: Type.STRING,
              description: "Môn học nếu có thông tin",
            },
            grade: {
              type: Type.STRING,
              description: "Khối lớp nếu có thông tin",
            },
            lesson: {
              type: Type.STRING,
              description: "Tên bài học/chủ đề liên quan đến câu hỏi",
            },
            type: {
              type: Type.STRING,
              description:
                "Dạng câu hỏi: type1 (Trắc nghiệm 4 lựa chọn), type2 (Đúng/Sai), type3 (Ghép nối), type4 (Điền khuyết), essay (Tự luận)",
            },
            level: {
              type: Type.STRING,
              description:
                "Mức độ nhận thức: biet, hieu, van_dung, van_dung_cao",
            },
            content: {
              type: Type.STRING,
              description:
                "Nội dung câu hỏi đầy đủ (giữ nguyên định dạng HTML cơ bản nếu có)",
            },
            answer: {
              type: Type.STRING,
              description:
                "Đáp án hoặc hướng dẫn giải chi tiết (giữ nguyên định dạng HTML cơ bản nếu có)",
            },
          },
          required: ["type", "level", "content", "answer"],
        },
      },
    }
  );

  const text = response.text || "[]";
  try {
    return JSON.parse(text);
  } catch {
    const cleaned = text.replace(/```json/g, "").replace(/```/g, "");
    return JSON.parse(cleaned);
  }
}

export async function serverGenerateStep1Matrix(
  data: InputData,
  selectedLessonIdsList: string[],
  aiMode?: string
): Promise<string> {
  const selectedLessonIds = new Set(selectedLessonIdsList);
  const selectedChapters: any[] = [];
  let totalSelectedPeriods = 0;

  (data.chapters || []).forEach((chap) => {
    const activeLessons = (chap.lessons || []).filter((l) =>
      selectedLessonIds.has(l.id)
    );
    if (activeLessons.length > 0) {
      selectedChapters.push({
        name: chap.name,
        lessons: activeLessons.map((l) => ({
          name: l.name,
          periods: l.periods,
          objectives: l.objectives,
        })),
      });
      totalSelectedPeriods += activeLessons.reduce(
        (sum, l) => sum + (l.periods || 1),
        0
      );
    }
  });

  const config = data.questionConfig;
  const activeTypes: ActiveQuestionTypeInfo[] = (() => {
    const res = getActiveQuestionTypes(config);
    return res.length > 0
      ? res
      : getActiveQuestionTypes({
          type1: { biet: 1, hieu: 0, van_dung: 0 },
          type2: { biet: 0, hieu: 0, van_dung: 0 },
          type3: { biet: 0, hieu: 0, van_dung: 0 },
          type4: { biet: 0, hieu: 0, van_dung: 0 },
          essay: { biet: 0, hieu: 0, van_dung: 0 },
        });
  })();
  const matrixWidths = getMatrixColWidths(activeTypes.length);
  const slotWidth = matrixWidths[3] || "3.3%";
  const totalQuestionCols = activeTypes.length * 3;
  const hasObjective = activeTypes.some((t) => t.key !== "essay");
  const hasEssay = activeTypes.some((t) => t.key === "essay");

  let essayDetails = "";
  const essayDist = data.essayScoreDistribution;

  if (essayDist && hasEssay) {
    const parts: string[] = [];
    if (essayDist.biet && essayDist.biet.length > 0) {
      parts.push(
        `- Mức Biết (${essayDist.biet.length} câu): ${essayDist.biet.map((s) => s + "đ").join(", ")}`
      );
    }
    if (essayDist.hieu && essayDist.hieu.length > 0) {
      parts.push(
        `- Mức Hiểu (${essayDist.hieu.length} câu): ${essayDist.hieu.map((s) => s + "đ").join(", ")}`
      );
    }
    if (essayDist.van_dung && essayDist.van_dung.length > 0) {
      parts.push(
        `- Mức Vận dụng (${essayDist.van_dung.length} câu): ${essayDist.van_dung.map((s) => s + "đ").join(", ")}`
      );
    }
    if (parts.length > 0) essayDetails = parts.join("\n       ");
  }

  const scoringParts: string[] = [];
  if (hasObjective) {
    const objDesc = activeTypes
      .filter((t) => t.key !== "essay")
      .map((t) => `${t.dangLabel} (${t.shortName}): ${t.pointsPerQuestion}đ/câu`)
      .join("; ");
    scoringParts.push(`1. **PHẦN TRẮC NGHIỆM:** ${objDesc}.`);
  }
  if (hasEssay) {
    const essayType = activeTypes.find((t) => t.key === "essay")!;
    scoringParts.push(
      `2. **PHẦN TỰ LUẬN (${essayType.dangLabel}):**
       - Tổng điểm phần tự luận BẮT BUỘC là 3.0 điểm.
       - **CHI TIẾT ĐIỂM TỰ LUẬN (BẮT BUỘC TUÂN THỦ):**
       ${essayDetails || "Tự phân phối sao cho tổng 3.0 điểm."}`
    );
  }
  const scoringInstructions = `
    **CƠ CHẾ TÍNH ĐIỂM NGHIÊM NGẶT:**
    ${scoringParts.join("\n    ")}
    3. **TỈ LỆ NHẬN THỨC:**
       - Tổng điểm toàn bài là 10.0 điểm. Mức Vận dụng đảm bảo theo đúng tổng điểm câu VD.
  `;

  const colgroupCols = matrixWidths
    .map((w) => `<col style="width:${w};" />`)
    .join("");
  const row2TypeHeaders = activeTypes
    .map(
      (t) =>
        `<th colspan="3" style="padding:3px; border:1px solid #000;">${t.dangLabel}<br>(${t.shortName})</th>`
    )
    .join("\n            ");
  const row3LevelHeaders = activeTypes
    .map(() =>
      LEVEL_ORDER.map(
        (l) =>
          `<th style="padding:2px 1px; border:1px solid #000; width:${slotWidth}; white-space:nowrap;">${l.shortLabel}</th>`
      ).join("")
    )
    .join("\n            ");

  const headerStructure = `
    <colgroup>${colgroupCols}</colgroup>
    <thead>
        <tr style="background-color:#f2f2f2; font-weight:bold; text-align:center;">
            <th rowspan="3" style="padding:3px 2px; border:1px solid #000; width:${matrixWidths[0]}; white-space:nowrap;">TT</th>
            <th rowspan="3" style="padding:3px; border:1px solid #000; width:${matrixWidths[1]};">Chủ đề</th>
            <th rowspan="3" style="padding:3px; border:1px solid #000; width:${matrixWidths[2]};">Nội dung/Đơn vị kiến thức</th>
            <th colspan="${totalQuestionCols}" style="padding:3px; border:1px solid #000;">Mức độ nhận thức</th>
            <th colspan="3" style="padding:3px; border:1px solid #000; white-space:nowrap;">Tổng</th>
            <th rowspan="3" style="padding:3px 2px; border:1px solid #000; width:7.5%; white-space:nowrap;">Tỉ lệ % điểm</th>
        </tr>
        <tr style="background-color:#f2f2f2; font-weight:bold; text-align:center;">
            ${row2TypeHeaders}
            <th rowspan="2" style="padding:3px 1px; border:1px solid #000; width:3.8%; white-space:nowrap;">Biết</th>
            <th rowspan="2" style="padding:3px 1px; border:1px solid #000; width:3.8%; white-space:nowrap;">Hiểu</th>
            <th rowspan="2" style="padding:3px 1px; border:1px solid #000; width:3.8%; white-space:nowrap;">VD</th>
        </tr>
        <tr style="background-color:#f2f2f2; font-weight:bold; text-align:center;">
            ${row3LevelHeaders}
        </tr>
    </thead>
  `;

  const targetCountsLines = activeTypes
    .map(
      (t) =>
        `  - ${t.dangLabel} (${t.shortName}): Biết ${t.biet}, Hiểu ${t.hieu}, VD ${t.van_dung}`
    )
    .join("\n");

  const prompt = `
  Hãy tạo **MA TRẬN ĐỀ THI** (HTML Table) cho môn **${data.subject}**, khối **${data.grade}**.
  
  ${
    data.additionalNotes
      ? `**GHI CHÚ BỔ SUNG TỪ NGƯỜI DÙNG (RÀNG BUỘC BẮT BUỘC):**
  "${data.additionalNotes}"
  
  **QUY TẮC THIẾT KẾ MA TRẬN PHẢI TUÂN THỦ:**
  1. ƯU TIÊN TUYỆT ĐỐI các yêu cầu trong Ghi chú bổ sung trên. Bạn phải bám sát các yêu cầu này để phân bổ nội dung và mức độ nhận thức.
  2. NẾU ghi chú yêu cầu tập trung vào một chương/bài cụ thể, hãy dồn số lượng câu hỏi nhiều hơn vào đó.
  3. CHỈ KHI các yêu cầu trong ghi chú không thể thực hiện được (ví dụ: mâu thuẫn logic hoặc thiếu thông tin), bạn mới được phép tự sinh nội dung theo logic sư phạm thông thường.
  4. Đảm bảo tổng điểm và tỷ lệ vẫn cân đối theo các ràng buộc kỹ thuật khác.`
      : ""
  }

  **TÔ MÀU CỘT (QUAN TRỌNG):**
  Để dễ quan sát, hãy tô màu nền cho các cột mức độ nhận thức như sau:
  - Cột **Biết**: Màu xanh dương nhạt (background-color: #e0f2fe)
  - Cột **Hiểu**: Màu xanh lá nhạt (background-color: #f0fdf4)
  - Cột **Vận dụng (VD)**: Màu vàng nhạt (background-color: #fefce8)
  Áp dụng style này vào các thẻ <th> và <td> tương ứng.

  **CẤU HÌNH ĐỀ THI:**
  - Loại đề: ${data.examType}
  - Thời gian: ${data.duration} phút
  - Tổng số tiết trọng tâm: ${totalSelectedPeriods} tiết
  
  **SỐ LƯỢNG CÂU HỎI MỤC TIÊU (CHÍNH XÁC TUYỆT ĐỐI — CHỈ HIỂN THỊ CÁC DẠNG CÓ CÂU HỎI ĐƯỢC LIỆT KÊ DƯỚI ĐÂY, TUYỆT ĐỐI KHÔNG TẠO CỘT CHO DẠNG CÓ 0 CÂU):**
${targetCountsLines}
  
  ${scoringInstructions}

  **DỮ LIỆU ĐẦU VÀO:**
  ${JSON.stringify(selectedChapters, null, 2)}

  **YÊU CẦU OUTPUT:**
  1. Xuất ra một Full HTML Document (<!DOCTYPE html>...). Font Times New Roman 10pt.
  2. **CẤU TRÚC BẢNG BẮT BUỘC (KHỚP CHÍNH XÁC ${matrixWidths.length} CỘT):**
     Sử dụng chính xác cấu trúc Header sau:
     ${headerStructure}
  3. **NỘI DUNG, PHÂN BỔ BÀI HỌC VÀ TỔNG CỘT (QUY TẮC CỰC KỲ NGHIÊM NGẶT):**
     - Merge cells (\`rowspan\`) CHÍNH XÁC cho cột "TT" và "Chủ đề" theo đúng số bài của từng chủ đề (tuyệt đối không tràn \`rowspan\` xuống các hàng Footer).
     - **RÀNG BUỘC PHÂN BỔ BÀI HỌC:** Mọi bài học / đơn vị kiến thức liệt kê trong Ma trận PHẢI có **ít nhất 1 câu hỏi** (tổng điểm hàng > 0%), TUYỆT ĐỐI KHÔNG để bất kỳ hàng bài học nào có \`0 | 0 | 0 | 0%\`.
     - Phân phối ĐÚNG số lượng mã câu hỏi mục tiêu (VD: C1, C2, C13*, C17 (1.5đ)) vào đúng ô mức độ nhận thức (${totalQuestionCols} cột tương ứng với ${activeTypes.length} dạng thức đang chọn). Câu Tự luận (có điểm trong ngoặc) PHẢI nằm đúng trong 3 cột của dạng Tự luận, tuyệt đối không lệch cột.
     - **Tính toán 3 cột Tổng (Biết, Hiểu, VD):** Đối với mỗi hàng, tính tổng số lượng câu hỏi thuộc mức Biết, Hiểu, VD xuất hiện trên toàn bộ các câu của hàng đó.
     - **Tính toán cột "Tỉ lệ % điểm":** Tính tổng điểm của hàng đó rồi đổi thành % trên tổng 10 điểm (ví dụ 1.5đ -> "15%"). Mỗi hàng bài học phải có đủ ${matrixWidths.length} cột (tính cả các ô gộp \`rowspan\`) với đường viền \`border:1px solid #000000\`.
  4. **FOOTER (TỔNG KẾT) - BẮT BUỘC:**
     - Hàng 1: Tổng số câu (ô đầu \`colspan="3"\`, theo từng cột và tổng 3 cột Biết, Hiểu, VD, và Tổng toàn bài)
     - Hàng 2: Tổng điểm (ô đầu \`colspan="3"\`, từng dạng \`colspan="3"\`, tổng Biết/Hiểu/VD, và 10.0)
     - Hàng 3: Tỉ lệ % (ô đầu \`colspan="3"\`, từng dạng \`colspan="3"\`, Biết%/Hiểu%/VD%, và 100%)
  5. KHÔNG trả về markdown fences. Bắt buộc dùng thẻ <table border="1" cellspacing="0" cellpadding="0" style="border-collapse:collapse; width:100%; table-layout:fixed; font-family:'Times New Roman', serif; font-size:9.5pt;">.
  `;

  const response = await generateContentWithFallback(
    aiMode,
    "matrix",
    prompt,
    {
      systemInstruction: SYSTEM_INSTRUCTION,
      temperature: 0.2,
    }
  );
  const text = (response.text || "Lỗi tạo ma trận.")
    .replace(/```html/g, "")
    .replace(/```/g, "")
    .trim();
  return reconcileMatrixHtml(text, data, selectedLessonIdsList);
}

export async function serverGenerateStep2Specs(
  matrixContent: string,
  data: InputData,
  selectedLessonIdsList: string[],
  aiMode?: string
): Promise<string> {
  const selectedLessonIds = new Set(selectedLessonIdsList);
  const objectivesMap: string[] = [];
  (data.chapters || []).forEach((c) =>
    (c.lessons || []).forEach((l) => {
      if (selectedLessonIds.has(l.id)) {
        objectivesMap.push(
          `- Bài "${l.name}": \n   + Biết: ${l.objectives?.biet || "..."}\n   + Hiểu: ${l.objectives?.hieu || "..."}\n   + Vận dụng: ${l.objectives?.van_dung || "..."}`
        );
      }
    })
  );

  const activeTypes: ActiveQuestionTypeInfo[] = (() => {
    const res = getActiveQuestionTypes(data.questionConfig);
    return res.length > 0
      ? res
      : getActiveQuestionTypes({
          type1: { biet: 1, hieu: 0, van_dung: 0 },
          type2: { biet: 0, hieu: 0, van_dung: 0 },
          type3: { biet: 0, hieu: 0, van_dung: 0 },
          type4: { biet: 0, hieu: 0, van_dung: 0 },
          essay: { biet: 0, hieu: 0, van_dung: 0 },
        });
  })();
  const specsWidths = getSpecsColWidths(activeTypes.length);
  const slotWidth = specsWidths[4] || "2.9%";
  const totalQuestionCols = activeTypes.length * 3;
  const activeDangList = activeTypes.map((t) => t.dangLabel).join(", ");

  const specsColgroup = specsWidths
    .map((w) => `<col style="width:${w};" />`)
    .join("");
  const specsRow2Headers = activeTypes
    .map((t) => `<th colspan="3">${t.dangLabel} (${t.shortName})</th>`)
    .join("\n            ");
  const specsRow3Headers = activeTypes
    .map(() =>
      LEVEL_ORDER.map(
        (l) =>
          `<th style="width:${slotWidth}; white-space:nowrap;">${l.shortLabel}</th>`
      ).join("")
    )
    .join("\n            ");

  const headerStructure = `
    <colgroup>${specsColgroup}</colgroup>
    <thead>
        <tr>
            <th rowspan="3" style="width:${specsWidths[0]}; white-space:nowrap;">TT</th>
            <th rowspan="3" style="width:${specsWidths[1]}">Chủ đề</th>
            <th rowspan="3" style="width:${specsWidths[2]}">Nội dung/Đơn vị kiến thức</th>
            <th rowspan="3" style="width:${specsWidths[3]}">Mức độ kiểm tra, đánh giá</th>
            <th colspan="${totalQuestionCols}">Số câu hỏi theo mức độ nhận thức</th>
        </tr>
        <tr>
            ${specsRow2Headers}
        </tr>
        <tr>
            ${specsRow3Headers}
        </tr>
    </thead>
  `;

  const subjectStr = data.subject || "";

  const prompt = `
  Hãy tạo **BẢNG ĐẶC TẢ CHI TIẾT** (Full HTML Document).
  
  ${
    data.additionalNotes
      ? `**GHI CHÚ BỔ SUNG TỪ NGƯỜI DÙNG (YÊU CẦU ƯU TIÊN):**
  "${data.additionalNotes}"
  -> Hãy đảm bảo các mô tả trong Bảng đặc tả phản ánh đúng các yêu cầu bổ sung này.`
      : ""
  }

  **TÔ MÀU CỘT (QUAN TRỌNG):**
  Để dễ quan sát, hãy tô màu nền cho các cột mức độ nhận thức như sau:
  - Cột **Biết**: Màu xanh dương nhạt (background-color: #e0f2fe)
  - Cột **Hiểu**: Màu xanh lá nhạt (background-color: #f0fdf4)
  - Cột **Vận dụng (VD)**: Màu vàng nhạt (background-color: #fefce8)
  Áp dụng style này vào các thẻ <th> và <td> tương ứng.

  **DỮ LIỆU ĐẦU VÀO:**
  1. THÔNG TIN CHUNG: Môn ${subjectStr}, Khối ${data.grade}.
  2. MA TRẬN ĐỀ THI:
  ${matrixContent}
  
  3. YÊU CẦU CẦN ĐẠT (Objectives):
  ${objectivesMap.join("\n")}

  ${
    subjectStr.toLowerCase().includes("tin học")
      ? `
  **TÀI LIỆU THAM KHẢO ĐẶC TẢ MÔN TIN HỌC:**
  ${INFORMATICS_SPECS_REFERENCE}
  `
      : ""
  }

  **YÊU CẦU OUTPUT QUAN TRỌNG:**
  1. Xuất ra Full HTML Document (<!DOCTYPE html>...). Font Times New Roman 10pt.
  2. **CẤU TRÚC BẢNG BẮT BUỘC (CHỈ GỒM ${activeTypes.length} DẠNG THỨC ĐANG CHỌN — TỔNG ${specsWidths.length} CỘT, TUYỆT ĐỐI KHÔNG THÊM CỘT DẠNG 0 CÂU):**
     Sử dụng chính xác cấu trúc Header sau:
     ${headerStructure}
  3. **NỘI DUNG CỘT "Mức độ kiểm tra, đánh giá":**
     - PHẢI điền nội dung chi tiết cho từng mức độ: **Biết**, **Hiểu**, **Vận dụng**.
     - ${subjectStr.toLowerCase().includes("tin học") ? 'ƯU TIÊN sử dụng nội dung từ "TÀI LIỆU THAM KHẢO ĐẶC TẢ MÔN TIN HỌC" ở trên nếu bài học tương ứng có trong tài liệu.' : "Dựa vào kiến thức chuyên môn của môn học để soạn thảo nội dung chi tiết."}
     - Nếu dữ liệu đầu vào (Yêu cầu cần đạt) bị thiếu hoặc chỉ có dấu "...", bạn CÓ TRÁCH NHIỆM tự soạn thảo nội dung Yêu cầu cần đạt chuẩn kiến thức kỹ năng cho bài học đó dựa trên tên bài, môn học và khối lớp.
     - TUYỆT ĐỐI KHÔNG ĐƯỢC để trống hoặc chỉ ghi dấu ba chấm "...".
     - Định dạng: 
       <strong>Biết:</strong> [Nội dung chi tiết]<br/>
       <strong>Hiểu:</strong> [Nội dung chi tiết]<br/>
       <strong>Vận dụng:</strong> [Nội dung chi tiết]
  4. **CÁC CỘT ${activeDangList}:**
     - Điền CHÍNH XÁC mã câu hỏi (C1, C2, C13*, C17 (1.5đ)...) lấy đúng từng hàng và đúng từng dạng thức từ Ma trận sang. Giữ đúng số hàng bài học 1:1 với Ma trận và \`rowspan\` chính xác cho cột TT và Chủ đề (không tràn xuống Footer).
  5. **FOOTER (TỔNG KẾT) - KÍN KHUNG:**
     - Hiển thị đầy đủ 3 hàng footer: Tổng số câu, Tổng điểm, Tỉ lệ % (100%).
     - Ở cả 3 hàng footer, ô bên trái BẮT BUỘC dùng \`<td colspan="4" style="border:1px solid #000000; text-align:right; font-weight:bold;">\` (gộp đủ 4 cột TT, Chủ đề, Nội dung, Mức độ kiểm tra đánh giá) để bảng kín khung hình chữ nhật.
  6. KHÔNG trả về markdown fences. Bắt buộc dùng thẻ <table border="1" cellspacing="0" cellpadding="0" style="border-collapse:collapse; width:100%; table-layout:fixed; font-family:'Times New Roman', serif; font-size:9.5pt;">.
  `;

  const response = await generateContentWithFallback(
    aiMode,
    "specs",
    prompt,
    {
      systemInstruction: SYSTEM_INSTRUCTION,
      temperature: 0.2,
    }
  );
  const text = (response.text || "Lỗi tạo đặc tả.")
    .replace(/```html/g, "")
    .replace(/```/g, "")
    .trim();
  return reconcileSpecsHtml(text, matrixContent, data);
}

export async function serverGenerateStep3Exam(
  specsContent: string,
  data: InputData,
  aiModeOrModel?: string
): Promise<string> {
  const questionConfig = data.questionConfig;

  const subjectStr = data.subject || "";
  const subjectLower = subjectStr.toLowerCase();
  const isIT =
    subjectLower.includes("tin") ||
    subjectLower.includes("informatics") ||
    subjectLower.includes("công nghệ") ||
    subjectLower.includes("computer");

  const scratchInstruction = isIT
    ? `**YÊU CẦU VỀ KHỐI LỆNH SCRATCH CHUẨN SCRATCHBLOCKS 3.0 (BẮT BUỘC TUÂN THỦ TUYỆT ĐỐI):**
       1. **CHỦ ĐỀ:** Nếu câu hỏi thuộc chủ đề "Giải quyết vấn đề với sự trợ giúp của máy tính", **BẮT BUỘC CHỈ ĐƯỢC PHÉP** sử dụng ngôn ngữ lập trình **SCRATCH**. Tuyệt đối **KHÔNG** dùng Python, Pascal, hay C++.

       2. **CẤM TUYỆT ĐỐI TỰ VẼ SVG, TIKZ HOẶC HTML/CSS GIẢ LẬP:**
          - **CẤM AI** tự vẽ thẻ \`<svg>\`, **CẤM** dùng TikZ cho khối lệnh Scratch, **CẤM** tự sinh thẻ HTML/CSS kiểu \`<div class="scratch-canvas">\` hoặc \`<span class="scratch-block">\` hoặc mô tả văn bản giả lập thô.
          - Hệ thống sẽ tự động dùng thư viện \`scratchblocks\` (Scratch 3.0) để render hình khối sắc nét từ thẻ \`[SCRATCH]...[/SCRATCH]\`.

       3. **BẮT BUỘC DÙNG ĐÚNG TỪ KHÓA LỆNH CHUẨN SCRATCH 3.0 (TUYỆT ĐỐI KHÔNG TỰ BỊA TỪ GẦN NGHĨA):**
          - Mọi đoạn khối lệnh Scratch (kể cả trong câu dẫn, đáp án **A, B, C, D**, bảng Đúng/Sai, hay Hướng dẫn chấm) **BẮT BUỘC** đặt trong \`[SCRATCH]...[/SCRATCH]\`, mỗi lệnh một dòng thuần túy (KHÔNG chèn \`<p>\`, \`<div>\`, \`<span>\` vào bên trong \`[SCRATCH]...[/SCRATCH]\`).
          - **Sự kiện (màu vàng):** \`khi bấm vào @greenFlag\`, \`khi bấm phím [trắng v]\`, \`khi bấm vào nhân vật này\`, \`khi nhận [tin1 v]\`, \`phát tin [tin1 v]\`, \`phát tin [tin1 v] và đợi\`.
          - **Biến số & Danh sách (màu cam):**
            + Biến số: \`đặt [tên_biến v] thành (giá_trị)\`, \`thay đổi [tên_biến v] một lượng (giá_trị)\` (**KHÔNG** viết "tăng biến...", "gán biến..."), \`hiện biến số [tên_biến v]\`, \`ẩn biến số [tên_biến v]\`.
            + Danh sách: \`thêm phần tử (giá_trị) vào trong [danh_sách v]\`, \`xóa phần tử thứ (1) của [danh_sách v]\`, \`Xóa hết tất cả trong liệt kê [danh_sách v]\`, \`thêm phần tử (giá_trị) tại vị trí (1) của [danh_sách v]\`, \`thay thế phần tử thứ (1) của danh sách [danh_sách v] bằng (giá_trị)\`, \`(phần tử thứ (1) của [danh_sách v])\`, \`(kích thước của [danh_sách v])\`, \`<[danh_sách v] chứa phần tử (giá_trị)?>\`.
          - **Điều khiển (màu vàng cam):** \`lặp lại (số_lần)\`, \`liên tục\`, \`nếu <điều_kiện> thì\`, \`nếu <điều_kiện> thì ... không thì\`, \`lặp lại cho đến khi <điều_kiện>\`, \`đợi đến khi <điều_kiện>\`, \`đợi (1) giây\`, \`dừng lại [tất cả v]\`. Mọi khối bao quanh (C-block) **PHẢI** đóng bằng từ khóa \`hết\` (hoặc \`end\`) trên một dòng riêng.
          - **Phép toán (màu xanh lá):** \`(() + ())\`, \`(() - ())\`, \`(() * ())\`, \`(() / ())\`, \`(() chia lấy dư ())\`, \`(lấy ngẫu nhiên từ (1) đến (10))\`, \`<() = ()>\`, \`<() > ()>\`, \`<() < ()>\`, \`<<> và <>>\`, \`<<> hoặc <>>\`, \`<không phải <>>\`, \`(kết hợp [chuỗi 1] [chuỗi 2])\`, \`(ký tự thứ (1) của chuỗi [chuỗi])\`, \`(độ dài của [chuỗi])\`, \`(làm tròn (x))\`.
          - **Chuyển động, Hiển thị & Cảm biến:** \`di chuyển (10) bước\`, \`xoay @turnRight (15) độ\`, \`xoay @turnLeft (15) độ\`, \`đi tới điểm x: (0) y: (0)\`, \`bật lại nếu chạm cạnh\`, \`nói [nội_dung] trong (2) giây\`, \`nói [nội_dung]\`, \`hỏi [câu_hỏi] và đợi\`, \`(trả lời)\`, \`<đang chạm [cạnh v] ?>\`, \`<phím [trắng v] được bấm?>\`.

       4. **QUY TẮC LỒNG GHÉP BIỂU THỨC PHỨC TẠP & VÍ DỤ MẪU CHUẨN:**
          - Dùng đầy đủ \`(...)\` cho giá trị số/chuỗi/biến, \`<...>\` cho biểu thức logic đúng/sai, \`[... v]\` cho menu thả xuống.
          [SCRATCH]
          khi bấm vào @greenFlag
          hỏi [Nhập số lượng:] và đợi
          đặt [SL v] thành (trả lời)
          nếu <(SL) > (10)> thì
            đặt [Thành tiền v] thành ((SL) * (15000))
          không thì
            đặt [Thành tiền v] thành ((SL) * (18000))
          hết
          nói (kết hợp [Tổng tiền là: ] (Thành tiền))
          [/SCRATCH]

          Ví dụ khi khối lệnh nằm ngay trong đáp án A, B, C, D:
          \`<p><b>A.</b> [SCRATCH]\nđi tới điểm x: (0) y: (0)\n[/SCRATCH]</p>\`
      `
    : "";

  const activeTypes = getActiveQuestionTypes(questionConfig);
  const activeByKey = new Map<QuestionTypeKey, ActiveQuestionTypeInfo>();
  activeTypes.forEach((t) => activeByKey.set(t.key, t));

  const allEssayScores = [
    ...(data.essayScoreDistribution?.biet || []),
    ...(data.essayScoreDistribution?.hieu || []),
    ...(data.essayScoreDistribution?.van_dung || []),
  ];
  const essayScoreText =
    allEssayScores.length > 0
      ? `Chi tiết điểm từng câu tự luận: ${allEssayScores.map((s) => s + "đ").join(", ")}.`
      : "";

  let structureInstructions =
    "**CẤU TRÚC ĐỀ THI (CHỈ BAO GỒM CÁC PHẦN CÓ CÂU HỎI — ĐÁNH SỐ LA MÃ LIÊN TỤC, KHÔNG TẠO TIÊU ĐỀ TRỐNG):**\n";
  activeTypes.forEach((t) => {
    const scoreDesc =
      t.key === "essay"
        ? `Tổng 3.0 điểm${essayScoreText ? ` (${essayScoreText})` : ""}`
        : `${t.pointsPerQuestion}đ/câu`;
    structureInstructions += `- ${t.phanLabel} (${t.fullName}): ${t.total} câu (${scoreDesc}).\n`;
  });

  const countCheckLines = activeTypes
    .map((t) => {
      if (t.key === "essay") {
        return `  - ${t.phanLabel} (${t.shortName}) phải có ĐÚNG ${t.total} câu. Tổng điểm: 3.0 điểm. ${essayScoreText}`;
      }
      const totalPts = Math.round(t.total * (t.pointsPerQuestion || 0) * 100) / 100;
      return `  - ${t.phanLabel} (${t.shortName}) phải có ĐÚNG ${t.total} câu. Tổng điểm: ${totalPts} điểm.`;
    })
    .join("\n");

  const validationInstructions = `
  **QUY TẮC AN TOÀN & KHỚP TỶ LỆ 100% (BẮT BUỘC TUÂN THỦ TUYỆT ĐỐI):**
  1. **KHỚP TỶ LỆ 100%:** Đề thi được tạo ra bắt buộc phải khớp hoàn chỉnh cả về số lượng câu hỏi lẫn mức độ nhận thức (Nhận biết - NB, Thông hiểu - TH, Vận dụng - VD) được quy định cụ thể tại mỗi ô của Ma trận và Bảng đặc tả.
  2. **ĐỐI CHIẾU TỪNG CÂU VỚI CỘT "MỨC ĐỘ KIỂM TRA, ĐÁNH GIÁ" TRONG BẢNG ĐẶC TẢ (BẮT BUỘC):**
     Trước khi viết BẤT KỲ câu hỏi nào (cả Trắc nghiệm lẫn Tự luận), bạn BẮT BUỘC phải đối chiếu câu hỏi đó với đúng mục tương ứng trong cột **"Mức độ kiểm tra, đánh giá"** của Bảng đặc tả (được trích chi tiết ngay trong Bảng ánh xạ bên dưới):
     - **NB (Nhận biết):** Chỉ kiểm tra ghi nhớ/nhận diện khái niệm, định nghĩa, tên gọi, ký hiệu, thao tác hoặc đặc điểm tường minh đúng như mô tả mục *Biết*. KHÔNG yêu cầu suy luận bắc cầu.
     - **TH (Thông hiểu):** BẮT BUỘC yêu cầu giải thích bản chất/cơ chế, so sánh, phân biệt, diễn giải kết quả hoặc phát hiện lỗi sai từ ví dụ cụ thể theo đúng mô tả mục *Hiểu*. Tuyệt đối không viết câu hỏi học vẹt định nghĩa rồi gắn nhãn TH.
     - **VD (Vận dụng):** BẮT BUỘC gắn với tình huống thực tế, bối cảnh đời sống/học tập, xử lý số liệu hoặc giải quyết vấn đề thực tiễn theo đúng mô tả mục *Vận dụng*. Đối với câu Tự luận mức VD, phải có tình huống cụ thể và yêu cầu học sinh phân tích, thiết kế hoặc đề xuất giải pháp.
  3. **CẤM TỰ Ý ĐỔI MỨC ĐỘ:** Tuyệt đối không được tự ý thay đổi nội dung câu hỏi hoặc nâng/hạ mức độ nhận thức của câu hỏi so với ma trận và bảng đặc tả gốc. Trên ma trận/bảng đặc tả ghi mức độ nào (ví dụ: Thông hiểu) thì câu hỏi tương ứng trong đề phải đúng chuẩn mức độ đó, không được lấy câu hỏi Vận dụng rồi gắn mác Thông hiểu.
  4. **CƠ CHẾ KIỂM LỖI & BÁO CÁO (NẾU THẤT BẠI):**
     Nếu bất kỳ câu hỏi nào được yêu cầu trong Ma trận hoặc Bảng đặc tả mà bạn KHÔNG thể đáp ứng đúng mức độ nhận thức tương ứng (do kho dữ liệu câu hỏi, tài liệu đính kèm, hoặc ghi chú không có đủ thông tin hoặc mâu thuẫn), bạn **PHẢI DỪNG QUÁ TRÌNH SINH ĐỀ** ngay lập tức và chỉ trả về duy nhất một thông báo lỗi chi tiết theo định dạng sau:
     "Lỗi: Không thể sinh câu hỏi [Số thứ tự câu] mức độ [[Mức độ nhận thức]] cho [[Tên bài/chủ đề]]. Vui lòng điều chỉnh lại Ma trận hoặc Bảng đặc tả."
     Ví dụ: "Lỗi: Không thể sinh câu hỏi 12 mức độ [Thông hiểu] cho [Bài 15]. Vui lòng điều chỉnh lại Ma trận hoặc Bảng đặc tả."
     *Lưu ý:* Khi trả về thông báo lỗi, không trả về bất kỳ nội dung HTML hay văn bản nào khác.

  **KIỂM TRA SỐ LƯỢNG VÀ ĐIỂM SỐ (BẮT BUỘC):**
  - Bạn PHẢI đếm chính xác số lượng câu hỏi được tạo ra cho từng phần và đối chiếu với Bảng đặc tả.
  - TUYỆT ĐỐI KHÔNG tạo tiêu đề hay nội dung cho các dạng thức có 0 câu. Đánh số thứ tự PHẦN I..${activeTypes[activeTypes.length - 1]?.roman || "I"} liên tục theo đúng cấu trúc dưới đây:
${countCheckLines}
  - TỔNG ĐIỂM TOÀN BÀI PHẢI CHÍNH XÁC LÀ 10.0 ĐIỂM.
  `;

  let preSelectedQuestionsText = "";
  if (data.preSelectedQuestions && data.preSelectedQuestions.length > 0) {
    preSelectedQuestionsText = `\n**CÂU HỎI CHỈ ĐỊNH TỪ KHO (BẮT BUỘC SỬ DỤNG):**\nBạn BẮT BUỘC phải đưa các câu hỏi sau vào đúng phần tương ứng trong đề thi:\n`;
    data.preSelectedQuestions.forEach((q, idx) => {
      preSelectedQuestionsText += `\n--- Câu chỉ định ${idx + 1} (Dạng: ${q.type}, Mức độ: ${q.level}) ---\nNội dung: ${q.content}\nĐáp án: ${q.answer || "Không có"}\n`;
    });
  }

  const manifest = extractSpecsManifest(specsContent, data);
  const typeDisplayNames: Record<string, string> = {};
  activeTypes.forEach((t) => {
    typeDisplayNames[t.key] = `${t.phanLabel} - ${t.fullName}`;
  });
  const manifestLines =
    manifest.length > 0
      ? `\n**BẢNG ÁNH XẠ CÂU HỎI BẮT BUỘC (KHỚP 100% MA TRẬN & ĐẶC TẢ — ĐỐI CHIẾU TỪNG CÂU TRƯỚC KHI SOẠN):**\n` +
        manifest
          .map(
            (m) =>
              `- Câu ${m.num} (${typeDisplayNames[m.type] || m.type}, ${m.score}đ): Mức độ [${m.levelCode} - ${m.levelLabel}] — Bài học [${m.lessonName}]${m.specRequirement ? ` | Yêu cầu đối chiếu từ cột "Mức độ kiểm tra, đánh giá": "${m.specRequirement}"` : ""}`
          )
          .join("\n") +
        `\nTổng số câu bắt buộc: ${manifest.length} câu.\n`
      : "";

  const examTitleLabel = data.examType
    ? `BÀI KIỂM TRA ${data.examType.toUpperCase()}`
    : "BÀI KIỂM TRA ĐỊNH KỲ";

  const wordRefText = (data.referenceFiles || [])
    .map((f: any) =>
      f.docxText
        ? `--- TÀI LIỆU THAM KHẢO (${f.name}) ---\n${f.docxText}\n--- HẾT ---`
        : ""
    )
    .filter(Boolean)
    .join("\n\n");

  const isOmrSheet = data.examFormat === "omr-sheet";
  const examCodeLabel = (data.examCode || "").trim();

  const headerFormatPrompt = isOmrSheet
    ? `**1. HEADER ĐỀ THI MẪU PHIẾU TÔ TRẮC NGHIỆM (BẮT BUỘC — KHÔNG CÓ KHUNG ĐIỂM & LỜI NHẬN XÉT):**
  - **BẮT BUỘC:** Bọc phần tiêu đề đầu trang cho đến chữ 'ĐỀ BÀI' vào thẻ \`<div class="exam-header-block" style="text-align: center;">...</div>\`.
  - Tạo bảng tiêu đề không viền \`<table class="omr-header-table header-table" border="0" style="width:100%; border:none !important; border-collapse:collapse;">\` gồm 2 cột cân giữa (Cột trái 45%: **TRƯỜNG THCS ........................** / *Năm học ....*; Cột phải 55%: **${examTitleLabel}** / **MÔN: ${subjectStr.toUpperCase()}** / *Thời gian làm bài: ${data.duration} Phút*).
  - Ngay dưới đó tạo bảng thông tin thí sinh không viền \`<table class="omr-candidate-table" border="0" style="width:100%; border:none !important; border-collapse:collapse; margin-top:6px;">\`:
    + Cột trái: \`<b>Họ và tên thí sinh:</b> ................................................... &nbsp;&nbsp; <b>Số báo danh:</b> ......................\`
    ${examCodeLabel ? `+ Cột phải (ô đóng khung \`class="omr-exam-code-cell"\`, viền \`1.5px solid #000\`): \`<b>Mã đề: ${examCodeLabel}</b>\`` : ""}
  - **TUYỆT ĐỐI KHÔNG** tạo bảng "Điểm | Lời nhận xét của thầy (cô) giáo".
  - Tiêu đề giữa: \`<h2 style="text-align: center; font-weight: bold; margin: 12px 0;"><b>ĐỀ BÀI</b></h2>\``
    : `**1. HEADER ĐỀ THI VÀ KHỐI TIÊU ĐỀ (BẮT BUỘC — KHÔNG DÙNG CHUỖI DẤU CHẤM "......."):**
  - **BẮT BUỘC:** Bọc toàn bộ phần thông tin từ đầu trang cho đến chữ 'ĐỀ BÀI' vào thẻ \`<div class="exam-header-block" style="text-align: center;">...</div>\`.
  - Bên trong khối tiêu đề này, kẻ bảng không viền (\`<table class="header-table" border="0" style="width:100%; border:none !important; border-collapse:collapse;">\`) gồm 2 cột:
    + **Cột Trái (45%):** Chứa bảng con không viền \`class="header-fill-table"\` để các dòng thẳng hàng tuyệt đối (KHÔNG dùng chuỗi dấu chấm \`....\` thủ công):
      \`\`\`html
      <table border="0" cellpadding="0" cellspacing="0" class="header-fill-table" style="width:100%; border:none !important; border-collapse:collapse;">
        <tr>
          <td style="border:none !important; width:1%; white-space:nowrap; font-weight:bold; padding:2px 6px 2px 0; text-align:left !important;">TRƯỜNG THCS</td>
          <td class="header-dotted-cell" style="border:none !important; border-bottom:1pt dotted #000 !important; padding:2px 0;">&nbsp;</td>
        </tr>
        <tr>
          <td style="border:none !important; width:1%; white-space:nowrap; padding:2px 6px 2px 0; text-align:left !important;">Lớp:</td>
          <td class="header-dotted-cell" style="border:none !important; border-bottom:1pt dotted #000 !important; padding:2px 0;">&nbsp;</td>
        </tr>
        <tr>
          <td style="border:none !important; width:1%; white-space:nowrap; padding:2px 6px 2px 0; text-align:left !important;">Họ và tên:</td>
          <td class="header-dotted-cell" style="border:none !important; border-bottom:1pt dotted #000 !important; padding:2px 0;">&nbsp;</td>
        </tr>
      </table>
      \`\`\`
    + **Cột Phải (55%, căn giữa):**
      \`<b>${examTitleLabel}</b><br>MÔN: ${subjectStr.toUpperCase()}<br><i>Thời gian làm bài: ${data.duration} Phút</i>\`
  - **KHUNG ĐIỂM & NHẬN XÉT (BẮT BUỘC):**
    Ngay dưới Header, kẻ bảng (\`<table border="1" style="width:100%; border-collapse:collapse;">\`):
    * Cột 1 (30% width, cao 80px): **Điểm**
    * Cột 2 (70% width, cao 80px): **Lời nhận xét của thầy (cô) giáo:** (Để trống)
  - Tiêu đề giữa: \`<h2 style="text-align: center; font-weight: bold; margin: 15px 0;"><b>ĐỀ BÀI</b></h2>\``;

  const type1Info = activeByKey.get("type1");
  const type2Info = activeByKey.get("type2");
  const type3Info = activeByKey.get("type3");
  const type4Info = activeByKey.get("type4");
  const essayInfo = activeByKey.get("essay");

  const part1GridPrompt = type1Info
    ? isOmrSheet
      ? `- **TUYỆT ĐỐI KHÔNG** tạo bảng "Câu 1, 2... | Đáp án" ở đầu ${type1Info.phanLabel} (vì học sinh tô trực tiếp trên Phiếu TLTN).`
      : `- **BẮT BUỘC:** Ngay dưới tiêu đề ${type1Info.phanLabel}, tạo **KHUNG TRẢ LỜI CHO HỌC SINH** (Bảng 2 dòng: dòng 1 ghi Câu 1..${type1Info.total}, dòng 2 "Đáp án" để trống; nếu nhiều hơn 10 câu thì chia tối đa 10 câu/hàng để không bị tràn cột và giữ chữ "Đáp án" trên 1 dòng).`
    : "";

  const part1SectionPrompt = type1Info
    ? `**${type1Info.phanLabel}. TRẮC NGHIỆM NHIỀU LỰA CHỌN (${type1Info.total} câu):**
  ${part1GridPrompt}
  - **ĐỊNH DẠNG CÂU HỎI (QUAN TRỌNG):**
    Mỗi câu hỏi BẮT BUỘC dùng thẻ \`<p>\` riêng cho lời dẫn và 4 thẻ \`<p>\` riêng cho 4 đáp án A, B, C, D:
    \`<p><b>Câu X.</b> (Mức độ - Bài Y) [Nội dung câu hỏi]</p>\`
    \`<p><b>A.</b> ...</p>\`
    \`<p><b>B.</b> ...</p>\`
    \`<p><b>C.</b> ...</p>\`
    \`<p><b>D.</b> ...</p>\`
    *(Mức độ lấy ĐÚNG từ Bảng ánh xạ: NB=Biết, TH=Hiểu, VD=Vận dụng)*
  - **PHÂN BỔ ĐÁP ÁN ĐÚNG CÂN BẰNG TUYỆT ĐỐI (QUAN TRỌNG):**
    + Tổng số câu ${type1Info.phanLabel} là ${type1Info.total} câu. Số lượng đáp án đúng A, B, C, D phải **CÂN BẰNG TƯƠNG ĐỐI** (mỗi đáp án xuất hiện khoảng ${Math.floor(type1Info.total / 4)} đến ${Math.ceil(type1Info.total / 4)} lần).
    + Xáo trộn thứ tự ngẫu nhiên, KHÔNG lặp lại cùng một chữ cái quá 2 câu liên tiếp, KHÔNG dồn vào đáp án B.`
    : "";

  const part2Prompt = type2Info
    ? isOmrSheet
      ? `**${type2Info.phanLabel}. ĐÚNG/SAI (DẠNG PHIẾU TÔ — KHÔNG KẺ BẢNG Đ/S):**
  - Tiêu đề: ${type2Info.phanLabel}. ĐÚNG/SAI (Thí sinh tô Đúng hoặc Sai cho mỗi ý a, b, c, d trên Phiếu trả lời trắc nghiệm)...
  - Với mỗi câu hỏi:
    + Viết lời dẫn (kèm đúng thẻ \`<b>Câu X.</b> (Mức độ - Bài Y)\`).
    + **KHÔNG** kẻ bảng có cột Đ | S. Liệt kê các mệnh đề bên dưới bằng các đoạn văn riêng:
      \`<p class="omr-tf-item"><b>a)</b> [Nội dung mệnh đề a]</p>\`
      \`<p class="omr-tf-item"><b>b)</b> [Nội dung mệnh đề b]</p>\`
      \`<p class="omr-tf-item"><b>c)</b> [Nội dung mệnh đề c]</p>\`
      \`<p class="omr-tf-item"><b>d)</b> [Nội dung mệnh đề d]</p>\``
      : `**${type2Info.phanLabel}. ĐÚNG/SAI:**
  - Tiêu đề: ${type2Info.phanLabel}. ĐÚNG/SAI...
  - Với mỗi câu hỏi:
    + Viết lời dẫn (kèm đúng thẻ \`<b>Câu X.</b> (Mức độ - Bài Y)\`).
    + Kẻ **BẢNG 3 CỘT** (bắt buộc): | Lệnh hỏi | Đ | S |
    + Các dòng: a), b), c), d) [Nội dung mệnh đề] | | |`
    : "";

  const part3Prompt = type3Info
    ? isOmrSheet
      ? `**${type3Info.phanLabel}. GHÉP NỐI (CHỈ 2 CỘT — KHÔNG CÓ CỘT "GHÉP NỐI"/"TRẢ LỜI"):**
  - Tiêu đề: ${type3Info.phanLabel}. GHÉP NỐI... (mỗi câu có \`<b>Câu X.</b> (Mức độ - Bài Y)\`).
  - **BẮT BUỘC** chỉ kẻ **BẢNG 2 CỘT** (\`<table class="omr-matching-table" border="1" style="width:100%; table-layout:fixed; border-collapse:collapse;">\`): **Cột A** (50%, đánh số 1., 2., 3., 4....) | **Cột B** (50%, đánh chữ A., B., C., D....). Tuyệt đối KHÔNG tạo cột thứ 3 "Ghép nối" hoặc "Trả lời".`
      : `**${type3Info.phanLabel}. GHÉP NỐI:**
  - Tiêu đề: ${type3Info.phanLabel}. GHÉP NỐI... (mỗi câu có \`<b>Câu X.</b> (Mức độ - Bài Y)\`).
  - Kẻ **BẢNG 3 CỘT**: | Cột A | Cột B | Ghép nối |`
    : "";

  const part4Prompt = type4Info
    ? `**${type4Info.phanLabel}. ĐIỀN KHUYẾT (${type4Info.total} câu):**
  - Tiêu đề: ${type4Info.phanLabel}. ĐIỀN KHUYẾT...
  - Mỗi câu ghi rõ \`<b>Câu X.</b> (Mức độ - Bài Y)\` và chỗ trống \`.............\` rõ ràng.`
    : "";

  const essayPrompt = essayInfo
    ? `**${essayInfo.phanLabel}. TỰ LUẬN (${essayInfo.total} câu — Tổng 3.0 điểm):**
  - Tiêu đề: ${essayInfo.phanLabel}. TỰ LUẬN...
  - Mỗi câu ghi rõ \`<b>Câu X.</b> (Mức độ - Bài Y) (x.x điểm)\` đúng theo phân phối điểm.`
    : "";

  const answerKeyLines = activeTypes
    .map((t) => {
      if (t.key === "type1")
        return `  - ${t.phanLabel} (Trắc nghiệm): Bảng đáp án ngang (Dòng 1: \`Câu | 1 | 2 ... | ${t.total}\`, Dòng 2: \`Đáp án | ...\`), khớp 100% với đề bài.`;
      if (t.key === "type2")
        return `  - ${t.phanLabel} (Đúng/Sai): Với mỗi câu hỏi, kẻ bảng 3 cột (Phương án | Đúng | Sai) và đánh dấu X vào ô tương ứng.`;
      if (t.key === "type3")
        return `  - ${t.phanLabel} (Ghép nối): Đáp án dạng liệt kê (VD: 1-B, 2-A...) hoặc bảng.`;
      if (t.key === "type4")
        return `  - ${t.phanLabel} (Điền khuyết): Đáp án từ khóa.`;
      return `  - ${t.phanLabel} (Tự luận): **BẮT BUỘC** kẻ bảng 3 cột cho mỗi câu tự luận: | Ý/Bước giải | Nội dung trả lời chi tiết | Điểm |. Thang điểm chia nhỏ đến **0.25 điểm** hoặc **0.5 điểm** cho từng ý, tổng ${t.phanLabel} chính xác là **3.0 điểm** (Tổng toàn bài: **10.0 điểm**).`;
    })
    .join("\n");

  const sectionPromptsBlock = [
    part1SectionPrompt,
    part2Prompt,
    part3Prompt,
    part4Prompt,
    essayPrompt,
  ]
    .filter(Boolean)
    .join("\n\n  ");

  const prompt = `
  Dựa trên **Bảng đặc tả** sau (HTML):
  ${specsContent}
  ${manifestLines}
  ${wordRefText ? `\n**NỘI DUNG TÀI LIỆU THAM KHẢO WORD:**\n${wordRefText}\n` : ""}
  ${data.referenceFiles && data.referenceFiles.length > 0 ? `**NỘI DUNG THAM KHẢO TỪ TÀI LIỆU ĐÍNH KÈM (ƯU TIÊN SỬ DỤNG ĐỂ TẠO CÂU HỎI).**` : ""}
  ${data.additionalNotes ? `**GHI CHÚ BỔ SUNG TỪ NGƯỜI DÙNG (BẮT BUỘC TUÂN THỦ):**\n${data.additionalNotes}` : ""}
  ${preSelectedQuestionsText}

  Hãy soạn thảo **ĐỀ THI HOÀN CHỈNH** và **HƯỚNG DẪN CHẤM** (Đáp án) tuân thủ nghiêm ngặt định dạng văn bản mẫu (MAU DE.pdf).
  
  ${scratchInstruction}
  ${structureInstructions}
  ${validationInstructions}

  **YÊU CẦU ĐỊNH DẠNG BẢNG (TABLE GRID):**
  - Tất cả các bảng trong đề (Bảng trong nội dung câu hỏi, bảng đáp án) **BẮT BUỘC** sử dụng định dạng **Table Grid** (đường kẻ đơn, liền mạch, màu đen).
  - Sử dụng thẻ <table border="1" style="border-collapse: collapse; width: 100%;"> và CSS: border: 1px solid black; border-collapse: collapse;

  **YÊU CẦU HÌNH THỨC & NỘI DUNG:**

  ${headerFormatPrompt}

  ${sectionPromptsBlock}

  **HƯỚNG DẪN CHẤM VÀ THANG ĐIỂM (Cuối tài liệu):**
  - Tiêu đề: HƯỚNG DẪN CHẤM VÀ THANG ĐIỂM.
  - Đánh số phần trong Hướng dẫn chấm PHẢI khớp 100% với đề bài (${activeTypes.map((t) => `${t.phanLabel} (${t.shortName})`).join(", ")}):
${answerKeyLines}
  
  **ĐỊNH DẠNG CÂU HỎI CÓ BẢNG:**
  - Với bất kỳ câu hỏi nào có chứa bảng dữ liệu, bảng đó phải được kẻ khung rõ ràng (Table Grid). Tuyệt đối không để ẩn viền.

  **YÊU CẦU OUTPUT:**
  1. Chỉ xuất ra Full HTML Document (<!DOCTYPE html>...). 
  2. Font Times New Roman, size 14pt, line-height 1.0.
  3. KHÔNG trả về markdown.
  4. CSS quan trọng (BẮT BUỘC TUÂN THỦ):
     - body, p { text-align: justify; margin-top: 0pt; margin-bottom: 0pt; line-height: 1.0; }
     - .exam-header-block, .exam-header-block p, .exam-header-block td, .exam-header-block th { text-align: center !important; }
     - .header-table td:not(.omr-exam-code-cell), .header-table p, .header-fill-table td, .omr-header-table td, .omr-candidate-table td:not(.omr-exam-code-cell) { border: none !important; padding: 2px; text-align: left !important; vertical-align: top; }
     - .omr-exam-code-cell { border: 1.5px solid #000 !important; text-align: center !important; padding: 6px 10px !important; font-weight: bold !important; }
     - .header-dotted-cell { border: none !important; border-bottom: 1pt dotted #000 !important; }
     - h1, h2, h3, h4, .exam-title { text-align: center !important; font-weight: bold !important; margin: 15px 0; text-transform: uppercase; }
     - table { width: 100%; border-collapse: collapse !important; margin-bottom: 15px; border: 1px solid black !important; margin-left: auto; margin-right: auto; }
     - td, th { border: 1px solid black !important; padding: 5px; vertical-align: top; text-align: justify; }
     - thead tr, tr:first-child { text-align: center !important; }
     - thead th, thead td, tr:first-child th, tr:first-child td { text-align: center !important; vertical-align: middle !important; }
  `;

  let contents: any = prompt;

  const supportedInlineFiles = (data.referenceFiles || []).filter((f: any) => {
    if (!f?.base64) return false;
    const lower = (f.name || "").toLowerCase();
    // Skip raw office binaries (.docx/.doc/.xlsx/.xls) which Gemini inlineData rejects
    if (
      lower.endsWith(".docx") ||
      lower.endsWith(".doc") ||
      lower.endsWith(".xlsx") ||
      lower.endsWith(".xls")
    ) {
      return false;
    }
    return true;
  });

  if (supportedInlineFiles.length > 0) {
    contents = {
      parts: [
        ...supportedInlineFiles.map((f: any) => {
          let mimeType = f.type || "";
          const lower = (f.name || "").toLowerCase();
          if (lower.endsWith(".pdf")) mimeType = "application/pdf";
          else if (mimeType.startsWith("image/")) mimeType = "image/jpeg";
          else if (!mimeType || mimeType === "application/octet-stream")
            mimeType = "text/plain";

          return {
            inlineData: {
              mimeType,
              data: f.base64,
            },
          };
        }),
        { text: prompt },
      ],
    };
  }

  let finalSystemInstruction = SYSTEM_INSTRUCTION;
  if (data.useTikZ) {
    finalSystemInstruction +=
      "\n\nBẮT BUỘC: Nếu câu hỏi cần hình ảnh minh họa, hãy sinh mã lệnh TikZ chuẩn xác.";
  }

  const temp =
    typeof data.temperature === "number" && Number.isFinite(data.temperature)
      ? Math.min(1, Math.max(0, data.temperature))
      : 0.6;

  const response = await generateContentWithFallback(
    aiModeOrModel,
    "exam",
    contents,
    {
      systemInstruction: finalSystemInstruction,
      temperature: temp,
    }
  );

  const text = response.text || "Lỗi tạo đề thi.";
  const cleanedText = text
    .replace(/```html/g, "")
    .replace(/```/g, "")
    .trim();
  if (
    cleanedText.includes("Lỗi: Không thể sinh câu hỏi") ||
    cleanedText.startsWith("Lỗi:")
  ) {
    throw new Error(cleanedText);
  }

  const processed = postProcessExamHtml(cleanedText, specsContent, data);
  return processed.html;
}
