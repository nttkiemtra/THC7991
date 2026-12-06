import scratchblocks from "scratchblocks";
import viLocale from "scratchblocks/locales/vi.json";
import scratch3CssContent from "scratchblocks/scratch3/style.css.js";

let isInitialized = false;

const VIETNAMESE_FONT_CSS = `
.sb3-label {
  font-family: "Helvetica Neue", Arial, "Segoe UI", "Noto Sans", "Liberation Sans", sans-serif !important;
  font-weight: 500;
}
.sb3-comment-label, .sb3-label.sb3-comment-label {
  font-family: "Helvetica Neue", Arial, "Segoe UI", "Noto Sans", "Liberation Sans", sans-serif !important;
}
`;

export function buildEnhancedViLocale() {
  return {
    ...viLocale,
    commands: {
      ...(viLocale.commands || {}),
      "scratchblocks:end": "hết",
    },
    aliases: {
      ...(viLocale.aliases || {}),
      // Control & C-block delimiters
      "hết": "scratchblocks:end",
      "hết lặp": "scratchblocks:end",
      "hết nếu": "scratchblocks:end",
      "hết liên tục": "scratchblocks:end",
      "kết thúc": "scratchblocks:end",
      "đóng": "scratchblocks:end",
      "không thì": "CONTROL_ELSE",
      "lặp lại cho đến khi %1 thì": "CONTROL_REPEATUNTIL",
      "chờ %1 giây": "CONTROL_WAIT",
      "chờ đến khi %1": "CONTROL_WAITUNTIL",
      "dừng %1": "CONTROL_STOP",

      // Events
      "khi bấm vào lá cờ xanh": "EVENT_WHENFLAGCLICKED",
      "khi bấm vào cờ xanh": "EVENT_WHENFLAGCLICKED",
      "khi nhấn vào @greenFlag": "EVENT_WHENFLAGCLICKED",
      "khi nhấn vào lá cờ xanh": "EVENT_WHENFLAGCLICKED",
      "khi click vào @greenFlag": "EVENT_WHENFLAGCLICKED",
      "khi click vào lá cờ xanh": "EVENT_WHENFLAGCLICKED",
      "khi nhấn phím %1": "EVENT_WHENKEYPRESSED",

      // Motion
      "thay đổi y một lượng %1": "MOTION_CHANGEYBY",
      "thay đổi x một lượng %1": "MOTION_CHANGEXBY",
      "xoay phải %1 độ": "MOTION_TURNRIGHT",
      "xoay trái %1 độ": "MOTION_TURNLEFT",
      "bật lại nếu chạm cạnh": "MOTION_IFONEDGEBOUNCE",
      "đi tới điểm x:%1 y:%2": "MOTION_GOTOXY",

      // Looks & Sensing
      "hiện nhân vật": "LOOKS_SHOW",
      "ẩn nhân vật": "LOOKS_HIDE",
      "phím %1 được nhấn?": "SENSING_KEYPRESSED",
      "đang chạm vào %1?": "SENSING_TOUCHINGOBJECT",
      "câu trả lời": "SENSING_ANSWER",

      // Operators
      "không %1": "OPERATORS_NOT",
      "không phải là %1": "OPERATORS_NOT",
      "%1 mod %2": "OPERATORS_MOD",
      "chia lấy dư của %1 và %2": "OPERATORS_MOD",
      "kết hợp %1 với %2": "OPERATORS_JOIN",
      "nối %1 %2": "OPERATORS_JOIN",
      "nối %1 với %2": "OPERATORS_JOIN",
      "ký tự thứ %1 của %2": "OPERATORS_LETTEROF",
      "kí tự thứ %1 của %2": "OPERATORS_LETTEROF",
      "kí tự thứ %1 của chuỗi %2": "OPERATORS_LETTEROF",
      "độ dài của chuỗi %1": "OPERATORS_LENGTH",
      "%1 có chứa %2?": "OPERATORS_CONTAINS",

      // Variables
      "đặt biến %1 thành %2": "DATA_SETVARIABLETO",
      "đặt giá trị %1 thành %2": "DATA_SETVARIABLETO",
      "gán %1 thành %2": "DATA_SETVARIABLETO",
      "gán biến %1 thành %2": "DATA_SETVARIABLETO",
      "thay đổi biến %1 một lượng %2": "DATA_CHANGEVARIABLEBY",
      "tăng %1 một lượng %2": "DATA_CHANGEVARIABLEBY",
      "tăng biến %1 một lượng %2": "DATA_CHANGEVARIABLEBY",
      "tăng %1 lên %2": "DATA_CHANGEVARIABLEBY",
      "tăng biến %1 lên %2": "DATA_CHANGEVARIABLEBY",
      "hiện biến %1": "DATA_SHOWVARIABLE",
      "ẩn biến %1": "DATA_HIDEVARIABLE",

      // Lists
      "thêm %1 vào %2": "DATA_ADDTOLIST",
      "thêm %1 vào danh sách %2": "DATA_ADDTOLIST",
      "thêm phần tử %1 vào %2": "DATA_ADDTOLIST",
      "thêm phần tử %1 vào danh sách %2": "DATA_ADDTOLIST",
      "xóa phần tử %1 của %2": "DATA_DELETEOFLIST",
      "xóa mục %1 của %2": "DATA_DELETEOFLIST",
      "xóa phần tử thứ %1 của danh sách %2": "DATA_DELETEOFLIST",
      "xóa tất cả trong %1": "DATA_DELETEALLOFLIST",
      "xóa hết tất cả của %1": "DATA_DELETEALLOFLIST",
      "xóa hết trong %1": "DATA_DELETEALLOFLIST",
      "xóa hết %1": "DATA_DELETEALLOFLIST",
      "chèn %1 vào vị trí %2 của %3": "DATA_INSERTATLIST",
      "thay thế phần tử %1 của %2 bằng %3": "DATA_REPLACEITEMOFLIST",
      "thay thế phần tử thứ %1 của %2 bằng %3": "DATA_REPLACEITEMOFLIST",
      "phần tử %1 của %2": "DATA_ITEMOFLIST",
      "mục %1 của %2": "DATA_ITEMOFLIST",
      "phần tử thứ %1 của danh sách %2": "DATA_ITEMOFLIST",
      "độ dài của danh sách %1": "DATA_LENGTHOFLIST",
      "kích thước danh sách %1": "DATA_LENGTHOFLIST",
      "số phần tử của %1": "DATA_LENGTHOFLIST",
      "%1 có chứa phần tử %2?": "DATA_LISTCONTAINSITEM",
      "danh sách %1 chứa %2?": "DATA_LISTCONTAINSITEM",

      // Forever variants
      "lặp lại mãi mãi": "CONTROL_FOREVER",
      "mãi mãi": "CONTROL_FOREVER",
    },
  };
}

