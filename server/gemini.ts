import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
import { SYSTEM_INSTRUCTION } from "../constants.ts";
import { INFORMATICS_SPECS_REFERENCE } from "../services/informaticsSpecs.ts";
import {
  buildCompactMatrixForSpecsPrompt,
  buildCompactSpecsForExamPrompt,
  extractCompactExamSummaryForBackupPrompt,
  extractOfficialQuestionsStructured,
  mergeBackupSpecUpdatesIntoSpecsHtml,
  reconcileMatrixHtml,
  reconcileSpecsHtml,
  resolveSpecsGroundTruth,
} from "./matrixSync.ts";
import {
  buildExamRenderBlueprint,
  buildExamResponseSchema,
  renderExamFromJson,
  validateBackupExamDistinctness,
  validateStructuredExamJson,
  type StructuredExamJson,
} from "./examJsonRenderer.ts";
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
export type ThinkingStrategy = "low" | "high";
export type ThinkingLevelValue = "low" | "medium" | "high" | "xhigh" | "minimal";

export interface ValidModelCatalog {
  flash: string[];
  flashLite: string[];
  pro: string[];
  all: string[];
  source: "api-v1beta" | "fallback";
  discoveredAt: number;
}

export interface GeminiExecutionMeta {
  modelUsed: string;
  modelDisplayName: string;
  thinkingLevel: ThinkingLevelValue;
  thinkingLabel: string;
  modeLabel: string;
}

const STATIC_FLASH_FALLBACK = ["gemini-4-hydrogen", "gemini-3.8-flash"];

const STATIC_FLASH_LITE_FALLBACK = ["gemini-3.5-flash-lite"];

const STATIC_PRO_FALLBACK = ["gemini-4-neon"];

const MODEL_CACHE_TTL_MS = 15 * 60 * 1000;
let cachedAi: GoogleGenAI | null = null;
let cachedModelCatalog: { keySuffix: string; data: ValidModelCatalog } | null =
  null;

function getRequiredApiKey(): string {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    const err = new Error(
      "Chưa cấu hình GEMINI_API_KEY trên máy chủ. Trên AI Studio: kiểm tra Settings > Secrets; trên Vercel: thêm biến môi trường GEMINI_API_KEY trong Project Settings > Environment Variables rồi Redeploy."
    ) as Error & { statusCode?: number };
    err.statusCode = 500;
    throw err;
  }
  return apiKey;
}

