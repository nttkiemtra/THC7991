import mammoth from "mammoth";
import { InputData, QuestionBankItem } from "../types";
import {
  extractExamAnswerKeyFromElements,
  flattenSectionContainerNodes,
} from "../utils/examShuffler";

export type AIModeId = "smart-auto" | "pro-priority" | "flash-economy";
export type AITaskType = "matrix" | "specs" | "exam" | "extract";
export type ThinkingLevelValue = "low" | "medium" | "high" | "xhigh" | "minimal";

export interface AIModeOption {
  id: AIModeId;
  label: string;
  shortLabel: string;
  badge: string;
  description: string;
  isDefault?: boolean;
}

export interface ValidModelCatalog {
  flash: string[];
  flashLite: string[];
  pro: string[];
  all: string[];
  source: "api-v1beta" | "fallback";
  discoveredAt: number;
}

export interface ModelRoutingPlan {
  mode: AIModeId;
  task: AITaskType;
  primaryModels: string[];
  fallbackModels: string[];
  thinkingLevel: ThinkingLevelValue;
  thinkingLabel: string;
}

export interface ActiveModelStatus {
  model: string;
  modelDisplayName: string;
  thinkingLevel: ThinkingLevelValue;
  thinkingLabel: string;
  modeLabel: string;
  isRunning: boolean;
}

interface GeminiResponseMeta {
  modelUsed?: string;
  modelDisplayName?: string;
  thinkingLevel?: ThinkingLevelValue;
  thinkingLabel?: string;
  modeLabel?: string;
}

export const DEFAULT_AI_MODE: AIModeId = "smart-auto";

const VALID_MODELS_CACHE_KEY = "examcraft_valid_models_v3";
const VALID_MODELS_TTL_MS = 15 * 60 * 1000;

const DEFAULT_FALLBACK_CATALOG: ValidModelCatalog = {
  flash: ["gemini-4-hydrogen", "gemini-3.8-flash"],
  flashLite: ["gemini-3.5-flash-lite"],
  pro: ["gemini-4-neon"],
  all: [
    "gemini-4-hydrogen",
    "gemini-3.8-flash",
    "gemini-3.5-flash-lite",
    "gemini-4-neon",
  ],
  source: "fallback",
  discoveredAt: 0,
};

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

let memoryCatalog: ValidModelCatalog | null = null;

let currentModelStatus: ActiveModelStatus = {
  model: "gemini-4-hydrogen",
  modelDisplayName: "Gemini 4 Hydrogen",
  thinkingLevel: "low",
  thinkingLabel: getThinkingLabel("low"),
  modeLabel: "Tự động thông minh",
  isRunning: false,
};

const statusListeners = new Set<(status: ActiveModelStatus) => void>();

function emitModelStatus(next: ActiveModelStatus) {
  currentModelStatus = next;
  statusListeners.forEach((listener) => {
    try {
      listener(next);
    } catch {
      // Ignore subscriber errors
    }
  });
}

export function getActiveModelStatus(): ActiveModelStatus {
  return currentModelStatus;
}

export function subscribeActiveModelStatus(
  listener: (status: ActiveModelStatus) => void
): () => void {
  statusListeners.add(listener);
  listener(currentModelStatus);
  return () => {
    statusListeners.delete(listener);
  };
}

