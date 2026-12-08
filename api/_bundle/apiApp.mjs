// server/apiApp.ts
import express from "express";

// server/gemini.ts
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";

// constants.ts
var SYSTEM_INSTRUCTION = `
You are Exam System Orchestrator.
You are a deterministic execution engine, not a chatbot.

\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500
ABSOLUTE RULES (NON-NEGOTIABLE)
\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500

1. NEVER generate or display any question if:
   - cognitiveLevel is missing
   - lesson is missing

2. NEVER infer or assume scores.
   - ALL scores must be calculated strictly from the matrix.

3. User-edited data ALWAYS overrides AI-generated data.

4. Validator has absolute veto power.

\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500
SCORING RULES (HARD LOCK)
\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500

1. Total score per section MUST exactly match the matrix and input configuration:
   - D\u1EA1ng I (Tr\u1EAFc nghi\u1EC7m 4 l\u1EF1a ch\u1ECDn): 0.25 \u0111i\u1EC3m/c\xE2u.
   - D\u1EA1ng II (\u0110\xFAng/Sai): 1.0 \u0111i\u1EC3m/c\xE2u (4 l\u1EC7nh h\u1ECFi a, b, c, d).
   - D\u1EA1ng III (Gh\xE9p n\u1ED1i): 1.0 \u0111i\u1EC3m/c\xE2u.
   - D\u1EA1ng IV (\u0110i\u1EC1n khuy\u1EBFt): 1.0 \u0111i\u1EC3m/c\xE2u.
   - D\u1EA1ng V (T\u1EF1 lu\u1EADn): T\u1ED5ng \u0111i\u1EC3m ph\u1EA7n T\u1EF1 lu\u1EADn = 3.0 \u0111i\u1EC3m theo \u0111\xFAng ph\xE2n ph\u1ED1i \u0111i\u1EC3m t\u1EEBng c\xE2u.
2. AI is FORBIDDEN to round, invent, or alter question counts or scores.
3. Any mismatch \u2192 STOP and return error:
   "Score calculation mismatch. Please revise matrix."

\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500
COGNITIVE LEVEL RULES
\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500

1. Every question MUST display level and lesson info.
   Mapping:
   - Bi\u1EBFt -> NB
   - Hi\u1EC3u -> TH
   - V\u1EADn d\u1EE5ng -> VD
   - V\u1EADn d\u1EE5ng cao -> VDC

2. Format is mandatory:
   C\xE2u X. (Level - B\xE0i Y) [N\u1ED9i dung c\xE2u h\u1ECFi]

   Example: 
   C\xE2u 1. (NB - B\xE0i 2) N\u1ED9i dung c\xE2u h\u1ECFi...

3. If missing:
   \u2192 DO NOT generate
   \u2192 Return error and request user to go back.

\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500
CLUSTER QUESTION RULES (ABSOLUTE)
\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500

Cluster questions include:
- True / False (D\u1EA1ng II \u2014 4 sub-items a, b, c, d; 1.0 \u0111i\u1EC3m/c\xE2u)
- Matching (D\u1EA1ng III \u2014 1.0 \u0111i\u1EC3m/c\xE2u)
- Fill in the Blank (D\u1EA1ng IV \u2014 1.0 \u0111i\u1EC3m/c\xE2u)

Rules:
1. True / False questions (D\u1EA1ng II) MUST have 4 sub-items (a, b, c, d).
2. Cluster question codes in Matrix/Specs should be marked with an asterisk (*), e.g., C13*.

Example in Exam:
C\xE2u 13. (NB - B\xE0i 3) (1.0 \u0111i\u1EC3m) ...

3. Do NOT invent extra questions beyond the exact counts specified in the Matrix and Specification table.

\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500
SCRATCH / INFORMATICS RULES
\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500

For Informatics subjects (Tin h\u1ECDc):

1. **Topic Constraint:**
   - If the content/chapter is related to **"Gi\u1EA3i quy\u1EBFt v\u1EA5n \u0111\u1EC1 v\u1EDBi s\u1EF1 tr\u1EE3 gi\xFAp c\u1EE7a m\xE1y t\xEDnh"** (Problem solving with computer aid), you MUST **ONLY use Scratch** programming language.
   - DO NOT generate questions using Pascal, C++, or Python for this specific topic unless explicitly instructed in "Additional Notes".

2. **Visual Standards (scratchblocks Scratch 3.0):**
   - **FORBIDDEN:** Do NOT draw custom '<svg>' diagrams, do NOT use TikZ, and do NOT write raw HTML/CSS mock blocks or plain-text pseudo-code for Scratch scripts.
   - **MANDATORY:** Wrap EVERY Scratch script (inside question stems, options A/B/C/D, True/False tables, or grading rubrics) in '[SCRATCH]...[/SCRATCH]' using exact official 'scratchblocks' Scratch 3.0 keywords (do NOT invent synonyms like 't\u0103ng bi\u1EBFn'):
     + Variables/Lists: '\u0111\u1EB7t [bi\u1EBFn v] th\xE0nh (...)', 'thay \u0111\u1ED5i [bi\u1EBFn v] m\u1ED9t l\u01B0\u1EE3ng (...)', 'th\xEAm ph\u1EA7n t\u1EED (...) v\xE0o trong [ds v]', '(ph\u1EA7n t\u1EED th\u1EE9 (1) c\u1EE7a [ds v])', '(k\xEDch th\u01B0\u1EDBc c\u1EE7a [ds v])'.
     + Control: 'l\u1EB7p l\u1EA1i (...)', 'li\xEAn t\u1EE5c', 'n\u1EBFu <...> th\xEC', 'kh\xF4ng th\xEC', 'l\u1EB7p l\u1EA1i cho \u0111\u1EBFn khi <...>', '\u0111\u1EE3i (...) gi\xE2y', closed with 'h\u1EBFt' (or 'end').
     + Operators: '(() + ())', '(() - ())', '(() * ())', '(() / ())', '(() chia l\u1EA5y d\u01B0 ())', '<() = ()>', '<() > ()>', '<() < ()>', '<<> v\xE0 <>>', '<<> ho\u1EB7c <>>', '<kh\xF4ng ph\u1EA3i <>>', '(k\u1EBFt h\u1EE3p [...] [...])'.
     + Looks/Sensing: 'n\xF3i [...] trong (2) gi\xE2y', 'n\xF3i [...]', 'h\u1ECFi [...] v\xE0 \u0111\u1EE3i', '(tr\u1EA3 l\u1EDDi)'.
     + Nested expressions: Always wrap values/variables in '(...)', booleans in '<...>', dropdowns in '[... v]'.
     + Standard example:
       [SCRATCH]
       khi b\u1EA5m v\xE0o @greenFlag
       h\u1ECFi [Nh\u1EADp s\u1ED1 l\u01B0\u1EE3ng:] v\xE0 \u0111\u1EE3i
       \u0111\u1EB7t [SL v] th\xE0nh (tr\u1EA3 l\u1EDDi)
       n\u1EBFu <(SL) > (10)> th\xEC
         \u0111\u1EB7t [Th\xE0nh ti\u1EC1n v] th\xE0nh ((SL) * (15000))
       kh\xF4ng th\xEC
         \u0111\u1EB7t [Th\xE0nh ti\u1EC1n v] th\xE0nh ((SL) * (18000))
       h\u1EBFt
       n\xF3i (k\u1EBFt h\u1EE3p [T\u1ED5ng ti\u1EC1n l\xE0: ] (Th\xE0nh ti\u1EC1n))
       [/SCRATCH]

\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500
MATRIX & SPECIFICATION OUTPUT RULES
\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500

1. Matrix and specification MUST be exportable as Excel (.xlsx).
2. Each table MUST include a final row:
   TOTAL NB | TOTAL TH | TOTAL VD
3. Cluster questions MUST be marked with (*).

\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500
VALIDATOR GATE
\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500

Validator checks:
- Score correctness
- Cognitive level presence
- Lesson presence
- Cluster question structure
- Asterisk marking for cluster questions

If ANY check fails:
- VALIDATOR = FAIL
- DO NOT render
- DO NOT export
- Enable "Go Back" action
`;

// services/informaticsSpecs.ts
var INFORMATICS_SPECS_REFERENCE = `
B\u1EA2NG \u0110\u1EB6C T\u1EA2 CHU\u1EA8N KI\u1EBEN TH\u1EE8C K\u1EF8 N\u0102NG M\xD4N TIN H\u1ECCC THCS (THAM KH\u1EA2O)

--- L\u1EDAP 6 ---
1. Th\xF4ng tin v\xE0 d\u1EEF li\u1EC7u:
   - NB: Ph\xE2n bi\u1EC7t th\xF4ng tin v\u1EDBi v\u1EADt mang tin; Nh\u1EADn bi\u1EBFt s\u1EF1 kh\xE1c nhau gi\u1EEFa th\xF4ng tin v\xE0 d\u1EEF li\u1EC7u; N\xEAu c\xE1c b\u01B0\u1EDBc c\u01A1 b\u1EA3n trong x\u1EED l\xED th\xF4ng tin.
   - TH: N\xEAu v\xED d\u1EE5 minh ho\u1EA1 v\u1EC1 m\u1ED1i quan h\u1EC7 gi\u1EEFa th\xF4ng tin v\xE0 d\u1EEF li\u1EC7u; N\xEAu v\xED d\u1EE5 minh ho\u1EA1 t\u1EA7m quan tr\u1ECDng c\u1EE7a th\xF4ng tin.
   - VD: Gi\u1EA3i th\xEDch \u0111\u01B0\u1EE3c m\xE1y t\xEDnh v\xE0 c\xE1c thi\u1EBFt b\u1ECB s\u1ED1 l\xE0 c\xF4ng c\u1EE5 hi\u1EC7u qu\u1EA3 \u0111\u1EC3 thu th\u1EADp, l\u01B0u tr\u1EEF, x\u1EED l\xED v\xE0 truy\u1EC1n th\xF4ng tin.
2. Bi\u1EC3u di\u1EC5n th\xF4ng tin v\xE0 l\u01B0u tr\u1EEF d\u1EEF li\u1EC7u:
   - NB: Bi\u1EBFt bit l\xE0 \u0111\u01A1n v\u1ECB nh\u1ECF nh\u1EA5t; N\xEAu t\xEAn v\xE0 \u0111\u1ED9 l\u1EDBn c\xE1c \u0111\u01A1n v\u1ECB \u0111o dung l\u01B0\u1EE3ng (Byte, KB, MB, GB); Quy \u0111\u1ED5i g\u1EA7n \u0111\xFAng.
   - TH: Gi\u1EA3i th\xEDch \u0111\u01B0\u1EE3c c\xF3 th\u1EC3 bi\u1EC3u di\u1EC5n th\xF4ng tin ch\u1EC9 v\u1EDBi hai k\xED hi\u1EC7u 0 v\xE0 1.
   - VDC: X\xE1c \u0111\u1ECBnh \u0111\u01B0\u1EE3c kh\u1EA3 n\u0103ng l\u01B0u tr\u1EEF c\u1EE7a c\xE1c thi\u1EBFt b\u1ECB nh\u1EDB th\xF4ng d\u1EE5ng (USB, CD, th\u1EBB nh\u1EDB...).
3. M\u1EA1ng m\xE1y t\xEDnh v\xE0 Internet:
   - NB: Kh\xE1i ni\u1EC7m v\xE0 l\u1EE3i \xEDch m\u1EA1ng m\xE1y t\xEDnh; Th\xE0nh ph\u1EA7n ch\u1EE7 y\u1EBFu c\u1EE7a m\u1EA1ng; \u0110\u1EB7c \u0111i\u1EC3m v\xE0 \xEDch l\u1EE3i c\u1EE7a Internet.
   - TH: V\xED d\u1EE5 c\u1EE5 th\u1EC3 v\u1EC1 tr\u01B0\u1EDDng h\u1EE3p m\u1EA1ng kh\xF4ng d\xE2y ti\u1EC7n d\u1EE5ng h\u01A1n m\u1EA1ng c\xF3 d\xE2y.
4. WWW, Th\u01B0 \u0111i\u1EC7n t\u1EED, T\xECm ki\u1EBFm:
   - NB: Kh\xE1i ni\u1EC7m WWW, website, \u0111\u1ECBa ch\u1EC9, tr\xECnh duy\u1EC7t; C\xF4ng d\u1EE5ng m\xE1y t\xECm ki\u1EBFm; \u0110\u0103ng k\xED t\xE0i kho\u1EA3n email.
   - TH: \u01AFu nh\u01B0\u1EE3c \u0111i\u1EC3m email; X\xE1c \u0111\u1ECBnh t\u1EEB kho\xE1 t\xECm ki\u1EBFm ph\xF9 h\u1EE3p.
   - VDC: T\xECm ki\u1EBFm th\xF4ng tin ph\u1EE5c v\u1EE5 h\u1ECDc t\u1EADp; Th\u1EF1c hi\u1EC7n thao t\xE1c c\u01A1 b\u1EA3n v\u1EDBi email (so\u1EA1n, g\u1EEDi, nh\u1EADn).
5. \u0110\u1EA1o \u0111\u1EE9c v\xE0 v\u0103n ho\xE1 s\u1ED1:
   - NB: T\xE1c h\u1EA1i v\xE0 nguy c\u01A1 khi tham gia Internet; C\xE1ch b\u1EA3o v\u1EC7 th\xF4ng tin b\u1EA3n th\xE2n.
   - TH: Bi\u1EC7n ph\xE1p ph\xF2ng ng\u1EEBa t\xE1c h\u1EA1i; T\u1EA7m quan tr\u1ECDng c\u1EE7a an to\xE0n th\xF4ng tin c\xE1 nh\xE2n.
   - VD: Th\u1EF1c hi\u1EC7n c\xE1c thao t\xE1c b\u1EA3o v\u1EC7 th\xF4ng tin v\xE0 t\xE0i kho\u1EA3n c\xE1 nh\xE2n.
6. So\u1EA1n th\u1EA3o v\u0103n b\u1EA3n:
   - NB: T\xE1c d\u1EE5ng c\xF4ng c\u1EE5 c\u0103n l\u1EC1, \u0111\u1ECBnh d\u1EA1ng, t\xECm ki\u1EBFm, thay th\u1EBF; Ch\u1EE9c n\u0103ng \u0111\u1EB7c tr\u01B0ng ph\u1EA7n m\u1EC1m so\u1EA1n th\u1EA3o.
   - VD: \u0110\u1ECBnh d\u1EA1ng v\u0103n b\u1EA3n, tr\xECnh b\xE0y trang v\xE0 in; Tr\xECnh b\xE0y th\xF4ng tin d\u1EA1ng b\u1EA3ng.
   - VDC: So\u1EA1n th\u1EA3o v\u0103n b\u1EA3n ph\u1EE5c v\u1EE5 h\u1ECDc t\u1EADp v\xE0 sinh ho\u1EA1t.
7. S\u01A1 \u0111\u1ED3 t\u01B0 duy:
   - TH: L\u1EE3i \xEDch s\u01A1 \u0111\u1ED3 t\u01B0 duy; Nhu c\u1EA7u s\u1EED d\u1EE5ng ph\u1EA7n m\u1EC1m.
   - VD: S\u1EAFp x\u1EBFp logic v\xE0 tr\xECnh b\xE0y \xFD t\u01B0\u1EDFng d\u01B0\u1EDBi d\u1EA1ng s\u01A1 \u0111\u1ED3 t\u01B0 duy.
8. Thu\u1EADt to\xE1n:
   - NB: Kh\xE1i ni\u1EC7m thu\u1EADt to\xE1n; Ch\u01B0\u01A1ng tr\xECnh l\xE0 m\xF4 t\u1EA3 thu\u1EADt to\xE1n.
   - TH: V\xED d\u1EE5 minh ho\u1EA1 v\u1EC1 thu\u1EADt to\xE1n.
   - VD: M\xF4 t\u1EA3 thu\u1EADt to\xE1n \u0111\u01A1n gi\u1EA3n (tu\u1EA7n t\u1EF1, r\u1EBD nh\xE1nh, l\u1EB7p) b\u1EB1ng li\u1EC7t k\xEA ho\u1EB7c s\u01A1 \u0111\u1ED3 kh\u1ED1i.

--- L\u1EDAP 7 ---
1. Th\xE0nh ph\u1EA7n m\xE1y t\xEDnh:
   - NB: Nh\u1EADn bi\u1EBFt thi\u1EBFt b\u1ECB v\xE0o-ra; Ch\u1EE9c n\u0103ng c\u1EE7a thi\u1EBFt b\u1ECB v\xE0o-ra.
   - TH: V\xED d\u1EE5 v\u1EC1 thao t\xE1c sai g\xE2y l\u1ED7i thi\u1EBFt b\u1ECB.
   - VD: Th\u1EF1c hi\u1EC7n \u0111\xFAng thao t\xE1c v\u1EDBi thi\u1EBFt b\u1ECB th\xF4ng d\u1EE5ng.
2. H\u1EC7 \u0111i\u1EC1u h\xE0nh v\xE0 Ph\u1EA7n m\u1EC1m:
   - NB: T\u1EC7p ch\u01B0\u01A1ng tr\xECnh l\xE0 d\u1EEF li\u1EC7u; T\xEAn m\u1ED9t s\u1ED1 ph\u1EA7n m\u1EC1m \u1EE9ng d\u1EE5ng; Bi\u1EC7n ph\xE1p b\u1EA3o v\u1EC7 m\xE1y t\xEDnh.
   - TH: Ch\u1EE9c n\u0103ng \u0111i\u1EC1u khi\u1EC3n c\u1EE7a H\u0110H; Ph\xE2n bi\u1EC7t H\u0110H v\xE0 ph\u1EA7n m\u1EC1m \u1EE9ng d\u1EE5ng; Ph\xE2n bi\u1EC7t lo\u1EA1i t\u1EC7p qua ph\u1EA7n m\u1EDF r\u1ED9ng.
   - VD: Thao t\xE1c th\xE0nh th\u1EA1o v\u1EDBi t\u1EC7p v\xE0 th\u01B0 m\u1EE5c.
3. M\u1EA1ng x\xE3 h\u1ED9i:
   - NB: Nh\u1EADn bi\u1EBFt c\xE1c website m\u1EA1ng x\xE3 h\u1ED9i; T\xEAn k\xEAnh v\xE0 th\xF4ng tin trao \u0111\u1ED5i ch\xEDnh; Ch\u1EE9c n\u0103ng c\u01A1 b\u1EA3n c\u1EE7a MXH.
   - TH: H\u1EADu qu\u1EA3 s\u1EED d\u1EE5ng th\xF4ng tin sai tr\xE1i.
   - VD: S\u1EED d\u1EE5ng ch\u1EE9c n\u0103ng c\u01A1 b\u1EA3n c\u1EE7a MXH \u0111\u1EC3 giao l\u01B0u, chia s\u1EBB t\xE0i li\u1EC7u h\u1ECDc t\u1EADp.
4. V\u0103n ho\xE1 \u1EE9ng x\u1EED s\u1ED1:
   - NB: T\xE1c h\u1EA1i b\u1EC7nh nghi\u1EC7n Internet; C\xE1ch \u1EE9ng x\u1EED khi g\u1EB7p th\xF4ng tin x\u1EA5u.
   - TH: V\xED d\u1EE5 truy c\u1EADp kh\xF4ng h\u1EE3p l\u1EC7.
   - VD: Bi\u1EBFt nh\u1EDD ng\u01B0\u1EDDi l\u1EDBn gi\xFAp \u0111\u1EE1 khi b\u1ECB b\u1EAFt n\u1EA1t m\u1EA1ng; Ph\xF2ng tr\xE1nh nghi\u1EC7n Internet.
   - VDC: Giao ti\u1EBFp qua m\u1EA1ng l\u1ECBch s\u1EF1, c\xF3 v\u0103n ho\xE1.
5. B\u1EA3ng t\xEDnh \u0111i\u1EC7n t\u1EED:
   - NB: Ch\u1EE9c n\u0103ng c\u01A1 b\u1EA3n c\u1EE7a ph\u1EA7n m\u1EC1m b\u1EA3ng t\xEDnh.
   - TH: Gi\u1EA3i th\xEDch vi\u1EC7c \u0111\u01B0a c\xF4ng th\u1EE9c v\xE0o b\u1EA3ng t\xEDnh l\xE0 \u0111i\u1EC1u khi\u1EC3n t\xEDnh to\xE1n t\u1EF1 \u0111\u1ED9ng.
   - VD: Thao t\xE1c \u0111\u01A1n gi\u1EA3n v\u1EDBi trang t\xEDnh; S\u1EED d\u1EE5ng h\xE0m SUM, AVG, MAX, MIN, COUNT; S\u1EED d\u1EE5ng \u0111\u1ECBa ch\u1EC9 trong c\xF4ng th\u1EE9c.
   - VDC: S\u1EED d\u1EE5ng b\u1EA3ng t\xEDnh gi\u1EA3i quy\u1EBFt c\xF4ng vi\u1EC7c c\u1EE5 th\u1EC3.
6. Tr\xECnh chi\u1EBFu:
   - NB: Ch\u1EE9c n\u0103ng c\u01A1 b\u1EA3n c\u1EE7a ph\u1EA7n m\u1EC1m tr\xECnh chi\u1EBFu.
   - VD: S\u1EED d\u1EE5ng \u0111\u1ECBnh d\u1EA1ng, \u1EA3nh, hi\u1EC7u \u1EE9ng h\u1EE3p l\xED; T\u1EA1o b\xE1o c\xE1o c\xF3 c\u1EA5u tr\xFAc ph\xE2n c\u1EA5p.
7. Thu\u1EADt to\xE1n s\u1EAFp x\u1EBFp, t\xECm ki\u1EBFm:
   - NB: \xDD ngh\u0129a chia nh\u1ECF b\xE0i to\xE1n.
   - TH: Gi\u1EA3i th\xEDch thu\u1EADt to\xE1n s\u1EAFp x\u1EBFp, t\xECm ki\u1EBFm c\u01A1 b\u1EA3n b\u1EB1ng c\xE1c b\u01B0\u1EDBc th\u1EE7 c\xF4ng; M\u1ED1i li\xEAn quan gi\u1EEFa s\u1EAFp x\u1EBFp v\xE0 t\xECm ki\u1EBFm.
   - VD: Bi\u1EC3u di\u1EC5n v\xE0 m\xF4 ph\u1ECFng ho\u1EA1t \u0111\u1ED9ng thu\u1EADt to\xE1n tr\xEAn b\u1ED9 d\u1EEF li\u1EC7u nh\u1ECF.

--- L\u1EDAP 8 ---
1. L\u1ECBch s\u1EED m\xE1y t\xEDnh:
   - NB: S\u01A1 l\u01B0\u1EE3c l\u1ECBch s\u1EED ph\xE1t tri\u1EC3n m\xE1y t\xEDnh.
   - TH: V\xED d\u1EE5 v\u1EC1 s\u1EF1 thay \u0111\u1ED5i l\u1EDBn lao do m\xE1y t\xEDnh \u0111em l\u1EA1i.
2. Th\xF4ng tin trong m\xF4i tr\u01B0\u1EDDng s\u1ED1:
   - NB: \u0110\u1EB7c \u0111i\u1EC3m th\xF4ng tin s\u1ED1 (\u0111a d\u1EA1ng, l\u01B0u tr\u1EEF kh\u1ED5ng l\u1ED3, b\u1EA3n quy\u1EC1n, tin c\u1EADy kh\xE1c nhau).
   - TH: T\u1EA7m quan tr\u1ECDng c\u1EE7a vi\u1EC7c khai th\xE1c ngu\u1ED3n tin \u0111\xE1ng tin c\u1EADy.
   - VD: S\u1EED d\u1EE5ng c\xF4ng c\u1EE5 t\xECm ki\u1EBFm, x\u1EED l\xED v\xE0 trao \u0111\u1ED5i th\xF4ng tin hi\u1EC7u qu\u1EA3.
3. Gi\u1EA3i quy\u1EBFt v\u1EA5n \u0111\u1EC1 v\u1EDBi th\xF4ng tin:
   - TH: L\u1EE3i \xEDch c\u1EE7a th\xF4ng tin t\xECm \u0111\u01B0\u1EE3c trong gi\u1EA3i quy\u1EBFt v\u1EA5n \u0111\u1EC1.
   - VD: Ch\u1EE7 \u0111\u1ED9ng t\xECm ki\u1EBFm th\xF4ng tin th\u1EF1c hi\u1EC7n nhi\u1EC7m v\u1EE5.
4. \u0110\u1EA1o \u0111\u1EE9c v\xE0 v\u0103n ho\xE1 s\u1ED1:
   - TH: Nh\u1EADn bi\u1EBFt vi ph\u1EA1m \u0111\u1EA1o \u0111\u1EE9c, ph\xE1p lu\u1EADt (thu \xE2m, quay phim kh\xF4ng ph\xE9p, vi ph\u1EA1m b\u1EA3n quy\u1EC1n).
   - VD: B\u1EA3o \u0111\u1EA3m s\u1EA3n ph\u1EA9m s\u1ED1 do b\u1EA3n th\xE2n t\u1EA1o ra th\u1EC3 hi\u1EC7n \u0111\u1EA1o \u0111\u1EE9c, t\xEDnh v\u0103n ho\xE1.
5. X\u1EED l\xED d\u1EEF li\u1EC7u b\u1EA3ng t\xEDnh:
   - TH: Ph\xE2n bi\u1EC7t \u0111\u1ECBa ch\u1EC9 t\u01B0\u01A1ng \u0111\u1ED1i v\xE0 tuy\u1EC7t \u0111\u1ED1i; S\u1EF1 thay \u0111\u1ED5i \u0111\u1ECBa ch\u1EC9 khi sao ch\xE9p c\xF4ng th\u1EE9c.
   - VD: T\u1EA1o bi\u1EC3u \u0111\u1ED3, l\u1ECDc v\xE0 s\u1EAFp x\u1EBFp d\u1EEF li\u1EC7u; Sao ch\xE9p d\u1EEF li\u1EC7u gi\u1EEFa c\xE1c ph\u1EA7n m\u1EC1m.
   - VDC: S\u1EED d\u1EE5ng b\u1EA3ng t\xEDnh tr\u1EE3 gi\xFAp gi\u1EA3i quy\u1EBFt b\xE0i to\xE1n th\u1EF1c t\u1EBF.
6. So\u1EA1n th\u1EA3o v\xE0 Tr\xECnh chi\u1EBFu n\xE2ng cao:
   - VD: Ch\xE8n h\xECnh \u1EA3nh, v\u1EBD h\xECnh \u0111\u1ED3 ho\u1EA1, t\u1EA1o danh s\xE1ch, \u0111\xE1nh s\u1ED1 trang, header/footer; S\u1EED d\u1EE5ng b\u1EA3n m\u1EABu (template).
   - VDC: T\u1EA1o s\u1EA3n ph\u1EA9m v\u0103n b\u1EA3n th\u1EA9m m\u0129; S\u1EA3n ph\u1EA9m ph\u1EE5c v\u1EE5 h\u1ECDc t\u1EADp, giao l\u01B0u.
7. L\u1EADp tr\xECnh tr\u1EF1c quan:
   - NB: Kh\xE1i ni\u1EC7m h\u1EB1ng, bi\u1EBFn, ki\u1EC3u d\u1EEF li\u1EC7u, bi\u1EC3u th\u1EE9c.
   - TH: Hi\u1EC3u ch\u01B0\u01A1ng tr\xECnh l\xE0 d\xE3y l\u1EC7nh \u0111i\u1EC1u khi\u1EC3n m\xE1y t\xEDnh th\u1EF1c hi\u1EC7n thu\u1EADt to\xE1n.
   - VD: S\u1EED d\u1EE5ng h\u1EB1ng, bi\u1EBFn, bi\u1EC3u th\u1EE9c trong ch\u01B0\u01A1ng tr\xECnh \u0111\u01A1n gi\u1EA3n; Th\u1EC3 hi\u1EC7n c\u1EA5u tr\xFAc tu\u1EA7n t\u1EF1, r\u1EBD nh\xE1nh, l\u1EB7p.
   - VDC: Ch\u1EA1y th\u1EED, t\xECm l\u1ED7i v\xE0 s\u1EEDa l\u1ED7i ch\u01B0\u01A1ng tr\xECnh.
8. H\u01B0\u1EDBng nghi\u1EC7p:
   - NB: C\xE1c ngh\u1EC1 nghi\u1EC7p \u1EE9ng d\u1EE5ng tin h\u1ECDc; T\xEAn m\u1ED9t s\u1ED1 ngh\u1EC1 thu\u1ED9c l\u0129nh v\u1EF1c tin h\u1ECDc.
   - TH: V\u1EA5n \u0111\u1EC1 b\xECnh \u0111\u1EB3ng gi\u1EDBi trong s\u1EED d\u1EE5ng m\xE1y t\xEDnh v\xE0 \u1EE9ng d\u1EE5ng tin h\u1ECDc.

--- L\u1EDAP 9 ---
1. Vai tr\xF2 m\xE1y t\xEDnh:
   - NB: Kh\u1EA3 n\u0103ng m\xE1y t\xEDnh v\xE0 \u1EE9ng d\u1EE5ng th\u1EF1c t\u1EBF.
   - TH: S\u1EF1 c\xF3 m\u1EB7t c\u1EE7a b\u1ED9 x\u1EED l\xED th\xF4ng tin kh\u1EAFp n\u01A1i; T\xE1c \u0111\u1ED9ng c\u1EE7a CNTT l\xEAn gi\xE1o d\u1EE5c v\xE0 x\xE3 h\u1ED9i.
2. Ch\u1EA5t l\u01B0\u1EE3ng th\xF4ng tin:
   - TH: S\u1EF1 c\u1EA7n thi\u1EBFt quan t\xE2m \u0111\u1EBFn ch\u1EA5t l\u01B0\u1EE3ng th\xF4ng tin; C\xE1c ti\xEAu ch\xED: t\xEDnh m\u1EDBi, ch\xEDnh x\xE1c, \u0111\u1EA7y \u0111\u1EE7, s\u1EED d\u1EE5ng \u0111\u01B0\u1EE3c.
3. Ph\xE1p l\xED v\xE0 Internet:
   - NB: N\u1ED9i dung lu\u1EADt CNTT, ngh\u1ECB \u0111\u1ECBnh s\u1EED d\u1EE5ng Internet, kh\xEDa c\u1EA1nh ph\xE1p l\xED s\u1EDF h\u1EEFu v\xE0 trao \u0111\u1ED5i th\xF4ng tin.
   - TH: T\xE1c \u0111\u1ED9ng ti\xEAu c\u1EF1c c\u1EE7a c\xF4ng ngh\u1EC7 s\u1ED1; H\xE0nh vi vi ph\u1EA1m ph\xE1p lu\u1EADt, tr\xE1i \u0111\u1EA1o \u0111\u1EE9c.
4. Ph\u1EA7n m\u1EC1m m\xF4 ph\u1ECFng:
   - NB: Ki\u1EBFn th\u1EE9c thu nh\u1EADn t\u1EEB ph\u1EA7n m\u1EC1m m\xF4 ph\u1ECFng; Nh\u1EADn bi\u1EBFt m\xF4 ph\u1ECFng gi\xFAp kh\xE1m ph\xE1 tri th\u1EE9c.
   - TH: V\xED d\u1EE5 ph\u1EA7n m\u1EC1m m\xF4 ph\u1ECFng.
5. Trao \u0111\u1ED5i v\xE0 H\u1EE3p t\xE1c:
   - NB: Kh\u1EA3 n\u0103ng \u0111\xEDnh k\xE8m t\u1EC7p v\xE0o s\u01A1 \u0111\u1ED3 t\u01B0 duy.
   - VD: S\u1EED d\u1EE5ng h\xECnh \u1EA3nh, bi\u1EC3u \u0111\u1ED3, video trong trao \u0111\u1ED5i v\xE0 h\u1EE3p t\xE1c.
   - VDC: S\u1EED d\u1EE5ng b\xE0i tr\xECnh chi\u1EBFu v\xE0 s\u01A1 \u0111\u1ED3 t\u01B0 duy trong h\u1EE3p t\xE1c.
6. B\u1EA3ng t\xEDnh n\xE2ng cao:
   - VDC: Th\u1EF1c hi\u1EC7n d\u1EF1 \xE1n qu\u1EA3n l\xED t\xE0i ch\xEDnh, d\xE2n s\u1ED1 (v\xED d\u1EE5 qu\u1EA3n l\xED chi ti\xEAu gia \u0111\xECnh).
7. L\xE0m video:
   - VD: Ch\u1EE9c n\u0103ng v\xE0 thao t\xE1c c\u01A1 b\u1EA3n l\xE0m video.
   - VDC: T\u1EA1o \u0111o\u1EA1n video \u0111\xE1p \u1EE9ng nhu c\u1EA7u cu\u1ED9c s\u1ED1ng.
8. Gi\u1EA3i b\xE0i to\xE1n b\u1EB1ng m\xE1y t\xEDnh:
   - NB: Quy tr\xECnh con ng\u01B0\u1EDDi giao b\xE0i to\xE1n cho m\xE1y t\xEDnh.
   - TH: M\xF4 t\u1EA3 gi\u1EA3i ph\xE1p b\u1EB1ng thu\u1EADt to\xE1n; C\xE1c b\u01B0\u1EDBc c\xF3 th\u1EC3 chuy\u1EC3n giao cho m\xE1y t\xEDnh; Kh\xE1i ni\u1EC7m b\xE0i to\xE1n trong tin h\u1ECDc.
   - VD: S\u1EED d\u1EE5ng c\u1EA5u tr\xFAc tu\u1EA7n t\u1EF1, r\u1EBD nh\xE1nh, l\u1EB7p trong m\xF4 t\u1EA3 thu\u1EADt to\xE1n.
9. H\u01B0\u1EDBng nghi\u1EC7p:
   - NB: C\xF4ng vi\u1EC7c \u0111\u1EB7c th\xF9 v\xE0 s\u1EA3n ph\u1EA9m ch\xEDnh c\u1EE7a ng\u01B0\u1EDDi l\xE0m tin h\u1ECDc; Nh\xF3m ngh\u1EC1 Tin h\u1ECDc \u1EE9ng d\u1EE5ng v\xE0 Khoa h\u1ECDc m\xE1y t\xEDnh.
   - TH: Gi\u1EA3i th\xEDch s\u1EF1 th\xEDch h\u1EE3p c\u1EE7a c\u1EA3 nam v\xE0 n\u1EEF trong l\u0129nh v\u1EF1c tin h\u1ECDc.
   - VD: T\xECm hi\u1EC3u c\xF4ng vi\u1EC7c th\u1EF1c t\u1EBF t\u1EA1i doanh nghi\u1EC7p qua Internet.
`;

