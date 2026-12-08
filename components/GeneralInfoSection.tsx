import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Clock, FileText, Search, Shuffle, X } from "lucide-react";
import type { ExamAnswerFormat } from "../types";
import {
  generateExamCodeList,
  parseExamCodeInput,
  resolveExamCodes,
} from "../utils/examShuffler";

export const EXAM_TYPE_OPTIONS = [
  "Kiểm tra thường xuyên (15 phút)",
  "Kiểm tra định kỳ (45 phút)",
  "Kiểm tra Giữa kì I",
  "Kiểm tra Cuối kì I",
  "Kiểm tra Giữa kì II",
  "Kiểm tra Cuối kì II",
] as const;

export const GRADE_OPTIONS = Array.from({ length: 12 }, (_, i) => ({
  value: String(i + 1),
  label: `Khối ${i + 1}`,
  levelGroup:
    i + 1 <= 5 ? "Tiểu học (1–5)" : i + 1 <= 9 ? "THCS (6–9)" : "THPT (10–12)",
}));

const PRIMARY_SUBJECTS = [
  "Toán",
  "Tiếng Việt",
  "Tiếng Anh",
  "Tự nhiên và Xã hội",
  "Khoa học",
  "Lịch sử và Địa lí",
  "Tin học và Công nghệ",
  "Đạo đức",
] as const;

const SECONDARY_SUBJECTS = [
  "Toán",
  "Ngữ văn",
  "Tiếng Anh",
  "Khoa học tự nhiên",
  "Lịch sử và Địa lí",
  "Tin học",
  "Công nghệ",
  "Giáo dục công dân",
  "Nghệ thuật",
  "Giáo dục thể chất",
] as const;

const HIGH_SCHOOL_SUBJECTS = [
  "Toán",
  "Ngữ văn",
  "Tiếng Anh",
  "Vật lí",
  "Hóa học",
  "Sinh học",
  "Lịch sử",
  "Địa lí",
  "Giáo dục kinh tế và pháp luật",
  "Tin học",
  "Công nghệ",
] as const;

const DURATION_QUICK_OPTIONS = [15, 45, 60, 90] as const;