export const AI_MODE_OPTIONS: AIModeOption[] = [
  {
    id: "smart-auto",
    label: "Tự động thông minh (Khuyên dùng)",
    shortLabel: "✨ Tự động thông minh (Mặc định)",
    badge: "Free & Paid",
    description:
      "Đọc tài liệu, lập Ma trận & Đặc tả bằng Gemini 4 Hydrogen (suy luận thấp · siêu tốc); soạn Đề thi chi tiết bằng Gemini 4 Hydrogen (suy luận cao). Tự động dự phòng sang Gemini 3.8 Flash rồi Gemini 3.5 Flash Lite nếu chạm hạn mức.",
    isDefault: true,
  },
  {
    id: "pro-priority",
    label: "Chuyên sâu (Cần API Key trả phí)",
    shortLabel: "🧠 Chuyên sâu (Gemini 4 Neon · Paid)",
    badge: "Paid Tier",
    description:
      "Dùng Gemini 4 Neon (suy luận cao) cho bước soạn Đề thi chuyên sâu. Nếu gặp lỗi phân quyền (Free Key) hoặc 429, tự động lùi mượt mà về Gemini 4 Hydrogen (suy luận cao) mà không gián đoạn.",
  },
  {
    id: "flash-economy",
    label: "Tiết kiệm & Nhanh",
    shortLabel: "⚡ Tiết kiệm & Nhanh (3.5 Lite / 3.8 Flash)",
    badge: "Siêu tốc",
    description:
      "Ưu tiên Gemini 3.5 Flash Lite & Gemini 3.8 Flash (suy luận thấp) cho toàn bộ quy trình để tối ưu tốc độ phản hồi và tiết kiệm hạn mức API tối đa.",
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

export function getModeShortLabel(modeOrLegacy?: string | null): string {
  const mode = normalizeAIMode(modeOrLegacy);
  if (mode === "pro-priority") return "Chuyên sâu · Paid";
  if (mode === "flash-economy") return "Tiết kiệm & Nhanh";
  return "Tự động thông minh";
}

function buildOrderedModels(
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

/**
 * Fetches live v1beta discovered models from the server proxy (/api/gemini/models)
 * and caches them in sessionStorage for 15 minutes to avoid redundant requests.
 */
export async function getValidModels(
  forceRefresh = false
): Promise<ValidModelCatalog> {
  const now = Date.now();

  if (
    !forceRefresh &&
    memoryCatalog &&
    now - memoryCatalog.discoveredAt < VALID_MODELS_TTL_MS
  ) {
    return memoryCatalog;
  }

  if (!forceRefresh && typeof window !== "undefined" && window.sessionStorage) {
    try {
      const raw = window.sessionStorage.getItem(VALID_MODELS_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as ValidModelCatalog;
        if (
          parsed &&
          Array.isArray(parsed.flash) &&
          parsed.flash.length > 0 &&
          now - (parsed.discoveredAt || 0) < VALID_MODELS_TTL_MS
        ) {
          memoryCatalog = parsed;
          return parsed;
        }
      }
    } catch {
      // Ignore storage read errors
    }
  }

  try {
    const resp = await fetch(
      forceRefresh ? "/api/gemini/models?refresh=1" : "/api/gemini/models",
      { method: "GET" }
    );
    if (resp.ok) {
      const rawText = await resp.text();
      const catalog = rawText.trim()
        ? (JSON.parse(rawText) as ValidModelCatalog)
        : null;
      if (catalog && Array.isArray(catalog.flash) && catalog.flash.length > 0) {
        memoryCatalog = catalog;
        if (typeof window !== "undefined" && window.sessionStorage) {
          try {
            window.sessionStorage.setItem(
              VALID_MODELS_CACHE_KEY,
              JSON.stringify(catalog)
            );
          } catch {
            // Ignore storage quota errors
          }
        }
        if (!currentModelStatus.isRunning) {
          const topModel = catalog.flash[0];
          emitModelStatus({
            ...currentModelStatus,
            model: topModel,
            modelDisplayName: formatModelDisplayName(topModel),
            isRunning: false,
          });
        }
        return catalog;
      }
    }
  } catch {
    // Fallback quietly if network/discovery fails
  }

  return memoryCatalog || DEFAULT_FALLBACK_CATALOG;
}

export function resolveModelRoutingPlan(
  modeOrLegacy?: string | null,
  task: AITaskType = "exam",
  catalog?: ValidModelCatalog | null
): ModelRoutingPlan {
  const mode = normalizeAIMode(modeOrLegacy);
  const cat = catalog || memoryCatalog || DEFAULT_FALLBACK_CATALOG;
  const flashGroup =
    cat.flash.length > 0 ? cat.flash : DEFAULT_FALLBACK_CATALOG.flash;
  const liteGroup =
    cat.flashLite.length > 0
      ? cat.flashLite
      : DEFAULT_FALLBACK_CATALOG.flashLite;
  const proGroup = cat.pro.length > 0 ? cat.pro : DEFAULT_FALLBACK_CATALOG.pro;

  if (mode === "flash-economy") {
    const ordered = buildOrderedModels(
      ["gemini-3.5-flash-lite", "gemini-3.8-flash", "gemini-4-hydrogen"],
      [...liteGroup, ...flashGroup],
      cat
    );
    return {
      mode,
      task,
      primaryModels: ordered.slice(0, 1),
      fallbackModels: ordered.slice(1),
      thinkingLevel: "low",
      thinkingLabel: getThinkingLabel("low"),
    };
  }

  if (mode === "pro-priority") {
    if (task === "exam") {
      const ordered = buildOrderedModels(
        [
          "gemini-4-neon",
          "gemini-4-hydrogen",
          "gemini-3.8-flash",
          "gemini-3.5-flash-lite",
        ],
        [...proGroup, ...flashGroup, ...liteGroup],
        cat
      );
      return {
        mode,
        task,
        primaryModels: ordered.slice(0, 1),
        fallbackModels: ordered.slice(1),
        thinkingLevel: "high",
        thinkingLabel: getThinkingLabel("high"),
      };
    }
    const ordered = buildOrderedModels(
      ["gemini-4-hydrogen", "gemini-3.8-flash", "gemini-3.5-flash-lite"],
      [...flashGroup, ...liteGroup],
      cat
    );
    return {
      mode,
      task,
      primaryModels: ordered.slice(0, 1),
      fallbackModels: ordered.slice(1),
      thinkingLevel: "low",
      thinkingLabel: getThinkingLabel("low"),
    };
  }

  // Default: smart-auto
  const ordered = buildOrderedModels(
    ["gemini-4-hydrogen", "gemini-3.8-flash", "gemini-3.5-flash-lite"],
    [...flashGroup, ...liteGroup],
    cat
  );
  const thinkingLevel: ThinkingLevelValue = task === "exam" ? "high" : "low";
  return {
    mode,
    task,
    primaryModels: ordered.slice(0, 1),
    fallbackModels: ordered.slice(1),
    thinkingLevel,
    thinkingLabel: getThinkingLabel(thinkingLevel),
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

async function postGeminiEndpoint<T extends GeminiResponseMeta>(
  url: string,
  body: unknown,
  task: AITaskType = "extract",
  aiMode?: string
): Promise<T> {
  const catalog = await getValidModels();
  const plan = resolveModelRoutingPlan(aiMode, task, catalog);
  const predictedModel =
    plan.primaryModels[0] || plan.fallbackModels[0] || "gemini-4-hydrogen";
  const predictedDisplayName = formatModelDisplayName(predictedModel);
  const predictedModeLabel = getModeShortLabel(aiMode);

  emitModelStatus({
    model: predictedModel,
    modelDisplayName: predictedDisplayName,
    thinkingLevel: plan.thinkingLevel,
    thinkingLabel: plan.thinkingLabel,
    modeLabel: predictedModeLabel,
    isRunning: true,
  });

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    const rawText = await response.text().catch(() => "");
    let payload: any = null;
    if (rawText.trim()) {
      try {
        payload = JSON.parse(rawText);
      } catch {
        payload = null;
      }
    }

    if (!response.ok) {
      let fallbackMessage = `Lỗi kết nối máy chủ AI (HTTP ${response.status}).`;
      if (response.status === 404) {
        fallbackMessage =
          "Không tìm thấy đường dẫn API máy chủ AI (HTTP 404). Nếu đang chạy trên Vercel, hãy đảm bảo đã deploy thư mục api/ cùng file vercel.json và cấu hình GEMINI_API_KEY.";
      } else if (response.status === 413) {
        fallbackMessage =
          "Dung lượng tài liệu gửi lên vượt giới hạn máy chủ (HTTP 413). Vui lòng giảm dung lượng file dưới 3MB hoặc tải từng file.";
      } else if (response.status === 502 || response.status === 503) {
        fallbackMessage =
          "Máy chủ AI tạm thời gián đoạn hoặc đang khởi động lại (HTTP " +
          response.status +
          "). Vui lòng nhấn thử lại sau vài giây.";
      } else if (response.status === 504) {
        fallbackMessage =
          "Máy chủ AI xử lý quá thời gian (HTTP 504). Vui lòng thử lại hoặc chọn chế độ 'Tiết kiệm & Nhanh'.";
      }
      const message =
        payload && typeof payload.error === "string"
          ? payload.error
          : fallbackMessage;
      throw new Error(message);
    }

    if (!payload || typeof payload !== "object") {
      const looksLikeHtml =
        rawText.trimStart().startsWith("<!DOCTYPE") ||
        rawText.trimStart().toLowerCase().startsWith("<html");
      throw new Error(
        looksLikeHtml
          ? "Máy chủ API trả về trang HTML thay vì dữ liệu JSON (có thể do máy chủ đang khởi động lại hoặc route API chưa sẵn sàng). Vui lòng tải lại trang và thử lại."
          : "Máy chủ AI trả về dữ liệu trống hoặc không hợp lệ (kết nối bị gián đoạn). Vui lòng thử lại."
      );
    }

    const typed = payload as T;
    const actualModel = typed.modelUsed || predictedModel;
    const actualThinkingLevel = typed.thinkingLevel || plan.thinkingLevel;
    emitModelStatus({
      model: actualModel,
      modelDisplayName:
        typed.modelDisplayName || formatModelDisplayName(actualModel),
      thinkingLevel: actualThinkingLevel,
      thinkingLabel:
        typed.thinkingLabel || getThinkingLabel(actualThinkingLevel),
      modeLabel: typed.modeLabel || predictedModeLabel,
      isRunning: false,
    });
    return typed;
  } catch (err) {
    emitModelStatus({
      model: predictedModel,
      modelDisplayName: predictedDisplayName,
      thinkingLevel: plan.thinkingLevel,
      thinkingLabel: plan.thinkingLabel,
      modeLabel: predictedModeLabel,
      isRunning: false,
    });
    throw err;
  }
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

    const result = await postGeminiEndpoint<
      { html: string } & GeminiResponseMeta
    >(
      "/api/gemini/convert-matrix",
      { file: filePayload },
      "extract",
      "smart-auto"
    );
    if (typeof result?.html !== "string" || !result.html.trim()) {
      throw new Error("Không nhận được nội dung HTML của ma trận từ máy chủ AI.");
    }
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
    const parsed = await postGeminiEndpoint<
      {
        subject: string;
        grade: string;
        chapters: any[];
      } & GeminiResponseMeta
    >(
      "/api/gemini/extract-info",
      { files: uploadPayloads },
      "extract",
      "smart-auto"
    );

    return {
      subject: parsed?.subject || "",
      grade: parsed?.grade || "",
      referenceContent: "",
      referenceFiles: savedFilesForState,
      chapters: Array.isArray(parsed?.chapters) ? parsed.chapters : [],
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
    const result = await postGeminiEndpoint<
      { questions: Partial<QuestionBankItem>[] } & GeminiResponseMeta
    >(
      "/api/gemini/batch-extract-questions",
      { files: uploadPayloads },
      "extract",
      "smart-auto"
    );
    return Array.isArray(result?.questions) ? result.questions : [];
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
    const result = await postGeminiEndpoint<
      { html: string } & GeminiResponseMeta
    >(
      "/api/gemini/matrix",
      {
        data: payloadData,
        selectedLessonIds: Array.from(selectedLessonIds),
        aiMode: normalizedMode,
      },
      "matrix",
      normalizedMode
    );
    if (typeof result?.html !== "string" || !result.html.trim()) {
      throw new Error("Không nhận được nội dung Ma trận từ máy chủ AI. Vui lòng thử lại.");
    }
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
    const result = await postGeminiEndpoint<
      { html: string } & GeminiResponseMeta
    >(
      "/api/gemini/specs",
      {
        matrixContent,
        data: payloadData,
        selectedLessonIds: Array.from(selectedLessonIds),
        aiMode: normalizedMode,
      },
      "specs",
      normalizedMode
    );
    if (typeof result?.html !== "string" || !result.html.trim()) {
      throw new Error(
        "Không nhận được nội dung Bảng đặc tả từ máy chủ AI. Vui lòng thử lại."
      );
    }
    return result.html;
  } catch (error: any) {
    throw new Error(error.message || "Lỗi API Gemini.");
  }
};

export const EXAM_TRUE_FALSE_SYSTEM_RULE = `
RÀNG BUỘC TỶ LỆ ĐÚNG / SAI TRONG PHẦN II (BẮT BUỘC):
- Trong mỗi câu hỏi Đúng/Sai gồm 4 mệnh đề a), b), c), d), BẮT BUỘC phải có ít nhất 1 mệnh đề ĐÚNG và ít nhất 1 mệnh đề SAI.
- Chỉ chấp nhận các tỷ lệ: 2 Đúng - 2 Sai, 3 Đúng - 1 Sai, hoặc 1 Đúng - 3 Sai.
- TUYỆT ĐỐI CẤM tạo câu hỏi có cả 4 ý đều Đúng (4 Đúng - 0 Sai) hoặc cả 4 ý đều Sai (0 Đúng - 4 Sai).
`.trim();

export interface TrueFalsePostValidationIssue {
  questionNumber: number;
  dungCount: number;
  saiCount: number;
  answeredCount: number;
}

export interface TrueFalsePostValidationResult {
  valid: boolean;
  checkedCount: number;
  invalidQuestions: TrueFalsePostValidationIssue[];
}

/**
 * Post-validation hàm hậu kiểm dữ liệu câu hỏi Đúng/Sai sau khi AI sinh đề:
 * Bắt buộc mỗi câu Đúng/Sai (4 mệnh đề a, b, c, d) có ít nhất 1 Đúng và ít nhất 1 Sai
 * (chỉ chấp nhận 2Đ-2S, 3Đ-1S, 1Đ-3S; tuyệt đối cấm 4Đ-0S hoặc 0Đ-4S).
 */
export function postValidateTrueFalseExamHtml(
  examHtml: string
): TrueFalsePostValidationResult {
  if (!examHtml || typeof DOMParser === "undefined") {
    return { valid: true, checkedCount: 0, invalidQuestions: [] };
  }

  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(examHtml, "text/html");
    const allEls = flattenSectionContainerNodes(
      Array.from(doc.body.children) as HTMLElement[]
    );
    const keyStartIdx = allEls.findIndex((el) => {
      const txt = (el.textContent || "").replace(/\s+/g, " ").trim();
      return /^HƯỚNG DẪN CHẤM/i.test(txt) && txt.length < 180;
    });
    if (keyStartIdx === -1) {
      return { valid: true, checkedCount: 0, invalidQuestions: [] };
    }

    const examEls = allEls.slice(0, keyStartIdx);
    const keyEls = allEls.slice(keyStartIdx);
    const { tfMap } = extractExamAnswerKeyFromElements(keyEls, examEls);
    const tfKeys = ["a", "b", "c", "d"] as const;
    const invalidQuestions: TrueFalsePostValidationIssue[] = [];

    for (const [questionNumber, entry] of tfMap.entries()) {
      const vals = tfKeys
        .map((k) => entry[k])
        .filter((v): v is "Đ" | "S" => v === "Đ" || v === "S");
      const dungCount = vals.filter((v) => v === "Đ").length;
      const saiCount = vals.filter((v) => v === "S").length;
      if (vals.length >= 2 && (dungCount === 0 || saiCount === 0)) {
        invalidQuestions.push({
          questionNumber,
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
  } catch {
    return { valid: true, checkedCount: 0, invalidQuestions: [] };
  }
}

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

    const result = await postGeminiEndpoint<
      { html: string } & GeminiResponseMeta
    >(
      "/api/gemini/exam",
      {
        specsContent,
        data: payloadData,
        aiMode: normalizedMode,
        modelName: normalizedMode,
        trueFalseDistributionRule: EXAM_TRUE_FALSE_SYSTEM_RULE,
      },
      "exam",
      normalizedMode
    );
    if (typeof result?.html !== "string" || !result.html.trim()) {
      throw new Error(
        "Không nhận được nội dung Đề thi từ máy chủ AI. Vui lòng thử lại."
      );
    }
    const tfValidation = postValidateTrueFalseExamHtml(result.html);
    if (!tfValidation.valid) {
      const detail = tfValidation.invalidQuestions
        .map(
          (q) =>
            `Câu ${q.questionNumber} (${q.dungCount} Đúng - ${q.saiCount} Sai)`
        )
        .join(", ");
      throw new Error(
        `Lỗi: Hậu kiểm phần Đúng/Sai không hợp lệ tại ${detail}. Mỗi câu Đúng/Sai bắt buộc phải có ít nhất 1 ý Đúng và 1 ý Sai (không được 4 Đúng hoặc 4 Sai). Vui lòng bấm tạo lại đề.`
      );
    }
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

export interface BackupExamGenerationResult {
  html: string;
  updatedSpecsHtml?: string;
}

export const generateStep3BackupExam = async (
  specsContent: string,
  officialExamHtml: string,
  data: InputData,
  aiMode?: string
): Promise<BackupExamGenerationResult> => {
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

    // Strip redundant style blocks before transmission while keeping HTML structure for server compact extractor
    const compactOfficialHtml = (officialExamHtml || "")
      .replace(/<style[\s\S]*?<\/style>/gi, "")
      .replace(/<script[\s\S]*?<\/script>/gi, "")
      .trim();

    const result = await postGeminiEndpoint<
      { html: string; updatedSpecsHtml?: string } & GeminiResponseMeta
    >(
      "/api/gemini/backup-exam",
      {
        specsContent,
        officialExamHtml: compactOfficialHtml,
        data: payloadData,
        aiMode: normalizedMode,
        modelName: normalizedMode,
        trueFalseDistributionRule: EXAM_TRUE_FALSE_SYSTEM_RULE,
      },
      "exam",
      normalizedMode
    );
    if (typeof result?.html !== "string" || !result.html.trim()) {
      throw new Error(
        "Không nhận được nội dung Đề dự phòng từ máy chủ AI. Vui lòng thử lại."
      );
    }
    const tfValidation = postValidateTrueFalseExamHtml(result.html);
    if (!tfValidation.valid) {
      const detail = tfValidation.invalidQuestions
        .map(
          (q) =>
            `Câu ${q.questionNumber} (${q.dungCount} Đúng - ${q.saiCount} Sai)`
        )
        .join(", ");
      throw new Error(
        `Lỗi: Hậu kiểm phần Đúng/Sai của Đề dự phòng không hợp lệ tại ${detail}. Mỗi câu Đúng/Sai bắt buộc phải có ít nhất 1 ý Đúng và 1 ý Sai (không được 4 Đúng hoặc 4 Sai). Vui lòng bấm tạo lại Đề dự phòng.`
      );
    }
    return {
      html: result.html,
      updatedSpecsHtml:
        typeof result.updatedSpecsHtml === "string" && result.updatedSpecsHtml.trim()
          ? result.updatedSpecsHtml
          : undefined,
    };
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