export function ensureScratchblocksInitialized(
  sb: typeof scratchblocks = scratchblocks
): void {
  if (isInitialized && sb === scratchblocks) return;
  if (sb === scratchblocks) isInitialized = true;

  sb.loadLanguages({ vi: buildEnhancedViLocale() });

  if (typeof document !== "undefined") {
    if (!document.getElementById("scratchblocks-vi-font-css")) {
      const style = document.createElement("style");
      style.id = "scratchblocks-vi-font-css";
      style.textContent = VIETNAMESE_FONT_CSS;
      document.head.appendChild(style);
    }
  }
}

export function normalizeScratchCode(rawCode: string): string {
  if (!rawCode) return "";
  const code = rawCode
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>\s*<p[^>]*>/gi, "\n")
    .replace(/<\/div>\s*<div[^>]*>/gi, "\n")
    .replace(
      /<\/?(?:p|div|span|br|b|strong|i|em|u|code|pre|font|ul|ol|li|td|th|tr|table|tbody|thead|h[1-6]|a|sub|sup)\b[^>]*>/gi,
      ""
    )
    .replace(/&nbsp;/gi, " ")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/\u200B/g, "")
    .replace(/\r\n/g, "\n");

  const lines = code.split("\n");
  while (lines.length > 0 && lines[0].trim() === "") lines.shift();
  while (lines.length > 0 && lines[lines.length - 1].trim() === "") lines.pop();

  const nonEmptyIndents = lines
    .filter((l) => l.trim().length > 0)
    .map((l) => l.length - l.trimStart().length);
  const minIndent =
    nonEmptyIndents.length > 0 ? Math.min(...nonEmptyIndents) : 0;

  return lines
    .map((l) => (minIndent > 0 ? l.slice(minIndent) : l))
    .join("\n")
    .trim();
}

