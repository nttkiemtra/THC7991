import express, { type Express } from "express";
import {
  getValidModels,
  serverBatchExtractQuestions,
  serverConvertMatrixFileToHtml,
  serverExtractInfoFromDocuments,
  serverGenerateBackupExam,
  serverGenerateStep1Matrix,
  serverGenerateStep2Specs,
  serverGenerateStep3Exam,
  type UploadedFilePayload,
} from "./gemini.ts";

const MAX_FILES_PER_REQUEST = 20;

export function formatApiError(
  err: any,
  fallbackMessage: string
): {
  status: number;
  message: string;
} {
  const rawMessage = typeof err?.message === "string" ? err.message : "";
  const status =
    typeof err?.status === "number"
      ? err.status
      : typeof err?.statusCode === "number"
        ? err.statusCode
        : 500;

  if (
    status === 504 ||
    status === 408 ||
    err?.name === "AbortError" ||
    rawMessage.toLowerCase().includes("timed out")
  ) {
    return {
      status: 504,
      message:
        "Máy chủ AI xử lý quá thời gian (đã tự động chuyển mô hình dự phòng). Vui lòng thử lại hoặc chọn chế độ 'Tiết kiệm & Nhanh (Ưu tiên Flash)'.",
    };
  }
  if (
    status === 403 ||
    rawMessage.includes("PERMISSION_DENIED") ||
    rawMessage.includes("API_KEY_INVALID")
  ) {
    return {
      status: 403,
      message:
        "API Key không hợp lệ hoặc chưa đủ quyền. Vui lòng kiểm tra lại GEMINI_API_KEY trên máy chủ.",
    };
  }
  if (status === 429 || rawMessage.includes("RESOURCE_EXHAUSTED")) {
    const isFreeTierLimit =
      rawMessage.includes("free_tier") || rawMessage.includes("limit: 0");
    return {
      status: 429,
      message: isFreeTierLimit
        ? "Hệ thống đã thử chuyển đổi sang mô hình dự phòng nhưng API Key hiện tại đã hết hạn mức Free Tier. Vui lòng thử lại sau hoặc chuyển sang chế độ 'Tiết kiệm & Nhanh (Ưu tiên Flash)'."
        : "Đã vượt quá giới hạn lượt gọi AI. Vui lòng đợi giây lát rồi thử lại hoặc chuyển sang chế độ 'Tiết kiệm & Nhanh (Ưu tiên Flash)'.",
    };
  }
  if (rawMessage) {
    return {
      status: status >= 400 && status < 600 ? status : 500,
      message: rawMessage,
    };
  }
  return { status: 500, message: fallbackMessage };
}

function isValidFilePayload(file: any): file is UploadedFilePayload {
  return (
    file !== null &&
    typeof file === "object" &&
    typeof file.name === "string" &&
    file.name.length > 0 &&
    typeof file.type === "string" &&
    (typeof file.base64 === "string" || typeof file.docxText === "string")
  );
}

export async function handleHealth(_req: any, res: any) {
  return res.status(200).json({
    status: "ok",
    hasGeminiKey: Boolean(process.env.GEMINI_API_KEY),
  });
}

export async function handleGetModels(req: any, res: any) {
  if (req.method && req.method !== "GET") {
    return res.status(405).json({ error: "Method Not Allowed" });
  }
  try {
    const force = req.query?.refresh === "1";
    const catalog = await getValidModels(force);
    return res.status(200).json(catalog);
  } catch (err: any) {
    console.error("Error in /api/gemini/models:", err);
    const { status, message } = formatApiError(
      err,
      "Không thể lấy danh sách model AI khả dụng."
    );
    return res.status(status).json({ error: message });
  }
}

export async function handleConvertMatrix(req: any, res: any) {
  if (req.method && req.method !== "POST") {
    return res.status(405).json({ error: "Method Not Allowed" });
  }
  try {
    const { file } = req.body || {};
    if (!isValidFilePayload(file)) {
      return res
        .status(400)
        .json({ error: "Thiếu dữ liệu file ma trận hợp lệ." });
    }
    const result = await serverConvertMatrixFileToHtml(file);
    return res.status(200).json(result);
  } catch (err: any) {
    console.error("Error in /api/gemini/convert-matrix:", err);
    const { status, message } = formatApiError(
      err,
      "Lỗi xử lý file ma trận."
    );
    return res.status(status).json({ error: message });
  }
}

export async function handleExtractInfo(req: any, res: any) {
  if (req.method && req.method !== "POST") {
    return res.status(405).json({ error: "Method Not Allowed" });
  }
  try {
    const { files } = req.body || {};
    if (
      !Array.isArray(files) ||
      files.length === 0 ||
      files.length > MAX_FILES_PER_REQUEST ||
      !files.every(isValidFilePayload)
    ) {
      return res
        .status(400)
        .json({ error: "Danh sách tài liệu tải lên không hợp lệ." });
    }
    const result = await serverExtractInfoFromDocuments(files);
    return res.status(200).json(result);
  } catch (err: any) {
    console.error("Error in /api/gemini/extract-info:", err);
    const { status, message } = formatApiError(
      err,
      "Lỗi phân tích tài liệu."
    );
    return res.status(status).json({ error: message });
  }
}