function normalizeVietnamese(text: string): string {
  return (text || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .trim();
}

export function extractGradeNumber(grade: string): number | null {
  const match = (grade || "").match(/\d+/);
  if (!match) return null;
  const num = parseInt(match[0], 10);
  return num >= 1 && num <= 12 ? num : null;
}

export function getSubjectsForGrade(grade: string): {
  levelLabel: string;
  prioritySubjects: string[];
  otherSubjects: string[];
} {
  const num = extractGradeNumber(grade);
  let priority: readonly string[] = SECONDARY_SUBJECTS;
  let levelLabel = "Môn học chuẩn GDPT 2018 (THCS: Khối 6–9)";

  if (num !== null && num <= 5) {
    priority = PRIMARY_SUBJECTS;
    levelLabel = "Môn học Tiểu học (Khối 1–5)";
  } else if (num !== null && num >= 10) {
    priority = HIGH_SCHOOL_SUBJECTS;
    levelLabel = "Môn học THPT (Khối 10–12)";
  }

  const allUnique = Array.from(
    new Set([...priority, ...SECONDARY_SUBJECTS, ...HIGH_SCHOOL_SUBJECTS, ...PRIMARY_SUBJECTS])
  );
  const prioritySet = new Set(priority);
  const otherSubjects = allUnique.filter((s) => !prioritySet.has(s));

  return {
    levelLabel,
    prioritySubjects: [...priority],
    otherSubjects,
  };
}

export function getSuggestedDurationForExamType(
  examType: string,
  subject: string
): number | null {
  const lower = (examType || "").toLowerCase();
  if (lower.includes("15 phút") || lower.includes("thường xuyên")) {
    return 15;
  }
  if (lower.includes("45 phút") || lower.includes("định kỳ")) {
    return 45;
  }
  if (lower.includes("giữa") || lower.includes("cuối")) {
    const subjNorm = normalizeVietnamese(subject);
    const is45MinSubject =
      subjNorm.includes("tin hoc") ||
      subjNorm.includes("cong nghe") ||
      subjNorm.includes("giao duc cong dan") ||
      subjNorm === "gdcd" ||
      subjNorm.includes("nghe thuat") ||
      subjNorm.includes("the chat") ||
      subjNorm.includes("dao duc");
    return is45MinSubject ? 45 : 60;
  }
  return null;
}

export function normalizeExamTypeLabel(examType: string): string {
  const lower = (examType || "").toLowerCase().trim();
  if (!lower) return "Kiểm tra Giữa kì I";
  if (lower.includes("15 phút") || lower.includes("thường xuyên")) {
    return "Kiểm tra thường xuyên (15 phút)";
  }
  if (lower.includes("45 phút") || lower.includes("định kỳ")) {
    return "Kiểm tra định kỳ (45 phút)";
  }
  if (lower.includes("giữa") && (lower.includes("ii") || lower.includes("2"))) {
    return "Kiểm tra Giữa kì II";
  }
  if (lower.includes("cuối") && (lower.includes("ii") || lower.includes("2"))) {
    return "Kiểm tra Cuối kì II";
  }
  if (lower.includes("giữa")) {
    return "Kiểm tra Giữa kì I";
  }
  if (lower.includes("cuối")) {
    return "Kiểm tra Cuối kì I";
  }
  return examType;
}

interface GeneralInfoSectionProps {
  subject: string;
  grade: string;
  duration: number;
  examType: string;
  examFormat?: ExamAnswerFormat;
  examCode?: string;
  examCodeCount?: number;
  examCodes?: string[];
  onSubjectChange: (subject: string) => void;
  onGradeChange: (grade: string) => void;
  onDurationChange: (duration: number) => void;
  onExamTypeChange: (examType: string) => void;
  onExamFormatChange: (format: ExamAnswerFormat) => void;
  onExamCodeChange: (code: string) => void;
  onExamCodeCountChange: (count: number) => void;
  onExamCodesChange: (codes: string[]) => void;
}

type OpenDropdownKey = "subject" | "grade" | "duration" | "examType" | null;

const GeneralInfoSection: React.FC<GeneralInfoSectionProps> = ({
  subject,
  grade,
  duration,
  examType,
  examFormat = "direct",
  examCode = "101",
  examCodeCount = 1,
  examCodes,
  onSubjectChange,
  onGradeChange,
  onDurationChange,
  onExamTypeChange,
  onExamFormatChange,
  onExamCodeChange,
  onExamCodeCountChange,
  onExamCodesChange,
}) => {
  const [openMenu, setOpenMenu] = useState<OpenDropdownKey>(null);
  const [subjectQuery, setSubjectQuery] = useState("");
  const [isFilteringSubject, setIsFilteringSubject] = useState(false);

  const resolvedCodes = useMemo(
    () => resolveExamCodes(examCodeCount, examCodes, examCode),
    [examCodeCount, examCodes, examCode]
  );
  const [customCodesDraft, setCustomCodesDraft] = useState(
    resolvedCodes.join(", ")
  );

  useEffect(() => {
    setCustomCodesDraft(resolvedCodes.join(", "));
  }, [resolvedCodes.join(",")]);

  const subjectRef = useRef<HTMLDivElement>(null);
  const gradeRef = useRef<HTMLDivElement>(null);
  const durationRef = useRef<HTMLDivElement>(null);
  const examTypeRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      const refs = [subjectRef, gradeRef, durationRef, examTypeRef];
      const clickedInside = refs.some((r) => r.current && r.current.contains(target));
      if (!clickedInside) {
        setOpenMenu(null);
        setIsFilteringSubject(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpenMenu(null);
        setIsFilteringSubject(false);
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("touchstart", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("touchstart", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  const gradeNumber = extractGradeNumber(grade);
  const normalizedGradeValue = gradeNumber ? String(gradeNumber) : grade || "8";
  const selectedGradeOption =
    GRADE_OPTIONS.find((g) => g.value === normalizedGradeValue) || null;

  const { levelLabel, prioritySubjects, otherSubjects } = useMemo(
    () => getSubjectsForGrade(normalizedGradeValue),
    [normalizedGradeValue]
  );

  const filteredPrioritySubjects = useMemo(() => {
    const q = normalizeVietnamese(isFilteringSubject ? subjectQuery : "");
    if (!q) return prioritySubjects;
    return prioritySubjects.filter((s) => normalizeVietnamese(s).includes(q));
  }, [prioritySubjects, subjectQuery, isFilteringSubject]);

  const filteredOtherSubjects = useMemo(() => {
    const q = normalizeVietnamese(isFilteringSubject ? subjectQuery : "");
    if (!q) return [];
    return otherSubjects.filter((s) => normalizeVietnamese(s).includes(q));
  }, [otherSubjects, subjectQuery, isFilteringSubject]);

  const normalizedExamType = normalizeExamTypeLabel(examType);

  const handleSelectSubject = (val: string) => {
    onSubjectChange(val);
    setSubjectQuery(val);
    setIsFilteringSubject(false);
    setOpenMenu(null);
  };

  return (
    <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-200">
      <h2 className="text-lg font-bold text-slate-800 mb-4 flex items-center gap-2">
        <FileText className="w-5 h-5 text-blue-600 shrink-0" />
        Thông tin chung
      </h2>

      <div className="space-y-4">
        {/* Row 1: Subject (Searchable Combobox) + Grade (Dropdown) */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5">
          {/* 1. Môn học - Custom Searchable Combobox */}
          <div ref={subjectRef} className="sm:col-span-8 relative">
            <label
              htmlFor="exam-subject-input"
              className="block text-sm font-bold text-slate-700 mb-1.5"
            >
              Môn học
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="exam-subject-input"
                type="text"
                name="subject"
                value={subject}
                autoComplete="off"
                role="combobox"
                aria-expanded={openMenu === "subject"}
                aria-autocomplete="list"
                onFocus={() => {
                  setOpenMenu("subject");
                  setSubjectQuery(subject);
                  setIsFilteringSubject(false);
                }}
                onChange={(e) => {
                  const val = e.target.value;
                  onSubjectChange(val);
                  setSubjectQuery(val);
                  setIsFilteringSubject(true);
                  if (openMenu !== "subject") setOpenMenu("subject");
                }}
                className="w-full min-h-[42px] border border-slate-300 rounded-xl pl-9 pr-14 py-2 text-sm font-medium text-slate-800 bg-slate-50 focus:bg-white focus:ring-2 focus:ring-blue-500/25 focus:border-blue-500 outline-none transition-all placeholder:text-slate-400"
                placeholder="Tìm hoặc nhập tên môn học..."
              />
              <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
                {subject && (
                  <button
                    type="button"
                    onClick={() => {
                      onSubjectChange("");
                      setSubjectQuery("");
                      setIsFilteringSubject(false);
                      setOpenMenu("subject");
                    }}
                    className="p-1 text-slate-400 hover:text-slate-600 rounded-md hover:bg-slate-200/60 transition-colors cursor-pointer"
                    title="Xóa môn học"
                    aria-label="Xóa môn học"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const next = openMenu === "subject" ? null : "subject";
                    setOpenMenu(next);
                    setIsFilteringSubject(false);
                  }}
                  className="p-1 text-slate-500 hover:text-slate-700 rounded-md hover:bg-slate-200/60 transition-colors cursor-pointer"
                  aria-label="Mở danh sách môn học"
                >
                  <ChevronDown
                    className={`w-4 h-4 transition-transform duration-150 ${
                      openMenu === "subject" ? "rotate-180 text-blue-600" : ""
                    }`}
                  />
                </button>
              </div>
            </div>

            {openMenu === "subject" && (
              <div
                role="listbox"
                className="absolute left-0 right-0 top-full mt-1.5 z-50 w-full bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden"
              >
                <div className="px-3 py-2 bg-slate-50 border-b border-slate-100 text-[11px] font-semibold text-slate-500">
                  {levelLabel}
                </div>
                <div className="max-h-60 overflow-y-auto p-1.5 space-y-0.5">
                  {filteredPrioritySubjects.length === 0 &&
                  filteredOtherSubjects.length === 0 ? (
                    <div className="px-3 py-2.5 text-xs text-slate-500">
                      {subject.trim() ? (
                        <button
                          type="button"
                          onClick={() => handleSelectSubject(subject.trim())}
                          className="w-full text-left font-medium text-blue-600 hover:bg-blue-50 px-2 py-1.5 rounded-lg transition-colors cursor-pointer"
                        >
                          Sử dụng môn học &ldquo;{subject.trim()}&rdquo;
                        </button>
                      ) : (
                        "Không tìm thấy môn học phù hợp."
                      )}
                    </div>
                  ) : (
                    <>
                      {filteredPrioritySubjects.map((item) => {
                        const isSelected =
                          normalizeVietnamese(subject) === normalizeVietnamese(item);
                        return (
                          <button
                            key={item}
                            type="button"
                            role="option"
                            aria-selected={isSelected}
                            onClick={() => handleSelectSubject(item)}
                            className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-left text-sm rounded-lg transition-colors cursor-pointer ${
                              isSelected
                                ? "bg-blue-50 text-blue-700 font-semibold"
                                : "text-slate-700 hover:bg-slate-100 font-medium"
                            }`}
                          >
                            <span className="truncate">{item}</span>
                            {isSelected && (
                              <Check className="w-4 h-4 text-blue-600 shrink-0" />
                            )}
                          </button>
                        );
                      })}

                      {filteredOtherSubjects.length > 0 && (
                        <>
                          <div className="px-3 pt-2 pb-1 text-[11px] font-semibold text-slate-400 border-t border-slate-100 mt-1">
                            Môn học cấp khác
                          </div>
                          {filteredOtherSubjects.map((item) => {
                            const isSelected =
                              normalizeVietnamese(subject) === normalizeVietnamese(item);
                            return (
                              <button
                                key={`other-${item}`}
                                type="button"
                                role="option"
                                aria-selected={isSelected}
                                onClick={() => handleSelectSubject(item)}
                                className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-left text-sm rounded-lg transition-colors cursor-pointer ${
                                  isSelected
                                    ? "bg-blue-50 text-blue-700 font-semibold"
                                    : "text-slate-700 hover:bg-slate-100 font-medium"
                                }`}
                              >
                                <span className="truncate">{item}</span>
                                {isSelected && (
                                  <Check className="w-4 h-4 text-blue-600 shrink-0" />
                                )}
                              </button>
                            );
                          })}
                        </>
                      )}
                    </>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* 4. Khối lớp - Custom Dropdown (Khối 1 -> Khối 12) */}
          <div ref={gradeRef} className="sm:col-span-4 relative">
            <label
              id="exam-grade-label"
              className="block text-sm font-bold text-slate-700 mb-1.5"
            >
              Khối lớp
            </label>
            <button
              type="button"
              aria-labelledby="exam-grade-label"
              aria-haspopup="listbox"
              aria-expanded={openMenu === "grade"}
              onClick={() =>
                setOpenMenu((prev) => (prev === "grade" ? null : "grade"))
              }
              className="w-full min-h-[42px] flex items-center justify-between gap-2 border border-slate-300 rounded-xl px-3.5 py-2 text-sm font-medium text-slate-800 bg-slate-50 hover:bg-white focus:bg-white focus:ring-2 focus:ring-blue-500/25 focus:border-blue-500 outline-none transition-all cursor-pointer"
            >
              <span className="truncate tabular-nums">
                {selectedGradeOption
                  ? selectedGradeOption.label
                  : grade
                    ? `Khối ${grade}`
                    : "Khối 8"}
              </span>
              <ChevronDown
                className={`w-4 h-4 text-slate-500 shrink-0 transition-transform duration-150 ${
                  openMenu === "grade" ? "rotate-180 text-blue-600" : ""
                }`}
              />
            </button>

            {openMenu === "grade" && (
              <div
                role="listbox"
                className="absolute left-0 right-0 top-full mt-1.5 z-50 w-full bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden"
              >
                <div className="max-h-60 overflow-y-auto p-1.5 space-y-0.5">
                  {(["Tiểu học (1–5)", "THCS (6–9)", "THPT (10–12)"] as const).map(
                    (groupName, groupIdx) => {
                      const items = GRADE_OPTIONS.filter(
                        (g) => g.levelGroup === groupName
                      );
                      return (
                        <div key={groupName}>
                          <div
                            className={`px-2.5 py-1 text-[11px] font-semibold text-slate-400 ${
                              groupIdx > 0 ? "border-t border-slate-100 mt-1 pt-1.5" : ""
                            }`}
                          >
                            {groupName}
                          </div>
                          {items.map((opt) => {
                            const isSelected = opt.value === normalizedGradeValue;
                            return (
                              <button
                                key={opt.value}
                                type="button"
                                role="option"
                                aria-selected={isSelected}
                                onClick={() => {
                                  onGradeChange(opt.value);
                                  setOpenMenu(null);
                                }}
                                className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-left text-sm rounded-lg transition-colors cursor-pointer tabular-nums ${
                                  isSelected
                                    ? "bg-blue-50 text-blue-700 font-semibold"
                                    : "text-slate-700 hover:bg-slate-100 font-medium"
                                }`}
                              >
                                <span>{opt.label}</span>
                                {isSelected && (
                                  <Check className="w-4 h-4 text-blue-600 shrink-0" />
                                )}
                              </button>
                            );
                          })}
                        </div>
                      );
                    }
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Row 2: Exam Type (Custom Dropdown) + Duration (Spin-free input + Quick-select Popover) */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5">
          {/* 3. Loại bài kiểm tra - Custom Dropdown */}
          <div ref={examTypeRef} className="sm:col-span-8 relative">
            <label
              id="exam-type-label"
              className="block text-sm font-bold text-slate-700 mb-1.5"
            >
              Loại bài kiểm tra
            </label>
            <button
              type="button"
              aria-labelledby="exam-type-label"
              aria-haspopup="listbox"
              aria-expanded={openMenu === "examType"}
              onClick={() =>
                setOpenMenu((prev) => (prev === "examType" ? null : "examType"))
              }
              className="w-full min-h-[42px] flex items-center justify-between gap-2 border border-slate-300 rounded-xl px-3.5 py-2 text-sm font-medium text-slate-800 bg-slate-50 hover:bg-white focus:bg-white focus:ring-2 focus:ring-blue-500/25 focus:border-blue-500 outline-none transition-all cursor-pointer"
            >
              <span className="truncate">{normalizedExamType}</span>
              <ChevronDown
                className={`w-4 h-4 text-slate-500 shrink-0 transition-transform duration-150 ${
                  openMenu === "examType" ? "rotate-180 text-blue-600" : ""
                }`}
              />
            </button>

            {openMenu === "examType" && (
              <div
                role="listbox"
                className="absolute left-0 right-0 top-full mt-1.5 z-50 w-full bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden"
              >
                <div className="max-h-60 overflow-y-auto p-1.5 space-y-0.5">
                  {EXAM_TYPE_OPTIONS.map((opt) => {
                    const isSelected = normalizedExamType === opt;
                    return (
                      <button
                        key={opt}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        onClick={() => {
                          onExamTypeChange(opt);
                          setOpenMenu(null);
                        }}
                        className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-left text-sm rounded-lg transition-colors cursor-pointer ${
                          isSelected
                            ? "bg-blue-50 text-blue-700 font-semibold"
                            : "text-slate-700 hover:bg-slate-100 font-medium"
                        }`}
                      >
                        <span className="truncate">{opt}</span>
                        {isSelected && (
                          <Check className="w-4 h-4 text-blue-600 shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* 2. Thời gian - Spin-free numeric input + Quick-select Popover */}
          <div ref={durationRef} className="sm:col-span-4 relative">
            <label
              htmlFor="exam-duration-input"
              className="block text-sm font-bold text-slate-700 mb-1.5"
            >
              Thời gian
            </label>
            <div className="relative">
              <input
                id="exam-duration-input"
                type="number"
                min={1}
                max={300}
                inputMode="numeric"
                name="duration"
                value={duration || ""}
                autoComplete="off"
                onFocus={() => setOpenMenu("duration")}
                onClick={() => setOpenMenu("duration")}
                onChange={(e) => {
                  const parsed = parseInt(e.target.value, 10);
                  onDurationChange(Number.isNaN(parsed) ? 0 : Math.max(0, parsed));
                }}
                className="w-full min-h-[42px] border border-slate-300 rounded-xl pl-3.5 pr-12 py-2 text-sm font-semibold text-slate-800 tabular-nums bg-slate-50 focus:bg-white focus:ring-2 focus:ring-blue-500/25 focus:border-blue-500 outline-none transition-all [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                placeholder="45"
              />
              <span className="pointer-events-none select-none absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-500 text-xs font-semibold">
                phút
              </span>
            </div>

            {openMenu === "duration" && (
              <div className="absolute right-0 sm:left-0 sm:right-auto top-full mt-1.5 z-50 w-56 max-w-[calc(100vw-3rem)] bg-white border border-slate-200 rounded-xl shadow-lg p-2.5">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 mb-2">
                  <Clock className="w-3.5 h-3.5 text-blue-600" />
                  <span>Chọn nhanh thời gian</span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {DURATION_QUICK_OPTIONS.map((mins) => {
                    const isActive = Number(duration) === mins;
                    return (
                      <button
                        key={mins}
                        type="button"
                        onClick={() => {
                          onDurationChange(mins);
                          setOpenMenu(null);
                        }}
                        className={`px-2.5 py-2 rounded-lg text-xs font-semibold tabular-nums border transition-colors cursor-pointer whitespace-nowrap ${
                          isActive
                            ? "bg-blue-50 text-blue-700 border-blue-300"
                            : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                        }`}
                      >
                        {mins} phút
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Hình thức làm bài (Mẫu 1 vs Mẫu 2) */}
        <div className="pt-2 border-t border-slate-100">
          <div className="flex items-center justify-between mb-2">
            <label className="block text-sm font-bold text-slate-700">
              Hình thức làm bài (Mẫu đề)
            </label>
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-500">
                Mã đề gốc:
              </span>
              <input
                type="text"
                maxLength={8}
                value={examCode}
                onChange={(e) => {
                  const nextBase = e.target.value;
                  onExamCodeChange(nextBase);
                  const nextList = generateExamCodeList(
                    examCodeCount,
                    nextBase.trim() || "101"
                  );
                  onExamCodesChange(nextList);
                }}
                placeholder="101"
                className="w-20 border border-slate-300 rounded-lg px-2.5 py-1 text-xs font-bold text-slate-800 text-center bg-slate-50 focus:bg-white focus:ring-2 focus:ring-blue-500 outline-none tabular-nums"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => onExamFormatChange("direct")}
              className={`text-left p-3 rounded-xl border transition-all cursor-pointer ${
                examFormat === "direct"
                  ? "border-blue-500 bg-blue-50/70 ring-1 ring-blue-500/30"
                  : "border-slate-200 bg-slate-50/60 hover:bg-slate-100/70"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-800">
                  Mẫu 1: Làm trực tiếp trên đề
                </span>
                <span
                  className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center shrink-0 ${
                    examFormat === "direct"
                      ? "border-blue-600 bg-blue-600"
                      : "border-slate-300 bg-white"
                  }`}
                >
                  {examFormat === "direct" && (
                    <span className="w-1.5 h-1.5 rounded-full bg-white" />
                  )}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 mt-1 leading-snug">
                Có bảng điền đáp án Phần I, khung điểm & lời nhận xét, bảng Đ/S & cột Ghép nối.
              </p>
            </button>

            <button
              type="button"
              onClick={() => onExamFormatChange("omr-sheet")}
              className={`text-left p-3 rounded-xl border transition-all cursor-pointer ${
                examFormat === "omr-sheet"
                  ? "border-blue-500 bg-blue-50/70 ring-1 ring-blue-500/30"
                  : "border-slate-200 bg-slate-50/60 hover:bg-slate-100/70"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-800">
                  Mẫu 2: Phiếu chấm trắc nghiệm (Tô đáp án)
                </span>
                <span
                  className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center shrink-0 ${
                    examFormat === "omr-sheet"
                      ? "border-blue-600 bg-blue-600"
                      : "border-slate-300 bg-white"
                  }`}
                >
                  {examFormat === "omr-sheet" && (
                    <span className="w-1.5 h-1.5 rounded-full bg-white" />
                  )}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 mt-1 leading-snug">
                Bỏ khung điểm & bảng đáp án; Đúng/Sai dạng a,b,c,d; Ghép nối 2 cột A & B.
              </p>
            </button>
          </div>

          {/* Số lượng mã đề cần tạo (Trộn/Đảo đề tự động 1-8 mã) */}
          <div className="mt-3 p-3 rounded-xl border border-slate-200 bg-slate-50/75 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                <Shuffle className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                <span>Số lượng mã đề cần tạo (Trộn tự động)</span>
              </label>
              <div className="flex items-center gap-1">
                {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => {
                  const active = (examCodeCount || 1) === n;
                  return (
                    <button
                      key={n}
                      type="button"
                      onClick={() => {
                        onExamCodeCountChange(n);
                        onExamCodesChange(
                          generateExamCodeList(n, examCode || "101")
                        );
                      }}
                      className={`w-7 h-7 rounded-lg text-xs font-bold tabular-nums transition-all cursor-pointer border ${
                        active
                          ? "bg-blue-600 text-white border-blue-600 shadow-xs"
                          : "bg-white text-slate-700 border-slate-200 hover:bg-blue-50 hover:border-blue-300"
                      }`}
                      title={`Tạo ${n} mã đề`}
                    >
                      {n}
                    </button>
                  );
                })}
              </div>
            </div>

            {resolvedCodes.length > 1 && (
              <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-1.5 border-t border-slate-200/70">
                <span className="text-[11px] font-semibold text-slate-600 shrink-0">
                  Danh sách mã đề:
                </span>
                <input
                  type="text"
                  value={customCodesDraft}
                  onChange={(e) => setCustomCodesDraft(e.target.value)}
                  onBlur={() => {
                    const parsed = parseExamCodeInput(
                      customCodesDraft,
                      examCodeCount,
                      examCode || "101"
                    );
                    onExamCodeCountChange(parsed.length);
                    onExamCodeChange(parsed[0] || "101");
                    onExamCodesChange(parsed);
                    setCustomCodesDraft(parsed.join(", "));
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      (e.target as HTMLInputElement).blur();
                    }
                  }}
                  placeholder="101, 102, 103, 104"
                  className="flex-1 border border-slate-300 rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-800 bg-white focus:ring-2 focus:ring-blue-500/25 focus:border-blue-500 outline-none tabular-nums"
                />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default GeneralInfoSection;