export function hasObsoleteOrUndefinedBlock(doc: any): boolean {
  let found = false;
  const walk = (node: any) => {
    if (!node || found) return;
    if (node.info) {
      const cat = node.info.category;
      if (!cat || cat === "obsolete" || cat === "undefined") {
        found = true;
        return;
      }
    }
    if (Array.isArray(node.children)) node.children.forEach(walk);
    if (Array.isArray(node.blocks)) node.blocks.forEach(walk);
    if (Array.isArray(node.scripts)) node.scripts.forEach(walk);
    if (node.value) walk(node.value);
  };
  walk(doc);
  return found;
}

function ensureDropdownSyntax(target: string): string {
  const trimmed = target.trim();
  if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
    const inner = trimmed.slice(1, -1).trim();
    return inner.endsWith(" v") ? `[${inner}]` : `[${inner} v]`;
  }
  const cleanName = trimmed.replace(/^["']|["']$/g, "").trim();
  return `[${cleanName} v]`;
}

function ensureValueArgSyntax(raw: string): string {
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith("(") && trimmed.endsWith(")")) ||
    (trimmed.startsWith("[") && trimmed.endsWith("]")) ||
    (trimmed.startsWith("<") && trimmed.endsWith(">"))
  ) {
    return trimmed;
  }
  return `(${trimmed})`;
}

function normalizeVietnameseInlineExpressions(line: string): string {
  let result = line;

  // <không <...>> -> <không phải <...>>
  result = result.replace(/<\s*không\s+(<)/gi, "<không phải $1");
  result = result.replace(/\bkhông\s+(<[^>]+>)/gi, "không phải $1");

  // Fix "kết hợp [a] và [b]" -> "kết hợp [a] [b]"
  result = result.replace(
    /\bkết hợp\s+([(\[][^\)\]]+[)\]])\s+(?:và|với)\s+([(\[][^\)\]]+[)\]])/gi,
    "kết hợp $1 $2"
  );

  // Fix "(a) mod (b)" or "(a) % (b)" -> "(a) chia lấy dư (b)"
  result = result.replace(
    /(\([^()]+\)|\[[^\[\]]+\])\s*(?:%|chia dư)\s*(\([^()]+\)|\[[^\[\]]+\])/gi,
    "$1 chia lấy dư $2"
  );

  return result;
}

