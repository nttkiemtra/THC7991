import mammoth from "mammoth";
import { InputData, QuestionBankItem } from "../types";

export type AIModeId = "smart-auto" | "pro-priority" | "flash-economy";
export type AITaskType = "matrix" | "specs" | "exam" | "extract";

export interface AIModeOption {
  id: AIModeId;
  label: string;
  shortLabel: string;
  badge: string;
  description: string;
  isDefault?: boolean;
}

export interface ModelRoutingPlan {
  mode: AIModeId;
  task: AITaskType;
  primaryModels: string[];
  fallbackModels: string[];
  highThinkingOnFallback: boolean;
}

export const DEFAULT_AI_MODE: AIModeId = "smart-auto";

export const AI_MODE_OPTIONS: AIModeOption[] = [
  {
    id: "smart-auto",
    label: "[Mặc định] Tự động thông minh (Nhanh, ổn định & Chống quá giờ)",
    shortLabel: "✨ Tự động thông minh (Mặc định)",
    badge: "Khuyên dùng",
    description:
      "Ưu tiên dòng Flash thế hệ mới với mức suy luận thích ứng theo từng bước (siêu nhanh cho Ma trận & Đặc tả, suy luận cân bằng khi soạn Đề thi) giúp hoàn thành nhanh, hạn chế tối đa lỗi quá giờ (504) và lỗi 429.",
    isDefault: true,
  },
  {
    id: "pro-priority",
    label: "Chuyên sâu (Ưu tiên Pro - Cần API Key trả phí/còn hạn mức)",
    shortLabel: "🧠 Chuyên sâu (Ưu tiên Pro)",
    badge: "Pro",
    description:
      "Ưu tiên các mô hình Pro cho Ma trận, Đặc tả và Đề thi. Nếu Pro phản hồi chậm quá ngưỡng hoặc gặp lỗi 429, hệ thống tự động chuyển nhanh sang Flash để không bị lỗi 504.",
  },
  {
    id: "flash-economy",
    label: "Tiết kiệm & Nhanh (Ưu tiên Flash Lite / Flash)",
    shortLabel: "⚡ Tiết kiệm & Nhanh (Ưu tiên Flash)",
    badge: "Nhanh",
    description:
      "Tối ưu tốc độ phản hồi nhanh nhất và tiết kiệm hạn mức API tối đa bằng các mô hình Flash nhẹ cho toàn bộ quy trình.",
  },
];

export function normalizeAIMode(value?: string | null): AIModeId {
  if (
    value === "smart-auto" ||
    value === "pro-priority" ||
    value === "flash-economy"
  ) {
    return value;
  }
  if (value && /pro|neon/i.test(value)) {
    return "pro-priority";
  }
  if (value && /flash-lite|economy/i.test(value)) {
    return "flash-economy";
  }
  return DEFAULT_AI_MODE;
}

export function resolveModelRoutingPlan(
  modeOrLegacy?: string | null,
  task: AITaskType = "exam"
): ModelRoutingPlan {
  const mode = normalizeAIMode(modeOrLegacy);

  if (mode === "pro-priority") {
    if (task === "extract") {
      return {
        mode,
        task,
        primaryModels: ["gemini-2.5-flash", "gemini-4-hydrogen"],
        fallbackModels: ["gemini-3.1-flash-lite", "gemini-flash-latest"],
        highThinkingOnFallback: false,
      };
    }
    return {
      mode,
      task,
      primaryModels: ["gemini-2.5-pro", "gemini-3.1-pro-preview", "gemini-4-neon"],
      fallbackModels: [
        "gemini-2.5-flash",
        "gemini-4-hydrogen",
        "gemini-3.1-flash-lite",
        "gemini-flash-latest",
      ],
      highThinkingOnFallback: task === "exam",
    };
  }

  if (mode === "flash-economy") {
    return {
      mode,
      task,
      primaryModels:
        task === "exam"
          ? ["gemini-2.5-flash", "gemini-4-hydrogen", "gemini-3.1-flash-lite"]
          : ["gemini-3.1-flash-lite", "gemini-2.5-flash", "gemini-4-hydrogen"],
      fallbackModels: ["gemini-flash-latest"],
      highThinkingOnFallback: false,
    };
  }

  // Default: smart-auto (Flash-first with adaptive thinking to prevent 504 timeouts)
  return {
    mode,
    task,
    primaryModels: ["gemini-2.5-flash", "gemini-4-hydrogen"],
    fallbackModels: ["gemini-3.1-flash-lite", "gemini-flash-latest"],
    highThinkingOnFallback: task === "exam",
  };
}