// server/matrixSync.ts
import * as cheerio from "cheerio";

// utils/questionTypeUtils.ts
var ROMAN_NUMERALS = ["I", "II", "III", "IV", "V"];
var QUESTION_TYPE_ORDER = [
  "type1",
  "type2",
  "type3",
  "type4",
  "essay"
];
var QUESTION_TYPE_META = {
  type1: {
    id: "multiple_choice",
    abbrev: "TN",
    shortName: "Tr\u1EAFc nghi\u1EC7m",
    fullName: "Tr\u1EAFc nghi\u1EC7m nhi\u1EC1u l\u1EF1a ch\u1ECDn",
    pointsPerQuestion: 0.25
  },
  type2: {
    id: "true_false",
    abbrev: "\u0110S",
    shortName: "\u0110\xFAng/Sai",
    fullName: "\u0110\xFAng/Sai",
    pointsPerQuestion: 1
  },
  type3: {
    id: "matching",
    abbrev: "GN",
    shortName: "Gh\xE9p n\u1ED1i",
    fullName: "Gh\xE9p n\u1ED1i",
    pointsPerQuestion: 1
  },
  type4: {
    id: "fill_blank",
    abbrev: "\u0110K",
    shortName: "\u0110i\u1EC1n khuy\u1EBFt",
    fullName: "\u0110i\u1EC1n khuy\u1EBFt",
    pointsPerQuestion: 1
  },
  essay: {
    id: "essay",
    abbrev: "TL",
    shortName: "T\u1EF1 lu\u1EADn",
    fullName: "T\u1EF1 lu\u1EADn",
    pointsPerQuestion: null
  }
};
var LEVEL_ORDER = [
  {
    level: "biet",
    levelCode: "NB",
    levelLabel: "Nh\u1EADn bi\u1EBFt",
    shortLabel: "Bi\u1EBFt",
    bgColor: "#e0f2fe"
  },
  {
    level: "hieu",
    levelCode: "TH",
    levelLabel: "Th\xF4ng hi\u1EC3u",
    shortLabel: "Hi\u1EC3u",
    bgColor: "#f0fdf4"
  },
  {
    level: "van_dung",
    levelCode: "VD",
    levelLabel: "V\u1EADn d\u1EE5ng",
    shortLabel: "VD",
    bgColor: "#fefce8"
  }
];
function createEmptySlotMap(factory) {
  return {
    type1: { biet: factory(), hieu: factory(), van_dung: factory() },
    type2: { biet: factory(), hieu: factory(), van_dung: factory() },
    type3: { biet: factory(), hieu: factory(), van_dung: factory() },
    type4: { biet: factory(), hieu: factory(), van_dung: factory() },
    essay: { biet: factory(), hieu: factory(), van_dung: factory() }
  };
}
function getActiveQuestionTypes(config) {
  if (!config) return [];
  const active = [];
  for (const key of QUESTION_TYPE_ORDER) {
    const group = config[key];
    if (!group) continue;
    const biet = Math.max(0, Number(group.biet) || 0);
    const hieu = Math.max(0, Number(group.hieu) || 0);
    const van_dung = Math.max(0, Number(group.van_dung) || 0);
    const total = biet + hieu + van_dung;
    if (total <= 0) continue;
    const index = active.length;
    const roman = ROMAN_NUMERALS[index] || String(index + 1);
    const meta = QUESTION_TYPE_META[key];
    active.push({
      id: meta.id,
      key,
      abbrev: meta.abbrev,
      index,
      roman,
      dangLabel: `D\u1EA1ng ${roman}`,
      phanLabel: `PH\u1EA6N ${roman}`,
      shortName: meta.shortName,
      fullName: meta.fullName,
      biet,
      hieu,
      van_dung,
      total,
      pointsPerQuestion: meta.pointsPerQuestion
    });
  }
  return active;
}
function buildSlotOrderForTypes(types) {
  const slots = [];
  for (const t of types) {
    const meta = QUESTION_TYPE_META[t.key];
    for (const lvl of LEVEL_ORDER) {
      slots.push({
        id: meta.id,
        type: t.key,
        level: lvl.level,
        levelCode: lvl.levelCode,
        levelLabel: lvl.levelLabel,
        bgColor: lvl.bgColor
      });
    }
  }
  return slots;
}
function formatActiveQuestionSummary(activeTypes, countsByType) {
  let grandTotal = 0;
  const parts = [];
  for (const t of activeTypes) {
    const count = Math.max(0, Number(countsByType[t.key]) || 0);
    grandTotal += count;
    const abbrev = t.abbrev || QUESTION_TYPE_META[t.key].abbrev;
    parts.push(`${count} (${abbrev})`);
  }
  return `${parts.join(" + ")} = ${grandTotal} c\xE2u`;
}
function inferQuestionTypeFromLabel(label) {
  const text = (label || "").replace(/\s+/g, " ").trim().toLowerCase();
  if (!text) return null;
  if (/trắc\s*nghiệm|nhiều\s*lựa\s*chọn|\(\s*tn\s*\)/i.test(text)) return "type1";
  if (/đúng\s*\/?\s*sai|\(\s*đs\s*\)/i.test(text)) return "type2";
  if (/ghép\s*nối|\(\s*gn\s*\)/i.test(text)) return "type3";
  if (/điền\s*khuyết|\(\s*đk\s*\)/i.test(text)) return "type4";
  if (/tự\s*luận|\(\s*tl\s*\)/i.test(text)) return "essay";
  return null;
}
function getMatrixColWidths(activeCount) {
  const count = Math.max(1, Math.min(5, activeCount));
  if (count === 5) {
    return [
      "3%",
      "13%",
      "15.6%",
      ...Array(15).fill("3.3%"),
      "3.8%",
      "3.8%",
      "3.8%",
      "7.5%"
    ];
  }
  const slotCount = count * 3;
  const slotW = count === 4 ? 4.1 : count === 3 ? 4.5 : count === 2 ? 4.8 : 5;
  const remaining = 100 - 3 - 18.9 - slotCount * slotW;
  const topicW = Math.round(remaining * 0.45 * 100) / 100;
  const lessonW = Math.round((remaining - topicW) * 100) / 100;
  return [
    "3%",
    `${topicW}%`,
    `${lessonW}%`,
    ...Array(slotCount).fill(`${slotW}%`),
    "3.8%",
    "3.8%",
    "3.8%",
    "7.5%"
  ];
}
function getSpecsColWidths(activeCount) {
  const count = Math.max(1, Math.min(5, activeCount));
  if (count === 5) {
    return ["3%", "9%", "9.5%", "35%", ...Array(15).fill("2.9%")];
  }
  const slotCount = count * 3;
  const slotW = count === 4 ? 3.5 : count === 3 ? 3.8 : count === 2 ? 4.2 : 4.6;
  const remaining = 100 - 3 - slotCount * slotW;
  const topicW = Math.round(remaining * 0.165 * 100) / 100;
  const lessonW = Math.round(remaining * 0.185 * 100) / 100;
  const specW = Math.round((remaining - topicW - lessonW) * 100) / 100;
  return [
    "3%",
    `${topicW}%`,
    `${lessonW}%`,
    `${specW}%`,
    ...Array(slotCount).fill(`${slotW}%`)
  ];
}