export async function handleBatchExtractQuestions(req: any, res: any) {
  if (req.method && req.method !== "POST") {
    return res.status(405).json({ error: "Method Not Allowed" });
  }
  try {
    const { files } = req.body || {};
    if (
      !Array.isArray(files) ||
      files.length === 0 ||
      files.length > MAX_FILES_PER_REQUEST ||
      !files.every(isValidFilePayload)
    ) {
      return res
        .status(400)
        .json({ error: "Danh sách file câu hỏi không hợp lệ." });
    }
    const result = await serverBatchExtractQuestions(files);
    return res.status(200).json(result);
  } catch (err: any) {
    console.error("Error in /api/gemini/batch-extract-questions:", err);
    const { status, message } = formatApiError(
      err,
      "Lỗi trích xuất danh sách câu hỏi."
    );
    return res.status(status).json({ error: message });
  }
}

export async function handleGenerateMatrix(req: any, res: any) {
  if (req.method && req.method !== "POST") {
    return res.status(405).json({ error: "Method Not Allowed" });
  }
  try {
    const { data, selectedLessonIds, aiMode } = req.body || {};
    if (
      !data ||
      typeof data !== "object" ||
      !data.questionConfig ||
      !Array.isArray(selectedLessonIds)
    ) {
      return res
        .status(400)
        .json({ error: "Dữ liệu đầu vào để tạo ma trận không hợp lệ." });
    }
    const result = await serverGenerateStep1Matrix(
      data,
      selectedLessonIds,
      aiMode
    );
    return res.status(200).json(result);
  } catch (err: any) {
    console.error("Error in /api/gemini/matrix:", err);
    const { status, message } = formatApiError(err, "Lỗi API Gemini.");
    return res.status(status).json({ error: message });
  }
}

export async function handleGenerateSpecs(req: any, res: any) {
  if (req.method && req.method !== "POST") {
    return res.status(405).json({ error: "Method Not Allowed" });
  }
  try {
    const { matrixContent, data, selectedLessonIds, aiMode } = req.body || {};
    if (
      typeof matrixContent !== "string" ||
      !data ||
      typeof data !== "object" ||
      !Array.isArray(selectedLessonIds)
    ) {
      return res
        .status(400)
        .json({ error: "Dữ liệu đầu vào để tạo bảng đặc tả không hợp lệ." });
    }
    const result = await serverGenerateStep2Specs(
      matrixContent,
      data,
      selectedLessonIds,
      aiMode
    );
    return res.status(200).json(result);
  } catch (err: any) {
    console.error("Error in /api/gemini/specs:", err);
    const { status, message } = formatApiError(err, "Lỗi API Gemini.");
    return res.status(status).json({ error: message });
  }
}

export async function handleGenerateExam(req: any, res: any) {
  if (req.method && req.method !== "POST") {
    return res.status(405).json({ error: "Method Not Allowed" });
  }
  try {
    const { specsContent, data, aiMode, modelName } = req.body || {};
    if (
      typeof specsContent !== "string" ||
      !data ||
      typeof data !== "object" ||
      !data.questionConfig
    ) {
      return res
        .status(400)
        .json({ error: "Dữ liệu đầu vào để sinh đề thi không hợp lệ." });
    }
    const result = await serverGenerateStep3Exam(
      specsContent,
      data,
      aiMode || modelName
    );
    return res.status(200).json(result);
  } catch (err: any) {
    console.error("Error in /api/gemini/exam:", err);
    const { status, message } = formatApiError(err, "Lỗi API Gemini.");
    return res.status(status).json({ error: message });
  }
}

export async function handleGenerateBackupExam(req: any, res: any) {
  if (req.method && req.method !== "POST") {
    return res.status(405).json({ error: "Method Not Allowed" });
  }
  try {
    const { specsContent, officialExamHtml, data, aiMode, modelName } =
      req.body || {};
    if (
      typeof specsContent !== "string" ||
      typeof officialExamHtml !== "string" ||
      !officialExamHtml.trim() ||
      !data ||
      typeof data !== "object" ||
      !data.questionConfig
    ) {
      return res.status(400).json({
        error:
          "Dữ liệu đầu vào để tạo Đề dự phòng không hợp lệ (thiếu Bảng đặc tả hoặc Đề chính thức).",
      });
    }
    const result = await serverGenerateBackupExam(
      specsContent,
      officialExamHtml,
      data,
      aiMode || modelName
    );
    return res.status(200).json(result);
  } catch (err: any) {
    console.error("Error in /api/gemini/backup-exam:", err);
    const { status, message } = formatApiError(err, "Lỗi API Gemini.");
    return res.status(status).json({ error: message });
  }
}

/**
 * Registers all /api/* routes on an Express application.
 */
export function registerApiRoutes(app: Express): void {
  app.use((req, _res, next) => {
    if (
      req.body !== undefined &&
      req.body !== null &&
      typeof req.body === "object" &&
      !(req as any)._body
    ) {
      (req as any)._body = true;
    }
    next();
  });

  app.use(express.json({ limit: "50mb" }));

  app.get("/api/health", handleHealth);
  app.get("/api/gemini/models", handleGetModels);
  app.post("/api/gemini/convert-matrix", handleConvertMatrix);
  app.post("/api/gemini/extract-info", handleExtractInfo);
  app.post("/api/gemini/batch-extract-questions", handleBatchExtractQuestions);
  app.post("/api/gemini/matrix", handleGenerateMatrix);
  app.post("/api/gemini/specs", handleGenerateSpecs);
  app.post("/api/gemini/exam", handleGenerateExam);
  app.post("/api/gemini/backup-exam", handleGenerateBackupExam);

  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "API route not found" });
  });
}

export function createApiApp(): Express {
  const app = express();
  registerApiRoutes(app);
  return app;
}