export function repairVietnameseScratchSyntax(code: string): string {
  const lines = code.split("\n");
  let cBlockDepth = 0;

  const repairedLines = lines.map((rawLine) => {
    const indentMatch = rawLine.match(/^(\s*)/);
    const indent = indentMatch ? indentMatch[1] : "";
    let line = rawLine.trim();
    if (!line) return "";

    line = normalizeVietnameseInlineExpressions(line);

    // Strip trailing semicolons if AI appended any
    line = line.replace(/;+\s*$/, "");

    // Normalize C-block closers
    if (
      /^(?:hết lặp|hết nếu|hết vòng lặp|hết kiểm tra|kết thúc|đóng|end\s+if|end\s+repeat|end\s+forever)$/i.test(
        line
      )
    ) {
      cBlockDepth = Math.max(0, cBlockDepth - 1);
      return `${indent}hết`;
    }
    if (/^(?:hết|end)$/i.test(line)) {
      cBlockDepth = Math.max(0, cBlockDepth - 1);
      return `${indent}${line.toLowerCase()}`;
    }

    // Normalize else
    if (/^(?:nếu không thì|không thì|ngược lại|còn không|nếu trái lại)$/i.test(line)) {
      return `${indent}không thì`;
    }

    // Normalize green flag start
    if (/^khi\s+(?:bấm|nhấn|click|chọn)\s+(?:vào\s+)?(?:@greenFlag|lá cờ xanh|cờ xanh|nút cờ xanh)$/i.test(line)) {
      return `${indent}khi bấm vào @greenFlag`;
    }

    // Normalize variable set: "đặt/gán [biến] thành/bằng/= giá_trị"
    const setVarMatch = line.match(
      /^(?:đặt|gán)(?:\s+biến(?:\s+số)?)?\s+(\[[^\]]+\]|[^\s(]+)\s+(?:thành|bằng|=|là)\s+(.+)$/i
    );
    if (setVarMatch) {
      const varDropdown = ensureDropdownSyntax(setVarMatch[1]);
      const valExpr = ensureValueArgSyntax(setVarMatch[2]);
      return `${indent}đặt ${varDropdown} thành ${valExpr}`;
    }

    // Normalize variable change: "thay đổi/tăng/giảm [biến] một lượng/lên/thêm giá_trị"
    const changeVarMatch = line.match(
      /^(thay đổi|tăng|giảm)(?:\s+biến(?:\s+số)?)?\s+(\[[^\]]+\]|[^\s(]+)\s+(?:một lượng|lượng|lên|thêm|xuống|đi|bằng)?\s*(.+)$/i
    );
    if (changeVarMatch && !/^[xy]$/i.test(changeVarMatch[2])) {
      const verb = changeVarMatch[1].toLowerCase();
      const varDropdown = ensureDropdownSyntax(changeVarMatch[2]);
      let amount = changeVarMatch[3].trim();
      if (verb === "giảm" && !amount.startsWith("-") && !amount.startsWith("(-")) {
        const inner = amount.replace(/^\(|\)$/g, "").trim();
        amount = `(-${inner})`;
      } else {
        amount = ensureValueArgSyntax(amount);
      }
      return `${indent}thay đổi ${varDropdown} một lượng ${amount}`;
    }

    // Normalize repeat until
    const isWrappedInSingleParenPair = (s: string): boolean => {
      if (!s.startsWith("(") || !s.endsWith(")")) return false;
      let depth = 0;
      for (let i = 0; i < s.length; i++) {
        if (s[i] === "(") depth++;
        else if (s[i] === ")") depth--;
        if (depth === 0 && i < s.length - 1) return false;
      }
      return depth === 0;
    };

    const repeatUntilMatch = line.match(
      /^lặp lại\s+(?:cho\s+)?đến khi\s+(.+?)(?:\s+thì)?$/i
    );
    if (repeatUntilMatch) {
      let cond = repeatUntilMatch[1].trim();
      if (isWrappedInSingleParenPair(cond)) {
        cond = `<${cond.slice(1, -1)}>`;
      } else if (!cond.startsWith("<")) {
        cond = `<${cond}>`;
      }
      cBlockDepth++;
      return `${indent}lặp lại cho đến khi ${cond}`;
    }

    // Normalize if <...> then
    const ifMatch = line.match(/^nếu\s+(.+?)(?:\s+thì)?$/i);
    if (ifMatch && !/^nếu\s+không\s+thì$/i.test(line)) {
      let cond = ifMatch[1].trim();
      if (isWrappedInSingleParenPair(cond)) {
        cond = `<${cond.slice(1, -1)}>`;
      } else if (!cond.startsWith("<")) {
        cond = `<${cond}>`;
      }
      cBlockDepth++;
      return `${indent}nếu ${cond} thì`;
    }

    // Normalize repeat (N)
    const repeatMatch = line.match(/^lặp(?:\s+lại)?\s+(.+?)(?:\s+lần)?$/i);
    if (repeatMatch && !/mãi|liên tục|đến khi/i.test(line)) {
      cBlockDepth++;
      return `${indent}lặp lại ${ensureValueArgSyntax(repeatMatch[1])}`;
    }

    // Normalize forever
    if (/^(?:liên tục|lặp lại mãi mãi|lặp mãi mãi|mãi mãi)$/i.test(line)) {
      cBlockDepth++;
      return `${indent}liên tục`;
    }

    // Normalize wait (N) seconds
    const waitMatch = line.match(/^(?:đợi|chờ)\s+(.+?)\s*(?:giây|s)$/i);
    if (waitMatch && !/đến khi/i.test(line)) {
      return `${indent}đợi ${ensureValueArgSyntax(waitMatch[1])} giây`;
    }

    // Normalize ask [...] and wait
    const askMatch = line.match(/^hỏi\s+(.+?)(?:\s+và\s+(?:đợi|chờ))?$/i);
    if (askMatch) {
      const promptArg = askMatch[1].trim();
      const formatted =
        promptArg.startsWith("[") || promptArg.startsWith("(")
          ? promptArg
          : `[${promptArg}]`;
      return `${indent}hỏi ${formatted} và đợi`;
    }

    // Normalize say [...] for (N) seconds / say [...]
    const sayForMatch = line.match(/^nói\s+(.+?)\s+trong\s+(.+?)\s*(?:giây|s)$/i);
    if (sayForMatch) {
      const msg =
        sayForMatch[1].trim().startsWith("(") || sayForMatch[1].trim().startsWith("[")
          ? sayForMatch[1].trim()
          : `[${sayForMatch[1].trim()}]`;
      return `${indent}nói ${msg} trong ${ensureValueArgSyntax(sayForMatch[2])} giây`;
    }
    const sayMatch = line.match(/^nói\s+(.+)$/i);
    if (sayMatch) {
      const msg = sayMatch[1].trim();
      const formatted =
        msg.startsWith("(") || msg.startsWith("[") ? msg : `[${msg}]`;
      return `${indent}nói ${formatted}`;
    }

    // Normalize stop [all v]
    if (/^dừng(?:\s+lại)?\s+(?:tất cả|chương trình)$/i.test(line)) {
      return `${indent}dừng lại [tất cả v]`;
    }

    return `${indent}${line}`;
  });

  while (cBlockDepth > 0) {
    repairedLines.push("hết");
    cBlockDepth--;
  }

  return repairedLines.join("\n");
}