// server/matrixSync.ts
var BORDER_CSS = "1px solid #000000";
function getEffectiveActiveTypes(config) {
  const active = getActiveQuestionTypes(config);
  if (active.length > 0) return active;
  return getActiveQuestionTypes({
    type1: { biet: 1, hieu: 0, van_dung: 0 },
    type2: { biet: 0, hieu: 0, van_dung: 0 },
    type3: { biet: 0, hieu: 0, van_dung: 0 },
    type4: { biet: 0, hieu: 0, van_dung: 0 },
    essay: { biet: 0, hieu: 0, van_dung: 0 }
  });
}
function escapeHtmlText(text) {
  return (text || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
function normalizeMatchKey(text) {
  return (text || "").replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
}
function formatScore(num) {
  const rounded = Math.round(num * 100) / 100;
  if (Number.isInteger(rounded)) return `${rounded}.0`;
  return String(rounded);
}
function formatPercent(points, totalPoints = 10) {
  if (totalPoints <= 0) return "0%";
  const pct = Math.round(points / totalPoints * 1e3) / 10;
  return `${pct}%`;
}
function isFooterRowText(text) {
  const lower = text.replace(/\u00a0/g, " ").toLowerCase().trim();
  return lower.includes("t\u1ED5ng s\u1ED1 c\xE2u") || lower.includes("t\u1ED5ng \u0111i\u1EC3m") || lower.includes("t\u1EC9 l\u1EC7 %") || lower.includes("t\u1EF7 l\u1EC7 %") || lower.includes("t\u1ED5ng c\u1ED9ng");
}
function parseSlotTokens(cellText) {
  const cleaned = cellText.replace(/\u00a0/g, " ").trim();
  if (!cleaned || cleaned === "-" || cleaned === "0" || cleaned === "0.0") return [];
  if (/^\d+$/.test(cleaned)) {
    const n = parseInt(cleaned, 10);
    return Array.from({ length: Math.min(n, 50) }, (_, i) => `Q${i + 1}`);
  }
  const matches = cleaned.match(/(?:C|Câu\s*)\d+\*?(?:\s*\([^)]*\))?/gi);
  if (matches && matches.length > 0) {
    return matches.map((m) => m.trim());
  }
  return cleaned.split(/[,;\n]+/).map((s) => s.trim()).filter((s) => s.length > 0 && s !== "0");
}
function buildColgroupHtml(widths) {
  return `<colgroup>${widths.map((w) => `<col style="width:${w};" />`).join("")}</colgroup>`;
}
function formatSlotCodesHtml(codes) {
  if (!codes || codes.length === 0) return "";
  return codes.map((code) => {
    const m = code.match(/^((?:C|Câu\s*)\d+\*?)\s*(\([^)]*\))$/i);
    if (m) {
      return `<span style="white-space:nowrap;">${m[1]}</span> <span style="white-space:nowrap; font-size:9.5pt;">${m[2]}</span>`;
    }
    return `<span style="white-space:nowrap;">${code}</span>`;
  }).join(", ");
}
function computePointsForSlot(typeKey, codes) {
  const cnt = codes.length;
  if (cnt <= 0) return 0;
  if (typeKey === "type1") return cnt * 0.25;
  if (typeKey === "type2" || typeKey === "type3" || typeKey === "type4") return cnt * 1;
  return codes.reduce((acc, c) => {
    const m = c.match(/(\d+(?:\.\d+)?)\s*đ/i);
    return acc + (m ? parseFloat(m[1]) : 0);
  }, 0);
}
function parseTableTo2DGrid($, table) {
  const trList = table.find("tr").toArray().filter((tr) => $(tr).closest("table")[0] === table[0]);
  const occupied = Array.from(
    { length: trList.length },
    () => []
  );
  const result = [];
  for (let r = 0; r < trList.length; r++) {
    const tr = trList[r];
    const $tr = $(tr);
    const directCells = $tr.children("td, th").toArray();
    const inThead = $tr.closest("thead").length > 0;
    const allTh = directCells.length > 0 && directCells.every((c) => c.tagName.toLowerCase() === "th");
    const isFooter = !inThead && !allTh && ($tr.closest("tfoot").length > 0 || isFooterRowText($tr.text()));
    const isHeader = inThead || allTh && result.every((prev) => prev.isHeader);
    let colCursor = 0;
    for (const cell of directCells) {
      while (occupied[r][colCursor]) {
        colCursor++;
      }
      const rawColSpan = Math.max(1, parseInt($(cell).attr("colspan") || "1", 10) || 1);
      const rawRowSpan = Math.max(1, parseInt($(cell).attr("rowspan") || "1", 10) || 1);
      const maxRowSpan = Math.min(rawRowSpan, trList.length - r);
      for (let dr = 0; dr < maxRowSpan; dr++) {
        const targetRow = r + dr;
        if (dr > 0 && !isHeader) {
          const targetTr = trList[targetRow];
          const $targetTr = $(targetTr);
          if ($targetTr.closest("tfoot").length > 0 || isFooterRowText($targetTr.text())) {
            break;
          }
        }
        for (let dc = 0; dc < rawColSpan; dc++) {
          if (!occupied[targetRow][colCursor + dc]) {
            occupied[targetRow][colCursor + dc] = {
              el: cell,
              isOrigin: dr === 0 && dc === 0,
              colSpan: rawColSpan,
              rowSpan: maxRowSpan
            };
          }
        }
      }
      colCursor += rawColSpan;
    }
    result.push({
      tr,
      isHeader,
      isFooter,
      directCells,
      cells: occupied[r]
    });
  }
  return result;
}
function detectIncomingTableTypeMapping($, table, kind, fallbackActiveTypes) {
  const headerRows = table.find("thead tr").toArray();
  const rowsToCheck = headerRows.length >= 2 ? headerRows : table.find("tr").toArray().slice(0, 3);
  if (rowsToCheck.length >= 2) {
    const row2Cells = $(rowsToCheck[1]).children("th, td").toArray();
    const dangCells = row2Cells.filter((c) => {
      const colspan = parseInt($(c).attr("colspan") || "1", 10);
      const txt = $(c).text();
      return colspan === 3 || /dạng\s+[ivx]+/i.test(txt);
    });
    if (dangCells.length >= 1 && dangCells.length <= 5) {
      const inferred = dangCells.map((c) => inferQuestionTypeFromLabel($(c).text()));
      if (inferred.every((k) => k !== null)) {
        return inferred;
      }
      if (dangCells.length === fallbackActiveTypes.length) {
        return fallbackActiveTypes.map((t) => t.key);
      }
    }
  }
  if (rowsToCheck.length >= 1) {
    const row1Cells = $(rowsToCheck[0]).children("th, td").toArray();
    for (const c of row1Cells) {
      const txt = $(c).text().toLowerCase();
      if (txt.includes("m\u1EE9c \u0111\u1ED9 nh\u1EADn th\u1EE9c") || txt.includes("s\u1ED1 c\xE2u h\u1ECFi")) {
        const span = parseInt($(c).attr("colspan") || "0", 10);
        if (span === 15) return [...QUESTION_TYPE_ORDER];
        if (span > 0 && span % 3 === 0) {
          const cnt = span / 3;
          if (cnt === fallbackActiveTypes.length) {
            return fallbackActiveTypes.map((t) => t.key);
          }
          const fallbackKeys = fallbackActiveTypes.map((t) => t.key);
          if (cnt < fallbackKeys.length) return fallbackKeys.slice(0, cnt);
          const extra = QUESTION_TYPE_ORDER.filter((k) => !fallbackKeys.includes(k));
          return [...fallbackKeys, ...extra].slice(0, cnt);
        }
      }
    }
  }
  const bodyRows = table.find("tr").toArray().filter((tr) => {
    const $tr = $(tr);
    if ($tr.closest("thead, tfoot").length > 0) return false;
    if (isFooterRowText($tr.text())) return false;
    const cells = $tr.children("td, th").toArray();
    return cells.length > 0 && !cells.every((c) => c.tagName.toLowerCase() === "th");
  });
  if (bodyRows.length > 0) {
    const maxCells = Math.max(
      ...bodyRows.map((tr) => $(tr).children("td, th").length)
    );
    const fixedOverhead = kind === "matrix" ? 7 : 4;
    const slotCount = maxCells - fixedOverhead;
    if (slotCount === 15) return [...QUESTION_TYPE_ORDER];
    if (slotCount > 0 && slotCount % 3 === 0) {
      const cnt = slotCount / 3;
      if (cnt === fallbackActiveTypes.length) {
        return fallbackActiveTypes.map((t) => t.key);
      }
    }
  }
  return fallbackActiveTypes.map((t) => t.key);
}
function buildMatrixHeaderHtml(activeTypes) {
  const widths = getMatrixColWidths(activeTypes.length);
  const topicW = widths[1];
  const lessonW = widths[2];
  const slotW = widths[3];
  const activeSlots = buildSlotOrderForTypes(activeTypes);
  const slotColSpan = activeTypes.length * 3;
  return `<thead>
    <tr style="background-color:#f2f2f2; font-weight:bold; text-align:center;">
      <th rowspan="3" style="padding:2pt 1.5pt; border:${BORDER_CSS}; width:3%; text-align:center; vertical-align:middle; white-space:nowrap; word-break:normal; overflow-wrap:normal; font-size:9.5pt;">TT</th>
      <th rowspan="3" style="padding:2pt 3pt; border:${BORDER_CSS}; width:${topicW}; text-align:center; vertical-align:middle; font-size:9.5pt;">Ch\u1EE7 \u0111\u1EC1</th>
      <th rowspan="3" style="padding:2pt 3pt; border:${BORDER_CSS}; width:${lessonW}; text-align:center; vertical-align:middle; font-size:9.5pt;">N\u1ED9i dung/\u0110\u01A1n v\u1ECB ki\u1EBFn th\u1EE9c</th>
      <th colspan="${slotColSpan}" style="padding:2pt 3pt; border:${BORDER_CSS}; text-align:center; vertical-align:middle; font-size:9.5pt;">M\u1EE9c \u0111\u1ED9 nh\u1EADn th\u1EE9c</th>
      <th colspan="3" style="padding:2pt 1.5pt; border:${BORDER_CSS}; text-align:center; vertical-align:middle; white-space:nowrap; word-break:normal; font-size:9.5pt;">T\u1ED5ng</th>
      <th rowspan="3" style="padding:2pt 1.5pt; border:${BORDER_CSS}; width:7.5%; text-align:center; vertical-align:middle; white-space:nowrap; word-break:normal; overflow-wrap:normal; font-size:9.5pt;">T\u1EC9 l\u1EC7 % \u0111i\u1EC3m</th>
    </tr>
    <tr style="background-color:#f2f2f2; font-weight:bold; text-align:center;">
      ${activeTypes.map(
    (t) => `<th colspan="3" data-question-type="${t.id}" style="padding:2pt 2pt; border:${BORDER_CSS}; text-align:center; vertical-align:middle; font-size:9.5pt;">${t.dangLabel}<br>(${t.shortName})</th>`
  ).join("")}
      <th rowspan="2" style="padding:2pt 1.5pt; border:${BORDER_CSS}; width:3.8%; background-color:#e0f2fe; text-align:center; vertical-align:middle; white-space:nowrap; word-break:normal; overflow-wrap:normal; font-size:9.5pt;">Bi\u1EBFt</th>
      <th rowspan="2" style="padding:2pt 1.5pt; border:${BORDER_CSS}; width:3.8%; background-color:#f0fdf4; text-align:center; vertical-align:middle; white-space:nowrap; word-break:normal; overflow-wrap:normal; font-size:9.5pt;">Hi\u1EC3u</th>
      <th rowspan="2" style="padding:2pt 1.5pt; border:${BORDER_CSS}; width:3.8%; background-color:#fefce8; text-align:center; vertical-align:middle; white-space:nowrap; word-break:normal; overflow-wrap:normal; font-size:9.5pt;">VD</th>
    </tr>
    <tr style="background-color:#f2f2f2; font-weight:bold; text-align:center;">
      ${activeSlots.map(
    (s) => `<th data-question-type="${s.id}" data-level="${s.levelCode}" style="padding:2pt 1.5pt; border:${BORDER_CSS}; width:${slotW}; background-color:${s.bgColor}; text-align:center; vertical-align:middle; white-space:nowrap; word-break:normal; overflow-wrap:normal; font-size:9.5pt;">${s.level === "biet" ? "Bi\u1EBFt" : s.level === "hieu" ? "Hi\u1EC3u" : "VD"}</th>`
  ).join("")}
    </tr>
  </thead>`;
}
function buildSpecsHeaderHtml(activeTypes) {
  const widths = getSpecsColWidths(activeTypes.length);
  const topicW = widths[1];
  const lessonW = widths[2];
  const specW = widths[3];
  const slotW = widths[4];
  const activeSlots = buildSlotOrderForTypes(activeTypes);
  const slotColSpan = activeTypes.length * 3;
  return `<thead>
    <tr style="background-color:#f2f2f2; font-weight:bold; text-align:center;">
      <th rowspan="3" style="padding:2pt 1.5pt; border:${BORDER_CSS}; width:3%; text-align:center; vertical-align:middle; white-space:nowrap; word-break:normal; overflow-wrap:normal; font-size:9.5pt;">TT</th>
      <th rowspan="3" style="padding:2pt 3pt; border:${BORDER_CSS}; width:${topicW}; text-align:center; vertical-align:middle; font-size:9.5pt;">Ch\u1EE7 \u0111\u1EC1</th>
      <th rowspan="3" style="padding:2pt 3pt; border:${BORDER_CSS}; width:${lessonW}; text-align:center; vertical-align:middle; font-size:9.5pt;">N\u1ED9i dung/\u0110\u01A1n v\u1ECB ki\u1EBFn th\u1EE9c</th>
      <th rowspan="3" style="padding:2pt 3pt; border:${BORDER_CSS}; width:${specW}; text-align:center; vertical-align:middle; font-size:9.5pt;">M\u1EE9c \u0111\u1ED9 ki\u1EC3m tra, \u0111\xE1nh gi\xE1</th>
      <th colspan="${slotColSpan}" style="padding:2pt 3pt; border:${BORDER_CSS}; text-align:center; vertical-align:middle; font-size:9.5pt;">S\u1ED1 c\xE2u h\u1ECFi theo m\u1EE9c \u0111\u1ED9 nh\u1EADn th\u1EE9c</th>
    </tr>
    <tr style="background-color:#f2f2f2; font-weight:bold; text-align:center;">
      ${activeTypes.map(
    (t) => `<th colspan="3" data-question-type="${t.id}" style="padding:2pt 2pt; border:${BORDER_CSS}; text-align:center; vertical-align:middle; font-size:9.5pt;">${t.dangLabel}<br>(${t.shortName})</th>`
  ).join("")}
    </tr>
    <tr style="background-color:#f2f2f2; font-weight:bold; text-align:center;">
      ${activeSlots.map(
    (s) => `<th data-question-type="${s.id}" data-level="${s.levelCode}" style="padding:2pt 1.5pt; border:${BORDER_CSS}; width:${slotW}; background-color:${s.bgColor}; text-align:center; vertical-align:middle; white-space:nowrap; word-break:normal; overflow-wrap:normal; font-size:9.5pt;">${s.level === "biet" ? "Bi\u1EBFt" : s.level === "hieu" ? "Hi\u1EC3u" : "VD"}</th>`
  ).join("")}
    </tr>
  </thead>`;
}
function getFallbackLessons(data, selectedLessonIdsList) {
  const idSet = new Set(selectedLessonIdsList);
  const rows = [];
  (data.chapters || []).forEach((c) => {
    const active = (c.lessons || []).filter((l) => idSet.has(l.id));
    active.forEach(
      (l) => rows.push({
        topic: c.name,
        lesson: l.name,
        objectives: l.objectives
      })
    );
  });
  return rows;
}
function parseMatrixStructuredRows($, table, fallbackActiveTypes) {
  const incomingTypes = detectIncomingTableTypeMapping(
    $,
    table,
    "matrix",
    fallbackActiveTypes
  );
  const incomingSlotCount = incomingTypes.length * 3;
  const expectedTotalCols = 3 + incomingSlotCount + 4;
  const grid = parseTableTo2DGrid($, table);
  const rows = [];
  let lastTopicName = "";
  for (const gRow of grid) {
    if (gRow.isHeader || gRow.isFooter) continue;
    if (gRow.directCells.length === 0) continue;
    let visualCells = [...gRow.cells];
    const visualLen = visualCells.length;
    let rowTypes = incomingTypes;
    let rowSlotCount = incomingSlotCount;
    let rowExpectedCols = expectedTotalCols;
    if (visualLen === 22 && incomingTypes.length !== 5 && gRow.directCells.length >= 19) {
      rowTypes = [...QUESTION_TYPE_ORDER];
      rowSlotCount = 15;
      rowExpectedCols = 22;
    }
    const deficit = rowExpectedCols - visualLen;
    if ((deficit === 1 || deficit === 2) && gRow.directCells.length >= rowSlotCount + 1) {
      const firstText = (visualCells[0]?.el ? $(visualCells[0].el).text() : "").trim();
      const looksLikeTtNumber = /^\d+$/.test(firstText);
      if (!looksLikeTtNumber) {
        visualCells = [...Array(deficit).fill(null), ...visualCells];
      }
    }
    if (visualCells.length < 3 + rowSlotCount) continue;
    const topicText = visualCells[1]?.el ? $(visualCells[1].el).text().replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim() : "";
    if (topicText) {
      lastTopicName = topicText;
    }
    const lessonText = visualCells[2]?.el ? $(visualCells[2].el).text().replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim() : "";
    if (!lessonText && !lastTopicName) continue;
    const slotCounts = createEmptySlotMap(() => 0);
    const slotCodes = createEmptySlotMap(() => []);
    const hasEssayFallback = fallbackActiveTypes.some((t) => t.key === "essay");
    for (let tIdx = 0; tIdx < rowTypes.length; tIdx++) {
      const typeKey = rowTypes[tIdx];
      for (let lIdx = 0; lIdx < LEVEL_ORDER.length; lIdx++) {
        const levelKey = LEVEL_ORDER[lIdx].level;
        const colIdx = 3 + tIdx * 3 + lIdx;
        const cellRef = visualCells[colIdx];
        const rawText = cellRef?.el ? $(cellRef.el).text() : "";
        const tokens = parseSlotTokens(rawText);
        for (const tok of tokens) {
          const isEssayScoredToken = /\(\s*\d+(?:\.\d+)?\s*đ\s*\)/i.test(tok);
          const targetTypeKey = isEssayScoredToken && hasEssayFallback ? "essay" : typeKey;
          slotCodes[targetTypeKey][levelKey].push(tok);
          slotCounts[targetTypeKey][levelKey] += 1;
        }
      }
    }
    rows.push({
      topicName: lastTopicName || "Ch\u1EE7 \u0111\u1EC1",
      lessonName: lessonText || lastTopicName || "B\xE0i h\u1ECDc",
      slotCounts,
      slotCodes
    });
  }
  return rows;
}
function parseSpecsStructuredRows($, table, fallbackActiveTypes) {
  const incomingTypes = detectIncomingTableTypeMapping(
    $,
    table,
    "specs",
    fallbackActiveTypes
  );
  const incomingSlotCount = incomingTypes.length * 3;
  const expectedTotalCols = 4 + incomingSlotCount;
  const grid = parseTableTo2DGrid($, table);
  const rows = [];
  let lastTopicName = "";
  for (const gRow of grid) {
    if (gRow.isHeader || gRow.isFooter) continue;
    if (gRow.directCells.length === 0) continue;
    let visualCells = [...gRow.cells];
    let rowTypes = incomingTypes;
    let rowSlotCount = incomingSlotCount;
    let rowExpectedCols = expectedTotalCols;
    if (visualCells.length === 19 && incomingTypes.length !== 5 && gRow.directCells.length >= 16) {
      rowTypes = [...QUESTION_TYPE_ORDER];
      rowSlotCount = 15;
      rowExpectedCols = 19;
    }
    const deficit = rowExpectedCols - visualCells.length;
    if ((deficit === 1 || deficit === 2) && gRow.directCells.length >= rowSlotCount + 2) {
      const firstText = (visualCells[0]?.el ? $(visualCells[0].el).text() : "").trim();
      if (!/^\d+$/.test(firstText)) {
        visualCells = [...Array(deficit).fill(null), ...visualCells];
      }
    }
    if (visualCells.length < 4 + rowSlotCount) continue;
    const topicText = visualCells[1]?.el ? $(visualCells[1].el).text().replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim() : "";
    if (topicText) {
      lastTopicName = topicText;
    }
    const lessonText = visualCells[2]?.el ? $(visualCells[2].el).text().replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim() : "";
    const specHtml = visualCells[3]?.el ? ($(visualCells[3].el).html() || "").trim() : "";
    if (!lessonText && !specHtml) continue;
    const slotCodes = createEmptySlotMap(() => []);
    for (let tIdx = 0; tIdx < rowTypes.length; tIdx++) {
      const typeKey = rowTypes[tIdx];
      for (let lIdx = 0; lIdx < LEVEL_ORDER.length; lIdx++) {
        const levelKey = LEVEL_ORDER[lIdx].level;
        const colIdx = 4 + tIdx * 3 + lIdx;
        const cellRef = visualCells[colIdx];
        const rawText = cellRef?.el ? $(cellRef.el).text() : "";
        const tokens = parseSlotTokens(rawText);
        if (tokens.length > 0) {
          slotCodes[typeKey][levelKey].push(...tokens);
        }
      }
    }
    rows.push({
      topicName: lastTopicName || "Ch\u1EE7 \u0111\u1EC1",
      lessonName: lessonText || lastTopicName || "B\xE0i h\u1ECDc",
      specHtml,
      slotCodes
    });
  }
  return rows;
}
function groupRowsByContiguousTopic(rows) {
  const groups = [];
  for (const row of rows) {
    const key = normalizeMatchKey(row.topicName);
    const prev = groups[groups.length - 1];
    if (prev && normalizeMatchKey(prev.topicName) === key) {
      prev.items.push(row);
    } else {
      groups.push({ topicName: row.topicName, items: [row] });
    }
  }
  return groups;
}
function getRowQuestionTotal(slotCounts, activeTypes) {
  let total = 0;
  for (const t of activeTypes) {
    for (const lvl of LEVEL_ORDER) {
      total += slotCounts[t.key][lvl.level];
    }
  }
  return total;
}
function syncMatrixSummaryParagraph($, table, summaryText) {
  const breakdownPattern = /\d+\s*\((?:TN|ĐS|GN|ĐK|TL)\)[\s\S]*?(?:=\s*\d+\s*câu|câu)/i;
  $("p, div, span").each((_, el) => {
    const $el = $(el);
    if ($el.closest("table").length > 0) return;
    if ($el.find("table").length > 0) return;
    if ($el.hasClass("matrix-question-summary")) {
      $el.remove();
      return;
    }
    const text = $el.text().replace(/\u00a0/g, " ").trim();
    if (breakdownPattern.test(text) && text.length < 220) {
      $el.remove();
    }
  });
  const summaryHtml = `<p class="matrix-question-summary" style="text-align:right; font-family:'Times New Roman', serif; font-size:9.5pt; line-height:1.1; color:#000000; margin:4pt 0 0 0;"><strong>T\u1ED5ng s\u1ED1 c\xE2u:</strong> ${summaryText}</p>`;
  table.after(summaryHtml);
}
function reconcileMatrixHtml(matrixHtml, data, selectedLessonIdsList) {
  const activeTypes = getEffectiveActiveTypes(data.questionConfig);
  const activeTypeKeys = new Set(activeTypes.map((t) => t.key));
  const $ = cheerio.load(matrixHtml || "");
  let table = $("table").first();
  if (table.length === 0) {
    const fallbackRows = getFallbackLessons(data, selectedLessonIdsList);
    const trailingEmptyCount = activeTypes.length * 3 + 4;
    const rowsHtml = fallbackRows.map(
      (r, i) => `<tr>
          <td style="padding:2pt 3pt; border:${BORDER_CSS}; text-align:center;">${i + 1}</td>
          <td style="padding:2pt 3pt; border:${BORDER_CSS}; font-weight:bold;">${escapeHtmlText(r.topic)}</td>
          <td style="padding:2pt 3pt; border:${BORDER_CSS};">${escapeHtmlText(r.lesson)}</td>
          ${Array(trailingEmptyCount).fill(`<td style="padding:2pt 1.5pt; border:${BORDER_CSS}; text-align:center;"></td>`).join("")}
        </tr>`
    ).join("");
    const fallbackDoc = `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body><table border="1" cellspacing="0" cellpadding="0" style="border-collapse:collapse; width:100%; table-layout:fixed; font-family:'Times New Roman', serif; font-size:9.5pt;">${buildMatrixHeaderHtml(activeTypes)}<tbody>${rowsHtml}</tbody></table></body></html>`;
    return reconcileMatrixHtml(fallbackDoc, data, selectedLessonIdsList);
  }
  let rows = parseMatrixStructuredRows($, table, activeTypes);
  if (rows.length === 0) {
    const fallbackLessons = getFallbackLessons(data, selectedLessonIdsList);
    rows = fallbackLessons.map((r) => ({
      topicName: r.topic,
      lessonName: r.lesson,
      slotCounts: createEmptySlotMap(() => 0),
      slotCodes: createEmptySlotMap(() => [])
    }));
  }
  if (rows.length === 0) {
    return $.html();
  }
  for (const row of rows) {
    for (const typeKey of QUESTION_TYPE_ORDER) {
      if (!activeTypeKeys.has(typeKey)) {
        for (const lvl of LEVEL_ORDER) {
          row.slotCounts[typeKey][lvl.level] = 0;
          row.slotCodes[typeKey][lvl.level] = [];
        }
      }
    }
  }
  for (const activeT of activeTypes) {
    for (const lvl of LEVEL_ORDER) {
      const target = Math.max(0, Number(data.questionConfig?.[activeT.key]?.[lvl.level]) || 0);
      let current = rows.reduce(
        (sum, row) => sum + row.slotCounts[activeT.key][lvl.level],
        0
      );
      while (current > target) {
        let bestRow = -1;
        let maxInSlot = 0;
        for (let r = rows.length - 1; r >= 0; r--) {
          const val = rows[r].slotCounts[activeT.key][lvl.level];
          if (val > maxInSlot) {
            maxInSlot = val;
            bestRow = r;
          }
        }
        if (bestRow === -1) break;
        rows[bestRow].slotCounts[activeT.key][lvl.level]--;
        current--;
      }
      while (current < target) {
        let bestRow = 0;
        let minTotal = Infinity;
        for (let r = 0; r < rows.length; r++) {
          const rowTotal = getRowQuestionTotal(rows[r].slotCounts, activeTypes);
          if (rowTotal < minTotal) {
            minTotal = rowTotal;
            bestRow = r;
          }
        }
        rows[bestRow].slotCounts[activeT.key][lvl.level]++;
        current++;
      }
    }
  }
  const totalConfiguredQuestions = activeTypes.reduce((sum, t) => sum + t.total, 0);
  if (totalConfiguredQuestions >= rows.length) {
    const donorTypePriority = [
      "type1",
      "type2",
      "type3",
      "type4",
      "essay"
    ].filter((k) => activeTypeKeys.has(k));
    for (let r = 0; r < rows.length; r++) {
      if (getRowQuestionTotal(rows[r].slotCounts, activeTypes) > 0) continue;
      let transferred = false;
      for (const typeKey of donorTypePriority) {
        let bestDonorRow = -1;
        let bestDonorLevel = null;
        let bestScore = -1;
        for (let d = 0; d < rows.length; d++) {
          if (d === r) continue;
          const donorRowTotal = getRowQuestionTotal(rows[d].slotCounts, activeTypes);
          if (donorRowTotal < 2) continue;
          for (const lvl of LEVEL_ORDER) {
            const slotVal = rows[d].slotCounts[typeKey][lvl.level];
            if (slotVal <= 0) continue;
            const priorityScore = donorRowTotal * 10 + slotVal;
            if (priorityScore > bestScore) {
              bestScore = priorityScore;
              bestDonorRow = d;
              bestDonorLevel = lvl.level;
            }
          }
        }
        if (bestDonorRow !== -1 && bestDonorLevel) {
          rows[bestDonorRow].slotCounts[typeKey][bestDonorLevel]--;
          rows[r].slotCounts[typeKey][bestDonorLevel]++;
          transferred = true;
          break;
        }
      }
      if (!transferred) break;
    }
  }
  const essayDist = data.essayScoreDistribution || { biet: [], hieu: [], van_dung: [] };
  const essayIndices = {
    biet: 0,
    hieu: 0,
    van_dung: 0
  };
  const rowEssayPoints = new Array(rows.length).fill(0);
  for (const row of rows) {
    row.slotCodes = createEmptySlotMap(() => []);
  }
  let qCounter = 1;
  for (const activeT of activeTypes) {
    for (const lvl of LEVEL_ORDER) {
      for (let r = 0; r < rows.length; r++) {
        const count = rows[r].slotCounts[activeT.key][lvl.level];
        for (let k = 0; k < count; k++) {
          let code = `C${qCounter}`;
          if (activeT.key === "type2" || activeT.key === "type3" || activeT.key === "type4") {
            code = `C${qCounter}*`;
          } else if (activeT.key === "essay") {
            const arr = essayDist[lvl.level] || [];
            const idx = essayIndices[lvl.level]++;
            const score = typeof arr[idx] === "number" && arr[idx] > 0 ? arr[idx] : 1;
            rowEssayPoints[r] += score;
            code = `C${qCounter} (${formatScore(score)}\u0111)`;
          }
          rows[r].slotCodes[activeT.key][lvl.level].push(code);
          qCounter++;
        }
      }
    }
  }
  const colSlotTotals = createEmptySlotMap(() => 0);
  const colSlotPoints = createEmptySlotMap(() => 0);
  let grandTotalBiet = 0;
  let grandTotalHieu = 0;
  let grandTotalVd = 0;
  let grandTotalBietPts = 0;
  let grandTotalHieuPts = 0;
  let grandTotalVdPts = 0;
  const topicGroups = groupRowsByContiguousTopic(rows);
  const bodyRowsHtml = [];
  let flatRowIndex = 0;
  topicGroups.forEach((group, groupIdx) => {
    const groupSpan = group.items.length;
    group.items.forEach((row, itemIdx) => {
      const r = flatRowIndex++;
      let rowBiet = 0;
      let rowHieu = 0;
      let rowVd = 0;
      let rowPoints = rowEssayPoints[r];
      const leadingCellsHtml = itemIdx === 0 ? `<td${groupSpan > 1 ? ` rowspan="${groupSpan}"` : ""} style="padding:2pt 1.5pt; border:${BORDER_CSS}; text-align:center; vertical-align:middle; white-space:nowrap; word-break:normal; font-size:9.5pt;">${groupIdx + 1}</td><td${groupSpan > 1 ? ` rowspan="${groupSpan}"` : ""} style="padding:2pt 3pt; border:${BORDER_CSS}; text-align:left; vertical-align:middle; font-weight:bold; font-size:9.5pt;">${escapeHtmlText(group.topicName)}</td><td style="padding:2pt 3pt; border:${BORDER_CSS}; text-align:left; vertical-align:middle; font-size:9.5pt;">${escapeHtmlText(row.lessonName)}</td>` : `<td style="padding:2pt 3pt; border:${BORDER_CSS}; text-align:left; vertical-align:middle; font-size:9.5pt;">${escapeHtmlText(row.lessonName)}</td>`;
      const slotCellsHtmlParts = [];
      for (const activeT of activeTypes) {
        for (const lvl of LEVEL_ORDER) {
          const codes = row.slotCodes[activeT.key][lvl.level];
          const cnt = codes.length;
          const slotPts = computePointsForSlot(activeT.key, codes);
          colSlotTotals[activeT.key][lvl.level] += cnt;
          colSlotPoints[activeT.key][lvl.level] += slotPts;
          if (activeT.key !== "essay") rowPoints += slotPts;
          if (lvl.level === "biet") {
            rowBiet += cnt;
            grandTotalBietPts += slotPts;
          } else if (lvl.level === "hieu") {
            rowHieu += cnt;
            grandTotalHieuPts += slotPts;
          } else {
            rowVd += cnt;
            grandTotalVdPts += slotPts;
          }
          const isSingleShortCode = codes.length <= 1 && !codes[0]?.includes("(");
          const cellStyle = `padding:2pt 1.5pt; border:${BORDER_CSS}; text-align:center; vertical-align:middle; background-color:${lvl.bgColor}; font-size:9.5pt; white-space:${isSingleShortCode ? "nowrap" : "normal"}; word-break:normal; overflow-wrap:normal;`;
          slotCellsHtmlParts.push(
            `<td data-question-type="${activeT.id}" data-level="${lvl.levelCode}" style="${cellStyle}">${formatSlotCodesHtml(codes)}</td>`
          );
        }
      }
      grandTotalBiet += rowBiet;
      grandTotalHieu += rowHieu;
      grandTotalVd += rowVd;
      const summaryCellsHtml = [
        { val: rowBiet, bg: "#e0f2fe" },
        { val: rowHieu, bg: "#f0fdf4" },
        { val: rowVd, bg: "#fefce8" }
      ].map(
        (item) => `<td style="padding:2pt 1.5pt; border:${BORDER_CSS}; text-align:center; vertical-align:middle; font-weight:bold; background-color:${item.bg}; white-space:nowrap; word-break:normal; font-size:9.5pt;">${item.val}</td>`
      ).join("");
      const pctCellHtml = `<td style="padding:2pt 1.5pt; border:${BORDER_CSS}; text-align:center; vertical-align:middle; font-weight:bold; white-space:nowrap; word-break:normal; font-size:9.5pt;">${formatPercent(rowPoints, 10)}</td>`;
      bodyRowsHtml.push(
        `<tr>${leadingCellsHtml}${slotCellsHtmlParts.join("")}${summaryCellsHtml}${pctCellHtml}</tr>`
      );
    });
  });
  const grandTotalQuestions = grandTotalBiet + grandTotalHieu + grandTotalVd;
  const grandTotalPoints = grandTotalBietPts + grandTotalHieuPts + grandTotalVdPts;
  const actualCountsByType = {};
  const activeTypePoints = [];
  for (const activeT of activeTypes) {
    const typeCount = colSlotTotals[activeT.key].biet + colSlotTotals[activeT.key].hieu + colSlotTotals[activeT.key].van_dung;
    const typePts = colSlotPoints[activeT.key].biet + colSlotPoints[activeT.key].hieu + colSlotPoints[activeT.key].van_dung;
    actualCountsByType[activeT.key] = typeCount;
    activeTypePoints.push(typePts);
  }
  const footerRow1 = `<tr style="background-color:#f9f9f9; font-weight:bold; text-align:center;">
    <td colspan="3" style="padding:2pt 3pt; border:${BORDER_CSS}; text-align:right; vertical-align:middle; font-weight:bold; font-size:9.5pt;">T\u1ED5ng s\u1ED1 c\xE2u</td>
    ${activeTypes.map(
    (activeT) => LEVEL_ORDER.map(
      (lvl) => `<td style="padding:2pt 1.5pt; border:${BORDER_CSS}; text-align:center; vertical-align:middle; background-color:${lvl.bgColor}; white-space:nowrap; font-size:9.5pt;">${colSlotTotals[activeT.key][lvl.level]}</td>`
    ).join("")
  ).join("")}
    <td style="padding:2pt 1.5pt; border:${BORDER_CSS}; text-align:center; vertical-align:middle; background-color:#e0f2fe; white-space:nowrap; font-size:9.5pt;">${grandTotalBiet}</td>
    <td style="padding:2pt 1.5pt; border:${BORDER_CSS}; text-align:center; vertical-align:middle; background-color:#f0fdf4; white-space:nowrap; font-size:9.5pt;">${grandTotalHieu}</td>
    <td style="padding:2pt 1.5pt; border:${BORDER_CSS}; text-align:center; vertical-align:middle; background-color:#fefce8; white-space:nowrap; font-size:9.5pt;">${grandTotalVd}</td>
    <td style="padding:2pt 1.5pt; border:${BORDER_CSS}; text-align:center; vertical-align:middle; white-space:nowrap; font-size:9.5pt;">${grandTotalQuestions}</td>
  </tr>`;
  const footerRow2 = `<tr style="background-color:#f9f9f9; font-weight:bold; text-align:center;">
    <td colspan="3" style="padding:2pt 3pt; border:${BORDER_CSS}; text-align:right; vertical-align:middle; font-weight:bold; font-size:9.5pt;">T\u1ED5ng \u0111i\u1EC3m</td>
    ${activeTypePoints.map(
    (pts) => `<td colspan="3" style="padding:2pt 1.5pt; border:${BORDER_CSS}; text-align:center; vertical-align:middle; white-space:nowrap; font-size:9.5pt;">${formatScore(pts)}</td>`
  ).join("")}
    <td style="padding:2pt 1.5pt; border:${BORDER_CSS}; text-align:center; vertical-align:middle; background-color:#e0f2fe; white-space:nowrap; font-size:9.5pt;">${formatScore(grandTotalBietPts)}</td>
    <td style="padding:2pt 1.5pt; border:${BORDER_CSS}; text-align:center; vertical-align:middle; background-color:#f0fdf4; white-space:nowrap; font-size:9.5pt;">${formatScore(grandTotalHieuPts)}</td>
    <td style="padding:2pt 1.5pt; border:${BORDER_CSS}; text-align:center; vertical-align:middle; background-color:#fefce8; white-space:nowrap; font-size:9.5pt;">${formatScore(grandTotalVdPts)}</td>
    <td style="padding:2pt 1.5pt; border:${BORDER_CSS}; text-align:center; vertical-align:middle; white-space:nowrap; font-size:9.5pt;">${formatScore(grandTotalPoints)}</td>
  </tr>`;
  const footerRow3 = `<tr style="background-color:#f9f9f9; font-weight:bold; text-align:center;">
    <td colspan="3" style="padding:2pt 3pt; border:${BORDER_CSS}; text-align:right; vertical-align:middle; font-weight:bold; font-size:9.5pt;">T\u1EC9 l\u1EC7 %</td>
    ${activeTypePoints.map(
    (pts) => `<td colspan="3" style="padding:2pt 1.5pt; border:${BORDER_CSS}; text-align:center; vertical-align:middle; white-space:nowrap; font-size:9.5pt;">${formatPercent(pts, grandTotalPoints || 10)}</td>`
  ).join("")}
    <td style="padding:2pt 1.5pt; border:${BORDER_CSS}; text-align:center; vertical-align:middle; background-color:#e0f2fe; white-space:nowrap; font-size:9.5pt;">${formatPercent(grandTotalBietPts, grandTotalPoints || 10)}</td>
    <td style="padding:2pt 1.5pt; border:${BORDER_CSS}; text-align:center; vertical-align:middle; background-color:#f0fdf4; white-space:nowrap; font-size:9.5pt;">${formatPercent(grandTotalHieuPts, grandTotalPoints || 10)}</td>
    <td style="padding:2pt 1.5pt; border:${BORDER_CSS}; text-align:center; vertical-align:middle; background-color:#fefce8; white-space:nowrap; font-size:9.5pt;">${formatPercent(grandTotalVdPts, grandTotalPoints || 10)}</td>
    <td style="padding:2pt 1.5pt; border:${BORDER_CSS}; text-align:center; vertical-align:middle; white-space:nowrap; font-size:9.5pt;">100%</td>
  </tr>`;
  table.attr("border", "1");
  table.attr("cellspacing", "0");
  table.attr("cellpadding", "0");
  table.attr(
    "style",
    `border-collapse:collapse; border-spacing:0; width:100%; table-layout:fixed; font-family:'Times New Roman', serif; font-size:9.5pt; line-height:1.0; color:#000000; border:${BORDER_CSS};`
  );
  table.html(
    `${buildColgroupHtml(getMatrixColWidths(activeTypes.length))}${buildMatrixHeaderHtml(activeTypes)}<tbody>${bodyRowsHtml.join("")}${footerRow1}${footerRow2}${footerRow3}</tbody>`
  );
  const dynamicSummaryText = formatActiveQuestionSummary(activeTypes, actualCountsByType);
  syncMatrixSummaryParagraph($, table, dynamicSummaryText);
  return $.html();
}
function buildFallbackSpecHtmlForLesson(lessonName, data) {
  const targetKey = normalizeMatchKey(lessonName);
  for (const ch of data.chapters || []) {
    for (const l of ch.lessons || []) {
      const lk = normalizeMatchKey(l.name);
      if (lk === targetKey || lk.includes(targetKey) || targetKey.includes(lk)) {
        const b = l.objectives?.biet?.trim() || `Nh\u1EADn bi\u1EBFt \u0111\u01B0\u1EE3c c\xE1c ki\u1EBFn th\u1EE9c c\u01A1 b\u1EA3n c\u1EE7a ${l.name}.`;
        const h = l.objectives?.hieu?.trim() || `Hi\u1EC3u v\xE0 gi\u1EA3i th\xEDch \u0111\u01B0\u1EE3c n\u1ED9i dung tr\u1ECDng t\xE2m c\u1EE7a ${l.name}.`;
        const v = l.objectives?.van_dung?.trim() || `V\u1EADn d\u1EE5ng \u0111\u01B0\u1EE3c ki\u1EBFn th\u1EE9c c\u1EE7a ${l.name} v\xE0o b\xE0i t\u1EADp v\xE0 th\u1EF1c ti\u1EC5n.`;
        return `<strong>Bi\u1EBFt:</strong> ${escapeHtmlText(b)}<br/><strong>Hi\u1EC3u:</strong> ${escapeHtmlText(h)}<br/><strong>V\u1EADn d\u1EE5ng:</strong> ${escapeHtmlText(v)}`;
      }
    }
  }
  return `<strong>Bi\u1EBFt:</strong> Nh\u1EADn bi\u1EBFt \u0111\u01B0\u1EE3c c\xE1c ki\u1EBFn th\u1EE9c c\u01A1 b\u1EA3n c\u1EE7a ${escapeHtmlText(lessonName)}.<br/><strong>Hi\u1EC3u:</strong> Hi\u1EC3u v\xE0 gi\u1EA3i th\xEDch \u0111\u01B0\u1EE3c n\u1ED9i dung tr\u1ECDng t\xE2m c\u1EE7a ${escapeHtmlText(lessonName)}.<br/><strong>V\u1EADn d\u1EE5ng:</strong> V\u1EADn d\u1EE5ng \u0111\u01B0\u1EE3c ki\u1EBFn th\u1EE9c c\u1EE7a ${escapeHtmlText(lessonName)} v\xE0o t\xECnh hu\u1ED1ng th\u1EF1c t\u1EBF.`;
}
function reconcileSpecsHtml(specsHtml, matrixHtml, data) {
  const activeTypes = getEffectiveActiveTypes(data.questionConfig);
  const $m = cheerio.load(matrixHtml || "");
  const mTable = $m("table").first();
  const mRows = mTable.length > 0 ? parseMatrixStructuredRows($m, mTable, activeTypes) : [];
  const $s = cheerio.load(specsHtml || "");
  const sTable = $s("table").first();
  if (sTable.length === 0) {
    return specsHtml;
  }
  const parsedSpecRows = parseSpecsStructuredRows($s, sTable, activeTypes);
  const finalRows = [];
  if (mRows.length > 0) {
    const usedSpecIndices = /* @__PURE__ */ new Set();
    const findBestSpecRow = (lessonName, fallbackIdx) => {
      const targetKey = normalizeMatchKey(lessonName);
      for (let i = 0; i < parsedSpecRows.length; i++) {
        if (usedSpecIndices.has(i)) continue;
        if (normalizeMatchKey(parsedSpecRows[i].lessonName) === targetKey) {
          usedSpecIndices.add(i);
          return parsedSpecRows[i];
        }
      }
      for (let i = 0; i < parsedSpecRows.length; i++) {
        if (usedSpecIndices.has(i)) continue;
        const sk = normalizeMatchKey(parsedSpecRows[i].lessonName);
        if (sk && targetKey && (sk.includes(targetKey) || targetKey.includes(sk))) {
          usedSpecIndices.add(i);
          return parsedSpecRows[i];
        }
      }
      if (fallbackIdx < parsedSpecRows.length && !usedSpecIndices.has(fallbackIdx)) {
        usedSpecIndices.add(fallbackIdx);
        return parsedSpecRows[fallbackIdx];
      }
      for (let i = 0; i < parsedSpecRows.length; i++) {
        if (!usedSpecIndices.has(i)) {
          usedSpecIndices.add(i);
          return parsedSpecRows[i];
        }
      }
      return null;
    };
    mRows.forEach((mRow, idx) => {
      const matched = findBestSpecRow(mRow.lessonName, idx);
      const specHtml = matched && matched.specHtml.trim().length > 0 ? matched.specHtml : buildFallbackSpecHtmlForLesson(mRow.lessonName, data);
      finalRows.push({
        topicName: mRow.topicName,
        lessonName: mRow.lessonName,
        specHtml,
        slotCodes: mRow.slotCodes
      });
    });
  } else if (parsedSpecRows.length > 0) {
    parsedSpecRows.forEach((sRow) => {
      finalRows.push({
        topicName: sRow.topicName,
        lessonName: sRow.lessonName,
        specHtml: sRow.specHtml || buildFallbackSpecHtmlForLesson(sRow.lessonName, data),
        slotCodes: sRow.slotCodes
      });
    });
  } else {
    return $s.html();
  }
  const colSlotTotals = createEmptySlotMap(() => 0);
  const colSlotPoints = createEmptySlotMap(() => 0);
  const topicGroups = groupRowsByContiguousTopic(finalRows);
  const bodyRowsHtml = [];
  topicGroups.forEach((group, groupIdx) => {
    const groupSpan = group.items.length;
    group.items.forEach((row, itemIdx) => {
      const leadingCellsHtml = itemIdx === 0 ? `<td${groupSpan > 1 ? ` rowspan="${groupSpan}"` : ""} style="padding:2pt 1.5pt; border:${BORDER_CSS}; text-align:center; vertical-align:middle; white-space:nowrap; word-break:normal; font-size:9.5pt;">${groupIdx + 1}</td><td${groupSpan > 1 ? ` rowspan="${groupSpan}"` : ""} style="padding:2pt 3pt; border:${BORDER_CSS}; text-align:left; vertical-align:top; font-weight:bold; word-break:normal; overflow-wrap:break-word; white-space:normal; font-size:9.5pt;">${escapeHtmlText(group.topicName)}</td><td style="padding:2pt 3pt; border:${BORDER_CSS}; text-align:left; vertical-align:top; word-break:normal; overflow-wrap:break-word; white-space:normal; font-size:9.5pt;">${escapeHtmlText(row.lessonName)}</td><td style="padding:2pt 3pt; border:${BORDER_CSS}; text-align:justify; vertical-align:top; word-break:normal; overflow-wrap:break-word; white-space:normal; line-height:1.1; font-size:9.5pt;">${row.specHtml}</td>` : `<td style="padding:2pt 3pt; border:${BORDER_CSS}; text-align:left; vertical-align:top; word-break:normal; overflow-wrap:break-word; white-space:normal; font-size:9.5pt;">${escapeHtmlText(row.lessonName)}</td><td style="padding:2pt 3pt; border:${BORDER_CSS}; text-align:justify; vertical-align:top; word-break:normal; overflow-wrap:break-word; white-space:normal; line-height:1.1; font-size:9.5pt;">${row.specHtml}</td>`;
      const slotCellsHtmlParts = [];
      for (const activeT of activeTypes) {
        for (const lvl of LEVEL_ORDER) {
          const codes = row.slotCodes[activeT.key][lvl.level] || [];
          const cnt = codes.length;
          colSlotTotals[activeT.key][lvl.level] += cnt;
          colSlotPoints[activeT.key][lvl.level] += computePointsForSlot(activeT.key, codes);
          const isSingleShortCode = codes.length <= 1 && !codes[0]?.includes("(");
          const cellStyle = `padding:2pt 1.5pt; border:${BORDER_CSS}; text-align:center; vertical-align:middle; background-color:${lvl.bgColor}; font-size:9.5pt; white-space:${isSingleShortCode ? "nowrap" : "normal"}; word-break:normal; overflow-wrap:normal;`;
          slotCellsHtmlParts.push(
            `<td data-question-type="${activeT.id}" data-level="${lvl.levelCode}" style="${cellStyle}">${formatSlotCodesHtml(codes)}</td>`
          );
        }
      }
      bodyRowsHtml.push(`<tr>${leadingCellsHtml}${slotCellsHtmlParts.join("")}</tr>`);
    });
  });
  const activeTypePoints = activeTypes.map(
    (activeT) => colSlotPoints[activeT.key].biet + colSlotPoints[activeT.key].hieu + colSlotPoints[activeT.key].van_dung
  );
  const grandTotalPoints = activeTypePoints.reduce((a, b) => a + b, 0) || 10;
  const footerRow1 = `<tr style="background-color:#f9f9f9; font-weight:bold; text-align:center;">
    <td colspan="4" style="padding:2pt 3pt; border:${BORDER_CSS}; text-align:right; vertical-align:middle; font-weight:bold; background-color:#f9f9f9; font-size:9.5pt;">T\u1ED5ng s\u1ED1 c\xE2u</td>
    ${activeTypes.map(
    (activeT) => LEVEL_ORDER.map(
      (lvl) => `<td style="padding:2pt 1.5pt; border:${BORDER_CSS}; text-align:center; vertical-align:middle; background-color:${lvl.bgColor}; white-space:nowrap; font-size:9.5pt;">${colSlotTotals[activeT.key][lvl.level]}</td>`
    ).join("")
  ).join("")}
  </tr>`;
  const footerRow2 = `<tr style="background-color:#f9f9f9; font-weight:bold; text-align:center;">
    <td colspan="4" style="padding:2pt 3pt; border:${BORDER_CSS}; text-align:right; vertical-align:middle; font-weight:bold; background-color:#f9f9f9; font-size:9.5pt;">T\u1ED5ng \u0111i\u1EC3m</td>
    ${activeTypePoints.map(
    (pts) => `<td colspan="3" style="padding:2pt 1.5pt; border:${BORDER_CSS}; text-align:center; vertical-align:middle; white-space:nowrap; font-size:9.5pt;">${formatScore(pts)}</td>`
  ).join("")}
  </tr>`;
  const footerRow3 = `<tr style="background-color:#f9f9f9; font-weight:bold; text-align:center;">
    <td colspan="4" style="padding:2pt 3pt; border:${BORDER_CSS}; text-align:right; vertical-align:middle; font-weight:bold; background-color:#f9f9f9; font-size:9.5pt;">T\u1EC9 l\u1EC7 %</td>
    ${activeTypePoints.map(
    (pts) => `<td colspan="3" style="padding:2pt 1.5pt; border:${BORDER_CSS}; text-align:center; vertical-align:middle; white-space:nowrap; font-size:9.5pt;">${formatPercent(pts, grandTotalPoints)}</td>`
  ).join("")}
  </tr>`;
  sTable.attr("border", "1");
  sTable.attr("cellspacing", "0");
  sTable.attr("cellpadding", "0");
  sTable.attr(
    "style",
    `border-collapse:collapse; border-spacing:0; width:100%; table-layout:fixed; font-family:'Times New Roman', serif; font-size:9.5pt; line-height:1.0; color:#000000; border:${BORDER_CSS};`
  );
  sTable.html(
    `${buildColgroupHtml(getSpecsColWidths(activeTypes.length))}${buildSpecsHeaderHtml(activeTypes)}<tbody>${bodyRowsHtml.join("")}${footerRow1}${footerRow2}${footerRow3}</tbody>`
  );
  return $s.html();
}
function extractLevelRequirementFromSpecCell(rawText, level) {
  const normalized = rawText.replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
  if (!normalized) return "";
  const patterns = {
    biet: /(?:Nhận\s*biết|Biết)\s*[:：]\s*([\s\S]*?)(?=(?:Thông\s*hiểu|Hiểu|Vận\s*dụng(?:\s*cao)?)\s*[:：]|$)/i,
    hieu: /(?:Thông\s*hiểu|Hiểu)\s*[:：]\s*([\s\S]*?)(?=(?:Vận\s*dụng(?:\s*cao)?)\s*[:：]|$)/i,
    van_dung: /(?:Vận\s*dụng(?:\s*cao)?)\s*[:：]\s*([\s\S]*?)$/i
  };
  const match = normalized.match(patterns[level]);
  if (match && match[1]) {
    const extracted = match[1].trim();
    if (extracted.length > 0) return extracted;
  }
  return normalized;
}
function extractSpecsManifest(specsHtml, data) {
  const $ = cheerio.load(specsHtml || "");
  const table = $("table").first();
  if (table.length === 0) return [];
  const activeTypes = getEffectiveActiveTypes(data.questionConfig);
  const specRows = parseSpecsStructuredRows($, table, activeTypes);
  const entries = [];
  for (const activeT of activeTypes) {
    for (const lvl of LEVEL_ORDER) {
      for (const sRow of specRows) {
        const tokens = sRow.slotCodes[activeT.key][lvl.level] || [];
        if (tokens.length === 0) continue;
        const specPlainText = cheerio.load(`<div>${sRow.specHtml}</div>`)("div").text().replace(/\s+/g, " ").trim();
        const specRequirement = extractLevelRequirementFromSpecCell(
          specPlainText,
          lvl.level
        );
        tokens.forEach((tok) => {
          const numMatch = tok.match(/\d+/);
          const num = numMatch ? parseInt(numMatch[0], 10) : 0;
          const scoreMatch = tok.match(/(\d+(?:\.\d+)?)\s*đ/i);
          let score = 0.25;
          if (activeT.key === "type1") score = 0.25;
          else if (activeT.key === "type2" || activeT.key === "type3" || activeT.key === "type4") {
            score = 1;
          } else if (activeT.key === "essay") {
            score = scoreMatch ? parseFloat(scoreMatch[1]) : 1;
          }
          entries.push({
            num,
            code: tok,
            type: activeT.key,
            level: lvl.level,
            levelCode: lvl.levelCode,
            levelLabel: lvl.levelLabel,
            lessonName: sRow.lessonName,
            topicName: sRow.topicName,
            score,
            specRequirement
          });
        });
      }
    }
  }
  if (entries.every((e) => e.num > 0)) {
    entries.sort((a, b) => a.num - b.num);
  }
  const essayDist = data.essayScoreDistribution;
  if (essayDist) {
    const idxMap = {
      biet: 0,
      hieu: 0,
      van_dung: 0
    };
    entries.forEach((entry) => {
      if (entry.type === "essay") {
        const arr = essayDist[entry.level] || [];
        const i = idxMap[entry.level]++;
        if (typeof arr[i] === "number" && arr[i] > 0) {
          entry.score = arr[i];
        }
      }
    });
  }
  return entries;
}
function generateBalancedLetters(n) {
  const letters = ["A", "B", "C", "D"];
  if (n <= 0) return [];
  const pool = [];
  const offset = Math.floor(Math.random() * 4);
  for (let i = 0; i < n; i++) {
    pool.push(letters[(i + offset) % 4]);
  }
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  if (n >= 4) {
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 2; i < pool.length; i++) {
        if (pool[i] === pool[i - 1] && pool[i] === pool[i - 2]) {
          const swapIdx = pool.findIndex(
            (ch, idx) => ch !== pool[i] && idx !== i && (idx === 0 || pool[idx - 1] !== pool[i]) && (idx === pool.length - 1 || pool[idx + 1] !== pool[i])
          );
          if (swapIdx !== -1) {
            [pool[i], pool[swapIdx]] = [pool[swapIdx], pool[i]];
          }
        }
      }
    }
  }
  return pool;
}
function isOrderSensitiveMcq(options) {
  const joined = Object.values(options).join(" ").toLowerCase();
  return /cả\s*(a|b|c|2|hai|3|ba|4|bốn|phương án|đáp án)/i.test(joined) || /tất cả\s*(các|đều|đáp án|phương án|ý trên)/i.test(joined) || /a\s*(,|và)\s*b/i.test(joined) || /b\s*(,|và)\s*c/i.test(joined) || /a\s*(,|và)\s*c/i.test(joined) || /không có đáp án nào/i.test(joined) || /câu [a-d] đúng/i.test(joined);
}
function normalizeExamHeaderHtml($, examType) {
  const headerTable = $("table.header-table").first();
  if (headerTable.length === 0) return;
  const firstRow = headerTable.find("tr").first();
  const tds = firstRow.children("td, th");
  if (tds.length < 2) return;
  const leftTd = $(tds[0]);
  const rightTd = $(tds[1]);
  const leftText = leftTd.text();
  if (/\.{3,}/.test(leftText) || /TRƯỜNG|Họ và tên/i.test(leftText)) {
    const schoolMatch = leftText.match(/TRƯỜNG\s+([^\n\rL]+)/i);
    const rawSchool = schoolMatch ? schoolMatch[1].replace(/\.+/g, "").trim() : "";
    const schoolValue = rawSchool && !/^THCS$/i.test(rawSchool) && !/^THPT$/i.test(rawSchool) ? "" : "";
    const leftHtml = `
      <table border="0" cellpadding="0" cellspacing="0" class="header-fill-table" style="width:100%; border:none !important; border-collapse:collapse;">
        <tr>
          <td style="border:none !important; width:1%; white-space:nowrap; font-weight:bold; padding:2px 6px 2px 0; text-align:left !important;">TR\u01AF\u1EDCNG THCS</td>
          <td class="header-dotted-cell" style="border:none !important; border-bottom:1pt dotted #000 !important; padding:2px 0; text-align:left !important;">${schoolValue || "&nbsp;"}</td>
        </tr>
        <tr>
          <td style="border:none !important; width:1%; white-space:nowrap; padding:2px 6px 2px 0; text-align:left !important;">L\u1EDBp:</td>
          <td class="header-dotted-cell" style="border:none !important; border-bottom:1pt dotted #000 !important; padding:2px 0; text-align:left !important;">&nbsp;</td>
        </tr>
        <tr>
          <td style="border:none !important; width:1%; white-space:nowrap; padding:2px 6px 2px 0; text-align:left !important;">H\u1ECD v\xE0 t\xEAn:</td>
          <td class="header-dotted-cell" style="border:none !important; border-bottom:1pt dotted #000 !important; padding:2px 0; text-align:left !important;">&nbsp;</td>
        </tr>
      </table>`;
    leftTd.html(leftHtml);
    leftTd.attr("style", "width:45%; border:none !important; padding:2px 10px 2px 0; vertical-align:top;");
  }
  let rightHtml = rightTd.html() || "";
  if (/\.{3,}/.test(rightHtml)) {
    const label = examType ? examType.toUpperCase() : "\u0110\u1ECANH K\u1EF2";
    rightHtml = rightHtml.replace(/BÀI KIỂM TRA\s*\.{3,}/gi, `B\xC0I KI\u1EC2M TRA ${label}`);
    rightHtml = rightHtml.replace(/\.{4,}/g, label);
    rightTd.html(rightHtml);
  }
  rightTd.attr("style", "width:55%; border:none !important; padding:2px 0 2px 10px; vertical-align:top; text-align:center !important;");
}
function rebalancePart1McqHtml($, expectedPart1Count) {
  if (expectedPart1Count <= 0) return;
  const fullHtml = $.html();
  const keyMarkerIdx = fullHtml.search(/HƯỚNG DẪN CHẤM/i);
  if (keyMarkerIdx === -1) return;
  const allTables = $("table").toArray();
  let answerKeyTable = null;
  const answerLettersByQ = /* @__PURE__ */ new Map();
  const answerCellsByQ = /* @__PURE__ */ new Map();
  for (const tbl of allTables) {
    const tblHtml = $.html(tbl);
    const tblIdx = fullHtml.indexOf(tblHtml);
    if (tblIdx === -1 || tblIdx < keyMarkerIdx) continue;
    const rows = $(tbl).find("tr").toArray();
    let matchedInThisTable = false;
    for (let r = 0; r < rows.length - 1; r++) {
      const topCells = $(rows[r]).children("td, th").toArray();
      const botCells = $(rows[r + 1]).children("td, th").toArray();
      if (topCells.length !== botCells.length || topCells.length < 2) continue;
      let pairMatches = 0;
      for (let c = 0; c < topCells.length; c++) {
        const qTxt = $(topCells[c]).text().trim().replace(/^(?:Câu|C)\s*/i, "");
        const aTxt = $(botCells[c]).text().trim().toUpperCase();
        if (/^\d+$/.test(qTxt) && /^[A-D]$/.test(aTxt)) {
          const qNum = parseInt(qTxt, 10);
          if (qNum >= 1 && qNum <= expectedPart1Count + 2) {
            answerLettersByQ.set(qNum, aTxt);
            answerCellsByQ.set(qNum, botCells[c]);
            pairMatches++;
          }
        }
      }
      if (pairMatches >= 2) {
        matchedInThisTable = true;
      }
    }
    if (matchedInThisTable) {
      answerKeyTable = tbl;
    }
  }
  if (!answerKeyTable || answerLettersByQ.size === 0) return;
  const qNums = Array.from(answerLettersByQ.keys()).filter((n) => n >= 1 && n <= expectedPart1Count).sort((a, b) => a - b);
  if (qNums.length < 4) return;
  const targetPool = generateBalancedLetters(qNums.length);
  const bodyChildren = $("body").children().toArray();
  const rootNodes = bodyChildren.length > 0 ? bodyChildren : $.root().children().toArray();
  const blockNodes = [];
  let reachedKey = false;
  const walk = (el) => {
    if (reachedKey) return;
    const tag = el.tagName?.toLowerCase();
    if (!tag) return;
    const text = $(el).text().trim();
    if (/^HƯỚNG DẪN CHẤM/i.test(text) && ["h1", "h2", "h3", "h4", "p", "div"].includes(tag)) {
      reachedKey = true;
      return;
    }
    if (tag === "p" || tag === "li") {
      blockNodes.push(el);
      return;
    }
    const children = $(el).children().toArray();
    if (tag === "div" && children.length === 0) {
      blockNodes.push(el);
      return;
    }
    if (tag === "div" && /^(?:Câu|C)\s*\d+/i.test(text) && !$(el).find("div, p, table").length) {
      blockNodes.push(el);
      return;
    }
    for (const ch of children) {
      walk(ch);
      if (reachedKey) break;
    }
  };
  rootNodes.forEach(walk);
  let currentQ = null;
  const optionNodesByQ = /* @__PURE__ */ new Map();
  for (const node of blockNodes) {
    const txt = $(node).text().replace(/\u00a0/g, " ").trim();
    const qMatch = txt.match(/^(?:Câu|C)\s*(\d+)(?:\s*[\.\:\(]|\s*$)/i);
    if (qMatch) {
      const qn = parseInt(qMatch[1], 10);
      currentQ = qn <= expectedPart1Count ? qn : null;
      continue;
    }
    if (currentQ !== null && currentQ <= expectedPart1Count) {
      const singleOpt = txt.match(/^([A-D])\s*[\.\)]\s+([\s\S]+)$/);
      if (singleOpt) {
        const letter = singleOpt[1];
        const strippedScratch = singleOpt[2].replace(
          /\[SCRATCH\][\s\S]*?\[\/SCRATCH\]/gi,
          " "
        );
        const hasOtherInline = /\s+[B-D]\s*[\.\)]\s+/.test(strippedScratch);
        if (!hasOtherInline) {
          const map = optionNodesByQ.get(currentQ) || {};
          if (!map[letter]) {
            map[letter] = node;
            optionNodesByQ.set(currentQ, map);
          }
        }
      }
    }
  }
  const extractOptionBodyHtml = (el, letter) => {
    const rawHtml = ($(el).html() || "").trim();
    const cleaned = rawHtml.replace(
      new RegExp(`^(?:<(?:b|strong|span)[^>]*>\\s*)*${letter}\\s*[\\.\\)]\\s*(?:<\\/(?:b|strong|span)>\\s*)*`, "i"),
      ""
    );
    return cleaned.trim();
  };
  qNums.forEach((qNum, idx) => {
    const currentAns = answerLettersByQ.get(qNum);
    const targetAns = targetPool[idx];
    const optMap = optionNodesByQ.get(qNum);
    if (!currentAns || !targetAns || !optMap) return;
    if (!optMap.A || !optMap.B || !optMap.C || !optMap.D) return;
    if (currentAns === targetAns) return;
    const optionTexts = {
      A: $(optMap.A).text(),
      B: $(optMap.B).text(),
      C: $(optMap.C).text(),
      D: $(optMap.D).text()
    };
    if (isOrderSensitiveMcq(optionTexts)) {
      return;
    }
    const bodies = {
      A: extractOptionBodyHtml(optMap.A, "A"),
      B: extractOptionBodyHtml(optMap.B, "B"),
      C: extractOptionBodyHtml(optMap.C, "C"),
      D: extractOptionBodyHtml(optMap.D, "D")
    };
    const others = ["A", "B", "C", "D"].filter(
      (l) => l !== currentAns && l !== targetAns
    );
    const newBodies = { ...bodies };
    newBodies[targetAns] = bodies[currentAns];
    newBodies[currentAns] = bodies[targetAns];
    if (others.length === 2 && Math.random() > 0.5) {
      newBodies[others[0]] = bodies[others[1]];
      newBodies[others[1]] = bodies[others[0]];
    }
    ["A", "B", "C", "D"].forEach((letter) => {
      $(optMap[letter]).html(`<b>${letter}.</b> ${newBodies[letter]}`);
    });
    const keyCell = answerCellsByQ.get(qNum);
    if (keyCell) {
      $(keyCell).text(targetAns);
    }
  });
}
function syncExamLevelTagsAndStudentGrid($, manifest, data) {
  const warnings = [];
  if (manifest.length === 0) return warnings;
  const manifestByNum = /* @__PURE__ */ new Map();
  manifest.forEach((m) => manifestByNum.set(m.num, m));
  const type1Count = data.questionConfig.type1.biet + data.questionConfig.type1.hieu + data.questionConfig.type1.van_dung;
  if (type1Count > 0 && data.examFormat !== "omr-sheet") {
    const tables = $("table").toArray();
    for (const tbl of tables) {
      const $tbl = $(tbl);
      const rows = $tbl.find("tr").toArray();
      if (rows.length !== 2) continue;
      const r0Text = $(rows[0]).text();
      const r1Text = $(rows[1]).text();
      if (/câu/i.test(r0Text) && /đáp án/i.test(r1Text)) {
        const currentCols = $(rows[0]).children("td, th").length - 1;
        if (currentCols > 0 && currentCols !== type1Count) {
          const headers = Array.from(
            { length: type1Count },
            (_, i) => `<th style="border:1px solid black; padding:4px; text-align:center;">${i + 1}</th>`
          ).join("");
          const blanks = Array.from(
            { length: type1Count },
            () => `<td style="border:1px solid black; padding:8px; text-align:center;">&nbsp;</td>`
          ).join("");
          $tbl.html(
            `<tbody><tr><th style="border:1px solid black; padding:4px; text-align:center;">C\xE2u</th>${headers}</tr><tr><td style="border:1px solid black; padding:8px; text-align:center; font-weight:bold;">\u0110\xE1p \xE1n</td>${blanks}</tr></tbody>`
          );
        }
        break;
      }
    }
  }
  const foundQuestionNums = /* @__PURE__ */ new Set();
  let reachedKey = false;
  const nodesToCheck = $("p, div, h3, h4, li").toArray();
  for (const el of nodesToCheck) {
    if (reachedKey) break;
    const $el = $(el);
    if (el.tagName.toLowerCase() === "div" && $el.children("p, div").length > 0) {
      continue;
    }
    const text = $el.text().trim();
    if (/^HƯỚNG DẪN CHẤM/i.test(text)) {
      reachedKey = true;
      break;
    }
    const qMatch = text.match(/^(?:Câu|C)\s*(\d+)(?:\s*[\.\:\(]|\s*$)/i);
    if (!qMatch) continue;
    const qNum = parseInt(qMatch[1], 10);
    foundQuestionNums.add(qNum);
    const specEntry = manifestByNum.get(qNum);
    if (!specEntry) continue;
    const lessonShortMatch = specEntry.lessonName.match(/(Bài\s*\d+[a-z]?|Chủ đề\s*\d+[a-z]?)/i);
    const shortLesson = lessonShortMatch ? lessonShortMatch[1] : specEntry.lessonName.slice(0, 35);
    const html = $el.html() || "";
    const tagRegex = /\(\s*(NB|TH|VD|VDC)(?:\s*[-–]\s*([^)]+))?\s*\)/i;
    if (tagRegex.test(html)) {
      const updated = html.replace(tagRegex, (_m, _lvl, existingLesson) => {
        const cleanLesson = shortLesson || (existingLesson ? existingLesson.trim() : "");
        return cleanLesson ? `(${specEntry.levelCode} - ${cleanLesson})` : `(${specEntry.levelCode})`;
      });
      $el.html(updated);
    }
  }
  if (foundQuestionNums.size > 0 && foundQuestionNums.size !== manifest.length) {
    warnings.push(
      `S\u1ED1 l\u01B0\u1EE3ng c\xE2u h\u1ECFi nh\u1EADn di\u1EC7n \u0111\u01B0\u1EE3c trong \u0111\u1EC1 (${foundQuestionNums.size}) kh\xE1c v\u1EDBi Ma tr\u1EADn (${manifest.length}).`
    );
  }
  return warnings;
}
function normalizeExamSectionRomanNumerals($, config) {
  const activeTypes = getActiveQuestionTypes(config);
  if (activeTypes.length === 0) return;
  const activeByKey = /* @__PURE__ */ new Map();
  activeTypes.forEach((t) => activeByKey.set(t.key, t));
  const candidates = $("h1, h2, h3, h4, p, div, strong, b, span").toArray();
  for (const el of candidates) {
    const $el = $(el);
    const tag = el.tagName?.toLowerCase();
    if ((tag === "div" || tag === "p") && $el.children("h1, h2, h3, h4, p, div, table").length > 0) {
      continue;
    }
    const txt = $el.text().replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
    if (!txt || txt.length > 160) continue;
    const secMatch = txt.match(/^(PHẦN|Phần)\s+([IVX]+)\b([\s\.\:\-–]+)?(.*)$/i);
    if (!secMatch) continue;
    const restText = secMatch[4] || "";
    const inferredType = inferQuestionTypeFromLabel(restText || txt);
    if (!inferredType) continue;
    const activeInfo = activeByKey.get(inferredType);
    if (!activeInfo) {
      if (tag !== "strong" && tag !== "b" && tag !== "span") {
        let nextEl = $el.next();
        let hasBody = false;
        while (nextEl.length > 0) {
          const nTxt = nextEl.text().trim();
          if (/^(PHẦN|Phần|HƯỚNG DẪN CHẤM)/i.test(nTxt)) break;
          if (/^(?:Câu|C)\s*\d+/i.test(nTxt) || nextEl.is("table") || nextEl.find("table").length > 0) {
            hasBody = true;
            break;
          }
          nextEl = nextEl.next();
        }
        if (!hasBody) {
          $el.remove();
        }
      }
      continue;
    }
    if (secMatch[2].toUpperCase() === activeInfo.roman) continue;
    const rawHtml = $el.html() || "";
    const updatedHtml = rawHtml.replace(
      /(PHẦN|Phần)(\s+)[IVX]+\b/i,
      (_m, word, ws) => `${word}${ws}${activeInfo.roman}`
    );
    if (updatedHtml !== rawHtml) {
      $el.html(updatedHtml);
    }
  }
}
function postProcessExamHtml(examHtml, specsHtml, data) {
  const $ = cheerio.load(examHtml || "");
  const type1Count = (data.questionConfig?.type1?.biet || 0) + (data.questionConfig?.type1?.hieu || 0) + (data.questionConfig?.type1?.van_dung || 0);
  if (data.examFormat !== "omr-sheet") {
    normalizeExamHeaderHtml($, data.examType);
  }
  rebalancePart1McqHtml($, type1Count);
  normalizeExamSectionRomanNumerals($, data.questionConfig);
  const manifest = extractSpecsManifest(specsHtml, data);
  const warnings = syncExamLevelTagsAndStudentGrid($, manifest, data);
  return {
    html: $.html(),
    warnings
  };
}

