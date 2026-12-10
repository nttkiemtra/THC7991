import React, { useState, useRef, useEffect, useMemo } from "react";
import {
  AppStep,
  InputData,
  GenerationState,
  Lesson,
  Chapter,
  QuestionConfig,
  SavedExam,
  QuestionBankItem,
  VisualConfig,
  ExamError,
  ExamAnswerFormat,
} from "./types";
import StepIndicator from "./components/StepIndicator";
import Button from "./components/Button";
import MarkdownView, {
  normalizeLandscapeTableHtml,
  buildLandscapeColgroupHtml,
} from "./components/MarkdownView";
import {
  exportExamHtmlToDocxBlob,
  exportLandscapeHtmlToDocxBlob,
} from "./utils/wordDocxExporter";
import {
  DOCUMENT_FORMAT_SSOT,
  buildExcelColumnWidths,
  getDefaultVisualConfig,
} from "./utils/documentFormatConfig";
import {
  applyExamAnswerFormat,
  deriveQuestionConfigFromSpecsHtml,
  toggleAnswerReviewHighlightingOnHtml,
} from "./utils/examFormatTransformer";
import {
  buildMultiCodeAnswerKeyExcelBlob,
  buildMultiCodeAnswerKeyHtml,
  generateExamCodeList,
  generateShuffledExamVariants,
  parseExamCodeInput,
  resolveExamCodes,
} from "./utils/examShuffler";
import {
  getActiveQuestionTypes,
  QUESTION_TYPE_META,
} from "./utils/questionTypeUtils";
import HelpModal from "./components/HelpModal";
import SettingsModal from "./components/SettingsModal";
import QuestionBankModal from "./components/QuestionBankModal";
import GeneralInfoSection, {
  extractGradeNumber,
  getSuggestedDurationForExamType,
  normalizeExamTypeLabel,
} from "./components/GeneralInfoSection";
import {
  AI_MODE_OPTIONS,
  DEFAULT_AI_MODE,
  formatModelDisplayName,
  normalizeAIMode,
  getModeShortLabel,
  getValidModels,
  getActiveModelStatus,
  resolveModelRoutingPlan,
  subscribeActiveModelStatus,
  generateStep1Matrix,
  generateStep2Specs,
  generateStep3Exam,
  generateStep3BackupExam,
  extractInfoFromDocuments,
  convertMatrixFileToHtml,
  type ActiveModelStatus,
  type ValidModelCatalog,
} from "./services/geminiService";
import {
  ArrowRight,
  RotateCcw,
  FileText,
  Download,
  AlertCircle,
  Upload,
  Clock,
  Check,
  CheckCircle2,
  Target,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  Filter,
  FileUp,
  FileSpreadsheet,
  Beaker,
  Pencil,
  Save,
  X,
  LogOut,
  FileSignature,
  Split,
  Code,
  Calculator,
  RefreshCw,
  HelpCircle,
  Settings,
  Sliders,
  Archive,
  Plus,
  Minus,
  Search,
  Trash2,
  Database,
  Smartphone,
  Monitor,
  LogIn,
  User as UserIcon,
  Sparkles,
  Zap,
  Grid3X3,
  Palette,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  Type,
  Image as ImageIcon,
  Sigma,
  Table,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Shuffle,
  EyeOff,
  ListChecks,
  Copy,
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import {
  auth,
  googleProvider,
  db,
  handleFirestoreError,
  OperationType,
} from "./firebase";
import {
  signInWithPopup,
  signOut,
  onAuthStateChanged,
  User,
} from "firebase/auth";
import {
  collection,
  onSnapshot,
  query,
  where,
  doc,
  setDoc,
  deleteDoc,
  orderBy,
} from "firebase/firestore";
import * as XLSX from "xlsx";
import JSZip from "jszip";

const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB

const SAMPLE_MATRIX_HTML = `<table border="1" style="border-collapse:collapse; width:100%; table-layout:fixed; font-family:'Times New Roman', serif; font-size:9.5pt;">
  <colgroup>
    <col style="width:3%;" />
    <col style="width:13%;" />
    <col style="width:15.6%;" />
    <col style="width:3.3%;" /><col style="width:3.3%;" /><col style="width:3.3%;" />
    <col style="width:3.3%;" /><col style="width:3.3%;" /><col style="width:3.3%;" />
    <col style="width:3.3%;" /><col style="width:3.3%;" /><col style="width:3.3%;" />
    <col style="width:3.3%;" /><col style="width:3.3%;" /><col style="width:3.3%;" />
    <col style="width:3.3%;" /><col style="width:3.3%;" /><col style="width:3.3%;" />
    <col style="width:3.8%;" /><col style="width:3.8%;" /><col style="width:3.8%;" />
    <col style="width:7.5%;" />
  </colgroup>
  <thead>
    <tr style="background-color:#f2f2f2; font-weight:bold; text-align:center;">
      <th rowspan="3" style="padding:3px 2px; border:1px solid #000; white-space:nowrap;">TT</th>
      <th rowspan="3" style="padding:4px; border:1px solid #000;">Chủ đề</th>
      <th rowspan="3" style="padding:4px; border:1px solid #000;">Nội dung/Đơn vị kiến thức</th>
      <th colspan="15" style="padding:4px; border:1px solid #000;">Mức độ nhận thức</th>
      <th colspan="3" style="padding:3px 2px; border:1px solid #000; white-space:nowrap;">Tổng</th>
      <th rowspan="3" style="padding:3px 2px; border:1px solid #000; white-space:nowrap;">Tỉ lệ % điểm</th>
    </tr>
    <tr style="background-color:#f2f2f2; font-weight:bold; text-align:center;">
      <th colspan="3" style="padding:3px; border:1px solid #000;">Dạng I<br>(Trắc nghiệm)</th>
      <th colspan="3" style="padding:3px; border:1px solid #000;">Dạng II<br>(Đúng/Sai)</th>
      <th colspan="3" style="padding:3px; border:1px solid #000;">Dạng III<br>(Ghép nối)</th>
      <th colspan="3" style="padding:3px; border:1px solid #000;">Dạng IV<br>(Điền khuyết)</th>
      <th colspan="3" style="padding:3px; border:1px solid #000;">Dạng V<br>(Tự luận)</th>
      <th rowspan="2" style="padding:3px 1px; border:1px solid #000; white-space:nowrap;">Biết</th>
      <th rowspan="2" style="padding:3px 1px; border:1px solid #000; white-space:nowrap;">Hiểu</th>
      <th rowspan="2" style="padding:3px 1px; border:1px solid #000; white-space:nowrap;">VD</th>
    </tr>
    <tr style="background-color:#f2f2f2; font-weight:bold; text-align:center;">
      <th style="padding:3px 1px; border:1px solid #000; white-space:nowrap;">Biết</th>
      <th style="padding:3px 1px; border:1px solid #000; white-space:nowrap;">Hiểu</th>
      <th style="padding:3px 1px; border:1px solid #000; white-space:nowrap;">VD</th>
      <th style="padding:3px 1px; border:1px solid #000; white-space:nowrap;">Biết</th>
      <th style="padding:3px 1px; border:1px solid #000; white-space:nowrap;">Hiểu</th>
      <th style="padding:3px 1px; border:1px solid #000; white-space:nowrap;">VD</th>
      <th style="padding:3px 1px; border:1px solid #000; white-space:nowrap;">Biết</th>
      <th style="padding:3px 1px; border:1px solid #000; white-space:nowrap;">Hiểu</th>
      <th style="padding:3px 1px; border:1px solid #000; white-space:nowrap;">VD</th>
      <th style="padding:3px 1px; border:1px solid #000; white-space:nowrap;">Biết</th>
      <th style="padding:3px 1px; border:1px solid #000; white-space:nowrap;">Hiểu</th>
      <th style="padding:3px 1px; border:1px solid #000; white-space:nowrap;">VD</th>
      <th style="padding:3px 1px; border:1px solid #000; white-space:nowrap;">Biết</th>
      <th style="padding:3px 1px; border:1px solid #000; white-space:nowrap;">Hiểu</th>
      <th style="padding:3px 1px; border:1px solid #000; white-space:nowrap;">VD</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td rowspan="4" style="text-align:center; padding:4px; border:1px solid #000; vertical-align:middle;">1</td>
      <td rowspan="4" style="padding:4px; border:1px solid #000; font-weight:bold; vertical-align:middle;">Chủ đề 4. Ứng dụng tin học</td>
      <td style="padding:4px; border:1px solid #000;">Bài 8a. Làm việc với danh sách và hình ảnh</td>
      <td style="text-align:center; padding:4px; border:1px solid #000;">C1</td>
      <td style="text-align:center; padding:4px; border:1px solid #000;">C5</td>
      <td style="text-align:center; padding:4px; border:1px solid #000;">C9</td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;">1</td>
      <td style="text-align:center; padding:4px; border:1px solid #000;">1</td>
      <td style="text-align:center; padding:4px; border:1px solid #000;">1</td>
      <td style="text-align:center; padding:4px; border:1px solid #000;">7.5%</td>
    </tr>
    <tr>
      <td style="padding:4px; border:1px solid #000;">Bài 9a. Tạo đầu trang, chân trang</td>
      <td style="text-align:center; padding:4px; border:1px solid #000;">C2</td>
      <td style="text-align:center; padding:4px; border:1px solid #000;">C6</td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;">C16*</td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;">2</td>
      <td style="text-align:center; padding:4px; border:1px solid #000;">1</td>
      <td style="text-align:center; padding:4px; border:1px solid #000;">0</td>
      <td style="text-align:center; padding:4px; border:1px solid #000;">15%</td>
    </tr>
    <tr>
      <td style="padding:4px; border:1px solid #000;">Bài 10a. Định dạng nâng cao trang chiếu</td>
      <td style="text-align:center; padding:4px; border:1px solid #000;">C3</td>
      <td style="text-align:center; padding:4px; border:1px solid #000;">C7</td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;">C15*</td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;">1</td>
      <td style="text-align:center; padding:4px; border:1px solid #000;">2</td>
      <td style="text-align:center; padding:4px; border:1px solid #000;">0</td>
      <td style="text-align:center; padding:4px; border:1px solid #000;">15%</td>
    </tr>
    <tr>
      <td style="padding:4px; border:1px solid #000;">Bài 11a. Sử dụng bản mẫu trang chiếu</td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;">C10</td>
      <td style="text-align:center; padding:4px; border:1px solid #000;">C13*</td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;">1</td>
      <td style="text-align:center; padding:4px; border:1px solid #000;">0</td>
      <td style="text-align:center; padding:4px; border:1px solid #000;">1</td>
      <td style="text-align:center; padding:4px; border:1px solid #000;">12.5%</td>
    </tr>
    <tr>
      <td rowspan="3" style="text-align:center; padding:4px; border:1px solid #000; vertical-align:middle;">2</td>
      <td rowspan="3" style="padding:4px; border:1px solid #000; font-weight:bold; vertical-align:middle;">Chủ đề 5. Giải quyết vấn đề với máy tính</td>
      <td style="padding:4px; border:1px solid #000;">Bài 12. Từ thuật toán đến chương trình</td>
      <td style="text-align:center; padding:4px; border:1px solid #000;">C4</td>
      <td style="text-align:center; padding:4px; border:1px solid #000;">C8</td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;">C14*</td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;">1</td>
      <td style="text-align:center; padding:4px; border:1px solid #000;">2</td>
      <td style="text-align:center; padding:4px; border:1px solid #000;">0</td>
      <td style="text-align:center; padding:4px; border:1px solid #000;">15%</td>
    </tr>
    <tr>
      <td style="padding:4px; border:1px solid #000;">Bài 13. Biểu diễn dữ liệu</td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;">C11</td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;">C17 (1.0đ)</td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;">0</td>
      <td style="text-align:center; padding:4px; border:1px solid #000;">1</td>
      <td style="text-align:center; padding:4px; border:1px solid #000;">1</td>
      <td style="text-align:center; padding:4px; border:1px solid #000;">12.5%</td>
    </tr>
    <tr>
      <td style="padding:4px; border:1px solid #000;">Bài 14. Cấu trúc điều khiển (Scratch)</td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;">C12</td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;"></td>
      <td style="text-align:center; padding:4px; border:1px solid #000;">C18 (2.0đ)</td>
      <td style="text-align:center; padding:4px; border:1px solid #000;">0</td>
      <td style="text-align:center; padding:4px; border:1px solid #000;">0</td>
      <td style="text-align:center; padding:4px; border:1px solid #000;">2</td>
      <td style="text-align:center; padding:4px; border:1px solid #000;">22.5%</td>
    </tr>
    <tr style="background-color:#f9f9f9; font-weight:bold; text-align:center;">
      <td colspan="3" style="padding:6px; border:1px solid #000; text-align:right;">Tổng số câu</td>
      <td style="padding:4px; border:1px solid #000;">4</td>
      <td style="padding:4px; border:1px solid #000;">4</td>
      <td style="padding:4px; border:1px solid #000;">4</td>
      <td style="padding:4px; border:1px solid #000;">1</td>
      <td style="padding:4px; border:1px solid #000;">1</td>
      <td style="padding:4px; border:1px solid #000;">0</td>
      <td style="padding:4px; border:1px solid #000;">0</td>
      <td style="padding:4px; border:1px solid #000;">1</td>
      <td style="padding:4px; border:1px solid #000;">0</td>
      <td style="padding:4px; border:1px solid #000;">1</td>
      <td style="padding:4px; border:1px solid #000;">0</td>
      <td style="padding:4px; border:1px solid #000;">0</td>
      <td style="padding:4px; border:1px solid #000;">0</td>
      <td style="padding:4px; border:1px solid #000;">1</td>
      <td style="padding:4px; border:1px solid #000;">1</td>
      <td style="padding:4px; border:1px solid #000;">6</td>
      <td style="padding:4px; border:1px solid #000;">7</td>
      <td style="padding:4px; border:1px solid #000;">5</td>
      <td style="padding:4px; border:1px solid #000;">18</td>
    </tr>
    <tr style="background-color:#f9f9f9; font-weight:bold; text-align:center;">
      <td colspan="3" style="padding:6px; border:1px solid #000; text-align:right;">Tổng điểm</td>
      <td colspan="3" style="padding:4px; border:1px solid #000;">3.0</td>
      <td colspan="3" style="padding:4px; border:1px solid #000;">2.0</td>
      <td colspan="3" style="padding:4px; border:1px solid #000;">1.0</td>
      <td colspan="3" style="padding:4px; border:1px solid #000;">1.0</td>
      <td colspan="3" style="padding:4px; border:1px solid #000;">3.0</td>
      <td style="padding:4px; border:1px solid #000;">3.0</td>
      <td style="padding:4px; border:1px solid #000;">4.0</td>
      <td style="padding:4px; border:1px solid #000;">3.0</td>
      <td style="padding:4px; border:1px solid #000;">10.0</td>
    </tr>
    <tr style="background-color:#f9f9f9; font-weight:bold; text-align:center;">
      <td colspan="3" style="padding:6px; border:1px solid #000; text-align:right;">Tỉ lệ %</td>
      <td colspan="3" style="padding:4px; border:1px solid #000;">30%</td>
      <td colspan="3" style="padding:4px; border:1px solid #000;">20%</td>
      <td colspan="3" style="padding:4px; border:1px solid #000;">10%</td>
      <td colspan="3" style="padding:4px; border:1px solid #000;">10%</td>
      <td colspan="3" style="padding:4px; border:1px solid #000;">30%</td>
      <td style="padding:4px; border:1px solid #000;">30%</td>
      <td style="padding:4px; border:1px solid #000;">40%</td>
      <td style="padding:4px; border:1px solid #000;">30%</td>
      <td style="padding:4px; border:1px solid #000;">100%</td>
    </tr>
  </tbody>
</table>`;

const SAMPLE_SPECS_HTML = `<table border="1" style="border-collapse:collapse; width:100%; table-layout:fixed; font-family:'Times New Roman', serif; font-size:9.5pt;">
  <colgroup>
    <col style="width:3%;" />
    <col style="width:9%;" />
    <col style="width:9.5%;" />
    <col style="width:35%;" />
    <col style="width:2.9%;" /><col style="width:2.9%;" /><col style="width:2.9%;" />
    <col style="width:2.9%;" /><col style="width:2.9%;" /><col style="width:2.9%;" />
    <col style="width:2.9%;" /><col style="width:2.9%;" /><col style="width:2.9%;" />
    <col style="width:2.9%;" /><col style="width:2.9%;" /><col style="width:2.9%;" />
    <col style="width:2.9%;" /><col style="width:2.9%;" /><col style="width:2.9%;" />
  </colgroup>
  <thead>
    <tr style="background-color:#f2f2f2; font-weight:bold; text-align:center;">
      <th rowspan="3" style="padding:3px 2px; border:1px solid #000; white-space:nowrap;">TT</th>
      <th rowspan="3" style="padding:4px; border:1px solid #000;">Chủ đề</th>
      <th rowspan="3" style="padding:4px; border:1px solid #000;">Nội dung/Đơn vị kiến thức</th>
      <th rowspan="3" style="padding:4px; border:1px solid #000;">Mức độ kiểm tra, đánh giá</th>
      <th colspan="15" style="padding:4px; border:1px solid #000;">Số câu hỏi theo mức độ nhận thức</th>
    </tr>
    <tr style="background-color:#f2f2f2; font-weight:bold; text-align:center;">
      <th colspan="3" style="padding:3px; border:1px solid #000;">Dạng I<br>(Trắc nghiệm)</th>
      <th colspan="3" style="padding:3px; border:1px solid #000;">Dạng II<br>(Đúng/Sai)</th>
      <th colspan="3" style="padding:3px; border:1px solid #000;">Dạng III<br>(Ghép nối)</th>
      <th colspan="3" style="padding:3px; border:1px solid #000;">Dạng IV<br>(Điền khuyết)</th>
      <th colspan="3" style="padding:3px; border:1px solid #000;">Dạng V<br>(Tự luận)</th>
    </tr>
    <tr style="background-color:#f2f2f2; font-weight:bold; text-align:center;">
      <th style="padding:3px 1px; border:1px solid #000; white-space:nowrap;">Biết</th>
      <th style="padding:3px 1px; border:1px solid #000; white-space:nowrap;">Hiểu</th>
      <th style="padding:3px 1px; border:1px solid #000; white-space:nowrap;">VD</th>
      <th style="padding:3px 1px; border:1px solid #000; white-space:nowrap;">Biết</th>
      <th style="padding:3px 1px; border:1px solid #000; white-space:nowrap;">Hiểu</th>
      <th style="padding:3px 1px; border:1px solid #000; white-space:nowrap;">VD</th>
      <th style="padding:3px 1px; border:1px solid #000; white-space:nowrap;">Biết</th>
      <th style="padding:3px 1px; border:1px solid #000; white-space:nowrap;">Hiểu</th>
      <th style="padding:3px 1px; border:1px solid #000; white-space:nowrap;">VD</th>
      <th style="padding:3px 1px; border:1px solid #000; white-space:nowrap;">Biết</th>
      <th style="padding:3px 1px; border:1px solid #000; white-space:nowrap;">Hiểu</th>
      <th style="padding:3px 1px; border:1px solid #000; white-space:nowrap;">VD</th>
      <th style="padding:3px 1px; border:1px solid #000; white-space:nowrap;">Biết</th>
      <th style="padding:3px 1px; border:1px solid #000; white-space:nowrap;">Hiểu</th>
      <th style="padding:3px 1px; border:1px solid #000; white-space:nowrap;">VD</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td rowspan="4" style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;">1</td>
      <td rowspan="4" style="padding:6px; border:1px solid #000; font-weight:bold; vertical-align:middle;">Chủ đề 4. Ứng dụng tin học</td>
      <td style="padding:6px; border:1px solid #000; vertical-align:top;">Bài 8a. Làm việc với danh sách và hình ảnh</td>
      <td style="padding:6px; border:1px solid #000; vertical-align:top; text-align:left; line-height:1.4;">
        <strong>Biết:</strong> Nhận biết được các loại danh sách liệt kê dạng ký hiệu (bullets) và số thứ tự (numbering) trong văn bản.<br/>
        <strong>Hiểu:</strong> Giải thích được cách chèn, thay đổi kích thước và vị trí của hình ảnh để minh họa cho nội dung văn bản.<br/>
        <strong>Vận dụng:</strong> Sử dụng kết hợp danh sách và hình ảnh để trình bày một đoạn văn bản khoa học, rõ ràng.
      </td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;">C1</td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;">C5</td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;">C9</td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
    </tr>
    <tr>
      <td style="padding:6px; border:1px solid #000; vertical-align:top;">Bài 9a. Tạo đầu trang, chân trang</td>
      <td style="padding:6px; border:1px solid #000; vertical-align:top; text-align:left; line-height:1.4;">
        <strong>Biết:</strong> Nêu được khái niệm và vị trí của Header (đầu trang) và Footer (chân trang) trong văn bản.<br/>
        <strong>Hiểu:</strong> Hiểu được ý nghĩa của việc tự động đánh số trang và chèn các thông tin bổ sung (tên tác giả, ngày tháng) vào trang văn bản.<br/>
        <strong>Vận dụng:</strong> Thực hiện tạo và định dạng đầu trang, chân trang thống nhất cho toàn bộ tài liệu.
      </td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;">C2</td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;">C6</td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;">C16*</td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
    </tr>
    <tr>
      <td style="padding:6px; border:1px solid #000; vertical-align:top;">Bài 10a. Định dạng nâng cao trang chiếu</td>
      <td style="padding:6px; border:1px solid #000; vertical-align:top; text-align:left; line-height:1.4;">
        <strong>Biết:</strong> Nhận biết các công cụ thay đổi màu nền (Background), phông chữ và bố cục (Layout) cho trang chiếu.<br/>
        <strong>Hiểu:</strong> Giải thích được các quy tắc thiết kế trang chiếu chuyên nghiệp về sự phối hợp màu sắc và độ tương phản giữa chữ và nền.<br/>
        <strong>Vận dụng:</strong> Tạo được bài trình chiếu có phong cách thiết kế nhất quán, thẩm mỹ.
      </td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;">C3</td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;">C7</td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;">C15*</td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
    </tr>
    <tr>
      <td style="padding:6px; border:1px solid #000; vertical-align:top;">Bài 11a. Sử dụng bản mẫu trang chiếu</td>
      <td style="padding:6px; border:1px solid #000; vertical-align:top; text-align:left; line-height:1.4;">
        <strong>Biết:</strong> Biết cách tìm kiếm và áp dụng các mẫu thiết kế (Templates) có sẵn trong phần mềm trình chiếu.<br/>
        <strong>Hiểu:</strong> Hiểu được lợi ích của việc sử dụng bản mẫu để đảm bảo tính chuyên nghiệp và tiết kiệm thời gian thiết kế.<br/>
        <strong>Vận dụng:</strong> Tùy biến các thành phần trong bản mẫu để phù hợp với nội dung của một chủ đề cụ thể.
      </td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;">C10</td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;">C13*</td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
    </tr>
    <tr>
      <td rowspan="3" style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;">2</td>
      <td rowspan="3" style="padding:6px; border:1px solid #000; font-weight:bold; vertical-align:middle;">Chủ đề 5. Giải quyết vấn đề với máy tính</td>
      <td style="padding:6px; border:1px solid #000; vertical-align:top;">Bài 12. Từ thuật toán đến chương trình</td>
      <td style="padding:6px; border:1px solid #000; vertical-align:top; text-align:left; line-height:1.4;">
        <strong>Biết:</strong> Nêu được khái niệm thuật toán và chương trình máy tính; hiểu chương trình là bản mô tả thuật toán cho máy tính thực hiện.<br/>
        <strong>Hiểu:</strong> Giải thích được mối liên hệ giữa các bước trong thuật toán và các dòng lệnh tương ứng trong chương trình.<br/>
        <strong>Vận dụng:</strong> Mô tả được thuật toán cho một bài toán đơn giản bằng ngôn ngữ tự nhiên hoặc sơ đồ khối.
      </td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;">C4</td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;">C8</td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;">C14*</td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
    </tr>
    <tr>
      <td style="padding:6px; border:1px solid #000; vertical-align:top;">Bài 13. Biểu diễn dữ liệu</td>
      <td style="padding:6px; border:1px solid #000; vertical-align:top; text-align:left; line-height:1.4;">
        <strong>Biết:</strong> Nhận biết các kiểu dữ liệu cơ bản trong lập trình như số (number), xâu ký tự (string), logic (boolean).<br/>
        <strong>Hiểu:</strong> Giải thích được vai trò của biến trong việc lưu trữ và quản lý dữ liệu có thể thay đổi trong quá trình thực hiện chương trình.<br/>
        <strong>Vận dụng:</strong> Thực hiện khai báo biến và gán giá trị cho biến trong các tình huống lập trình cụ thể.
      </td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;">C11</td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;">C17 (1.0đ)</td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
    </tr>
    <tr>
      <td style="padding:6px; border:1px solid #000; vertical-align:top;">Bài 14. Cấu trúc điều khiển (Scratch)</td>
      <td style="padding:6px; border:1px solid #000; vertical-align:top; text-align:left; line-height:1.4;">
        <strong>Biết:</strong> Nhận biết được các khối lệnh cấu trúc rẽ nhánh (if-then) và cấu trúc lặp (repeat, forever) trong Scratch.<br/>
        <strong>Hiểu:</strong> Giải thích được kịch bản hoạt động của một đoạn mã Scratch có sử dụng các câu lệnh điều khiển.<br/>
        <strong>Vận dụng:</strong> Viết được chương trình Scratch hoàn chỉnh sử dụng cấu trúc rẽ nhánh hoặc lặp để giải quyết một bài toán thực tế (ví dụ: tính toán, vẽ hình, hoặc trò chơi đơn giản).
      </td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;">C12</td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;"></td>
      <td style="text-align:center; padding:6px; border:1px solid #000; vertical-align:middle;">C18 (2.0đ)</td>
    </tr>
    <tr style="background-color:#f9f9f9; font-weight:bold; text-align:center;">
      <td colspan="4" style="padding:6px; border:1px solid #000; text-align:right;">Tổng số câu</td>
      <td style="padding:4px; border:1px solid #000;">4</td>
      <td style="padding:4px; border:1px solid #000;">4</td>
      <td style="padding:4px; border:1px solid #000;">4</td>
      <td style="padding:4px; border:1px solid #000;">1</td>
      <td style="padding:4px; border:1px solid #000;">1</td>
      <td style="padding:4px; border:1px solid #000;">0</td>
      <td style="padding:4px; border:1px solid #000;">0</td>
      <td style="padding:4px; border:1px solid #000;">1</td>
      <td style="padding:4px; border:1px solid #000;">0</td>
      <td style="padding:4px; border:1px solid #000;">1</td>
      <td style="padding:4px; border:1px solid #000;">0</td>
      <td style="padding:4px; border:1px solid #000;">0</td>
      <td style="padding:4px; border:1px solid #000;">0</td>
      <td style="padding:4px; border:1px solid #000;">1</td>
      <td style="padding:4px; border:1px solid #000;">1</td>
    </tr>
    <tr style="background-color:#f9f9f9; font-weight:bold; text-align:center;">
      <td colspan="4" style="padding:6px; border:1px solid #000; text-align:right;">Tổng điểm</td>
      <td colspan="3" style="padding:4px; border:1px solid #000;">3.0</td>
      <td colspan="3" style="padding:4px; border:1px solid #000;">2.0</td>
      <td colspan="3" style="padding:4px; border:1px solid #000;">1.0</td>
      <td colspan="3" style="padding:4px; border:1px solid #000;">1.0</td>
      <td colspan="3" style="padding:4px; border:1px solid #000;">3.0</td>
    </tr>
    <tr style="background-color:#f9f9f9; font-weight:bold; text-align:center;">
      <td colspan="4" style="padding:6px; border:1px solid #000; text-align:right;">Tỉ lệ %</td>
      <td colspan="3" style="padding:4px; border:1px solid #000;">30%</td>
      <td colspan="3" style="padding:4px; border:1px solid #000;">20%</td>
      <td colspan="3" style="padding:4px; border:1px solid #000;">10%</td>
      <td colspan="3" style="padding:4px; border:1px solid #000;">10%</td>
      <td colspan="3" style="padding:4px; border:1px solid #000;">30%</td>
    </tr>
  </tbody>
</table>`;

const LoadingOverlay: React.FC<{
  message: string;
  modelStatusText?: string;
}> = ({ message, modelStatusText }) => (
  <motion.div
    initial={{ opacity: 0 }}
    animate={{ opacity: 1 }}
    exit={{ opacity: 0 }}
    className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-900/40 backdrop-blur-sm px-4"
  >
    <motion.div
      initial={{ scale: 0.9, y: 20 }}
      animate={{ scale: 1, y: 0 }}
      className="bg-white rounded-3xl p-8 max-w-sm w-full shadow-2xl overflow-hidden relative"
    >
      <div className="absolute top-0 left-0 w-full h-1.5 bg-slate-100 overflow-hidden">
        <motion.div
          className="h-full bg-gradient-to-r from-blue-500 via-indigo-500 to-blue-600"
          animate={{ width: ["0%", "100%"] }}
          transition={{ duration: 15, repeat: Infinity, ease: "linear" }}
        />
      </div>

      <div className="relative z-10">
        <div className="flex justify-center mb-6">
          <div className="relative">
            <motion.div
              animate={{ rotate: 360 }}
              transition={{ duration: 8, repeat: Infinity, ease: "linear" }}
              className="w-20 h-20 rounded-full border-2 border-dashed border-blue-200"
            />
            <div className="absolute inset-0 flex items-center justify-center">
              <motion.div
                animate={{
                  scale: [1, 1.15, 1],
                  rotate: [0, 5, -5, 0],
                }}
                transition={{ duration: 3, repeat: Infinity }}
                className="bg-blue-600 w-12 h-12 rounded-2xl flex items-center justify-center shadow-lg shadow-blue-200"
              >
                <Sparkles className="w-6 h-6 text-white" />
              </motion.div>
            </div>
          </div>
        </div>

        <div className="text-center">
          <h3 className="text-lg font-bold text-slate-800 mb-2 uppercase tracking-tight">
            {message}
          </h3>
          <p className="text-sm text-slate-500 leading-relaxed font-medium">
            Hệ thống AI đang xử lý dữ liệu của bạn.
            <br />
            Vui lòng không đóng trình duyệt.
          </p>
        </div>

        <div className="mt-8 flex items-center justify-center gap-2">
          <div className="flex gap-1">
            {[0, 1, 2].map((i) => (
              <motion.div
                key={i}
                animate={{ scale: [1, 1.5, 1], opacity: [0.3, 1, 0.3] }}
                transition={{ duration: 1, repeat: Infinity, delay: i * 0.2 }}
                className="w-2 h-2 bg-blue-500 rounded-full"
              />
            ))}
          </div>
          <span className="text-[10px] font-bold text-blue-500 uppercase tracking-widest ml-1">
            AI Thinking...
          </span>
        </div>

        <div className="mt-6 pt-6 border-t border-slate-100 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-slate-400 truncate">
            <Zap className="w-3.5 h-3.5 flex-shrink-0" />
            <span className="text-[11px] font-medium truncate">
              {modelStatusText || "Pháp sư AI"}
            </span>
          </div>
          <div className="text-[10px] font-bold text-slate-400 uppercase flex-shrink-0">
            Đang xử lý
          </div>
        </div>
      </div>
    </motion.div>
  </motion.div>
);

const App: React.FC = () => {
  const [currentStep, setCurrentStep] = useState<AppStep>(AppStep.INPUT);
  const [completedSteps, setCompletedSteps] = useState<number>(0);

  // -- Auth State --
  const [user, setUser] = useState<User | null>(null);
  const [isAuthReady, setIsAuthReady] = useState(false);

  // -- Help Modal State --
  const [showHelp, setShowHelp] = useState(false);

  // -- AI Model Settings State --
  const [aiModel, setAiModel] = useState<string>(DEFAULT_AI_MODE);
  const [showSettingsModal, setShowSettingsModal] = useState<boolean>(false);
  const [validModelCatalog, setValidModelCatalog] =
    useState<ValidModelCatalog | null>(null);
  const [activeModelStatus, setActiveModelStatus] = useState<ActiveModelStatus>(
    () => getActiveModelStatus()
  );

  useEffect(() => {
    const unsubscribe = subscribeActiveModelStatus(setActiveModelStatus);
    getValidModels()
      .then(setValidModelCatalog)
      .catch(() => {});
    return unsubscribe;
  }, []);

  const displayedModelStatus = React.useMemo<ActiveModelStatus>(() => {
    if (activeModelStatus.isRunning) return activeModelStatus;
    const taskForStep =
      currentStep === AppStep.SPECS || currentStep === AppStep.EXAM
        ? "exam"
        : currentStep === AppStep.MATRIX
          ? "specs"
          : "matrix";
    const plan = resolveModelRoutingPlan(aiModel, taskForStep, validModelCatalog);
    const predictedModel = plan.primaryModels[0] || activeModelStatus.model;
    return {
      model: predictedModel,
      modelDisplayName: formatModelDisplayName(predictedModel),
      thinkingLevel: plan.thinkingLevel,
      thinkingLabel: plan.thinkingLabel,
      modeLabel: getModeShortLabel(aiModel),
      isRunning: false,
    };
  }, [activeModelStatus, aiModel, currentStep, validModelCatalog]);

  // -- Saved Exams State --
  const [savedExams, setSavedExams] = useState<SavedExam[]>([]);
  const [showSavedExams, setShowSavedExams] = useState(false);

  // -- Preview States --
  const [isPreviewMobile, setIsPreviewMobile] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  // -- Question Bank State --
  const [showQuestionBank, setShowQuestionBank] = useState(false);
  const [selectionContext, setSelectionContext] = useState<
    "pre-select" | "insert" | null
  >(null);
  const [prefillQuestionContent, setPrefillQuestionContent] = useState("");

  // Firebase Auth Listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setIsAuthReady(true);

      // Sync profile to Firestore if new user
      if (currentUser) {
        const profileRef = doc(db, "users", currentUser.uid, "profile", "data");
        // Use a simpler set without overwriting createdAt if we can,
        // but for now we'll just keep it simple and rely on the fixed rules.
        // To be extra safe, we only send what's needed.
        const profileData: any = {
          uid: currentUser.uid,
          email: currentUser.email,
          displayName: currentUser.displayName,
          photoURL: currentUser.photoURL,
          updatedAt: new Date().toISOString(),
        };

        // We only set createdAt on first write if we were being fancy,
        // but setDoc with merge is fine now that rules are relaxed.
        setDoc(profileRef, profileData, { merge: true }).catch((err) => {
          console.error("Profile sync error:", err);
          handleFirestoreError(err, OperationType.WRITE, profileRef.path);
        });
      }
    });

    return () => unsubscribe();
  }, []);

  // Sync Saved Exams from Firestore
  useEffect(() => {
    if (!isAuthReady || !user) {
      // Fallback to localStorage if not logged in
      const stored = localStorage.getItem("ais_saved_exams");
      if (stored) {
        try {
          setSavedExams(JSON.parse(stored));
        } catch (e) {
          console.error("Failed to parse saved exams", e);
        }
      } else {
        setSavedExams([]);
      }
      return;
    }

    const examsRef = collection(db, "users", user.uid, "exams");
    const q = query(examsRef, orderBy("createdAt", "desc"));

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const exams = snapshot.docs.map((doc) => doc.data() as SavedExam);
        setSavedExams(exams);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, examsRef.path),
    );

    return () => unsubscribe();
  }, [user, isAuthReady]);

  // Sync Question Bank handled inside QuestionBankModal

  // -- Data State --
  const [inputData, setInputData] = useState<InputData>({
    subject: "",
    grade: "8",
    duration: 45,
    examType: "Kiểm tra Giữa kì I",
    topics: "",
    additionalNotes: "",
    chapters: [],
    questionConfig: {
      type1: { biet: 4, hieu: 4, van_dung: 4 },
      type2: { biet: 1, hieu: 0, van_dung: 0 },
      type3: { biet: 0, hieu: 1, van_dung: 0 },
      type4: { biet: 0, hieu: 0, van_dung: 1 },
      essay: { biet: 0, hieu: 0, van_dung: 2 },
    },
    essayScoreDistribution: {
      biet: [],
      hieu: [],
      van_dung: [1.5, 1.5], // Default for 2 VD questions
    },
    temperature: 0.6,
    equationFormat: "MathType (OLE) — sửa được bằng MathType",
    useTikZ: false,
    tikzRetries: 2,
    examFormat: "direct",
    examCode: "101",
    examCodeCount: 1,
    examCodes: ["101"],
    shuffleMcqByLevel: false,
    hideLevelTagsOnExam: true,
  });

  // -- Multi-Code Exam Shuffle & Preview States --
  const [activePreviewCode, setActivePreviewCode] = useState<string>("101");
  const [previewExamViewMode, setPreviewExamViewMode] = useState<"exam" | "multi-key">("exam");
  const [shuffleSeed, setShuffleSeed] = useState<number>(0);
  const [step4CodesDraft, setStep4CodesDraft] = useState<string>("101");
  const [reviewHighlightEnabled, setReviewHighlightEnabled] = useState<boolean>(true);

  // -- Equivalent Backup Exam (Đề dự phòng) States --
  const [activeExamSet, setActiveExamSet] = useState<"official" | "backup">("official");
  const [isGeneratingBackup, setIsGeneratingBackup] = useState<boolean>(false);
  const [backupExamCodes, setBackupExamCodes] = useState<string[]>(["201"]);
  const [backupActivePreviewCode, setBackupActivePreviewCode] = useState<string>("201");
  const [backupShuffleSeed, setBackupShuffleSeed] = useState<number>(0);
  const [backupCodesDraft, setBackupCodesDraft] = useState<string>("201");
  const [editingExamSet, setEditingExamSet] = useState<"official" | "backup">("official");

  // -- Exam & AI Configuration States --
  const [showAdvancedSettings, setShowAdvancedSettings] = useState(false);
  const [isManualDuration, setIsManualDuration] = useState(false);
  const [temperature, setTemperature] = useState<number>(0.6);
  const [equationFormat, setEquationFormat] = useState<string>("MathType (OLE) — sửa được bằng MathType");
  const [useTikZ, setUseTikZ] = useState<boolean>(false);
  const [tikzRetries, setTikzRetries] = useState<number>(2);

  // -- UI State --
  const [selectedLessonIds, setSelectedLessonIds] = useState<Set<string>>(
    new Set(),
  );
  const [expandedChapterIds, setExpandedChapterIds] = useState<Set<string>>(
    new Set(),
  );

  // -- Editing & A4 Landscape Paper Zoom State --
  const A4_LANDSCAPE_WIDTH_PX = DOCUMENT_FORMAT_SSOT.landscape.widthPx; // 297mm @ 96dpi
  const A4_LANDSCAPE_MIN_HEIGHT_PX = DOCUMENT_FORMAT_SSOT.landscape.minHeightPx; // 210mm @ 96dpi
  const [isEditing, setIsEditing] = useState(false);
  const [editValue, setEditValue] = useState("");
  const editorRef = useRef<HTMLDivElement>(null);
  const paperViewportRef = useRef<HTMLDivElement>(null);
  const paperSurfaceRef = useRef<HTMLDivElement>(null);
  const [paperZoomMode, setPaperZoomMode] = useState<"fit" | "manual">("fit");
  const [paperManualZoom, setPaperManualZoom] = useState<number>(1);
  const [paperFitZoom, setPaperFitZoom] = useState<number>(1);
  const [paperUnscaledHeight, setPaperUnscaledHeight] = useState<number>(
    A4_LANDSCAPE_MIN_HEIGHT_PX,
  );
  const effectivePaperZoom =
    paperZoomMode === "fit" ? paperFitZoom : paperManualZoom;

  const [genState, setGenState] = useState<GenerationState>({
    matrix: "",
    specs: "",
    exam: "",
    backupExam: "",
    isLoading: false,
    error: null,
  });

  const [visualConfig, setVisualConfig] = useState<VisualConfig>(() =>
    getDefaultVisualConfig(),
  );

  const [errorReport, setErrorReport] = useState<ExamError[]>([]);

  // -- Save & Delete UI States --
  const [showSaveNamingModal, setShowSaveNamingModal] = useState(false);
  const [proposedExamTitle, setProposedExamTitle] = useState("");
  const [showDeleteConfirm, setShowDeleteConfirm] = useState<{
    id: string;
    title: string;
  } | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Success Toast Auto-hide
  useEffect(() => {
    if (successMessage) {
      const timer = setTimeout(() => setSuccessMessage(null), 3000);
      return () => clearTimeout(timer);
    }
  }, [successMessage]);

  // Background error scanner (synchronized with inputData.questionConfig)
  useEffect(() => {
    const activeExamSource =
      activeExamSet === "backup" ? genState.backupExam || "" : genState.exam;
    if (currentStep === AppStep.EXAM && (activeExamSource || isEditing)) {
      const content = isEditing ? editValue : activeExamSource;
      const timeoutId = setTimeout(() => {
        const errors: ExamError[] = [];
        const q = inputData.questionConfig;
        const expectedTotal =
          q.type1.biet + q.type1.hieu + q.type1.van_dung +
          q.type2.biet + q.type2.hieu + q.type2.van_dung +
          q.type3.biet + q.type3.hieu + q.type3.van_dung +
          q.type4.biet + q.type4.hieu + q.type4.van_dung +
          q.essay.biet + q.essay.hieu + q.essay.van_dung;

        const keyIdx = content.search(/HƯỚNG DẪN CHẤM/i);
        const examOnlyPart = keyIdx !== -1 ? content.substring(0, keyIdx) : content;

        // 1. Check Total Score & Answer Key presence
        if (!content.includes("10.0") && !content.includes("10 điểm")) {
          errors.push({
            id: "total-score",
            type: "scoring",
            severity: "high",
            message: "Thiếu thông tin tổng điểm 10.0 trong đề thi/thang điểm.",
            suggestedFix:
              'Thêm "Tổng điểm: 10.0" vào phần hướng dẫn chấm.',
          });
        }
        if (keyIdx === -1) {
          errors.push({
            id: "missing-answer-key",
            type: "content",
            severity: "high",
            message: 'Thiếu phần "HƯỚNG DẪN CHẤM" ở cuối đề thi.',
            suggestedFix: "Bấm 'Tạo lại Đề thi' để AI bổ sung thang điểm.",
          });
        }

        // 2. Check configured active parts exist sequentially & question count matches config
        const activeTypesForCheck = getActiveQuestionTypes(q);
        const expectedParts = activeTypesForCheck.map((t) => t.phanLabel);

        const missingParts = expectedParts.filter(
          (p) => !new RegExp(`${p}\\b`, "i").test(examOnlyPart)
        );
        if (missingParts.length > 0) {
          errors.push({
            id: "structure-consistency",
            type: "content",
            severity: "medium",
            message: `Thiếu mục đã cấu hình: ${missingParts.join(", ")}.`,
            suggestedFix: "Kiểm tra lại Bảng đặc tả hoặc bấm 'Tạo lại Đề thi'.",
          });
        }

        const plainExamText = examOnlyPart.replace(/<[^>]+>/g, " ");
        const qMatches = plainExamText.match(/(?:^|\s)Câu\s+\d+\s*[.:]/gi) || [];
        if (expectedTotal > 0 && qMatches.length !== expectedTotal) {
          errors.push({
            id: "question-count-mismatch",
            type: "scoring",
            severity: "high",
            message: `Số câu phát hiện trong đề (${qMatches.length}) chưa khớp cấu hình (${expectedTotal} câu).`,
            suggestedFix: "Kiểm tra lại đánh số Câu 1..N hoặc bấm 'Tạo lại Đề thi'.",
          });
        }

        // 3. Check for unfilled dot/bracket placeholders in visible text
        if (/\[\s*Nội dung|\{\s*Nội dung|\.{5,}/i.test(plainExamText)) {
          errors.push({
            id: "placeholders-found",
            type: "formatting",
            severity: "low",
            message:
              "Phát hiện ký hiệu giữ chỗ hoặc dấu chấm chưa được chuẩn hóa.",
            suggestedFix:
              "Kiểm tra lại nội dung và xóa các ký hiệu giữ chỗ nếu có.",
          });
        }

        // 4. Citation check
        if (
          inputData.referenceFiles &&
          inputData.referenceFiles.length > 0 &&
          !content.toLowerCase().includes("nguồn") &&
          !content.toLowerCase().includes("trích dẫn")
        ) {
          errors.push({
            id: "citation-missing",
            type: "citation",
            severity: "medium",
            message:
              "Bạn đã tải lên tài liệu tham khảo nhưng chưa thấy trích dẫn nguồn.",
            suggestedFix:
              'Thêm mục "Nguồn tham khảo" để đảm bảo tính minh bạch.',
          });
        }

        setErrorReport(errors);
      }, 1000); // Debounce scan
      return () => clearTimeout(timeoutId);
    } else {
      setErrorReport([]);
    }
  }, [
    currentStep,
    activeExamSet,
    genState.exam,
    genState.backupExam,
    editValue,
    isEditing,
    inputData.referenceFiles,
    inputData.questionConfig,
  ]);

  const [isAnalyzingFile, setIsAnalyzingFile] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const matrixUploadRef = useRef<HTMLInputElement>(null);
  const matrixDirectUploadRef = useRef<HTMLInputElement>(null);

  // --- Effect to handle Edit Mode vs Loading ---
  useEffect(() => {
    if (genState.isLoading) {
      setIsEditing(false);
    }
  }, [genState.isLoading]);

  // --- Track A4 Landscape viewport width (Fit mode) & unscaled paper height ---
  useEffect(() => {
    const isLandscapeStep =
      currentStep === AppStep.MATRIX || currentStep === AppStep.SPECS;
    if (!isLandscapeStep) return;

    const updateDimensions = () => {
      if (paperViewportRef.current) {
        const isSmallScreen = typeof window !== "undefined" && window.innerWidth < 640;
        const horizontalPadding = isSmallScreen ? 16 : 48;
        const availableWidth = Math.max(
          220,
          paperViewportRef.current.clientWidth - horizontalPadding,
        );
        const fitRatio = Math.min(
          1,
          Math.max(0.25, Math.floor((availableWidth / A4_LANDSCAPE_WIDTH_PX) * 100) / 100),
        );
        setPaperFitZoom(fitRatio);
      }
      if (paperSurfaceRef.current) {
        setPaperUnscaledHeight(
          Math.max(
            A4_LANDSCAPE_MIN_HEIGHT_PX,
            paperSurfaceRef.current.offsetHeight,
          ),
        );
      }
    };

    updateDimensions();
    const observer =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => updateDimensions())
        : null;

    if (observer && paperViewportRef.current) {
      observer.observe(paperViewportRef.current);
    }
    if (observer && paperSurfaceRef.current) {
      observer.observe(paperSurfaceRef.current);
    }
    window.addEventListener("resize", updateDimensions);

    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", updateDimensions);
    };
  }, [currentStep, isEditing, genState.matrix, genState.specs, editValue]);

  // --- Helpers ---

  const applySmartFilter = (type: string, chapters: Chapter[]) => {
    const lowerType = type.toLowerCase().trim();
    let startWeek = 0;
    let endWeek = 100;

    if (
      lowerType.includes("giữa kì i") ||
      lowerType.includes("giữa kỳ 1") ||
      lowerType.includes("giữa học kỳ 1") ||
      lowerType.includes("giữa học kì i")
    ) {
      if (!lowerType.includes("ii") && !lowerType.includes("2")) {
        startWeek = 1;
        endWeek = 9;
      } else {
        startWeek = 19;
        endWeek = 27;
      }
    } else if (
      lowerType.includes("cuối kì i") ||
      lowerType.includes("cuối kỳ 1") ||
      lowerType.includes("cuối học kỳ 1") ||
      lowerType.includes("cuối học kì i")
    ) {
      if (!lowerType.includes("ii") && !lowerType.includes("2")) {
        startWeek = 1;
        endWeek = 18;
      } else {
        startWeek = 19;
        endWeek = 35;
      }
    } else if (
      lowerType.includes("giữa kì ii") ||
      lowerType.includes("giữa kỳ 2") ||
      lowerType.includes("giữa học kỳ 2") ||
      lowerType.includes("giữa học kì ii")
    ) {
      startWeek = 19;
      endWeek = 27;
    } else if (
      lowerType.includes("cuối kì ii") ||
      lowerType.includes("cuối kỳ 2") ||
      lowerType.includes("cuối học kỳ 2") ||
      lowerType.includes("cuối học kì ii")
    ) {
      startWeek = 19;
      endWeek = 35;
    }

    const newSelected = new Set<string>();
    const newExpanded = new Set<string>();

    chapters.forEach((chap) => {
      let hasSelectedLesson = false;
      chap.lessons.forEach((lesson) => {
        const lStart = lesson.weekStart || 0;
        const lEnd = lesson.weekEnd || 100;

        if (lStart <= endWeek && lEnd >= startWeek) {
          newSelected.add(lesson.id);
          hasSelectedLesson = true;
        }
      });
      if (hasSelectedLesson) newExpanded.add(chap.id);
    });

    setSelectedLessonIds(newSelected);
    setExpandedChapterIds(newExpanded);
  };

  // --- Score Calculation Logic ---
  const scoreStats = useMemo(() => {
    const q = inputData.questionConfig;

    const type1Count = q.type1.biet + q.type1.hieu + q.type1.van_dung;
    const type2Count = q.type2.biet + q.type2.hieu + q.type2.van_dung;
    const type3Count = q.type3.biet + q.type3.hieu + q.type3.van_dung;
    const type4Count = q.type4.biet + q.type4.hieu + q.type4.van_dung;

    const objScore =
      type1Count * 0.25 +
      type2Count * 1.0 +
      type3Count * 1.0 +
      type4Count * 1.0;

    // Calculate manual essay total
    const dist = inputData.essayScoreDistribution;
    const essayScore =
      (dist.biet?.reduce((a, b) => a + b, 0) || 0) +
      (dist.hieu?.reduce((a, b) => a + b, 0) || 0) +
      (dist.van_dung?.reduce((a, b) => a + b, 0) || 0);

    const essayCount = q.essay.biet + q.essay.hieu + q.essay.van_dung;

    // Avg score per question for the Level summary (Approximate)
    const avgEssay = essayCount > 0 ? essayScore / essayCount : 0;

    const calcLevel = (level: "biet" | "hieu" | "van_dung") => {
      // Accurate Essay part for level
      const essayLevelScore = (
        inputData.essayScoreDistribution[level] || []
      ).reduce((a, b) => a + b, 0);

      return (
        q.type1[level] * 0.25 +
        q.type2[level] * 1.0 +
        q.type3[level] * 1.0 +
        q.type4[level] * 1.0 +
        essayLevelScore
      );
    };

    const nb = calcLevel("biet");
    const th = calcLevel("hieu");
    const vd = calcLevel("van_dung");

    return {
      objScore: Math.round(objScore * 100) / 100,
      essayScore: Math.round(essayScore * 100) / 100,
      essayCount,
      nb: Math.round(nb * 100) / 100,
      th: Math.round(th * 100) / 100,
      vd: Math.round(vd * 100) / 100,
      total: Math.round((objScore + essayScore) * 100) / 100,
    };
  }, [inputData.questionConfig, inputData.essayScoreDistribution]);

  const resolvedExamCodes = useMemo(
    () =>
      resolveExamCodes(
        inputData.examCodeCount,
        inputData.examCodes,
        inputData.examCode
      ),
    [inputData.examCodeCount, inputData.examCodes, inputData.examCode]
  );

  const resolvedBackupCodes = useMemo(
    () =>
      resolveExamCodes(
        backupExamCodes.length,
        backupExamCodes,
        backupExamCodes[0] || "201"
      ),
    [backupExamCodes]
  );

  const activeResolvedExamCodes =
    activeExamSet === "backup" ? resolvedBackupCodes : resolvedExamCodes;
  const currentPreviewCode =
    activeExamSet === "backup" ? backupActivePreviewCode : activePreviewCode;
  const currentCodesDraft =
    activeExamSet === "backup" ? backupCodesDraft : step4CodesDraft;

  useEffect(() => {
    setStep4CodesDraft(resolvedExamCodes.join(", "));
    if (!resolvedExamCodes.includes(activePreviewCode)) {
      setActivePreviewCode(resolvedExamCodes[0] || "101");
    }
    if (
      activeExamSet === "official" &&
      resolvedExamCodes.length <= 1 &&
      previewExamViewMode === "multi-key"
    ) {
      setPreviewExamViewMode("exam");
    }
  }, [resolvedExamCodes.join(","), activeExamSet]);

  useEffect(() => {
    setBackupCodesDraft(resolvedBackupCodes.join(", "));
    if (!resolvedBackupCodes.includes(backupActivePreviewCode)) {
      setBackupActivePreviewCode(resolvedBackupCodes[0] || "201");
    }
    if (
      activeExamSet === "backup" &&
      resolvedBackupCodes.length <= 1 &&
      previewExamViewMode === "multi-key"
    ) {
      setPreviewExamViewMode("exam");
    }
  }, [resolvedBackupCodes.join(","), activeExamSet]);

  useEffect(() => {
    if (activeExamSet === "backup" && !genState.backupExam) {
      setActiveExamSet("official");
    }
  }, [activeExamSet, genState.backupExam]);

  const officialShuffledBundle = useMemo(() => {
    if (!genState.exam) return null;
    return generateShuffledExamVariants(genState.exam, {
      examCodes: resolvedExamCodes,
      shuffleMcqByLevel: Boolean(inputData.shuffleMcqByLevel),
      seedOffset: shuffleSeed,
    });
  }, [
    genState.exam,
    resolvedExamCodes.join(","),
    inputData.shuffleMcqByLevel,
    shuffleSeed,
  ]);

  const backupShuffledBundle = useMemo(() => {
    if (!genState.backupExam) return null;
    return generateShuffledExamVariants(genState.backupExam, {
      examCodes: resolvedBackupCodes,
      shuffleMcqByLevel: Boolean(inputData.shuffleMcqByLevel),
      seedOffset: backupShuffleSeed,
    });
  }, [
    genState.backupExam,
    resolvedBackupCodes.join(","),
    inputData.shuffleMcqByLevel,
    backupShuffleSeed,
  ]);

  const shuffledExamBundle =
    activeExamSet === "backup" ? backupShuffledBundle : officialShuffledBundle;

  const activeExamVariant = useMemo(() => {
    if (!shuffledExamBundle || shuffledExamBundle.variants.length === 0) {
      return null;
    }
    return (
      shuffledExamBundle.variants.find((v) => v.code === currentPreviewCode) ||
      shuffledExamBundle.variants[0]
    );
  }, [shuffledExamBundle, currentPreviewCode]);

  const activeExamSetLabel = genState.backupExam
    ? activeExamSet === "backup"
      ? "Đề dự phòng"
      : "Đề chính thức"
    : undefined;

  const multiCodeAnswerKeyHtml = useMemo(() => {
    if (!shuffledExamBundle || shuffledExamBundle.variants.length === 0) {
      return "";
    }
    return buildMultiCodeAnswerKeyHtml(shuffledExamBundle, {
      subject: inputData.subject,
      grade: inputData.grade,
      examType: inputData.examType,
      duration: inputData.duration,
      questionConfig: inputData.questionConfig,
      examSetLabel: activeExamSetLabel,
    });
  }, [
    shuffledExamBundle,
    inputData.subject,
    inputData.grade,
    inputData.examType,
    inputData.duration,
    inputData.questionConfig,
    activeExamSetLabel,
  ]);

  const displayedExamHtml = useMemo(() => {
    const activeCanonicalHtml =
      activeExamSet === "backup" ? genState.backupExam || "" : genState.exam;
    if (!activeCanonicalHtml) return "";
    if (
      previewExamViewMode === "multi-key" &&
      shuffledExamBundle &&
      shuffledExamBundle.variants.length > 1
    ) {
      return multiCodeAnswerKeyHtml;
    }
    const sourceHtml = activeExamVariant?.fullHtml || activeCanonicalHtml;
    const codeForHeader =
      activeExamVariant?.code ||
      activeResolvedExamCodes[0] ||
      (activeExamSet === "backup" ? "201" : inputData.examCode || "101");
    return applyExamAnswerFormat(
      sourceHtml,
      inputData.examFormat || "direct",
      {
        examType: inputData.examType,
        subject: inputData.subject,
        grade: inputData.grade,
        duration: inputData.duration,
        examCode: codeForHeader,
        hideLevelTags: inputData.hideLevelTagsOnExam !== false,
        highlightAnswersForReview: reviewHighlightEnabled,
      },
    );
  }, [
    activeExamSet,
    genState.exam,
    genState.backupExam,
    previewExamViewMode,
    shuffledExamBundle,
    multiCodeAnswerKeyHtml,
    activeExamVariant,
    activeResolvedExamCodes,
    inputData.examFormat,
    inputData.examType,
    inputData.subject,
    inputData.grade,
    inputData.duration,
    inputData.examCode,
    inputData.hideLevelTagsOnExam,
    reviewHighlightEnabled,
  ]);

  // --- Handlers ---

  const handleSubjectChange = (nextSubject: string) => {
    setInputData((prev) => {
      let nextDuration = prev.duration;
      if (!isManualDuration) {
        const suggested = getSuggestedDurationForExamType(prev.examType, nextSubject);
        if (suggested !== null) {
          nextDuration = suggested;
        }
      }
      return {
        ...prev,
        subject: nextSubject,
        duration: nextDuration,
      };
    });
  };

  const handleGradeChange = (nextGrade: string) => {
    setInputData((prev) => ({ ...prev, grade: nextGrade }));
  };

  const handleDurationChange = (nextDuration: number) => {
    setIsManualDuration(true);
    setInputData((prev) => ({ ...prev, duration: nextDuration }));
  };

  const handleExamTypeChange = (nextExamType: string) => {
    const normalized = normalizeExamTypeLabel(nextExamType);
    const suggested = getSuggestedDurationForExamType(normalized, inputData.subject);
    setIsManualDuration(false);

    setInputData((prev) => ({
      ...prev,
      examType: normalized,
      duration: suggested !== null ? suggested : prev.duration,
    }));

    if (inputData.chapters.length > 0) {
      applySmartFilter(normalized, inputData.chapters);
    }
  };

  const calculateScores = () => {
    const q = inputData.questionConfig;
    const t1 = (q.type1.biet + q.type1.hieu + q.type1.van_dung) * 0.25;
    const t2 = (q.type2.biet + q.type2.hieu + q.type2.van_dung) * 1.0;
    const t3 = (q.type3.biet + q.type3.hieu + q.type3.van_dung) * 1.0;
    const t4 = (q.type4.biet + q.type4.hieu + q.type4.van_dung) * 1.0;
    const tracNghiemScore = t1 + t2 + t3 + t4;

    const essayScore =
      inputData.essayScoreDistribution.biet.reduce((a, b) => a + b, 0) +
      inputData.essayScoreDistribution.hieu.reduce((a, b) => a + b, 0) +
      inputData.essayScoreDistribution.van_dung.reduce((a, b) => a + b, 0);

    return { tracNghiemScore, essayScore, total: tracNghiemScore + essayScore };
  };

  const autoAdjustTracNghiem = () => {
    const { tracNghiemScore } = calculateScores();
    const diff = 7.0 - tracNghiemScore;

    if (diff === 0) return;

    // Adjust Type 1 questions (0.25 points each)
    const numQuestionsToAdjust = Math.round(diff / 0.25);

    setInputData((prev) => {
      const q = prev.questionConfig.type1;
      let newBiet = q.biet;
      let newHieu = q.hieu;
      let newVD = q.van_dung;

      if (numQuestionsToAdjust > 0) {
        // Add questions
        newBiet += Math.ceil(numQuestionsToAdjust / 2);
        newHieu += Math.floor(numQuestionsToAdjust / 2);
      } else {
        // Remove questions
        let toRemove = Math.abs(numQuestionsToAdjust);
        while (toRemove > 0 && (newBiet > 0 || newHieu > 0 || newVD > 0)) {
          if (newBiet > 0 && toRemove > 0) {
            newBiet--;
            toRemove--;
          }
          if (newHieu > 0 && toRemove > 0) {
            newHieu--;
            toRemove--;
          }
          if (newVD > 0 && toRemove > 0) {
            newVD--;
            toRemove--;
          }
        }
      }

      return {
        ...prev,
        questionConfig: {
          ...prev.questionConfig,
          type1: { biet: newBiet, hieu: newHieu, van_dung: newVD },
        },
      };
    });
  };

  const handleConfigChange = (
    type: keyof QuestionConfig,
    level: keyof QuestionConfig["type1"],
    val: string,
  ) => {
    const num = parseInt(val) || 0;

    setInputData((prev) => {
      const newData = {
        ...prev,
        questionConfig: {
          ...prev.questionConfig,
          [type]: {
            ...prev.questionConfig[type],
            [level]: num,
          },
        },
      };

      // If changing Essay config, sync the distribution array
      if (type === "essay") {
        const currentArr = prev.essayScoreDistribution[level];
        let newArr = [...currentArr];
        if (num > currentArr.length) {
          // Added questions -> Init with 0
          newArr = [...newArr, ...Array(num - currentArr.length).fill(0)];
        } else if (num < currentArr.length) {
          // Removed questions
          newArr = newArr.slice(0, num);
        }
        newData.essayScoreDistribution = {
          ...prev.essayScoreDistribution,
          [level]: newArr,
        };
      }

      return newData;
    });
  };

  const handleEssayScoreUpdate = (
    level: "biet" | "hieu" | "van_dung",
    index: number,
    val: string,
  ) => {
    const score = parseFloat(val) || 0;
    setInputData((prev) => {
      const newArr = [...prev.essayScoreDistribution[level]];
      newArr[index] = score;
      return {
        ...prev,
        essayScoreDistribution: {
          ...prev.essayScoreDistribution,
          [level]: newArr,
        },
      };
    });
  };

  const distributeEssayScores = () => {
    const q = inputData.questionConfig.essay;
    const totalQ = q.biet + q.hieu + q.van_dung;
    if (totalQ === 0) return;

    // Weights for different levels
    const weightBiet = 1.0;
    const weightHieu = 1.5;
    const weightVD = 2.0;

    const totalWeight =
      q.biet * weightBiet + q.hieu * weightHieu + q.van_dung * weightVD;

    let pointsLeft = 3.0;

    const assign = (count: number, weight: number, isLastGroup: boolean) => {
      const arr = [];
      for (let i = 0; i < count; i++) {
        if (isLastGroup && i === count - 1) {
          // Last question gets all remaining points to ensure exactly 3.0
          arr.push(Math.max(0.25, Math.round(pointsLeft * 4) / 4));
        } else {
          // Calculate share based on weight, rounded to nearest 0.25
          let share = Math.round((weight / totalWeight) * 3.0 * 4) / 4;
          // Ensure at least 0.25 points
          share = Math.max(0.25, share);
          arr.push(share);
          pointsLeft -= share;
        }
      }
      return arr;
    };

    const newDist = {
      biet: assign(q.biet, weightBiet, q.hieu === 0 && q.van_dung === 0),
      hieu: assign(q.hieu, weightHieu, q.van_dung === 0),
      van_dung: assign(q.van_dung, weightVD, true),
    };

    // If total is not exactly 3.0 due to rounding, adjust the last non-zero element
    const currentTotal =
      newDist.biet.reduce((a, b) => a + b, 0) +
      newDist.hieu.reduce((a, b) => a + b, 0) +
      newDist.van_dung.reduce((a, b) => a + b, 0);
    if (Math.abs(currentTotal - 3.0) > 0.001) {
      const diff = 3.0 - currentTotal;
      if (q.van_dung > 0)
        newDist.van_dung[newDist.van_dung.length - 1] =
          Math.round((newDist.van_dung[newDist.van_dung.length - 1] + diff) * 100) / 100;
      else if (q.hieu > 0)
        newDist.hieu[newDist.hieu.length - 1] =
          Math.round((newDist.hieu[newDist.hieu.length - 1] + diff) * 100) / 100;
      else if (q.biet > 0)
        newDist.biet[newDist.biet.length - 1] =
          Math.round((newDist.biet[newDist.biet.length - 1] + diff) * 100) / 100;
    }

    setInputData((prev) => ({ ...prev, essayScoreDistribution: newDist }));
  };

  const handleSaveExam = async () => {
    // If we are currently editing, save the content first
    if (isEditing && editorRef.current) {
      const contentToSave = editorRef.current.innerHTML;
      if (currentStep === AppStep.MATRIX) {
        setGenState((prev) => ({ ...prev, matrix: contentToSave }));
      } else if (currentStep === AppStep.SPECS) {
        setGenState((prev) => ({ ...prev, specs: contentToSave }));
      } else if (currentStep === AppStep.EXAM) {
        const canonical = toggleAnswerReviewHighlightingOnHtml(
          contentToSave,
          false,
        );
        setGenState((prev) =>
          editingExamSet === "backup"
            ? { ...prev, backupExam: canonical }
            : { ...prev, exam: canonical },
        );
      }
      setIsEditing(false);
    }

    if (!genState.exam && !genState.matrix && !genState.specs) return;

    let defaultTitle = `Đề thi ${inputData.subject} - ${inputData.grade} (${inputData.examType})`;
    if (currentStep === AppStep.MATRIX)
      defaultTitle = `Ma trận ${inputData.subject} - ${inputData.grade}`;
    else if (currentStep === AppStep.SPECS)
      defaultTitle = `Đặc tả ${inputData.subject} - ${inputData.grade}`;

    setProposedExamTitle(defaultTitle);
    setShowSaveNamingModal(true);
  };

  const finalizeSaveExam = async () => {
    if (
      (!genState.exam && !genState.matrix && !genState.specs) ||
      !proposedExamTitle.trim()
    )
      return;

    const examId = Date.now().toString();
    const newExam: SavedExam = {
      id: examId,
      title: proposedExamTitle.trim(),
      subject: inputData.subject,
      grade: inputData.grade,
      createdAt: new Date().toISOString(),
      matrix: genState.matrix,
      specs: genState.specs,
      exam: genState.exam,
      ...(genState.backupExam
        ? {
            backupExam: genState.backupExam,
            backupExamCodes: resolvedBackupCodes,
          }
        : {}),
    };

    setShowSaveNamingModal(false);

    if (user) {
      const examRef = doc(db, "users", user.uid, "exams", examId);
      try {
        await setDoc(examRef, { ...newExam, uid: user.uid });
        setSuccessMessage("Đã lưu đề thi vào kho lưu trữ đám mây!");
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, examRef.path);
      }
    } else {
      const updatedExams = [newExam, ...savedExams];
      setSavedExams(updatedExams);
      localStorage.setItem("ais_saved_exams", JSON.stringify(updatedExams));
      setSuccessMessage("Đã lưu đề thi vào trình duyệt!");
    }
  };

  const handleDeleteSavedExam = async (id: string) => {
    if (!showDeleteConfirm) {
      const exam = savedExams.find((e) => e.id === id);
      if (exam) {
        setShowDeleteConfirm({ id, title: exam.title });
      }
      return;
    }

    try {
      if (user) {
        const examRef = doc(db, "users", user.uid, "exams", id);
        await deleteDoc(examRef);
      } else {
        const updatedExams = savedExams.filter((e) => e.id !== id);
        setSavedExams(updatedExams);
        localStorage.setItem("ais_saved_exams", JSON.stringify(updatedExams));
      }
      setSuccessMessage("Đã xóa đề thi thành công!");
      setShowDeleteConfirm(null);
    } catch (err) {
      if (user) {
        const examRef = doc(db, "users", user.uid, "exams", id);
        handleFirestoreError(err, OperationType.DELETE, examRef.path);
      } else {
        alert("Lỗi khi xóa đề thi cục bộ.");
      }
    }
  };

  const handleLoadSavedExam = (exam: SavedExam) => {
    setGenState({
      matrix: exam.matrix,
      specs: exam.specs,
      exam: exam.exam,
      backupExam: exam.backupExam || "",
      isLoading: false,
      error: null,
    });
    const loadedBackupCodes =
      exam.backupExamCodes && exam.backupExamCodes.length > 0
        ? exam.backupExamCodes
        : ["201"];
    setBackupExamCodes(loadedBackupCodes);
    setBackupCodesDraft(loadedBackupCodes.join(", "));
    setBackupActivePreviewCode(loadedBackupCodes[0] || "201");
    setActiveExamSet("official");
    setPreviewExamViewMode("exam");
    setInputData((prev) => {
      const synced = deriveQuestionConfigFromSpecsHtml(
        exam.specs,
        exam.exam,
        prev.questionConfig,
        prev.essayScoreDistribution,
      );
      return {
        ...prev,
        subject: exam.subject,
        grade: exam.grade,
        examFormat: prev.examFormat || "direct",
        examCode: prev.examCode || "101",
        ...(synced
          ? {
              questionConfig: synced.questionConfig,
              essayScoreDistribution: synced.essayScoreDistribution,
            }
          : {}),
      };
    });
    setCurrentStep(AppStep.EXAM);
    setCompletedSteps(3);
    setShowSavedExams(false);
  };

  const addChapter = () => {
    const newChap: Chapter = {
      id: Date.now().toString() + Math.random().toString(36).substr(2, 5),
      name: "Chương mới",
      lessons: [],
      totalPeriods: 0,
    };
    setInputData((prev) => ({
      ...prev,
      chapters: [...prev.chapters, newChap],
    }));
    setExpandedChapterIds((prev) => new Set([...prev, newChap.id]));
  };

  const deleteChapter = (chapId: string) => {
    setInputData((prev) => ({
      ...prev,
      chapters: prev.chapters.filter((c) => c.id !== chapId),
    }));
  };

  const updateChapterName = (chapId: string, name: string) => {
    setInputData((prev) => ({
      ...prev,
      chapters: prev.chapters.map((c) =>
        c.id === chapId ? { ...c, name } : c,
      ),
    }));
  };

  const addLesson = (chapId: string) => {
    const newLesson: Lesson = {
      id: Date.now().toString() + Math.random().toString(36).substr(2, 5),
      name: "Bài học mới",
      periods: 1,
      objectives: {},
    };
    setInputData((prev) => ({
      ...prev,
      chapters: prev.chapters.map((c) =>
        c.id === chapId ? { ...c, lessons: [...c.lessons, newLesson] } : c,
      ),
    }));
    setSelectedLessonIds((prev) => new Set([...prev, newLesson.id]));
  };

  const deleteLesson = (chapId: string, lessonId: string) => {
    setInputData((prev) => ({
      ...prev,
      chapters: prev.chapters.map((c) =>
        c.id === chapId
          ? { ...c, lessons: c.lessons.filter((l) => l.id !== lessonId) }
          : c,
      ),
    }));
    setSelectedLessonIds((prev) => {
      const next = new Set(prev);
      next.delete(lessonId);
      return next;
    });
  };

  const updateLesson = (
    chapId: string,
    lessonId: string,
    updates: Partial<Lesson>,
  ) => {
    setInputData((prev) => ({
      ...prev,
      chapters: prev.chapters.map((c) =>
        c.id === chapId
          ? {
              ...c,
              lessons: c.lessons.map((l) =>
                l.id === lessonId ? { ...l, ...updates } : l,
              ),
            }
          : c,
      ),
    }));
  };

  const getMimeTypeFromExtension = (filename: string): string => {
    const ext = filename.split(".").pop()?.toLowerCase();
    if (ext === "pdf") return "application/pdf";
    if (ext === "docx") return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    if (ext === "doc") return "application/msword";
    if (ext === "xlsx") return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    if (ext === "xls") return "application/vnd.ms-excel";
    if (["jpg", "jpeg", "png", "webp", "gif"].includes(ext || "")) return "image/jpeg";
    return "text/plain";
  };

  const processFiles = async (newFiles: File[]) => {
    if (newFiles.length === 0) return;

    const currentUploaded = inputData.referenceFiles || [];
    const currentSize = currentUploaded.reduce((acc, f) => acc + (f.base64.length * 0.75), 0);
    const newFilesSize = newFiles.reduce((acc, f) => acc + f.size, 0);

    if (currentSize + newFilesSize > MAX_FILE_SIZE * 2) {
      setGenState((prev) => ({
        ...prev,
        error: `Tổng dung lượng file quá lớn. Vui lòng chọn các file sao cho tổng dung lượng dưới 20MB.`,
      }));
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    setIsAnalyzingFile(true);
    setGenState((prev) => ({ ...prev, error: null }));

    try {
      // Convert new files to base64 format
      const convertedNewFiles = await Promise.all(
        newFiles.map(async (file) => {
          const reader = new FileReader();
          const base64Promise = new Promise<string>((resolve, reject) => {
            reader.onload = (e) => {
              const result = e.target?.result as string;
              if (result) {
                resolve(result.split(",")[1]);
              } else {
                reject(new Error(`Lỗi đọc file ${file.name}`));
              }
            };
            reader.onerror = () => reject(new Error(`Lỗi đọc file ${file.name}`));
            reader.readAsDataURL(file);
          });
          const base64 = await base64Promise;
          return {
            name: file.name,
            type: file.type || getMimeTypeFromExtension(file.name),
            base64,
          };
        })
      );

      const mergedFiles = [...currentUploaded, ...convertedNewFiles];
      
      setUploadedFileName(
        mergedFiles.length === 1 ? mergedFiles[0].name : `${mergedFiles.length} tài liệu`
      );

      // Extract syllabus/structure from the merged list of files
      const extracted = await extractInfoFromDocuments(mergedFiles);

      if (!extracted.chapters || extracted.chapters.length === 0) {
        throw new Error(
          "Không tìm thấy thông tin bài học/chương trong các file. Vui lòng kiểm tra nội dung file.",
        );
      }

      // Ensure unique IDs for all extracted chapters and lessons
      const cleanedChapters = (extracted.chapters || []).map((chap, cIdx) => ({
        ...chap,
        id: `c-${Date.now()}-${cIdx}-${Math.random().toString(36).substr(2, 4)}`,
        lessons: (chap.lessons || []).map((lesson, lIdx) => ({
          ...lesson,
          id: `l-${Date.now()}-${cIdx}-${lIdx}-${Math.random().toString(36).substr(2, 4)}`,
        })),
      }));

      setInputData((prev) => {
        const newData = {
          ...prev,
          subject: extracted.subject || prev.subject,
          grade: extractGradeNumber(extracted.grade || "")
            ? String(extractGradeNumber(extracted.grade || ""))
            : extracted.grade || prev.grade,
          topics: extracted.topics || prev.topics,
          chapters: cleanedChapters,
          referenceContent: extracted.referenceContent || prev.referenceContent,
          referenceFiles: mergedFiles,
        };

        // Auto select based on exam type
        applySmartFilter(prev.examType, newData.chapters);
        return newData;
      });
    } catch (error: any) {
      setGenState((prev) => ({ ...prev, error: error.message }));
      if ((inputData.referenceFiles || []).length === 0) {
        setUploadedFileName(null);
      }
    } finally {
      setIsAnalyzingFile(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []) as File[];
    await processFiles(files);
  };

  const handleRemoveFile = async (indexToRemove: number) => {
    const existingFiles = inputData.referenceFiles || [];
    const updatedFiles = existingFiles.filter((_, idx) => idx !== indexToRemove);

    setInputData((prev) => ({
      ...prev,
      referenceFiles: updatedFiles,
    }));

    if (updatedFiles.length === 0) {
      setUploadedFileName(null);
      // Optional: Clear chapters when all files are removed, or let the user edit manually
      setInputData((prev) => ({
        ...prev,
        chapters: [],
      }));
      return;
    }

    setUploadedFileName(
      updatedFiles.length === 1 ? updatedFiles[0].name : `${updatedFiles.length} tài liệu`
    );

    setIsAnalyzingFile(true);
    setGenState((prev) => ({ ...prev, error: null }));
    try {
      const extracted = await extractInfoFromDocuments(updatedFiles);
      if (extracted.chapters && extracted.chapters.length > 0) {
        const cleanedChapters = extracted.chapters.map((chap, cIdx) => ({
          ...chap,
          id: `c-${Date.now()}-${cIdx}-${Math.random().toString(36).substr(2, 4)}`,
          lessons: (chap.lessons || []).map((lesson, lIdx) => ({
            ...lesson,
            id: `l-${Date.now()}-${cIdx}-${lIdx}-${Math.random().toString(36).substr(2, 4)}`,
          })),
        }));

        setInputData((prev) => {
          const newData = {
            ...prev,
            subject: extracted.subject || prev.subject,
            grade: extractGradeNumber(extracted.grade || "")
              ? String(extractGradeNumber(extracted.grade || ""))
              : extracted.grade || prev.grade,
            chapters: cleanedChapters,
          };
          applySmartFilter(prev.examType, newData.chapters);
          return newData;
        });
      }
    } catch (error: any) {
      setGenState((prev) => ({
        ...prev,
        error: `Lỗi cập nhật cấu trúc sau khi xóa file: ${error.message}`,
      }));
    } finally {
      setIsAnalyzingFile(false);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const files = Array.from(e.dataTransfer.files) as File[];
    if (files.length > 0) {
      await processFiles(files);
    }
  };

  const toggleChapter = (chapId: string) => {
    const newSet = new Set(expandedChapterIds);
    if (newSet.has(chapId)) newSet.delete(chapId);
    else newSet.add(chapId);
    setExpandedChapterIds(newSet);
  };

  const toggleLesson = (lessonId: string) => {
    const newSet = new Set(selectedLessonIds);
    if (newSet.has(lessonId)) newSet.delete(lessonId);
    else newSet.add(lessonId);
    setSelectedLessonIds(newSet);
  };

  // --- Generation Steps ---

  const handleGenerateStep1 = async () => {
    setGenState((prev) => ({ ...prev, isLoading: true, error: null }));
    try {
      if (selectedLessonIds.size === 0)
        throw new Error("Vui lòng chọn ít nhất một bài học.");
      if (Math.abs(scoreStats.objScore - 7.0) > 0.05)
        throw new Error(
          `Tổng điểm Trắc nghiệm phải bằng 7.0 điểm (hiện tại ${scoreStats.objScore}đ).`
        );
      if (Math.abs(scoreStats.essayScore - 3.0) > 0.05)
        throw new Error("Tổng điểm Tự luận phải bằng 3.0 điểm.");

      const matrix = await generateStep1Matrix(
        inputData,
        selectedLessonIds,
        aiModel
      );
      setGenState((prev) => ({ ...prev, matrix, isLoading: false }));
      setCurrentStep(AppStep.MATRIX);
      setCompletedSteps(Math.max(completedSteps, 1));
    } catch (e: any) {
      setGenState((prev) => ({ ...prev, isLoading: false, error: e.message }));
    }
  };

  const buildStandardColgroup = (kind: "matrix" | "specs") => {
    return buildLandscapeColgroupHtml(kind);
  };

  const enforceLandscapeWordTableLayout = (
    html: string,
    kind: "matrix" | "specs"
  ): string => {
    try {
      return normalizeLandscapeTableHtml(html, kind);
    } catch {
      return html.replace(/min-width\s*:\s*\d+px\s*;?/gi, "");
    }
  };

  const getLiveStepContent = (
    step: AppStep,
    targetExamSet?: "official" | "backup",
  ): string => {
    const resolvedTargetSet = targetExamSet || activeExamSet;
    if (isEditing && currentStep === step && editorRef.current) {
      if (step !== AppStep.EXAM || editingExamSet === resolvedTargetSet) {
        return editorRef.current.innerHTML;
      }
    }
    if (step === AppStep.MATRIX) return genState.matrix;
    if (step === AppStep.SPECS) return genState.specs;
    if (step === AppStep.EXAM) {
      return resolvedTargetSet === "backup"
        ? genState.backupExam || ""
        : genState.exam;
    }
    return "";
  };

  const handlePaperZoomOut = () => {
    const next = Math.max(0.25, Math.round((effectivePaperZoom - 0.1) * 100) / 100);
    setPaperManualZoom(next);
    setPaperZoomMode("manual");
  };

  const handlePaperZoomIn = () => {
    const next = Math.min(1.3, Math.round((effectivePaperZoom + 0.1) * 100) / 100);
    setPaperManualZoom(next);
    setPaperZoomMode("manual");
  };

  const handlePaperZoomReset100 = () => {
    setPaperManualZoom(1);
    setPaperZoomMode("manual");
  };

  const handlePaperZoomFit = () => {
    setPaperZoomMode("fit");
  };

  const handleRestoreColumns = () => {
    if (currentStep === AppStep.MATRIX) {
      const source = getLiveStepContent(AppStep.MATRIX);
      if (!source) return;
      const updated = enforceLandscapeWordTableLayout(source, "matrix");
      setGenState((prev) => ({ ...prev, matrix: updated }));
      if (isEditing) {
        setEditValue(updated);
        if (editorRef.current) editorRef.current.innerHTML = updated;
      }
      setSuccessMessage("Đã khôi phục định dạng cột & kích thước chuẩn trang in cho Ma trận!");
    } else if (currentStep === AppStep.SPECS) {
      const source = getLiveStepContent(AppStep.SPECS);
      if (!source) return;
      const updated = enforceLandscapeWordTableLayout(source, "specs");
      setGenState((prev) => ({ ...prev, specs: updated }));
      if (isEditing) {
        setEditValue(updated);
        if (editorRef.current) editorRef.current.innerHTML = updated;
      }
      setSuccessMessage("Đã khôi phục định dạng cột & kích thước chuẩn trang in cho Bảng đặc tả!");
    } else {
      setSuccessMessage("Trạng thái hiện tại không hỗ trợ khôi phục cột!");
    }
  };

  const handleGenerateStep2 = async () => {
    const liveMatrix = getLiveStepContent(AppStep.MATRIX);
    if (isEditing && currentStep === AppStep.MATRIX && liveMatrix) {
      setGenState((prev) => ({ ...prev, matrix: liveMatrix }));
      setIsEditing(false);
    }
    setGenState((prev) => ({ ...prev, isLoading: true, error: null }));
    try {
      const specs = await generateStep2Specs(
        liveMatrix,
        inputData,
        selectedLessonIds,
        aiModel
      );
      setGenState((prev) => ({ ...prev, specs, isLoading: false }));
      setCurrentStep(AppStep.SPECS);
      setCompletedSteps(Math.max(completedSteps, 2));
    } catch (e: any) {
      setGenState((prev) => ({ ...prev, isLoading: false, error: e.message }));
    }
  };

  const handleGenerateStep3 = async () => {
    const liveSpecs = getLiveStepContent(AppStep.SPECS);
    if (isEditing && currentStep === AppStep.SPECS && liveSpecs) {
      setGenState((prev) => ({ ...prev, specs: liveSpecs }));
      setIsEditing(false);
    }
    setGenState((prev) => ({ ...prev, isLoading: true, error: null }));
    try {
      const exam = await generateStep3Exam(
        liveSpecs,
        { ...inputData, temperature, equationFormat, useTikZ, tikzRetries },
        aiModel,
      );
      setGenState((prev) => ({ ...prev, exam, isLoading: false }));
      setActiveExamSet("official");
      setPreviewExamViewMode("exam");
      setCurrentStep(AppStep.EXAM);
      setCompletedSteps(Math.max(completedSteps, 3));
    } catch (e: any) {
      setGenState((prev) => ({ ...prev, isLoading: false, error: e.message }));
    }
  };

  const handleGenerateBackupExam = async () => {
    const liveSpecs = getLiveStepContent(AppStep.SPECS);
    const liveOfficialRaw = getLiveStepContent(AppStep.EXAM, "official");
    if (!liveSpecs || !liveOfficialRaw) {
      setGenState((prev) => ({
        ...prev,
        error:
          "Vui lòng tạo Đề chính thức và Bảng đặc tả trước khi tạo Đề dự phòng.",
      }));
      return;
    }

    if (
      isEditing &&
      currentStep === AppStep.EXAM &&
      editorRef.current
    ) {
      const canonical = toggleAnswerReviewHighlightingOnHtml(
        editorRef.current.innerHTML,
        false,
      );
      setGenState((prev) =>
        editingExamSet === "backup"
          ? { ...prev, backupExam: canonical }
          : { ...prev, exam: canonical },
      );
      setIsEditing(false);
    }

    const canonicalOfficial = toggleAnswerReviewHighlightingOnHtml(
      liveOfficialRaw,
      false,
    );

    setIsGeneratingBackup(true);
    setGenState((prev) => ({ ...prev, error: null }));
    try {
      const { html: backupHtml, updatedSpecsHtml } = await generateStep3BackupExam(
        liveSpecs,
        canonicalOfficial,
        { ...inputData, temperature, equationFormat, useTikZ, tikzRetries },
        aiModel,
      );

      // Initialize independent backup code sequence starting at 201 (matching official count)
      const defaultStart = resolvedBackupCodes[0] || "201";
      const nextBackupCodes = generateExamCodeList(
        resolvedExamCodes.length,
        defaultStart,
      );
      setBackupExamCodes(nextBackupCodes);
      setBackupCodesDraft(nextBackupCodes.join(", "));
      setBackupActivePreviewCode(nextBackupCodes[0] || "201");

      setGenState((prev) => ({
        ...prev,
        backupExam: backupHtml,
        ...(updatedSpecsHtml ? { specs: updatedSpecsHtml } : {}),
      }));
      setActiveExamSet("backup");
      setPreviewExamViewMode("exam");
      setSuccessMessage(
        updatedSpecsHtml
          ? "Đã tạo Đề dự phòng tương đương và tự động đồng bộ bổ sung YCCĐ vào Bảng đặc tả!"
          : "Đã tạo Đề dự phòng tương đương thành công!"
      );
    } catch (e: any) {
      setGenState((prev) => ({ ...prev, error: e.message }));
    } finally {
      setIsGeneratingBackup(false);
    }
  };

  const handleBack = () => {
    if (currentStep > 0) setCurrentStep(currentStep - 1);
  };

  const handleToggleReviewHighlight = (nextEnabled?: boolean) => {
    const target =
      typeof nextEnabled === "boolean" ? nextEnabled : !reviewHighlightEnabled;
    setReviewHighlightEnabled(target);
    if (isEditing && currentStep === AppStep.EXAM) {
      const currentHtml = editorRef.current
        ? editorRef.current.innerHTML
        : editValue;
      const updated = toggleAnswerReviewHighlightingOnHtml(currentHtml, target);
      if (editorRef.current) {
        editorRef.current.innerHTML = updated;
      }
      setEditValue(updated);
    }
  };

  const handleEdit = (
    content: string,
    examSetOverride?: "official" | "backup",
  ) => {
    let prepared = content;
    if (currentStep === AppStep.MATRIX && content) {
      prepared = enforceLandscapeWordTableLayout(content, "matrix");
    } else if (currentStep === AppStep.SPECS && content) {
      prepared = enforceLandscapeWordTableLayout(content, "specs");
    } else if (currentStep === AppStep.EXAM && content) {
      setEditingExamSet(examSetOverride || activeExamSet);
      prepared = toggleAnswerReviewHighlightingOnHtml(
        content,
        reviewHighlightEnabled,
      );
    }
    setEditValue(prepared);
    setIsEditing(true);
  };

  const execCmd = (cmd: string, value?: string) => {
    document.execCommand(cmd, false, value);
    if (editorRef.current) {
      setEditValue(editorRef.current.innerHTML);
    }
  };

  const insertTable = () => {
    const rows = prompt("Nhập số hàng:", "3") || "3";
    const cols = prompt("Nhập số cột:", "3") || "3";
    let html =
      '<table border="1" style="border-collapse: collapse; width: 100%; margin-bottom: 1rem; border: 1px solid black;">';
    for (let i = 0; i < parseInt(rows); i++) {
      html += "<tr>";
      for (let j = 0; j < parseInt(cols); j++) {
        html +=
          '<td style="border: 1px solid black; padding: 5px; text-align: center;">&nbsp;</td>';
      }
      html += "</tr>";
    }
    html += "</table><p>&nbsp;</p>";
    execCmd("insertHTML", html);
  };

  const insertImage = () => {
    const url = prompt("Nhập URL hình ảnh:");
    if (url) {
      execCmd("insertImage", url);
    }
  };

  const insertFormula = () => {
    const formula = prompt("Nhập công thức (Latex/Văn bản):", "\\sqrt{a^2 + b^2}");
    if (formula) {
      // Basic math layout for visual representation
      const html = `<span style="font-family: 'Times New Roman'; font-style: italic; background: #f8fafc; padding: 2px 4px; border-radius: 4px; border: 1px dashed #cbd5e1;">${formula}</span>&nbsp;`;
      execCmd("insertHTML", html);
    }
  };

  const saveEdit = () => {
    // Get content from ref if available (Visual Editor), otherwise fallback to editValue (just in case)
    const contentToSave = editorRef.current
      ? editorRef.current.innerHTML
      : editValue;

    if (currentStep === AppStep.MATRIX) {
      setGenState((prev) => ({
        ...prev,
        matrix: contentToSave,
        specs: "",
        exam: "",
        backupExam: "",
      }));
      setActiveExamSet("official");
      setCompletedSteps(1);
    } else if (currentStep === AppStep.SPECS) {
      setGenState((prev) => ({
        ...prev,
        specs: contentToSave,
        exam: "",
        backupExam: "",
      }));
      setActiveExamSet("official");
      setCompletedSteps(2);
    } else if (currentStep === AppStep.EXAM) {
      const canonicalExamHtml = toggleAnswerReviewHighlightingOnHtml(
        contentToSave,
        false,
      );
      setGenState((prev) =>
        editingExamSet === "backup"
          ? { ...prev, backupExam: canonicalExamHtml }
          : { ...prev, exam: canonicalExamHtml },
      );
    }
    setIsEditing(false);
  };

  const handleSaveSelectedToBank = () => {
    const selection = window.getSelection();
    let text = "";
    if (selection && selection.rangeCount > 0) {
      const range = selection.getRangeAt(0);
      const container = document.createElement("div");
      container.appendChild(range.cloneContents());
      text = container.innerHTML || selection.toString();
    }

    if (text.trim().length > 0) {
      setPrefillQuestionContent(text);
      setSelectionContext(null);
      setShowQuestionBank(true);
    } else {
      setGenState((prev) => ({
        ...prev,
        error:
          "Vui lòng bôi đen (chọn) phần nội dung câu hỏi muốn đóng góp vào kho.",
      }));
      setTimeout(() => setGenState((prev) => ({ ...prev, error: null })), 4000);
    }
  };

  const handleMatrixUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setGenState((prev) => ({ ...prev, isLoading: true, error: null }));
    try {
      const html = await convertMatrixFileToHtml(file);
      setGenState((prev) => ({ ...prev, matrix: html, isLoading: false }));
      setCurrentStep(AppStep.MATRIX);
      setCompletedSteps(Math.max(completedSteps, 1));
    } catch (err: any) {
      setGenState((prev) => ({
        ...prev,
        isLoading: false,
        error: err.message,
      }));
    }
  };

  const getExcelBlob = (htmlContent: string) => {
    try {
      const lowerRaw = (htmlContent || "").toLowerCase();
      const inferredKind: "matrix" | "specs" =
        lowerRaw.includes("mức độ kiểm tra") ||
        lowerRaw.includes("số câu hỏi theo mức độ nhận thức")
          ? "specs"
          : "matrix";
      const normalizedHtml = normalizeLandscapeTableHtml(htmlContent, inferredKind);

      const div = document.createElement("div");
      div.innerHTML = normalizedHtml;
      const table = div.querySelector("table");
      if (!table) return null;
      const wb = XLSX.utils.table_to_book(table, { sheet: "Sheet1" });
      const ws = wb.Sheets["Sheet1"];
      if (ws) {
        const colElements = table.querySelectorAll("colgroup col");
        const firstRowSpan = Array.from(table.querySelector("tr")?.children || []).reduce(
          (sum, el) => sum + (parseInt(el.getAttribute("colspan") || "1", 10) || 1),
          0
        );
        const colCount = colElements.length || firstRowSpan;
        if (colCount >= 7) {
          ws["!cols"] = buildExcelColumnWidths(inferredKind, colCount);
        }
      }
      const wbout = XLSX.write(wb, { bookType: "xlsx", type: "array" });
      return new Blob([wbout], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
    } catch (e) {
      console.error("Error creating Excel blob:", e);
      return null;
    }
  };

  const handleDownloadExcel = (htmlContent: string, fileName: string) => {
    const blob = getExcelBlob(htmlContent);
    if (!blob) {
      setGenState((prev) => ({
        ...prev,
        error: "Không tìm thấy bảng dữ liệu để xuất Excel.",
      }));
      return;
    }
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${fileName}.xlsx`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };



  const handleExportWord = async (
    content: string,
    fileName: string,
    splitMode: "full" | "exam" | "key" = "full",
    overrideOptions?: {
      examCode?: string;
      skipFormatTransform?: boolean;
      hideLevelTags?: boolean;
      highlightAnswersForReview?: boolean;
    },
  ) => {
    const orientation =
      currentStep === AppStep.MATRIX || currentStep === AppStep.SPECS
        ? "landscape"
        : "portrait";
    try {
      const effectiveCode =
        overrideOptions?.examCode ||
        activeExamVariant?.code ||
        activeResolvedExamCodes[0] ||
        (activeExamSet === "backup" ? "201" : inputData.examCode || "101");
      const effectiveHighlight =
        splitMode === "exam"
          ? false
          : overrideOptions?.highlightAnswersForReview !== undefined
            ? overrideOptions.highlightAnswersForReview
            : reviewHighlightEnabled;
      const formatOptions = {
        examFormat: (inputData.examFormat || "direct") as ExamAnswerFormat,
        examType: inputData.examType,
        subject: inputData.subject,
        grade: inputData.grade,
        duration: inputData.duration,
        examCode: effectiveCode,
        hideLevelTags:
          splitMode === "exam"
            ? true
            : overrideOptions?.hideLevelTags !== undefined
              ? overrideOptions.hideLevelTags
              : inputData.hideLevelTagsOnExam !== false,
        highlightAnswersForReview: effectiveHighlight,
        skipFormatTransform: Boolean(overrideOptions?.skipFormatTransform),
        visualConfig,
      };
      const blob =
        orientation === "portrait"
          ? await exportExamHtmlToDocxBlob(content, fileName, splitMode, formatOptions)
          : await exportLandscapeHtmlToDocxBlob(
              content,
              fileName,
              currentStep === AppStep.SPECS ? "specs" : "matrix",
            );
      const cleanName = fileName.replace(/\.docx?$/i, "");
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${cleanName}.docx`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (e: any) {
      setGenState((prev) => ({
        ...prev,
        error: "Lỗi khi xuất file Word: " + (e?.message || String(e)),
      }));
    }
  };

  const handleDownloadMultiCodeAnswerKeyExcel = () => {
    if (!shuffledExamBundle || shuffledExamBundle.variants.length === 0) return;
    const blob = buildMultiCodeAnswerKeyExcelBlob(shuffledExamBundle, {
      subject: inputData.subject,
      grade: inputData.grade,
      examType: inputData.examType,
      duration: inputData.duration,
      questionConfig: inputData.questionConfig,
      examSetLabel: activeExamSetLabel,
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = genState.backupExam
      ? activeExamSet === "backup"
        ? "04_Bang_Dap_An_De_du_phong.xlsx"
        : "04_Bang_Dap_An_De_chinh_thuc.xlsx"
      : "04_Bang_Dap_An_Cac_Ma_De.xlsx";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleDownloadAll = async () => {
    setGenState((prev) => ({ ...prev, isLoading: true }));
    try {
      const zip = new JSZip();
      const folderName = `Bo_De_Thi_${inputData.subject || "MonHoc"}_Lop${inputData.grade || "Khoi"}`;
      const folder = zip.folder(folderName);

      if (!folder) throw new Error("Could not create zip folder");

      // 1. Shared Matrix Excel (.xlsx) & Native OOXML Landscape Word (.docx) at root
      const liveMatrix = getLiveStepContent(AppStep.MATRIX);
      const matrixBlob = getExcelBlob(liveMatrix);
      if (matrixBlob) folder.file("01_Ma_tran.xlsx", matrixBlob);

      const matrixWord = await exportLandscapeHtmlToDocxBlob(
        liveMatrix,
        "01_Ma_tran",
        "matrix",
      );
      folder.file("01_Ma_tran.docx", matrixWord);

      // 2. Shared Specs Excel (.xlsx) & Native OOXML Landscape Word (.docx) at root
      const liveSpecs = getLiveStepContent(AppStep.SPECS);
      const specsBlob = getExcelBlob(liveSpecs);
      if (specsBlob) folder.file("02_Bang_dac_ta.xlsx", specsBlob);

      const specsWord = await exportLandscapeHtmlToDocxBlob(
        liveSpecs,
        "02_Bang_dac_ta",
        "specs",
      );
      folder.file("02_Bang_dac_ta.docx", specsWord);

      const baseFormatOptions = {
        examFormat: (inputData.examFormat || "direct") as ExamAnswerFormat,
        examType: inputData.examType,
        subject: inputData.subject,
        grade: inputData.grade,
        duration: inputData.duration,
        hideLevelTags: inputData.hideLevelTagsOnExam !== false,
        visualConfig,
      };

      const writeExamSetToZipFolder = async (
        targetFolder: JSZip,
        rawHtml: string,
        codes: string[],
        seed: number,
        filePrefix: string,
        setLabel?: string,
      ) => {
        const canonicalHtml = toggleAnswerReviewHighlightingOnHtml(rawHtml, false);
        const exportBundle = generateShuffledExamVariants(canonicalHtml, {
          examCodes: codes,
          shuffleMcqByLevel: Boolean(inputData.shuffleMcqByLevel),
          seedOffset: seed,
        });

        if (exportBundle.variants.length > 1) {
          for (const variant of exportBundle.variants) {
            const safeCode = variant.code.replace(/[^A-Za-z0-9_-]/g, "");
            const docName = `${filePrefix}_Ma_${safeCode}`;
            const examDocx = await exportExamHtmlToDocxBlob(
              variant.fullHtml,
              docName,
              "exam",
              {
                ...baseFormatOptions,
                examCode: variant.code,
                highlightAnswersForReview: false,
              },
            );
            targetFolder.file(`${docName}.docx`, examDocx);
          }

          const combinedKeyHtml = buildMultiCodeAnswerKeyHtml(exportBundle, {
            subject: inputData.subject,
            grade: inputData.grade,
            examType: inputData.examType,
            duration: inputData.duration,
            questionConfig: inputData.questionConfig,
            examSetLabel: setLabel,
          });
          const combinedKeyDocx = await exportExamHtmlToDocxBlob(
            combinedKeyHtml,
            "04_Bang_Dap_An_Cac_Ma_De",
            "full",
            {
              ...baseFormatOptions,
              skipFormatTransform: true,
            },
          );
          targetFolder.file("04_Bang_Dap_An_Cac_Ma_De.docx", combinedKeyDocx);

          const combinedKeyExcel = buildMultiCodeAnswerKeyExcelBlob(exportBundle, {
            subject: inputData.subject,
            grade: inputData.grade,
            examType: inputData.examType,
            duration: inputData.duration,
            questionConfig: inputData.questionConfig,
            examSetLabel: setLabel,
          });
          targetFolder.file("04_Bang_Dap_An_Cac_Ma_De.xlsx", combinedKeyExcel);
        } else {
          const singleVariant = exportBundle.variants[0];
          const singleCode = singleVariant?.code || codes[0] || "101";
          const singleHtml = singleVariant?.fullHtml || canonicalHtml;
          const safeCode = singleCode.replace(/[^A-Za-z0-9_-]/g, "");
          const examDocName = `${filePrefix}_Ma_${safeCode}`;
          const fullDocName = `${filePrefix.replace(/^03_/, "05_")}_va_Dap_an_Ma_${safeCode}`;

          const wordExam = await exportExamHtmlToDocxBlob(
            singleHtml,
            examDocName,
            "exam",
            {
              ...baseFormatOptions,
              examCode: singleCode,
              highlightAnswersForReview: false,
            },
          );
          targetFolder.file(`${examDocName}.docx`, wordExam);

          const wordKey = await exportExamHtmlToDocxBlob(
            singleHtml,
            "04_Huong_dan_cham",
            "key",
            {
              ...baseFormatOptions,
              examCode: singleCode,
              highlightAnswersForReview: false,
            },
          );
          targetFolder.file("04_Huong_dan_cham.docx", wordKey);

          const wordFull = await exportExamHtmlToDocxBlob(
            singleHtml,
            fullDocName,
            "full",
            {
              ...baseFormatOptions,
              examCode: singleCode,
              highlightAnswersForReview: reviewHighlightEnabled,
            },
          );
          targetFolder.file(`${fullDocName}.docx`, wordFull);
        }
      };

      const rawOfficialExam = getLiveStepContent(AppStep.EXAM, "official") || editValue;
      const rawBackupExam = getLiveStepContent(AppStep.EXAM, "backup");
      const hasBackupExam = Boolean(rawBackupExam && rawBackupExam.trim());

      if (hasBackupExam) {
        const officialSubfolder = folder.folder("1_De_Chinh_Thuc");
        const backupSubfolder = folder.folder("2_De_Du_Phong");
        if (officialSubfolder && rawOfficialExam) {
          await writeExamSetToZipFolder(
            officialSubfolder,
            rawOfficialExam,
            resolvedExamCodes,
            shuffleSeed,
            "03_De_chinh_thuc",
            "Đề chính thức",
          );
        }
        if (backupSubfolder && rawBackupExam) {
          await writeExamSetToZipFolder(
            backupSubfolder,
            rawBackupExam,
            resolvedBackupCodes,
            backupShuffleSeed,
            "03_De_du_phong",
            "Đề dự phòng",
          );
        }
      } else if (rawOfficialExam) {
        await writeExamSetToZipFolder(
          folder,
          rawOfficialExam,
          resolvedExamCodes,
          shuffleSeed,
          "03_De_thi",
        );
      }

      const content = await zip.generateAsync({ type: "blob" });
      const url = URL.createObjectURL(content);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${folderName}.zip`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (e: any) {
      setGenState((prev) => ({
        ...prev,
        error: "Lỗi khi tạo file Zip: " + (e?.message || String(e)),
      }));
    } finally {
      setGenState((prev) => ({ ...prev, isLoading: false }));
    }
  };

  // --- Rendering ---

  const renderNumberInput = (
    type: keyof QuestionConfig,
    level: keyof QuestionConfig["type1"],
    label: string,
  ) => {
    const value = inputData.questionConfig[type][level];
    return (
      <div className="flex flex-col gap-1.5">
        <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider ml-1">
          {label}
        </span>
        <div className="flex items-center border border-slate-200 rounded-xl bg-white overflow-hidden focus-within:ring-2 focus-within:ring-blue-500 focus-within:border-blue-500 transition-all hover:border-blue-300 shadow-sm">
          <button
            onClick={() =>
              handleConfigChange(type, level, String(Math.max(0, value - 1)))
            }
            className="px-3 py-2 text-slate-400 hover:bg-slate-50 hover:text-blue-600 transition-colors border-right border-slate-100"
            title="Giảm"
          >
            <Minus className="w-4 h-4" />
          </button>
          <input
            type="number"
            min="0"
            className="w-full text-center py-2 text-sm font-bold text-slate-800 outline-none bg-transparent"
            value={value}
            onChange={(e) => handleConfigChange(type, level, e.target.value)}
          />
          <button
            onClick={() => handleConfigChange(type, level, String(value + 1))}
            className="px-3 py-2 text-slate-400 hover:bg-slate-50 hover:text-blue-600 transition-colors border-left border-slate-100"
            title="Tăng"
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  };

  const renderConfigInput = (type: keyof QuestionConfig, baseLabel: string) => {
    const activeTypes = getActiveQuestionTypes(inputData.questionConfig);
    const activeInfo = activeTypes.find((t) => t.key === type);
    const totalCount =
      inputData.questionConfig[type].biet +
      inputData.questionConfig[type].hieu +
      inputData.questionConfig[type].van_dung;
    const isSelected = totalCount > 0;

    return (
      <div
        className={`mb-6 p-5 rounded-2xl border transition-all ${
          isSelected
            ? "bg-white border-slate-200 shadow-sm hover:shadow-md hover:border-blue-100"
            : "bg-slate-50/70 border-slate-200/80 opacity-85 hover:opacity-100"
        }`}
      >
        <div className="flex items-center justify-between gap-3 mb-4">
          <label className="text-sm font-bold text-slate-800 flex items-center gap-2">
            <div
              className={`w-1.5 h-4 rounded-full ${
                isSelected ? "bg-blue-500" : "bg-slate-300"
              }`}
            ></div>
            {activeInfo ? (
              <span>
                <span className="text-blue-700">{activeInfo.dangLabel}:</span>{" "}
                {baseLabel}
              </span>
            ) : (
              <span className="text-slate-500">{baseLabel}</span>
            )}
          </label>
          <span
            className={`text-xs font-semibold px-2.5 py-0.5 rounded-md border ${
              isSelected
                ? "bg-blue-50 text-blue-700 border-blue-200"
                : "bg-slate-100 text-slate-500 border-slate-200"
            }`}
          >
            {isSelected ? `${totalCount} câu` : "Không chọn (0 câu)"}
          </span>
        </div>
        <div className="grid grid-cols-3 gap-4">
          {renderNumberInput(type, "biet", "Nhận biết")}
          {renderNumberInput(type, "hieu", "Thông hiểu")}
          {renderNumberInput(type, "van_dung", "Vận dụng")}
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col font-sans text-slate-900 overflow-x-clip">
      <AnimatePresence mode="wait">
        {isAnalyzingFile && (
          <LoadingOverlay
            key="analyzing"
            message="Đang xử lý tài liệu..."
            modelStatusText={`Đang chạy: ${displayedModelStatus.modelDisplayName} (${displayedModelStatus.thinkingLabel})`}
          />
        )}
        {genState.isLoading && (
          <LoadingOverlay
            key="generating"
            message={
              currentStep === AppStep.INPUT
                ? "Đang tạo Ma trận..."
                : currentStep === AppStep.MATRIX
                  ? "Đang soạn Bảng đặc tả..."
                  : currentStep === AppStep.SPECS
                    ? "Đang soạn Đề thi..."
                    : currentStep === AppStep.EXAM
                      ? "Đang soạn lại Đề thi..."
                      : "Đang xử lý..."
            }
            modelStatusText={`Đang chạy: ${displayedModelStatus.modelDisplayName} (${displayedModelStatus.thinkingLabel})`}
          />
        )}
      </AnimatePresence>
      <div className="w-full bg-white shadow-sm border-b border-slate-200 sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-2.5 sm:px-4 h-14 sm:h-16 flex items-center justify-between gap-1.5 sm:gap-2">
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 shrink-0">
            <div className="w-7 h-7 sm:w-8 sm:h-8 bg-gradient-to-br from-blue-500 to-blue-700 rounded-lg flex items-center justify-center text-white font-bold text-xs sm:text-sm shadow-md shadow-blue-200 shrink-0">
              AI
            </div>
            <h1 className="text-sm sm:text-xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-blue-600 to-blue-800 whitespace-nowrap">
              EXAMCRAFT AI
            </h1>
          </div>
          <div className="flex items-center gap-0.5 sm:gap-2 shrink-0">
            <button
              onClick={() => setShowQuestionBank(true)}
              className="flex items-center gap-1.5 p-1.5 sm:px-3 sm:py-1.5 text-sm font-semibold text-blue-600 bg-blue-50 hover:bg-blue-100 rounded-full transition-all active:scale-95 shrink-0"
              title="Kho câu hỏi"
            >
              <Database className="w-4 h-4 shrink-0" />
              <span className="hidden md:inline whitespace-nowrap">Kho câu hỏi</span>
            </button>
            <button
              onClick={() => setShowSavedExams(true)}
              className="flex items-center gap-1.5 p-1.5 sm:px-3 sm:py-1.5 text-sm font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-full transition-all active:scale-95 shrink-0"
              title="Kho lưu trữ cá nhân"
            >
              <Archive className="w-4 h-4 shrink-0" />
              <span className="hidden md:inline whitespace-nowrap">
                Kho lưu trữ ({savedExams.length})
              </span>
            </button>

            <div className="h-7 w-px bg-slate-200 mx-0.5 sm:mx-1 hidden sm:block"></div>

            {user ? (
              <div className="flex items-center gap-1.5 sm:gap-2 sm:pl-1 shrink-0">
                <div className="hidden lg:block text-right">
                  <p className="text-xs font-bold text-slate-800 leading-none">
                    {user.displayName || "Giáo viên"}
                  </p>
                  <p className="text-[10px] text-slate-500 leading-tight truncate max-w-[120px]">
                    {user.email}
                  </p>
                </div>
                <div className="relative group">
                  <img
                    src={
                      user.photoURL ||
                      `https://ui-avatars.com/api/?name=${user.displayName || "User"}&background=random`
                    }
                    referrerPolicy="no-referrer"
                    className="w-7 h-7 sm:w-9 sm:h-9 rounded-full border-2 border-white shadow-sm cursor-pointer"
                    alt="Avatar"
                  />
                  <div className="absolute right-0 top-full mt-2 w-48 bg-white rounded-xl shadow-xl border border-slate-100 py-2 opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all z-50">
                    <button
                      type="button"
                      onClick={() => signOut(auth)}
                      className="w-full text-left px-4 py-2 text-sm text-red-600 hover:bg-red-50 flex items-center gap-2"
                    >
                      <LogOut className="w-4 h-4" /> Đăng xuất
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  signInWithPopup(auth, googleProvider).catch((err) => {
                    console.error("Auth Error:", err);
                    const currentHostname = window.location.hostname;
                    alert(
                      `Lỗi đăng nhập: ${err.message}\n\n` +
                        `Tên miền hiện tại: ${currentHostname}\n\n` +
                        `MẸO: Hãy vào Firebase Console -> Authentication -> Settings -> Authorized domains và đảm bảo đã THÊM CHÍNH XÁC tên miền '${currentHostname}' vào danh sách.`,
                    );
                  });
                }}
                className="flex items-center gap-1.5 p-1.5 sm:px-4 sm:py-2 bg-blue-600 text-white rounded-full text-xs sm:text-sm font-bold hover:bg-blue-700 transition-all shadow-md shadow-blue-200 active:scale-95 whitespace-nowrap shrink-0"
                title="Đăng nhập"
              >
                <LogIn className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline">Đăng nhập</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowSettingsModal(true)}
              className="p-1.5 sm:p-2 hover:bg-slate-100 rounded-full text-slate-500 shrink-0"
              title="Cấu hình mô hình AI"
            >
              <Settings className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>

            <button
              type="button"
              onClick={() => setShowHelp(true)}
              className="p-1.5 sm:p-2 hover:bg-slate-100 rounded-full text-slate-500 shrink-0"
              title="Hướng dẫn sử dụng"
            >
              <HelpCircle className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="p-1.5 sm:p-2 hover:bg-slate-100 rounded-full text-slate-500 shrink-0"
              title="Làm mới"
            >
              <RotateCcw className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>
          </div>
        </div>
      </div>

      <StepIndicator
        currentStep={currentStep}
        setStep={setCurrentStep}
        completedSteps={completedSteps}
      />

      <HelpModal isOpen={showHelp} onClose={() => setShowHelp(false)} />

      <SettingsModal 
        isOpen={showSettingsModal} 
        onClose={() => setShowSettingsModal(false)} 
        aiModel={aiModel}
        setAiModel={setAiModel}
      />

      <QuestionBankModal
        isOpen={showQuestionBank}
        onClose={() => {
          setShowQuestionBank(false);
          setSelectionContext(null);
          setPrefillQuestionContent("");
        }}
        selectionMode={selectionContext !== null}
        multiSelectMode={selectionContext === "pre-select"}
        prefillContent={prefillQuestionContent}
        initialFilters={{
          subject: inputData.subject,
          grade: inputData.grade,
        }}
        onSelectQuestions={(selectedQuestions) => {
          if (selectionContext === "pre-select") {
            setInputData((prev) => ({
              ...prev,
              preSelectedQuestions: [
                ...(prev.preSelectedQuestions || []),
                ...selectedQuestions,
              ],
            }));
            setSuccessMessage(
              `Đã thêm ${selectedQuestions.length} câu hỏi vào danh sách chỉ định!`,
            );
            setShowQuestionBank(false);
            setSelectionContext(null);
          }
        }}
        onSelectQuestion={(q) => {
          if (selectionContext === "pre-select") {
            setInputData((prev) => ({
              ...prev,
              preSelectedQuestions: [...(prev.preSelectedQuestions || []), q],
            }));
            setSuccessMessage("Đã thêm câu hỏi vào danh sách chỉ định!");
            setShowQuestionBank(false);
            setSelectionContext(null);
          } else if (selectionContext === "insert") {
            // Insert into editor
            let answerContent = q.answer || "";

            // If it's an essay and we want a scoring table
            if (q.type === "essay" && answerContent) {
              // Check if it's already a table, if not, let's try to make it one or at least wrap it nicely
              if (!answerContent.includes("<table")) {
                answerContent = `
                  <table border="1" style="width:100%; border-collapse: collapse; margin-top: 10px;">
                    <thead>
                      <tr style="background-color: #f8fafc;">
                        <th style="width: 20%; padding: 5px; border: 1px solid black;">Ý/Bước giải</th>
                        <th style="padding: 5px; border: 1px solid black;">Nội dung trả lời chi tiết</th>
                        <th style="width: 15%; padding: 5px; border: 1px solid black;">Điểm</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${answerContent
                        .split("\n")
                        .map((line) =>
                          line.trim()
                            ? `
                        <tr>
                          <td style="padding: 5px; border: 1px solid black;">...</td>
                          <td style="padding: 5px; border: 1px solid black;">${line}</td>
                          <td style="padding: 5px; border: 1px solid black;">...</td>
                        </tr>
                      `
                            : "",
                        )
                        .join("")}
                    </tbody>
                  </table>
                  <p style="font-size: 11px; color: #64748b; margin-top: 5px;">* Gợi ý: Hãy phân nhỏ điểm đến 0.25đ hoặc 0.5đ cho từng ý trả lời.</p>
                `;
              }
            }

            const htmlToInsert = `
              <div class="q-block" style="margin-bottom: 2em; border-left: 4px solid #3b82f6; padding-left: 1.5em; padding-top: 0.5em; padding-bottom: 0.5em; background-color: #f8fafc; border-radius: 0 8px 8px 0;">
                <div class="q-content" style="margin-bottom: 1em; font-weight: 500;">${q.content}</div>
                ${
                  answerContent
                    ? `
                  <div class="q-answer" style="font-size: 0.95em; color: #1e293b; background-color: #ffffff; padding: 1em; border-radius: 6px; border: 1px dashed #cbd5e1;">
                    <strong style="display: block; margin-bottom: 0.5em; color: #3b82f6;">Hướng dẫn chấm & Thang điểm:</strong> 
                    ${answerContent}
                  </div>
                `
                    : ""
                }
              </div>
            `;
            document.execCommand("insertHTML", false, htmlToInsert);
            setSuccessMessage("Đã chèn câu hỏi vào đề thi!");
            setShowQuestionBank(false);
            setSelectionContext(null);
          }
        }}
      />

      {/* Saved Exams Modal */}
      {showSavedExams && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between p-6 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-blue-100 rounded-xl flex items-center justify-center text-blue-600">
                  <Archive className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-xl font-bold text-slate-800">
                    Kho lưu trữ cá nhân
                  </h2>
                  <p className="text-sm text-slate-500">
                    Quản lý các đề thi bạn đã tạo
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowSavedExams(false)}
                className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-full transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 border-b border-slate-100 bg-slate-50">
              <div className="relative">
                <Search className="w-5 h-5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Tìm kiếm theo tên đề thi, môn học, lớp..."
                  className="w-full pl-10 pr-4 py-3 bg-white border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 outline-none transition-all"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-6">
              {savedExams.length === 0 ? (
                <div className="text-center py-12">
                  <div className="w-16 h-16 bg-slate-100 rounded-full flex items-center justify-center mx-auto mb-4 text-slate-400">
                    <Archive className="w-8 h-8" />
                  </div>
                  <h3 className="text-lg font-bold text-slate-700 mb-1">
                    Chưa có đề thi nào
                  </h3>
                  <p className="text-slate-500">
                    Các đề thi bạn lưu sẽ xuất hiện ở đây.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {savedExams
                    .filter(
                      (e) =>
                        e.title
                          .toLowerCase()
                          .includes(searchQuery.toLowerCase()) ||
                        e.subject
                          .toLowerCase()
                          .includes(searchQuery.toLowerCase()) ||
                        e.grade
                          .toLowerCase()
                          .includes(searchQuery.toLowerCase()),
                    )
                    .map((exam, idx) => (
                      <div
                        key={exam.id || `exam-${idx}`}
                        className="bg-white border border-slate-200 rounded-xl p-5 hover:border-blue-300 hover:shadow-md transition-all group"
                      >
                        <div className="flex justify-between items-start mb-3">
                          <h3
                            className="font-bold text-slate-800 line-clamp-2"
                            title={exam.title}
                          >
                            {exam.title}
                          </h3>
                          <button
                            onClick={() => handleDeleteSavedExam(exam.id)}
                            className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg opacity-0 group-hover:opacity-100 transition-all"
                            title="Xóa"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                        <div className="flex items-center gap-3 text-xs text-slate-500 mb-4">
                          <span className="flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5" />{" "}
                            {new Date(exam.createdAt).toLocaleDateString(
                              "vi-VN",
                            )}
                          </span>
                          <span className="flex items-center gap-1">
                            <FileText className="w-3.5 h-3.5" /> {exam.subject}{" "}
                            - {exam.grade}
                          </span>
                        </div>
                        <Button
                          className="w-full bg-blue-50 text-blue-600 hover:bg-blue-100 border-0"
                          onClick={() => handleLoadSavedExam(exam)}
                        >
                          Mở đề thi này
                        </Button>
                      </div>
                    ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <main
        className={`flex-1 w-full mx-auto px-2.5 sm:px-4 pb-12 ${
          currentStep === AppStep.MATRIX || currentStep === AppStep.SPECS
            ? "lg:max-w-[98%]"
            : "lg:max-w-7xl"
        }`}
      >
        {/* Compact AI Model Status Line */}
        <div className="pt-2.5 sm:pt-3 mb-2 flex items-center justify-end text-xs text-slate-500">
          <span className="text-right">
            {displayedModelStatus.isRunning ? "Đang chạy: " : "Model AI: "}
            <strong className="text-slate-700 font-semibold">
              {displayedModelStatus.modelDisplayName}
            </strong>{" "}
            <span>({displayedModelStatus.thinkingLabel})</span>
          </span>
        </div>

        {/* Progress Bar */}
        <div className="mb-4 sm:mb-6 h-1.5 w-full bg-slate-200 rounded-full overflow-hidden">
          <div
            className="h-full bg-blue-600 transition-all duration-500 ease-out"
            style={{
              width: `${((currentStep + 1) / (Object.keys(AppStep).length / 2)) * 100}%`,
            }}
          />
        </div>

        {genState.error && (
          <div className="mb-6 p-4 bg-red-50 text-red-700 border border-red-200 rounded-lg flex items-start gap-3">
            <AlertCircle className="w-5 h-5 mt-0.5 flex-shrink-0" />
            <p>{genState.error}</p>
          </div>
        )}

        {/* STEP 1: INPUT */}
        {currentStep === AppStep.INPUT && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-8">
            {/* Left Column: Config */}
            <div className="lg:col-span-5 min-w-0 space-y-6">
              <GeneralInfoSection
                subject={inputData.subject}
                grade={inputData.grade}
                duration={inputData.duration}
                examType={inputData.examType}
                examFormat={inputData.examFormat || "direct"}
                examCode={inputData.examCode ?? "101"}
                examCodeCount={inputData.examCodeCount ?? 1}
                examCodes={inputData.examCodes}
                onSubjectChange={handleSubjectChange}
                onGradeChange={handleGradeChange}
                onDurationChange={handleDurationChange}
                onExamTypeChange={handleExamTypeChange}
                onExamFormatChange={(fmt) =>
                  setInputData((prev) => ({ ...prev, examFormat: fmt }))
                }
                onExamCodeChange={(code) =>
                  setInputData((prev) => ({ ...prev, examCode: code }))
                }
                onExamCodeCountChange={(count) =>
                  setInputData((prev) => ({ ...prev, examCodeCount: count }))
                }
                onExamCodesChange={(codes) =>
                  setInputData((prev) => ({ ...prev, examCodes: codes }))
                }
              />

              {/* Cấu hình nâng cao (Accordion) */}
              <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden transition-all duration-200">
                <button
                  type="button"
                  onClick={() => setShowAdvancedSettings((prev) => !prev)}
                  className="w-full p-5 flex items-center justify-between text-left bg-slate-50 hover:bg-slate-100/80 transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2.5">
                    <Sliders className="w-5 h-5 text-blue-600" />
                    <span className="text-base font-bold text-slate-800">
                      Cấu hình nâng cao
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-slate-500">
                    <span className="text-xs font-medium text-slate-400">
                      {showAdvancedSettings ? "Thu gọn" : "Mở rộng"}
                    </span>
                    {showAdvancedSettings ? (
                      <ChevronUp className="w-5 h-5 text-slate-600 transition-transform duration-200" />
                    ) : (
                      <ChevronDown className="w-5 h-5 text-slate-600 transition-transform duration-200" />
                    )}
                  </div>
                </button>

                {showAdvancedSettings && (
                  <div className="p-6 pt-4 border-t border-slate-100 space-y-4 transition-all duration-200">
                    {/* Temperature slider */}
                    <div>
                      <div className="flex justify-between items-center mb-1.5">
                        <label className="text-sm font-bold text-slate-700 flex items-center gap-1.5">
                          <Sparkles className="w-4 h-4 text-amber-500" />
                          Độ sáng tạo của AI (Temperature)
                        </label>
                        <span className="text-xs font-bold px-2 py-0.5 bg-blue-50 text-blue-600 rounded-md border border-blue-200">
                          {temperature.toFixed(1)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min="0.0"
                        max="1.0"
                        step="0.1"
                        value={temperature}
                        onChange={(e) => {
                          const val = parseFloat(e.target.value);
                          setTemperature(val);
                          setInputData((prev) => ({ ...prev, temperature: val }));
                        }}
                        className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-blue-600"
                      />
                      <div className="flex justify-between text-[11px] text-slate-400 mt-1">
                        <span>0.0 (Chính xác)</span>
                        <span>0.6 (Mặc định)</span>
                        <span>1.0 (Sáng tạo)</span>
                      </div>
                    </div>

                    {/* Equation format dropdown */}
                    <div>
                      <label className="block text-sm font-bold text-slate-700 mb-1.5">
                        Định dạng công thức toán học
                      </label>
                      <select
                        value={equationFormat}
                        onChange={(e) => {
                          const val = e.target.value;
                          setEquationFormat(val);
                          setInputData((prev) => ({ ...prev, equationFormat: val }));
                        }}
                        className="w-full border border-slate-300 rounded-xl px-4 py-2.5 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all bg-slate-50 focus:bg-white font-medium text-slate-800 cursor-pointer text-sm"
                      >
                        <option value="MathType (OLE) — sửa được bằng MathType">
                          MathType (OLE) — sửa được bằng MathType
                        </option>
                        <option value="Equation của Word (OMML)">
                          Equation của Word (OMML)
                        </option>
                      </select>
                    </div>

                    {/* TikZ options */}
                    <div className="pt-3 border-t border-slate-100">
                      <div className="flex items-start gap-3">
                        <input
                          type="checkbox"
                          id="useTikZCheckbox"
                          checked={useTikZ}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setUseTikZ(checked);
                            setInputData((prev) => ({ ...prev, useTikZ: checked }));
                          }}
                          className="w-4 h-4 mt-1 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                        />
                        <div className="flex-1">
                          <label
                            htmlFor="useTikZCheckbox"
                            className="text-sm font-bold text-slate-700 cursor-pointer select-none block"
                          >
                            Tự vẽ hình bằng TikZ khi câu hỏi cần hình
                          </label>
                          <p className="text-xs text-slate-500 mt-0.5">
                            Tự động sinh mã lệnh TikZ chuẩn xác cho các câu hỏi cần hình minh họa
                          </p>
                        </div>
                      </div>

                      {/* TikZ retries number input */}
                      <div className="mt-3 pl-7 flex items-center gap-3">
                        <label className="text-xs font-medium text-slate-600">
                          Số lần thử lại khi hình lỗi:
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={10}
                          value={tikzRetries}
                          onChange={(e) => {
                            const val = parseInt(e.target.value) || 0;
                            setTikzRetries(val);
                            setInputData((prev) => ({ ...prev, tikzRetries: val }));
                          }}
                          disabled={!useTikZ}
                          className="w-20 border border-slate-300 rounded-lg px-2.5 py-1 text-sm font-semibold text-slate-800 text-center focus:ring-2 focus:ring-blue-500 outline-none disabled:bg-slate-100 disabled:text-slate-400"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-200">
                <h2 className="text-lg font-bold text-slate-800 mb-4 flex items-center gap-2">
                  <Beaker className="w-5 h-5 text-blue-600" />
                  Cấu trúc câu hỏi
                </h2>

                {/* PRE-SELECTED QUESTIONS */}
                <div className="mb-6 bg-blue-50 p-4 rounded-xl border border-blue-100">
                  <div className="flex items-center justify-between mb-3">
                    <label className="block text-sm font-bold text-slate-800 flex items-center gap-2">
                      <Database className="w-4 h-4 text-blue-500" /> Câu hỏi chỉ
                      định từ kho
                    </label>
                    <Button
                      size="sm"
                      variant="outline"
                      className="bg-white text-blue-600 border-blue-200 hover:bg-blue-50"
                      onClick={() => {
                        setSelectionContext("pre-select");
                        setShowQuestionBank(true);
                      }}
                      icon={<Plus className="w-3 h-3" />}
                    >
                      Chọn câu hỏi
                    </Button>
                  </div>
                  {inputData.preSelectedQuestions &&
                  inputData.preSelectedQuestions.length > 0 ? (
                    <div className="space-y-2">
                      {inputData.preSelectedQuestions.map((q, idx) => (
                        <div
                          key={idx}
                          className="bg-white p-3 rounded-xl border border-blue-50 flex items-start justify-between gap-3 shadow-sm hover:border-blue-200 transition-colors"
                        >
                          <div className="flex-1 min-w-0">
                            <div className="flex gap-2 mb-1">
                              <span className="text-[10px] font-bold bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded">
                                {q.type}
                              </span>
                              <span className="text-[10px] font-bold bg-blue-50 text-blue-600 px-1.5 py-0.5 rounded">
                                {q.level}
                              </span>
                            </div>
                            <div
                              className="text-xs text-slate-700 line-clamp-2"
                              dangerouslySetInnerHTML={{ __html: q.content }}
                            />
                          </div>
                          <button
                            onClick={() => {
                              setInputData((prev) => ({
                                ...prev,
                                preSelectedQuestions:
                                  prev.preSelectedQuestions?.filter(
                                    (_, i) => i !== idx,
                                  ),
                              }));
                            }}
                            className="text-slate-400 hover:text-red-500 transition-colors"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-blue-500 italic">
                      Chưa có câu hỏi nào được chọn. AI sẽ tự động tạo toàn bộ
                      câu hỏi.
                    </p>
                  )}
                </div>

                {/* SCORE VALIDATION WARNINGS */}
                {(() => {
                  const { tracNghiemScore, essayScore, total } =
                    calculateScores();
                  const hasTracNghiemWarning = tracNghiemScore !== 7.0;
                  const hasEssayWarning = essayScore !== 3.0;

                  if (!hasTracNghiemWarning && !hasEssayWarning) return null;

                  return (
                    <div className="mb-6 space-y-3">
                      {hasTracNghiemWarning && (
                        <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 flex items-start gap-3">
                          <AlertCircle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
                          <div className="flex-1">
                            <h4 className="text-sm font-bold text-amber-800">
                              Cảnh báo điểm Trắc nghiệm
                            </h4>
                            <p className="text-xs text-amber-700 mt-1">
                              Tổng điểm trắc nghiệm hiện tại là{" "}
                              <strong>{tracNghiemScore}đ</strong> (yêu cầu
                              7.0đ).
                            </p>
                            <button
                              onClick={autoAdjustTracNghiem}
                              className="mt-2 text-xs bg-amber-100 hover:bg-amber-200 text-amber-800 font-semibold py-1 px-3 rounded transition-colors"
                            >
                              Tự động điều chỉnh (Dạng I)
                            </button>
                          </div>
                        </div>
                      )}
                      {hasEssayWarning && (
                        <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 flex items-start gap-3">
                          <AlertCircle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
                          <div className="flex-1">
                            <h4 className="text-sm font-bold text-amber-800">
                              Cảnh báo điểm Tự luận
                            </h4>
                            <p className="text-xs text-amber-700 mt-1">
                              Tổng điểm tự luận hiện tại là{" "}
                              <strong>{essayScore}đ</strong> (yêu cầu 3.0đ).
                            </p>
                            {inputData.questionConfig.essay.biet +
                              inputData.questionConfig.essay.hieu +
                              inputData.questionConfig.essay.van_dung >
                            0 ? (
                              <button
                                onClick={distributeEssayScores}
                                className="mt-2 text-xs bg-amber-100 hover:bg-amber-200 text-amber-800 font-semibold py-1 px-3 rounded transition-colors"
                              >
                                Tự động phân bổ lại
                              </button>
                            ) : (
                              <p className="text-xs text-red-600 mt-2 font-medium">
                                Vui lòng thêm ít nhất 1 câu tự luận để phân bổ
                                điểm.
                              </p>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })()}

                {(() => {
                  const activeOrder = getActiveQuestionTypes(inputData.questionConfig);
                  if (activeOrder.length === 0) return null;
                  return (
                    <div className="mb-4 px-3.5 py-2.5 bg-blue-50/70 border border-blue-100 rounded-xl text-xs text-slate-700">
                      <span className="font-bold text-blue-800 mr-1.5">
                        Thứ tự phần tự động ({activeOrder.length} dạng):
                      </span>
                      {activeOrder
                        .map((t) => `${t.dangLabel} (${t.shortName}: ${t.total} câu)`)
                        .join("  •  ")}
                    </div>
                  );
                })()}

                {renderConfigInput("type1", QUESTION_TYPE_META.type1.fullName)}
                {renderConfigInput("type2", QUESTION_TYPE_META.type2.fullName)}
                {renderConfigInput("type3", QUESTION_TYPE_META.type3.fullName)}
                {renderConfigInput("type4", QUESTION_TYPE_META.type4.fullName)}
                {renderConfigInput("essay", QUESTION_TYPE_META.essay.fullName)}

                {/* ESSAY SCORE DISTRIBUTION MANUAL INPUT */}
                {inputData.questionConfig.essay.biet +
                  inputData.questionConfig.essay.hieu +
                  inputData.questionConfig.essay.van_dung >
                  0 && (
                  <div className="bg-slate-50 p-3 rounded-lg border border-slate-200 mt-2 mb-4">
                    <div className="flex items-center justify-between mb-2">
                      <h4 className="font-bold text-sm text-slate-700">
                        Phân phối điểm Tự luận
                      </h4>
                      <button
                        onClick={distributeEssayScores}
                        className="text-xs text-blue-600 hover:text-blue-700 flex items-center gap-1 font-medium bg-white px-2 py-1 rounded border border-blue-200 hover:bg-blue-50"
                      >
                        <Calculator className="w-3 h-3" /> Chia đều
                      </button>
                    </div>
                    <div className="space-y-3">
                      {/* Mức Biết */}
                      {inputData.essayScoreDistribution.biet.length > 0 && (
                        <div className="space-y-1">
                          <span className="text-xs font-semibold text-slate-500 block">
                            Mức Biết (
                            {inputData.essayScoreDistribution.biet.length} câu)
                          </span>
                          <div className="flex flex-wrap gap-2">
                            {inputData.essayScoreDistribution.biet.map(
                              (score, i) => (
                                <input
                                  key={`biet-${i}`}
                                  type="number"
                                  step="0.25"
                                  className="w-16 text-sm p-1 border rounded text-center"
                                  value={score}
                                  onChange={(e) =>
                                    handleEssayScoreUpdate(
                                      "biet",
                                      i,
                                      e.target.value,
                                    )
                                  }
                                />
                              ),
                            )}
                          </div>
                        </div>
                      )}
                      {/* Mức Hiểu */}
                      {inputData.essayScoreDistribution.hieu.length > 0 && (
                        <div className="space-y-1">
                          <span className="text-xs font-semibold text-slate-500 block">
                            Mức Hiểu (
                            {inputData.essayScoreDistribution.hieu.length} câu)
                          </span>
                          <div className="flex flex-wrap gap-2">
                            {inputData.essayScoreDistribution.hieu.map(
                              (score, i) => (
                                <input
                                  key={`hieu-${i}`}
                                  type="number"
                                  step="0.25"
                                  className="w-16 text-sm p-1 border rounded text-center"
                                  value={score}
                                  onChange={(e) =>
                                    handleEssayScoreUpdate(
                                      "hieu",
                                      i,
                                      e.target.value,
                                    )
                                  }
                                />
                              ),
                            )}
                          </div>
                        </div>
                      )}
                      {/* Mức VD */}
                      {inputData.essayScoreDistribution.van_dung.length > 0 && (
                        <div className="space-y-1">
                          <span className="text-xs font-semibold text-slate-500 block">
                            Mức Vận dụng (
                            {inputData.essayScoreDistribution.van_dung.length}{" "}
                            câu)
                          </span>
                          <div className="flex flex-wrap gap-2">
                            {inputData.essayScoreDistribution.van_dung.map(
                              (score, i) => (
                                <input
                                  key={`vd-${i}`}
                                  type="number"
                                  step="0.25"
                                  className="w-16 text-sm p-1 border rounded text-center"
                                  value={score}
                                  onChange={(e) =>
                                    handleEssayScoreUpdate(
                                      "van_dung",
                                      i,
                                      e.target.value,
                                    )
                                  }
                                />
                              ),
                            )}
                          </div>
                        </div>
                      )}

                      <div
                        className={`flex justify-between items-center text-xs pt-2 border-t border-slate-200 font-bold ${Math.abs(scoreStats.essayScore - 3.0) > 0.05 ? "text-red-600" : "text-blue-600"}`}
                      >
                        <span>Tổng điểm Tự luận:</span>
                        <span>{scoreStats.essayScore} / 3.0đ</span>
                      </div>
                      {Math.abs(scoreStats.essayScore - 3.0) > 0.05 && (
                        <p className="text-xs text-red-500 italic">
                          Vui lòng điều chỉnh sao cho tổng bằng 3.0
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {/* SUMMARY ROW UPDATED */}
                <div className="mt-4 pt-4 border-t border-slate-100">
                  <div className="grid grid-cols-4 gap-2 text-sm mb-2">
                    <div className="font-semibold text-slate-700 flex items-center">
                      Điểm số (Mức độ):
                    </div>
                    <div
                      className={`font-bold ${scoreStats.nb > 4 ? "text-red-500" : "text-blue-600"}`}
                    >
                      NB: {scoreStats.nb}đ
                    </div>
                    <div
                      className={`font-bold ${scoreStats.th > 4 ? "text-red-500" : "text-blue-600"}`}
                    >
                      TH: {scoreStats.th}đ
                    </div>
                    <div
                      className={`font-bold ${scoreStats.vd > 3 ? "text-red-500" : "text-purple-600"}`}
                    >
                      VD: {scoreStats.vd}đ
                    </div>
                  </div>
                  <div className="flex items-center justify-between bg-slate-50 p-2 rounded border border-slate-200 text-sm">
                    <div>
                      <span className="text-slate-500 block text-xs uppercase font-bold">
                        Trắc nghiệm
                      </span>
                      <span
                        className={`font-bold ${scoreStats.objScore !== 7 ? "text-red-600" : "text-slate-800"}`}
                      >
                        {scoreStats.objScore}/7.0đ
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block text-xs uppercase font-bold">
                        Tự luận
                      </span>
                      <span
                        className={`font-bold ${Math.abs(scoreStats.essayScore - 3.0) > 0.05 ? "text-red-600" : "text-blue-600"}`}
                      >
                        {scoreStats.essayScore}đ
                      </span>
                      <span className="text-xs text-slate-400 ml-1">
                        ({scoreStats.essayCount} câu)
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="text-slate-500 block text-xs uppercase font-bold">
                        Tổng
                      </span>
                      <span
                        className={`font-bold ${scoreStats.total !== 10 ? "text-red-600" : "text-slate-800"}`}
                      >
                        {scoreStats.total}/10đ
                      </span>
                    </div>
                  </div>
                  <div className="text-xs text-slate-400 mt-2 italic">
                    *Quy tắc: Trắc nghiệm (I, II, III, IV) = 7đ. Tự luận (V) =
                    3đ (được chia đều cho số câu).
                  </div>

                  <div className="mt-4 pt-4 border-t border-slate-100">
                    <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2 flex items-center gap-1">
                      <FileText className="w-3 h-3 text-amber-600" /> Ghi chú bổ
                      sung (AI sẽ bám sát yêu cầu này)
                    </label>
                    <textarea
                      className="w-full bg-amber-50/50 border border-amber-100 rounded-lg p-3 text-sm text-slate-700 focus:ring-2 focus:ring-blue-500 outline-none min-h-[80px]"
                      placeholder="Ví dụ: Đề thi tập trung vào phần Scratch, câu hỏi trắc nghiệm có 4 lựa chọn, tự luận yêu cầu vẽ sơ đồ khối..."
                      value={inputData.additionalNotes}
                      onChange={(e) =>
                        setInputData((prev) => ({
                          ...prev,
                          additionalNotes: e.target.value,
                        }))
                      }
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Right Column: Content Selection */}
            <div className="lg:col-span-7 min-w-0 space-y-6">
              <div 
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                className="bg-white p-6 rounded-xl shadow-sm border border-slate-200 min-h-[500px] flex flex-col relative overflow-hidden"
              >
                {isDragging && (
                  <div className="absolute inset-0 bg-blue-500/10 backdrop-blur-[1px] border-2 border-blue-500 rounded-xl flex flex-col items-center justify-center z-50 transition-all">
                    <div className="w-16 h-16 bg-blue-500 text-white rounded-full shadow-lg flex items-center justify-center mb-4 animate-bounce">
                      <FileUp className="w-8 h-8" />
                    </div>
                    <p className="text-lg font-bold text-blue-600 bg-white px-4 py-2 rounded-full shadow-md border border-blue-100">
                      Thả tài liệu tham khảo để thêm & phân tích...
                    </p>
                  </div>
                )}
                
                <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
                  <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2">
                    <FileSpreadsheet className="w-5 h-5 text-blue-600" />
                    Nội dung kiến thức
                  </h2>
                  <div className="flex flex-wrap gap-2.5">
                    <input
                      type="file"
                      ref={fileInputRef}
                      onChange={handleFileUpload}
                      accept=".pdf,.doc,.docx,.xls,.xlsx,.txt,.jpg,.png"
                      multiple
                      className="hidden"
                    />
                    <Button
                      variant="secondary"
                      onClick={() => {
                        setSelectionContext("pre-select");
                        setPrefillQuestionContent("");
                        setShowQuestionBank(true);
                      }}
                      icon={<Database className="w-4 h-4" />}
                      className="text-sm shadow-sm hover:shadow"
                    >
                      Tạo đề từ kho câu hỏi
                    </Button>
                    <Button
                      variant="secondary"
                      onClick={() => fileInputRef.current?.click()}
                      isLoading={isAnalyzingFile}
                      icon={<Upload className="w-4 h-4" />}
                      className="text-sm shadow-sm hover:shadow"
                    >
                      {uploadedFileName
                        ? "Thêm tài liệu"
                        : "Tải MỤC LỤC SGK / Tài liệu"}
                    </Button>
                  </div>
                </div>

                {/* File list manager */}
                {inputData.referenceFiles && inputData.referenceFiles.length > 0 && (
                  <div className="mb-5 bg-slate-50 border border-slate-200 rounded-xl p-4">
                    <div className="flex items-center justify-between mb-3">
                      <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                        <FileSpreadsheet className="w-4 h-4 text-slate-400" />
                        Danh sách tài liệu ({inputData.referenceFiles.length})
                      </h3>
                      <button
                        onClick={() => fileInputRef.current?.click()}
                        disabled={isAnalyzingFile}
                        className="text-xs font-semibold text-blue-600 hover:text-blue-700 flex items-center gap-1 bg-white px-2.5 py-1.5 rounded-lg border border-slate-200 hover:shadow-sm transition-all disabled:opacity-50"
                      >
                        <Plus className="w-3.5 h-3.5" /> Thêm file
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[160px] overflow-y-auto pr-1">
                      {inputData.referenceFiles.map((file, idx) => {
                        const isPdf = file.name.toLowerCase().endsWith(".pdf");
                        const isWord = file.name.toLowerCase().endsWith(".docx") || file.name.toLowerCase().endsWith(".doc");
                        const isExcel = file.name.toLowerCase().endsWith(".xlsx") || file.name.toLowerCase().endsWith(".xls");
                        const isImg = file.type?.startsWith("image/") || ["png", "jpg", "jpeg", "webp", "gif"].some(ext => file.name.toLowerCase().endsWith(ext));

                        return (
                          <div
                            key={`${file.name}-${idx}`}
                            className="flex items-center justify-between bg-white border border-slate-200/60 rounded-lg p-2.5 shadow-sm"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              {isPdf && <FileText className="w-4 h-4 text-red-500 shrink-0" />}
                              {isWord && <FileText className="w-4 h-4 text-blue-500 shrink-0" />}
                              {isExcel && <FileSpreadsheet className="w-4 h-4 text-emerald-500 shrink-0" />}
                              {isImg && <ImageIcon className="w-4 h-4 text-purple-500 shrink-0" />}
                              {!isPdf && !isWord && !isExcel && !isImg && (
                                <FileText className="w-4 h-4 text-slate-400 shrink-0" />
                              )}
                              <span className="text-xs text-slate-700 truncate font-semibold max-w-[150px] sm:max-w-[200px]" title={file.name}>
                                {file.name}
                              </span>
                            </div>
                            <button
                              onClick={() => handleRemoveFile(idx)}
                              disabled={isAnalyzingFile}
                              className="text-slate-400 hover:text-red-500 p-1 rounded hover:bg-red-50 transition-colors shrink-0 disabled:opacity-50"
                              title="Xóa tài liệu"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {inputData.chapters.length === 0 ? (
                  <div
                    onDragOver={handleDragOver}
                    onDragLeave={handleDragLeave}
                    onDrop={handleDrop}
                    className={`flex-1 flex flex-col items-center justify-center text-slate-400 border-2 border-dashed rounded-2xl p-10 transition-colors cursor-pointer ${
                      isDragging
                        ? "border-blue-500 bg-blue-50/50 text-blue-500"
                        : "border-slate-200 bg-slate-50 hover:bg-slate-100 hover:border-blue-300"
                    }`}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <div className={`w-16 h-16 rounded-full shadow-sm flex items-center justify-center mb-4 transition-transform ${isDragging ? 'scale-110 bg-blue-500 text-white' : 'bg-white text-blue-500'}`}>
                      <FileUp className="w-8 h-8" />
                    </div>
                    {isDragging ? (
                      <p className="text-center font-bold text-blue-600 text-lg">
                        Thả các file vào đây để tải lên...
                      </p>
                    ) : (
                      <>
                        <p className="text-center font-semibold text-slate-600 text-lg">
                          Chưa có dữ liệu bài học
                        </p>
                        <p className="text-sm mt-2 text-center max-w-sm">
                          Nhấp vào đây hoặc kéo thả nhiều file (PDF, DOCX, XLSX, Hình ảnh) vào đây để phân tích.
                        </p>
                      </>
                    )}
                    {!isDragging && (
                      <Button
                        variant="outline"
                        className="mt-4 border-blue-200 text-blue-600 bg-white"
                        onClick={(e) => {
                          e.stopPropagation();
                          addChapter();
                        }}
                      >
                        Hoặc tự thêm thủ công
                      </Button>
                    )}
                  </div>
                ) : (
                  <div className="flex-1 overflow-y-auto max-h-[600px] pr-2 space-y-3">
                    <div className="flex items-center justify-between bg-slate-100 p-2.5 rounded-lg text-[13px] mb-2 border border-slate-200 shadow-sm">
                      <span className="font-bold text-slate-700 flex items-center gap-1.5 line-clamp-1">
                        <CheckCircle2 className="w-4 h-4 text-green-500" />
                        Đã chọn: {selectedLessonIds.size} bài học
                      </span>
                      <div className="flex gap-2 shrink-0">
                        <button
                          onClick={addChapter}
                          className="flex items-center gap-1 text-green-600 hover:text-green-700 font-bold px-2.5 py-1.5 bg-white rounded-lg border border-green-200 shadow-sm transition-all active:scale-95"
                        >
                          <Plus className="w-4 h-4" /> Chương
                        </button>
                        <button
                          onClick={() =>
                            applySmartFilter(
                              inputData.examType,
                              inputData.chapters,
                            )
                          }
                          className="flex items-center gap-1 text-blue-600 hover:text-blue-700 font-bold px-2.5 py-1.5 bg-white rounded-lg border border-blue-200 shadow-sm transition-all active:scale-95"
                        >
                          <Filter className="w-4 h-4" /> Gợi ý
                        </button>
                      </div>
                    </div>

                    {inputData.chapters.map((chap) => (
                      <div
                        key={chap.id}
                        className="border border-slate-200 rounded-xl overflow-hidden transition-all bg-white shadow-sm hover:border-blue-200"
                      >
                        <div className="flex items-center justify-between p-3 bg-slate-50/50">
                          <div className="flex-1 flex items-center gap-2">
                            <input
                              value={chap.name}
                              onChange={(e) =>
                                updateChapterName(chap.id, e.target.value)
                              }
                              className="font-bold text-sm text-slate-800 bg-transparent border-b border-transparent focus:border-blue-400 outline-none flex-1 py-1 transition-all"
                              placeholder="Tên chương..."
                            />
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              onClick={() => addLesson(chap.id)}
                              className="p-1.5 text-blue-500 hover:bg-blue-100 rounded-lg transition-colors border border-transparent hover:border-blue-200"
                              title="Thêm bài học"
                            >
                              <Plus className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => deleteChapter(chap.id)}
                              className="p-1.5 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors border border-transparent hover:border-red-100"
                              title="Xóa chương"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => toggleChapter(chap.id)}
                              className="ml-1 p-1.5 text-slate-500 hover:bg-slate-200 rounded-lg transition-colors"
                            >
                              {expandedChapterIds.has(chap.id) ? (
                                <ChevronDown className="w-4 h-4" />
                              ) : (
                                <ChevronRight className="w-4 h-4" />
                              )}
                            </button>
                          </div>
                        </div>

                        {expandedChapterIds.has(chap.id) && (
                          <div className="p-3 space-y-3 bg-white border-t border-slate-100">
                            {chap.lessons.length === 0 && (
                              <p className="text-xs text-slate-400 italic text-center py-4 bg-slate-50 rounded-lg border border-dashed border-slate-200">
                                Chưa có bài học nào. Hãy nhấn "+" để thêm mới.
                              </p>
                            )}
                            {chap.lessons.map((lesson) => (
                              <div
                                key={lesson.id}
                                className={`flex flex-col p-3 rounded-xl border transition-all ${selectedLessonIds.has(lesson.id) ? "bg-blue-50/40 border-blue-200 ring-1 ring-blue-100" : "bg-slate-50/30 border-slate-100 hover:border-slate-200"}`}
                              >
                                <div className="flex items-start gap-3">
                                  <div
                                    onClick={() => toggleLesson(lesson.id)}
                                    className={`w-6 h-6 mt-0.5 rounded-lg border-2 flex items-center justify-center cursor-pointer shrink-0 transition-all ${selectedLessonIds.has(lesson.id) ? "bg-blue-500 border-blue-500 shadow-sm" : "bg-white border-slate-200 hover:border-blue-400"}`}
                                  >
                                    {selectedLessonIds.has(lesson.id) && (
                                      <Check className="w-4 h-4 text-white stroke-[3px]" />
                                    )}
                                  </div>
                                  <div className="flex-1 min-w-0">
                                    <input
                                      value={lesson.name}
                                      onChange={(e) =>
                                        updateLesson(chap.id, lesson.id, {
                                          name: e.target.value,
                                        })
                                      }
                                      className="w-full font-bold text-slate-900 bg-transparent border-b border-transparent focus:border-blue-400 outline-none transition-all py-1 text-[15px]"
                                      placeholder="Tên bài học..."
                                    />
                                    <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-3">
                                      <div className="flex items-center gap-2">
                                        <span className="text-[11px] font-bold text-slate-400 uppercase tracking-tight">
                                          Số tiết:
                                        </span>
                                        <input
                                          type="number"
                                          value={lesson.periods}
                                          onChange={(e) =>
                                            updateLesson(chap.id, lesson.id, {
                                              periods:
                                                parseInt(e.target.value) || 0,
                                            })
                                          }
                                          className="w-12 text-sm px-2 py-1 bg-white border border-slate-200 rounded-md text-center font-bold text-slate-700 focus:ring-2 focus:ring-blue-400 outline-none transition-all shadow-sm"
                                        />
                                      </div>
                                      <div className="flex items-center gap-2">
                                        <span className="text-[11px] font-bold text-slate-400 uppercase tracking-tight">
                                          Tuần:
                                        </span>
                                        <div className="flex items-center gap-1.5">
                                          <input
                                            type="number"
                                            value={lesson.weekStart || ""}
                                            placeholder="Từ"
                                            onChange={(e) =>
                                              updateLesson(chap.id, lesson.id, {
                                                weekStart:
                                                  parseInt(e.target.value) || 0,
                                              })
                                            }
                                            className="w-11 text-sm px-2 py-1 bg-white border border-slate-200 rounded-md text-center font-semibold text-slate-700 focus:ring-2 focus:ring-blue-400 outline-none transition-all shadow-sm"
                                          />
                                          <span className="text-slate-300 font-bold">
                                            -
                                          </span>
                                          <input
                                            type="number"
                                            value={lesson.weekEnd || ""}
                                            placeholder="Đến"
                                            onChange={(e) =>
                                              updateLesson(chap.id, lesson.id, {
                                                weekEnd:
                                                  parseInt(e.target.value) || 0,
                                              })
                                            }
                                            className="w-11 text-sm px-2 py-1 bg-white border border-slate-200 rounded-md text-center font-semibold text-slate-700 focus:ring-2 focus:ring-blue-400 outline-none transition-all shadow-sm"
                                          />
                                        </div>
                                      </div>
                                      <button
                                        onClick={() =>
                                          deleteLesson(chap.id, lesson.id)
                                        }
                                        className="text-slate-400 hover:text-red-500 p-1.5 hover:bg-red-50 rounded-lg transition-all ml-auto border border-transparent hover:border-red-100"
                                        title="Xóa bài"
                                      >
                                        <Trash2 className="w-4 h-4" />
                                      </button>
                                    </div>

                                    <div className="mt-3 pt-3 border-t border-slate-100">
                                      <div className="flex items-center gap-2 mb-1.5">
                                        <Target className="w-3.5 h-3.5 text-blue-500" />
                                        <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                                          Yêu cầu cần đạt:
                                        </span>
                                      </div>
                                      <textarea
                                        placeholder="Nhập yêu cầu cần đạt (AI sẽ bám sát nội dung này để tạo câu hỏi)..."
                                        value={
                                          Object.values(lesson.objectives).join(
                                            "; ",
                                          ) || ""
                                        }
                                        onChange={(e) => {
                                          const currentLesson =
                                            chap.lessons.find(
                                              (l) => l.id === lesson.id,
                                            );
                                          updateLesson(chap.id, lesson.id, {
                                            objectives: {
                                              ...(currentLesson?.objectives ||
                                                {}),
                                              biet: e.target.value,
                                            },
                                          });
                                        }}
                                        className="w-full text-xs text-slate-600 bg-slate-50/50 border border-slate-100 focus:bg-white focus:border-blue-200 focus:ring-2 focus:ring-blue-50/50 rounded-lg p-2.5 min-h-[50px] resize-none outline-none leading-relaxed transition-all italic"
                                      />
                                    </div>
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                <div className="mt-6 pt-5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-4">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <Button
                      variant="outline"
                      onClick={() => handleDownloadExcel(SAMPLE_MATRIX_HTML, "Ma_tran_kho_khao_thi_mau")}
                      className="border-dashed border-blue-200 text-blue-600 bg-blue-50/20 hover:bg-blue-50/50 hover:border-blue-300 text-xs shadow-sm py-2"
                      icon={<Download className="w-3.5 h-3.5 text-blue-500" />}
                    >
                      Tải Ma trận mẫu
                    </Button>
                    <Button
                      variant="outline"
                      onClick={() => handleDownloadExcel(SAMPLE_SPECS_HTML, "Bang_dac_ta_kho_mau")}
                      className="border-dashed border-emerald-200 text-emerald-600 bg-emerald-50/20 hover:bg-emerald-50/50 hover:border-emerald-300 text-xs shadow-sm py-2"
                      icon={<FileText className="w-3.5 h-3.5 text-emerald-500" />}
                    >
                      Tải Bảng đặc tả mẫu
                    </Button>
                  </div>

                  <div className="flex items-center gap-4 ml-auto">
                    <input
                      type="file"
                      ref={matrixDirectUploadRef}
                      onChange={handleMatrixUpload}
                      accept="image/*,.pdf"
                      className="hidden"
                    />
                    <Button
                      variant="outline"
                      onClick={() => matrixDirectUploadRef.current?.click()}
                      className="shadow-sm hover:shadow"
                    >
                      Có sẵn Ma trận?
                    </Button>
                    <Button
                      onClick={handleGenerateStep1}
                      disabled={selectedLessonIds.size === 0}
                      isLoading={genState.isLoading}
                      icon={<ArrowRight className="w-5 h-5" />}
                      className="px-6 py-2.5 text-base shadow-md hover:shadow-lg"
                    >
                      Tạo Ma trận
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* STEP 2, 3, 4: PREVIEW & ACTIONS */}
        {currentStep !== AppStep.INPUT && (
          <div className="flex flex-col lg:flex-row gap-6 items-start w-full">
            <div className="lg:flex-1 w-full min-w-0 h-auto flex flex-col">
              <div className="bg-white rounded-t-xl border border-slate-200 border-b-0 px-3 sm:px-4 py-3 flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 min-w-0">
                  <h2 className="font-bold text-slate-800 text-base sm:text-lg flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
                    <span>
                      {currentStep === AppStep.MATRIX
                        ? "Ma trận đề thi"
                        : currentStep === AppStep.SPECS
                          ? "Bảng đặc tả"
                          : "Đề thi chi tiết"}
                    </span>
                    {currentStep === AppStep.EXAM && genState.backupExam && (
                      <span
                        className={`text-xs font-semibold whitespace-nowrap ${
                          activeExamSet === "backup"
                            ? "text-violet-700"
                            : "text-blue-700"
                        }`}
                      >
                        ·{" "}
                        {activeExamSet === "backup"
                          ? "Đề dự phòng"
                          : "Đề chính thức"}
                      </span>
                    )}
                    {isEditing && (
                      <span className="text-xs font-medium text-amber-700 whitespace-nowrap">
                        · Đang chỉnh sửa
                      </span>
                    )}
                  </h2>
                  {(currentStep === AppStep.MATRIX ||
                    currentStep === AppStep.SPECS) && (
                    <span className="hidden sm:inline-flex items-center gap-1.5 text-xs text-slate-500 border-l border-slate-200 pl-3 whitespace-nowrap">
                      <FileText className="w-3.5 h-3.5 text-slate-400" />
                      <span>Khổ giấy: A4 Ngang (Landscape)</span>
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {(currentStep === AppStep.MATRIX ||
                    currentStep === AppStep.SPECS) && (
                    <div
                      className="flex items-center bg-slate-100 border border-slate-200 rounded-lg p-0.5 mr-1 shrink-0"
                      aria-label="Điều khiển thu phóng trang"
                    >
                      <button
                        type="button"
                        onClick={handlePaperZoomOut}
                        disabled={effectivePaperZoom <= 0.25}
                        className="p-1.5 rounded-md text-slate-600 hover:bg-white hover:text-slate-900 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                        title="Thu nhỏ (-10%)"
                      >
                        <ZoomOut className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={handlePaperZoomReset100}
                        className={`px-2 py-1 rounded-md text-xs font-semibold tabular-nums transition-colors whitespace-nowrap ${
                          paperZoomMode === "manual" &&
                          Math.abs(effectivePaperZoom - 1) < 0.01
                            ? "bg-white text-blue-600 shadow-sm"
                            : "text-slate-700 hover:bg-white"
                        }`}
                        title="Đặt lại tỷ lệ 100%"
                      >
                        {Math.round(effectivePaperZoom * 100)}%
                      </button>
                      <button
                        type="button"
                        onClick={handlePaperZoomIn}
                        disabled={effectivePaperZoom >= 1.3}
                        className="p-1.5 rounded-md text-slate-600 hover:bg-white hover:text-slate-900 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                        title="Phóng to (+10%)"
                      >
                        <ZoomIn className="w-3.5 h-3.5" />
                      </button>
                      <div className="w-px h-4 bg-slate-300 mx-0.5" />
                      <button
                        type="button"
                        onClick={handlePaperZoomFit}
                        className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                          paperZoomMode === "fit"
                            ? "bg-white text-blue-600 shadow-sm"
                            : "text-slate-600 hover:bg-white hover:text-slate-900"
                        }`}
                        title="Tự động thu phóng vừa chiều rộng màn hình"
                      >
                        <Maximize2 className="w-3.5 h-3.5" />
                        <span>Vừa màn hình</span>
                      </button>
                    </div>
                  )}

                  {currentStep === AppStep.EXAM && !isEditing && (
                    <div className="hidden md:flex bg-slate-100 p-1 rounded-lg border border-slate-200 mr-2">
                      <button
                        onClick={() => setIsPreviewMobile(false)}
                        className={`p-1.5 rounded-md transition-all ${!isPreviewMobile ? "bg-white shadow-sm text-blue-600" : "text-slate-400 hover:text-slate-600"}`}
                        title="Xem trên Máy tính"
                      >
                        <Monitor className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => setIsPreviewMobile(true)}
                        className={`p-1.5 rounded-md transition-all ${isPreviewMobile ? "bg-white shadow-sm text-blue-600" : "text-slate-400 hover:text-slate-600"}`}
                        title="Xem trên Điện thoại"
                      >
                        <Smartphone className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                  {!isEditing ? (
                    <div className="flex items-center gap-2">
                      {(currentStep === AppStep.MATRIX || currentStep === AppStep.SPECS) && (
                        <Button
                          variant="outline"
                          onClick={handleRestoreColumns}
                          icon={<RefreshCw className="w-4 h-4 text-indigo-500" />}
                          className="border-indigo-200 text-indigo-700 bg-indigo-50/30 hover:bg-indigo-50 hover:border-indigo-300 shadow-sm whitespace-nowrap shrink-0"
                          title="Bảo đảm bảng hiển thị rộng rãi, không bị trình duyệt co giãn sai lệch cột"
                        >
                          Khôi phục cột
                        </Button>
                      )}
                      <Button
                        variant="secondary"
                        onClick={() =>
                          handleEdit(
                            currentStep === AppStep.MATRIX
                              ? genState.matrix
                              : currentStep === AppStep.SPECS
                                ? genState.specs
                                : activeExamSet === "backup"
                                  ? genState.backupExam || ""
                                  : genState.exam,
                            currentStep === AppStep.EXAM ? activeExamSet : undefined,
                          )
                        }
                        icon={<Pencil className="w-4 h-4" />}
                        className="whitespace-nowrap shrink-0"
                        title={
                          currentStep === AppStep.EXAM &&
                          activeResolvedExamCodes.length > 1
                            ? "Chỉnh sửa đề gốc (tự động cập nhật cho tất cả các mã đề)"
                            : undefined
                        }
                      >
                        {currentStep === AppStep.EXAM &&
                        activeResolvedExamCodes.length > 1
                          ? "Sửa đề gốc"
                          : "Chỉnh sửa"}
                      </Button>
                    </div>
                  ) : (
                    <>
                      {(currentStep === AppStep.MATRIX || currentStep === AppStep.SPECS) && (
                        <Button
                          variant="outline"
                          onClick={handleRestoreColumns}
                          icon={<RefreshCw className="w-4 h-4 text-indigo-500" />}
                          className="border-indigo-200 text-indigo-700 bg-indigo-50/30 hover:bg-indigo-50 hover:border-indigo-300 shadow-sm whitespace-nowrap shrink-0"
                          title="Chuẩn hóa lại độ rộng cột chuẩn A4 Ngang"
                        >
                          Khôi phục cột
                        </Button>
                      )}
                      {currentStep === AppStep.EXAM && (
                        <>
                          <Button
                            variant="secondary"
                            onClick={handleSaveSelectedToBank}
                            icon={<Save className="w-4 h-4" />}
                          >
                            Lưu phần chọn vào kho
                          </Button>
                          <Button
                            variant="secondary"
                            onClick={() => {
                              setSelectionContext("insert");
                              setShowQuestionBank(true);
                            }}
                            icon={<Database className="w-4 h-4" />}
                          >
                            Chèn từ kho
                          </Button>
                        </>
                      )}
                      <Button
                        variant="secondary"
                        onClick={() => setIsEditing(false)}
                        icon={<X className="w-4 h-4" />}
                        className="whitespace-nowrap shrink-0"
                      >
                        Hủy
                      </Button>
                      <Button
                        onClick={saveEdit}
                        icon={<Save className="w-4 h-4" />}
                        className="whitespace-nowrap shrink-0"
                      >
                        Lưu
                      </Button>
                    </>
                  )}
                </div>
              </div>

              {/* Multi-Code & Exam Set Preview Switcher Bar (Step 4) */}
              {currentStep === AppStep.EXAM && !isEditing && genState.exam && (
                <div className="bg-slate-50/90 border-x border-b border-slate-200 px-3 sm:px-4 py-2 flex flex-col gap-2">
                  {/* Level 1 Switcher: Đề chính thức vs Đề dự phòng (Tương đương) */}
                  {genState.backupExam && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200/80">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wide mr-1">
                          Bộ đề:
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveExamSet("official");
                            setPreviewExamViewMode("exam");
                          }}
                          className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer border flex items-center gap-1.5 ${
                            activeExamSet === "official"
                              ? "bg-blue-600 text-white border-blue-600 shadow-xs"
                              : "bg-white text-slate-700 border-slate-200 hover:bg-blue-50 hover:border-blue-300"
                          }`}
                        >
                          <FileText className="w-3.5 h-3.5 shrink-0" />
                          <span className="whitespace-nowrap">Đề chính thức</span>
                          <span
                            className={`text-[10px] px-1.5 py-0.5 rounded tabular-nums whitespace-nowrap shrink-0 ${
                              activeExamSet === "official"
                                ? "bg-blue-500 text-white"
                                : "bg-slate-100 text-slate-600"
                            }`}
                          >
                            {resolvedExamCodes.length} mã
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveExamSet("backup");
                            setPreviewExamViewMode("exam");
                          }}
                          className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer border flex items-center gap-1.5 ${
                            activeExamSet === "backup"
                              ? "bg-violet-600 text-white border-violet-600 shadow-xs"
                              : "bg-violet-50 text-violet-800 border-violet-200 hover:bg-violet-100"
                          }`}
                        >
                          <Sparkles className="w-3.5 h-3.5 shrink-0" />
                          <span className="whitespace-nowrap">Đề dự phòng</span>
                          <span
                            className={`text-[10px] px-1.5 py-0.5 rounded tabular-nums whitespace-nowrap shrink-0 ${
                              activeExamSet === "backup"
                                ? "bg-violet-500 text-white"
                                : "bg-violet-100 text-violet-700"
                            }`}
                          >
                            {resolvedBackupCodes.length} mã
                          </span>
                        </button>
                      </div>
                      <span className="text-[11px] text-slate-500 italic hidden sm:inline">
                        Dùng chung Ma trận & Bảng đặc tả đã duyệt
                      </span>
                    </div>
                  )}

                  {/* Level 2 Switcher: Mã đề 101/102... hoặc 201/202... & Bảng đáp án */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wide mr-1 flex items-center gap-1">
                        <Shuffle
                          className={`w-3.5 h-3.5 ${
                            activeExamSet === "backup"
                              ? "text-violet-600"
                              : "text-blue-600"
                          }`}
                        />
                        Xem mã đề:
                      </span>
                      {activeResolvedExamCodes.map((code, idx) => {
                        const isActive =
                          previewExamViewMode === "exam" &&
                          (activeExamVariant?.code || activeResolvedExamCodes[0]) ===
                            code;
                        return (
                          <button
                            key={`${activeExamSet}-${code}`}
                            type="button"
                            onClick={() => {
                              setPreviewExamViewMode("exam");
                              if (activeExamSet === "backup") {
                                setBackupActivePreviewCode(code);
                              } else {
                                setActivePreviewCode(code);
                              }
                            }}
                            className={`px-2.5 py-1 rounded-lg text-xs font-bold tabular-nums transition-all cursor-pointer border ${
                              isActive
                                ? activeExamSet === "backup"
                                  ? "bg-violet-600 text-white border-violet-600 shadow-xs"
                                  : "bg-blue-600 text-white border-blue-600 shadow-xs"
                                : "bg-white text-slate-700 border-slate-200 hover:bg-blue-50 hover:border-blue-300"
                            }`}
                          >
                            Mã đề {code}
                            {idx === 0 && activeResolvedExamCodes.length > 1
                              ? " (Gốc)"
                              : ""}
                          </button>
                        );
                      })}
                      {activeResolvedExamCodes.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setPreviewExamViewMode("multi-key")}
                          className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer border flex items-center gap-1 ${
                            previewExamViewMode === "multi-key"
                              ? "bg-emerald-600 text-white border-emerald-600 shadow-xs"
                              : "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100"
                          }`}
                        >
                          <ListChecks className="w-3.5 h-3.5" />
                          <span>Bảng đáp án ({activeResolvedExamCodes.length} mã)</span>
                        </button>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {previewExamViewMode === "exam" &&
                        activeExamVariant &&
                        activeExamVariant.stats.mcqCount > 0 && (
                          <span
                            className="hidden md:inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 bg-white border border-slate-200 rounded-md px-2 py-0.5 tabular-nums"
                            title="Phân bổ đáp án đúng phần Trắc nghiệm của mã đề đang xem"
                          >
                            <span>TN:</span>
                            <span>A:{activeExamVariant.stats.mcqDistribution.A}</span>
                            <span>B:{activeExamVariant.stats.mcqDistribution.B}</span>
                            <span>C:{activeExamVariant.stats.mcqDistribution.C}</span>
                            <span>D:{activeExamVariant.stats.mcqDistribution.D}</span>
                          </span>
                        )}
                      {previewExamViewMode === "exam" && (
                        <button
                          type="button"
                          onClick={() => handleToggleReviewHighlight()}
                          aria-pressed={reviewHighlightEnabled}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer border ${
                            reviewHighlightEnabled
                              ? "bg-red-50 text-red-700 border-red-300 shadow-xs hover:bg-red-100"
                              : "bg-white text-slate-600 border-slate-200 hover:bg-slate-100"
                          }`}
                          title="Bật/tắt tô màu đáp án đúng trực tiếp trên đề (TN/Đúng: Đỏ; Ghép nối: 4 màu theo cặp). File Chỉ Đề thi luôn in đen."
                        >
                          <Palette className="w-3.5 h-3.5 shrink-0" />
                          <span className="whitespace-nowrap">Tô màu đáp án</span>
                          <span
                            className={`ml-0.5 px-1.5 py-0.5 rounded text-[10px] leading-none font-bold uppercase whitespace-nowrap shrink-0 ${
                              reviewHighlightEnabled
                                ? "bg-red-600 text-white"
                                : "bg-slate-200 text-slate-600"
                            }`}
                          >
                            {reviewHighlightEnabled ? "BẬT" : "TẮT"}
                          </span>
                        </button>
                      )}
                      {activeResolvedExamCodes.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            activeExamSet === "backup"
                              ? setBackupShuffleSeed((s) => s + 1)
                              : setShuffleSeed((s) => s + 1)
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold text-blue-700 bg-white border border-blue-200 hover:bg-blue-50 transition-colors cursor-pointer"
                          title="Sinh bộ hoán vị trộn đề mới tức thì (không gọi lại AI)"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>Trộn lại</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}

              <div className="flex-1 bg-slate-100 border border-slate-200 rounded-b-xl h-auto overflow-hidden relative">
                {genState.isLoading || isGeneratingBackup ? (
                  <div className="absolute inset-0 flex items-center justify-center bg-white/80 z-10">
                    <div className="text-center">
                      <div
                        className={`w-10 h-10 border-4 border-t-transparent rounded-full animate-spin mx-auto mb-3 ${
                          isGeneratingBackup
                            ? "border-violet-600"
                            : "border-blue-500"
                        }`}
                      ></div>
                      <p
                        className={`font-medium animate-pulse ${
                          isGeneratingBackup
                            ? "text-violet-700"
                            : "text-blue-700"
                        }`}
                      >
                        {isGeneratingBackup
                          ? "Đang tạo Đề dự phòng tương đương (chống trùng lặp với Đề chính thức)..."
                          : currentStep === AppStep.INPUT
                            ? "Đang tạo Ma trận..."
                            : currentStep === AppStep.MATRIX
                              ? "Đang soạn Bảng đặc tả..."
                              : currentStep === AppStep.SPECS
                                ? "Đang soạn Đề thi..."
                                : currentStep === AppStep.EXAM
                                  ? "Đang soạn lại Đề thi..."
                                  : "Đang xử lý..."}
                      </p>
                    </div>
                  </div>
                ) : null}

                {isEditing ? (
                  <div className="w-full h-auto flex flex-col bg-slate-100">
                    <div className="bg-white border-b border-slate-200 px-4 py-2 flex items-center justify-between text-xs text-slate-500 shadow-sm z-10">
                      <div className="flex items-center gap-2">
                        {isPreviewMobile ? (
                          <Smartphone className="w-3 h-3 text-blue-600" />
                        ) : (
                          <FileText className="w-3 h-3 text-blue-600" />
                        )}
                        <span className="font-medium text-slate-700">
                          Chế độ chỉnh sửa{" "}
                          {isPreviewMobile ? "Điện thoại" : "Máy tính"} (Layout)
                        </span>
                      </div>
                      <div className="flex items-center gap-3">
                        {currentStep === AppStep.EXAM && (
                          <button
                            type="button"
                            onClick={() => handleToggleReviewHighlight()}
                            aria-pressed={reviewHighlightEnabled}
                            className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] font-semibold transition-all cursor-pointer border ${
                              reviewHighlightEnabled
                                ? "bg-red-50 text-red-700 border-red-300"
                                : "bg-white text-slate-600 border-slate-200 hover:bg-slate-100"
                            }`}
                            title="Bật/tắt tô màu đáp án đúng khi rà soát chỉnh sửa"
                          >
                            <Palette className="w-3 h-3" />
                            <span>Tô màu đáp án (Rà soát): {reviewHighlightEnabled ? "BẬT" : "TẮT"}</span>
                          </button>
                        )}
                        <div className="italic text-slate-400">
                          Nhấp trực tiếp vào văn bản để chỉnh sửa
                        </div>
                      </div>
                    </div>

                    {/* Rich Text Toolbar */}
                    <div className="bg-slate-50 border-b border-slate-200 p-1 flex flex-wrap items-center gap-1 z-10">
                      <div className="flex items-center bg-white rounded border border-slate-200 p-0.5 gap-0.5">
                        <button
                          onClick={() => execCmd("bold")}
                          className="p-1.5 hover:bg-slate-100 rounded transition-colors"
                          title="In đậm"
                        >
                          <span className="font-bold">B</span>
                        </button>
                        <button
                          onClick={() => execCmd("italic")}
                          className="p-1.5 hover:bg-slate-100 rounded transition-colors"
                          title="In nghiêng"
                        >
                          <span className="italic font-serif">I</span>
                        </button>
                        <button
                          onClick={() => execCmd("underline")}
                          className="p-1.5 hover:bg-slate-100 rounded transition-colors"
                          title="Gạch chân"
                        >
                          <span className="underline font-sans">U</span>
                        </button>
                      </div>

                      <div className="flex items-center bg-white rounded border border-slate-200 p-0.5 gap-0.5">
                        <button
                          onClick={() => execCmd("justifyLeft")}
                          className="p-1.5 hover:bg-slate-100 rounded transition-colors"
                          title="Căn trái"
                        >
                          <AlignLeft className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => execCmd("justifyCenter")}
                          className="p-1.5 hover:bg-slate-100 rounded transition-colors"
                          title="Căn giữa"
                        >
                          <AlignCenter className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => execCmd("justifyRight")}
                          className="p-1.5 hover:bg-slate-100 rounded transition-colors"
                          title="Căn phải"
                        >
                          <AlignRight className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => execCmd("justifyFull")}
                          className="p-1.5 hover:bg-slate-100 rounded transition-colors"
                          title="Căn đều"
                        >
                          <AlignJustify className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="flex items-center bg-white rounded border border-slate-200 p-0.5 gap-0.5">
                        <button
                          onClick={insertTable}
                          className="p-1.5 hover:bg-slate-100 rounded transition-colors flex items-center gap-1 text-slate-700"
                          title="Chèn bảng"
                        >
                          <Table className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => {
                            const node = window.getSelection()?.anchorNode;
                            const table = (node as any)?.closest?.("table");
                            if (table && table.rows.length > 0) {
                              const newRow = table.insertRow();
                              for (let i = 0; i < table.rows[0].cells.length; i++) {
                                const cell = newRow.insertCell();
                                cell.style.border = "1px solid black";
                                cell.style.padding = "5px";
                                cell.style.textAlign = "center";
                                cell.innerHTML = "&nbsp;";
                              }
                              setEditValue(editorRef.current?.innerHTML || "");
                            } else {
                              alert("Vui lòng đặt con trỏ vào trong bảng để thêm hàng.");
                            }
                          }}
                          className="p-1.5 hover:bg-slate-100 rounded transition-colors text-slate-600"
                          title="Thêm hàng"
                        >
                          <div className="relative">
                            <Table className="w-4 h-4" />
                            <Plus className="w-2 h-2 absolute -bottom-1 -right-1 bg-white" />
                          </div>
                        </button>
                        <button
                          onClick={() => {
                            const node = window.getSelection()?.anchorNode;
                            const table = (node as any)?.parentElement?.closest?.("table");
                            if (table && table.rows.length > 0) {
                              for (let i = 0; i < table.rows.length; i++) {
                                const row = table.rows[i];
                                const cell = row.insertCell();
                                cell.style.border = "1px solid black";
                                cell.style.padding = "5px";
                                cell.style.textAlign = "center";
                                cell.innerHTML = "&nbsp;";
                              }
                              setEditValue(editorRef.current?.innerHTML || "");
                            } else {
                              alert("Vui lòng đặt con trỏ vào trong bảng để thêm cột.");
                            }
                          }}
                          className="p-1.5 hover:bg-slate-100 rounded transition-colors text-slate-600"
                          title="Thêm cột"
                        >
                          <div className="relative">
                            <Grid3X3 className="w-4 h-4" />
                            <Plus className="w-2 h-2 absolute -bottom-1 -right-1 bg-white" />
                          </div>
                        </button>
                        <button
                          onClick={() => {
                            const node = window.getSelection()?.anchorNode;
                            const td = (node as any)?.parentElement?.closest?.("td");
                            const tr = td?.parentElement;
                            const table = tr?.parentElement?.closest?.("table");
                            if (table && tr) {
                              table.deleteRow(tr.rowIndex);
                              setEditValue(editorRef.current?.innerHTML || "");
                            } else {
                              alert("Vui lòng đặt con trỏ vào hàng cần xóa.");
                            }
                          }}
                          className="p-1.5 hover:bg-slate-100 rounded transition-colors text-red-600"
                          title="Xóa hàng"
                        >
                          <div className="relative">
                            <Table className="w-4 h-4" />
                            <Minus className="w-2 h-2 absolute -bottom-1 -right-1 bg-white" />
                          </div>
                        </button>
                        <button
                          onClick={() => {
                            const node = window.getSelection()?.anchorNode;
                            const td = (node as any)?.parentElement?.closest?.("td");
                            const table = td?.parentElement?.closest?.("table");
                            if (table && td) {
                              const cellIndex = td.cellIndex;
                              for (let i = 0; i < table.rows.length; i++) {
                                table.rows[i].deleteCell(cellIndex);
                              }
                              setEditValue(editorRef.current?.innerHTML || "");
                            } else {
                              alert("Vui lòng đặt con trỏ vào cột cần xóa.");
                            }
                          }}
                          className="p-1.5 hover:bg-slate-100 rounded transition-colors text-red-600"
                          title="Xóa cột"
                        >
                          <div className="relative">
                            <Grid3X3 className="w-4 h-4" />
                            <Minus className="w-2 h-2 absolute -bottom-1 -right-1 bg-white" />
                          </div>
                        </button>
                      </div>

                      <div className="flex items-center bg-white rounded border border-slate-200 p-0.5 gap-0.5">
                        <button
                          onClick={insertImage}
                          className="p-1.5 hover:bg-slate-100 rounded transition-colors"
                          title="Chèn ảnh"
                        >
                          <ImageIcon className="w-4 h-4" />
                        </button>
                        <button
                          onClick={insertFormula}
                          className="p-1.5 hover:bg-slate-100 rounded transition-colors"
                          title="Chèn công thức"
                        >
                          <Sigma className="w-4 h-4" />
                        </button>
                        <div className="relative group">
                          <button
                            className="p-1.5 hover:bg-slate-100 rounded transition-colors"
                            title="Màu chữ"
                          >
                            <Palette className="w-4 h-4" />
                          </button>
                          <div className="absolute top-full left-0 bg-white border border-slate-200 shadow-lg rounded p-2 hidden group-hover:grid grid-cols-4 gap-1 z-20">
                            {[
                              "#000000",
                              "#ef4444",
                              "#22c55e",
                              "#3b82f6",
                              "#f59e0b",
                              "#8b5cf6",
                              "#64748b",
                              "#ec4899",
                            ].map((c) => (
                              <button
                                key={c}
                                onClick={() => execCmd("foreColor", c)}
                                className="w-5 h-5 rounded border border-slate-200"
                                style={{ backgroundColor: c }}
                              />
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>

                    {currentStep === AppStep.MATRIX ||
                    currentStep === AppStep.SPECS ? (
                      <div
                        ref={paperViewportRef}
                        className="w-full overflow-x-auto bg-[#E2E8F0] p-2 sm:p-6 md:p-8"
                      >
                        <div
                          className="mx-auto overflow-hidden transition-[width,height] duration-150 ease-out"
                          style={{
                            width: `${Math.ceil(A4_LANDSCAPE_WIDTH_PX * effectivePaperZoom)}px`,
                            height: `${Math.ceil(paperUnscaledHeight * effectivePaperZoom)}px`,
                          }}
                        >
                          <div
                            ref={paperSurfaceRef}
                            className="bg-white border border-slate-300/80 shadow-[0_10px_30px_rgba(15,23,42,0.14),0_2px_6px_rgba(15,23,42,0.08)] box-border origin-top-left relative"
                            style={{
                              width: `${A4_LANDSCAPE_WIDTH_PX}px`,
                              minHeight: `${A4_LANDSCAPE_MIN_HEIGHT_PX}px`,
                              padding: DOCUMENT_FORMAT_SSOT.landscape.paddingCss,
                              transform: `scale(${effectivePaperZoom})`,
                              transformOrigin: "top left",
                              fontFamily: DOCUMENT_FORMAT_SSOT.typography.fontFamilyCss,
                              fontSize: DOCUMENT_FORMAT_SSOT.landscape.fontSizeCss,
                              lineHeight: DOCUMENT_FORMAT_SSOT.landscape.lineHeightCss,
                              color: DOCUMENT_FORMAT_SSOT.typography.textColorHex,
                            }}
                          >
                            <style>{`
                              .print-editor-content {
                                font-family: ${DOCUMENT_FORMAT_SSOT.typography.fontFamilyCss};
                                font-size: ${DOCUMENT_FORMAT_SSOT.landscape.fontSizeCss};
                                line-height: ${DOCUMENT_FORMAT_SSOT.landscape.lineHeightCss};
                                color: ${DOCUMENT_FORMAT_SSOT.typography.textColorHex};
                                outline: none;
                              }
                              .print-editor-content table {
                                border-collapse: collapse !important;
                                width: 100% !important;
                                table-layout: fixed !important;
                                margin-bottom: 6pt;
                                border: ${DOCUMENT_FORMAT_SSOT.landscape.borderCss} !important;
                              }
                              .print-editor-content td, .print-editor-content th {
                                border: ${DOCUMENT_FORMAT_SSOT.landscape.borderCss} !important;
                                padding: ${DOCUMENT_FORMAT_SSOT.landscape.cellPaddingCss} !important;
                                vertical-align: top;
                                text-align: justify;
                                word-break: normal !important;
                                overflow-wrap: break-word !important;
                                font-size: ${DOCUMENT_FORMAT_SSOT.landscape.fontSizeCss} !important;
                                line-height: ${DOCUMENT_FORMAT_SSOT.landscape.lineHeightCss} !important;
                              }
                              .print-editor-content [data-nowrap="true"],
                              .print-editor-content table thead tr:nth-child(3) th,
                              .print-editor-content table thead tr:first-child th:first-child {
                                white-space: nowrap !important;
                                word-break: normal !important;
                                overflow-wrap: normal !important;
                                font-size: ${DOCUMENT_FORMAT_SSOT.landscape.fontSizeCss} !important;
                                line-height: ${DOCUMENT_FORMAT_SSOT.landscape.lineHeightCss} !important;
                                padding: 2pt 1.5pt !important;
                                text-align: center !important;
                                vertical-align: middle !important;
                              }
                              .print-editor-content table thead tr,
                              .print-editor-content table tr:first-child {
                                text-align: center !important;
                              }
                              .print-editor-content table thead th,
                              .print-editor-content table thead td,
                              .print-editor-content table tr:first-child th,
                              .print-editor-content table tr:first-child td {
                                text-align: center !important;
                                vertical-align: middle !important;
                              }
                              .print-editor-content h1, .print-editor-content h2, .print-editor-content h3, .print-editor-content h4 {
                                text-align: center !important;
                                margin: 6pt 0 4pt 0;
                                font-weight: bold !important;
                                text-transform: uppercase;
                                line-height: ${DOCUMENT_FORMAT_SSOT.landscape.lineHeightCss} !important;
                              }
                              .print-editor-content p { margin-top: 0; margin-bottom: 0; text-align: justify; line-height: ${DOCUMENT_FORMAT_SSOT.landscape.lineHeightCss}; }
                            `}</style>
                            <div
                              ref={editorRef}
                              className="print-editor-content matrix-specs-editor"
                              contentEditable={true}
                              suppressContentEditableWarning={true}
                              dangerouslySetInnerHTML={{ __html: editValue }}
                            />
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="w-full overflow-x-auto bg-[#E2E8F0] p-2 sm:p-6 md:p-8 h-auto">
                        <div
                          className={`mx-auto bg-white border border-slate-300/80 shadow-[0_10px_30px_rgba(15,23,42,0.14),0_2px_6px_rgba(15,23,42,0.08)] box-border ${isPreviewMobile ? "w-full max-w-[375px] h-[667px] rounded-[2rem] border-[10px] border-slate-900 overflow-y-auto" : "exam-paper-sheet"} relative`}
                          style={
                            !isPreviewMobile
                              ? ({
                                  "--paper-pt": `${visualConfig.margins.top}cm`,
                                  "--paper-pb": `${visualConfig.margins.bottom}cm`,
                                  "--paper-pl": `${visualConfig.margins.left}cm`,
                                  "--paper-pr": `${visualConfig.margins.right}cm`,
                                  fontFamily: visualConfig.fontFamily,
                                  fontSize: visualConfig.fontSize,
                                  lineHeight: visualConfig.lineHeight,
                                  color: visualConfig.primaryColor,
                                } as React.CSSProperties)
                              : { padding: "1.25rem" }
                          }
                        >
                          <style>{`
                                                .print-editor-content {
                                                    font-family: ${visualConfig.fontFamily};
                                                    font-size: ${visualConfig.fontSize};
                                                    line-height: ${visualConfig.lineHeight};
                                                    color: ${visualConfig.primaryColor};
                                                    outline: none;
                                                }
                                                .print-editor-content table { 
                                                    border-collapse: collapse !important; 
                                                    width: 100%; 
                                                    margin-bottom: 6pt; 
                                                    border: ${DOCUMENT_FORMAT_SSOT.portrait.borderCss} !important;
                                                }
                                                .print-editor-content td, .print-editor-content th { 
                                                    border: ${DOCUMENT_FORMAT_SSOT.portrait.borderCss} !important; 
                                                    padding: 3pt 5pt; 
                                                    vertical-align: top; 
                                                    text-align: justify;
                                                    line-height: ${visualConfig.lineHeight};
                                                }
                                                .print-editor-content table thead tr,
                                                .print-editor-content table tr:first-child {
                                                    text-align: center !important;
                                                }
                                                .print-editor-content table thead th,
                                                .print-editor-content table thead td,
                                                .print-editor-content table tr:first-child th,
                                                .print-editor-content table tr:first-child td {
                                                    text-align: center !important;
                                                    vertical-align: middle !important;
                                                }
                                                .print-editor-content .exam-header-block,
                                                .print-editor-content .exam-header-block p,
                                                .print-editor-content .exam-header-block td,
                                                .print-editor-content .exam-header-block th {
                                                    text-align: center !important;
                                                }
                                                .print-editor-content .header-table td:not(.omr-exam-code-cell),
                                                .print-editor-content .omr-header-table td,
                                                .print-editor-content .omr-candidate-table td:not(.omr-exam-code-cell) {
                                                    border: none !important;
                                                }
                                                .print-editor-content .omr-header-table td {
                                                    text-align: center !important;
                                                }
                                                .print-editor-content .omr-candidate-table td:first-child {
                                                    text-align: left !important;
                                                }
                                                .print-editor-content td.omr-exam-code-cell {
                                                    border: 1.5px solid #000 !important;
                                                    text-align: center !important;
                                                    vertical-align: middle !important;
                                                    padding: 4px 10px !important;
                                                    font-weight: bold !important;
                                                    white-space: nowrap !important;
                                                }
                                                .print-editor-content table.student-answer-grid {
                                                    table-layout: fixed !important;
                                                    width: 100% !important;
                                                }
                                                .print-editor-content table.student-answer-grid th,
                                                .print-editor-content table.student-answer-grid td {
                                                    text-align: center !important;
                                                    vertical-align: middle !important;
                                                    padding: 4px 2px !important;
                                                    white-space: nowrap !important;
                                                }
                                                .print-editor-content table.student-answer-grid th:first-child,
                                                .print-editor-content table.student-answer-grid td:first-child {
                                                    width: ${DOCUMENT_FORMAT_SSOT.examFormats.directAnswerGrid.labelColWidthPct}% !important;
                                                    min-width: ${DOCUMENT_FORMAT_SSOT.examFormats.directAnswerGrid.labelColMinWidthPx}px !important;
                                                    font-weight: bold !important;
                                                }
                                                .print-editor-content table.omr-matching-table {
                                                    table-layout: fixed !important;
                                                }
                                                .print-editor-content table.omr-matching-table td {
                                                    width: ${DOCUMENT_FORMAT_SSOT.examFormats.omr.matchingColWidthPct}% !important;
                                                    text-align: left !important;
                                                }
                                                .print-editor-content .omr-tf-item {
                                                    margin: 0 0 0 ${DOCUMENT_FORMAT_SSOT.examFormats.omr.tfIndentPx}px !important;
                                                    text-align: left !important;
                                                    line-height: ${visualConfig.lineHeight} !important;
                                                }
                                                .print-editor-content h1, .print-editor-content h2, .print-editor-content h3, .print-editor-content h4 { 
                                                    text-align: center !important; 
                                                    margin: 6pt 0 4pt 0; 
                                                    font-weight: bold !important; 
                                                    text-transform: uppercase;
                                                    line-height: ${visualConfig.lineHeight};
                                                }
                                                .print-editor-content img { max-width: 100%; height: auto; }
                                                .print-editor-content ul, .print-editor-content ol { padding-left: 20px; }
                                                .print-editor-content p { margin-top: 0; margin-bottom: 0; text-align: justify; line-height: ${visualConfig.lineHeight}; }

                                                /* SCRATCH BLOCKS CSS */
                                                .scratch-block { display: inline-flex; align-items: center; padding: 6px 10px; margin: 2px; border-radius: 5px; color: white; font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif; font-size: 13px; font-weight: bold; box-shadow: 0 1px 3px rgba(0,0,0,0.2); border: 1px solid rgba(0,0,0,0.1); white-space: nowrap; vertical-align: middle; }
                                                .scratch-bg-motion { background-color: #4C97FF; border-color: #3373CC; }
                                                .scratch-bg-looks { background-color: #9966FF; border-color: #774DCB; }
                                                .scratch-bg-sound { background-color: #CF63CF; border-color: #BD43BD; }
                                                .scratch-bg-events { background-color: #FFBF00; border-color: #CC9900; }
                                                .scratch-bg-control { background-color: #FFAB19; border-color: #CF8B17; }
                                                .scratch-bg-sensing { background-color: #5CB1D6; border-color: #2E8EB8; }
                                                .scratch-bg-operators { background-color: #59C059; border-color: #389438; }
                                                .scratch-bg-variables { background-color: #FF8C1A; border-color: #DB6E00; }
                                                .scratch-bg-myblocks { background-color: #FF6680; border-color: #D94D63; }
                                                .scratch-input { background-color: white; color: black; border-radius: 10px; padding: 2px 8px; margin: 0 4px; font-weight: normal; box-shadow: inset 0 1px 2px rgba(0,0,0,0.1); }
                                                .scratch-dropdown { background-color: rgba(0,0,0,0.1); color: white; border-radius: 10px; padding: 2px 8px; margin: 0 4px; display: inline-flex; align-items: center; }
                                                .scratch-dropdown::after { content: '▼'; font-size: 8px; margin-left: 4px; }
                                                .scratch-c-wrap { display: flex; flex-direction: column; margin: 2px 0; }
                                                .scratch-c-top { border-top-left-radius: 5px; border-top-right-radius: 5px; border-bottom-right-radius: 5px; border-bottom-left-radius: 0; padding: 6px 10px; color: white; font-weight: bold; display: inline-flex; align-items: center; }
                                                .scratch-c-mouth { border-left: 12px solid; padding-left: 8px; min-height: 20px; display: flex; flex-direction: column; }
                                                .scratch-c-bottom { height: 12px; border-left: 12px solid; border-bottom-left-radius: 5px; border-bottom-right-radius: 5px; opacity: 0.9; }
                                            `}</style>
                          <div
                            ref={editorRef}
                            className="print-editor-content"
                            contentEditable={true}
                            suppressContentEditableWarning={true}
                            dangerouslySetInnerHTML={{ __html: editValue }}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div
                    className={`w-full h-auto flex flex-col ${isPreviewMobile ? "items-center justify-center p-2 sm:p-8 bg-slate-200/50" : ""}`}
                  >
                    {isPreviewMobile ? (
                      <div className="w-full max-w-[375px] h-[667px] bg-slate-900 rounded-[2.5rem] sm:rounded-[3rem] p-2.5 sm:p-3 border-[8px] sm:border-[12px] border-slate-950 shadow-2xl relative flex flex-col focus:outline-none">
                        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-32 h-6 bg-slate-950 rounded-b-xl z-20"></div>
                        <div className="w-full h-full bg-white rounded-[2rem] overflow-y-auto p-4 sm:p-5 pb-10 custom-mobile-preview">
                          <MarkdownView
                            content={
                              displayedExamHtml ||
                              (activeExamSet === "backup"
                                ? genState.backupExam || ""
                                : genState.exam)
                            }
                            config={visualConfig}
                            examMeta={{
                              grade: inputData.grade,
                              examType: inputData.examType,
                            }}
                          />
                        </div>
                        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 w-10 h-10 rounded-full border-2 border-slate-800 flex items-center justify-center">
                          <div className="w-1.5 h-1.5 bg-slate-800 rounded-full"></div>
                        </div>
                      </div>
                    ) : currentStep === AppStep.MATRIX ||
                      currentStep === AppStep.SPECS ? (
                      <div
                        ref={paperViewportRef}
                        className="w-full overflow-x-auto bg-[#E2E8F0] p-2 sm:p-6 md:p-8"
                      >
                        <div
                          className="mx-auto overflow-hidden transition-[width,height] duration-150 ease-out"
                          style={{
                            width: `${Math.ceil(A4_LANDSCAPE_WIDTH_PX * effectivePaperZoom)}px`,
                            height: `${Math.ceil(paperUnscaledHeight * effectivePaperZoom)}px`,
                          }}
                        >
                          <div
                            ref={paperSurfaceRef}
                            className="bg-white border border-slate-300/80 shadow-[0_10px_30px_rgba(15,23,42,0.14),0_2px_6px_rgba(15,23,42,0.08)] box-border origin-top-left"
                            style={{
                              width: `${A4_LANDSCAPE_WIDTH_PX}px`,
                              minHeight: `${A4_LANDSCAPE_MIN_HEIGHT_PX}px`,
                              padding: DOCUMENT_FORMAT_SSOT.landscape.paddingCss,
                              transform: `scale(${effectivePaperZoom})`,
                              transformOrigin: "top left",
                            }}
                          >
                            <MarkdownView
                              content={
                                currentStep === AppStep.MATRIX
                                  ? genState.matrix
                                  : genState.specs
                              }
                              config={visualConfig}
                              isMatrixOrSpecs={true}
                              embeddedInPaper={true}
                            />
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="w-full overflow-x-auto bg-[#E2E8F0] p-2 sm:p-6 md:p-8">
                        <div
                          className="mx-auto exam-paper-sheet bg-white border border-slate-300/80 shadow-[0_10px_30px_rgba(15,23,42,0.14),0_2px_6px_rgba(15,23,42,0.08)] box-border"
                          style={
                            {
                              "--paper-pt": `${visualConfig.margins.top}cm`,
                              "--paper-pb": `${visualConfig.margins.bottom}cm`,
                              "--paper-pl": `${visualConfig.margins.left}cm`,
                              "--paper-pr": `${visualConfig.margins.right}cm`,
                            } as React.CSSProperties
                          }
                        >
                          <MarkdownView
                            content={
                              displayedExamHtml ||
                              (activeExamSet === "backup"
                                ? genState.backupExam || ""
                                : genState.exam)
                            }
                            config={visualConfig}
                            isMatrixOrSpecs={false}
                            embeddedInPaper={true}
                            examMeta={{
                              grade: inputData.grade,
                              examType: inputData.examType,
                            }}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Right Column: Actions (Responsive Fixed-Floor Sidebar) */}
            <div className="lg:w-[275px] xl:w-[295px] w-full flex-shrink-0 flex flex-col gap-4 h-auto">
              <div className="bg-white p-4 sm:p-5 rounded-xl shadow-sm border border-slate-200 h-auto flex flex-col">
                <h3 className="font-bold text-slate-800 mb-4 text-sm shrink-0">Thao tác</h3>
                <div className="flex-1 flex flex-col gap-[12px]">
                  {currentStep === AppStep.MATRIX && (
                    <div className="flex flex-col gap-[12px]">
                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                        Tiếp tục quy trình
                      </p>
                      <Button
                        className="w-full bg-blue-600 hover:bg-blue-700 shadow-sm"
                        onClick={handleGenerateStep2}
                        isLoading={genState.isLoading}
                        icon={<ArrowRight className="w-4 h-4" />}
                      >
                        Tạo Bảng đặc tả
                      </Button>

                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest pt-2 border-t border-slate-100">
                        Xuất dữ liệu & Upload
                      </p>
                      <Button
                        variant="outline"
                        className="w-full text-blue-600 border-blue-200 hover:bg-blue-50"
                        onClick={() =>
                          handleExportWord(
                            getLiveStepContent(AppStep.MATRIX),
                            "01_Ma_tran",
                            "full",
                          )
                        }
                        icon={<FileText className="w-4 h-4" />}
                      >
                        Xuất Word Ma trận (.docx)
                      </Button>
                      <Button
                        variant="outline"
                        className="w-full text-blue-600 border-blue-200 hover:bg-blue-50"
                        onClick={() =>
                          handleDownloadExcel(
                            getLiveStepContent(AppStep.MATRIX),
                            "01_Ma_tran",
                          )
                        }
                        icon={<FileSpreadsheet className="w-4 h-4" />}
                      >
                        Xuất Excel Ma trận
                      </Button>
                      <input
                        type="file"
                        ref={matrixUploadRef}
                        onChange={handleMatrixUpload}
                        className="hidden"
                        accept="image/*,.pdf"
                      />
                      <Button
                        variant="secondary"
                        className="w-full bg-slate-50 text-slate-600 border-slate-200"
                        onClick={() => matrixUploadRef.current?.click()}
                        icon={<FileText className="w-4 h-4" />}
                      >
                        Upload Ma trận khác
                      </Button>

                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest pt-2 border-t border-slate-100">
                        Hành động khác
                      </p>
                      <Button
                        variant="secondary"
                        className="w-full bg-white border-slate-200 text-slate-500 hover:bg-slate-50"
                        onClick={handleGenerateStep1}
                        isLoading={genState.isLoading}
                        icon={<RotateCcw className="w-4 h-4" />}
                      >
                        Tạo lại Ma trận (Xóa hết)
                      </Button>
                    </div>
                  )}

                  {currentStep === AppStep.SPECS && (
                    <div className="flex flex-col gap-[12px]">
                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                        Tiếp tục quy trình
                      </p>
                      
                      <div className="bg-slate-50 border border-slate-100 p-3 rounded-xl space-y-1.5 shadow-sm">
                        <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                          Chế độ AI biên soạn đề (Bước 4)
                        </label>
                        <select
                          value={normalizeAIMode(aiModel)}
                          onChange={(e) => setAiModel(e.target.value)}
                          className="w-full text-xs bg-white border border-slate-200 rounded px-2.5 py-1.5 font-medium text-slate-700 cursor-pointer outline-none focus:ring-1 focus:ring-blue-500 focus:border-blue-500 transition-all"
                        >
                          {AI_MODE_OPTIONS.map((opt) => (
                            <option key={opt.id} value={opt.id}>
                              {opt.shortLabel}
                            </option>
                          ))}
                        </select>
                      </div>

                      <Button
                        className="w-full bg-blue-600 hover:bg-blue-700 shadow-sm"
                        onClick={handleGenerateStep3}
                        isLoading={genState.isLoading}
                        icon={<ArrowRight className="w-4 h-4" />}
                      >
                        Soạn Đề thi
                      </Button>

                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest pt-2 border-t border-slate-100">
                        Xuất dữ liệu
                      </p>
                      <Button
                        variant="outline"
                        className="w-full text-blue-600 border-blue-200 hover:bg-blue-50"
                        onClick={() =>
                          handleExportWord(
                            getLiveStepContent(AppStep.SPECS),
                            "02_Bang_dac_ta",
                            "full",
                          )
                        }
                        icon={<FileText className="w-4 h-4" />}
                      >
                        Xuất Word Đặc tả (.docx)
                      </Button>
                      <Button
                        variant="outline"
                        className="w-full text-blue-600 border-blue-200 hover:bg-blue-50"
                        onClick={() =>
                          handleDownloadExcel(
                            getLiveStepContent(AppStep.SPECS),
                            "02_Bang_dac_ta",
                          )
                        }
                        icon={<FileSpreadsheet className="w-4 h-4" />}
                      >
                        Xuất Excel Đặc tả
                      </Button>

                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest pt-2 border-t border-slate-100">
                        Hành động khác
                      </p>
                      <Button
                        variant="secondary"
                        className="w-full bg-white border-slate-200 text-slate-500 hover:bg-slate-50"
                        onClick={handleGenerateStep2}
                        isLoading={genState.isLoading}
                        icon={<RotateCcw className="w-4 h-4" />}
                      >
                        Tạo lại Đặc tả
                      </Button>
                    </div>
                  )}

                  {currentStep === AppStep.EXAM && (
                    <div className="flex flex-col gap-[12px]">
                      {/* Section 1: Ghi chú điều chỉnh */}
                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                        Ghi chú điều chỉnh (AI bám sát)
                      </p>
                      <textarea
                        className="w-full bg-white border border-slate-200 rounded-lg p-3 text-xs text-slate-700 focus:ring-2 focus:ring-blue-500 outline-none min-h-[80px] shadow-sm resize-none"
                        placeholder="Ví dụ: Chuyển 2 câu trắc nghiệm thành tự luận..."
                        value={inputData.additionalNotes}
                        onChange={(e) =>
                          setInputData((prev) => ({
                            ...prev,
                            additionalNotes: e.target.value,
                          }))
                        }
                      />

                      <div className="bg-slate-50 border border-slate-100 p-3 rounded-xl space-y-1.5 shadow-sm">
                        <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                          Chế độ AI tạo lại
                        </label>
                        <select
                          value={normalizeAIMode(aiModel)}
                          onChange={(e) => setAiModel(e.target.value)}
                          className="w-full text-xs bg-white border border-slate-200 rounded px-2.5 py-1.5 font-medium text-slate-700 cursor-pointer outline-none focus:ring-1 focus:ring-blue-500 focus:border-blue-500 transition-all"
                        >
                          {AI_MODE_OPTIONS.map((opt) => (
                            <option key={opt.id} value={opt.id}>
                              {opt.shortLabel}
                            </option>
                          ))}
                        </select>
                      </div>

                      <Button
                        variant="secondary"
                        className="w-full bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                        onClick={handleGenerateStep3}
                        isLoading={genState.isLoading}
                        disabled={isGeneratingBackup}
                        icon={<RotateCcw className="w-4 h-4" />}
                      >
                        Tạo lại Đề thi
                      </Button>

                      <Button
                        variant="outline"
                        className="w-full bg-gradient-to-r from-violet-50 to-indigo-50 text-violet-700 border-violet-300 hover:from-violet-100 hover:to-indigo-100 hover:border-violet-400 shadow-sm font-semibold"
                        onClick={handleGenerateBackupExam}
                        isLoading={isGeneratingBackup}
                        disabled={!genState.exam || genState.isLoading}
                        icon={<Copy className="w-4 h-4 text-violet-600" />}
                        title="Tái sử dụng 100% Ma trận & Bảng đặc tả hiện tại để sinh thêm một bộ Đề dự phòng tương đương hoàn toàn mới, không trùng câu hỏi với Đề chính thức"
                      >
                        {genState.backupExam
                          ? "Tạo lại Đề dự phòng"
                          : "Tạo đề tương tự (Đề dự phòng)"}
                      </Button>

                      {/* Section 2: Lưu trữ & Chia sẻ */}
                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest pt-2 border-t border-slate-100">
                        Lưu trữ & Chia sẻ
                      </p>
                      <Button
                        className="w-full bg-blue-600 hover:bg-blue-700 shadow-sm"
                        onClick={handleSaveExam}
                        disabled={!genState.exam}
                        icon={<Save className="w-4 h-4" />}
                      >
                        Lưu vào kho cá nhân
                      </Button>
                      <Button
                        className="w-full bg-slate-800 hover:bg-slate-900 shadow-sm"
                        onClick={handleDownloadAll}
                        isLoading={genState.isLoading}
                        disabled={isGeneratingBackup}
                        icon={<Archive className="w-4 h-4" />}
                      >
                        Tải toàn bộ (Zip)
                      </Button>

                      {/* Section 3: Mẫu đề, Trộn mã đề & Xuất Word */}
                      <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                          Mẫu đề & Trộn nhiều mã đề
                        </p>
                        {genState.backupExam && (
                          <span
                            className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                              activeExamSet === "backup"
                                ? "bg-violet-100 text-violet-700"
                                : "bg-blue-100 text-blue-700"
                            }`}
                          >
                            {activeExamSet === "backup"
                              ? "Đề dự phòng"
                              : "Đề chính thức"}
                          </span>
                        )}
                      </div>
                      <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 space-y-2.5">
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setInputData((prev) => ({
                                ...prev,
                                examFormat: "direct",
                              }))
                            }
                            className={`px-2 py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                              (inputData.examFormat || "direct") === "direct"
                                ? "bg-blue-600 text-white shadow-sm"
                                : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-100"
                            }`}
                          >
                            Mẫu 1: Trực tiếp
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setInputData((prev) => ({
                                ...prev,
                                examFormat: "omr-sheet",
                              }))
                            }
                            className={`px-2 py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                              inputData.examFormat === "omr-sheet"
                                ? "bg-blue-600 text-white shadow-sm"
                                : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-100"
                            }`}
                          >
                            Mẫu 2: Phiếu tô
                          </button>
                        </div>

                        {/* Số lượng mã đề (1-8) */}
                        <div className="pt-2 border-t border-slate-200/70 space-y-1.5">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-bold text-slate-600">
                              Số lượng mã đề:
                            </span>
                            <span
                              className={`text-[11px] font-bold tabular-nums ${
                                activeExamSet === "backup"
                                  ? "text-violet-600"
                                  : "text-blue-600"
                              }`}
                            >
                              {activeResolvedExamCodes.length} mã
                            </span>
                          </div>
                          <div className="grid grid-cols-8 gap-1">
                            {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => {
                              const active = activeResolvedExamCodes.length === n;
                              return (
                                <button
                                  key={n}
                                  type="button"
                                  onClick={() => {
                                    if (activeExamSet === "backup") {
                                      const nextCodes = generateExamCodeList(
                                        n,
                                        resolvedBackupCodes[0] || "201",
                                      );
                                      setBackupExamCodes(nextCodes);
                                      setBackupCodesDraft(nextCodes.join(", "));
                                    } else {
                                      const nextCodes = generateExamCodeList(
                                        n,
                                        resolvedExamCodes[0] || inputData.examCode || "101",
                                      );
                                      setInputData((prev) => ({
                                        ...prev,
                                        examCodeCount: n,
                                        examCode: nextCodes[0],
                                        examCodes: nextCodes,
                                      }));
                                    }
                                  }}
                                  className={`py-1 rounded-md text-[11px] font-bold tabular-nums transition-all cursor-pointer border ${
                                    active
                                      ? activeExamSet === "backup"
                                        ? "bg-violet-600 text-white border-violet-600"
                                        : "bg-blue-600 text-white border-blue-600"
                                      : "bg-white text-slate-700 border-slate-200 hover:bg-blue-50"
                                  }`}
                                >
                                  {n}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* Danh sách mã đề tùy chỉnh */}
                        <div className="pt-1.5 border-t border-slate-200/70 space-y-1">
                          <span className="block text-[11px] font-semibold text-slate-600">
                            {activeResolvedExamCodes.length > 1
                              ? "Danh sách mã đề (sửa tự do):"
                              : "Mã đề thi:"}
                          </span>
                          <input
                            type="text"
                            value={currentCodesDraft}
                            onChange={(e) =>
                              activeExamSet === "backup"
                                ? setBackupCodesDraft(e.target.value)
                                : setStep4CodesDraft(e.target.value)
                            }
                            onBlur={() => {
                              if (activeExamSet === "backup") {
                                const parsed = parseExamCodeInput(
                                  backupCodesDraft,
                                  resolvedBackupCodes.length,
                                  resolvedBackupCodes[0] || "201",
                                );
                                setBackupExamCodes(parsed);
                                setBackupCodesDraft(parsed.join(", "));
                              } else {
                                const parsed = parseExamCodeInput(
                                  step4CodesDraft,
                                  resolvedExamCodes.length,
                                  inputData.examCode || "101",
                                );
                                setInputData((prev) => ({
                                  ...prev,
                                  examCodeCount: parsed.length,
                                  examCode: parsed[0] || "101",
                                  examCodes: parsed,
                                }));
                                setStep4CodesDraft(parsed.join(", "));
                              }
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                (e.target as HTMLInputElement).blur();
                              }
                            }}
                            placeholder={
                              activeExamSet === "backup"
                                ? "201, 202, 203, 204"
                                : "101, 102, 103, 104"
                            }
                            className="w-full border border-slate-300 rounded-md px-2 py-1 text-xs font-bold text-slate-800 bg-white focus:ring-1 focus:ring-blue-500 outline-none tabular-nums"
                          />
                        </div>

                        {/* Tùy chọn hiển thị & trộn */}
                        <div className="pt-1.5 border-t border-slate-200/70 space-y-1.5">
                          <label className="flex items-center gap-2 text-[11px] font-medium text-slate-700 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={inputData.hideLevelTagsOnExam !== false}
                              onChange={(e) =>
                                setInputData((prev) => ({
                                  ...prev,
                                  hideLevelTagsOnExam: e.target.checked,
                                }))
                              }
                              className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                            />
                            <EyeOff className="w-3 h-3 text-slate-500 shrink-0" />
                            <span>Ẩn nhãn (NB/TH/VD) trên đề in</span>
                          </label>
                          <label
                            className="flex items-start gap-2 text-[11px] font-medium text-slate-700 cursor-pointer select-none"
                            title="Tô màu đỏ đáp án đúng (TN, Đúng/Sai) và 4 màu theo cặp (Ghép nối: Đỏ, Xanh dương, Xanh lá, Vàng đậm) trên giao diện rà soát và file Word Đề & Đáp án. File Chỉ Đề thi luôn in đen."
                          >
                            <input
                              type="checkbox"
                              checked={reviewHighlightEnabled}
                              onChange={(e) =>
                                handleToggleReviewHighlight(e.target.checked)
                              }
                              className="mt-0.5 rounded border-slate-300 text-red-600 focus:ring-red-500"
                            />
                            <Palette className="w-3 h-3 mt-0.5 text-red-600 shrink-0" />
                            <span>
                              Tô màu đáp án (Rà soát)
                              <span className="block text-[10px] font-normal text-slate-500">
                                TN/Đúng: Đỏ • Ghép nối: Đỏ/Xanh/Lá/Vàng
                              </span>
                            </span>
                          </label>
                          {activeResolvedExamCodes.length > 1 && (
                            <label className="flex items-center gap-2 text-[11px] font-medium text-slate-700 cursor-pointer select-none">
                              <input
                                type="checkbox"
                                checked={Boolean(inputData.shuffleMcqByLevel)}
                                onChange={(e) =>
                                  setInputData((prev) => ({
                                    ...prev,
                                    shuffleMcqByLevel: e.target.checked,
                                  }))
                                }
                                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                              />
                              <Shuffle className="w-3 h-3 text-slate-500 shrink-0" />
                              <span>Giữ nhóm NB → TH → VD (TN)</span>
                            </label>
                          )}
                        </div>
                      </div>

                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest pt-1">
                        Xuất file Word & Excel
                        {genState.backupExam
                          ? activeExamSet === "backup"
                            ? " (Đề dự phòng)"
                            : " (Đề chính thức)"
                          : ""}
                      </p>
                      <Button
                        variant="outline"
                        className="w-full px-3 py-2.5 text-sm text-blue-600 border-blue-200 hover:bg-blue-50"
                        onClick={() => {
                          const code =
                            activeExamVariant?.code ||
                            activeResolvedExamCodes[0] ||
                            (activeExamSet === "backup" ? "201" : "101");
                          const prefix =
                            activeExamSet === "backup"
                              ? "03_De_du_phong"
                              : genState.backupExam
                                ? "03_De_chinh_thuc"
                                : "03_De_thi";
                          handleExportWord(
                            activeExamVariant?.fullHtml ||
                              (activeExamSet === "backup"
                                ? genState.backupExam || ""
                                : genState.exam) ||
                              editValue,
                            `${prefix}_Ma_${code}`,
                            "exam",
                            { examCode: code },
                          );
                        }}
                        icon={<FileSignature className="w-4 h-4 shrink-0" />}
                      >
                        Chỉ Đề thi (Mã{" "}
                        {activeExamVariant?.code ||
                          activeResolvedExamCodes[0] ||
                          (activeExamSet === "backup" ? "201" : "101")}
                        )
                      </Button>
                      <Button
                        variant="outline"
                        className="w-full px-3 py-2.5 text-sm text-blue-600 border-blue-200 hover:bg-blue-50"
                        onClick={() => {
                          const code =
                            activeExamVariant?.code ||
                            activeResolvedExamCodes[0] ||
                            (activeExamSet === "backup" ? "201" : "101");
                          const prefix =
                            activeExamSet === "backup"
                              ? "05_De_du_phong_va_Dap_an"
                              : genState.backupExam
                                ? "05_De_chinh_thuc_va_Dap_an"
                                : "05_De_thi_va_Dap_an";
                          handleExportWord(
                            activeExamVariant?.fullHtml ||
                              (activeExamSet === "backup"
                                ? genState.backupExam || ""
                                : genState.exam) ||
                              editValue,
                            `${prefix}_Ma_${code}`,
                            "full",
                            { examCode: code },
                          );
                        }}
                        icon={<FileText className="w-4 h-4 shrink-0" />}
                      >
                        Đề & Đáp án (Mã{" "}
                        {activeExamVariant?.code ||
                          activeResolvedExamCodes[0] ||
                          (activeExamSet === "backup" ? "201" : "101")}
                        )
                      </Button>
                      {activeResolvedExamCodes.length > 1 ? (
                        <>
                          <Button
                            variant="outline"
                            className="w-full px-3 py-2.5 text-sm text-emerald-700 border-emerald-200 hover:bg-emerald-50"
                            onClick={() =>
                              handleExportWord(
                                multiCodeAnswerKeyHtml,
                                genState.backupExam
                                  ? activeExamSet === "backup"
                                    ? "04_Bang_Dap_An_De_du_phong"
                                    : "04_Bang_Dap_An_De_chinh_thuc"
                                  : "04_Bang_Dap_An_Cac_Ma_De",
                                "full",
                                { skipFormatTransform: true },
                              )
                            }
                            icon={<ListChecks className="w-4 h-4 shrink-0" />}
                          >
                            Bảng Đáp án {activeResolvedExamCodes.length} mã (.docx)
                          </Button>
                          <Button
                            variant="outline"
                            className="w-full px-3 py-2.5 text-sm text-emerald-700 border-emerald-200 hover:bg-emerald-50"
                            onClick={handleDownloadMultiCodeAnswerKeyExcel}
                            icon={<FileSpreadsheet className="w-4 h-4 shrink-0" />}
                          >
                            Bảng Đáp án OMR (.xlsx)
                          </Button>
                        </>
                      ) : (
                        <Button
                          variant="outline"
                          className="w-full px-3 py-2.5 text-sm text-blue-600 border-blue-200 hover:bg-blue-50"
                          onClick={() => {
                            const code =
                              activeExamVariant?.code ||
                              activeResolvedExamCodes[0] ||
                              (activeExamSet === "backup" ? "201" : "101");
                            const keyName =
                              activeExamSet === "backup"
                                ? `04_Huong_dan_cham_De_du_phong_Ma_${code}`
                                : genState.backupExam
                                  ? `04_Huong_dan_cham_De_chinh_thuc_Ma_${code}`
                                  : `04_Huong_dan_cham_Ma_${code}`;
                            handleExportWord(
                              activeExamVariant?.fullHtml ||
                                (activeExamSet === "backup"
                                  ? genState.backupExam || ""
                                  : genState.exam) ||
                                editValue,
                              keyName,
                              "key",
                              { examCode: code },
                            );
                          }}
                          icon={<Split className="w-4 h-4 shrink-0" />}
                        >
                          Chỉ Đáp án
                        </Button>
                      )}

                      {/* Section 4: In ấn & Dữ liệu khác */}
                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest pt-2 border-t border-slate-100">
                        In ấn & Dữ liệu khác
                      </p>
                      <Button
                        variant="secondary"
                        className="w-full bg-slate-100 text-slate-700 hover:bg-slate-200 border-0"
                        onClick={() => window.print()}
                        icon={<Download className="w-4 h-4" />}
                      >
                        In trực tiếp / Lưu PDF
                      </Button>
                      <Button
                        variant="outline"
                        className="w-full text-slate-600 border-slate-200 hover:bg-slate-50"
                        onClick={() =>
                          handleDownloadExcel(genState.matrix, "01_Ma_tran")
                        }
                        icon={<FileSpreadsheet className="w-4 h-4" />}
                      >
                        File Ma trận
                      </Button>
                      <Button
                        variant="outline"
                        className="w-full text-slate-600 border-slate-200 hover:bg-slate-50"
                        onClick={() =>
                          handleDownloadExcel(genState.specs, "02_Bang_dac_ta")
                        }
                        icon={<FileSpreadsheet className="w-4 h-4" />}
                      >
                        File Đặc tả
                      </Button>

                      {/* Section 5: Tùy chỉnh hiển thị */}
                      <div className="pt-2 border-t border-slate-100">
                        <details className="group">
                          <summary className="text-[10px] font-bold text-slate-400 uppercase tracking-widest flex items-center justify-between cursor-pointer hover:text-blue-600 transition-colors list-none select-none">
                            <span className="flex items-center gap-1">
                              <Pencil className="w-3 h-3" /> Tùy chỉnh hiển thị
                            </span>
                            <ChevronRight className="w-3 h-3 group-open:rotate-90 transition-transform" />
                          </summary>
                          <div className="flex flex-col gap-2 mt-2 p-3 bg-slate-50 rounded-lg border border-slate-100">
                            <div>
                              <label className="block text-[10px] text-slate-500 mb-1">
                                Font chữ
                              </label>
                              <select
                                className="w-full text-[11px] p-2 border border-slate-200 rounded-md bg-white outline-none focus:ring-1 focus:ring-blue-500"
                                value={visualConfig.fontFamily}
                                onChange={(e) =>
                                  setVisualConfig((v) => ({
                                    ...v,
                                    fontFamily: e.target.value,
                                  }))
                                }
                              >
                                <option value="'Times New Roman', serif">
                                  Times New Roman
                                </option>
                                <option value="'Arial', sans-serif">
                                  Arial
                                </option>
                                <option value="'Inter', sans-serif">
                                  Inter
                                </option>
                                <option value="'JetBrains Mono', monospace">
                                  Kỹ thuật (Mono)
                                </option>
                              </select>
                            </div>
                            <div>
                              <label className="block text-[10px] text-slate-500 mb-1">
                                Cỡ chữ (Đề thi)
                              </label>
                              <select
                                className="w-full text-[11px] p-2 border border-slate-200 rounded-md bg-white outline-none focus:ring-1 focus:ring-blue-500"
                                value={visualConfig.fontSize}
                                onChange={(e) =>
                                  setVisualConfig((v) => ({
                                    ...v,
                                    fontSize: e.target.value,
                                  }))
                                }
                              >
                                <option value="14pt">14pt (Chuẩn mặc định)</option>
                                <option value="13pt">13pt (Tiết kiệm trang)</option>
                                <option value="12pt">12pt (Thu gọn)</option>
                              </select>
                            </div>
                            <div>
                              <label className="block text-[10px] text-slate-500 mb-1">
                                Giãn dòng
                              </label>
                              <input
                                type="text"
                                className="w-full text-[11px] p-2 border border-slate-200 rounded-md bg-white outline-none focus:ring-1 focus:ring-blue-500"
                                value={visualConfig.lineHeight}
                                onChange={(e) =>
                                  setVisualConfig((v) => ({
                                    ...v,
                                    lineHeight: e.target.value,
                                  }))
                                }
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] text-slate-500 mb-1">
                                Lề trái (cm)
                              </label>
                              <input
                                type="number"
                                step="0.1"
                                className="w-full text-[11px] p-2 border border-slate-200 rounded-md bg-white outline-none focus:ring-1 focus:ring-blue-500"
                                value={visualConfig.margins.left}
                                onChange={(e) =>
                                  setVisualConfig((v) => ({
                                    ...v,
                                    margins: {
                                      ...v.margins,
                                      left: parseFloat(e.target.value) || 0,
                                    },
                                  }))
                                }
                              />
                            </div>
                          </div>
                        </details>
                      </div>

                      {/* Section 6: Error Report */}
                      {errorReport.length > 0 && (
                        <div className="pt-2 border-t border-slate-100">
                          <div className="bg-red-50 p-4 rounded-xl border border-red-100 shadow-sm">
                            <p className="text-[10px] font-bold text-red-800 uppercase tracking-widest mb-2 flex items-center gap-1">
                              <AlertCircle className="w-3.5 h-3.5" /> Quét lỗi ({errorReport.length})
                            </p>
                            <div className="flex flex-col gap-2 max-h-[150px] overflow-y-auto pr-1">
                              {errorReport.map((err) => (
                                <div
                                  key={err.id}
                                  className="text-[11px] border-l-2 border-red-300 pl-3"
                                >
                                  <div className="font-bold text-red-700 flex items-start gap-1">
                                    {err.message}
                                  </div>
                                  {err.suggestedFix && (
                                    <div className="text-slate-600 mt-0.5 italic text-[10px]">
                                      💡 {err.suggestedFix}
                                    </div>
                                  )}
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
                <div className="pt-4 border-t border-slate-100 shrink-0 mt-4">
                  <Button
                    variant="outline"
                    className="w-full"
                    onClick={handleBack}
                    disabled={genState.isLoading}
                  >
                    Quay lại
                  </Button>
                </div>
              </div>

              {/* Mẹo Box */}
              <div className="bg-blue-50 p-4 rounded-xl border border-blue-100 text-sm text-blue-800 shrink-0">
                <p className="font-bold mb-1 flex items-center gap-2">
                  <Clock className="w-4 h-4" /> Mẹo
                </p>
                {currentStep === AppStep.MATRIX &&
                  "Kiểm tra kỹ tỉ lệ nhận thức (Biết/Hiểu/Vận dụng) trước khi sang bước tiếp theo."}
                {currentStep === AppStep.SPECS &&
                  "Bạn có thể chỉnh sửa trực tiếp nội dung đặc tả nếu AI nhận diện chưa chính xác."}
                {currentStep === AppStep.EXAM &&
                  "Sử dụng chức năng 'Xuất File Word' để tải về và chỉnh sửa định dạng sâu hơn trong Microsoft Word."}
              </div>
            </div>
          </div>
        )}
      </main>
      <footer className="bg-white border-t border-slate-200 py-4 mt-auto">
        <div className="max-w-7xl mx-auto px-4 text-center text-slate-500 text-sm">
          Tác giả: <span className="font-bold text-blue-600">THC</span>
        </div>
      </footer>

      {/* -- Global Modals & Toasts -- */}
      <AnimatePresence>
        {/* Success Toast */}
        {successMessage && (
          <motion.div
            initial={{ opacity: 0, y: 50, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            className="fixed bottom-8 left-1/2 -translate-x-1/2 z-[10000] flex items-center gap-3 bg-slate-900 text-white px-6 py-4 rounded-2xl shadow-2xl border border-white/10"
          >
            <div className="w-8 h-8 bg-green-500 rounded-full flex items-center justify-center shrink-0">
              <Check className="w-5 h-5 text-white stroke-[3px]" />
            </div>
            <p className="font-bold text-sm text-center max-w-[85vw] break-words">
              {successMessage}
            </p>
          </motion.div>
        )}

        {/* Save Naming Modal */}
        {showSaveNamingModal && (
          <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-900/40 backdrop-blur-sm p-4">
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              className="bg-white rounded-3xl p-8 max-w-md w-full shadow-2xl"
            >
              <div className="flex items-center gap-3 mb-6 text-blue-600">
                <div className="w-10 h-10 bg-blue-50 rounded-xl flex items-center justify-center">
                  <Save className="w-6 h-6" />
                </div>
                <h3 className="text-xl font-bold text-slate-800">
                  Đặt tên Đề thi
                </h3>
              </div>

              <p className="text-sm text-slate-500 mb-4 leading-relaxed font-medium">
                Vui lòng nhập tên cho đề thi này để dễ dàng quản lý trong kho
                lưu trữ cá nhân của bạn.
              </p>

              <input
                autoFocus
                type="text"
                placeholder="Ví dụ: Đề cương Tin học 8 Giữa kì I..."
                className="w-full border-2 border-slate-100 rounded-xl px-4 py-3 text-slate-800 focus:border-blue-500 focus:ring-4 focus:ring-blue-50 outline-none transition-all font-bold mb-6"
                value={proposedExamTitle}
                onChange={(e) => setProposedExamTitle(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && finalizeSaveExam()}
              />

              <div className="flex gap-3">
                <Button
                  variant="secondary"
                  className="flex-1"
                  onClick={() => setShowSaveNamingModal(false)}
                >
                  Hủy
                </Button>
                <Button
                  className="flex-1 bg-blue-600 hover:bg-blue-700"
                  onClick={finalizeSaveExam}
                >
                  Lưu lại
                </Button>
              </div>
            </motion.div>
          </div>
        )}

        {/* Delete Confirm Modal */}
        {showDeleteConfirm && (
          <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-900/40 backdrop-blur-sm p-4">
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              className="bg-white rounded-3xl p-8 max-w-xs w-full shadow-2xl text-center"
            >
              <div className="w-16 h-16 bg-red-50 rounded-full flex items-center justify-center mx-auto mb-4 text-red-500">
                <Trash2 className="w-8 h-8" />
              </div>
              <h3 className="text-lg font-bold text-slate-800 mb-2">
                Xác nhận xóa?
              </h3>
              <p className="text-sm text-slate-500 mb-6">
                Bạn có chắc chắn muốn xóa đề thi <br />
                <span className="font-bold text-slate-800">
                  "{showDeleteConfirm.title}"
                </span>
                ?
              </p>

              <div className="flex flex-col gap-2">
                <button
                  onClick={() => handleDeleteSavedExam(showDeleteConfirm.id)}
                  className="w-full bg-red-500 hover:bg-red-600 text-white font-bold py-3 rounded-xl transition-all shadow-md shadow-red-100"
                >
                  Xóa vĩnh viễn
                </button>
                <button
                  onClick={() => setShowDeleteConfirm(null)}
                  className="w-full bg-slate-100 hover:bg-slate-200 text-slate-600 font-bold py-3 rounded-xl transition-all"
                >
                  Bỏ qua
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default App;