function translateInlineExprToEnglish(expr: string): string {
  return expr
    .replace(/\bkhông phải\b/gi, "not")
    .replace(/\bchia lấy dư\b/gi, "mod")
    .replace(/\bkết hợp\b/gi, "join")
    .replace(/\blàm tròn\b/gi, "round")
    .replace(/\bđộ dài của\b/gi, "length of")
    .replace(/\bký tự thứ\b/gi, "letter")
    .replace(/\bcủa chuỗi\b/gi, "of")
    .replace(/\btrả lời\b/gi, "answer")
    .replace(/\bđang chạm\b/gi, "touching")
    .replace(/\bphần tử thứ\b/gi, "item")
    .replace(/\bkích thước của\b/gi, "length of")
    .replace(/\bchứa phần tử\b/gi, "contains")
    .replace(/\bvà\b/gi, "and")
    .replace(/\bhoặc\b/gi, "or")
    .replace(/\bcạnh\b/gi, "edge");
}

function inferScratchCategoryForFallback(line: string): string {
  const lower = line.toLowerCase();
  if (/^(khi |when )/.test(lower) || lower.includes("@greenflag") || lower.includes("phát tin")) {
    return "events";
  }
  if (/^(đặt |thay đổi |hiện biến|ẩn biến|set |change )/.test(lower) && !/^[a-z]+\s+[xy]\b/i.test(lower)) {
    if (lower.includes("danh sách") || lower.includes("phần tử") || lower.includes("liệt kê")) {
      return "list";
    }
    return "variables";
  }
  if (/^(thêm phần tử|xóa phần tử|xóa hết|thay thế phần tử)/.test(lower)) {
    return "list";
  }
  if (/^(lặp|nếu|đợi|chờ|liên tục|dừng|bản sao|repeat|if|wait|forever|stop)/.test(lower)) {
    return "control";
  }
  if (/^(nói|nghĩ|hiện|ẩn|trang phục|phông nền|hiệu ứng|kích thước|say|think|show|hide)/.test(lower)) {
    return "looks";
  }
  if (/^(di chuyển|xoay|đi tới|đặt hướng|lướt|bật lại|tọa độ|move|turn|go to|glide)/.test(lower)) {
    return "motion";
  }
  if (/^(âm thanh|phát|ngừng mọi âm|âm lượng|play|stop all sounds)/.test(lower)) {
    return "sound";
  }
  if (/^(hỏi|đang chạm|khoảng cách|đồng hồ|ask|touching)/.test(lower)) {
    return "sensing";
  }
  return "operators";
}