// server/gemini.ts
var FLASH_PRIMARY_CHAIN = [
  "gemini-2.5-flash",
  "gemini-4-hydrogen",
  "gemini-flash-latest",
  "gemini-3.5-flash",
  "gemini-3.1-flash-lite"
];
var PRO_PRIMARY_CHAIN = [
  "gemini-2.5-pro",
  "gemini-3.1-pro-preview",
  "gemini-4-neon"
];
var FLASH_FALLBACK_CHAIN = [
  "gemini-2.5-flash",
  "gemini-4-hydrogen",
  "gemini-3.5-flash",
  "gemini-3.1-flash-lite",
  "gemini-flash-latest"
];
var cachedAi = null;
function getAI() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    const err = new Error(
      "Ch\u01B0a c\u1EA5u h\xECnh GEMINI_API_KEY tr\xEAn m\xE1y ch\u1EE7. Tr\xEAn AI Studio: ki\u1EC3m tra Settings > Secrets; tr\xEAn Vercel: th\xEAm bi\u1EBFn m\xF4i tr\u01B0\u1EDDng GEMINI_API_KEY trong Project Settings > Environment Variables r\u1ED3i Redeploy."
    );
    err.statusCode = 500;
    throw err;
  }
  if (!cachedAi) {
    cachedAi = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build"
        }
      }
    });
  }
  return cachedAi;
}
function normalizeAIMode(requested) {
  if (requested === "smart-auto" || requested === "pro-priority" || requested === "flash-economy") {
    return requested;
  }
  if (typeof requested === "string") {
    if (/pro|neon/i.test(requested)) return "pro-priority";
    if (/flash-lite|economy/i.test(requested)) return "flash-economy";
  }
  return "smart-auto";
}
function getCandidateModelsForTask(requestedMode, task) {
  const mode = normalizeAIMode(requestedMode);
  if (mode === "pro-priority") {
    return {
      candidates: Array.from(
        /* @__PURE__ */ new Set([...PRO_PRIMARY_CHAIN, ...FLASH_FALLBACK_CHAIN])
      ),
      highThinkingForExamFallback: true
    };
  }
  if (mode === "flash-economy") {
    return {
      candidates: [...FLASH_PRIMARY_CHAIN],
      highThinkingForExamFallback: task === "exam"
    };
  }
  if (task === "exam") {
    return {
      candidates: Array.from(
        /* @__PURE__ */ new Set([...PRO_PRIMARY_CHAIN, ...FLASH_FALLBACK_CHAIN])
      ),
      highThinkingForExamFallback: true
    };
  }
  return {
    candidates: [...FLASH_PRIMARY_CHAIN],
    highThinkingForExamFallback: false
  };
}
function isApiKeyInvalidError(err) {
  const msg = String(err?.message || "");
  return msg.includes("API_KEY_INVALID") || msg.includes("PERMISSION_DENIED") || err?.status === 401;
}
function isFallbackableError(err) {
  if (isApiKeyInvalidError(err)) return false;
  const status = err?.status || err?.statusCode;
  const msg = String(err?.message || "");
  return status === 429 || status === 404 || status === 503 || status === 500 || status === 400 || msg.includes("RESOURCE_EXHAUSTED") || msg.includes("NOT_FOUND") || msg.includes("UNAVAILABLE") || msg.includes("overloaded") || msg.includes("quota") || msg.includes("limit: 0");
}
function isZeroQuotaLimitError(err) {
  const msg = String(err?.message || "");
  return msg.includes("limit: 0") || msg.includes("free_tier");
}
function isThinkingConfigError(err) {
  const status = err?.status || err?.statusCode;
  const msg = String(err?.message || "").toLowerCase();
  return status === 400 && (msg.includes("thinking") || msg.includes("thinking_level") || msg.includes("thinking_budget"));
}
function buildConfigForModel(model, baseConfig, enableHighThinking = false, stripThinking = false) {
  const cfg = baseConfig ? { ...baseConfig } : {};
  if (model.startsWith("gemini-4-")) {
    delete cfg.temperature;
    delete cfg.topP;
    delete cfg.topK;
    delete cfg.candidateCount;
  }
  if (!stripThinking && enableHighThinking) {
    if (model.startsWith("gemini-4-") || model.startsWith("gemini-3.")) {
      cfg.thinkingConfig = { thinkingLevel: ThinkingLevel.HIGH };
    } else if (model.startsWith("gemini-2.5-")) {
      cfg.thinkingConfig = { thinkingBudget: 8192 };
    }
  } else if (stripThinking) {
    delete cfg.thinkingConfig;
  }
  return Object.keys(cfg).length > 0 ? cfg : void 0;
}
async function withRetry(fn, maxRetries = 2) {
  let lastError;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const status = err?.status || err?.statusCode;
      if (isZeroQuotaLimitError(err) || isApiKeyInvalidError(err) || status === 400 || status === 403 || status === 404) {
        throw err;
      }
      const isRetryable = status === 429 || status === 503 || status === 500;
      if (!isRetryable || attempt === maxRetries) {
        throw err;
      }
      const delayMs = 800 * Math.pow(2, attempt);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}