export const SCRATCHBLOCKS_SYSTEM_PROMPT = `
QUY TẮC BẮT BUỘC KHI SOẠN CÂU HỎI LẬP TRÌNH SCRATCH (CHUẨN SCRATCHBLOCKS 3.0):
- CẤM AI tự vẽ thẻ <svg>, dùng TikZ, hoặc tự ghép HTML/CSS cho khối lệnh Scratch.
- BẮT BUỘC viết mã khối lệnh nằm trọn trong thẻ đánh dấu [SCRATCH]...[/SCRATCH] theo đúng cú pháp chuẩn của scratchblocks 3.0 (hỗ trợ tiếng Việt và tiếng Anh), kể cả khi khối lệnh nằm trong đề bài, trong các phương án A, B, C, D, bảng Đúng/Sai hoặc Hướng dẫn chấm.

1. BẮT BUỘC DÙNG ĐÚNG TỪ KHÓA LỆNH CHUẨN SCRATCH 3.0 (TUYỆT ĐỐI KHÔNG TỰ BỊA TỪ GẦN NGHĨA):
- Sự kiện (màu vàng): \`khi bấm vào @greenFlag\`, \`khi bấm phím [trắng v]\`, \`khi bấm vào nhân vật này\`, \`khi nhận [tin1 v]\`, \`phát tin [tin1 v]\`, \`phát tin [tin1 v] và đợi\`.
- Biến số & Danh sách (màu cam):
  + Biến số: \`đặt [tên_biến v] thành (giá_trị)\`, \`thay đổi [tên_biến v] một lượng (giá_trị)\` (TUYỆT ĐỐI KHÔNG viết "tăng biến..." hay "gán biến..."), \`hiện biến số [tên_biến v]\`, \`ẩn biến số [tên_biến v]\`.
  + Danh sách: \`thêm phần tử (giá_trị) vào trong [danh_sách v]\`, \`xóa phần tử thứ (1) của [danh_sách v]\`, \`Xóa hết tất cả trong liệt kê [danh_sách v]\`, \`thêm phần tử (giá_trị) tại vị trí (1) của [danh_sách v]\`, \`thay thế phần tử thứ (1) của danh sách [danh_sách v] bằng (giá_trị)\`, \`(phần tử thứ (1) của [danh_sách v])\`, \`(kích thước của [danh_sách v])\`, \`<[danh_sách v] chứa phần tử (giá_trị)?>\`.
- Điều khiển (màu vàng cam): \`lặp lại (số_lần)\`, \`liên tục\`, \`nếu <điều_kiện> thì\`, \`nếu <điều_kiện> thì ... không thì\` (hoặc \`nếu không thì\`), \`lặp lại cho đến khi <điều_kiện>\`, \`đợi đến khi <điều_kiện>\`, \`đợi (1) giây\`, \`dừng lại [tất cả v]\`. Mọi khối bao quanh (C-block) PHẢI đóng bằng từ khóa \`hết\` (hoặc \`end\`) trên một dòng riêng.
- Phép toán (màu xanh lá): \`(() + ())\`, \`(() - ())\`, \`(() * ())\`, \`(() / ())\`, \`(() chia lấy dư ())\`, \`(lấy ngẫu nhiên từ (1) đến (10))\`, \`<() = ()>\`, \`<() > ()>\`, \`<() < ()>\`, \`<<> và <>>\`, \`<<> hoặc <>>\`, \`<không phải <>>\`, \`(kết hợp [chuỗi 1] [chuỗi 2])\`, \`(ký tự thứ (1) của chuỗi [chuỗi])\`, \`(độ dài của [chuỗi])\`, \`(làm tròn (x))\`.
- Chuyển động (màu xanh dương): \`di chuyển (10) bước\`, \`xoay @turnRight (15) độ\`, \`xoay @turnLeft (15) độ\`, \`đi tới điểm x: (0) y: (0)\`, \`đặt hướng bằng (90)\`, \`thay đổi x một lượng (10)\`, \`thay đổi y một lượng (10)\`, \`bật lại nếu chạm cạnh\`.
- Hiển thị & Cảm biến: \`nói [nội_dung] trong (2) giây\`, \`nói [nội_dung]\`, \`nghĩ [nội_dung] trong (2) giây\`, \`hiện\`, \`ẩn\`, \`hỏi [câu_hỏi] và đợi\`, \`(trả lời)\`, \`<đang chạm [cạnh v] ?>\`, \`<phím [trắng v] được bấm?>\`.

2. QUY TẮC LỒNG GHÉP BIỂU THỨC PHỨC TẠP (BÀI TOÁN VẬN DỤNG):
- Khi lồng nhiều phép tính, biến số hoặc danh sách trong bài toán vận dụng, phải dùng đầy đủ dấu ngoặc tròn \`(...)\` cho giá trị số/chuỗi/biến và ngoặc nhọn \`<...>\` cho biểu thức logic đúng/sai; menu thả xuống bọc trong \`[... v]\`.
- Ví dụ chuẩn cho bài toán vận dụng tính tiền / tính tổng:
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
`;