function translateSingleLineToCanonicalEnglish(line: string): string | null {
  const trimmed = translateInlineExprToEnglish(line.trim());

  if (/^khi\s+bấm\s+vào\s+@greenFlag$/i.test(trimmed)) return "when @greenFlag clicked";
  if (/^liên tục$/i.test(trimmed)) return "forever";
  if (/^không thì$/i.test(trimmed)) return "else";
  if (/^hết$/i.test(trimmed)) return "end";

  let m: RegExpMatchArray | null;
  if ((m = trimmed.match(/^đặt\s+(\[[^\]]+\])\s+thành\s+(.+)$/i))) {
    return `set ${m[1]} to ${m[2]}`;
  }
  if ((m = trimmed.match(/^thay đổi\s+(\[[^\]]+\])\s+một lượng\s+(.+)$/i))) {
    return `change ${m[1]} by ${m[2]}`;
  }
  if ((m = trimmed.match(/^lặp lại cho đến khi\s+(.+)$/i))) {
    return `repeat until ${m[1]}`;
  }
  if ((m = trimmed.match(/^lặp lại\s+(.+)$/i))) {
    return `repeat ${m[1]}`;
  }
  if ((m = trimmed.match(/^nếu\s+(.+?)\s+thì$/i))) {
    return `if ${m[1]} then`;
  }
  if ((m = trimmed.match(/^đợi đến khi\s+(.+)$/i))) {
    return `wait until ${m[1]}`;
  }
  if ((m = trimmed.match(/^đợi\s+(.+?)\s+giây$/i))) {
    return `wait ${m[1]} seconds`;
  }
  if ((m = trimmed.match(/^hỏi\s+(.+?)\s+và đợi$/i))) {
    return `ask ${m[1]} and wait`;
  }
  if ((m = trimmed.match(/^nói\s+(.+?)\s+trong\s+(.+?)\s+giây$/i))) {
    return `say ${m[1]} for ${m[2]} seconds`;
  }
  if ((m = trimmed.match(/^nói\s+(.+)$/i))) {
    return `say ${m[1]}`;
  }
  if ((m = trimmed.match(/^di chuyển\s+(.+?)\s+bước$/i))) {
    return `move ${m[1]} steps`;
  }
  if (/^bật lại nếu chạm cạnh$/i.test(trimmed)) {
    return "if on edge, bounce";
  }
  if ((m = trimmed.match(/^thêm phần tử\s+(.+?)\s+vào trong\s+(\[[^\]]+\])$/i))) {
    return `add ${m[1]} to ${m[2]}`;
  }
  if ((m = trimmed.match(/^xóa phần tử thứ\s+(.+?)\s+của\s+(\[[^\]]+\])$/i))) {
    return `delete ${m[1]} of ${m[2]}`;
  }
  if ((m = trimmed.match(/^Xóa hết tất cả trong liệt kê\s+(\[[^\]]+\])$/i))) {
    return `delete all of ${m[1]}`;
  }
  return null;
}