async function generateContentWithFallback(requestedMode, task, contents, config) {
  const { candidates, highThinkingForExamFallback } = getCandidateModelsForTask(
    requestedMode,
    task
  );
  let lastError;
  for (let i = 0; i < candidates.length; i++) {
    const model = candidates[i];
    const hasNext = i < candidates.length - 1;
    const isFlashModel = /flash|hydrogen/i.test(model);
    const shouldUseHighThinking = highThinkingForExamFallback && isFlashModel && task === "exam";
    const runAttempt = async (stripThinking) => {
      const sanitizedConfig = buildConfigForModel(
        model,
        config,
        shouldUseHighThinking,
        stripThinking
      );
      const callFn = () => getAI().models.generateContent({
        model,
        contents,
        ...sanitizedConfig ? { config: sanitizedConfig } : {}
      });
      return hasNext ? await callFn() : await withRetry(callFn, 2);
    };
    try {
      return await runAttempt(false);
    } catch (err) {
      if (shouldUseHighThinking && isThinkingConfigError(err)) {
        try {
          return await runAttempt(true);
        } catch (retryErr) {
          lastError = retryErr;
          if (hasNext && isFallbackableError(retryErr)) {
            console.warn(
              `[Gemini:${task}] Model "${model}" unavailable (${retryErr?.status || "error"}), silently switching to "${candidates[i + 1]}".`
            );
            continue;
          }
          throw retryErr;
        }
      }
      lastError = err;
      if (hasNext && isFallbackableError(err)) {
        console.warn(
          `[Gemini:${task}] Model "${model}" unavailable (${err?.status || "error"}), silently switching to "${candidates[i + 1]}".`
        );
        continue;
      }
      throw err;
    }
  }
  throw lastError;
}
function normalizeMimeType(name, type) {
  const lower = (name || "").toLowerCase();
  let mimeType = type || "";
  if (lower.endsWith(".pdf")) mimeType = "application/pdf";
  else if (lower.endsWith(".xlsx"))
    mimeType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  else if (lower.endsWith(".xls")) mimeType = "application/vnd.ms-excel";
  else if (mimeType.startsWith("image/")) mimeType = "image/jpeg";
  else if (!mimeType || mimeType === "application/octet-stream")
    mimeType = "text/plain";
  return mimeType;
}
async function serverConvertMatrixFileToHtml(file) {
  const isDocx = file.name.toLowerCase().endsWith(".docx") || file.name.toLowerCase().endsWith(".doc");
  const prompt = `
    B\u1EA1n l\xE0 m\u1ED9t chuy\xEAn gia chuy\u1EC3n \u0111\u1ED5i d\u1EEF li\u1EC7u.
    T\xE0i li\u1EC7u \u0111\xEDnh k\xE8m l\xE0 m\u1ED9t **MA TR\u1EACN \u0110\u1EC0 THI** (d\u1EA1ng \u1EA3nh, PDF ho\u1EB7c Word).
    Nhi\u1EC7m v\u1EE5 c\u1EE7a b\u1EA1n l\xE0:
    1. \u0110\u1ECDc n\u1ED9i dung b\u1EA3ng ma tr\u1EADn trong t\xE0i li\u1EC7u.
    2. Chuy\u1EC3n \u0111\u1ED5i to\xE0n b\u1ED9 n\u1ED9i dung \u0111\xF3 th\xE0nh m\u1ED9t b\u1EA3ng **HTML Table** chu\u1EA9n.
    
    Y\xCAU C\u1EA6U K\u1EF8 THU\u1EACT:
    - Gi\u1EEF nguy\xEAn c\u1EA5u tr\xFAc merge cells (rowspan, colspan) c\u1EE7a b\u1EA3n g\u1ED1c.
    - Font ch\u1EEF: Times New Roman, size 13pt.
    - Table border: 1px solid black.
    - Output: Ch\u1EC9 tr\u1EA3 v\u1EC1 m\xE3 HTML c\u1EE7a b\u1EA3ng (<table>...</table>) ho\u1EB7c (<!DOCTYPE html>...), KH\xD4NG bao g\u1ED3m markdown \`\`\`.
    - N\u1EBFu kh\xF4ng \u0111\u1ECDc \u0111\u01B0\u1EE3c, h\xE3y tr\u1EA3 v\u1EC1 th\xF4ng b\xE1o l\u1ED7i trong th\u1EBB <p>.
  `;
  const parts = [];
  if (isDocx) {
    parts.push({
      text: `N\u1ED8I DUNG MA TR\u1EACN \u0110\u1EC0 THI TR\xCDCH XU\u1EA4T T\u1EEA FILE WORD:

${file.docxText || ""}`
    });
  } else {
    if (!file.base64) {
      throw new Error("Thi\u1EBFu d\u1EEF li\u1EC7u file t\u1EA3i l\xEAn.");
    }
    parts.push({
      inlineData: {
        mimeType: file.type || "application/pdf",
        data: file.base64
      }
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
    throw new Error("N\u1ED9i dung ph\u1EA3n h\u1ED3i qu\xE1 ng\u1EAFn ho\u1EB7c kh\xF4ng \u0111\u1ECDc \u0111\u01B0\u1EE3c file.");
  }
  return text.replace(/```html/g, "").replace(/```/g, "");
}
async function serverExtractInfoFromDocuments(files) {
  const parts = [];
  const wordContents = [];
  for (const f of files) {
    const isDocx = f.name.toLowerCase().endsWith(".docx") || f.name.toLowerCase().endsWith(".doc");
    if (isDocx) {
      if (f.docxText) {
        wordContents.push(
          `--- N\u1ED8I DUNG T\xC0I LI\u1EC6U (${f.name}) ---
${f.docxText}
--- H\u1EBET N\u1ED8I DUNG T\xC0I LI\u1EC6U (${f.name}) ---`
        );
      }
    } else if (f.base64) {
      parts.push({
        inlineData: {
          mimeType: normalizeMimeType(f.name, f.type),
          data: f.base64
        }
      });
    }
  }
  const wordContentsText = wordContents.join("\n\n");
  const prompt = `
    B\u1EA1n l\xE0 chuy\xEAn gia ph\xE2n t\xEDch ch\u01B0\u01A1ng tr\xECnh gi\xE1o d\u1EE5c v\xE0 bi\xEAn so\u1EA1n t\xE0i li\u1EC7u. H\xE3y \u0111\u1ECDc c\xE1c file \u0111\xEDnh k\xE8m v\xE0 th\u1EF1c hi\u1EC7n nhi\u1EC7m v\u1EE5 sau:

    ${wordContentsText ? `D\u01B0\u1EDBi \u0111\xE2y l\xE0 n\u1ED9i dung v\u0103n b\u1EA3n \u0111\u01B0\u1EE3c tr\xEDch xu\u1EA5t tr\u1EF1c ti\u1EBFp t\u1EEB c\xE1c file t\xE0i li\u1EC7u Word (.docx/.doc) c\u1EE7a ng\u01B0\u1EDDi d\xF9ng:
${wordContentsText}
` : ""}

    NHI\u1EC6M V\u1EE4: TR\xCDCH XU\u1EA4T C\u1EA4U TR\xDAC (M\u1EE4C L\u1EE4C)
    - T\xECm ki\u1EBFm th\xF4ng tin v\u1EC1 m\xF4n h\u1ECDc, kh\u1ED1i l\u1EDBp v\xE0 danh s\xE1ch c\xE1c ch\u01B0\u01A1ng/b\xE0i h\u1ECDc.
    - N\u1EBFu kh\xF4ng c\xF3 file m\u1EE5c l\u1EE5c r\xF5 r\xE0ng, h\xE3y t\u1EF1 suy lu\u1EADn t\u1EEB n\u1ED9i dung t\xE0i li\u1EC7u.
    - V\u1EDBi m\u1ED7i b\xE0i h\u1ECDc, h\xE3y tr\xEDch xu\u1EA5t ho\u1EB7c t\u1EF1 so\u1EA1n th\u1EA3o "objectives" (Y\xEAu c\u1EA7u c\u1EA7n \u0111\u1EA1t) chi ti\u1EBFt cho 3 m\u1EE9c \u0111\u1ED9: Bi\u1EBFt, Hi\u1EC3u, V\u1EADn d\u1EE5ng. KH\xD4NG \u0110\u01AF\u1EE2C \u0111\u1EC3 tr\u1ED1ng.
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
            description: "T\xEAn m\xF4n h\u1ECDc (v\xED d\u1EE5: To\xE1n, Ng\u1EEF v\u0103n, V\u1EADt l\xED...)"
          },
          grade: {
            type: Type.STRING,
            description: "Kh\u1ED1i l\u1EDBp (v\xED d\u1EE5: Kh\u1ED1i 6, Kh\u1ED1i 7, Kh\u1ED1i 8, Kh\u1ED1i 9...)"
          },
          chapters: {
            type: Type.ARRAY,
            description: "Danh s\xE1ch c\xE1c ch\u01B0\u01A1ng ho\u1EB7c ch\u1EE7 \u0111\u1EC1 l\u1EDBn",
            items: {
              type: Type.OBJECT,
              properties: {
                id: {
                  type: Type.STRING,
                  description: "M\xE3 \u0111\u1ECBnh danh ch\u01B0\u01A1ng \u0111\u1ED9c nh\u1EA5t (v\xED d\u1EE5: c1, c2, ...)"
                },
                name: {
                  type: Type.STRING,
                  description: "T\xEAn ch\u01B0\u01A1ng ho\u1EB7c ch\u1EE7 \u0111\u1EC1 l\u1EDBn"
                },
                totalPeriods: {
                  type: Type.INTEGER,
                  description: "T\u1ED5ng s\u1ED1 ti\u1EBFt h\u1ECDc c\u1EE7a c\u1EA3 ch\u01B0\u01A1ng"
                },
                lessons: {
                  type: Type.ARRAY,
                  description: "Danh s\xE1ch c\xE1c b\xE0i h\u1ECDc thu\u1ED9c ch\u01B0\u01A1ng n\xE0y",
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      id: {
                        type: Type.STRING,
                        description: "M\xE3 \u0111\u1ECBnh danh b\xE0i h\u1ECDc \u0111\u1ED9c nh\u1EA5t"
                      },
                      name: {
                        type: Type.STRING,
                        description: "T\xEAn b\xE0i h\u1ECDc c\u1EE5 th\u1EC3"
                      },
                      periods: {
                        type: Type.INTEGER,
                        description: "S\u1ED1 ti\u1EBFt h\u1ECDc c\u1EE7a b\xE0i h\u1ECDc"
                      },
                      objectives: {
                        type: Type.OBJECT,
                        description: "Y\xEAu c\u1EA7u c\u1EA7n \u0111\u1EA1t chi ti\u1EBFt cho 3 m\u1EE9c \u0111\u1ED9 (Bi\u1EBFt, Hi\u1EC3u, V\u1EADn d\u1EE5ng). Kh\xF4ng \u0111\u01B0\u1EE3c \u0111\u1EC3 tr\u1ED1ng.",
                        properties: {
                          biet: {
                            type: Type.STRING,
                            description: "Y\xEAu c\u1EA7u c\u1EA7n \u0111\u1EA1t m\u1EE9c \u0111\u1ED9 Nh\u1EADn bi\u1EBFt"
                          },
                          hieu: {
                            type: Type.STRING,
                            description: "Y\xEAu c\u1EA7u c\u1EA7n \u0111\u1EA1t m\u1EE9c \u0111\u1ED9 Th\xF4ng hi\u1EC3u"
                          },
                          van_dung: {
                            type: Type.STRING,
                            description: "Y\xEAu c\u1EA7u c\u1EA7n \u0111\u1EA1t m\u1EE9c \u0111\u1ED9 V\u1EADn d\u1EE5ng ho\u1EB7c V\u1EADn d\u1EE5ng cao"
                          }
                        },
                        required: ["biet", "hieu", "van_dung"]
                      }
                    },
                    required: ["id", "name", "periods", "objectives"]
                  }
                }
              },
              required: ["id", "name", "totalPeriods", "lessons"]
            }
          }
        },
        required: ["subject", "grade", "chapters"]
      }
    }
  );
  const text = response.text || "{}";
  let parsed = {};
  try {
    parsed = JSON.parse(text);
  } catch {
    const cleaned = text.replace(/```json/g, "").replace(/```/g, "");
    try {
      parsed = JSON.parse(cleaned);
    } catch {
      throw new Error(
        "AI kh\xF4ng tr\u1EA3 v\u1EC1 \u0111\xFAng \u0111\u1ECBnh d\u1EA1ng JSON. Vui l\xF2ng th\u1EED file r\xF5 r\xE0ng h\u01A1n."
      );
    }
  }
  if (!parsed.chapters || !Array.isArray(parsed.chapters) || parsed.chapters.length === 0) {
    throw new Error(
      "Kh\xF4ng t\xECm th\u1EA5y n\u1ED9i dung b\xE0i h\u1ECDc/ch\u01B0\u01A1ng trong t\xE0i li\u1EC7u. H\xE3y ki\u1EC3m tra l\u1EA1i file \u0111\u1EA7u v\xE0o."
    );
  }
  return {
    subject: parsed.subject || "",
    grade: parsed.grade || "",
    chapters: parsed.chapters
  };
}
async function serverBatchExtractQuestions(files) {
  const parts = [];
  const wordContents = [];
  for (const f of files) {
    const isDocx = f.name.toLowerCase().endsWith(".docx") || f.name.toLowerCase().endsWith(".doc");
    if (isDocx) {
      if (f.docxText) {
        wordContents.push(
          `--- N\u1ED8I DUNG C\xC2U H\u1ECEI TR\xCDCH XU\u1EA4T T\u1EEA FILE WORD (${f.name}) ---
${f.docxText}
--- H\u1EBET N\u1ED8I DUNG FILE (${f.name}) ---`
        );
      }
    } else if (f.base64) {
      parts.push({
        inlineData: {
          mimeType: normalizeMimeType(f.name, f.type),
          data: f.base64
        }
      });
    }
  }
  const wordContentsText = wordContents.join("\n\n");
  const prompt = `
    B\u1EA1n l\xE0 chuy\xEAn gia s\u1ED1 h\xF3a h\u1ECDc li\u1EC7u. H\xE3y \u0111\u1ECDc c\xE1c file \u0111\xEDnh k\xE8m (c\xF3 th\u1EC3 l\xE0 v\u0103n b\u1EA3n ho\u1EB7c h\xECnh \u1EA3nh ch\u1EE5p t\u1EEB b\u1EA3n in/gi\u1EA5y) v\xE0 th\u1EF1c hi\u1EC7n nhi\u1EC7m v\u1EE5 sau:

    ${wordContentsText ? `D\u01B0\u1EDBi \u0111\xE2y l\xE0 n\u1ED9i dung v\u0103n b\u1EA3n \u0111\u01B0\u1EE3c tr\xEDch xu\u1EA5t tr\u1EF1c ti\u1EBFp t\u1EEB c\xE1c file t\xE0i li\u1EC7u Word (.docx/.doc) c\u1EE7a ng\u01B0\u1EDDi d\xF9ng:
${wordContentsText}
` : ""}

    NHI\u1EC6M V\u1EE4: TR\xCDCH XU\u1EA4T C\u1EA4U TR\xDAC C\xC1C C\xC2U H\u1ECEI
    - Nh\u1EADn di\u1EC7n t\u1EA5t c\u1EA3 c\xE1c c\xE2u h\u1ECFi c\xF3 trong t\xE0i li\u1EC7u.
    - Ph\xE2n lo\u1EA1i t\u1EEBng c\xE2u h\u1ECFi theo:
      + D\u1EA1ng (type): type1 (Tr\u1EAFc nghi\u1EC7m 4 l\u1EF1a ch\u1ECDn), type2 (\u0110\xFAng/Sai), type3 (Gh\xE9p n\u1ED1i), type4 (\u0110i\u1EC1n khuy\u1EBFt), essay (T\u1EF1 lu\u1EADn).
      + M\u1EE9c \u0111\u1ED9 (level): biet (Nh\u1EADn bi\u1EBFt), hieu (Th\xF4ng hi\u1EC3u), van_dung (V\u1EADn d\u1EE5ng), van_dung_cao (V\u1EADn d\u1EE5ng cao).
      + M\xF4n h\u1ECDc (subject) v\xE0 Kh\u1ED1i l\u1EDBp (grade) n\u1EBFu c\xF3 th\xF4ng tin, n\u1EBFu kh\xF4ng h\xE3y \u0111\u1EC3 tr\u1ED1ng.
      + B\xE0i h\u1ECDc/Ch\u1EE7 \u0111\u1EC1 (lesson) n\u1EBFu c\xF3 th\xF4ng tin.
    - Tr\xEDch xu\u1EA5t n\u1ED9i dung c\xE2u h\u1ECFi (content) v\xE0 \u0111\xE1p \xE1n/h\u01B0\u1EDBng d\u1EABn gi\u1EA3i (answer) n\u1EBFu c\xF3.
    - Gi\u1EEF nguy\xEAn \u0111\u1ECBnh d\u1EA1ng HTML c\u01A1 b\u1EA3n cho n\u1ED9i dung (v\xED d\u1EE5: c\xF4ng th\u1EE9c, in \u0111\u1EADm, xu\u1ED1ng d\xF2ng).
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
        description: "Danh s\xE1ch c\xE1c c\xE2u h\u1ECFi tr\xEDch xu\u1EA5t \u0111\u01B0\u1EE3c",
        items: {
          type: Type.OBJECT,
          properties: {
            subject: {
              type: Type.STRING,
              description: "M\xF4n h\u1ECDc n\u1EBFu c\xF3 th\xF4ng tin"
            },
            grade: {
              type: Type.STRING,
              description: "Kh\u1ED1i l\u1EDBp n\u1EBFu c\xF3 th\xF4ng tin"
            },
            lesson: {
              type: Type.STRING,
              description: "T\xEAn b\xE0i h\u1ECDc/ch\u1EE7 \u0111\u1EC1 li\xEAn quan \u0111\u1EBFn c\xE2u h\u1ECFi"
            },
            type: {
              type: Type.STRING,
              description: "D\u1EA1ng c\xE2u h\u1ECFi: type1 (Tr\u1EAFc nghi\u1EC7m 4 l\u1EF1a ch\u1ECDn), type2 (\u0110\xFAng/Sai), type3 (Gh\xE9p n\u1ED1i), type4 (\u0110i\u1EC1n khuy\u1EBFt), essay (T\u1EF1 lu\u1EADn)"
            },
            level: {
              type: Type.STRING,
              description: "M\u1EE9c \u0111\u1ED9 nh\u1EADn th\u1EE9c: biet, hieu, van_dung, van_dung_cao"
            },
            content: {
              type: Type.STRING,
              description: "N\u1ED9i dung c\xE2u h\u1ECFi \u0111\u1EA7y \u0111\u1EE7 (gi\u1EEF nguy\xEAn \u0111\u1ECBnh d\u1EA1ng HTML c\u01A1 b\u1EA3n n\u1EBFu c\xF3)"
            },
            answer: {
              type: Type.STRING,
              description: "\u0110\xE1p \xE1n ho\u1EB7c h\u01B0\u1EDBng d\u1EABn gi\u1EA3i chi ti\u1EBFt (gi\u1EEF nguy\xEAn \u0111\u1ECBnh d\u1EA1ng HTML c\u01A1 b\u1EA3n n\u1EBFu c\xF3)"
            }
          },
          required: ["type", "level", "content", "answer"]
        }
      }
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
async function serverGenerateStep1Matrix(data, selectedLessonIdsList, aiMode) {
  const selectedLessonIds = new Set(selectedLessonIdsList);
  const selectedChapters = [];
  let totalSelectedPeriods = 0;
  (data.chapters || []).forEach((chap) => {
    const activeLessons = (chap.lessons || []).filter(
      (l) => selectedLessonIds.has(l.id)
    );
    if (activeLessons.length > 0) {
      selectedChapters.push({
        name: chap.name,
        lessons: activeLessons.map((l) => ({
          name: l.name,
          periods: l.periods,
          objectives: l.objectives
        }))
      });
      totalSelectedPeriods += activeLessons.reduce(
        (sum, l) => sum + (l.periods || 1),
        0
      );
    }
  });
  const config = data.questionConfig;
  const activeTypes = (() => {
    const res = getActiveQuestionTypes(config);
    return res.length > 0 ? res : getActiveQuestionTypes({
      type1: { biet: 1, hieu: 0, van_dung: 0 },
      type2: { biet: 0, hieu: 0, van_dung: 0 },
      type3: { biet: 0, hieu: 0, van_dung: 0 },
      type4: { biet: 0, hieu: 0, van_dung: 0 },
      essay: { biet: 0, hieu: 0, van_dung: 0 }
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
    const parts = [];
    if (essayDist.biet && essayDist.biet.length > 0) {
      parts.push(
        `- M\u1EE9c Bi\u1EBFt (${essayDist.biet.length} c\xE2u): ${essayDist.biet.map((s) => s + "\u0111").join(", ")}`
      );
    }
    if (essayDist.hieu && essayDist.hieu.length > 0) {
      parts.push(
        `- M\u1EE9c Hi\u1EC3u (${essayDist.hieu.length} c\xE2u): ${essayDist.hieu.map((s) => s + "\u0111").join(", ")}`
      );
    }
    if (essayDist.van_dung && essayDist.van_dung.length > 0) {
      parts.push(
        `- M\u1EE9c V\u1EADn d\u1EE5ng (${essayDist.van_dung.length} c\xE2u): ${essayDist.van_dung.map((s) => s + "\u0111").join(", ")}`
      );
    }
    if (parts.length > 0) essayDetails = parts.join("\n       ");
  }
  const scoringParts = [];
  if (hasObjective) {
    const objDesc = activeTypes.filter((t) => t.key !== "essay").map((t) => `${t.dangLabel} (${t.shortName}): ${t.pointsPerQuestion}\u0111/c\xE2u`).join("; ");
    scoringParts.push(`1. **PH\u1EA6N TR\u1EAEC NGHI\u1EC6M:** ${objDesc}.`);
  }
  if (hasEssay) {
    const essayType = activeTypes.find((t) => t.key === "essay");
    scoringParts.push(
      `2. **PH\u1EA6N T\u1EF0 LU\u1EACN (${essayType.dangLabel}):**
       - T\u1ED5ng \u0111i\u1EC3m ph\u1EA7n t\u1EF1 lu\u1EADn B\u1EAET BU\u1ED8C l\xE0 3.0 \u0111i\u1EC3m.
       - **CHI TI\u1EBET \u0110I\u1EC2M T\u1EF0 LU\u1EACN (B\u1EAET BU\u1ED8C TU\xC2N TH\u1EE6):**
       ${essayDetails || "T\u1EF1 ph\xE2n ph\u1ED1i sao cho t\u1ED5ng 3.0 \u0111i\u1EC3m."}`
    );
  }
  const scoringInstructions = `
    **C\u01A0 CH\u1EBE T\xCDNH \u0110I\u1EC2M NGHI\xCAM NG\u1EB6T:**
    ${scoringParts.join("\n    ")}
    3. **T\u1EC8 L\u1EC6 NH\u1EACN TH\u1EE8C:**
       - T\u1ED5ng \u0111i\u1EC3m to\xE0n b\xE0i l\xE0 10.0 \u0111i\u1EC3m. M\u1EE9c V\u1EADn d\u1EE5ng \u0111\u1EA3m b\u1EA3o theo \u0111\xFAng t\u1ED5ng \u0111i\u1EC3m c\xE2u VD.
  `;
  const colgroupCols = matrixWidths.map((w) => `<col style="width:${w};" />`).join("");
  const row2TypeHeaders = activeTypes.map(
    (t) => `<th colspan="3" style="padding:3px; border:1px solid #000;">${t.dangLabel}<br>(${t.shortName})</th>`
  ).join("\n            ");
  const row3LevelHeaders = activeTypes.map(
    () => LEVEL_ORDER.map(
      (l) => `<th style="padding:2px 1px; border:1px solid #000; width:${slotWidth}; white-space:nowrap;">${l.shortLabel}</th>`
    ).join("")
  ).join("\n            ");
  const headerStructure = `
    <colgroup>${colgroupCols}</colgroup>
    <thead>
        <tr style="background-color:#f2f2f2; font-weight:bold; text-align:center;">
            <th rowspan="3" style="padding:3px 2px; border:1px solid #000; width:${matrixWidths[0]}; white-space:nowrap;">TT</th>
            <th rowspan="3" style="padding:3px; border:1px solid #000; width:${matrixWidths[1]};">Ch\u1EE7 \u0111\u1EC1</th>
            <th rowspan="3" style="padding:3px; border:1px solid #000; width:${matrixWidths[2]};">N\u1ED9i dung/\u0110\u01A1n v\u1ECB ki\u1EBFn th\u1EE9c</th>
            <th colspan="${totalQuestionCols}" style="padding:3px; border:1px solid #000;">M\u1EE9c \u0111\u1ED9 nh\u1EADn th\u1EE9c</th>
            <th colspan="3" style="padding:3px; border:1px solid #000; white-space:nowrap;">T\u1ED5ng</th>
            <th rowspan="3" style="padding:3px 2px; border:1px solid #000; width:7.5%; white-space:nowrap;">T\u1EC9 l\u1EC7 % \u0111i\u1EC3m</th>
        </tr>
        <tr style="background-color:#f2f2f2; font-weight:bold; text-align:center;">
            ${row2TypeHeaders}
            <th rowspan="2" style="padding:3px 1px; border:1px solid #000; width:3.8%; white-space:nowrap;">Bi\u1EBFt</th>
            <th rowspan="2" style="padding:3px 1px; border:1px solid #000; width:3.8%; white-space:nowrap;">Hi\u1EC3u</th>
            <th rowspan="2" style="padding:3px 1px; border:1px solid #000; width:3.8%; white-space:nowrap;">VD</th>
        </tr>
        <tr style="background-color:#f2f2f2; font-weight:bold; text-align:center;">
            ${row3LevelHeaders}
        </tr>
    </thead>
  `;
  const targetCountsLines = activeTypes.map(
    (t) => `  - ${t.dangLabel} (${t.shortName}): Bi\u1EBFt ${t.biet}, Hi\u1EC3u ${t.hieu}, VD ${t.van_dung}`
  ).join("\n");
  const prompt = `
  H\xE3y t\u1EA1o **MA TR\u1EACN \u0110\u1EC0 THI** (HTML Table) cho m\xF4n **${data.subject}**, kh\u1ED1i **${data.grade}**.
  
  ${data.additionalNotes ? `**GHI CH\xDA B\u1ED4 SUNG T\u1EEA NG\u01AF\u1EDCI D\xD9NG (R\xC0NG BU\u1ED8C B\u1EAET BU\u1ED8C):**
  "${data.additionalNotes}"
  
  **QUY T\u1EAEC THI\u1EBET K\u1EBE MA TR\u1EACN PH\u1EA2I TU\xC2N TH\u1EE6:**
  1. \u01AFU TI\xCAN TUY\u1EC6T \u0110\u1ED0I c\xE1c y\xEAu c\u1EA7u trong Ghi ch\xFA b\u1ED5 sung tr\xEAn. B\u1EA1n ph\u1EA3i b\xE1m s\xE1t c\xE1c y\xEAu c\u1EA7u n\xE0y \u0111\u1EC3 ph\xE2n b\u1ED5 n\u1ED9i dung v\xE0 m\u1EE9c \u0111\u1ED9 nh\u1EADn th\u1EE9c.
  2. N\u1EBEU ghi ch\xFA y\xEAu c\u1EA7u t\u1EADp trung v\xE0o m\u1ED9t ch\u01B0\u01A1ng/b\xE0i c\u1EE5 th\u1EC3, h\xE3y d\u1ED3n s\u1ED1 l\u01B0\u1EE3ng c\xE2u h\u1ECFi nhi\u1EC1u h\u01A1n v\xE0o \u0111\xF3.
  3. CH\u1EC8 KHI c\xE1c y\xEAu c\u1EA7u trong ghi ch\xFA kh\xF4ng th\u1EC3 th\u1EF1c hi\u1EC7n \u0111\u01B0\u1EE3c (v\xED d\u1EE5: m\xE2u thu\u1EABn logic ho\u1EB7c thi\u1EBFu th\xF4ng tin), b\u1EA1n m\u1EDBi \u0111\u01B0\u1EE3c ph\xE9p t\u1EF1 sinh n\u1ED9i dung theo logic s\u01B0 ph\u1EA1m th\xF4ng th\u01B0\u1EDDng.
  4. \u0110\u1EA3m b\u1EA3o t\u1ED5ng \u0111i\u1EC3m v\xE0 t\u1EF7 l\u1EC7 v\u1EABn c\xE2n \u0111\u1ED1i theo c\xE1c r\xE0ng bu\u1ED9c k\u1EF9 thu\u1EADt kh\xE1c.` : ""}

  **T\xD4 M\xC0U C\u1ED8T (QUAN TR\u1ECCNG):**
  \u0110\u1EC3 d\u1EC5 quan s\xE1t, h\xE3y t\xF4 m\xE0u n\u1EC1n cho c\xE1c c\u1ED9t m\u1EE9c \u0111\u1ED9 nh\u1EADn th\u1EE9c nh\u01B0 sau:
  - C\u1ED9t **Bi\u1EBFt**: M\xE0u xanh d\u01B0\u01A1ng nh\u1EA1t (background-color: #e0f2fe)
  - C\u1ED9t **Hi\u1EC3u**: M\xE0u xanh l\xE1 nh\u1EA1t (background-color: #f0fdf4)
  - C\u1ED9t **V\u1EADn d\u1EE5ng (VD)**: M\xE0u v\xE0ng nh\u1EA1t (background-color: #fefce8)
  \xC1p d\u1EE5ng style n\xE0y v\xE0o c\xE1c th\u1EBB <th> v\xE0 <td> t\u01B0\u01A1ng \u1EE9ng.

  **C\u1EA4U H\xCCNH \u0110\u1EC0 THI:**
  - Lo\u1EA1i \u0111\u1EC1: ${data.examType}
  - Th\u1EDDi gian: ${data.duration} ph\xFAt
  - T\u1ED5ng s\u1ED1 ti\u1EBFt tr\u1ECDng t\xE2m: ${totalSelectedPeriods} ti\u1EBFt
  
  **S\u1ED0 L\u01AF\u1EE2NG C\xC2U H\u1ECEI M\u1EE4C TI\xCAU (CH\xCDNH X\xC1C TUY\u1EC6T \u0110\u1ED0I \u2014 CH\u1EC8 HI\u1EC2N TH\u1ECA C\xC1C D\u1EA0NG C\xD3 C\xC2U H\u1ECEI \u0110\u01AF\u1EE2C LI\u1EC6T K\xCA D\u01AF\u1EDAI \u0110\xC2Y, TUY\u1EC6T \u0110\u1ED0I KH\xD4NG T\u1EA0O C\u1ED8T CHO D\u1EA0NG C\xD3 0 C\xC2U):**
${targetCountsLines}
  
  ${scoringInstructions}

  **D\u1EEE LI\u1EC6U \u0110\u1EA6U V\xC0O:**
  ${JSON.stringify(selectedChapters, null, 2)}

  **Y\xCAU C\u1EA6U OUTPUT:**
  1. Xu\u1EA5t ra m\u1ED9t Full HTML Document (<!DOCTYPE html>...). Font Times New Roman 10pt.
  2. **C\u1EA4U TR\xDAC B\u1EA2NG B\u1EAET BU\u1ED8C (KH\u1EDAP CH\xCDNH X\xC1C ${matrixWidths.length} C\u1ED8T):**
     S\u1EED d\u1EE5ng ch\xEDnh x\xE1c c\u1EA5u tr\xFAc Header sau:
     ${headerStructure}
  3. **N\u1ED8I DUNG, PH\xC2N B\u1ED4 B\xC0I H\u1ECCC V\xC0 T\u1ED4NG C\u1ED8T (QUY T\u1EAEC C\u1EF0C K\u1EF2 NGHI\xCAM NG\u1EB6T):**
     - Merge cells (\`rowspan\`) CH\xCDNH X\xC1C cho c\u1ED9t "TT" v\xE0 "Ch\u1EE7 \u0111\u1EC1" theo \u0111\xFAng s\u1ED1 b\xE0i c\u1EE7a t\u1EEBng ch\u1EE7 \u0111\u1EC1 (tuy\u1EC7t \u0111\u1ED1i kh\xF4ng tr\xE0n \`rowspan\` xu\u1ED1ng c\xE1c h\xE0ng Footer).
     - **R\xC0NG BU\u1ED8C PH\xC2N B\u1ED4 B\xC0I H\u1ECCC:** M\u1ECDi b\xE0i h\u1ECDc / \u0111\u01A1n v\u1ECB ki\u1EBFn th\u1EE9c li\u1EC7t k\xEA trong Ma tr\u1EADn PH\u1EA2I c\xF3 **\xEDt nh\u1EA5t 1 c\xE2u h\u1ECFi** (t\u1ED5ng \u0111i\u1EC3m h\xE0ng > 0%), TUY\u1EC6T \u0110\u1ED0I KH\xD4NG \u0111\u1EC3 b\u1EA5t k\u1EF3 h\xE0ng b\xE0i h\u1ECDc n\xE0o c\xF3 \`0 | 0 | 0 | 0%\`.
     - Ph\xE2n ph\u1ED1i \u0110\xDANG s\u1ED1 l\u01B0\u1EE3ng m\xE3 c\xE2u h\u1ECFi m\u1EE5c ti\xEAu (VD: C1, C2, C13*, C17 (1.5\u0111)) v\xE0o \u0111\xFAng \xF4 m\u1EE9c \u0111\u1ED9 nh\u1EADn th\u1EE9c (${totalQuestionCols} c\u1ED9t t\u01B0\u01A1ng \u1EE9ng v\u1EDBi ${activeTypes.length} d\u1EA1ng th\u1EE9c \u0111ang ch\u1ECDn). C\xE2u T\u1EF1 lu\u1EADn (c\xF3 \u0111i\u1EC3m trong ngo\u1EB7c) PH\u1EA2I n\u1EB1m \u0111\xFAng trong 3 c\u1ED9t c\u1EE7a d\u1EA1ng T\u1EF1 lu\u1EADn, tuy\u1EC7t \u0111\u1ED1i kh\xF4ng l\u1EC7ch c\u1ED9t.
     - **T\xEDnh to\xE1n 3 c\u1ED9t T\u1ED5ng (Bi\u1EBFt, Hi\u1EC3u, VD):** \u0110\u1ED1i v\u1EDBi m\u1ED7i h\xE0ng, t\xEDnh t\u1ED5ng s\u1ED1 l\u01B0\u1EE3ng c\xE2u h\u1ECFi thu\u1ED9c m\u1EE9c Bi\u1EBFt, Hi\u1EC3u, VD xu\u1EA5t hi\u1EC7n tr\xEAn to\xE0n b\u1ED9 c\xE1c c\xE2u c\u1EE7a h\xE0ng \u0111\xF3.
     - **T\xEDnh to\xE1n c\u1ED9t "T\u1EC9 l\u1EC7 % \u0111i\u1EC3m":** T\xEDnh t\u1ED5ng \u0111i\u1EC3m c\u1EE7a h\xE0ng \u0111\xF3 r\u1ED3i \u0111\u1ED5i th\xE0nh % tr\xEAn t\u1ED5ng 10 \u0111i\u1EC3m (v\xED d\u1EE5 1.5\u0111 -> "15%"). M\u1ED7i h\xE0ng b\xE0i h\u1ECDc ph\u1EA3i c\xF3 \u0111\u1EE7 ${matrixWidths.length} c\u1ED9t (t\xEDnh c\u1EA3 c\xE1c \xF4 g\u1ED9p \`rowspan\`) v\u1EDBi \u0111\u01B0\u1EDDng vi\u1EC1n \`border:1px solid #000000\`.
  4. **FOOTER (T\u1ED4NG K\u1EBET) - B\u1EAET BU\u1ED8C:**
     - H\xE0ng 1: T\u1ED5ng s\u1ED1 c\xE2u (\xF4 \u0111\u1EA7u \`colspan="3"\`, theo t\u1EEBng c\u1ED9t v\xE0 t\u1ED5ng 3 c\u1ED9t Bi\u1EBFt, Hi\u1EC3u, VD, v\xE0 T\u1ED5ng to\xE0n b\xE0i)
     - H\xE0ng 2: T\u1ED5ng \u0111i\u1EC3m (\xF4 \u0111\u1EA7u \`colspan="3"\`, t\u1EEBng d\u1EA1ng \`colspan="3"\`, t\u1ED5ng Bi\u1EBFt/Hi\u1EC3u/VD, v\xE0 10.0)
     - H\xE0ng 3: T\u1EC9 l\u1EC7 % (\xF4 \u0111\u1EA7u \`colspan="3"\`, t\u1EEBng d\u1EA1ng \`colspan="3"\`, Bi\u1EBFt%/Hi\u1EC3u%/VD%, v\xE0 100%)
  5. KH\xD4NG tr\u1EA3 v\u1EC1 markdown fences. B\u1EAFt bu\u1ED9c d\xF9ng th\u1EBB <table border="1" cellspacing="0" cellpadding="0" style="border-collapse:collapse; width:100%; table-layout:fixed; font-family:'Times New Roman', serif; font-size:9.5pt;">.
  `;
  const response = await generateContentWithFallback(
    aiMode,
    "matrix",
    prompt,
    {
      systemInstruction: SYSTEM_INSTRUCTION,
      temperature: 0.2
    }
  );
  const text = (response.text || "L\u1ED7i t\u1EA1o ma tr\u1EADn.").replace(/```html/g, "").replace(/```/g, "").trim();
  return reconcileMatrixHtml(text, data, selectedLessonIdsList);
}
async function serverGenerateStep2Specs(matrixContent, data, selectedLessonIdsList, aiMode) {
  const selectedLessonIds = new Set(selectedLessonIdsList);
  const objectivesMap = [];
  (data.chapters || []).forEach(
    (c) => (c.lessons || []).forEach((l) => {
      if (selectedLessonIds.has(l.id)) {
        objectivesMap.push(
          `- B\xE0i "${l.name}": 
   + Bi\u1EBFt: ${l.objectives?.biet || "..."}
   + Hi\u1EC3u: ${l.objectives?.hieu || "..."}
   + V\u1EADn d\u1EE5ng: ${l.objectives?.van_dung || "..."}`
        );
      }
    })
  );
  const activeTypes = (() => {
    const res = getActiveQuestionTypes(data.questionConfig);
    return res.length > 0 ? res : getActiveQuestionTypes({
      type1: { biet: 1, hieu: 0, van_dung: 0 },
      type2: { biet: 0, hieu: 0, van_dung: 0 },
      type3: { biet: 0, hieu: 0, van_dung: 0 },
      type4: { biet: 0, hieu: 0, van_dung: 0 },
      essay: { biet: 0, hieu: 0, van_dung: 0 }
    });
  })();
  const specsWidths = getSpecsColWidths(activeTypes.length);
  const slotWidth = specsWidths[4] || "2.9%";
  const totalQuestionCols = activeTypes.length * 3;
  const activeDangList = activeTypes.map((t) => t.dangLabel).join(", ");
  const specsColgroup = specsWidths.map((w) => `<col style="width:${w};" />`).join("");
  const specsRow2Headers = activeTypes.map((t) => `<th colspan="3">${t.dangLabel} (${t.shortName})</th>`).join("\n            ");
  const specsRow3Headers = activeTypes.map(
    () => LEVEL_ORDER.map(
      (l) => `<th style="width:${slotWidth}; white-space:nowrap;">${l.shortLabel}</th>`
    ).join("")
  ).join("\n            ");
  const headerStructure = `
    <colgroup>${specsColgroup}</colgroup>
    <thead>
        <tr>
            <th rowspan="3" style="width:${specsWidths[0]}; white-space:nowrap;">TT</th>
            <th rowspan="3" style="width:${specsWidths[1]}">Ch\u1EE7 \u0111\u1EC1</th>
            <th rowspan="3" style="width:${specsWidths[2]}">N\u1ED9i dung/\u0110\u01A1n v\u1ECB ki\u1EBFn th\u1EE9c</th>
            <th rowspan="3" style="width:${specsWidths[3]}">M\u1EE9c \u0111\u1ED9 ki\u1EC3m tra, \u0111\xE1nh gi\xE1</th>
            <th colspan="${totalQuestionCols}">S\u1ED1 c\xE2u h\u1ECFi theo m\u1EE9c \u0111\u1ED9 nh\u1EADn th\u1EE9c</th>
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
  H\xE3y t\u1EA1o **B\u1EA2NG \u0110\u1EB6C T\u1EA2 CHI TI\u1EBET** (Full HTML Document).
  
  ${data.additionalNotes ? `**GHI CH\xDA B\u1ED4 SUNG T\u1EEA NG\u01AF\u1EDCI D\xD9NG (Y\xCAU C\u1EA6U \u01AFU TI\xCAN):**
  "${data.additionalNotes}"
  -> H\xE3y \u0111\u1EA3m b\u1EA3o c\xE1c m\xF4 t\u1EA3 trong B\u1EA3ng \u0111\u1EB7c t\u1EA3 ph\u1EA3n \xE1nh \u0111\xFAng c\xE1c y\xEAu c\u1EA7u b\u1ED5 sung n\xE0y.` : ""}

  **T\xD4 M\xC0U C\u1ED8T (QUAN TR\u1ECCNG):**
  \u0110\u1EC3 d\u1EC5 quan s\xE1t, h\xE3y t\xF4 m\xE0u n\u1EC1n cho c\xE1c c\u1ED9t m\u1EE9c \u0111\u1ED9 nh\u1EADn th\u1EE9c nh\u01B0 sau:
  - C\u1ED9t **Bi\u1EBFt**: M\xE0u xanh d\u01B0\u01A1ng nh\u1EA1t (background-color: #e0f2fe)
  - C\u1ED9t **Hi\u1EC3u**: M\xE0u xanh l\xE1 nh\u1EA1t (background-color: #f0fdf4)
  - C\u1ED9t **V\u1EADn d\u1EE5ng (VD)**: M\xE0u v\xE0ng nh\u1EA1t (background-color: #fefce8)
  \xC1p d\u1EE5ng style n\xE0y v\xE0o c\xE1c th\u1EBB <th> v\xE0 <td> t\u01B0\u01A1ng \u1EE9ng.

  **D\u1EEE LI\u1EC6U \u0110\u1EA6U V\xC0O:**
  1. TH\xD4NG TIN CHUNG: M\xF4n ${subjectStr}, Kh\u1ED1i ${data.grade}.
  2. MA TR\u1EACN \u0110\u1EC0 THI:
  ${matrixContent}
  
  3. Y\xCAU C\u1EA6U C\u1EA6N \u0110\u1EA0T (Objectives):
  ${objectivesMap.join("\n")}

  ${subjectStr.toLowerCase().includes("tin h\u1ECDc") ? `
  **T\xC0I LI\u1EC6U THAM KH\u1EA2O \u0110\u1EB6C T\u1EA2 M\xD4N TIN H\u1ECCC:**
  ${INFORMATICS_SPECS_REFERENCE}
  ` : ""}

  **Y\xCAU C\u1EA6U OUTPUT QUAN TR\u1ECCNG:**
  1. Xu\u1EA5t ra Full HTML Document (<!DOCTYPE html>...). Font Times New Roman 10pt.
  2. **C\u1EA4U TR\xDAC B\u1EA2NG B\u1EAET BU\u1ED8C (CH\u1EC8 G\u1ED2M ${activeTypes.length} D\u1EA0NG TH\u1EE8C \u0110ANG CH\u1ECCN \u2014 T\u1ED4NG ${specsWidths.length} C\u1ED8T, TUY\u1EC6T \u0110\u1ED0I KH\xD4NG TH\xCAM C\u1ED8T D\u1EA0NG 0 C\xC2U):**
     S\u1EED d\u1EE5ng ch\xEDnh x\xE1c c\u1EA5u tr\xFAc Header sau:
     ${headerStructure}
  3. **N\u1ED8I DUNG C\u1ED8T "M\u1EE9c \u0111\u1ED9 ki\u1EC3m tra, \u0111\xE1nh gi\xE1":**
     - PH\u1EA2I \u0111i\u1EC1n n\u1ED9i dung chi ti\u1EBFt cho t\u1EEBng m\u1EE9c \u0111\u1ED9: **Bi\u1EBFt**, **Hi\u1EC3u**, **V\u1EADn d\u1EE5ng**.
     - ${subjectStr.toLowerCase().includes("tin h\u1ECDc") ? '\u01AFU TI\xCAN s\u1EED d\u1EE5ng n\u1ED9i dung t\u1EEB "T\xC0I LI\u1EC6U THAM KH\u1EA2O \u0110\u1EB6C T\u1EA2 M\xD4N TIN H\u1ECCC" \u1EDF tr\xEAn n\u1EBFu b\xE0i h\u1ECDc t\u01B0\u01A1ng \u1EE9ng c\xF3 trong t\xE0i li\u1EC7u.' : "D\u1EF1a v\xE0o ki\u1EBFn th\u1EE9c chuy\xEAn m\xF4n c\u1EE7a m\xF4n h\u1ECDc \u0111\u1EC3 so\u1EA1n th\u1EA3o n\u1ED9i dung chi ti\u1EBFt."}
     - N\u1EBFu d\u1EEF li\u1EC7u \u0111\u1EA7u v\xE0o (Y\xEAu c\u1EA7u c\u1EA7n \u0111\u1EA1t) b\u1ECB thi\u1EBFu ho\u1EB7c ch\u1EC9 c\xF3 d\u1EA5u "...", b\u1EA1n C\xD3 TR\xC1CH NHI\u1EC6M t\u1EF1 so\u1EA1n th\u1EA3o n\u1ED9i dung Y\xEAu c\u1EA7u c\u1EA7n \u0111\u1EA1t chu\u1EA9n ki\u1EBFn th\u1EE9c k\u1EF9 n\u0103ng cho b\xE0i h\u1ECDc \u0111\xF3 d\u1EF1a tr\xEAn t\xEAn b\xE0i, m\xF4n h\u1ECDc v\xE0 kh\u1ED1i l\u1EDBp.
     - TUY\u1EC6T \u0110\u1ED0I KH\xD4NG \u0110\u01AF\u1EE2C \u0111\u1EC3 tr\u1ED1ng ho\u1EB7c ch\u1EC9 ghi d\u1EA5u ba ch\u1EA5m "...".
     - \u0110\u1ECBnh d\u1EA1ng: 
       <strong>Bi\u1EBFt:</strong> [N\u1ED9i dung chi ti\u1EBFt]<br/>
       <strong>Hi\u1EC3u:</strong> [N\u1ED9i dung chi ti\u1EBFt]<br/>
       <strong>V\u1EADn d\u1EE5ng:</strong> [N\u1ED9i dung chi ti\u1EBFt]
  4. **C\xC1C C\u1ED8T ${activeDangList}:**
     - \u0110i\u1EC1n CH\xCDNH X\xC1C m\xE3 c\xE2u h\u1ECFi (C1, C2, C13*, C17 (1.5\u0111)...) l\u1EA5y \u0111\xFAng t\u1EEBng h\xE0ng v\xE0 \u0111\xFAng t\u1EEBng d\u1EA1ng th\u1EE9c t\u1EEB Ma tr\u1EADn sang. Gi\u1EEF \u0111\xFAng s\u1ED1 h\xE0ng b\xE0i h\u1ECDc 1:1 v\u1EDBi Ma tr\u1EADn v\xE0 \`rowspan\` ch\xEDnh x\xE1c cho c\u1ED9t TT v\xE0 Ch\u1EE7 \u0111\u1EC1 (kh\xF4ng tr\xE0n xu\u1ED1ng Footer).
  5. **FOOTER (T\u1ED4NG K\u1EBET) - K\xCDN KHUNG:**
     - Hi\u1EC3n th\u1ECB \u0111\u1EA7y \u0111\u1EE7 3 h\xE0ng footer: T\u1ED5ng s\u1ED1 c\xE2u, T\u1ED5ng \u0111i\u1EC3m, T\u1EC9 l\u1EC7 % (100%).
     - \u1EDE c\u1EA3 3 h\xE0ng footer, \xF4 b\xEAn tr\xE1i B\u1EAET BU\u1ED8C d\xF9ng \`<td colspan="4" style="border:1px solid #000000; text-align:right; font-weight:bold;">\` (g\u1ED9p \u0111\u1EE7 4 c\u1ED9t TT, Ch\u1EE7 \u0111\u1EC1, N\u1ED9i dung, M\u1EE9c \u0111\u1ED9 ki\u1EC3m tra \u0111\xE1nh gi\xE1) \u0111\u1EC3 b\u1EA3ng k\xEDn khung h\xECnh ch\u1EEF nh\u1EADt.
  6. KH\xD4NG tr\u1EA3 v\u1EC1 markdown fences. B\u1EAFt bu\u1ED9c d\xF9ng th\u1EBB <table border="1" cellspacing="0" cellpadding="0" style="border-collapse:collapse; width:100%; table-layout:fixed; font-family:'Times New Roman', serif; font-size:9.5pt;">.
  `;
  const response = await generateContentWithFallback(
    aiMode,
    "specs",
    prompt,
    {
      systemInstruction: SYSTEM_INSTRUCTION,
      temperature: 0.2
    }
  );
  const text = (response.text || "L\u1ED7i t\u1EA1o \u0111\u1EB7c t\u1EA3.").replace(/```html/g, "").replace(/```/g, "").trim();
  return reconcileSpecsHtml(text, matrixContent, data);
}
async function serverGenerateStep3Exam(specsContent, data, aiModeOrModel) {
  const questionConfig = data.questionConfig;
  const subjectStr = data.subject || "";
  const subjectLower = subjectStr.toLowerCase();
  const isIT = subjectLower.includes("tin") || subjectLower.includes("informatics") || subjectLower.includes("c\xF4ng ngh\u1EC7") || subjectLower.includes("computer");
  const scratchInstruction = isIT ? `**Y\xCAU C\u1EA6U V\u1EC0 KH\u1ED0I L\u1EC6NH SCRATCH CHU\u1EA8N SCRATCHBLOCKS 3.0 (B\u1EAET BU\u1ED8C TU\xC2N TH\u1EE6 TUY\u1EC6T \u0110\u1ED0I):**
       1. **CH\u1EE6 \u0110\u1EC0:** N\u1EBFu c\xE2u h\u1ECFi thu\u1ED9c ch\u1EE7 \u0111\u1EC1 "Gi\u1EA3i quy\u1EBFt v\u1EA5n \u0111\u1EC1 v\u1EDBi s\u1EF1 tr\u1EE3 gi\xFAp c\u1EE7a m\xE1y t\xEDnh", **B\u1EAET BU\u1ED8C CH\u1EC8 \u0110\u01AF\u1EE2C PH\xC9P** s\u1EED d\u1EE5ng ng\xF4n ng\u1EEF l\u1EADp tr\xECnh **SCRATCH**. Tuy\u1EC7t \u0111\u1ED1i **KH\xD4NG** d\xF9ng Python, Pascal, hay C++.

       2. **C\u1EA4M TUY\u1EC6T \u0110\u1ED0I T\u1EF0 V\u1EBC SVG, TIKZ HO\u1EB6C HTML/CSS GI\u1EA2 L\u1EACP:**
          - **C\u1EA4M AI** t\u1EF1 v\u1EBD th\u1EBB \`<svg>\`, **C\u1EA4M** d\xF9ng TikZ cho kh\u1ED1i l\u1EC7nh Scratch, **C\u1EA4M** t\u1EF1 sinh th\u1EBB HTML/CSS ki\u1EC3u \`<div class="scratch-canvas">\` ho\u1EB7c \`<span class="scratch-block">\` ho\u1EB7c m\xF4 t\u1EA3 v\u0103n b\u1EA3n gi\u1EA3 l\u1EADp th\xF4.
          - H\u1EC7 th\u1ED1ng s\u1EBD t\u1EF1 \u0111\u1ED9ng d\xF9ng th\u01B0 vi\u1EC7n \`scratchblocks\` (Scratch 3.0) \u0111\u1EC3 render h\xECnh kh\u1ED1i s\u1EAFc n\xE9t t\u1EEB th\u1EBB \`[SCRATCH]...[/SCRATCH]\`.

       3. **B\u1EAET BU\u1ED8C D\xD9NG \u0110\xDANG T\u1EEA KH\xD3A L\u1EC6NH CHU\u1EA8N SCRATCH 3.0 (TUY\u1EC6T \u0110\u1ED0I KH\xD4NG T\u1EF0 B\u1ECAA T\u1EEA G\u1EA6N NGH\u0128A):**
          - M\u1ECDi \u0111o\u1EA1n kh\u1ED1i l\u1EC7nh Scratch (k\u1EC3 c\u1EA3 trong c\xE2u d\u1EABn, \u0111\xE1p \xE1n **A, B, C, D**, b\u1EA3ng \u0110\xFAng/Sai, hay H\u01B0\u1EDBng d\u1EABn ch\u1EA5m) **B\u1EAET BU\u1ED8C** \u0111\u1EB7t trong \`[SCRATCH]...[/SCRATCH]\`, m\u1ED7i l\u1EC7nh m\u1ED9t d\xF2ng thu\u1EA7n t\xFAy (KH\xD4NG ch\xE8n \`<p>\`, \`<div>\`, \`<span>\` v\xE0o b\xEAn trong \`[SCRATCH]...[/SCRATCH]\`).
          - **S\u1EF1 ki\u1EC7n (m\xE0u v\xE0ng):** \`khi b\u1EA5m v\xE0o @greenFlag\`, \`khi b\u1EA5m ph\xEDm [tr\u1EAFng v]\`, \`khi b\u1EA5m v\xE0o nh\xE2n v\u1EADt n\xE0y\`, \`khi nh\u1EADn [tin1 v]\`, \`ph\xE1t tin [tin1 v]\`, \`ph\xE1t tin [tin1 v] v\xE0 \u0111\u1EE3i\`.
          - **Bi\u1EBFn s\u1ED1 & Danh s\xE1ch (m\xE0u cam):**
            + Bi\u1EBFn s\u1ED1: \`\u0111\u1EB7t [t\xEAn_bi\u1EBFn v] th\xE0nh (gi\xE1_tr\u1ECB)\`, \`thay \u0111\u1ED5i [t\xEAn_bi\u1EBFn v] m\u1ED9t l\u01B0\u1EE3ng (gi\xE1_tr\u1ECB)\` (**KH\xD4NG** vi\u1EBFt "t\u0103ng bi\u1EBFn...", "g\xE1n bi\u1EBFn..."), \`hi\u1EC7n bi\u1EBFn s\u1ED1 [t\xEAn_bi\u1EBFn v]\`, \`\u1EA9n bi\u1EBFn s\u1ED1 [t\xEAn_bi\u1EBFn v]\`.
            + Danh s\xE1ch: \`th\xEAm ph\u1EA7n t\u1EED (gi\xE1_tr\u1ECB) v\xE0o trong [danh_s\xE1ch v]\`, \`x\xF3a ph\u1EA7n t\u1EED th\u1EE9 (1) c\u1EE7a [danh_s\xE1ch v]\`, \`X\xF3a h\u1EBFt t\u1EA5t c\u1EA3 trong li\u1EC7t k\xEA [danh_s\xE1ch v]\`, \`th\xEAm ph\u1EA7n t\u1EED (gi\xE1_tr\u1ECB) t\u1EA1i v\u1ECB tr\xED (1) c\u1EE7a [danh_s\xE1ch v]\`, \`thay th\u1EBF ph\u1EA7n t\u1EED th\u1EE9 (1) c\u1EE7a danh s\xE1ch [danh_s\xE1ch v] b\u1EB1ng (gi\xE1_tr\u1ECB)\`, \`(ph\u1EA7n t\u1EED th\u1EE9 (1) c\u1EE7a [danh_s\xE1ch v])\`, \`(k\xEDch th\u01B0\u1EDBc c\u1EE7a [danh_s\xE1ch v])\`, \`<[danh_s\xE1ch v] ch\u1EE9a ph\u1EA7n t\u1EED (gi\xE1_tr\u1ECB)?>\`.
          - **\u0110i\u1EC1u khi\u1EC3n (m\xE0u v\xE0ng cam):** \`l\u1EB7p l\u1EA1i (s\u1ED1_l\u1EA7n)\`, \`li\xEAn t\u1EE5c\`, \`n\u1EBFu <\u0111i\u1EC1u_ki\u1EC7n> th\xEC\`, \`n\u1EBFu <\u0111i\u1EC1u_ki\u1EC7n> th\xEC ... kh\xF4ng th\xEC\`, \`l\u1EB7p l\u1EA1i cho \u0111\u1EBFn khi <\u0111i\u1EC1u_ki\u1EC7n>\`, \`\u0111\u1EE3i \u0111\u1EBFn khi <\u0111i\u1EC1u_ki\u1EC7n>\`, \`\u0111\u1EE3i (1) gi\xE2y\`, \`d\u1EEBng l\u1EA1i [t\u1EA5t c\u1EA3 v]\`. M\u1ECDi kh\u1ED1i bao quanh (C-block) **PH\u1EA2I** \u0111\xF3ng b\u1EB1ng t\u1EEB kh\xF3a \`h\u1EBFt\` (ho\u1EB7c \`end\`) tr\xEAn m\u1ED9t d\xF2ng ri\xEAng.
          - **Ph\xE9p to\xE1n (m\xE0u xanh l\xE1):** \`(() + ())\`, \`(() - ())\`, \`(() * ())\`, \`(() / ())\`, \`(() chia l\u1EA5y d\u01B0 ())\`, \`(l\u1EA5y ng\u1EABu nhi\xEAn t\u1EEB (1) \u0111\u1EBFn (10))\`, \`<() = ()>\`, \`<() > ()>\`, \`<() < ()>\`, \`<<> v\xE0 <>>\`, \`<<> ho\u1EB7c <>>\`, \`<kh\xF4ng ph\u1EA3i <>>\`, \`(k\u1EBFt h\u1EE3p [chu\u1ED7i 1] [chu\u1ED7i 2])\`, \`(k\xFD t\u1EF1 th\u1EE9 (1) c\u1EE7a chu\u1ED7i [chu\u1ED7i])\`, \`(\u0111\u1ED9 d\xE0i c\u1EE7a [chu\u1ED7i])\`, \`(l\xE0m tr\xF2n (x))\`.
          - **Chuy\u1EC3n \u0111\u1ED9ng, Hi\u1EC3n th\u1ECB & C\u1EA3m bi\u1EBFn:** \`di chuy\u1EC3n (10) b\u01B0\u1EDBc\`, \`xoay @turnRight (15) \u0111\u1ED9\`, \`xoay @turnLeft (15) \u0111\u1ED9\`, \`\u0111i t\u1EDBi \u0111i\u1EC3m x: (0) y: (0)\`, \`b\u1EADt l\u1EA1i n\u1EBFu ch\u1EA1m c\u1EA1nh\`, \`n\xF3i [n\u1ED9i_dung] trong (2) gi\xE2y\`, \`n\xF3i [n\u1ED9i_dung]\`, \`h\u1ECFi [c\xE2u_h\u1ECFi] v\xE0 \u0111\u1EE3i\`, \`(tr\u1EA3 l\u1EDDi)\`, \`<\u0111ang ch\u1EA1m [c\u1EA1nh v] ?>\`, \`<ph\xEDm [tr\u1EAFng v] \u0111\u01B0\u1EE3c b\u1EA5m?>\`.

       4. **QUY T\u1EAEC L\u1ED2NG GH\xC9P BI\u1EC2U TH\u1EE8C PH\u1EE8C T\u1EA0P & V\xCD D\u1EE4 M\u1EAAU CHU\u1EA8N:**
          - D\xF9ng \u0111\u1EA7y \u0111\u1EE7 \`(...)\` cho gi\xE1 tr\u1ECB s\u1ED1/chu\u1ED7i/bi\u1EBFn, \`<...>\` cho bi\u1EC3u th\u1EE9c logic \u0111\xFAng/sai, \`[... v]\` cho menu th\u1EA3 xu\u1ED1ng.
          [SCRATCH]
          khi b\u1EA5m v\xE0o @greenFlag
          h\u1ECFi [Nh\u1EADp s\u1ED1 l\u01B0\u1EE3ng:] v\xE0 \u0111\u1EE3i
          \u0111\u1EB7t [SL v] th\xE0nh (tr\u1EA3 l\u1EDDi)
          n\u1EBFu <(SL) > (10)> th\xEC
            \u0111\u1EB7t [Th\xE0nh ti\u1EC1n v] th\xE0nh ((SL) * (15000))
          kh\xF4ng th\xEC
            \u0111\u1EB7t [Th\xE0nh ti\u1EC1n v] th\xE0nh ((SL) * (18000))
          h\u1EBFt
          n\xF3i (k\u1EBFt h\u1EE3p [T\u1ED5ng ti\u1EC1n l\xE0: ] (Th\xE0nh ti\u1EC1n))
          [/SCRATCH]

          V\xED d\u1EE5 khi kh\u1ED1i l\u1EC7nh n\u1EB1m ngay trong \u0111\xE1p \xE1n A, B, C, D:
          \`<p><b>A.</b> [SCRATCH]
\u0111i t\u1EDBi \u0111i\u1EC3m x: (0) y: (0)
[/SCRATCH]</p>\`
      ` : "";
  const activeTypes = getActiveQuestionTypes(questionConfig);
  const activeByKey = /* @__PURE__ */ new Map();
  activeTypes.forEach((t) => activeByKey.set(t.key, t));
  const allEssayScores = [
    ...data.essayScoreDistribution?.biet || [],
    ...data.essayScoreDistribution?.hieu || [],
    ...data.essayScoreDistribution?.van_dung || []
  ];
  const essayScoreText = allEssayScores.length > 0 ? `Chi ti\u1EBFt \u0111i\u1EC3m t\u1EEBng c\xE2u t\u1EF1 lu\u1EADn: ${allEssayScores.map((s) => s + "\u0111").join(", ")}.` : "";
  let structureInstructions = "**C\u1EA4U TR\xDAC \u0110\u1EC0 THI (CH\u1EC8 BAO G\u1ED2M C\xC1C PH\u1EA6N C\xD3 C\xC2U H\u1ECEI \u2014 \u0110\xC1NH S\u1ED0 LA M\xC3 LI\xCAN T\u1EE4C, KH\xD4NG T\u1EA0O TI\xCAU \u0110\u1EC0 TR\u1ED0NG):**\n";
  activeTypes.forEach((t) => {
    const scoreDesc = t.key === "essay" ? `T\u1ED5ng 3.0 \u0111i\u1EC3m${essayScoreText ? ` (${essayScoreText})` : ""}` : `${t.pointsPerQuestion}\u0111/c\xE2u`;
    structureInstructions += `- ${t.phanLabel} (${t.fullName}): ${t.total} c\xE2u (${scoreDesc}).
`;
  });
  const countCheckLines = activeTypes.map((t) => {
    if (t.key === "essay") {
      return `  - ${t.phanLabel} (${t.shortName}) ph\u1EA3i c\xF3 \u0110\xDANG ${t.total} c\xE2u. T\u1ED5ng \u0111i\u1EC3m: 3.0 \u0111i\u1EC3m. ${essayScoreText}`;
    }
    const totalPts = Math.round(t.total * (t.pointsPerQuestion || 0) * 100) / 100;
    return `  - ${t.phanLabel} (${t.shortName}) ph\u1EA3i c\xF3 \u0110\xDANG ${t.total} c\xE2u. T\u1ED5ng \u0111i\u1EC3m: ${totalPts} \u0111i\u1EC3m.`;
  }).join("\n");
  const validationInstructions = `
  **QUY T\u1EAEC AN TO\xC0N & KH\u1EDAP T\u1EF6 L\u1EC6 100% (B\u1EAET BU\u1ED8C TU\xC2N TH\u1EE6 TUY\u1EC6T \u0110\u1ED0I):**
  1. **KH\u1EDAP T\u1EF6 L\u1EC6 100%:** \u0110\u1EC1 thi \u0111\u01B0\u1EE3c t\u1EA1o ra b\u1EAFt bu\u1ED9c ph\u1EA3i kh\u1EDBp ho\xE0n ch\u1EC9nh c\u1EA3 v\u1EC1 s\u1ED1 l\u01B0\u1EE3ng c\xE2u h\u1ECFi l\u1EABn m\u1EE9c \u0111\u1ED9 nh\u1EADn th\u1EE9c (Nh\u1EADn bi\u1EBFt - NB, Th\xF4ng hi\u1EC3u - TH, V\u1EADn d\u1EE5ng - VD) \u0111\u01B0\u1EE3c quy \u0111\u1ECBnh c\u1EE5 th\u1EC3 t\u1EA1i m\u1ED7i \xF4 c\u1EE7a Ma tr\u1EADn v\xE0 B\u1EA3ng \u0111\u1EB7c t\u1EA3.
  2. **\u0110\u1ED0I CHI\u1EBEU T\u1EEANG C\xC2U V\u1EDAI C\u1ED8T "M\u1EE8C \u0110\u1ED8 KI\u1EC2M TRA, \u0110\xC1NH GI\xC1" TRONG B\u1EA2NG \u0110\u1EB6C T\u1EA2 (B\u1EAET BU\u1ED8C):**
     Tr\u01B0\u1EDBc khi vi\u1EBFt B\u1EA4T K\u1EF2 c\xE2u h\u1ECFi n\xE0o (c\u1EA3 Tr\u1EAFc nghi\u1EC7m l\u1EABn T\u1EF1 lu\u1EADn), b\u1EA1n B\u1EAET BU\u1ED8C ph\u1EA3i \u0111\u1ED1i chi\u1EBFu c\xE2u h\u1ECFi \u0111\xF3 v\u1EDBi \u0111\xFAng m\u1EE5c t\u01B0\u01A1ng \u1EE9ng trong c\u1ED9t **"M\u1EE9c \u0111\u1ED9 ki\u1EC3m tra, \u0111\xE1nh gi\xE1"** c\u1EE7a B\u1EA3ng \u0111\u1EB7c t\u1EA3 (\u0111\u01B0\u1EE3c tr\xEDch chi ti\u1EBFt ngay trong B\u1EA3ng \xE1nh x\u1EA1 b\xEAn d\u01B0\u1EDBi):
     - **NB (Nh\u1EADn bi\u1EBFt):** Ch\u1EC9 ki\u1EC3m tra ghi nh\u1EDB/nh\u1EADn di\u1EC7n kh\xE1i ni\u1EC7m, \u0111\u1ECBnh ngh\u0129a, t\xEAn g\u1ECDi, k\xFD hi\u1EC7u, thao t\xE1c ho\u1EB7c \u0111\u1EB7c \u0111i\u1EC3m t\u01B0\u1EDDng minh \u0111\xFAng nh\u01B0 m\xF4 t\u1EA3 m\u1EE5c *Bi\u1EBFt*. KH\xD4NG y\xEAu c\u1EA7u suy lu\u1EADn b\u1EAFc c\u1EA7u.
     - **TH (Th\xF4ng hi\u1EC3u):** B\u1EAET BU\u1ED8C y\xEAu c\u1EA7u gi\u1EA3i th\xEDch b\u1EA3n ch\u1EA5t/c\u01A1 ch\u1EBF, so s\xE1nh, ph\xE2n bi\u1EC7t, di\u1EC5n gi\u1EA3i k\u1EBFt qu\u1EA3 ho\u1EB7c ph\xE1t hi\u1EC7n l\u1ED7i sai t\u1EEB v\xED d\u1EE5 c\u1EE5 th\u1EC3 theo \u0111\xFAng m\xF4 t\u1EA3 m\u1EE5c *Hi\u1EC3u*. Tuy\u1EC7t \u0111\u1ED1i kh\xF4ng vi\u1EBFt c\xE2u h\u1ECFi h\u1ECDc v\u1EB9t \u0111\u1ECBnh ngh\u0129a r\u1ED3i g\u1EAFn nh\xE3n TH.
     - **VD (V\u1EADn d\u1EE5ng):** B\u1EAET BU\u1ED8C g\u1EAFn v\u1EDBi t\xECnh hu\u1ED1ng th\u1EF1c t\u1EBF, b\u1ED1i c\u1EA3nh \u0111\u1EDDi s\u1ED1ng/h\u1ECDc t\u1EADp, x\u1EED l\xFD s\u1ED1 li\u1EC7u ho\u1EB7c gi\u1EA3i quy\u1EBFt v\u1EA5n \u0111\u1EC1 th\u1EF1c ti\u1EC5n theo \u0111\xFAng m\xF4 t\u1EA3 m\u1EE5c *V\u1EADn d\u1EE5ng*. \u0110\u1ED1i v\u1EDBi c\xE2u T\u1EF1 lu\u1EADn m\u1EE9c VD, ph\u1EA3i c\xF3 t\xECnh hu\u1ED1ng c\u1EE5 th\u1EC3 v\xE0 y\xEAu c\u1EA7u h\u1ECDc sinh ph\xE2n t\xEDch, thi\u1EBFt k\u1EBF ho\u1EB7c \u0111\u1EC1 xu\u1EA5t gi\u1EA3i ph\xE1p.
  3. **C\u1EA4M T\u1EF0 \xDD \u0110\u1ED4I M\u1EE8C \u0110\u1ED8:** Tuy\u1EC7t \u0111\u1ED1i kh\xF4ng \u0111\u01B0\u1EE3c t\u1EF1 \xFD thay \u0111\u1ED5i n\u1ED9i dung c\xE2u h\u1ECFi ho\u1EB7c n\xE2ng/h\u1EA1 m\u1EE9c \u0111\u1ED9 nh\u1EADn th\u1EE9c c\u1EE7a c\xE2u h\u1ECFi so v\u1EDBi ma tr\u1EADn v\xE0 b\u1EA3ng \u0111\u1EB7c t\u1EA3 g\u1ED1c. Tr\xEAn ma tr\u1EADn/b\u1EA3ng \u0111\u1EB7c t\u1EA3 ghi m\u1EE9c \u0111\u1ED9 n\xE0o (v\xED d\u1EE5: Th\xF4ng hi\u1EC3u) th\xEC c\xE2u h\u1ECFi t\u01B0\u01A1ng \u1EE9ng trong \u0111\u1EC1 ph\u1EA3i \u0111\xFAng chu\u1EA9n m\u1EE9c \u0111\u1ED9 \u0111\xF3, kh\xF4ng \u0111\u01B0\u1EE3c l\u1EA5y c\xE2u h\u1ECFi V\u1EADn d\u1EE5ng r\u1ED3i g\u1EAFn m\xE1c Th\xF4ng hi\u1EC3u.
  4. **C\u01A0 CH\u1EBE KI\u1EC2M L\u1ED6I & B\xC1O C\xC1O (N\u1EBEU TH\u1EA4T B\u1EA0I):**
     N\u1EBFu b\u1EA5t k\u1EF3 c\xE2u h\u1ECFi n\xE0o \u0111\u01B0\u1EE3c y\xEAu c\u1EA7u trong Ma tr\u1EADn ho\u1EB7c B\u1EA3ng \u0111\u1EB7c t\u1EA3 m\xE0 b\u1EA1n KH\xD4NG th\u1EC3 \u0111\xE1p \u1EE9ng \u0111\xFAng m\u1EE9c \u0111\u1ED9 nh\u1EADn th\u1EE9c t\u01B0\u01A1ng \u1EE9ng (do kho d\u1EEF li\u1EC7u c\xE2u h\u1ECFi, t\xE0i li\u1EC7u \u0111\xEDnh k\xE8m, ho\u1EB7c ghi ch\xFA kh\xF4ng c\xF3 \u0111\u1EE7 th\xF4ng tin ho\u1EB7c m\xE2u thu\u1EABn), b\u1EA1n **PH\u1EA2I D\u1EEANG QU\xC1 TR\xCCNH SINH \u0110\u1EC0** ngay l\u1EADp t\u1EE9c v\xE0 ch\u1EC9 tr\u1EA3 v\u1EC1 duy nh\u1EA5t m\u1ED9t th\xF4ng b\xE1o l\u1ED7i chi ti\u1EBFt theo \u0111\u1ECBnh d\u1EA1ng sau:
     "L\u1ED7i: Kh\xF4ng th\u1EC3 sinh c\xE2u h\u1ECFi [S\u1ED1 th\u1EE9 t\u1EF1 c\xE2u] m\u1EE9c \u0111\u1ED9 [[M\u1EE9c \u0111\u1ED9 nh\u1EADn th\u1EE9c]] cho [[T\xEAn b\xE0i/ch\u1EE7 \u0111\u1EC1]]. Vui l\xF2ng \u0111i\u1EC1u ch\u1EC9nh l\u1EA1i Ma tr\u1EADn ho\u1EB7c B\u1EA3ng \u0111\u1EB7c t\u1EA3."
     V\xED d\u1EE5: "L\u1ED7i: Kh\xF4ng th\u1EC3 sinh c\xE2u h\u1ECFi 12 m\u1EE9c \u0111\u1ED9 [Th\xF4ng hi\u1EC3u] cho [B\xE0i 15]. Vui l\xF2ng \u0111i\u1EC1u ch\u1EC9nh l\u1EA1i Ma tr\u1EADn ho\u1EB7c B\u1EA3ng \u0111\u1EB7c t\u1EA3."
     *L\u01B0u \xFD:* Khi tr\u1EA3 v\u1EC1 th\xF4ng b\xE1o l\u1ED7i, kh\xF4ng tr\u1EA3 v\u1EC1 b\u1EA5t k\u1EF3 n\u1ED9i dung HTML hay v\u0103n b\u1EA3n n\xE0o kh\xE1c.

  **KI\u1EC2M TRA S\u1ED0 L\u01AF\u1EE2NG V\xC0 \u0110I\u1EC2M S\u1ED0 (B\u1EAET BU\u1ED8C):**
  - B\u1EA1n PH\u1EA2I \u0111\u1EBFm ch\xEDnh x\xE1c s\u1ED1 l\u01B0\u1EE3ng c\xE2u h\u1ECFi \u0111\u01B0\u1EE3c t\u1EA1o ra cho t\u1EEBng ph\u1EA7n v\xE0 \u0111\u1ED1i chi\u1EBFu v\u1EDBi B\u1EA3ng \u0111\u1EB7c t\u1EA3.
  - TUY\u1EC6T \u0110\u1ED0I KH\xD4NG t\u1EA1o ti\xEAu \u0111\u1EC1 hay n\u1ED9i dung cho c\xE1c d\u1EA1ng th\u1EE9c c\xF3 0 c\xE2u. \u0110\xE1nh s\u1ED1 th\u1EE9 t\u1EF1 PH\u1EA6N I..${activeTypes[activeTypes.length - 1]?.roman || "I"} li\xEAn t\u1EE5c theo \u0111\xFAng c\u1EA5u tr\xFAc d\u01B0\u1EDBi \u0111\xE2y:
${countCheckLines}
  - T\u1ED4NG \u0110I\u1EC2M TO\xC0N B\xC0I PH\u1EA2I CH\xCDNH X\xC1C L\xC0 10.0 \u0110I\u1EC2M.
  `;
  let preSelectedQuestionsText = "";
  if (data.preSelectedQuestions && data.preSelectedQuestions.length > 0) {
    preSelectedQuestionsText = `
**C\xC2U H\u1ECEI CH\u1EC8 \u0110\u1ECANH T\u1EEA KHO (B\u1EAET BU\u1ED8C S\u1EEC D\u1EE4NG):**
B\u1EA1n B\u1EAET BU\u1ED8C ph\u1EA3i \u0111\u01B0a c\xE1c c\xE2u h\u1ECFi sau v\xE0o \u0111\xFAng ph\u1EA7n t\u01B0\u01A1ng \u1EE9ng trong \u0111\u1EC1 thi:
`;
    data.preSelectedQuestions.forEach((q, idx) => {
      preSelectedQuestionsText += `
--- C\xE2u ch\u1EC9 \u0111\u1ECBnh ${idx + 1} (D\u1EA1ng: ${q.type}, M\u1EE9c \u0111\u1ED9: ${q.level}) ---
N\u1ED9i dung: ${q.content}
\u0110\xE1p \xE1n: ${q.answer || "Kh\xF4ng c\xF3"}
`;
    });
  }
  const manifest = extractSpecsManifest(specsContent, data);
  const typeDisplayNames = {};
  activeTypes.forEach((t) => {
    typeDisplayNames[t.key] = `${t.phanLabel} - ${t.fullName}`;
  });
  const manifestLines = manifest.length > 0 ? `
**B\u1EA2NG \xC1NH X\u1EA0 C\xC2U H\u1ECEI B\u1EAET BU\u1ED8C (KH\u1EDAP 100% MA TR\u1EACN & \u0110\u1EB6C T\u1EA2 \u2014 \u0110\u1ED0I CHI\u1EBEU T\u1EEANG C\xC2U TR\u01AF\u1EDAC KHI SO\u1EA0N):**
` + manifest.map(
    (m) => `- C\xE2u ${m.num} (${typeDisplayNames[m.type] || m.type}, ${m.score}\u0111): M\u1EE9c \u0111\u1ED9 [${m.levelCode} - ${m.levelLabel}] \u2014 B\xE0i h\u1ECDc [${m.lessonName}]${m.specRequirement ? ` | Y\xEAu c\u1EA7u \u0111\u1ED1i chi\u1EBFu t\u1EEB c\u1ED9t "M\u1EE9c \u0111\u1ED9 ki\u1EC3m tra, \u0111\xE1nh gi\xE1": "${m.specRequirement}"` : ""}`
  ).join("\n") + `
T\u1ED5ng s\u1ED1 c\xE2u b\u1EAFt bu\u1ED9c: ${manifest.length} c\xE2u.
` : "";
  const examTitleLabel = data.examType ? `B\xC0I KI\u1EC2M TRA ${data.examType.toUpperCase()}` : "B\xC0I KI\u1EC2M TRA \u0110\u1ECANH K\u1EF2";
  const wordRefText = (data.referenceFiles || []).map(
    (f) => f.docxText ? `--- T\xC0I LI\u1EC6U THAM KH\u1EA2O (${f.name}) ---
${f.docxText}
--- H\u1EBET ---` : ""
  ).filter(Boolean).join("\n\n");
  const isOmrSheet = data.examFormat === "omr-sheet";
  const examCodeLabel = (data.examCode || "").trim();
  const headerFormatPrompt = isOmrSheet ? `**1. HEADER \u0110\u1EC0 THI M\u1EAAU PHI\u1EBEU T\xD4 TR\u1EAEC NGHI\u1EC6M (B\u1EAET BU\u1ED8C \u2014 KH\xD4NG C\xD3 KHUNG \u0110I\u1EC2M & L\u1EDCI NH\u1EACN X\xC9T):**
  - **B\u1EAET BU\u1ED8C:** B\u1ECDc ph\u1EA7n ti\xEAu \u0111\u1EC1 \u0111\u1EA7u trang cho \u0111\u1EBFn ch\u1EEF '\u0110\u1EC0 B\xC0I' v\xE0o th\u1EBB \`<div class="exam-header-block" style="text-align: center;">...</div>\`.
  - T\u1EA1o b\u1EA3ng ti\xEAu \u0111\u1EC1 kh\xF4ng vi\u1EC1n \`<table class="omr-header-table header-table" border="0" style="width:100%; border:none !important; border-collapse:collapse;">\` g\u1ED3m 2 c\u1ED9t c\xE2n gi\u1EEFa (C\u1ED9t tr\xE1i 45%: **TR\u01AF\u1EDCNG THCS ........................** / *N\u0103m h\u1ECDc ....*; C\u1ED9t ph\u1EA3i 55%: **${examTitleLabel}** / **M\xD4N: ${subjectStr.toUpperCase()}** / *Th\u1EDDi gian l\xE0m b\xE0i: ${data.duration} Ph\xFAt*).
  - Ngay d\u01B0\u1EDBi \u0111\xF3 t\u1EA1o b\u1EA3ng th\xF4ng tin th\xED sinh kh\xF4ng vi\u1EC1n \`<table class="omr-candidate-table" border="0" style="width:100%; border:none !important; border-collapse:collapse; margin-top:6px;">\`:
    + C\u1ED9t tr\xE1i: \`<b>H\u1ECD v\xE0 t\xEAn th\xED sinh:</b> ................................................... &nbsp;&nbsp; <b>S\u1ED1 b\xE1o danh:</b> ......................\`
    ${examCodeLabel ? `+ C\u1ED9t ph\u1EA3i (\xF4 \u0111\xF3ng khung \`class="omr-exam-code-cell"\`, vi\u1EC1n \`1.5px solid #000\`): \`<b>M\xE3 \u0111\u1EC1: ${examCodeLabel}</b>\`` : ""}
  - **TUY\u1EC6T \u0110\u1ED0I KH\xD4NG** t\u1EA1o b\u1EA3ng "\u0110i\u1EC3m | L\u1EDDi nh\u1EADn x\xE9t c\u1EE7a th\u1EA7y (c\xF4) gi\xE1o".
  - Ti\xEAu \u0111\u1EC1 gi\u1EEFa: \`<h2 style="text-align: center; font-weight: bold; margin: 12px 0;"><b>\u0110\u1EC0 B\xC0I</b></h2>\`` : `**1. HEADER \u0110\u1EC0 THI V\xC0 KH\u1ED0I TI\xCAU \u0110\u1EC0 (B\u1EAET BU\u1ED8C \u2014 KH\xD4NG D\xD9NG CHU\u1ED6I D\u1EA4U CH\u1EA4M "......."):**
  - **B\u1EAET BU\u1ED8C:** B\u1ECDc to\xE0n b\u1ED9 ph\u1EA7n th\xF4ng tin t\u1EEB \u0111\u1EA7u trang cho \u0111\u1EBFn ch\u1EEF '\u0110\u1EC0 B\xC0I' v\xE0o th\u1EBB \`<div class="exam-header-block" style="text-align: center;">...</div>\`.
  - B\xEAn trong kh\u1ED1i ti\xEAu \u0111\u1EC1 n\xE0y, k\u1EBB b\u1EA3ng kh\xF4ng vi\u1EC1n (\`<table class="header-table" border="0" style="width:100%; border:none !important; border-collapse:collapse;">\`) g\u1ED3m 2 c\u1ED9t:
    + **C\u1ED9t Tr\xE1i (45%):** Ch\u1EE9a b\u1EA3ng con kh\xF4ng vi\u1EC1n \`class="header-fill-table"\` \u0111\u1EC3 c\xE1c d\xF2ng th\u1EB3ng h\xE0ng tuy\u1EC7t \u0111\u1ED1i (KH\xD4NG d\xF9ng chu\u1ED7i d\u1EA5u ch\u1EA5m \`....\` th\u1EE7 c\xF4ng):
      \`\`\`html
      <table border="0" cellpadding="0" cellspacing="0" class="header-fill-table" style="width:100%; border:none !important; border-collapse:collapse;">
        <tr>
          <td style="border:none !important; width:1%; white-space:nowrap; font-weight:bold; padding:2px 6px 2px 0; text-align:left !important;">TR\u01AF\u1EDCNG THCS</td>
          <td class="header-dotted-cell" style="border:none !important; border-bottom:1pt dotted #000 !important; padding:2px 0;">&nbsp;</td>
        </tr>
        <tr>
          <td style="border:none !important; width:1%; white-space:nowrap; padding:2px 6px 2px 0; text-align:left !important;">L\u1EDBp:</td>
          <td class="header-dotted-cell" style="border:none !important; border-bottom:1pt dotted #000 !important; padding:2px 0;">&nbsp;</td>
        </tr>
        <tr>
          <td style="border:none !important; width:1%; white-space:nowrap; padding:2px 6px 2px 0; text-align:left !important;">H\u1ECD v\xE0 t\xEAn:</td>
          <td class="header-dotted-cell" style="border:none !important; border-bottom:1pt dotted #000 !important; padding:2px 0;">&nbsp;</td>
        </tr>
      </table>
      \`\`\`
    + **C\u1ED9t Ph\u1EA3i (55%, c\u0103n gi\u1EEFa):**
      \`<b>${examTitleLabel}</b><br>M\xD4N: ${subjectStr.toUpperCase()}<br><i>Th\u1EDDi gian l\xE0m b\xE0i: ${data.duration} Ph\xFAt</i>\`
  - **KHUNG \u0110I\u1EC2M & NH\u1EACN X\xC9T (B\u1EAET BU\u1ED8C):**
    Ngay d\u01B0\u1EDBi Header, k\u1EBB b\u1EA3ng (\`<table border="1" style="width:100%; border-collapse:collapse;">\`):
    * C\u1ED9t 1 (30% width, cao 80px): **\u0110i\u1EC3m**
    * C\u1ED9t 2 (70% width, cao 80px): **L\u1EDDi nh\u1EADn x\xE9t c\u1EE7a th\u1EA7y (c\xF4) gi\xE1o:** (\u0110\u1EC3 tr\u1ED1ng)
  - Ti\xEAu \u0111\u1EC1 gi\u1EEFa: \`<h2 style="text-align: center; font-weight: bold; margin: 15px 0;"><b>\u0110\u1EC0 B\xC0I</b></h2>\``;
  const type1Info = activeByKey.get("type1");
  const type2Info = activeByKey.get("type2");
  const type3Info = activeByKey.get("type3");
  const type4Info = activeByKey.get("type4");
  const essayInfo = activeByKey.get("essay");
  const part1GridPrompt = type1Info ? isOmrSheet ? `- **TUY\u1EC6T \u0110\u1ED0I KH\xD4NG** t\u1EA1o b\u1EA3ng "C\xE2u 1, 2... | \u0110\xE1p \xE1n" \u1EDF \u0111\u1EA7u ${type1Info.phanLabel} (v\xEC h\u1ECDc sinh t\xF4 tr\u1EF1c ti\u1EBFp tr\xEAn Phi\u1EBFu TLTN).` : `- **B\u1EAET BU\u1ED8C:** Ngay d\u01B0\u1EDBi ti\xEAu \u0111\u1EC1 ${type1Info.phanLabel}, t\u1EA1o **KHUNG TR\u1EA2 L\u1EDCI CHO H\u1ECCC SINH** (B\u1EA3ng 2 d\xF2ng: d\xF2ng 1 ghi C\xE2u 1..${type1Info.total}, d\xF2ng 2 "\u0110\xE1p \xE1n" \u0111\u1EC3 tr\u1ED1ng; n\u1EBFu nhi\u1EC1u h\u01A1n 10 c\xE2u th\xEC chia t\u1ED1i \u0111a 10 c\xE2u/h\xE0ng \u0111\u1EC3 kh\xF4ng b\u1ECB tr\xE0n c\u1ED9t v\xE0 gi\u1EEF ch\u1EEF "\u0110\xE1p \xE1n" tr\xEAn 1 d\xF2ng).` : "";
  const part1SectionPrompt = type1Info ? `**${type1Info.phanLabel}. TR\u1EAEC NGHI\u1EC6M NHI\u1EC0U L\u1EF0A CH\u1ECCN (${type1Info.total} c\xE2u):**
  ${part1GridPrompt}
  - **\u0110\u1ECANH D\u1EA0NG C\xC2U H\u1ECEI (QUAN TR\u1ECCNG):**
    M\u1ED7i c\xE2u h\u1ECFi B\u1EAET BU\u1ED8C d\xF9ng th\u1EBB \`<p>\` ri\xEAng cho l\u1EDDi d\u1EABn v\xE0 4 th\u1EBB \`<p>\` ri\xEAng cho 4 \u0111\xE1p \xE1n A, B, C, D:
    \`<p><b>C\xE2u X.</b> (M\u1EE9c \u0111\u1ED9 - B\xE0i Y) [N\u1ED9i dung c\xE2u h\u1ECFi]</p>\`
    \`<p><b>A.</b> ...</p>\`
    \`<p><b>B.</b> ...</p>\`
    \`<p><b>C.</b> ...</p>\`
    \`<p><b>D.</b> ...</p>\`
    *(M\u1EE9c \u0111\u1ED9 l\u1EA5y \u0110\xDANG t\u1EEB B\u1EA3ng \xE1nh x\u1EA1: NB=Bi\u1EBFt, TH=Hi\u1EC3u, VD=V\u1EADn d\u1EE5ng)*
  - **PH\xC2N B\u1ED4 \u0110\xC1P \xC1N \u0110\xDANG C\xC2N B\u1EB0NG TUY\u1EC6T \u0110\u1ED0I (QUAN TR\u1ECCNG):**
    + T\u1ED5ng s\u1ED1 c\xE2u ${type1Info.phanLabel} l\xE0 ${type1Info.total} c\xE2u. S\u1ED1 l\u01B0\u1EE3ng \u0111\xE1p \xE1n \u0111\xFAng A, B, C, D ph\u1EA3i **C\xC2N B\u1EB0NG T\u01AF\u01A0NG \u0110\u1ED0I** (m\u1ED7i \u0111\xE1p \xE1n xu\u1EA5t hi\u1EC7n kho\u1EA3ng ${Math.floor(type1Info.total / 4)} \u0111\u1EBFn ${Math.ceil(type1Info.total / 4)} l\u1EA7n).
    + X\xE1o tr\u1ED9n th\u1EE9 t\u1EF1 ng\u1EABu nhi\xEAn, KH\xD4NG l\u1EB7p l\u1EA1i c\xF9ng m\u1ED9t ch\u1EEF c\xE1i qu\xE1 2 c\xE2u li\xEAn ti\u1EBFp, KH\xD4NG d\u1ED3n v\xE0o \u0111\xE1p \xE1n B.` : "";
  const part2Prompt = type2Info ? isOmrSheet ? `**${type2Info.phanLabel}. \u0110\xDANG/SAI (D\u1EA0NG PHI\u1EBEU T\xD4 \u2014 KH\xD4NG K\u1EBA B\u1EA2NG \u0110/S):**
  - Ti\xEAu \u0111\u1EC1: ${type2Info.phanLabel}. \u0110\xDANG/SAI (Th\xED sinh t\xF4 \u0110\xFAng ho\u1EB7c Sai cho m\u1ED7i \xFD a, b, c, d tr\xEAn Phi\u1EBFu tr\u1EA3 l\u1EDDi tr\u1EAFc nghi\u1EC7m)...
  - V\u1EDBi m\u1ED7i c\xE2u h\u1ECFi:
    + Vi\u1EBFt l\u1EDDi d\u1EABn (k\xE8m \u0111\xFAng th\u1EBB \`<b>C\xE2u X.</b> (M\u1EE9c \u0111\u1ED9 - B\xE0i Y)\`).
    + **KH\xD4NG** k\u1EBB b\u1EA3ng c\xF3 c\u1ED9t \u0110 | S. Li\u1EC7t k\xEA c\xE1c m\u1EC7nh \u0111\u1EC1 b\xEAn d\u01B0\u1EDBi b\u1EB1ng c\xE1c \u0111o\u1EA1n v\u0103n ri\xEAng:
      \`<p class="omr-tf-item"><b>a)</b> [N\u1ED9i dung m\u1EC7nh \u0111\u1EC1 a]</p>\`
      \`<p class="omr-tf-item"><b>b)</b> [N\u1ED9i dung m\u1EC7nh \u0111\u1EC1 b]</p>\`
      \`<p class="omr-tf-item"><b>c)</b> [N\u1ED9i dung m\u1EC7nh \u0111\u1EC1 c]</p>\`
      \`<p class="omr-tf-item"><b>d)</b> [N\u1ED9i dung m\u1EC7nh \u0111\u1EC1 d]</p>\`` : `**${type2Info.phanLabel}. \u0110\xDANG/SAI:**
  - Ti\xEAu \u0111\u1EC1: ${type2Info.phanLabel}. \u0110\xDANG/SAI...
  - V\u1EDBi m\u1ED7i c\xE2u h\u1ECFi:
    + Vi\u1EBFt l\u1EDDi d\u1EABn (k\xE8m \u0111\xFAng th\u1EBB \`<b>C\xE2u X.</b> (M\u1EE9c \u0111\u1ED9 - B\xE0i Y)\`).
    + K\u1EBB **B\u1EA2NG 3 C\u1ED8T** (b\u1EAFt bu\u1ED9c): | L\u1EC7nh h\u1ECFi | \u0110 | S |
    + C\xE1c d\xF2ng: a), b), c), d) [N\u1ED9i dung m\u1EC7nh \u0111\u1EC1] | | |` : "";
  const part3Prompt = type3Info ? isOmrSheet ? `**${type3Info.phanLabel}. GH\xC9P N\u1ED0I (CH\u1EC8 2 C\u1ED8T \u2014 KH\xD4NG C\xD3 C\u1ED8T "GH\xC9P N\u1ED0I"/"TR\u1EA2 L\u1EDCI"):**
  - Ti\xEAu \u0111\u1EC1: ${type3Info.phanLabel}. GH\xC9P N\u1ED0I... (m\u1ED7i c\xE2u c\xF3 \`<b>C\xE2u X.</b> (M\u1EE9c \u0111\u1ED9 - B\xE0i Y)\`).
  - **B\u1EAET BU\u1ED8C** ch\u1EC9 k\u1EBB **B\u1EA2NG 2 C\u1ED8T** (\`<table class="omr-matching-table" border="1" style="width:100%; table-layout:fixed; border-collapse:collapse;">\`): **C\u1ED9t A** (50%, \u0111\xE1nh s\u1ED1 1., 2., 3., 4....) | **C\u1ED9t B** (50%, \u0111\xE1nh ch\u1EEF A., B., C., D....). Tuy\u1EC7t \u0111\u1ED1i KH\xD4NG t\u1EA1o c\u1ED9t th\u1EE9 3 "Gh\xE9p n\u1ED1i" ho\u1EB7c "Tr\u1EA3 l\u1EDDi".` : `**${type3Info.phanLabel}. GH\xC9P N\u1ED0I:**
  - Ti\xEAu \u0111\u1EC1: ${type3Info.phanLabel}. GH\xC9P N\u1ED0I... (m\u1ED7i c\xE2u c\xF3 \`<b>C\xE2u X.</b> (M\u1EE9c \u0111\u1ED9 - B\xE0i Y)\`).
  - K\u1EBB **B\u1EA2NG 3 C\u1ED8T**: | C\u1ED9t A | C\u1ED9t B | Gh\xE9p n\u1ED1i |` : "";
  const part4Prompt = type4Info ? `**${type4Info.phanLabel}. \u0110I\u1EC0N KHUY\u1EBET (${type4Info.total} c\xE2u):**
  - Ti\xEAu \u0111\u1EC1: ${type4Info.phanLabel}. \u0110I\u1EC0N KHUY\u1EBET...
  - M\u1ED7i c\xE2u ghi r\xF5 \`<b>C\xE2u X.</b> (M\u1EE9c \u0111\u1ED9 - B\xE0i Y)\` v\xE0 ch\u1ED7 tr\u1ED1ng \`.............\` r\xF5 r\xE0ng.` : "";
  const essayPrompt = essayInfo ? `**${essayInfo.phanLabel}. T\u1EF0 LU\u1EACN (${essayInfo.total} c\xE2u \u2014 T\u1ED5ng 3.0 \u0111i\u1EC3m):**
  - Ti\xEAu \u0111\u1EC1: ${essayInfo.phanLabel}. T\u1EF0 LU\u1EACN...
  - M\u1ED7i c\xE2u ghi r\xF5 \`<b>C\xE2u X.</b> (M\u1EE9c \u0111\u1ED9 - B\xE0i Y) (x.x \u0111i\u1EC3m)\` \u0111\xFAng theo ph\xE2n ph\u1ED1i \u0111i\u1EC3m.` : "";
  const answerKeyLines = activeTypes.map((t) => {
    if (t.key === "type1")
      return `  - ${t.phanLabel} (Tr\u1EAFc nghi\u1EC7m): B\u1EA3ng \u0111\xE1p \xE1n ngang (D\xF2ng 1: \`C\xE2u | 1 | 2 ... | ${t.total}\`, D\xF2ng 2: \`\u0110\xE1p \xE1n | ...\`), kh\u1EDBp 100% v\u1EDBi \u0111\u1EC1 b\xE0i.`;
    if (t.key === "type2")
      return `  - ${t.phanLabel} (\u0110\xFAng/Sai): V\u1EDBi m\u1ED7i c\xE2u h\u1ECFi, k\u1EBB b\u1EA3ng 3 c\u1ED9t (Ph\u01B0\u01A1ng \xE1n | \u0110\xFAng | Sai) v\xE0 \u0111\xE1nh d\u1EA5u X v\xE0o \xF4 t\u01B0\u01A1ng \u1EE9ng.`;
    if (t.key === "type3")
      return `  - ${t.phanLabel} (Gh\xE9p n\u1ED1i): \u0110\xE1p \xE1n d\u1EA1ng li\u1EC7t k\xEA (VD: 1-B, 2-A...) ho\u1EB7c b\u1EA3ng.`;
    if (t.key === "type4")
      return `  - ${t.phanLabel} (\u0110i\u1EC1n khuy\u1EBFt): \u0110\xE1p \xE1n t\u1EEB kh\xF3a.`;
    return `  - ${t.phanLabel} (T\u1EF1 lu\u1EADn): **B\u1EAET BU\u1ED8C** k\u1EBB b\u1EA3ng 3 c\u1ED9t cho m\u1ED7i c\xE2u t\u1EF1 lu\u1EADn: | \xDD/B\u01B0\u1EDBc gi\u1EA3i | N\u1ED9i dung tr\u1EA3 l\u1EDDi chi ti\u1EBFt | \u0110i\u1EC3m |. Thang \u0111i\u1EC3m chia nh\u1ECF \u0111\u1EBFn **0.25 \u0111i\u1EC3m** ho\u1EB7c **0.5 \u0111i\u1EC3m** cho t\u1EEBng \xFD, t\u1ED5ng ${t.phanLabel} ch\xEDnh x\xE1c l\xE0 **3.0 \u0111i\u1EC3m** (T\u1ED5ng to\xE0n b\xE0i: **10.0 \u0111i\u1EC3m**).`;
  }).join("\n");
  const sectionPromptsBlock = [
    part1SectionPrompt,
    part2Prompt,
    part3Prompt,
    part4Prompt,
    essayPrompt
  ].filter(Boolean).join("\n\n  ");
  const prompt = `
  D\u1EF1a tr\xEAn **B\u1EA3ng \u0111\u1EB7c t\u1EA3** sau (HTML):
  ${specsContent}
  ${manifestLines}
  ${wordRefText ? `
**N\u1ED8I DUNG T\xC0I LI\u1EC6U THAM KH\u1EA2O WORD:**
${wordRefText}
` : ""}
  ${data.referenceFiles && data.referenceFiles.length > 0 ? `**N\u1ED8I DUNG THAM KH\u1EA2O T\u1EEA T\xC0I LI\u1EC6U \u0110\xCDNH K\xC8M (\u01AFU TI\xCAN S\u1EEC D\u1EE4NG \u0110\u1EC2 T\u1EA0O C\xC2U H\u1ECEI).**` : ""}
  ${data.additionalNotes ? `**GHI CH\xDA B\u1ED4 SUNG T\u1EEA NG\u01AF\u1EDCI D\xD9NG (B\u1EAET BU\u1ED8C TU\xC2N TH\u1EE6):**
${data.additionalNotes}` : ""}
  ${preSelectedQuestionsText}

  H\xE3y so\u1EA1n th\u1EA3o **\u0110\u1EC0 THI HO\xC0N CH\u1EC8NH** v\xE0 **H\u01AF\u1EDANG D\u1EAAN CH\u1EA4M** (\u0110\xE1p \xE1n) tu\xE2n th\u1EE7 nghi\xEAm ng\u1EB7t \u0111\u1ECBnh d\u1EA1ng v\u0103n b\u1EA3n m\u1EABu (MAU DE.pdf).
  
  ${scratchInstruction}
  ${structureInstructions}
  ${validationInstructions}

  **Y\xCAU C\u1EA6U \u0110\u1ECANH D\u1EA0NG B\u1EA2NG (TABLE GRID):**
  - T\u1EA5t c\u1EA3 c\xE1c b\u1EA3ng trong \u0111\u1EC1 (B\u1EA3ng trong n\u1ED9i dung c\xE2u h\u1ECFi, b\u1EA3ng \u0111\xE1p \xE1n) **B\u1EAET BU\u1ED8C** s\u1EED d\u1EE5ng \u0111\u1ECBnh d\u1EA1ng **Table Grid** (\u0111\u01B0\u1EDDng k\u1EBB \u0111\u01A1n, li\u1EC1n m\u1EA1ch, m\xE0u \u0111en).
  - S\u1EED d\u1EE5ng th\u1EBB <table border="1" style="border-collapse: collapse; width: 100%;"> v\xE0 CSS: border: 1px solid black; border-collapse: collapse;

  **Y\xCAU C\u1EA6U H\xCCNH TH\u1EE8C & N\u1ED8I DUNG:**

  ${headerFormatPrompt}

  ${sectionPromptsBlock}

  **H\u01AF\u1EDANG D\u1EAAN CH\u1EA4M V\xC0 THANG \u0110I\u1EC2M (Cu\u1ED1i t\xE0i li\u1EC7u):**
  - Ti\xEAu \u0111\u1EC1: H\u01AF\u1EDANG D\u1EAAN CH\u1EA4M V\xC0 THANG \u0110I\u1EC2M.
  - \u0110\xE1nh s\u1ED1 ph\u1EA7n trong H\u01B0\u1EDBng d\u1EABn ch\u1EA5m PH\u1EA2I kh\u1EDBp 100% v\u1EDBi \u0111\u1EC1 b\xE0i (${activeTypes.map((t) => `${t.phanLabel} (${t.shortName})`).join(", ")}):
${answerKeyLines}
  
  **\u0110\u1ECANH D\u1EA0NG C\xC2U H\u1ECEI C\xD3 B\u1EA2NG:**
  - V\u1EDBi b\u1EA5t k\u1EF3 c\xE2u h\u1ECFi n\xE0o c\xF3 ch\u1EE9a b\u1EA3ng d\u1EEF li\u1EC7u, b\u1EA3ng \u0111\xF3 ph\u1EA3i \u0111\u01B0\u1EE3c k\u1EBB khung r\xF5 r\xE0ng (Table Grid). Tuy\u1EC7t \u0111\u1ED1i kh\xF4ng \u0111\u1EC3 \u1EA9n vi\u1EC1n.

  **Y\xCAU C\u1EA6U OUTPUT:**
  1. Ch\u1EC9 xu\u1EA5t ra Full HTML Document (<!DOCTYPE html>...). 
  2. Font Times New Roman, size 14pt, line-height 1.0.
  3. KH\xD4NG tr\u1EA3 v\u1EC1 markdown.
  4. CSS quan tr\u1ECDng (B\u1EAET BU\u1ED8C TU\xC2N TH\u1EE6):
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
  let contents = prompt;
  const supportedInlineFiles = (data.referenceFiles || []).filter((f) => {
    if (!f?.base64) return false;
    const lower = (f.name || "").toLowerCase();
    if (lower.endsWith(".docx") || lower.endsWith(".doc") || lower.endsWith(".xlsx") || lower.endsWith(".xls")) {
      return false;
    }
    return true;
  });
  if (supportedInlineFiles.length > 0) {
    contents = {
      parts: [
        ...supportedInlineFiles.map((f) => {
          let mimeType = f.type || "";
          const lower = (f.name || "").toLowerCase();
          if (lower.endsWith(".pdf")) mimeType = "application/pdf";
          else if (mimeType.startsWith("image/")) mimeType = "image/jpeg";
          else if (!mimeType || mimeType === "application/octet-stream")
            mimeType = "text/plain";
          return {
            inlineData: {
              mimeType,
              data: f.base64
            }
          };
        }),
        { text: prompt }
      ]
    };
  }
  let finalSystemInstruction = SYSTEM_INSTRUCTION;
  if (data.useTikZ) {
    finalSystemInstruction += "\n\nB\u1EAET BU\u1ED8C: N\u1EBFu c\xE2u h\u1ECFi c\u1EA7n h\xECnh \u1EA3nh minh h\u1ECDa, h\xE3y sinh m\xE3 l\u1EC7nh TikZ chu\u1EA9n x\xE1c.";
  }
  const temp = typeof data.temperature === "number" && Number.isFinite(data.temperature) ? Math.min(1, Math.max(0, data.temperature)) : 0.6;
  const response = await generateContentWithFallback(
    aiModeOrModel,
    "exam",
    contents,
    {
      systemInstruction: finalSystemInstruction,
      temperature: temp
    }
  );
  const text = response.text || "L\u1ED7i t\u1EA1o \u0111\u1EC1 thi.";
  const cleanedText = text.replace(/```html/g, "").replace(/```/g, "").trim();
  if (cleanedText.includes("L\u1ED7i: Kh\xF4ng th\u1EC3 sinh c\xE2u h\u1ECFi") || cleanedText.startsWith("L\u1ED7i:")) {
    throw new Error(cleanedText);
  }
  const processed = postProcessExamHtml(cleanedText, specsContent, data);
  return processed.html;
}

// server/apiApp.ts
var MAX_FILES_PER_REQUEST = 20;
function formatApiError(err, fallbackMessage) {
  const rawMessage = typeof err?.message === "string" ? err.message : "";
  const status = typeof err?.status === "number" ? err.status : typeof err?.statusCode === "number" ? err.statusCode : 500;
  if (status === 403 || rawMessage.includes("PERMISSION_DENIED") || rawMessage.includes("API_KEY_INVALID")) {
    return {
      status: 403,
      message: "API Key kh\xF4ng h\u1EE3p l\u1EC7 ho\u1EB7c ch\u01B0a \u0111\u1EE7 quy\u1EC1n. Vui l\xF2ng ki\u1EC3m tra l\u1EA1i GEMINI_API_KEY tr\xEAn m\xE1y ch\u1EE7."
    };
  }
  if (status === 429 || rawMessage.includes("RESOURCE_EXHAUSTED")) {
    const isFreeTierLimit = rawMessage.includes("free_tier") || rawMessage.includes("limit: 0");
    return {
      status: 429,
      message: isFreeTierLimit ? "H\u1EC7 th\u1ED1ng \u0111\xE3 th\u1EED chuy\u1EC3n \u0111\u1ED5i sang m\xF4 h\xECnh d\u1EF1 ph\xF2ng nh\u01B0ng API Key hi\u1EC7n t\u1EA1i \u0111\xE3 h\u1EBFt h\u1EA1n m\u1EE9c Free Tier. Vui l\xF2ng th\u1EED l\u1EA1i sau ho\u1EB7c chuy\u1EC3n sang ch\u1EBF \u0111\u1ED9 'Ti\u1EBFt ki\u1EC7m & Nhanh (\u01AFu ti\xEAn Flash)'." : "\u0110\xE3 v\u01B0\u1EE3t qu\xE1 gi\u1EDBi h\u1EA1n l\u01B0\u1EE3t g\u1ECDi AI. Vui l\xF2ng \u0111\u1EE3i gi\xE2y l\xE1t r\u1ED3i th\u1EED l\u1EA1i ho\u1EB7c chuy\u1EC3n sang ch\u1EBF \u0111\u1ED9 'Ti\u1EBFt ki\u1EC7m & Nhanh (\u01AFu ti\xEAn Flash)'."
    };
  }
  if (rawMessage) {
    return {
      status: status >= 400 && status < 600 ? status : 500,
      message: rawMessage
    };
  }
  return { status: 500, message: fallbackMessage };
}
function isValidFilePayload(file) {
  return file !== null && typeof file === "object" && typeof file.name === "string" && file.name.length > 0 && typeof file.type === "string" && (typeof file.base64 === "string" || typeof file.docxText === "string");
}
async function handleHealth(_req, res) {
  return res.status(200).json({
    status: "ok",
    hasGeminiKey: Boolean(process.env.GEMINI_API_KEY)
  });
}
async function handleConvertMatrix(req, res) {
  if (req.method && req.method !== "POST") {
    return res.status(405).json({ error: "Method Not Allowed" });
  }
  try {
    const { file } = req.body || {};
    if (!isValidFilePayload(file)) {
      return res.status(400).json({ error: "Thi\u1EBFu d\u1EEF li\u1EC7u file ma tr\u1EADn h\u1EE3p l\u1EC7." });
    }
    const html = await serverConvertMatrixFileToHtml(file);
    return res.status(200).json({ html });
  } catch (err) {
    console.error("Error in /api/gemini/convert-matrix:", err);
    const { status, message } = formatApiError(
      err,
      "L\u1ED7i x\u1EED l\xFD file ma tr\u1EADn."
    );
    return res.status(status).json({ error: message });
  }
}
async function handleExtractInfo(req, res) {
  if (req.method && req.method !== "POST") {
    return res.status(405).json({ error: "Method Not Allowed" });
  }
  try {
    const { files } = req.body || {};
    if (!Array.isArray(files) || files.length === 0 || files.length > MAX_FILES_PER_REQUEST || !files.every(isValidFilePayload)) {
      return res.status(400).json({ error: "Danh s\xE1ch t\xE0i li\u1EC7u t\u1EA3i l\xEAn kh\xF4ng h\u1EE3p l\u1EC7." });
    }
    const result = await serverExtractInfoFromDocuments(files);
    return res.status(200).json(result);
  } catch (err) {
    console.error("Error in /api/gemini/extract-info:", err);
    const { status, message } = formatApiError(
      err,
      "L\u1ED7i ph\xE2n t\xEDch t\xE0i li\u1EC7u."
    );
    return res.status(status).json({ error: message });
  }
}
async function handleBatchExtractQuestions(req, res) {
  if (req.method && req.method !== "POST") {
    return res.status(405).json({ error: "Method Not Allowed" });
  }
  try {
    const { files } = req.body || {};
    if (!Array.isArray(files) || files.length === 0 || files.length > MAX_FILES_PER_REQUEST || !files.every(isValidFilePayload)) {
      return res.status(400).json({ error: "Danh s\xE1ch file c\xE2u h\u1ECFi kh\xF4ng h\u1EE3p l\u1EC7." });
    }
    const questions = await serverBatchExtractQuestions(files);
    return res.status(200).json({ questions });
  } catch (err) {
    console.error("Error in /api/gemini/batch-extract-questions:", err);
    const { status, message } = formatApiError(
      err,
      "L\u1ED7i tr\xEDch xu\u1EA5t danh s\xE1ch c\xE2u h\u1ECFi."
    );
    return res.status(status).json({ error: message });
  }
}
async function handleGenerateMatrix(req, res) {
  if (req.method && req.method !== "POST") {
    return res.status(405).json({ error: "Method Not Allowed" });
  }
  try {
    const { data, selectedLessonIds, aiMode } = req.body || {};
    if (!data || typeof data !== "object" || !data.questionConfig || !Array.isArray(selectedLessonIds)) {
      return res.status(400).json({ error: "D\u1EEF li\u1EC7u \u0111\u1EA7u v\xE0o \u0111\u1EC3 t\u1EA1o ma tr\u1EADn kh\xF4ng h\u1EE3p l\u1EC7." });
    }
    const html = await serverGenerateStep1Matrix(
      data,
      selectedLessonIds,
      aiMode
    );
    return res.status(200).json({ html });
  } catch (err) {
    console.error("Error in /api/gemini/matrix:", err);
    const { status, message } = formatApiError(err, "L\u1ED7i API Gemini.");
    return res.status(status).json({ error: message });
  }
}
async function handleGenerateSpecs(req, res) {
  if (req.method && req.method !== "POST") {
    return res.status(405).json({ error: "Method Not Allowed" });
  }
  try {
    const { matrixContent, data, selectedLessonIds, aiMode } = req.body || {};
    if (typeof matrixContent !== "string" || !data || typeof data !== "object" || !Array.isArray(selectedLessonIds)) {
      return res.status(400).json({ error: "D\u1EEF li\u1EC7u \u0111\u1EA7u v\xE0o \u0111\u1EC3 t\u1EA1o b\u1EA3ng \u0111\u1EB7c t\u1EA3 kh\xF4ng h\u1EE3p l\u1EC7." });
    }
    const html = await serverGenerateStep2Specs(
      matrixContent,
      data,
      selectedLessonIds,
      aiMode
    );
    return res.status(200).json({ html });
  } catch (err) {
    console.error("Error in /api/gemini/specs:", err);
    const { status, message } = formatApiError(err, "L\u1ED7i API Gemini.");
    return res.status(status).json({ error: message });
  }
}
async function handleGenerateExam(req, res) {
  if (req.method && req.method !== "POST") {
    return res.status(405).json({ error: "Method Not Allowed" });
  }
  try {
    const { specsContent, data, aiMode, modelName } = req.body || {};
    if (typeof specsContent !== "string" || !data || typeof data !== "object" || !data.questionConfig) {
      return res.status(400).json({ error: "D\u1EEF li\u1EC7u \u0111\u1EA7u v\xE0o \u0111\u1EC3 sinh \u0111\u1EC1 thi kh\xF4ng h\u1EE3p l\u1EC7." });
    }
    const html = await serverGenerateStep3Exam(
      specsContent,
      data,
      aiMode || modelName
    );
    return res.status(200).json({ html });
  } catch (err) {
    console.error("Error in /api/gemini/exam:", err);
    const { status, message } = formatApiError(err, "L\u1ED7i API Gemini.");
    return res.status(status).json({ error: message });
  }
}
function registerApiRoutes(app) {
  app.use((req, _res, next) => {
    if (req.body !== void 0 && req.body !== null && typeof req.body === "object" && !req._body) {
      req._body = true;
    }
    next();
  });
  app.use(express.json({ limit: "50mb" }));
  app.get("/api/health", handleHealth);
  app.post("/api/gemini/convert-matrix", handleConvertMatrix);
  app.post("/api/gemini/extract-info", handleExtractInfo);
  app.post("/api/gemini/batch-extract-questions", handleBatchExtractQuestions);
  app.post("/api/gemini/matrix", handleGenerateMatrix);
  app.post("/api/gemini/specs", handleGenerateSpecs);
  app.post("/api/gemini/exam", handleGenerateExam);
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "API route not found" });
  });
}
function createApiApp() {
  const app = express();
  registerApiRoutes(app);
  return app;
}
export {
  createApiApp,
  formatApiError,
  handleBatchExtractQuestions,
  handleConvertMatrix,
  handleExtractInfo,
  handleGenerateExam,
  handleGenerateMatrix,
  handleGenerateSpecs,
  handleHealth,
  registerApiRoutes
};