interface UploadedFilePayload {
  name: string;
  type: string;
  base64?: string;
  docxText?: string;
}

const extractTextFromDocx = async (
  fileObj: File | { name: string; type: string; base64: string }
): Promise<string> => {
  try {
    let arrayBuffer: ArrayBuffer;
    if ("base64" in fileObj) {
      const binaryString = window.atob(fileObj.base64);
      const bytes = new Uint8Array(binaryString.length);
      for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }
      arrayBuffer = bytes.buffer;
    } else {
      arrayBuffer = await fileObj.arrayBuffer();
    }
    const result = await mammoth.extractRawText({ arrayBuffer });
    return result.value || "";
  } catch (error) {
    console.error("Lỗi khi trích xuất văn bản từ file Word:", error);
    return "";
  }
};

const fileToBase64 = (file: File): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = reader.result as string;
      if (!result || !result.includes(",")) {
        reject(new Error("Lỗi đọc file: Dữ liệu không hợp lệ."));
        return;
      }
      const base64String = result.split(",")[1];
      resolve(base64String);
    };
    reader.onerror = () =>
      reject(new Error("Không thể đọc file. Vui lòng thử file khác."));
    reader.readAsDataURL(file);
  });
};

async function postGeminiEndpoint<T>(url: string, body: unknown): Promise<T> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    let fallbackMessage = `Lỗi kết nối máy chủ AI (HTTP ${response.status}).`;
    if (response.status === 404) {
      fallbackMessage =
        "Không tìm thấy đường dẫn API máy chủ AI (HTTP 404). Nếu đang chạy trên Vercel, hãy đảm bảo đã deploy thư mục api/ cùng file vercel.json và cấu hình GEMINI_API_KEY.";
    } else if (response.status === 413) {
      fallbackMessage =
        "Dung lượng tài liệu gửi lên vượt giới hạn máy chủ (HTTP 413). Vui lòng giảm dung lượng file dưới 3MB hoặc tải từng file.";
    } else if (response.status === 504) {
      fallbackMessage =
        "Máy chủ AI xử lý quá thời gian (HTTP 504). Vui lòng thử lại hoặc chọn chế độ 'Tiết kiệm & Nhanh (Ưu tiên Flash)'.";
    }
    const message =
      payload && typeof payload.error === "string"
        ? payload.error
        : fallbackMessage;
    throw new Error(message);
  }
  return payload as T;
}

export const convertMatrixFileToHtml = async (file: File): Promise<string> => {
  const isDocx =
    file.name.toLowerCase().endsWith(".docx") ||
    file.name.toLowerCase().endsWith(".doc");

  try {
    const filePayload: UploadedFilePayload = {
      name: file.name,
      type: file.type || "application/octet-stream",
    };

    if (isDocx) {
      filePayload.docxText = await extractTextFromDocx(file);
    } else {
      filePayload.base64 = await fileToBase64(file);
    }

    const result = await postGeminiEndpoint<{ html: string }>(
      "/api/gemini/convert-matrix",
      { file: filePayload }
    );
    return result.html;
  } catch (error: any) {
    console.error("Error converting matrix:", error);
    throw new Error(
      `Lỗi xử lý file ma trận: ${error.message || "Không xác định"}`
    );
  }
};