function repairStubbornLinesWithEnglishOrCategory(
  code: string,
  sb: typeof scratchblocks
): string {
  const lines = code.split("\n");
  const fixedLines = lines.map((rawLine) => {
    const indentMatch = rawLine.match(/^(\s*)/);
    const indent = indentMatch ? indentMatch[1] : "";
    const trimmed = rawLine.trim();
    if (!trimmed) return "";

    // Don't touch structural keywords or existing category overrides
    if (/^(hết|end|không thì|nếu không thì|else)$/i.test(trimmed) || /::\s*[a-z]+$/i.test(trimmed)) {
      return `${indent}${trimmed}`;
    }

    // Wrap standalone lines cleanly if it's a control header so single-line parse doesn't fail on missing 'hết'
    const isControlHeader = /^(?:nếu\s+.+\s+thì|lặp lại|liên tục|if\s+.+\s+then|repeat|forever)/i.test(trimmed);
    const probeText = isControlHeader ? `${trimmed}\nhết` : trimmed;
    const probeDoc = sb.parse(probeText, { languages: ["en", "vi"] });

    if (!hasObsoleteOrUndefinedBlock(probeDoc)) {
      return `${indent}${trimmed}`;
    }

    // Try canonical English translation first
    const englishCandidate = translateSingleLineToCanonicalEnglish(trimmed);
    if (englishCandidate) {
      const enProbeText = isControlHeader ? `${englishCandidate}\nend` : englishCandidate;
      const enProbeDoc = sb.parse(enProbeText, { languages: ["en", "vi"] });
      if (!hasObsoleteOrUndefinedBlock(enProbeDoc)) {
        return `${indent}${englishCandidate}`;
      }
    }

    // Final safety net: preserve readable Vietnamese block with explicit Scratch 3.0 category color (no red obsolete)
    const fallbackCategory = inferScratchCategoryForFallback(trimmed);
    if (isControlHeader) {
      return `${indent}${trimmed} :: ${fallbackCategory}`;
    }
    return `${indent}${trimmed} :: ${fallbackCategory}`;
  });

  return fixedLines.join("\n");
}

export interface ValidatedScratchResult {
  code: string;
  doc: any;
  wasRepaired: boolean;
  stillHasObsolete: boolean;
}

export function validateAndNormalizeScratchCode(
  rawCode: string,
  sb: typeof scratchblocks = scratchblocks
): ValidatedScratchResult {
  ensureScratchblocksInitialized(sb);
  const baseCode = normalizeScratchCode(rawCode) || " ";
  let doc = sb.parse(baseCode, { languages: ["en", "vi"] });

  if (!hasObsoleteOrUndefinedBlock(doc)) {
    return {
      code: baseCode,
      doc,
      wasRepaired: false,
      stillHasObsolete: false,
    };
  }

  // Pass 1: Normalize Vietnamese Scratch keywords & C-block delimiters
  const repairedVi = repairVietnameseScratchSyntax(baseCode);
  doc = sb.parse(repairedVi, { languages: ["en", "vi"] });
  if (!hasObsoleteOrUndefinedBlock(doc)) {
    return {
      code: repairedVi,
      doc,
      wasRepaired: true,
      stillHasObsolete: false,
    };
  }

  // Pass 2: Canonical English fallback & category enforcement on stubborn lines
  const repairedFallback = repairStubbornLinesWithEnglishOrCategory(repairedVi, sb);
  doc = sb.parse(repairedFallback, { languages: ["en", "vi"] });

  return {
    code: repairedFallback,
    doc,
    wasRepaired: true,
    stillHasObsolete: hasObsoleteOrUndefinedBlock(doc),
  };
}

export interface RenderedScratchSvg {
  svg: SVGSVGElement;
  width: number;
  height: number;
}

export function renderScratchToSvg(
  rawCode: string,
  scale = 0.85
): RenderedScratchSvg {
  const { doc } = validateAndNormalizeScratchCode(rawCode, scratchblocks);
  const svg = scratchblocks.render(doc, {
    style: "scratch3",
    scale,
  });

  const width = Math.max(
    1,
    parseFloat(svg.getAttribute("width") || "0") || 120
  );
  const height = Math.max(
    1,
    parseFloat(svg.getAttribute("height") || "0") || 40
  );

  svg.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  svg.setAttribute("xmlns:xlink", "http://www.w3.org/1999/xlink");
  svg.style.display = "block";
  svg.style.maxWidth = "100%";
  svg.style.height = "auto";
  svg.style.overflow = "visible";

  return { svg, width, height };
}

