import express from "express";
import path from "path";
import fs from "fs";
import {
  serverBatchExtractQuestions,
  serverConvertMatrixFileToHtml,
  serverExtractInfoFromDocuments,
  serverGenerateStep1Matrix,
  serverGenerateStep2Specs,
  serverGenerateStep3Exam,
  type UploadedFilePayload,
} from "./server/gemini.ts";

// Load local .env file if present (Node 22+ native support; no-op if absent)
try {
  if (typeof process.loadEnvFile === "function" && fs.existsSync(".env")) {
    process.loadEnvFile(".env");
  }
} catch {
  // Ignore if .env is not present; runtime injects env vars directly
}

const MAX_FILES_PER_REQUEST = 20;

function formatApiError(err: any, fallbackMessage: string): {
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
    status === 403 ||
    rawMessage.includes("PERMISSION_DENIED") ||
    rawMessage.includes("API_KEY_INVALID")
  ) {
    return {
      status: 403,
      message:
        "API Key không hợp lệ hoặc chưa đủ quyền. Vui lòng kiểm tra lại API Key trong mục Settings > Secrets.",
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
    return { status: status >= 400 && status < 600 ? status : 500, message: rawMessage };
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

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: "50mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  app.post("/api/gemini/convert-matrix", async (req, res) => {
    try {
      const { file } = req.body || {};
      if (!isValidFilePayload(file)) {
        return res
          .status(400)
          .json({ error: "Thiếu dữ liệu file ma trận hợp lệ." });
      }
      const html = await serverConvertMatrixFileToHtml(file);
      return res.json({ html });
    } catch (err: any) {
      console.error("Error in /api/gemini/convert-matrix:", err);
      const { status, message } = formatApiError(
        err,
        "Lỗi xử lý file ma trận."
      );
      return res.status(status).json({ error: message });
    }
  });

  app.post("/api/gemini/extract-info", async (req, res) => {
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
      return res.json(result);
    } catch (err: any) {
      console.error("Error in /api/gemini/extract-info:", err);
      const { status, message } = formatApiError(
        err,
        "Lỗi phân tích tài liệu."
      );
      return res.status(status).json({ error: message });
    }
  });

  app.post("/api/gemini/batch-extract-questions", async (req, res) => {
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
      const questions = await serverBatchExtractQuestions(files);
      return res.json({ questions });
    } catch (err: any) {
      console.error("Error in /api/gemini/batch-extract-questions:", err);
      const { status, message } = formatApiError(
        err,
        "Lỗi trích xuất danh sách câu hỏi."
      );
      return res.status(status).json({ error: message });
    }
  });

  app.post("/api/gemini/matrix", async (req, res) => {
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
      const html = await serverGenerateStep1Matrix(
        data,
        selectedLessonIds,
        aiMode
      );
      return res.json({ html });
    } catch (err: any) {
      console.error("Error in /api/gemini/matrix:", err);
      const { status, message } = formatApiError(err, "Lỗi API Gemini.");
      return res.status(status).json({ error: message });
    }
  });

  app.post("/api/gemini/specs", async (req, res) => {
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
      const html = await serverGenerateStep2Specs(
        matrixContent,
        data,
        selectedLessonIds,
        aiMode
      );
      return res.json({ html });
    } catch (err: any) {
      console.error("Error in /api/gemini/specs:", err);
      const { status, message } = formatApiError(err, "Lỗi API Gemini.");
      return res.status(status).json({ error: message });
    }
  });

  app.post("/api/gemini/exam", async (req, res) => {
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
      const html = await serverGenerateStep3Exam(
        specsContent,
        data,
        aiMode || modelName
      );
      return res.json({ html });
    } catch (err: any) {
      console.error("Error in /api/gemini/exam:", err);
      const { status, message } = formatApiError(err, "Lỗi API Gemini.");
      return res.status(status).json({ error: message });
    }
  });

  // Ensure unknown /api/* requests always get JSON 404
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "API route not found" });
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.use((req, res, next) => {
      if (req.method === "GET" && !req.path.startsWith("/api/")) {
        return res.sendFile(path.join(distPath, "index.html"));
      }
      return next();
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