function getAI(): GoogleGenAI {
  const apiKey = getRequiredApiKey();
  if (!cachedAi) {
    cachedAi = new GoogleGenAI({
      apiKey,
      apiVersion: "v1beta",
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return cachedAi;
}

function isDeprecatedOrNonTextModel(id: string): boolean {
  const lower = id.toLowerCase();
  if (
    lower.endsWith("-latest") ||
    lower.includes("gemini-1.") ||
    lower.includes("gemini-2.") ||
    lower.includes("gemini-3.1") ||
    lower.includes("gemini-3-flash") ||
    lower.includes("gemini-3-pro") ||
    lower === "gemini-pro" ||
    lower.startsWith("gemini-pro-") ||
    lower.includes("gemma") ||
    lower.includes("nano-banana") ||
    lower.includes("customtools") ||
    lower.includes("deep-research") ||
    lower.includes("embedding") ||
    lower.includes("tts") ||
    lower.includes("image") ||
    lower.includes("imagen") ||
    lower.includes("veo") ||
    lower.includes("omni") ||
    lower.includes("genie") ||
    lower.includes("lyria") ||
    lower.includes("transcribe") ||
    lower.includes("live") ||
    lower.includes("robotics") ||
    lower.includes("computer-use")
  ) {
    return true;
  }
  return false;
}

function rankByPreference(models: string[], priorityOrder: string[]): string[] {
  const unique = Array.from(new Set(models));
  return unique.sort((a, b) => {
    const idxA = priorityOrder.indexOf(a);
    const idxB = priorityOrder.indexOf(b);
    if (idxA !== -1 && idxB !== -1) return idxA - idxB;
    if (idxA !== -1) return -1;
    if (idxB !== -1) return 1;
    return a.localeCompare(b);
  });
}

/**
 * Dynamically discovers active Gemini models supporting generateContent via v1beta/models.
 * Cached in-memory per API key for 15 minutes to avoid redundant discovery calls.
 */
export async function getValidModels(
  forceRefresh = false
): Promise<ValidModelCatalog> {
  const apiKey = getRequiredApiKey();
  const keySuffix = apiKey.slice(-6);
  const now = Date.now();

  if (
    !forceRefresh &&
    cachedModelCatalog &&
    cachedModelCatalog.keySuffix === keySuffix &&
    now - cachedModelCatalog.data.discoveredAt < MODEL_CACHE_TTL_MS
  ) {
    return cachedModelCatalog.data;
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}&pageSize=100`,
        {
          method: "GET",
          signal: controller.signal,
          headers: { "User-Agent": "aistudio-build" },
        }
      );

      if (resp.ok) {
        const json = (await resp.json()) as {
          models?: Array<{
            name?: string;
            supportedGenerationMethods?: string[];
          }>;
        };

        const rawNames = (json.models || [])
          .filter(
            (m) =>
              typeof m?.name === "string" &&
              Array.isArray(m?.supportedGenerationMethods) &&
              m.supportedGenerationMethods.includes("generateContent")
          )
          .map((m) => m.name!.replace(/^models\//, "").trim())
          .filter((id) => id.length > 0 && !isDeprecatedOrNonTextModel(id));

        const flashCandidates = rawNames.filter(
          (id) =>
            (id.includes("flash") || id.includes("hydrogen")) &&
            !id.includes("lite")
        );
        const flashLiteCandidates = rawNames.filter(
          (id) => id.includes("lite") && id.includes("flash")
        );
        const proCandidates = rawNames.filter(
          (id) => id.includes("pro") || id.includes("neon")
        );

        const flash = rankByPreference(flashCandidates, [
          "gemini-4-hydrogen",
          "gemini-3.8-flash",
        ]);
        const flashLite = rankByPreference(flashLiteCandidates, [
          "gemini-3.5-flash-lite",
        ]);
        const pro = rankByPreference(proCandidates, ["gemini-4-neon"]);

        if (flash.length > 0 || flashLite.length > 0 || pro.length > 0) {
          const catalog: ValidModelCatalog = {
            flash: flash.length > 0 ? flash : [...STATIC_FLASH_FALLBACK],
            flashLite:
              flashLite.length > 0
                ? flashLite
                : [...STATIC_FLASH_LITE_FALLBACK],
            pro: pro.length > 0 ? pro : [...STATIC_PRO_FALLBACK],
            all: Array.from(new Set([...flash, ...flashLite, ...pro])),
            source: "api-v1beta",
            discoveredAt: now,
          };
          cachedModelCatalog = { keySuffix, data: catalog };
          return catalog;
        }
      }
    } finally {
      clearTimeout(timer);
    }
  } catch (err) {
    console.warn("[Gemini:models] v1beta discovery failed, using static catalog:", err);
  }

  const fallbackCatalog: ValidModelCatalog = {
    flash: [...STATIC_FLASH_FALLBACK],
    flashLite: [...STATIC_FLASH_LITE_FALLBACK],
    pro: [...STATIC_PRO_FALLBACK],
    all: Array.from(
      new Set([
        ...STATIC_FLASH_FALLBACK,
        ...STATIC_FLASH_LITE_FALLBACK,
        ...STATIC_PRO_FALLBACK,
      ])
    ),
    source: "fallback",
    discoveredAt: now,
  };
  cachedModelCatalog = { keySuffix, data: fallbackCatalog };
  return fallbackCatalog;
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

function getModeDisplayLabel(mode: AIModeId): string {
  if (mode === "pro-priority") return "Chuyên sâu · Paid";
  if (mode === "flash-economy") return "Tiết kiệm & Nhanh";
  return "Tự động thông minh";
}

export function formatModelDisplayName(modelId: string): string {
  const known: Record<string, string> = {
    "gemini-4-hydrogen": "Gemini 4 Hydrogen",
    "gemini-4-neon": "Gemini 4 Neon",
    "gemini-3.8-flash": "Gemini 3.8 Flash",
    "gemini-3.5-flash-lite": "Gemini 3.5 Flash Lite",
  };
  if (known[modelId]) return known[modelId];
  return modelId
    .split("-")
    .map((part) =>
      part.length > 0 ? part[0].toUpperCase() + part.slice(1) : part
    )
    .join(" ");
}

export function getThinkingLabel(level: ThinkingLevelValue): string {
  if (level === "xhigh") return "Suy luận tối đa";
  if (level === "high") return "Suy luận cao";
  if (level === "medium") return "Suy luận cân bằng";
  if (level === "minimal") return "Tối giản · Siêu tốc";
  return "Suy luận thấp · Siêu tốc";
}

function buildOrderedCandidates(
  preferredOrder: string[],
  fallbackPool: string[],
  catalog: ValidModelCatalog
): string[] {
  const availableSet = new Set(catalog.all);
  const pickedPreferred =
    catalog.source === "api-v1beta"
      ? preferredOrder.filter((m) => availableSet.has(m))
      : preferredOrder;
  return Array.from(new Set([...pickedPreferred, ...fallbackPool]));
}

function getCandidateModelsForTask(
  requestedMode: unknown,
  task: AITaskType,
  catalog: ValidModelCatalog
): {
  candidates: string[];
  thinkingStrategy: ThinkingStrategy;
  modeLabel: string;
} {
  const mode = normalizeAIMode(requestedMode);
  const modeLabel = getModeDisplayLabel(mode);
  const flashGroup =
    catalog.flash.length > 0 ? catalog.flash : STATIC_FLASH_FALLBACK;
  const liteGroup =
    catalog.flashLite.length > 0 ? catalog.flashLite : STATIC_FLASH_LITE_FALLBACK;
  const proGroup = catalog.pro.length > 0 ? catalog.pro : STATIC_PRO_FALLBACK;

  // Mode 3: Tiết kiệm & Nhanh -> gemini-3.5-flash-lite -> gemini-3.8-flash -> gemini-4-hydrogen (suy luận thấp)
  if (mode === "flash-economy") {
    return {
      candidates: buildOrderedCandidates(
        ["gemini-3.5-flash-lite", "gemini-3.8-flash", "gemini-4-hydrogen"],
        [...liteGroup, ...flashGroup],
        catalog
      ),
      thinkingStrategy: "low",
      modeLabel,
    };
  }

  // Mode 2: Chuyên sâu (Cần API Key trả phí)
  // - Bước soạn đề: gemini-4-neon (high) -> lùi mượt về gemini-4-hydrogen (high) -> gemini-3.8-flash -> gemini-3.5-flash-lite
  // - Bước trích xuất / ma trận / đặc tả: gemini-4-hydrogen (low) -> gemini-3.8-flash -> gemini-3.5-flash-lite
  if (mode === "pro-priority") {
    if (task === "exam") {
      return {
        candidates: buildOrderedCandidates(
          [
            "gemini-4-neon",
            "gemini-4-hydrogen",
            "gemini-3.8-flash",
            "gemini-3.5-flash-lite",
          ],
          [...proGroup, ...flashGroup, ...liteGroup],
          catalog
        ),
        thinkingStrategy: "high",
        modeLabel,
      };
    }
    return {
      candidates: buildOrderedCandidates(
        ["gemini-4-hydrogen", "gemini-3.8-flash", "gemini-3.5-flash-lite"],
        [...flashGroup, ...liteGroup],
        catalog
      ),
      thinkingStrategy: "low",
      modeLabel,
    };
  }

  // Mode 1 (Default): Tự động thông minh (Khuyên dùng)
  // - extract / matrix / specs: gemini-4-hydrogen (thinkingLevel: LOW) -> gemini-3.8-flash -> gemini-3.5-flash-lite
  // - exam: gemini-4-hydrogen (thinkingLevel: HIGH) -> gemini-3.8-flash -> gemini-3.5-flash-lite
  return {
    candidates: buildOrderedCandidates(
      ["gemini-4-hydrogen", "gemini-3.8-flash", "gemini-3.5-flash-lite"],
      [...flashGroup, ...liteGroup],
      catalog
    ),
    thinkingStrategy: task === "exam" ? "high" : "low",
    modeLabel,
  };
}

function isApiKeyInvalidError(err: any): boolean {
  const msg = String(err?.message || "");
  return msg.includes("API_KEY_INVALID") || err?.status === 401;
}

function isPermissionDeniedError(err: any): boolean {
  const status = err?.status || err?.statusCode;
  const msg = String(err?.message || "");
  return (
    status === 403 ||
    msg.includes("PERMISSION_DENIED") ||
    msg.toLowerCase().includes("billing") ||
    msg.toLowerCase().includes("paid")
  );
}

function isPaidOnlyModel(model: string): boolean {
  return /neon|carbon|argon|pro/i.test(model);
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

function isModelNotFoundError(err: any): boolean {
  const status = err?.status || err?.statusCode;
  const msg = String(err?.message || "");
  return status === 404 || msg.includes("NOT_FOUND");
}

function isQuotaOrServerError(err: any): boolean {
  const status = err?.status || err?.statusCode;
  const msg = String(err?.message || "");
  return (
    status === 429 ||
    status === 503 ||
    status === 500 ||
    msg.includes("RESOURCE_EXHAUSTED") ||
    msg.includes("UNAVAILABLE") ||
    msg.includes("overloaded") ||
    msg.includes("quota") ||
    msg.includes("limit: 0")
  );
}

function isFallbackableError(err: any, model: string): boolean {
  if (isApiKeyInvalidError(err)) return false;
  if (isPermissionDeniedError(err)) {
    // Allow paid-only models (e.g. gemini-4-neon on Free Tier) to fall back smoothly to gemini-4-hydrogen
    return isPaidOnlyModel(model);
  }
  return (
    isTimeoutError(err) ||
    isModelNotFoundError(err) ||
    isQuotaOrServerError(err) ||
    err?.status === 400
  );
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

function resolveThinkingLevelForModel(
  model: string,
  thinkingStrategy: ThinkingStrategy
): {
  level: ThinkingLevelValue;
  sdkEnum: ThinkingLevel;
} {
  // Gemini 4 series (gemini-4-hydrogen, gemini-4-neon):
  // Uses ThinkingLevel ("low" / "high"), never ThinkingLevel.MINIMAL or legacy thinkingBudget.
  if (model.startsWith("gemini-4-")) {
    return thinkingStrategy === "high"
      ? { level: "high", sdkEnum: ThinkingLevel.HIGH }
      : { level: "low", sdkEnum: ThinkingLevel.LOW };
  }

  // Gemini 3.5 Flash Lite (fast economy fallback)
  if (model.includes("3.5-flash-lite")) {
    return thinkingStrategy === "high"
      ? { level: "medium", sdkEnum: ThinkingLevel.MEDIUM }
      : { level: "low", sdkEnum: ThinkingLevel.LOW };
  }

  // Gemini 3.8 Flash & active Gemini 3.x models use standard thinkingLevel
  return thinkingStrategy === "high"
    ? { level: "high", sdkEnum: ThinkingLevel.HIGH }
    : { level: "low", sdkEnum: ThinkingLevel.LOW };
}

function buildConfigForModel(
  model: string,
  baseConfig?: Record<string, any>,
  thinkingStrategy: ThinkingStrategy = "low",
  stripThinking = false,
  abortSignal?: AbortSignal
): { config?: Record<string, any>; thinkingLevel: ThinkingLevelValue } {
  const cfg: Record<string, any> = baseConfig ? { ...baseConfig } : {};
  const resolved = resolveThinkingLevelForModel(model, thinkingStrategy);

  // Gemini 4 models reject legacy sampling params (temperature, topP, topK, candidateCount)
  if (model.startsWith("gemini-4-")) {
    delete cfg.temperature;
    delete cfg.topP;
    delete cfg.topK;
    delete cfg.candidateCount;
  }

  if (stripThinking) {
    delete cfg.thinkingConfig;
  } else {
    cfg.thinkingConfig = {
      thinkingLevel: resolved.sdkEnum,
    };
  }

  if (abortSignal) {
    cfg.abortSignal = abortSignal;
  }

  return {
    config: Object.keys(cfg).length > 0 ? cfg : undefined,
    thinkingLevel: resolved.level,
  };
}

async function generateContentWithFallback(
  requestedMode: unknown,
  task: AITaskType,
  contents: any,
  config?: Record<string, any>
): Promise<{ response: any } & GeminiExecutionMeta> {
  const catalog = await getValidModels();
  const { candidates, thinkingStrategy, modeLabel } = getCandidateModelsForTask(
    requestedMode,
    task,
    catalog
  );

  const isVercel = Boolean(process.env.VERCEL);
  const totalBudgetMs = isVercel ? 54_000 : 110_000;
  const deadline = Date.now() + totalBudgetMs;

  // Allow up to 2 fallback switches on 429/503/timeout (e.g., gemini-4-hydrogen -> gemini-3.8-flash -> gemini-3.5-flash-lite).
  // 404 (not enabled) or 403 on paid-only model consumes 0 quota retries so Free Tier falls back seamlessly.
  let quotaRetryCount = 0;
  const MAX_QUOTA_RETRIES = 2;
  let lastError: unknown;

  for (let i = 0; i < candidates.length; i++) {
    const model = candidates[i];
    const hasNext = i < candidates.length - 1;
    const remainingMs = deadline - Date.now();
    if (remainingMs <= 3_000) {
      break;
    }

    const isPaidDeepModel = isPaidOnlyModel(model);
    let attemptTimeoutMs = remainingMs;
    if (hasNext) {
      if (isPaidDeepModel) {
        attemptTimeoutMs = Math.min(
          isVercel ? 24_000 : 32_000,
          Math.max(8_000, remainingMs - 18_000)
        );
      } else {
        attemptTimeoutMs = Math.min(
          isVercel ? 28_000 : 35_000,
          Math.max(10_000, remainingMs - 14_000)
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
        const { config: sanitizedConfig, thinkingLevel } = buildConfigForModel(
          model,
          config,
          thinkingStrategy,
          stripThinking,
          controller.signal
        );
        const response = await getAI().models.generateContent({
          model,
          contents,
          ...(sanitizedConfig ? { config: sanitizedConfig } : {}),
        });
        return { response, thinkingLevel };
      } catch (err: any) {
        if (controller.signal.aborted && !isTimeoutError(err)) {
          throw timeoutError;
        }
        throw err;
      } finally {
        clearTimeout(timer);
      }
    };

    const buildMeta = (thinkingLevel: ThinkingLevelValue): GeminiExecutionMeta => ({
      modelUsed: model,
      modelDisplayName: formatModelDisplayName(model),
      thinkingLevel,
      thinkingLabel: getThinkingLabel(thinkingLevel),
      modeLabel,
    });

    try {
      const { response, thinkingLevel } = await runAttempt(false);
      return { response, ...buildMeta(thinkingLevel) };
    } catch (err: any) {
      if (isThinkingConfigError(err)) {
        try {
          const { response, thinkingLevel } = await runAttempt(true);
          return { response, ...buildMeta(thinkingLevel) };
        } catch (retryErr: any) {
          lastError = retryErr;
          if (!hasNext || !isFallbackableError(retryErr, model)) {
            throw retryErr;
          }
          const isZeroQuotaHop =
            isModelNotFoundError(retryErr) ||
            (isPermissionDeniedError(retryErr) && isPaidOnlyModel(model));
          if (!isZeroQuotaHop) {
            if (quotaRetryCount >= MAX_QUOTA_RETRIES) throw retryErr;
            quotaRetryCount++;
          }
          console.warn(
            `[Gemini:${task}] Model "${model}" failed (${retryErr?.status || retryErr?.statusCode || "error"}), switching to "${candidates[i + 1]}".`
          );
          continue;
        }
      }

      lastError = err;
      if (!hasNext || !isFallbackableError(err, model)) {
        throw err;
      }
      const isZeroQuotaHop =
        isModelNotFoundError(err) ||
        (isPermissionDeniedError(err) && isPaidOnlyModel(model));
      if (!isZeroQuotaHop) {
        if (quotaRetryCount >= MAX_QUOTA_RETRIES) {
          throw err;
        }
        quotaRetryCount++;
      }
      console.warn(
        `[Gemini:${task}] Model "${model}" unavailable (${err?.status || err?.statusCode || (isTimeoutError(err) ? "timeout" : "error")}), switching to "${candidates[i + 1]}".`
      );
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
): Promise<{ html: string } & GeminiExecutionMeta> {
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

  const { response, ...meta } = await generateContentWithFallback(
    "smart-auto",
    "extract",
    { parts }
  );

  const text = response.text || "";
  if (!text || text.length < 50) {
    throw new Error("Nội dung phản hồi quá ngắn hoặc không đọc được file.");
  }
  return {
    html: text.replace(/```html/g, "").replace(/```/g, ""),
    ...meta,
  };
}

export async function serverExtractInfoFromDocuments(
  files: UploadedFilePayload[]
): Promise<
  {
    subject: string;
    grade: string;
    chapters: any[];
  } & GeminiExecutionMeta
> {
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

  const { response, ...meta } = await generateContentWithFallback(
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

  const parsed = sanitizeAndParseJson<Record<string, any>>(
    response?.text || "",
    {}
  );

  if (
    !parsed ||
    !Array.isArray(parsed?.chapters) ||
    parsed.chapters.length === 0
  ) {
    throw new Error(
      "Không tìm thấy nội dung bài học/chương trong tài liệu. Hãy kiểm tra lại file đầu vào."
    );
  }

  return {
    subject: typeof parsed?.subject === "string" ? parsed.subject : "",
    grade: typeof parsed?.grade === "string" ? parsed.grade : "",
    chapters: parsed.chapters,
    ...meta,
  };
}

function sanitizeAndParseJson<T>(rawText: string, fallback: T): T {
  if (typeof rawText !== "string" || !rawText.trim()) return fallback;
  const trimmed = rawText.trim();
  const stripped = trimmed
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .replace(/```(?:json)?/gi, "")
    .replace(/```/g, "")
    .trim();

  for (const candidate of [trimmed, stripped]) {
    if (!candidate) continue;
    try {
      const val = JSON.parse(candidate);
      if (val !== null && val !== undefined) return val as T;
    } catch {
      // Try next candidate
    }
  }

  // Attempt extracting the outermost JSON object or array if wrapped in prose
  const firstObj = stripped.indexOf("{");
  const lastObj = stripped.lastIndexOf("}");
  const firstArr = stripped.indexOf("[");
  const lastArr = stripped.lastIndexOf("]");
  const slices: string[] = [];
  if (firstArr !== -1 && lastArr > firstArr) {
    slices.push(stripped.slice(firstArr, lastArr + 1));
  }
  if (firstObj !== -1 && lastObj > firstObj) {
    slices.push(stripped.slice(firstObj, lastObj + 1));
  }
  for (const slice of slices) {
    try {
      const val = JSON.parse(slice);
      if (val !== null && val !== undefined) return val as T;
    } catch {
      // Continue trying fallback
    }
  }

  return fallback;
}

export async function serverBatchExtractQuestions(
  files: UploadedFilePayload[]
): Promise<
  {
    questions: Partial<QuestionBankItem>[];
  } & GeminiExecutionMeta
> {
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

  const { response, ...meta } = await generateContentWithFallback(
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

  const questions = sanitizeAndParseJson<Partial<QuestionBankItem>[]>(
    response?.text || "",
    []
  );
  return {
    questions: Array.isArray(questions) ? questions : [],
    ...meta,
  };
}

export async function serverGenerateStep1Matrix(
  data: InputData,
  selectedLessonIdsList: string[],
  aiMode?: string
): Promise<{ html: string } & GeminiExecutionMeta> {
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

  **DỮ LIỆU ĐẦU VÀO (JSON GỌN):**
  ${JSON.stringify(selectedChapters)}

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

  const { response, ...meta } = await generateContentWithFallback(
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
  return {
    html: reconcileMatrixHtml(text, data, selectedLessonIdsList),
    ...meta,
  };
}

export async function serverGenerateStep2Specs(
  matrixContent: string,
  data: InputData,
  selectedLessonIdsList: string[],
  aiMode?: string
): Promise<{ html: string } & GeminiExecutionMeta> {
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

  const compactMatrix = buildCompactMatrixForSpecsPrompt(matrixContent, data);
  const matrixInputText =
    compactMatrix.length > 0 ? JSON.stringify(compactMatrix) : matrixContent;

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
  2. MA TRẬN ĐỀ THI (JSON GỌN):
  ${matrixInputText}
  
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
  3. **NỘI DUNG CỘT "Mức độ kiểm tra, đánh giá" (ĐỒNG BỘ CHUẨN GDPT 2018):**
     - PHẢI viết **đầy đủ, trọn vẹn các chỉ báo Yêu cầu cần đạt (YCCĐ)** theo đúng Chương trình GDPT 2018 cho cả 3 mức độ **Biết**, **Hiểu**, **Vận dụng** của mỗi bài học — KHÔNG tóm tắt qua loa chỉ một ý hẹp — để đảm bảo đủ không gian kiến thức cho cả Đề chính thức lẫn Đề dự phòng khai thác.
     - Phân tách rạch ròi chuẩn động từ hành vi theo 3 mức:
       * **Biết:** Chỉ ghi các chỉ báo nhận diện, nêu tên, kể tên, liệt kê khái niệm/thành phần tường minh (KHÔNG đưa "Trình bày vai trò/ý nghĩa/so sánh" vào mức Biết).
       * **Hiểu:** Ghi các chỉ báo giải thích, trình bày vai trò/ý nghĩa/tác dụng, so sánh, phân biệt, diễn giải nguyên lí/kết quả.
       * **Vận dụng:** Ghi các chỉ báo xử lý tình huống thực tế, thiết kế giải pháp; nếu là bài thực hành/mô phỏng phải nêu rõ tên phần mềm/công cụ cụ thể (ví dụ: PhET, GeoGebra, Crocodile Physics, Scratch, Excel, PowerPoint...).
     - ${subjectStr.toLowerCase().includes("tin học") ? 'ƯU TIÊN sử dụng và mở rộng đầy đủ nội dung từ "TÀI LIỆU THAM KHẢO ĐẶC TẢ MÔN TIN HỌC" ở trên nếu bài học tương ứng có trong tài liệu.' : "Dựa vào Chương trình GDPT 2018 của môn học để viết đầy đủ các chỉ báo YCCĐ chi tiết."}
     - Nếu dữ liệu đầu vào (Yêu cầu cần đạt) bị thiếu hoặc chỉ có dấu "...", bạn CÓ TRÁCH NHIỆM tự soạn thảo đầy đủ các chỉ báo Yêu cầu cần đạt chuẩn GDPT 2018 cho bài học đó dựa trên tên bài, môn học và khối lớp.
     - TUYỆT ĐỐI KHÔNG ĐƯỢC để trống hoặc chỉ ghi dấu ba chấm "...".
     - Định dạng: 
       <strong>Biết:</strong> [Đầy đủ các chỉ báo YCCĐ mức Biết]<br/>
       <strong>Hiểu:</strong> [Đầy đủ các chỉ báo YCCĐ mức Hiểu]<br/>
       <strong>Vận dụng:</strong> [Đầy đủ các chỉ báo YCCĐ mức Vận dụng]
  4. **CÁC CỘT ${activeDangList}:**
     - Điền CHÍNH XÁC mã câu hỏi (C1, C2, C13*, C17 (1.5đ)...) lấy đúng từng hàng và đúng từng dạng thức từ Ma trận sang. Giữ đúng số hàng bài học 1:1 với Ma trận và \`rowspan\` chính xác cho cột TT và Chủ đề (không tràn xuống Footer).
  5. **FOOTER (TỔNG KẾT) - KÍN KHUNG:**
     - Hiển thị đầy đủ 3 hàng footer: Tổng số câu, Tổng điểm, Tỉ lệ % (100%).
     - Ở cả 3 hàng footer, ô bên trái BẮT BUỘC dùng \`<td colspan="4" style="border:1px solid #000000; text-align:right; font-weight:bold;">\` (gộp đủ 4 cột TT, Chủ đề, Nội dung, Mức độ kiểm tra đánh giá) để bảng kín khung hình chữ nhật.
  6. KHÔNG trả về markdown fences. Bắt buộc dùng thẻ <table border="1" cellspacing="0" cellpadding="0" style="border-collapse:collapse; width:100%; table-layout:fixed; font-family:'Times New Roman', serif; font-size:9.5pt;">.
  `;

  const { response, ...meta } = await generateContentWithFallback(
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
  return {
    html: reconcileSpecsHtml(text, matrixContent, data),
    ...meta,
  };
}

export async function serverGenerateStep3Exam(
  specsContent: string,
  data: InputData,
  aiModeOrModel?: string,
  backupContext?: { officialExamHtml: string }
): Promise<{ html: string; updatedSpecsHtml?: string } & GeminiExecutionMeta> {
  const isBackupMode = Boolean(backupContext?.officialExamHtml?.trim());

  // 1. Lock 100% ground truth from Specs (+ Official Exam essay scores when in Backup mode)
  const groundTruth = resolveSpecsGroundTruth(
    specsContent,
    data,
    backupContext?.officialExamHtml
  );
  const effectiveData: InputData = {
    ...data,
    questionConfig: groundTruth.questionConfig,
    essayScoreDistribution: groundTruth.essayScoreDistribution,
  };
  const blueprint = buildExamRenderBlueprint(groundTruth);
  const activeTypes = blueprint.activeTypes;
  const activeTypeKeySet = new Set<QuestionTypeKey>(
    activeTypes.map((t) => t.key)
  );
  const totalGlobalQuestions = blueprint.totalQuestions;

  const subjectStr = effectiveData.subject || "";
  const subjectLower = subjectStr.toLowerCase();
  const isIT =
    subjectLower.includes("tin") ||
    subjectLower.includes("informatics") ||
    subjectLower.includes("công nghệ") ||
    subjectLower.includes("computer");

  const scratchInstruction = isIT
    ? `**YÊU CẦU VỀ KHỐI LỆNH SCRATCH CHUẨN SCRATCHBLOCKS 3.0 (BẮT BUỘC TUÂN THỦ TUYỆT ĐỐI):**
1. Nếu câu hỏi thuộc chủ đề "Giải quyết vấn đề với sự trợ giúp của máy tính", **BẮT BUỘC CHỈ ĐƯỢC PHÉP** dùng ngôn ngữ **SCRATCH** (tuyệt đối KHÔNG dùng Python/Pascal/C++).
2. **CẤM TUYỆT ĐỐI** tự viết thẻ \`<svg>\`, HTML/CSS giả lập, hoặc TikZ cho khối lệnh Scratch. Khi cần khối lệnh Scratch:
   - Với lời dẫn câu hỏi: điền mã lệnh Scratch thuần túy (mỗi lệnh 1 dòng) vào trường \`scratchCode\` HOẶC đặt trong \`[SCRATCH]...[/SCRATCH]\` ở \`stem\`.
   - Với đáp án A/B/C/D, mệnh đề Đúng/Sai, hoặc biểu điểm Tự luận: đặt trực tiếp trong \`[SCRATCH]...[/SCRATCH]\` (mỗi lệnh 1 dòng thuần túy, KHÔNG chèn thẻ HTML bên trong).
3. **TỪ KHÓA LỆNH CHUẨN SCRATCH 3.0 TIẾNG VIỆT:**
   - Sự kiện: \`khi bấm vào @greenFlag\`, \`khi bấm phím [trắng v]\`, \`khi bấm vào nhân vật này\`, \`khi nhận [tin1 v]\`, \`phát tin [tin1 v]\`.
   - Biến số & Danh sách: \`đặt [biến v] thành (giá_trị)\`, \`thay đổi [biến v] một lượng (1)\`, \`thêm phần tử (x) vào trong [DS v]\`, \`xóa phần tử thứ (1) của [DS v]\`, \`(phần tử thứ (1) của [DS v])\`, \`(kích thước của [DS v])\`.
   - Điều khiển: \`lặp lại (10)\`, \`liên tục\`, \`nếu <điều_kiện> thì\`, \`không thì\`, \`lặp lại cho đến khi <điều_kiện>\`, \`đợi (1) giây\`, \`dừng lại [tất cả v]\`. Mọi khối C-block PHẢI đóng bằng \`hết\` trên dòng riêng.
   - Phép toán: \`(() + ())\`, \`(() - ())\`, \`(() * ())\`, \`(() / ())\`, \`(() chia lấy dư ())\`, \`<() = ()>\`, \`<() > ()>\`, \`<() < ()>\`, \`<<> và <>>\`, \`<<> hoặc <>>\`, \`<không phải <>>\`, \`(kết hợp [a] [b])\`.
   - Chuyển động / Hiển thị / Cảm biến: \`di chuyển (10) bước\`, \`xoay @turnRight (15) độ\`, \`đi tới điểm x: (0) y: (0)\`, \`nói [nội_dung] trong (2) giây\`, \`nói [nội_dung]\`, \`hỏi [câu_hỏi] và đợi\`, \`(trả lời)\`.`
    : "";

  // Build exact per-question locked blueprint table for the AI prompt
  const typeFieldNameMap: Record<QuestionTypeKey, string> = {
    type1: "mcqQuestions (Trắc nghiệm 4 lựa chọn)",
    type2: "trueFalseQuestions (Đúng/Sai)",
    type3: "matchingQuestions (Ghép nối)",
    type4: "fillBlankQuestions (Điền khuyết)",
    essay: "essayQuestions (Tự luận)",
  };

  const sectionSummaryLines = activeTypes
    .map((t) => {
      const slots = blueprint.slotsByType.get(t.key) || [];
      if (slots.length === 0) return "";
      const rangeStr =
        slots[0].num === slots[slots.length - 1].num
          ? `Câu ${slots[0].num}`
          : `Câu ${slots[0].num} → Câu ${slots[slots.length - 1].num}`;
      const ptsDetail =
        t.key === "essay"
          ? ` — KHÓA CỨNG điểm từng câu: ${slots
              .map((s) => `Câu ${s.num}: ${s.score} điểm`)
              .join(", ")}`
          : ` (${t.pointsPerQuestion}đ/câu)`;
      return `- \`${typeFieldNameMap[t.key]}\`: BẮT BUỘC đúng **${slots.length} câu** (${rangeStr})${ptsDetail}`;
    })
    .filter(Boolean)
    .join("\n");

  const detailedBlueprintLines = blueprint.allSlots
    .map((s) => {
      const lessonPart = s.lessonName ? ` | Bài: ${s.lessonName}` : "";
      const reqPart = s.specRequirement ? ` | YCCĐ: ${s.specRequirement}` : "";
      return `  - Câu ${s.num} [${s.type}] | Mức: ${s.levelCode} (${s.levelLabel}) | Điểm khóa cứng: ${s.score}đ${lessonPart}${reqPart}`;
    })
    .join("\n");

  const compactSpecs = buildCompactSpecsForExamPrompt(
    specsContent,
    effectiveData,
    backupContext?.officialExamHtml
  );
  const compactSpecsSection =
    compactSpecs.length > 0
      ? `\n**BẢNG ĐẶC TẢ ĐÃ NÉN (JSON GỌN — KHỚP 100% MA TRẬN & ĐẶC TẢ):**\n${JSON.stringify(compactSpecs)}\n`
      : "";

  let preSelectedQuestionsText = "";
  if (
    !isBackupMode &&
    effectiveData.preSelectedQuestions &&
    effectiveData.preSelectedQuestions.length > 0
  ) {
    preSelectedQuestionsText = `\n**CÂU HỎI CHỈ ĐỊNH TỪ KHO (ƯU TIÊN ĐƯA VÀO ĐÚNG PHẦN TƯƠNG ỨNG):**\n`;
    effectiveData.preSelectedQuestions.forEach((q, idx) => {
      preSelectedQuestionsText += `- Câu chỉ định ${idx + 1} (Dạng: ${q.type}, Mức: ${q.level}): ${q.content} | Đáp án: ${q.answer || "Không có"}\n`;
    });
  }

  const wordRefText = (effectiveData.referenceFiles || [])
    .map((f: any) =>
      f.docxText
        ? `--- TÀI LIỆU THAM KHẢO (${f.name}) ---\n${f.docxText}\n--- HẾT ---`
        : ""
    )
    .filter(Boolean)
    .join("\n\n");

  const officialExamSummary = isBackupMode
    ? extractCompactExamSummaryForBackupPrompt(backupContext!.officialExamHtml)
    : "";
  const officialExtracted = isBackupMode
    ? extractOfficialQuestionsStructured(backupContext!.officialExamHtml)
    : null;
  const officialEssayBlacklist =
    isBackupMode && officialExtracted && officialExtracted.essayQuestions.length > 0
      ? officialExtracted.essayQuestions
          .map((q) => `- [TỰ LUẬN ĐỀ CHÍNH THỨC - Câu ${q.qNum}]: ${q.fullText.replace(/\n+/g, " | ")}`)
          .join("\n")
      : "";

  const backupAntiDuplicationBlock = isBackupMode
    ? `
**CHẾ ĐỘ SINH ĐỀ DỰ PHÒNG ĐỘC LẬP — BẮT BUỘC KHÁC HẲN >= 70%–100% NỘI DUNG SO VỚI ĐỀ CHÍNH THỨC:**
Bạn đang biên soạn **ĐỀ DỰ PHÒNG (ĐỀ TƯƠNG ĐƯƠNG)** cho đợt kiểm tra lại / phòng thi dự phòng trên cùng Ma trận & Bảng đặc tả.
1. **KHỚP 100% KHUNG CÂU HỎI & THANG ĐIỂM:** Sinh ĐÚNG số lượng, ĐÚNG dạng thức (tuyệt đối KHÔNG thêm dạng ngoài schema), ĐÚNG bài học, ĐÚNG mức độ nhận thức (\`NB\`, \`TH\`, \`VD\`) và ĐÚNG điểm số khóa cứng của từng câu.
2. **YÊU CẦU KHÁC BIỆT NỘI DUNG NGHIÊM NGẶT (>= 70%–100% CÂU HỎI HOÀN TOÀN MỚI):**
   - **TUYỆT ĐỐI CẤM** chỉ sửa vài từ, thay đổi 1-2 con số nhỏ, hoặc đảo thứ tự câu hỏi của Đề chính thức rồi biến thành Đề dự phòng!
   - **Ít nhất 70% đến 100% câu hỏi** (từ Trắc nghiệm, Đúng/Sai đến Ghép nối) PHẢI kiểm tra **khía cạnh kiến thức khác / góc hỏi khác / tình huống thực tế khác / ví dụ minh họa khác / đoạn lệnh Scratch mới** trong cùng Yêu cầu cần đạt của bài học đó.
   - Đổi hoàn toàn ngữ cảnh, nhân vật, đối tượng dữ liệu, bộ phương án nhiễu và câu dẫn.
3. **BẮT BUỘC ĐỔI MỚI 100% TẤT CẢ CÁC CÂU TỰ LUẬN (0% SAO CHÉP):**
   - **TUYỆT ĐỐI CẤM** lấy lại y nguyên hoặc viết na ná bài toán/tình huống Tự luận của Đề chính thức!
   - Phải nghĩ ra **BÀI TOÁN HOÀN TOÀN MỚI** (chủ đề thực tế mới, dữ liệu đầu vào/đầu ra mới, thuật toán/kịch bản Scratch mới, yêu cầu phân tích mới) có cùng mức độ nhận thức và đúng điểm khóa cứng.
4. **ĐỒNG BỘ 2 CHIỀU BẢNG ĐẶC TẢ (\`updatedSpecDescriptions\`):**
   - Nếu câu hỏi ở Đề dự phòng khai thác một khía cạnh YCCĐ mới hợp lệ theo Chương trình GDPT 2018 của bài học mà dòng \`yeuCauCanDat\` hiện tại trong Bảng đặc tả chưa nêu tường minh, hãy điền bổ sung ngắn gọn vào trường \`updatedSpecDescriptions\` đúng \`lessonName\` và mức độ (\`bietAddition\`, \`hieuAddition\` hoặc \`vanDungAddition\`) để hệ thống tự động cập nhật đồng bộ Bảng đặc tả.
${
  officialEssayBlacklist
    ? `\n**CÁC CÂU TỰ LUẬN ĐỀ CHÍNH THỨC (DANH SÁCH ĐEN — CẤM LẤY LẠI DƯỚI MỌI HÌNH THỨC):**\n${officialEssayBlacklist}\n`
    : ""
}
**TOÀN BỘ NỘI DUNG ĐỀ CHÍNH THỨC CẦN TRÁNH TRÙNG LẶP (BLACKLIST):**
\`\`\`
${officialExamSummary}
\`\`\`
`
    : "";

  const prompt = `
Hãy biên soạn dữ liệu JSON cho **${isBackupMode ? "ĐỀ DỰ PHÒNG (TƯƠNG ĐƯƠNG)" : "ĐỀ THI CHÍNH THỨC"}** môn **${subjectStr}**, khối **${effectiveData.grade || ""}**, loại đề **${effectiveData.examType || "Định kỳ"}** (${effectiveData.duration || 45} phút).
${compactSpecsSection}
**KHUNG CÂU HỎI KHÓA CỨNG (BẮT BUỘC KHỚP 100% — TỔNG ${totalGlobalQuestions} CÂU):**
${sectionSummaryLines}

**DANH SÁCH CHI TIẾT TỪNG CÂU HỎI (1 → ${totalGlobalQuestions}):**
${detailedBlueprintLines}
${backupAntiDuplicationBlock}
${wordRefText ? `\n**TÀI LIỆU THAM KHẢO WORD:**\n${wordRefText}\n` : ""}
${effectiveData.additionalNotes ? `\n**GHI CHÚ BỔ SUNG TỪ GIÁO VIÊN (BẮT BUỘC TUÂN THỦ):**\n${effectiveData.additionalNotes}\n` : ""}
${preSelectedQuestionsText}
${scratchInstruction}

**QUY TẮC CHẤT LƯỢNG CHUYÊN MÔN & ĐỊNH DẠNG JSON (BẮT BUỘC TUÂN THỦ):**
1. **KHÔNG VIẾT HTML BẢNG BIỂU:** Chỉ trả về dữ liệu JSON sạch đúng theo schema. Hệ thống sẽ tự động render toàn bộ khung đề, bảng điền đáp án Phần I, bảng Đúng/Sai, bảng Ghép nối 2 cột × 5 hàng và Hướng dẫn chấm.
2. **KHÔNG LẶP TIỀN TỐ:** Trong \`stem\` KHÔNG viết \`Câu 1.\`, \`(NB - Bài 2)\` hay \`(2.0 điểm)\`; trong \`optionA..D\` KHÔNG viết \`A.\`..\`D.\`; trong \`statements[].text\` KHÔNG viết \`a)\`..\`d)\`; trong \`columnA[].text\` KHÔNG viết \`1.\`..\`4.\`; trong \`columnB[].text\` KHÔNG viết \`A.\`..\`D.\`. Không gõ lặp từ/lặp chữ trong tiếng Việt (như "ngắn ngắn gọn", "được được").
3. **ĐÚNG MỨC ĐỘ NHẬN THỨC (RÀNG BUỘC CHUYÊN MÔN NGHIÊM NGẶT):**
   - **NB (Nhận biết):** Chỉ hỏi ghi nhớ/nhận diện khái niệm, đặc điểm, thao tác/công cụ tường minh đúng YCCĐ mức Biết. **TUYỆT ĐỐI KHÔNG** hỏi dạng "Trình bày vai trò/ý nghĩa/tác dụng" hay phân tích sâu ở câu NB (đó là mức Hiểu).
   - **TH (Thông hiểu):** Yêu cầu giải thích bản chất, trình bày vai trò/ý nghĩa, so sánh, phân biệt, diễn giải kết quả hoặc tìm lỗi sai đúng YCCĐ mức Hiểu.
   - **VD (Vận dụng):** Gắn tình huống thực tế/học tập cụ thể, xử lý dữ liệu hoặc thiết kế thuật toán/giải pháp đúng YCCĐ mức Vận dụng. Đặc biệt với **bài học thực hành / phần mềm mô phỏng**, câu hỏi Vận dụng BẮT BUỘC phải gắn với tình huống thao tác cụ thể và nêu đúng tên phần mềm (ví dụ: PhET, GeoGebra, Crocodile Physics, Scratch, Excel...).
4. **RÀNG BUỘC PHẦN ĐÚNG/SAI (TUYỆT ĐỐI KHÔNG VI PHẠM):**
   - Mỗi câu hỏi Đúng/Sai có đúng 4 mệnh đề \`a\`, \`b\`, \`c\`, \`d\`.
   - **BẮT BUỘC** có ít nhất 1 mệnh đề \`isTrue: true\` và ít nhất 1 mệnh đề \`isTrue: false\` (chỉ chấp nhận tỷ lệ **2 Đúng - 2 Sai**, **3 Đúng - 1 Sai**, hoặc **1 Đúng - 3 Sai**).
   - **TUYỆT ĐỐI CẤM** cả 4 mệnh đề đều \`true\` hoặc cả 4 mệnh đề đều \`false\`.
5. **RÀNG BUỘC PHẦN GHÉP NỐI:**
   - Đúng 4 mục ở \`columnA\` (index 1..4) và 4 mục ở \`columnB\` (label A..D, đã xáo trộn thứ tự so với Cột A).
   - \`correctPairs\` gồm đủ 4 cặp ghép nối 1-1 chính xác.
6. **RÀNG BUỘC PHẦN TỰ LUẬN:**
   - Mỗi câu Tự luận PHẢI có \`gradingRubric\` chia nhỏ đến \`0.25\` hoặc \`0.5\` điểm sao cho **tổng điểm của các bước trong \`gradingRubric\` bằng CHÍNH XÁC điểm đã khóa cứng của câu đó** (ví dụ câu 2.0 điểm thì tổng rubric = 2.0; câu 1.0 điểm thì tổng rubric = 1.0).
`;

  let contents: any = prompt;
  const supportedInlineFiles = (effectiveData.referenceFiles || []).filter(
    (f: any) => {
      if (!f?.base64) return false;
      const lower = (f.name || "").toLowerCase();
      return !(
        lower.endsWith(".docx") ||
        lower.endsWith(".doc") ||
        lower.endsWith(".xlsx") ||
        lower.endsWith(".xls")
      );
    }
  );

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

  let finalSystemInstruction =
    SYSTEM_INSTRUCTION +
    "\n\nBẮT BUỘC: Chỉ xuất dữ liệu JSON đúng schema. Tuyệt đối không sinh thêm dạng câu hỏi không có trong schema. Trong câu Đúng/Sai (a,b,c,d), bắt buộc có ít nhất 1 mệnh đề Đúng (true) và ít nhất 1 mệnh đề Sai (false).";
  if (isBackupMode) {
    finalSystemInstruction +=
      "\nBẮT BUỘC KHI TẠO ĐỀ DỰ PHÒNG: Ít nhất 70%–100% nội dung câu hỏi phải KHÁC HẲN Đề chính thức (không được chỉ sửa vài từ hay đảo thứ tự câu). Đặc biệt 100% câu Tự luận phải là bài toán/tình huống/kịch bản Scratch MỚI HOÀN TOÀN, tuyệt đối không lấy lại đề tự luận cũ.";
  }

  const temp =
    typeof effectiveData.temperature === "number" &&
    Number.isFinite(effectiveData.temperature)
      ? Math.min(1, Math.max(0, effectiveData.temperature))
      : isBackupMode
        ? 0.85
        : 0.6;

  const responseSchema = buildExamResponseSchema(activeTypeKeySet, isBackupMode);
  const requestConfig = {
    systemInstruction: finalSystemInstruction,
    temperature: temp,
    responseMimeType: "application/json",
    responseSchema,
  };

  const firstRun = await generateContentWithFallback(
    aiModeOrModel,
    "exam",
    contents,
    requestConfig
  );

  let parsed = sanitizeAndParseJson<StructuredExamJson | null>(
    firstRun.response.text || "",
    null
  );
  let validation = validateStructuredExamJson(parsed, blueprint);
  let distinctCheck = isBackupMode
    ? validateBackupExamDistinctness(
        parsed,
        blueprint,
        backupContext!.officialExamHtml
      )
    : null;
  let finalMeta: GeminiExecutionMeta = {
    modelUsed: firstRun.modelUsed,
    modelDisplayName: firstRun.modelDisplayName,
    thinkingLevel: firstRun.thinkingLevel,
    thinkingLabel: firstRun.thinkingLabel,
    modeLabel: firstRun.modeLabel,
  };

  const scoreCandidate = (
    p: StructuredExamJson | null,
    v: ReturnType<typeof validateStructuredExamJson>,
    d: ReturnType<typeof validateBackupExamDistinctness> | null
  ): number => {
    if (!p) return -10000;
    let score = 0;
    if (v.valid) score += 500;
    else score -= v.issues.length * 40;
    if (d) {
      if (d.allEssaysDistinct) score += 300;
      else score -= d.overlappingEssays.length * 250;
      if (d.meets70PercentRule) score += 200;
      score += d.distinctPercent * 2;
    }
    return score;
  };

  // Up to 2 automatic targeted repair retries if JSON structure/TF ratio fails OR Backup Exam overlaps Official Exam (>30% or any Essay)
  const maxRepairAttempts = isBackupMode ? 2 : 1;
  for (let attempt = 0; attempt < maxRepairAttempts; attempt++) {
    const needsStructuralRepair = !parsed || !validation.valid;
    const needsDistinctnessRepair = Boolean(distinctCheck && !distinctCheck.passed);
    if (!needsStructuralRepair && !needsDistinctnessRepair) {
      break;
    }

    const repairSections: string[] = [];
    if (needsStructuralRepair) {
      const issueSummary = validation.issues
        .slice(0, 12)
        .map((i) => `- ${i.message}`)
        .join("\n");
      repairSections.push(
        `**1. LỖI CẤU TRÚC / TỶ LỆ ĐÚNG-SAI CẦN SỬA NGAY:**\n${issueSummary}\n- Đảm bảo đủ chính xác số câu của từng phần.\n- MỖI câu Đúng/Sai (a, b, c, d) BẮT BUỘC có ít nhất 1 mệnh đề \`isTrue: true\` và 1 mệnh đề \`isTrue: false\` (CẤM 4 Đúng hoặc 4 Sai).`
      );
    }

    if (needsDistinctnessRepair && distinctCheck) {
      const overlapLines = distinctCheck.overlappingQuestions
        .slice(0, 18)
        .map(
          (o) =>
            `- **Câu ${o.backupQNum} (${o.type === "essay" ? "TỰ LUẬN — BẮT BUỘC ĐỔI 100%" : o.type})** đang bị trùng/giống tới ${Math.round(o.similarity * 100)}% với Câu ${o.matchedOfficialQNum} của Đề chính thức ("${o.officialPreview}...")`
        )
        .join("\n");
      repairSections.push(
        `**2. VI PHẠM CHỐNG TRÙNG LẶP ĐỀ DỰ PHÒNG (HIỆN MỚI KHÁC ${distinctCheck.distinctPercent}%, YÊU CẦU BẮT BUỘC >= 70% VÀ 100% CÂU TỰ LUẬN KHÁC HOÀN TOÀN):**
Các câu bị phát hiện giống/na ná Đề chính thức gồm:
${overlapLines}

**MỆNH LỆNH BẮT BUỘC KHI VIẾT LẠI:**
- **VIẾT MỚI HOÀN TOÀN 100%** tất cả các câu bị liệt kê ở trên (đặc biệt MỌI câu Tự luận bị trùng).
- Tuyệt đối KHÔNG giữ lại ngữ cảnh, bài toán, số liệu, tình huống, nhân vật, đoạn mã Scratch hay câu dẫn cũ; hãy chọn một góc kiến thức khác / bài toán thực tiễn hoàn toàn khác trong cùng Yêu cầu cần đạt của bài học đó.
- Giữ nguyên những câu đã đạt độ khác biệt tốt và trả về TOÀN BỘ JSON hoàn chỉnh đủ ${totalGlobalQuestions} câu.`
      );
    }

    const repairPrompt = `${prompt}

**YÊU CẦU SỬA LỖI HẬU KIỂM LẦN ${attempt + 1} (BẮT BUỘC KHẮC PHỤC TRIỆT ĐỂ):**
${repairSections.join("\n\n")}`;

    try {
      const retryContents =
        typeof contents === "string"
          ? repairPrompt
          : {
              ...contents,
              parts: [
                ...(contents.parts || []).slice(0, -1),
                { text: repairPrompt },
              ],
            };
      const retryRun = await generateContentWithFallback(
        aiModeOrModel,
        "exam",
        retryContents,
        requestConfig
      );
      const retryParsed = sanitizeAndParseJson<StructuredExamJson | null>(
        retryRun.response.text || "",
        null
      );
      if (retryParsed) {
        const retryValidation = validateStructuredExamJson(
          retryParsed,
          blueprint
        );
        const retryDistinct = isBackupMode
          ? validateBackupExamDistinctness(
              retryParsed,
              blueprint,
              backupContext!.officialExamHtml
            )
          : null;

        if (
          scoreCandidate(retryParsed, retryValidation, retryDistinct) >
          scoreCandidate(parsed, validation, distinctCheck)
        ) {
          parsed = retryParsed;
          validation = retryValidation;
          distinctCheck = retryDistinct;
          finalMeta = {
            modelUsed: retryRun.modelUsed,
            modelDisplayName: retryRun.modelDisplayName,
            thinkingLevel: retryRun.thinkingLevel,
            thinkingLabel: retryRun.thinkingLabel,
            modeLabel: retryRun.modeLabel,
          };
        }
      }
    } catch {
      break;
    }
  }

  if (!parsed) {
    throw new Error(
      "AI không trả về dữ liệu đề thi đúng cấu trúc JSON. Vui lòng thử tạo lại đề thi."
    );
  }

  const renderedHtml = renderExamFromJson(parsed, blueprint, effectiveData);

  let updatedSpecsHtml: string | undefined;
  if (
    isBackupMode &&
    Array.isArray(parsed.updatedSpecDescriptions) &&
    parsed.updatedSpecDescriptions.length > 0
  ) {
    const merged = mergeBackupSpecUpdatesIntoSpecsHtml(
      specsContent,
      parsed.updatedSpecDescriptions
    );
    if (merged.didUpdate) {
      updatedSpecsHtml = merged.updatedSpecsHtml;
    }
  }

  return {
    html: renderedHtml,
    ...(updatedSpecsHtml ? { updatedSpecsHtml } : {}),
    ...finalMeta,
  };
}

export async function serverGenerateBackupExam(
  specsContent: string,
  officialExamHtml: string,
  data: InputData,
  aiModeOrModel?: string
): Promise<{ html: string; updatedSpecsHtml?: string } & GeminiExecutionMeta> {
  const backupExamCode =
    !data.examCode || data.examCode.trim() === "101" ? "201" : data.examCode;
  return serverGenerateStep3Exam(
    specsContent,
    {
      ...data,
      examCode: backupExamCode,
    },
    aiModeOrModel,
    { officialExamHtml }
  );
}
