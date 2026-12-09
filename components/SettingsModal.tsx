import React, { useEffect, useState } from "react";
import { X, Sparkles, Cpu, ShieldCheck, CheckCircle2 } from "lucide-react";
import {
  AI_MODE_OPTIONS,
  formatModelDisplayName,
  getValidModels,
  normalizeAIMode,
  type ValidModelCatalog,
} from "../services/geminiService";

interface Props {
  isOpen: boolean;
  onClose: () => void;
  aiModel: string;
  setAiModel: (model: string) => void;
}

const SettingsModal: React.FC<Props> = ({
  isOpen,
  onClose,
  aiModel,
  setAiModel,
}) => {
  const [catalog, setCatalog] = useState<ValidModelCatalog | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    getValidModels()
      .then(setCatalog)
      .catch(() => {});
  }, [isOpen]);

  if (!isOpen) return null;

  const activeMode = normalizeAIMode(aiModel);

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-fade-in">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xl overflow-hidden flex flex-col animate-slide-up">
        {/* Header */}
        <div className="p-6 border-b border-slate-100 flex items-center justify-between bg-white">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 bg-blue-50 rounded-xl flex items-center justify-center text-blue-600">
              <Cpu className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-800">
                Chế độ AI tạo đề thông minh
              </h2>
              <p className="text-xs text-slate-500">
                Gemini 4 Hydrogen &amp; Gemini 3.8 Flash · Tối ưu Free Tier &amp; Paid Tier
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 hover:bg-slate-100 rounded-full text-slate-400 hover:text-slate-600 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-5 max-h-[75vh] overflow-y-auto">
          <div className="space-y-2.5">
            <label className="block text-sm font-bold text-slate-700">
              Chọn chế độ vận hành AI
            </label>
            <div className="space-y-2.5">
              {AI_MODE_OPTIONS.map((opt) => {
                const isSelected = activeMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setAiModel(opt.id)}
                    className={`w-full text-left p-4 rounded-xl border transition-all flex items-start gap-3 ${
                      isSelected
                        ? "border-blue-500 bg-blue-50/70 ring-2 ring-blue-100 shadow-sm"
                        : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"
                    }`}
                  >
                    <div
                      className={`mt-0.5 flex-shrink-0 w-5 h-5 rounded-full flex items-center justify-center border ${
                        isSelected
                          ? "border-blue-600 bg-blue-600 text-white"
                          : "border-slate-300 bg-white text-transparent"
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center flex-wrap gap-2">
                        <span
                          className={`text-sm font-bold ${
                            isSelected ? "text-blue-900" : "text-slate-800"
                          }`}
                        >
                          {opt.label}
                        </span>
                        <span
                          className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded ${
                            opt.isDefault
                              ? "bg-emerald-100 text-emerald-700"
                              : opt.id === "pro-priority"
                                ? "bg-indigo-100 text-indigo-700"
                                : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {opt.badge}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                        {opt.description}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Smart routing + discovery info */}
          <div className="p-4 bg-emerald-50 border border-emerald-100 rounded-xl flex gap-3">
            <ShieldCheck className="w-5 h-5 text-emerald-600 mt-0.5 flex-shrink-0" />
            <div className="text-xs text-emerald-900 leading-relaxed space-y-1.5">
              <p className="font-bold">
                Chuẩn suy luận Gemini 4 (<code>thinkingLevel</code>) &amp; nén JSON tiết kiệm token
              </p>
              <p>
                Các bước đọc tài liệu, Ma trận &amp; Đặc tả chạy ở mức suy luận{" "}
                <strong>thấp (low)</strong> để phản hồi siêu tốc; bước biên soạn
                Đề thi tự động nâng lên mức suy luận <strong>cao (high)</strong>{" "}
                kèm nén Bảng đặc tả sang JSON gọn. Nếu gặp giới hạn hạn mức hoặc
                lỗi phân quyền Free Key, hệ thống tự động lùi mượt mà sang mô hình
                dự phòng.
              </p>
              {catalog && (
                <p className="text-[11px] text-emerald-800 pt-1 border-t border-emerald-200/70">
                  Khả dụng trên API Key:{" "}
                  {catalog.flash[0]
                    ? formatModelDisplayName(catalog.flash[0])
                    : "—"}{" "}
                  ·{" "}
                  {catalog.flash[1]
                    ? formatModelDisplayName(catalog.flash[1])
                    : "—"}{" "}
                  ·{" "}
                  {catalog.flashLite[0]
                    ? formatModelDisplayName(catalog.flashLite[0])
                    : "—"}{" "}
                  ·{" "}
                  {catalog.pro[0] ? formatModelDisplayName(catalog.pro[0]) : "—"}
                </p>
              )}
            </div>
          </div>

          <p className="text-[11px] text-slate-500 leading-relaxed flex gap-1.5 items-start">
            <Sparkles className="w-4 h-4 text-amber-500 flex-shrink-0 mt-0.5" />
            <span>
              Tất cả các câu hỏi khi sinh đề đều được hệ thống đối chiếu trực
              tiếp với cột <strong>&quot;Mức độ kiểm tra, đánh giá&quot;</strong>{" "}
              trong Bảng đặc tả (NB: nhận biết khái niệm, TH: giải thích/so sánh,
              VD: tình huống thực tế).
            </span>
          </p>
        </div>

        {/* Footer */}
        <div className="p-4 bg-slate-50 border-t border-slate-100 flex justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="bg-blue-600 text-white px-5 py-2.5 rounded-xl font-semibold hover:bg-blue-700 transition-all shadow-md shadow-blue-100 text-sm"
          >
            Áp dụng chế độ
          </button>
        </div>
      </div>
    </div>
  );
};

export default SettingsModal;