export const extractInfoFromDocuments = async (
  files: (File | { name: string; type: string; base64: string })[]
): Promise<Partial<InputData>> => {
  const uploadPayloads: UploadedFilePayload[] = [];
  const savedFilesForState: { name: string; type: string; base64: string }[] =
    [];

  for (const f of files) {
    const isDocx =
      f.name.toLowerCase().endsWith(".docx") ||
      f.name.toLowerCase().endsWith(".doc");

    let base64 = "";
    let type = "";
    if ("base64" in f) {
      base64 = f.base64;
      type = f.type;
    } else {
      base64 = await fileToBase64(f);
      type = f.type;
    }

    savedFilesForState.push({
      name: f.name,
      type,
      base64,
    });

    if (isDocx) {
      const docxText = await extractTextFromDocx(f);
      uploadPayloads.push({
        name: f.name,
        type,
        docxText,
      });
    } else {
      uploadPayloads.push({
        name: f.name,
        type,
        base64,
      });
    }
  }

  try {
    const parsed = await postGeminiEndpoint<{
      subject: string;
      grade: string;
      chapters: any[];
    }>("/api/gemini/extract-info", { files: uploadPayloads });

    return {
      subject: parsed.subject || "",
      grade: parsed.grade || "",
      referenceContent: "",
      referenceFiles: savedFilesForState,
      chapters: parsed.chapters,
    };
  } catch (error: any) {
    console.error("Error extracting info:", error);
    throw new Error(
      `Lỗi phân tích tài liệu: ${error.message || "Không xác định"}`
    );
  }
};

export const batchExtractQuestions = async (
  files: File[]
): Promise<Partial<QuestionBankItem>[]> => {
  const uploadPayloads: UploadedFilePayload[] = [];

  for (const f of files) {
    const isDocx =
      f.name.toLowerCase().endsWith(".docx") ||
      f.name.toLowerCase().endsWith(".doc");
    if (isDocx) {
      const docxText = await extractTextFromDocx(f);
      uploadPayloads.push({
        name: f.name,
        type: f.type || "application/octet-stream",
        docxText,
      });
    } else {
      const base64 = await fileToBase64(f);
      uploadPayloads.push({
        name: f.name,
        type: f.type || "application/octet-stream",
        base64,
      });
    }
  }

  try {
    const result = await postGeminiEndpoint<{
      questions: Partial<QuestionBankItem>[];
    }>("/api/gemini/batch-extract-questions", { files: uploadPayloads });
    return Array.isArray(result.questions) ? result.questions : [];
  } catch (error) {
    console.error("Error batch extracting questions:", error);
    return [];
  }
};

export const generateStep1Matrix = async (
  data: InputData,
  selectedLessonIds: Set<string>,
  aiMode?: string
): Promise<string> => {
  try {
    const { referenceFiles: _omit, ...payloadData } = data;
    const normalizedMode = normalizeAIMode(aiMode);
    const result = await postGeminiEndpoint<{ html: string }>(
      "/api/gemini/matrix",
      {
        data: payloadData,
        selectedLessonIds: Array.from(selectedLessonIds),
        aiMode: normalizedMode,
      }
    );
    return result.html;
  } catch (error: any) {
    throw new Error(error.message || "Lỗi API Gemini.");
  }
};

export const generateStep2Specs = async (
  matrixContent: string,
  data: InputData,
  selectedLessonIds: Set<string>,
  aiMode?: string
): Promise<string> => {
  try {
    const { referenceFiles: _omit, ...payloadData } = data;
    const normalizedMode = normalizeAIMode(aiMode);
    const result = await postGeminiEndpoint<{ html: string }>(
      "/api/gemini/specs",
      {
        matrixContent,
        data: payloadData,
        selectedLessonIds: Array.from(selectedLessonIds),
        aiMode: normalizedMode,
      }
    );
    return result.html;
  } catch (error: any) {
    throw new Error(error.message || "Lỗi API Gemini.");
  }
};

export const generateStep3Exam = async (
  specsContent: string,
  data: InputData,
  aiMode?: string
): Promise<string> => {
  try {
    const normalizedMode = normalizeAIMode(aiMode);
    let payloadData: any = data;
    if (data.referenceFiles && data.referenceFiles.length > 0) {
      const processedFiles = await Promise.all(
        data.referenceFiles.map(async (f) => {
          const lower = (f.name || "").toLowerCase();
          if (lower.endsWith(".docx") || lower.endsWith(".doc")) {
            const docxText = await extractTextFromDocx(f);
            return { name: f.name, type: f.type, docxText };
          }
          return f;
        })
      );
      payloadData = { ...data, referenceFiles: processedFiles };
    }

    const result = await postGeminiEndpoint<{ html: string }>(
      "/api/gemini/exam",
      {
        specsContent,
        data: payloadData,
        aiMode: normalizedMode,
        modelName: normalizedMode,
      }
    );
    return result.html;
  } catch (error: any) {
    if (
      error.message &&
      (error.message.startsWith("Lỗi:") || error.message.includes("Lỗi: "))
    ) {
      throw error;
    }
    throw new Error("Lỗi API Gemini. Chi tiết: " + (error.message || error));
  }
};