function buildStandaloneSvgString(rawCode: string): {
  svgXml: string;
  naturalWidth: number;
  naturalHeight: number;
} {
  const { svg, width, height } = renderScratchToSvg(rawCode, 1);

  // Add slight padding (+4px right/bottom) to guarantee right edges and C-block shadows never clip on rasterization
  const naturalWidth = Math.ceil(width + 4);
  const naturalHeight = Math.ceil(height + 4);
  svg.setAttribute("width", String(naturalWidth));
  svg.setAttribute("height", String(naturalHeight));
  svg.setAttribute("viewBox", `0 0 ${naturalWidth} ${naturalHeight}`);

  // Embed full Scratch 3.0 stylesheet + Vietnamese font rules directly inside <defs>
  let defs = svg.querySelector("defs");
  if (!defs) {
    defs = document.createElementNS("http://www.w3.org/2000/svg", "defs");
    svg.insertBefore(defs, svg.firstChild);
  }
  const styleEl = document.createElementNS(
    "http://www.w3.org/2000/svg",
    "style"
  );
  styleEl.setAttribute("type", "text/css");
  styleEl.textContent = `${scratch3CssContent}\n${VIETNAMESE_FONT_CSS}`;
  defs.appendChild(styleEl);

  const svgXml = new XMLSerializer().serializeToString(svg);
  return { svgXml, naturalWidth, naturalHeight };
}

export interface ScratchPngResult {
  buffer: Uint8Array;
  arrayBuffer: ArrayBuffer;
  base64: string;
  width: number;
  height: number;
  pixelWidth: number;
  pixelHeight: number;
}

const pngCache = new Map<string, ScratchPngResult>();

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export async function scratchCodeToPngBuffer(
  scratchCode: string,
  exportScale = 2.5,
  displayScale = 0.85
): Promise<ScratchPngResult> {
  const normalized = normalizeScratchCode(scratchCode);
  const cacheKey = `${exportScale}:${displayScale}:${normalized}`;
  const cached = pngCache.get(cacheKey);
  if (cached) return cached;

  const { svgXml, naturalWidth, naturalHeight } =
    buildStandaloneSvgString(normalized);

  const svgBlob = new Blob([svgXml], {
    type: "image/svg+xml;charset=utf-8",
  });
  const url = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = (e) =>
        reject(new Error(`Không thể rasterize SVG khối lệnh Scratch: ${String(e)}`));
      image.src = url;
    });

    const pixelWidth = Math.max(1, Math.ceil(naturalWidth * exportScale));
    const pixelHeight = Math.max(1, Math.ceil(naturalHeight * exportScale));

    const canvas = document.createElement("canvas");
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Trình duyệt không hỗ trợ Canvas 2D.");
    }

    ctx.clearRect(0, 0, pixelWidth, pixelHeight);
    ctx.scale(exportScale, exportScale);
    ctx.drawImage(img, 0, 0, naturalWidth, naturalHeight);

    const pngBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error("Lỗi xuất canvas sang PNG."));
      }, "image/png");
    });

    const arrayBuffer = await pngBlob.arrayBuffer();
    const buffer = new Uint8Array(arrayBuffer);
    const base64 = arrayBufferToBase64(arrayBuffer);

    // Logical Word display size (capped cleanly to fit Word A4 printable width ~540px)
    let displayWidth = Math.round(naturalWidth * displayScale);
    let displayHeight = Math.round(naturalHeight * displayScale);
    const maxDocWidth = 540;
    if (displayWidth > maxDocWidth) {
      const ratio = maxDocWidth / displayWidth;
      displayWidth = maxDocWidth;
      displayHeight = Math.round(displayHeight * ratio);
    }

    const result: ScratchPngResult = {
      buffer,
      arrayBuffer,
      base64,
      width: Math.max(20, displayWidth),
      height: Math.max(16, displayHeight),
      pixelWidth,
      pixelHeight,
    };
    pngCache.set(cacheKey, result);
    return result;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export const SCRATCH_TAG_REGEX = /\[SCRATCH\]([\s\S]*?)\[\/SCRATCH\]/gi;
export const LEGACY_SCRATCH_FENCE_REGEX = /```scratch\s*([\s\S]*?)```/gi;
