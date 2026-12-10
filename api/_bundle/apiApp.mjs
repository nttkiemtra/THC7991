// server/apiApp.ts
import express from "express";

// server/gemini.ts
import { GoogleGenAI, ThinkingLevel, Type as Type2 } from "@google/genai";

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
4. TRUE/FALSE DISTRIBUTION RULE (MANDATORY \u2014 ZERO EXCEPTIONS):
   - Every True/False question (4 propositions: a, b, c, d) MUST contain AT LEAST 1 "\u0110\xFAng" (True) AND AT LEAST 1 "Sai" (False) proposition.
   - ONLY these ratios are permitted: (2 \u0110\xFAng - 2 Sai), (3 \u0110\xFAng - 1 Sai), or (1 \u0110\xFAng - 3 Sai).
   - STRICTLY FORBIDDEN: generating a question with all 4 "\u0110\xFAng" (4 \u0110\xFAng - 0 Sai) or all 4 "Sai" (0 \u0110\xFAng - 4 Sai).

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
  if (/đúng\s*\/?\s*sai|\(\s*đs\s*\)/i.test(text)) return "type2";
  if (/ghép\s*nối|\(\s*gn\s*\)/i.test(text)) return "type3";
  if (/điền\s*khuyết|\(\s*đk\s*\)/i.test(text)) return "type4";
  if (/tự\s*luận|\(\s*tl\s*\)/i.test(text)) return "essay";
  if (/trắc\s*nghiệm|nhiều\s*lựa\s*chọn|\(\s*tn\s*\)/i.test(text)) return "type1";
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

// utils/textSanitizer.ts
function normalizeGradeLabel(grade) {
  const raw = String(grade ?? "").replace(/\s+/g, " ").trim();
  if (!raw) {
    return {
      raw: "",
      shortNum: "",
      display: "",
      lopUpper: "",
      khoiUpper: ""
    };
  }
  const numMatch = raw.match(/\b(1[0-2]|[1-9])\b/);
  if (numMatch) {
    const num = numMatch[1];
    return {
      raw,
      shortNum: num,
      display: `L\u1EDBp ${num}`,
      lopUpper: `L\u1EDAP ${num}`,
      khoiUpper: `KH\u1ED0I ${num}`
    };
  }
  const upper = raw.toUpperCase();
  return {
    raw,
    shortNum: raw,
    display: raw,
    lopUpper: upper,
    khoiUpper: upper
  };
}
function getSchoolLevelPrefix(grade) {
  const info = normalizeGradeLabel(grade);
  const n = parseInt(info.shortNum, 10);
  if (Number.isFinite(n)) {
    if (n >= 1 && n <= 5) return "TR\u01AF\u1EDCNG TI\u1EC2U H\u1ECCC";
    if (n >= 6 && n <= 9) return "TR\u01AF\u1EDCNG THCS";
    if (n >= 10 && n <= 12) return "TR\u01AF\u1EDCNG THPT";
  }
  return "TR\u01AF\u1EDCNG THCS";
}
function formatExamTitleHeading(examType) {
  const raw = sanitizeVietnameseText(String(examType ?? ""), { trim: true });
  if (!raw) return "B\xC0I KI\u1EC2M TRA \u0110\u1ECANH K\u1EF2";
  let stripped = raw.replace(/^(?:BÀI\s+KIỂM\s+TRA|KIỂM\s+TRA)\s*[:–-]?\s*/i, "").replace(/^(?:BÀI\s+KIỂM\s+TRA|KIỂM\s+TRA)\s*[:–-]?\s*/i, "").trim();
  if (!stripped) {
    return "B\xC0I KI\u1EC2M TRA \u0110\u1ECANH K\u1EF2";
  }
  stripped = stripped.replace(/(?<=^|[^\p{L}\p{N}_])(KIỂM\s+TRA)\s+\1(?=$|[^\p{L}\p{N}_])/giu, "$1").trim();
  return `B\xC0I KI\u1EC2M TRA ${stripped.toUpperCase()}`;
}
function formatSubjectGradeLine(subject, grade) {
  const cleanSubject = sanitizeVietnameseText(String(subject ?? ""), { trim: true });
  const subjectUpper = (cleanSubject || "TIN H\u1ECCC").toUpperCase();
  const gradeInfo = normalizeGradeLabel(grade);
  return gradeInfo.lopUpper ? `M\xD4N: ${subjectUpper} - ${gradeInfo.lopUpper}` : `M\xD4N: ${subjectUpper}`;
}
var VI_VALID_REDUPLICATIVES = /* @__PURE__ */ new Set([
  "xanh",
  "nho",
  "nh\u1ECF",
  "nh\u1EB9",
  "nh\xE8",
  "khe",
  "t\u1EEB",
  "\u0111\u1EC1u",
  "d\u1EA7n",
  "l\u1EA7n",
  "ng\xE0y",
  "ng\u01B0\u1EDDi",
  "nh\xE0",
  "n\u01A1i",
  "\u0111\u1EDDi",
  "t\u1EA7ng",
  "l\u1EDBp",
  "ch\u1EA7m",
  "ch\u1EADm",
  "v\u1EEBa",
  "tr\xF2n",
  "vu\xF4ng",
  "cao",
  "th\u1EA5p",
  "xa",
  "g\u1EA7n",
  "s\xE1t",
  "l\xE2u",
  "lu\xF4n",
  "th\u01B0\u1EDDng",
  "song",
  "tr\xF9ng",
  "\u0111i\u1EC7p",
  "nhanh",
  "s\u1EDBm",
  "t\u1ED1i",
  "chi\u1EC1u",
  "s\xE1ng",
  "\u0111\xEAm",
  "t\u1EEBng",
  "kh\xE1c",
  "khang",
  "l\xE2ng",
  "im",
  "l\u01A1",
  "l\u1EB7ng",
  "h\u1EB1ng",
  "m\xE3i",
  "ho\xE0i",
  "kh\xEDt",
  "s\u1EA1ch",
  "\xE0o",
  "\u1EA7m",
  "r\u1EA7m",
  "x\xE0o",
  "t\u1EC9"
]);
var COMPOUND_SECOND_SYLLABLE_STUTTERS = /* @__PURE__ */ new Map([
  ["nhanh", /* @__PURE__ */ new Set(["ch\xF3ng", "nh\u1EA1y", "h\u01A1n", "nh\u1EA5t"])],
  ["t\u1EEB", /* @__PURE__ */ new Set(["kh\xF3a", "kho\xE1", "\u0111i\u1EC3n", "ng\u1EEF", "v\u1EF1ng", "lo\u1EA1i"])],
  ["ng\u01B0\u1EDDi", /* @__PURE__ */ new Set(["d\xF9ng", "h\u1ECDc", "ch\u01A1i", "l\xE0m", "xem", "\u0111\u1ECDc", "vi\u1EBFt", "qu\u1EA3n"])],
  ["ng\xE0y", /* @__PURE__ */ new Set(["th\xE1ng", "c\xE0ng", "nay", "x\u01B0a", "h\u1ED9i"])],
  ["l\u1EA7n", /* @__PURE__ */ new Set(["l\u01B0\u1EE3t", "\u0111\u1EA7u", "cu\u1ED1i", "sau", "tr\u01B0\u1EDBc", "n\u1EEFa"])],
  ["cao", /* @__PURE__ */ new Set(["c\u1EA5p", "h\u01A1n", "nh\u1EA5t", "\u0111i\u1EC3m", "tr\xE0o", "t\u1EA7ng"])],
  ["th\u1EA5p", /* @__PURE__ */ new Set(["h\u01A1n", "nh\u1EA5t", "k\xE9m", "tho\xE1ng"])],
  ["nh\u1ECF", /* @__PURE__ */ new Set(["g\u1ECDn", "nh\u1EAFn", "nh\u1EA5t", "h\u01A1n", "x\xEDu", "l\u1EBB"])],
  ["xa", /* @__PURE__ */ new Set(["x\xF4i", "v\u1EDDi", "h\u01A1n", "nh\u1EA5t"])],
  ["g\u1EA7n", /* @__PURE__ */ new Set(["g\u0169i", "nh\u1EA5t", "h\u01A1n", "\u0111\xE2y", "xa"])],
  ["kh\xE1c", /* @__PURE__ */ new Set(["nhau", "bi\u1EC7t", "l\u1EA1", "th\u01B0\u1EDDng"])]
]);
function sanitizePlainSegment(segment, trim) {
  if (!segment) return segment;
  let text = segment.normalize("NFC");
  text = text.replace(/\u00a0/g, " ").replace(/[\u200B-\u200D\uFEFF]/g, "");
  const hadLeadingWs = /^[ \t]/.test(text);
  const hadTrailingWs = /[ \t]$/.test(text);
  text = text.replace(/\r\n/g, "\n").replace(/[ \t]{2,}/g, " ");
  text = text.replace(/\n{3,}/g, "\n\n");
  text = text.replace(/\(\s+/g, "(").replace(/\s+\)/g, ")");
  text = text.replace(/([\p{L}\p{N})\]])\s+([,;?!])/gu, "$1$2");
  text = text.replace(/([\p{L}\p{N})\]])\s+:(?=\s|$)/gu, "$1:");
  text = text.replace(/([\p{L})\]])\s+\.(?!\.)/gu, "$1.");
  text = text.replace(/,{2,}/g, ",").replace(/;{2,}/g, ";").replace(/:{2,}/g, ":");
  text = text.replace(/(?<!\.)\.\.(?!\.)/g, ".");
  text = text.replace(new RegExp(",(\\p{L})", "gu"), ", $1");
  text = text.replace(new RegExp("(?<!&[a-zA-Z0-9#]{1,12});(\\p{L})", "gu"), "; $1");
  text = text.replace(new RegExp(":(\\p{L})", "gu"), (match, nextChar, offset, full) => {
    const before = full.slice(Math.max(0, offset - 6), offset).toLowerCase();
    if (/https?$/.test(before) || /ftp$/.test(before)) return match;
    return `: ${nextChar}`;
  });
  const multiWordDupRe = /(?<=^|[^\p{L}\p{N}_])([\p{L}\p{N}_-]+(?:\s+[\p{L}\p{N}_-]+){1,4})\s+\1(?=$|[^\p{L}\p{N}_])/giu;
  for (let pass = 0; pass < 4; pass++) {
    const next = text.replace(multiWordDupRe, "$1");
    if (next === text) break;
    text = next;
  }
  const singleWordDupRe = /(?<=^|[^\p{L}\p{N}_])([\p{L}]{1,20})\s+\1(?=$|[^\p{L}\p{N}_])/giu;
  for (let pass = 0; pass < 4; pass++) {
    const next = text.replace(
      singleWordDupRe,
      (fullMatch, w1, offset, fullStr) => {
        if (w1.length === 1 && w1 === w1.toUpperCase()) {
          return fullMatch;
        }
        const lower = w1.toLowerCase();
        const afterStr = fullStr.slice(offset + fullMatch.length);
        const nextWordMatch = afterStr.match(/^\s+([\p{L}]{1,20})(?=$|[^\p{L}\p{N}_])/u);
        const nextLower = (nextWordMatch?.[1] || "").toLowerCase();
        if (VI_VALID_REDUPLICATIVES.has(lower)) {
          const compoundFollowers = COMPOUND_SECOND_SYLLABLE_STUTTERS.get(lower);
          if (compoundFollowers && nextLower && compoundFollowers.has(nextLower)) {
            return w1;
          }
          return fullMatch;
        }
        return w1;
      }
    );
    if (next === text) break;
    text = next;
  }
  text = text.replace(/[ \t]{2,}/g, " ");
  if (trim) {
    return text.trim();
  }
  let trimmed = text.trim();
  if (!trimmed) {
    return hadLeadingWs || hadTrailingWs ? " " : "";
  }
  if (hadLeadingWs && !/^\n/.test(text)) {
    trimmed = " " + trimmed;
  }
  if (hadTrailingWs && !/\n$/.test(text)) {
    trimmed = trimmed + " ";
  }
  return trimmed;
}
function sanitizeVietnameseText(rawText, options) {
  if (!rawText || typeof rawText !== "string") return rawText || "";
  const trim = Boolean(options?.trim);
  const protectedTokens = [];
  const withTokens = rawText.replace(
    /(\[SCRATCH\][\s\S]*?\[\/SCRATCH\]|```[\s\S]*?```|__SCRATCH_PNG_TOKEN_\d+__)/gi,
    (m) => {
      const idx = protectedTokens.length;
      protectedTokens.push(m);
      return `@@PROTECTED_SEG_${idx}@@`;
    }
  );
  const parts = withTokens.split(/(@@PROTECTED_SEG_\d+@@)/g);
  const cleaned = parts.map((part) => {
    const tokenMatch = part.match(/^@@PROTECTED_SEG_(\d+)@@$/);
    if (tokenMatch) {
      return protectedTokens[parseInt(tokenMatch[1], 10)] || "";
    }
    return sanitizePlainSegment(part, false);
  }).join("");
  return trim ? cleaned.trim() : cleaned;
}
function sanitizeVietnameseHtml(rawHtml) {
  if (!rawHtml || typeof rawHtml !== "string") return rawHtml || "";
  const protectedBlocks = [];
  let tokenized = rawHtml.replace(
    /(<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>|<svg[\s\S]*?<\/svg>|\[SCRATCH\][\s\S]*?\[\/SCRATCH\]|```[\s\S]*?```|&(?:#?\w+);)/gi,
    (m) => {
      const idx = protectedBlocks.length;
      protectedBlocks.push(m);
      return `@@HTML_PROTECTED_${idx}@@`;
    }
  );
  const segments = tokenized.split(/(<[^>]+>|@@HTML_PROTECTED_\d+@@)/g);
  const result = segments.map((seg) => {
    if (!seg) return "";
    if (seg.startsWith("<")) return seg;
    const protMatch = seg.match(/^@@HTML_PROTECTED_(\d+)@@$/);
    if (protMatch) {
      return protectedBlocks[parseInt(protMatch[1], 10)] || "";
    }
    return sanitizePlainSegment(seg, false);
  }).join("");
  return result;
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
function syncNonTableDocumentHeaders($, data) {
  const gradeInfo = normalizeGradeLabel(data.grade);
  const canonicalTitle = formatExamTitleHeading(data.examType);
  const canonicalSubjectGrade = formatSubjectGradeLine(data.subject, data.grade);
  $("h1, h2, h3, h4, p, div").each((_, el) => {
    const $el = $(el);
    if ($el.closest("table").length > 0) return;
    if ($el.find("table").length > 0) return;
    const tag = el.tagName?.toLowerCase();
    if ((tag === "div" || tag === "p") && $el.children("h1, h2, h3, h4, p, div").length > 0) {
      return;
    }
    const rawHtml = $el.html() || "";
    if (!rawHtml.trim()) return;
    let updated = rawHtml;
    if (gradeInfo.lopUpper) {
      updated = updated.replace(/(?<![\p{L}\p{N}])LỚP\s+(?:1[0-2]|[1-9])(?![\p{L}\p{N}])/gu, gradeInfo.lopUpper);
      updated = updated.replace(/(?<![\p{L}\p{N}])Lớp\s+(?:1[0-2]|[1-9])(?![\p{L}\p{N}])/gu, gradeInfo.display);
      updated = updated.replace(/(?<![\p{L}\p{N}])KHỐI\s+(?:1[0-2]|[1-9])(?![\p{L}\p{N}])/gu, gradeInfo.khoiUpper);
    }
    if (/BÀI\s+KIỂM\s+TRA|KIỂM\s+TRA\s+KIỂM\s+TRA/i.test(updated)) {
      updated = updated.replace(
        /(?:BÀI\s+)?(?:KIỂM\s+TRA\s+)+[^\n<]{0,60}/gi,
        (m) => {
          if (/MA\s+TRẬN|BẢNG\s+ĐẶC\s+TẢ|HƯỚNG\s+DẪN/i.test(m)) {
            return m.replace(/KIỂM\s+TRA\s+KIỂM\s+TRA/gi, "KI\u1EC2M TRA");
          }
          if (/^BÀI\s+KIỂM\s+TRA/i.test(m)) {
            return canonicalTitle;
          }
          return m.replace(/KIỂM\s+TRA\s+KIỂM\s+TRA/gi, "KI\u1EC2M TRA");
        }
      );
    }
    if (/MÔN\s*:/i.test($el.text())) {
      updated = updated.replace(
        /MÔN\s*:\s*[^<\n]+/gi,
        canonicalSubjectGrade
      );
    }
    if (updated !== rawHtml) {
      $el.html(updated);
    }
  });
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
      const leadingCellsHtml = itemIdx === 0 ? `<td${groupSpan > 1 ? ` rowspan="${groupSpan}"` : ""} style="padding:2pt 1.5pt; border:${BORDER_CSS}; text-align:center; vertical-align:middle; white-space:nowrap; word-break:normal; font-size:9.5pt;">${groupIdx + 1}</td><td${groupSpan > 1 ? ` rowspan="${groupSpan}"` : ""} style="padding:2pt 3pt; border:${BORDER_CSS}; text-align:justify; vertical-align:top; font-weight:bold; font-size:9.5pt;">${escapeHtmlText(group.topicName)}</td><td style="padding:2pt 3pt; border:${BORDER_CSS}; text-align:justify; vertical-align:top; font-size:9.5pt;">${escapeHtmlText(row.lessonName)}</td>` : `<td style="padding:2pt 3pt; border:${BORDER_CSS}; text-align:justify; vertical-align:top; font-size:9.5pt;">${escapeHtmlText(row.lessonName)}</td>`;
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
  syncNonTableDocumentHeaders($, data);
  return sanitizeVietnameseHtml($.html());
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
      const leadingCellsHtml = itemIdx === 0 ? `<td${groupSpan > 1 ? ` rowspan="${groupSpan}"` : ""} style="padding:2pt 1.5pt; border:${BORDER_CSS}; text-align:center; vertical-align:middle; white-space:nowrap; word-break:normal; font-size:9.5pt;">${groupIdx + 1}</td><td${groupSpan > 1 ? ` rowspan="${groupSpan}"` : ""} style="padding:2pt 3pt; border:${BORDER_CSS}; text-align:justify; vertical-align:top; font-weight:bold; word-break:normal; overflow-wrap:break-word; white-space:normal; font-size:9.5pt;">${escapeHtmlText(group.topicName)}</td><td style="padding:2pt 3pt; border:${BORDER_CSS}; text-align:justify; vertical-align:top; word-break:normal; overflow-wrap:break-word; white-space:normal; font-size:9.5pt;">${escapeHtmlText(row.lessonName)}</td><td style="padding:2pt 3pt; border:${BORDER_CSS}; text-align:justify; vertical-align:top; word-break:normal; overflow-wrap:break-word; white-space:normal; line-height:1.0; font-size:9.5pt;">${row.specHtml}</td>` : `<td style="padding:2pt 3pt; border:${BORDER_CSS}; text-align:justify; vertical-align:top; word-break:normal; overflow-wrap:break-word; white-space:normal; font-size:9.5pt;">${escapeHtmlText(row.lessonName)}</td><td style="padding:2pt 3pt; border:${BORDER_CSS}; text-align:justify; vertical-align:top; word-break:normal; overflow-wrap:break-word; white-space:normal; line-height:1.0; font-size:9.5pt;">${row.specHtml}</td>`;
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
  syncNonTableDocumentHeaders($s, data);
  return sanitizeVietnameseHtml($s.html());
}
function mergeBackupSpecUpdatesIntoSpecsHtml(specsHtml, updates) {
  if (!specsHtml || !specsHtml.trim() || !Array.isArray(updates) || updates.length === 0) {
    return { updatedSpecsHtml: specsHtml, didUpdate: false };
  }
  const $ = cheerio.load(specsHtml);
  const table = $("table").first();
  if (table.length === 0) {
    return { updatedSpecsHtml: specsHtml, didUpdate: false };
  }
  const grid = parseTableTo2DGrid($, table);
  const bodyRows = [];
  for (const gRow of grid) {
    if (gRow.isHeader || gRow.isFooter) continue;
    const lessonCell = gRow.cells[2];
    const specCell = gRow.cells[3];
    if (!lessonCell?.el || !specCell?.el) continue;
    const lessonText = $(lessonCell.el).text().replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
    if (lessonText) {
      bodyRows.push({ lessonName: lessonText, specEl: specCell.el });
    }
  }
  if (bodyRows.length === 0) {
    return { updatedSpecsHtml: specsHtml, didUpdate: false };
  }
  const stripPrefixForMatch = (s) => normalizeMatchKey(s).replace(/^(?:bài|chủ\s*đề)\s*\d+[a-z]?\s*[\.\:\-–]?\s*/i, "");
  const findTargetRow = (targetLesson) => {
    const targetKey = normalizeMatchKey(targetLesson);
    const targetShort = stripPrefixForMatch(targetLesson);
    if (!targetKey) return null;
    for (const r of bodyRows) {
      if (normalizeMatchKey(r.lessonName) === targetKey) return r;
    }
    for (const r of bodyRows) {
      const rk = normalizeMatchKey(r.lessonName);
      if (rk.includes(targetKey) || targetKey.includes(rk)) return r;
    }
    if (targetShort) {
      for (const r of bodyRows) {
        const rs = stripPrefixForMatch(r.lessonName);
        if (rs && (rs === targetShort || rs.includes(targetShort) || targetShort.includes(rs))) {
          return r;
        }
      }
    }
    return null;
  };
  const isAlreadyCovered = (existingPlain, addition) => {
    const existNorm = normalizeMatchKey(existingPlain);
    const addNorm = normalizeMatchKey(addition);
    if (!addNorm) return true;
    if (existNorm.includes(addNorm)) return true;
    const addWords = addNorm.split(" ").filter((w) => w.length >= 2);
    if (addWords.length >= 4) {
      const hitCount = addWords.filter((w) => existNorm.includes(w)).length;
      if (hitCount / addWords.length >= 0.85) return true;
    }
    return false;
  };
  const appendToLevelSection = (cellHtml, level, addition) => {
    const cleanAddition = sanitizeVietnameseText(addition, { trim: true }).replace(/^(?:Nhận\s*biết|Thông\s*hiểu|Vận\s*dụng(?:\s*cao)?|Biết|Hiểu)\s*[:：]\s*/i, "").replace(/[;\s]+$/, "").trim();
    if (!cleanAddition) return { nextHtml: cellHtml, changed: false };
    const plainCell = cheerio.load(`<div>${cellHtml}</div>`)("div").text();
    if (isAlreadyCovered(plainCell, cleanAddition)) {
      return { nextHtml: cellHtml, changed: false };
    }
    const labelDisplay = level === "biet" ? "Bi\u1EBFt" : level === "hieu" ? "Hi\u1EC3u" : "V\u1EADn d\u1EE5ng";
    const escapedAddition = escapeHtmlText(cleanAddition);
    const nextMarkerLookahead = level === "biet" ? "(?=<br\\s*\\/?>\\s*(?:<(?:strong|b)[^>]*>\\s*)?(?:Th\xF4ng\\s*hi\u1EC3u|Hi\u1EC3u|V\u1EADn\\s*d\u1EE5ng)|<(?:p|div)[^>]*>\\s*(?:<(?:strong|b)[^>]*>\\s*)?(?:Th\xF4ng\\s*hi\u1EC3u|Hi\u1EC3u|V\u1EADn\\s*d\u1EE5ng)|$)" : level === "hieu" ? "(?=<br\\s*\\/?>\\s*(?:<(?:strong|b)[^>]*>\\s*)?(?:V\u1EADn\\s*d\u1EE5ng)|<(?:p|div)[^>]*>\\s*(?:<(?:strong|b)[^>]*>\\s*)?(?:V\u1EADn\\s*d\u1EE5ng)|$)" : "$";
    const sectionRegex = new RegExp(
      `((?:<(?:strong|b)[^>]*>\\s*)?(?:${level === "biet" ? "Nh\u1EADn\\s*bi\u1EBFt|Bi\u1EBFt" : level === "hieu" ? "Th\xF4ng\\s*hi\u1EC3u|Hi\u1EC3u" : "V\u1EADn\\s*d\u1EE5ng(?:\\s*cao)?"})\\s*[:\uFF1A]?\\s*(?:<\\/(?:strong|b)>\\s*)?[:\uFF1A]?\\s*)([\\s\\S]*?)${nextMarkerLookahead}`,
      "i"
    );
    if (sectionRegex.test(cellHtml)) {
      const nextHtml = cellHtml.replace(sectionRegex, (_m, head, body) => {
        const cleanBody = String(body || "").replace(/(?:<br\s*\/?>|\s|;|\.)+$/i, "").trim();
        const sep = cleanBody ? "; " : "";
        return `${head}${cleanBody}${sep}${escapedAddition}.`;
      });
      return { nextHtml, changed: nextHtml !== cellHtml };
    }
    const prefix = cellHtml.trim() ? "<br/>" : "";
    return {
      nextHtml: `${cellHtml.trim()}${prefix}<strong>${labelDisplay}:</strong> ${escapedAddition}.`,
      changed: true
    };
  };
  let didUpdate = false;
  for (const upd of updates) {
    if (!upd?.lessonName) continue;
    const target = findTargetRow(upd.lessonName);
    if (!target) continue;
    let curHtml = $(target.specEl).html() || "";
    let rowChanged = false;
    if (upd.bietAddition?.trim()) {
      const r = appendToLevelSection(curHtml, "biet", upd.bietAddition);
      curHtml = r.nextHtml;
      rowChanged = rowChanged || r.changed;
    }
    if (upd.hieuAddition?.trim()) {
      const r = appendToLevelSection(curHtml, "hieu", upd.hieuAddition);
      curHtml = r.nextHtml;
      rowChanged = rowChanged || r.changed;
    }
    if (upd.vanDungAddition?.trim()) {
      const r = appendToLevelSection(curHtml, "van_dung", upd.vanDungAddition);
      curHtml = r.nextHtml;
      rowChanged = rowChanged || r.changed;
    }
    if (rowChanged) {
      $(target.specEl).html(curHtml);
      didUpdate = true;
    }
  }
  return {
    updatedSpecsHtml: didUpdate ? sanitizeVietnameseHtml($.html()) : specsHtml,
    didUpdate
  };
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
var DATA_QUESTION_TYPE_TO_KEY = {
  multiple_choice: "type1",
  true_false: "type2",
  matching: "type3",
  fill_blank: "type4",
  essay: "essay"
};
function extractEssayScoresFromExamHtml(examHtml) {
  const result = /* @__PURE__ */ new Map();
  if (!examHtml || !examHtml.trim()) return result;
  const $ = cheerio.load(examHtml);
  $("style, script, noscript").remove();
  const blocks = $("body").find("p, h1, h2, h3, h4, div, li").toArray();
  for (const el of blocks) {
    const txt = $(el).text().replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
    if (!txt) continue;
    if (/^HƯỚNG\s*DẪN\s*CHẤM/i.test(txt) && txt.length < 180) break;
    const qMatch = txt.match(/^Câu\s*(\d+)\s*[\.\:\(]/i);
    if (!qMatch) continue;
    const qNum = parseInt(qMatch[1], 10);
    if (!Number.isFinite(qNum) || qNum <= 0) continue;
    const scoreMatch = txt.match(/\(\s*(\d+(?:[.,]\d+)?)\s*(?:điểm|đ)\s*\)/i);
    if (scoreMatch) {
      const val = parseFloat(scoreMatch[1].replace(",", "."));
      if (Number.isFinite(val) && val > 0 && val <= 10) {
        result.set(qNum, Math.round(val * 100) / 100);
      }
    }
  }
  return result;
}
function detectSpecsActualTypes($, table, fallbackActiveTypes) {
  const headerTypeAttrs = [];
  table.find("thead tr").each((_ri, tr) => {
    $(tr).children("th[data-question-type], td[data-question-type]").each((_ci, cell) => {
      const attr = ($(cell).attr("data-question-type") || "").trim().toLowerCase();
      const mapped = DATA_QUESTION_TYPE_TO_KEY[attr];
      if (mapped && !headerTypeAttrs.includes(mapped)) {
        headerTypeAttrs.push(mapped);
      }
    });
  });
  if (headerTypeAttrs.length > 0) {
    return headerTypeAttrs;
  }
  return detectIncomingTableTypeMapping($, table, "specs", fallbackActiveTypes);
}
function resolveSpecsGroundTruth(specsHtml, data, officialExamHtml) {
  const fallbackConfig = data.questionConfig;
  const fallbackEssayDist = data.essayScoreDistribution || {
    biet: [],
    hieu: [],
    van_dung: []
  };
  const $ = cheerio.load(specsHtml || "");
  const table = $("table").first();
  if (table.length === 0) {
    return {
      questionConfig: fallbackConfig,
      essayScoreDistribution: fallbackEssayDist,
      activeTypes: getEffectiveActiveTypes(fallbackConfig),
      manifest: [],
      derivedFromSpecsTable: false
    };
  }
  const fallbackActiveTypes = getEffectiveActiveTypes(fallbackConfig);
  const detectedTypeKeys = detectSpecsActualTypes($, table, fallbackActiveTypes);
  const specRows = parseSpecsStructuredRows($, table, fallbackActiveTypes);
  const officialEssayScores = extractEssayScoresFromExamHtml(officialExamHtml);
  const derivedConfig = {
    type1: { biet: 0, hieu: 0, van_dung: 0 },
    type2: { biet: 0, hieu: 0, van_dung: 0 },
    type3: { biet: 0, hieu: 0, van_dung: 0 },
    type4: { biet: 0, hieu: 0, van_dung: 0 },
    essay: { biet: 0, hieu: 0, van_dung: 0 }
  };
  const derivedEssayDist = {
    biet: [],
    hieu: [],
    van_dung: []
  };
  const entries = [];
  const typeLoopOrder = QUESTION_TYPE_ORDER.filter(
    (k) => detectedTypeKeys.includes(k)
  );
  for (const k of QUESTION_TYPE_ORDER) {
    if (typeLoopOrder.includes(k)) continue;
    const hasTokens = specRows.some(
      (r) => LEVEL_ORDER.some((lvl) => (r.slotCodes[k][lvl.level] || []).length > 0)
    );
    if (hasTokens) typeLoopOrder.push(k);
  }
  const explicitScoreFlags = /* @__PURE__ */ new WeakMap();
  for (const typeKey of typeLoopOrder) {
    for (const lvl of LEVEL_ORDER) {
      for (const sRow of specRows) {
        const tokens = sRow.slotCodes[typeKey][lvl.level] || [];
        if (tokens.length === 0) continue;
        const specPlainText = cheerio.load(`<div>${sRow.specHtml}</div>`)("div").text().replace(/\s+/g, " ").trim();
        const specRequirement = extractLevelRequirementFromSpecCell(
          specPlainText,
          lvl.level
        );
        tokens.forEach((tok) => {
          const numMatch = tok.match(/\d+/);
          const num = numMatch ? parseInt(numMatch[0], 10) : 0;
          const scoreMatch = tok.match(/(\d+(?:[.,]\d+)?)\s*(?:đ|điểm)/i);
          let score = 0.25;
          let hasExplicitScore = false;
          if (typeKey === "type1") {
            score = 0.25;
            hasExplicitScore = true;
          } else if (typeKey === "type2" || typeKey === "type3" || typeKey === "type4") {
            score = 1;
            hasExplicitScore = true;
          } else if (typeKey === "essay") {
            if (scoreMatch) {
              score = parseFloat(scoreMatch[1].replace(",", "."));
              hasExplicitScore = true;
            } else if (num > 0 && officialEssayScores.has(num)) {
              score = officialEssayScores.get(num);
              hasExplicitScore = true;
            } else {
              score = 1;
            }
          }
          derivedConfig[typeKey][lvl.level] += 1;
          const entry = {
            num,
            code: tok,
            type: typeKey,
            level: lvl.level,
            levelCode: lvl.levelCode,
            levelLabel: lvl.levelLabel,
            lessonName: sRow.lessonName,
            topicName: sRow.topicName,
            score,
            specRequirement
          };
          explicitScoreFlags.set(entry, hasExplicitScore);
          entries.push(entry);
        });
      }
    }
  }
  if (entries.length === 0) {
    return {
      questionConfig: fallbackConfig,
      essayScoreDistribution: fallbackEssayDist,
      activeTypes: fallbackActiveTypes,
      manifest: [],
      derivedFromSpecsTable: false
    };
  }
  if (entries.every((e) => e.num > 0)) {
    entries.sort((a, b) => a.num - b.num);
  }
  entries.forEach((entry, idx) => {
    entry.num = idx + 1;
  });
  const fallbackIdxMap = {
    biet: 0,
    hieu: 0,
    van_dung: 0
  };
  for (const entry of entries) {
    if (entry.type !== "essay") continue;
    const officialOverride = officialEssayScores.get(entry.num);
    if (typeof officialOverride === "number" && officialOverride > 0) {
      entry.score = officialOverride;
    } else if (!explicitScoreFlags.get(entry)) {
      const arr = fallbackEssayDist[entry.level] || [];
      const i = fallbackIdxMap[entry.level];
      if (typeof arr[i] === "number" && arr[i] > 0) {
        entry.score = arr[i];
      }
    }
    fallbackIdxMap[entry.level]++;
    derivedEssayDist[entry.level].push(entry.score);
  }
  const derivedActiveTypes = getActiveQuestionTypes(derivedConfig);
  return {
    questionConfig: derivedConfig,
    essayScoreDistribution: derivedEssayDist,
    activeTypes: derivedActiveTypes.length > 0 ? derivedActiveTypes : fallbackActiveTypes,
    manifest: entries,
    derivedFromSpecsTable: true
  };
}
function buildCompactSpecsForExamPrompt(specsHtml, data, officialExamHtml) {
  const $ = cheerio.load(specsHtml || "");
  const table = $("table").first();
  if (table.length === 0) return [];
  const groundTruth = resolveSpecsGroundTruth(specsHtml, data, officialExamHtml);
  const activeTypes = groundTruth.activeTypes;
  const specRows = parseSpecsStructuredRows($, table, activeTypes);
  const manifest = groundTruth.manifest;
  const typeShortMap = {};
  activeTypes.forEach((t) => {
    typeShortMap[t.key] = `${t.phanLabel} (${t.shortName})`;
  });
  const reqByLesson = /* @__PURE__ */ new Map();
  specRows.forEach((sRow) => {
    const plainReq = cheerio.load(`<div>${sRow.specHtml}</div>`)("div").text().replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
    const key = normalizeMatchKey(sRow.lessonName);
    if (plainReq && !reqByLesson.has(key)) {
      reqByLesson.set(key, plainReq);
    }
  });
  const fallbackReqByLesson = /* @__PURE__ */ new Map();
  (data.chapters || []).forEach((ch) => {
    (ch.lessons || []).forEach((l) => {
      const obj = l.objectives;
      if (obj) {
        const parts = [];
        if (obj.biet?.trim()) parts.push(`Bi\u1EBFt: ${obj.biet.trim()}`);
        if (obj.hieu?.trim()) parts.push(`Hi\u1EC3u: ${obj.hieu.trim()}`);
        if (obj.van_dung?.trim()) parts.push(`V\u1EADn d\u1EE5ng: ${obj.van_dung.trim()}`);
        if (parts.length > 0) {
          fallbackReqByLesson.set(normalizeMatchKey(l.name), parts.join(" | "));
        }
      }
    });
  });
  const grouped = /* @__PURE__ */ new Map();
  for (const m of manifest) {
    const key = normalizeMatchKey(m.lessonName);
    let item = grouped.get(key);
    if (!item) {
      const reqText = reqByLesson.get(key) || fallbackReqByLesson.get(key) || m.specRequirement || "";
      item = {
        tenBai: m.lessonName,
        yeuCauCanDat: reqText,
        danhSachCauHoiCanTao: []
      };
      grouped.set(key, item);
    }
    item.danhSachCauHoiCanTao.push({
      cau: m.num,
      dang: typeShortMap[m.type] || m.type,
      mucDo: m.levelCode,
      diem: m.score
    });
  }
  return Array.from(grouped.values());
}
function buildCompactMatrixForSpecsPrompt(matrixHtml, data) {
  const $ = cheerio.load(matrixHtml || "");
  const table = $("table").first();
  if (table.length === 0) return [];
  const activeTypes = getEffectiveActiveTypes(data.questionConfig);
  const mRows = parseMatrixStructuredRows($, table, activeTypes);
  return mRows.map((row) => {
    const phanBoCauHoi = {};
    for (const activeT of activeTypes) {
      const levelMap = {};
      for (const lvl of LEVEL_ORDER) {
        const codes = row.slotCodes[activeT.key][lvl.level];
        if (codes && codes.length > 0) {
          levelMap[lvl.levelCode] = codes;
        }
      }
      if (Object.keys(levelMap).length > 0) {
        phanBoCauHoi[activeT.shortName] = levelMap;
      }
    }
    return {
      chuDe: row.topicName,
      tenBai: row.lessonName,
      phanBoCauHoi
    };
  });
}
function extractOfficialQuestionsStructured(officialExamHtml) {
  if (!officialExamHtml || !officialExamHtml.trim()) {
    return { allQuestions: [], essayQuestions: [] };
  }
  const $ = cheerio.load(officialExamHtml);
  $("style, script, noscript, svg").remove();
  const rawChildren = $("body").children().toArray();
  const blocks = [];
  const collectBlocks = (nodes) => {
    for (const el of nodes) {
      const tag = el.tagName?.toLowerCase?.() || "";
      if (!tag) continue;
      if (tag === "div" && !$(el).hasClass("exam-header-block") && !$(el).hasClass("omr-tf-list")) {
        const inner = $(el).children().toArray();
        if (inner.length > 0) {
          collectBlocks(inner);
          continue;
        }
      }
      blocks.push(el);
    }
  };
  collectBlocks(rawChildren);
  const allQuestions = [];
  let currentSection = "other";
  let currentQ = null;
  const flushQ = () => {
    if (!currentQ) return;
    const text = currentQ.parts.join("\n").replace(/\s+\n/g, "\n").trim();
    if (text) {
      allQuestions.push({
        qNum: currentQ.qNum,
        sectionType: currentQ.sectionType,
        fullText: text
      });
    }
    currentQ = null;
  };
  for (const el of blocks) {
    const $el = $(el);
    if ($el.hasClass("exam-header-block")) continue;
    const tag = el.tagName?.toLowerCase?.() || "";
    const rawText = $el.text().replace(/\u00a0/g, " ").replace(/[ \t]+/g, " ").trim();
    if (!rawText) continue;
    if (/^HƯỚNG\s*DẪN\s*CHẤM/i.test(rawText) && rawText.length < 180) {
      break;
    }
    if (/^-+\s*HẾT\s*-+$/i.test(rawText)) {
      break;
    }
    if (tag !== "table" && /^(?:PHẦN|Phần)\s*[IVXLC1-5]+\b/i.test(rawText) && rawText.length < 220) {
      flushQ();
      currentSection = inferQuestionTypeFromLabel(rawText) || "other";
      continue;
    }
    if (tag === "table") {
      const firstRowTxt = $el.find("tr").first().text().replace(/\s+/g, " ").trim();
      const rowCount = $el.find("tr").length;
      if ($el.hasClass("student-answer-grid") || rowCount <= 4 && /^Câu\b/i.test(firstRowTxt)) {
        continue;
      }
      if (currentQ) {
        const tableRows = [];
        $el.find("tr").each((_ri, tr) => {
          const cellTexts = $(tr).children("td, th").toArray().map((c) => $(c).text().replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim()).filter(Boolean);
          if (cellTexts.length > 0) tableRows.push(cellTexts.join(" | "));
        });
        if (tableRows.length > 0) {
          currentQ.parts.push(tableRows.join(" || "));
        }
      }
      continue;
    }
    const qMatch = rawText.match(/^Câu\s*(\d+)\s*\*?(?=\s*[\.\:\(\-–]|\s+\S)/i);
    if (qMatch) {
      flushQ();
      currentQ = {
        qNum: parseInt(qMatch[1], 10),
        sectionType: currentSection,
        parts: [rawText]
      };
      continue;
    }
    if (currentQ) {
      currentQ.parts.push(rawText);
    }
  }
  flushQ();
  const essayQuestions = allQuestions.filter((q) => q.sectionType === "essay");
  return { allQuestions, essayQuestions };
}
function extractCompactExamSummaryForBackupPrompt(officialExamHtml, maxChars = 16e3) {
  if (!officialExamHtml || !officialExamHtml.trim()) return "";
  const extracted = extractOfficialQuestionsStructured(officialExamHtml);
  if (extracted.allQuestions.length > 0) {
    const nonEssayLines = extracted.allQuestions.filter((q) => q.sectionType !== "essay").map((q) => `[${q.sectionType.toUpperCase()} - C\xE2u ${q.qNum}] ${q.fullText.replace(/\n+/g, " | ")}`);
    const essayLines = extracted.essayQuestions.map(
      (q) => `[T\u1EF0 LU\u1EACN C\u1EA4M TR\xD9NG - C\xE2u ${q.qNum}] ${q.fullText.replace(/\n+/g, " | ")}`
    );
    const essayBlock = essayLines.length > 0 ? `
=== C\xC1C C\xC2U T\u1EF0 LU\u1EACN \u0110\u1EC0 CH\xCDNH TH\u1EE8C (B\u1EAET BU\u1ED8C \u0110\u1ED4I HO\xC0N TO\xC0N 100%, C\u1EA4M L\u1EA4Y L\u1EA0I) ===
${essayLines.join("\n")}` : "";
    const budgetForNonEssay = Math.max(4e3, maxChars - essayBlock.length - 120);
    let nonEssayJoined = nonEssayLines.join("\n");
    if (nonEssayJoined.length > budgetForNonEssay) {
      nonEssayJoined = nonEssayJoined.slice(0, budgetForNonEssay) + "\n... (r\xFAt g\u1ECDn b\u1EDBt c\xE2u tr\u1EAFc nghi\u1EC7m c\u0169)";
    }
    return `${nonEssayJoined}${essayBlock}`.trim();
  }
  const $ = cheerio.load(officialExamHtml);
  $("style, script, noscript, svg").remove();
  const bodyTxt = $("body").text().replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
  const keyIdx = bodyTxt.search(/HƯỚNG\s*DẪN\s*CHẤM/i);
  const sliced = keyIdx > 0 ? bodyTxt.slice(0, keyIdx) : bodyTxt;
  return sliced.slice(0, maxChars).trim();
}

// server/examJsonRenderer.ts
import { Type } from "@google/genai";
function buildExamRenderBlueprint(groundTruth) {
  const activeTypes = groundTruth.activeTypes;
  const slotsByType = /* @__PURE__ */ new Map();
  activeTypes.forEach((t) => slotsByType.set(t.key, []));
  if (groundTruth.manifest.length > 0) {
    const byTypeRaw = /* @__PURE__ */ new Map();
    activeTypes.forEach((t) => byTypeRaw.set(t.key, []));
    for (const entry of groundTruth.manifest) {
      const bucket = byTypeRaw.get(entry.type);
      if (bucket) bucket.push(entry);
    }
    let globalNum = 1;
    for (const t of activeTypes) {
      const entries = (byTypeRaw.get(t.key) || []).sort((a, b) => a.num - b.num);
      const list = slotsByType.get(t.key);
      for (const e of entries) {
        list.push({
          num: globalNum++,
          type: t.key,
          levelCode: e.levelCode,
          levelLabel: e.levelLabel,
          lessonName: e.lessonName,
          score: e.score,
          specRequirement: e.specRequirement
        });
      }
    }
  } else {
    let globalNum = 1;
    const essayCursor = {
      biet: 0,
      hieu: 0,
      van_dung: 0
    };
    for (const t of activeTypes) {
      const list = slotsByType.get(t.key);
      for (const lvl of LEVEL_ORDER) {
        const count = lvl.level === "biet" ? t.biet : lvl.level === "hieu" ? t.hieu : t.van_dung;
        for (let i = 0; i < count; i++) {
          let score = t.pointsPerQuestion || 0.25;
          if (t.key === "essay") {
            const arr = groundTruth.essayScoreDistribution?.[lvl.level] || [];
            const idx = essayCursor[lvl.level]++;
            score = typeof arr[idx] === "number" && arr[idx] > 0 ? arr[idx] : Math.round(3 / Math.max(1, t.total) * 100) / 100;
          }
          list.push({
            num: globalNum++,
            type: t.key,
            levelCode: lvl.levelCode,
            levelLabel: lvl.levelLabel,
            lessonName: "",
            score
          });
        }
      }
    }
  }
  const allSlots = [];
  for (const t of activeTypes) {
    allSlots.push(...slotsByType.get(t.key) || []);
  }
  return {
    activeTypes,
    slotsByType,
    allSlots,
    totalQuestions: allSlots.length
  };
}
function buildExamResponseSchema(activeTypeKeys, isBackupMode = false) {
  const properties = {};
  const required = [];
  if (activeTypeKeys.has("type1")) {
    properties.mcqQuestions = {
      type: Type.ARRAY,
      description: "Danh s\xE1ch c\xE2u h\u1ECFi Tr\u1EAFc nghi\u1EC7m nhi\u1EC1u l\u1EF1a ch\u1ECDn (4 ph\u01B0\u01A1ng \xE1n A, B, C, D) theo \u0111\xFAng s\u1ED1 th\u1EE9 t\u1EF1 v\xE0 s\u1ED1 l\u01B0\u1EE3ng trong khung \u0111\u1EC1.",
      items: {
        type: Type.OBJECT,
        properties: {
          questionNumber: {
            type: Type.INTEGER,
            description: "S\u1ED1 th\u1EE9 t\u1EF1 c\xE2u h\u1ECFi li\xEAn t\u1EE5c (v\xED d\u1EE5: 1, 2, ...)"
          },
          stem: {
            type: Type.STRING,
            description: "N\u1ED9i dung l\u1EDDi d\u1EABn c\xE2u h\u1ECFi (KH\xD4NG vi\u1EBFt 'C\xE2u X.' ho\u1EB7c '(NB - B\xE0i Y)' \u1EDF \u0111\u1EA7u). C\xF3 th\u1EC3 ch\u1EE9a kh\u1ED1i l\u1EC7nh [SCRATCH]...[/SCRATCH] n\u1EBFu c\u1EA7n."
          },
          scratchCode: {
            type: Type.STRING,
            description: "T\xF9y ch\u1ECDn: M\xE3 l\u1EC7nh Scratch 3.0 thu\u1EA7n t\xFAy (m\u1ED7i l\u1EC7nh 1 d\xF2ng, KH\xD4NG b\u1ECDc th\u1EBB HTML) n\u1EBFu c\xE2u h\u1ECFi c\u1EA7n hi\u1EC3n th\u1ECB kh\u1ED1i l\u1EC7nh Scratch minh h\u1ECDa."
          },
          optionA: {
            type: Type.STRING,
            description: "N\u1ED9i dung ph\u01B0\u01A1ng \xE1n A (KH\xD4NG vi\u1EBFt ch\u1EEF 'A.' \u1EDF \u0111\u1EA7u)."
          },
          optionB: {
            type: Type.STRING,
            description: "N\u1ED9i dung ph\u01B0\u01A1ng \xE1n B (KH\xD4NG vi\u1EBFt ch\u1EEF 'B.' \u1EDF \u0111\u1EA7u)."
          },
          optionC: {
            type: Type.STRING,
            description: "N\u1ED9i dung ph\u01B0\u01A1ng \xE1n C (KH\xD4NG vi\u1EBFt ch\u1EEF 'C.' \u1EDF \u0111\u1EA7u)."
          },
          optionD: {
            type: Type.STRING,
            description: "N\u1ED9i dung ph\u01B0\u01A1ng \xE1n D (KH\xD4NG vi\u1EBFt ch\u1EEF 'D.' \u1EDF \u0111\u1EA7u)."
          },
          correctOption: {
            type: Type.STRING,
            enum: ["A", "B", "C", "D"],
            description: "Ch\u1EEF c\xE1i \u0111\xE1p \xE1n \u0111\xFAng duy nh\u1EA5t: A, B, C ho\u1EB7c D."
          }
        },
        required: [
          "questionNumber",
          "stem",
          "optionA",
          "optionB",
          "optionC",
          "optionD",
          "correctOption"
        ]
      }
    };
    required.push("mcqQuestions");
  }
  if (activeTypeKeys.has("type2")) {
    properties.trueFalseQuestions = {
      type: Type.ARRAY,
      description: "Danh s\xE1ch c\xE2u h\u1ECFi \u0110\xFAng/Sai. M\u1ED7i c\xE2u g\u1ED3m \u0111\xFAng 4 m\u1EC7nh \u0111\u1EC1 a, b, c, d v\xE0 B\u1EAET BU\u1ED8C c\xF3 \xEDt nh\u1EA5t 1 m\u1EC7nh \u0111\u1EC1 isTrue=true v\xE0 \xEDt nh\u1EA5t 1 m\u1EC7nh \u0111\u1EC1 isTrue=false (t\u1EF7 l\u1EC7 2\u0110-2S, 3\u0110-1S ho\u1EB7c 1\u0110-3S; TUY\u1EC6T \u0110\u1ED0I C\u1EA4M 4 \u0110\xFAng ho\u1EB7c 4 Sai).",
      items: {
        type: Type.OBJECT,
        properties: {
          questionNumber: {
            type: Type.INTEGER,
            description: "S\u1ED1 th\u1EE9 t\u1EF1 c\xE2u h\u1ECFi li\xEAn t\u1EE5c theo khung \u0111\u1EC1."
          },
          stem: {
            type: Type.STRING,
            description: "Ng\u1EEF c\u1EA3nh / l\u1EDDi d\u1EABn c\xE2u h\u1ECFi \u0110\xFAng/Sai (KH\xD4NG vi\u1EBFt 'C\xE2u X.' ho\u1EB7c '(NB - B\xE0i Y)' \u1EDF \u0111\u1EA7u)."
          },
          scratchCode: {
            type: Type.STRING,
            description: "T\xF9y ch\u1ECDn: M\xE3 l\u1EC7nh Scratch 3.0 thu\u1EA7n t\xFAy n\u1EBFu l\u1EDDi d\u1EABn c\xE2u h\u1ECFi \u0110\xFAng/Sai s\u1EED d\u1EE5ng ch\u01B0\u01A1ng tr\xECnh Scratch."
          },
          statements: {
            type: Type.ARRAY,
            description: "\u0110\xFAng 4 m\u1EC7nh \u0111\u1EC1 a, b, c, d (B\u1EAET BU\u1ED8C c\xF3 t\u1EEB 1 \u0111\u1EBFn 3 m\u1EC7nh \u0111\u1EC1 isTrue=true).",
            items: {
              type: Type.OBJECT,
              properties: {
                label: {
                  type: Type.STRING,
                  enum: ["a", "b", "c", "d"],
                  description: "K\xFD hi\u1EC7u m\u1EC7nh \u0111\u1EC1: a, b, c ho\u1EB7c d."
                },
                text: {
                  type: Type.STRING,
                  description: "N\u1ED9i dung m\u1EC7nh \u0111\u1EC1 (KH\xD4NG vi\u1EBFt 'a)' \u1EDF \u0111\u1EA7u)."
                },
                isTrue: {
                  type: Type.BOOLEAN,
                  description: "true n\u1EBFu m\u1EC7nh \u0111\u1EC1 \u0110\xFAng, false n\u1EBFu m\u1EC7nh \u0111\u1EC1 Sai."
                }
              },
              required: ["label", "text", "isTrue"]
            }
          }
        },
        required: ["questionNumber", "stem", "statements"]
      }
    };
    required.push("trueFalseQuestions");
  }
  if (activeTypeKeys.has("type3")) {
    properties.matchingQuestions = {
      type: Type.ARRAY,
      description: "Danh s\xE1ch c\xE2u h\u1ECFi Gh\xE9p n\u1ED1i. M\u1ED7i c\xE2u g\u1ED3m \u0111\xFAng 4 m\u1EE5c \u1EDF C\u1ED9t A (1..4), 4 m\u1EE5c \u1EDF C\u1ED9t B (A..D) v\xE0 \u0111\xFAng 4 c\u1EB7p gh\xE9p n\u1ED1i ch\xEDnh x\xE1c.",
      items: {
        type: Type.OBJECT,
        properties: {
          questionNumber: {
            type: Type.INTEGER,
            description: "S\u1ED1 th\u1EE9 t\u1EF1 c\xE2u h\u1ECFi li\xEAn t\u1EE5c theo khung \u0111\u1EC1."
          },
          stem: {
            type: Type.STRING,
            description: "L\u1EDDi d\u1EABn y\xEAu c\u1EA7u gh\xE9p n\u1ED1i (KH\xD4NG vi\u1EBFt 'C\xE2u X.' ho\u1EB7c '(NB - B\xE0i Y)' \u1EDF \u0111\u1EA7u)."
          },
          columnAHeader: {
            type: Type.STRING,
            description: "Ti\xEAu \u0111\u1EC1 C\u1ED9t A (v\xED d\u1EE5: 'C\u1ED9t A' ho\u1EB7c 'C\u1ED9t A (Kh\xE1i ni\u1EC7m)')."
          },
          columnBHeader: {
            type: Type.STRING,
            description: "Ti\xEAu \u0111\u1EC1 C\u1ED9t B (v\xED d\u1EE5: 'C\u1ED9t B' ho\u1EB7c 'C\u1ED9t B (Ch\u1EE9c n\u0103ng)')."
          },
          columnA: {
            type: Type.ARRAY,
            description: "\u0110\xFAng 4 m\u1EE5c C\u1ED9t A \u0111\xE1nh s\u1ED1 1, 2, 3, 4.",
            items: {
              type: Type.OBJECT,
              properties: {
                index: { type: Type.INTEGER, description: "S\u1ED1 th\u1EE9 t\u1EF1 1, 2, 3 ho\u1EB7c 4." },
                text: {
                  type: Type.STRING,
                  description: "N\u1ED9i dung m\u1EE5c \u1EDF C\u1ED9t A (KH\xD4NG vi\u1EBFt '1.' \u1EDF \u0111\u1EA7u)."
                }
              },
              required: ["index", "text"]
            }
          },
          columnB: {
            type: Type.ARRAY,
            description: "\u0110\xFAng 4 m\u1EE5c C\u1ED9t B \u0111\xE1nh ch\u1EEF A, B, C, D (\u0111\xE3 x\xE1o tr\u1ED9n so v\u1EDBi C\u1ED9t A).",
            items: {
              type: Type.OBJECT,
              properties: {
                label: {
                  type: Type.STRING,
                  enum: ["A", "B", "C", "D"],
                  description: "Ch\u1EEF c\xE1i A, B, C ho\u1EB7c D."
                },
                text: {
                  type: Type.STRING,
                  description: "N\u1ED9i dung m\u1EE5c \u1EDF C\u1ED9t B (KH\xD4NG vi\u1EBFt 'A.' \u1EDF \u0111\u1EA7u)."
                }
              },
              required: ["label", "text"]
            }
          },
          correctPairs: {
            type: Type.ARRAY,
            description: "\u0110\xFAng 4 c\u1EB7p gh\xE9p n\u1ED1i t\u01B0\u01A1ng \u1EE9ng 1-1 gi\u1EEFa C\u1ED9t A (1..4) v\xE0 C\u1ED9t B (A..D).",
            items: {
              type: Type.OBJECT,
              properties: {
                leftIndex: { type: Type.INTEGER, description: "S\u1ED1 th\u1EE9 t\u1EF1 b\xEAn C\u1ED9t A (1..4)." },
                rightLabel: {
                  type: Type.STRING,
                  enum: ["A", "B", "C", "D"],
                  description: "Ch\u1EEF c\xE1i \u0111\xE1p \xE1n t\u01B0\u01A1ng \u1EE9ng b\xEAn C\u1ED9t B (A..D)."
                }
              },
              required: ["leftIndex", "rightLabel"]
            }
          }
        },
        required: [
          "questionNumber",
          "stem",
          "columnA",
          "columnB",
          "correctPairs"
        ]
      }
    };
    required.push("matchingQuestions");
  }
  if (activeTypeKeys.has("type4")) {
    properties.fillBlankQuestions = {
      type: Type.ARRAY,
      description: "Danh s\xE1ch c\xE2u h\u1ECFi \u0110i\u1EC1n khuy\u1EBFt (ch\u1EC9 sinh khi Ma tr\u1EADn/\u0110\u1EB7c t\u1EA3 c\xF3 c\xE2u \u0110i\u1EC1n khuy\u1EBFt).",
      items: {
        type: Type.OBJECT,
        properties: {
          questionNumber: {
            type: Type.INTEGER,
            description: "S\u1ED1 th\u1EE9 t\u1EF1 c\xE2u h\u1ECFi li\xEAn t\u1EE5c theo khung \u0111\u1EC1."
          },
          stem: {
            type: Type.STRING,
            description: "N\u1ED9i dung c\xE2u h\u1ECFi \u0110i\u1EC1n khuy\u1EBFt c\xF3 ch\u1ED7 tr\u1ED1ng '.............' r\xF5 r\xE0ng (KH\xD4NG vi\u1EBFt 'C\xE2u X.' \u1EDF \u0111\u1EA7u)."
          },
          scratchCode: {
            type: Type.STRING,
            description: "T\xF9y ch\u1ECDn: M\xE3 l\u1EC7nh Scratch 3.0 thu\u1EA7n t\xFAy n\u1EBFu c\u1EA7n."
          },
          answer: {
            type: Type.STRING,
            description: "T\u1EEB kh\xF3a / \u0111\xE1p \xE1n \u0111i\u1EC1n v\xE0o ch\u1ED7 tr\u1ED1ng ch\xEDnh x\xE1c."
          }
        },
        required: ["questionNumber", "stem", "answer"]
      }
    };
    required.push("fillBlankQuestions");
  }
  if (activeTypeKeys.has("essay")) {
    properties.essayQuestions = {
      type: Type.ARRAY,
      description: "Danh s\xE1ch c\xE2u h\u1ECFi T\u1EF1 lu\u1EADn k\xE8m bi\u1EC3u \u0111i\u1EC3m ch\u1EA5m chi ti\u1EBFt chia \u0111\u1EBFn 0.25\u0111 ho\u1EB7c 0.5\u0111 sao cho t\u1ED5ng \u0111i\u1EC3m t\u1EEBng c\xE2u KH\u1EDAP CH\xCDNH X\xC1C \u0111i\u1EC3m \u0111\xE3 kh\xF3a trong khung \u0111\u1EC1.",
      items: {
        type: Type.OBJECT,
        properties: {
          questionNumber: {
            type: Type.INTEGER,
            description: "S\u1ED1 th\u1EE9 t\u1EF1 c\xE2u h\u1ECFi li\xEAn t\u1EE5c theo khung \u0111\u1EC1."
          },
          stem: {
            type: Type.STRING,
            description: "N\u1ED9i dung \u0111\u1EC1 b\xE0i c\xE2u T\u1EF1 lu\u1EADn (KH\xD4NG vi\u1EBFt 'C\xE2u X.', '(VD - B\xE0i Y)' hay '(x.x \u0111i\u1EC3m)' \u1EDF \u0111\u1EA7u v\xEC h\u1EC7 th\u1ED1ng s\u1EBD t\u1EF1 g\u1EAFn chu\u1EA9n x\xE1c)."
          },
          scratchCode: {
            type: Type.STRING,
            description: "T\xF9y ch\u1ECDn: M\xE3 l\u1EC7nh Scratch 3.0 thu\u1EA7n t\xFAy n\u1EBFu \u0111\u1EC1 b\xE0i T\u1EF1 lu\u1EADn cho s\u1EB5n \u0111o\u1EA1n l\u1EC7nh Scratch."
          },
          gradingRubric: {
            type: Type.ARRAY,
            description: "C\xE1c b\u01B0\u1EDBc/\xFD ch\u1EA5m \u0111i\u1EC3m chi ti\u1EBFt trong H\u01B0\u1EDBng d\u1EABn ch\u1EA5m T\u1EF1 lu\u1EADn (chia nh\u1ECF \u0111\u1EBFn 0.25 ho\u1EB7c 0.5 \u0111i\u1EC3m, t\u1ED5ng c\xE1c b\u01B0\u1EDBc b\u1EB1ng \u0111\xFAng \u0111i\u1EC3m c\u1EE7a c\xE2u).",
            items: {
              type: Type.OBJECT,
              properties: {
                stepLabel: {
                  type: Type.STRING,
                  description: "T\xEAn \xFD ho\u1EB7c b\u01B0\u1EDBc gi\u1EA3i (v\xED d\u1EE5: '\xDD 1', 'B\u01B0\u1EDBc 1', 'a)')."
                },
                content: {
                  type: Type.STRING,
                  description: "N\u1ED9i dung \u0111\xE1p \xE1n chi ti\u1EBFt (c\xF3 th\u1EC3 ch\u1EE9a kh\u1ED1i l\u1EC7nh [SCRATCH]...[/SCRATCH] n\u1EBFu l\xE0 \u0111\xE1p \xE1n l\u1EADp tr\xECnh Scratch)."
                },
                points: {
                  type: Type.NUMBER,
                  description: "S\u1ED1 \u0111i\u1EC3m c\u1EE7a \xFD n\xE0y (v\xED d\u1EE5: 0.25, 0.5, 1.0)."
                }
              },
              required: ["stepLabel", "content", "points"]
            }
          }
        },
        required: ["questionNumber", "stem", "gradingRubric"]
      }
    };
    required.push("essayQuestions");
  }
  if (isBackupMode) {
    properties.updatedSpecDescriptions = {
      type: Type.ARRAY,
      description: "T\xF9y ch\u1ECDn: Ch\u1EC9 \u0111i\u1EC1n cho nh\u1EEFng b\xE0i h\u1ECDc m\xE0 c\xE2u h\u1ECFi \u0110\u1EC1 d\u1EF1 ph\xF2ng khai th\xE1c m\u1ED9t kh\xEDa c\u1EA1nh Y\xEAu c\u1EA7u c\u1EA7n \u0111\u1EA1t (YCC\u0110) m\u1EDBi h\u1EE3p l\u1EC7 c\u1EE7a GDPT 2018 nh\u01B0ng ch\u01B0a \u0111\u01B0\u1EE3c ghi r\xF5 trong B\u1EA3ng \u0111\u1EB7c t\u1EA3 hi\u1EC7n t\u1EA1i. H\u1EC7 th\u1ED1ng s\u1EBD t\u1EF1 \u0111\u1ED9ng gh\xE9p b\u1ED5 sung v\xE0o \xF4 'M\u1EE9c \u0111\u1ED9 ki\u1EC3m tra, \u0111\xE1nh gi\xE1' c\u1EE7a B\u1EA3ng \u0111\u1EB7c t\u1EA3.",
      items: {
        type: Type.OBJECT,
        properties: {
          lessonName: {
            type: Type.STRING,
            description: "T\xEAn b\xE0i h\u1ECDc t\u01B0\u01A1ng \u1EE9ng trong B\u1EA3ng \u0111\u1EB7c t\u1EA3 (kh\u1EDBp ch\xEDnh x\xE1c t\xEAn b\xE0i)."
          },
          bietAddition: {
            type: Type.STRING,
            description: "B\u1ED5 sung ng\u1EAFn g\u1ECDn YCC\u0110 m\u1EE9c Bi\u1EBFt (n\u1EBFu c\xF3 \u0111i\u1EC3m m\u1EDBi)."
          },
          hieuAddition: {
            type: Type.STRING,
            description: "B\u1ED5 sung ng\u1EAFn g\u1ECDn YCC\u0110 m\u1EE9c Hi\u1EC3u (n\u1EBFu c\xF3 \u0111i\u1EC3m m\u1EDBi)."
          },
          vanDungAddition: {
            type: Type.STRING,
            description: "B\u1ED5 sung ng\u1EAFn g\u1ECDn YCC\u0110 m\u1EE9c V\u1EADn d\u1EE5ng (n\u1EBFu c\xF3 \u0111i\u1EC3m m\u1EDBi)."
          }
        },
        required: ["lessonName"]
      }
    };
  }
  return {
    type: Type.OBJECT,
    properties,
    required
  };
}
function validateStructuredExamJson(parsed, blueprint) {
  const issues = [];
  const invalidTfQuestions = [];
  if (!parsed || typeof parsed !== "object") {
    return {
      valid: false,
      invalidTfQuestions: [],
      issues: [
        {
          type: blueprint.activeTypes[0]?.key || "type1",
          message: "AI kh\xF4ng tr\u1EA3 v\u1EC1 d\u1EEF li\u1EC7u JSON h\u1EE3p l\u1EC7."
        }
      ]
    };
  }
  for (const t of blueprint.activeTypes) {
    const slots = blueprint.slotsByType.get(t.key) || [];
    if (t.key === "type1") {
      const items = Array.isArray(parsed.mcqQuestions) ? parsed.mcqQuestions : [];
      if (items.length < slots.length) {
        issues.push({
          type: "type1",
          message: `Ph\u1EA7n Tr\u1EAFc nghi\u1EC7m thi\u1EBFu c\xE2u h\u1ECFi (nh\u1EADn \u0111\u01B0\u1EE3c ${items.length}/${slots.length} c\xE2u).`
        });
      }
      slots.forEach((slot, idx) => {
        const q = items[idx];
        if (!q) return;
        const opt = String(q.correctOption || "").trim().toUpperCase();
        if (!["A", "B", "C", "D"].includes(opt)) {
          issues.push({
            type: "type1",
            qNum: slot.num,
            message: `C\xE2u ${slot.num} c\xF3 \u0111\xE1p \xE1n \u0111\xFAng kh\xF4ng h\u1EE3p l\u1EC7 (${q.correctOption}).`
          });
        }
        if (!q.stem?.trim() || !q.optionA?.trim() || !q.optionB?.trim() || !q.optionC?.trim() || !q.optionD?.trim()) {
          issues.push({
            type: "type1",
            qNum: slot.num,
            message: `C\xE2u ${slot.num} b\u1ECB thi\u1EBFu l\u1EDDi d\u1EABn ho\u1EB7c ph\u01B0\u01A1ng \xE1n A/B/C/D.`
          });
        }
      });
    } else if (t.key === "type2") {
      const items = Array.isArray(parsed.trueFalseQuestions) ? parsed.trueFalseQuestions : [];
      if (items.length < slots.length) {
        issues.push({
          type: "type2",
          message: `Ph\u1EA7n \u0110\xFAng/Sai thi\u1EBFu c\xE2u h\u1ECFi (nh\u1EADn \u0111\u01B0\u1EE3c ${items.length}/${slots.length} c\xE2u).`
        });
      }
      slots.forEach((slot, idx) => {
        const q = items[idx];
        if (!q) return;
        const stmts = Array.isArray(q.statements) ? q.statements.slice(0, 4) : [];
        if (stmts.length < 4) {
          issues.push({
            type: "type2",
            qNum: slot.num,
            message: `C\xE2u ${slot.num} (\u0110\xFAng/Sai) kh\xF4ng \u0111\u1EE7 4 m\u1EC7nh \u0111\u1EC1 a, b, c, d.`
          });
          return;
        }
        const dungCount = stmts.filter((s) => Boolean(s?.isTrue)).length;
        const saiCount = stmts.length - dungCount;
        if (dungCount === 0 || saiCount === 0) {
          invalidTfQuestions.push({ qNum: slot.num, dungCount, saiCount });
          issues.push({
            type: "type2",
            qNum: slot.num,
            message: `C\xE2u ${slot.num} vi ph\u1EA1m t\u1EF7 l\u1EC7 \u0110\xFAng/Sai (${dungCount} \u0110\xFAng - ${saiCount} Sai).`
          });
        }
      });
    } else if (t.key === "type3") {
      const items = Array.isArray(parsed.matchingQuestions) ? parsed.matchingQuestions : [];
      if (items.length < slots.length) {
        issues.push({
          type: "type3",
          message: `Ph\u1EA7n Gh\xE9p n\u1ED1i thi\u1EBFu c\xE2u h\u1ECFi (nh\u1EADn \u0111\u01B0\u1EE3c ${items.length}/${slots.length} c\xE2u).`
        });
      }
      slots.forEach((slot, idx) => {
        const q = items[idx];
        if (!q) return;
        const colA = Array.isArray(q.columnA) ? q.columnA : [];
        const colB = Array.isArray(q.columnB) ? q.columnB : [];
        if (colA.length < 4 || colB.length < 4) {
          issues.push({
            type: "type3",
            qNum: slot.num,
            message: `C\xE2u ${slot.num} (Gh\xE9p n\u1ED1i) c\u1EA7n \u0111\u1EE7 4 m\u1EE5c \u1EDF C\u1ED9t A v\xE0 4 m\u1EE5c \u1EDF C\u1ED9t B.`
          });
        }
      });
    } else if (t.key === "type4") {
      const items = Array.isArray(parsed.fillBlankQuestions) ? parsed.fillBlankQuestions : [];
      if (items.length < slots.length) {
        issues.push({
          type: "type4",
          message: `Ph\u1EA7n \u0110i\u1EC1n khuy\u1EBFt thi\u1EBFu c\xE2u h\u1ECFi (nh\u1EADn \u0111\u01B0\u1EE3c ${items.length}/${slots.length} c\xE2u).`
        });
      }
    } else if (t.key === "essay") {
      const items = Array.isArray(parsed.essayQuestions) ? parsed.essayQuestions : [];
      if (items.length < slots.length) {
        issues.push({
          type: "essay",
          message: `Ph\u1EA7n T\u1EF1 lu\u1EADn thi\u1EBFu c\xE2u h\u1ECFi (nh\u1EADn \u0111\u01B0\u1EE3c ${items.length}/${slots.length} c\xE2u).`
        });
      }
    }
  }
  return {
    valid: issues.length === 0,
    invalidTfQuestions,
    issues
  };
}
function escapeHtmlBasic(str) {
  return (str || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function formatScratchTagBlock(rawScratch) {
  const cleaned = (rawScratch || "").replace(/^\s*\[SCRATCH\]\s*/i, "").replace(/\s*\[\/SCRATCH\]\s*$/i, "").replace(/\r\n/g, "\n").trim();
  if (!cleaned) return "";
  return `[SCRATCH]
${escapeHtmlBasic(cleaned)}
[/SCRATCH]`;
}
function formatSafeRichText(raw) {
  if (!raw) return "";
  const input = sanitizeVietnameseText(String(raw).replace(/\r\n/g, "\n"), { trim: true });
  if (!input) return "";
  const scratchPlaceholders = [];
  const withScratchTokens = input.replace(
    /\[SCRATCH\]([\s\S]*?)\[\/SCRATCH\]/gi,
    (_m, inner) => {
      const idx = scratchPlaceholders.length;
      scratchPlaceholders.push(formatScratchTagBlock(inner));
      return `@@SCRATCH_TOKEN_${idx}@@`;
    }
  );
  const safeTagPlaceholders = [];
  const withSafeTags = withScratchTokens.replace(
    /<(\/?)(b|strong|i|em|u|sub|sup|code|br)\s*\/?>/gi,
    (_m, slash, tagName) => {
      const idx = safeTagPlaceholders.length;
      const lower = tagName.toLowerCase();
      safeTagPlaceholders.push(
        lower === "br" ? "<br>" : `<${slash ? "/" : ""}${lower}>`
      );
      return `@@SAFE_TAG_${idx}@@`;
    }
  );
  let escaped = escapeHtmlBasic(withSafeTags);
  escaped = escaped.replace(/\*\*([^*\n]+)\*\*/g, "<b>$1</b>");
  escaped = escaped.replace(/\n/g, "<br>");
  escaped = escaped.replace(/@@SAFE_TAG_(\d+)@@/g, (_m, i) => {
    return safeTagPlaceholders[parseInt(i, 10)] || "";
  });
  escaped = escaped.replace(/@@SCRATCH_TOKEN_(\d+)@@/g, (_m, i) => {
    return scratchPlaceholders[parseInt(i, 10)] || "";
  });
  return escaped;
}
function stripLeadingQuestionPrefix(stem) {
  return (stem || "").trim().replace(
    /^(?:<b>|<strong>)?\s*Câu\s*\d+\s*\*?\s*[\.\:\-–]?\s*(?:<\/b>|<\/strong>)?\s*/i,
    ""
  ).replace(
    /^\(\s*(?:NB|TH|VD|VDC|Nhận\s*biết|Thông\s*hiểu|Vận\s*dụng(?:\s*cao)?|Biết|Hiểu)(?:\s*[-–—:,]\s*[^()]{1,80})?\s*\)\s*/i,
    ""
  ).replace(/^\(\s*\d+(?:[.,]\d+)?\s*(?:điểm|đ)\s*\)\s*/i, "").trim();
}
function stripLeadingOptionPrefix(text, expectedLetter) {
  const cleaned = (text || "").trim();
  if (expectedLetter) {
    const re = new RegExp(
      `^(?:<b>|<strong>)?\\s*${expectedLetter}\\s*[\\.\\)\\:]\\s*(?:<\\/b>|<\\/strong>)?\\s*`,
      "i"
    );
    return cleaned.replace(re, "").trim();
  }
  return cleaned.replace(/^(?:<b>|<strong>)?\s*[A-D]\s*[\.\)\:]\s*(?:<\/b>|<\/strong>)?\s*/i, "").trim();
}
function stripLeadingSubPrefix(text) {
  return (text || "").trim().replace(/^(?:<b>|<strong>)?\s*[a-d]\s*[\)\.\:]\s*(?:<\/b>|<\/strong>)?\s*/i, "").trim();
}
function stripLeadingIndexPrefix(text) {
  return (text || "").trim().replace(/^(?:<b>|<strong>)?\s*\d+\s*[\.\)\:\-–]\s*(?:<\/b>|<\/strong>)?\s*/i, "").trim();
}
function shortenLessonTag(lessonName) {
  const clean = (lessonName || "").replace(/\s+/g, " ").trim();
  if (!clean) return "";
  const baiMatch = clean.match(/^(Bài\s+\d+[a-z]?)/i);
  if (baiMatch) return baiMatch[1];
  const cdMatch = clean.match(/^(Chủ\s*đề\s+\d+[a-z]?)/i);
  if (cdMatch) return cdMatch[1];
  return clean.length > 35 ? clean.slice(0, 35).trim() : clean;
}
function formatQuestionMetaTag(slot) {
  const shortLesson = shortenLessonTag(slot.lessonName);
  return shortLesson ? `(${slot.levelCode} - ${shortLesson})` : `(${slot.levelCode})`;
}
function formatScoreVi(score) {
  const rounded = Math.round(score * 100) / 100;
  if (Number.isInteger(rounded)) return `${rounded}.0`;
  return String(rounded);
}
var OPTION_LOCK_REGEX = /cả\s*[abc]|tất\s*cả|phương\s*án\s*trên|đáp\s*án\s*trên|ý\s*trên|câu\s*trên|không\s*có\s*(?:phương\s*án|đáp\s*án)|hai\s*(?:phương\s*án|đáp\s*án)|[ab]\s*và\s*[bc]/i;
function balanceMcqOptions(items) {
  const n = items.length;
  if (n < 4) return;
  const baseTarget = Math.floor(n / 4);
  const rem = n % 4;
  const targetCounts = [0, 1, 2, 3].map((i) => baseTarget + (i < rem ? 1 : 0));
  const isLocked = items.map(
    (item) => item.options.some((opt) => OPTION_LOCK_REGEX.test(opt))
  );
  const assigned = items.map(
    (item, idx) => isLocked[idx] ? item.correctIdx : null
  );
  const remaining = [...targetCounts];
  assigned.forEach((v) => {
    if (v !== null && remaining[v] > 0) remaining[v]--;
  });
  const pool = [];
  for (let l = 0; l < 4; l++) {
    for (let k = 0; k < remaining[l]; k++) pool.push(l);
  }
  while (pool.length < assigned.filter((x) => x === null).length) {
    pool.push(pool.length % 4);
  }
  let seed = n * 2654435761;
  for (const item of items) {
    for (let i = 0; i < Math.min(20, item.stem.length); i++) {
      seed = seed * 31 + item.stem.charCodeAt(i) >>> 0;
    }
  }
  const nextRand = () => {
    seed = seed * 1664525 + 1013904223 >>> 0;
    return seed / 4294967295;
  };
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(nextRand() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  for (let i = 0; i < n; i++) {
    if (assigned[i] !== null) continue;
    let pickIdx = 0;
    if (i >= 2 && assigned[i - 1] !== null && assigned[i - 1] === assigned[i - 2]) {
      const alt = pool.findIndex((v) => v !== assigned[i - 1]);
      if (alt !== -1) pickIdx = alt;
    }
    const chosen = pool.splice(pickIdx, 1)[0] ?? i % 4;
    assigned[i] = chosen;
  }
  for (let i = 0; i < n; i++) {
    if (isLocked[i]) continue;
    const desired = assigned[i];
    if (desired === null || desired === items[i].correctIdx) continue;
    const cur = items[i].correctIdx;
    const tmp = items[i].options[cur];
    items[i].options[cur] = items[i].options[desired];
    items[i].options[desired] = tmp;
    items[i].correctIdx = desired;
  }
}
function normalizeEssayRubricPoints(rubric, lockedScore) {
  const safeSteps = Array.isArray(rubric) && rubric.length > 0 ? rubric.map((r, idx) => ({
    stepLabel: (r?.stepLabel || `\xDD ${idx + 1}`).trim(),
    content: (r?.content || "").trim(),
    points: typeof r?.points === "number" && Number.isFinite(r.points) && r.points > 0 ? Math.round(r.points * 100) / 100 : 0.25
  })) : [
    {
      stepLabel: "\u0110\xE1p \xE1n chu\u1EA9n",
      content: "H\u1ECDc sinh tr\xECnh b\xE0y \u0111\u1EA7y \u0111\u1EE7, ch\xEDnh x\xE1c theo y\xEAu c\u1EA7u \u0111\u1EC1 b\xE0i.",
      points: lockedScore
    }
  ];
  const currentSum = Math.round(safeSteps.reduce((acc, s) => acc + s.points, 0) * 100) / 100;
  if (Math.abs(currentSum - lockedScore) < 5e-3) {
    return safeSteps;
  }
  const quarterUnits = Math.max(safeSteps.length, Math.round(lockedScore * 4));
  const rawUnits = safeSteps.map(
    (s) => currentSum > 0 ? s.points / currentSum * quarterUnits : quarterUnits / safeSteps.length
  );
  const floored = rawUnits.map((u) => Math.max(1, Math.floor(u)));
  let assignedUnits = floored.reduce((a, b) => a + b, 0);
  if (Math.round(lockedScore * 4) < safeSteps.length) {
    let running = 0;
    return safeSteps.map((s, idx) => {
      if (idx === safeSteps.length - 1) {
        return {
          ...s,
          points: Math.max(0.05, Math.round((lockedScore - running) * 100) / 100)
        };
      }
      const p = currentSum > 0 ? Math.round(s.points / currentSum * lockedScore * 100) / 100 : Math.round(lockedScore / safeSteps.length * 100) / 100;
      running = Math.round((running + p) * 100) / 100;
      return { ...s, points: p };
    });
  }
  const targetUnits = Math.round(lockedScore * 4);
  const remainders = rawUnits.map((u, idx) => ({ idx, rem: u - floored[idx] })).sort((a, b) => b.rem - a.rem);
  while (assignedUnits < targetUnits) {
    for (const r of remainders) {
      if (assignedUnits >= targetUnits) break;
      floored[r.idx] += 1;
      assignedUnits += 1;
    }
  }
  while (assignedUnits > targetUnits) {
    const rev = [...remainders].reverse();
    let changed = false;
    for (const r of rev) {
      if (assignedUnits <= targetUnits) break;
      if (floored[r.idx] > 1) {
        floored[r.idx] -= 1;
        assignedUnits -= 1;
        changed = true;
      }
    }
    if (!changed) break;
  }
  return safeSteps.map((s, idx) => ({
    ...s,
    points: Math.round(floored[idx] / 4 * 100) / 100
  }));
}
function buildMcqHorizontalGridTableHtml(entries, isKeyTable) {
  const MAX_COLS = 10;
  const rowsHtml = [];
  for (let i = 0; i < entries.length; i += MAX_COLS) {
    const chunk = entries.slice(i, i + MAX_COLS);
    const padCount = entries.length > MAX_COLS && chunk.length < MAX_COLS ? MAX_COLS - chunk.length : 0;
    const headerCells = chunk.map(
      (e) => `<th style="border:1px solid #000000; padding:4px 2px; text-align:center; font-weight:bold;">${e.qNum}</th>`
    ).join("");
    const padHeaderCells = Array.from(
      { length: padCount },
      () => `<th style="border:1px solid #000000; padding:4px 2px; text-align:center;">&nbsp;</th>`
    ).join("");
    const valueCells = chunk.map(
      (e) => `<td style="border:1px solid #000000; padding:4px 2px; text-align:center;${isKeyTable ? " font-weight:bold;" : ""}">${e.answerText || "&nbsp;"}</td>`
    ).join("");
    const padValueCells = Array.from(
      { length: padCount },
      () => `<td style="border:1px solid #000000; padding:4px 2px; text-align:center;">&nbsp;</td>`
    ).join("");
    rowsHtml.push(
      `<tr><th style="border:1px solid #000000; padding:4px 6px; text-align:center; font-weight:bold; white-space:nowrap; width:1%; min-width:72px;">C\xE2u</th>${headerCells}${padHeaderCells}</tr>`
    );
    rowsHtml.push(
      `<tr><td style="border:1px solid #000000; padding:4px 6px; text-align:center; font-weight:bold; white-space:nowrap; width:1%; min-width:72px;">\u0110\xE1p \xE1n</td>${valueCells}${padValueCells}</tr>`
    );
  }
  return `<table${isKeyTable ? "" : ' class="student-answer-grid"'} border="1" cellspacing="0" cellpadding="4" style="width:100%; border-collapse:collapse; border:1px solid #000000; margin:6pt 0 10pt 0; table-layout:auto;"><tbody>${rowsHtml.join("")}</tbody></table>`;
}
function buildRangeText(slots) {
  if (slots.length === 0) return "";
  const first = slots[0].num;
  const last = slots[slots.length - 1].num;
  return first === last ? `C\xE2u ${first}` : `t\u1EEB c\xE2u ${first} \u0111\u1EBFn c\xE2u ${last}`;
}
function renderHeaderHtml(data) {
  const isOmrSheet = data.examFormat === "omr-sheet";
  const schoolPrefix = escapeHtmlBasic(getSchoolLevelPrefix(data.grade));
  const examTitleLabel = escapeHtmlBasic(formatExamTitleHeading(data.examType));
  const subjectGradeLine = escapeHtmlBasic(
    formatSubjectGradeLine(data.subject, data.grade)
  );
  const duration = Number(data.duration) || 45;
  const examCode = (data.examCode || "").trim();
  if (isOmrSheet) {
    const codeBoxCell = examCode ? `<td class="omr-exam-code-cell" style="width:22%; border:1.5px solid #000000 !important; text-align:center !important; vertical-align:middle !important; padding:6px 10px !important; font-weight:bold !important;">M\xE3 \u0111\u1EC1: ${escapeHtmlBasic(examCode)}</td>` : "";
    return `
<div class="exam-header-block" style="text-align: center;">
  <table class="omr-header-table header-table" border="0" cellpadding="0" cellspacing="0" style="width:100%; border:none !important; border-collapse:collapse; margin-bottom:4px;">
    <tbody>
      <tr>
        <td style="width:45%; border:none !important; text-align:center !important; vertical-align:top; padding:2px;">
          <b>${schoolPrefix} ........................</b><br>
          <i>N\u0103m h\u1ECDc 20.... - 20....</i>
        </td>
        <td style="width:55%; border:none !important; text-align:center !important; vertical-align:top; padding:2px;">
          <b>${examTitleLabel}</b><br>
          <b>${subjectGradeLine}</b><br>
          <i>Th\u1EDDi gian l\xE0m b\xE0i: ${duration} ph\xFAt (kh\xF4ng k\u1EC3 th\u1EDDi gian ph\xE1t \u0111\u1EC1)</i>
        </td>
      </tr>
    </tbody>
  </table>
  <table class="omr-candidate-table" border="0" cellpadding="0" cellspacing="0" style="width:100%; border:none !important; border-collapse:collapse; margin-top:6px; margin-bottom:8px;">
    <tbody>
      <tr>
        <td style="border:none !important; text-align:left !important; vertical-align:middle; padding:4px 2px;">
          <b>H\u1ECD v\xE0 t\xEAn th\xED sinh:</b> ................................................... &nbsp;&nbsp; <b>S\u1ED1 b\xE1o danh:</b> ......................
        </td>
        ${codeBoxCell}
      </tr>
    </tbody>
  </table>
  <h2 style="text-align: center; font-weight: bold; margin: 10px 0 8px 0; text-transform: uppercase;"><b>\u0110\u1EC0 B\xC0I</b></h2>
</div>`;
  }
  return `
<div class="exam-header-block" style="text-align: center;">
  <table class="header-table" border="0" cellpadding="0" cellspacing="0" style="width:100%; border:none !important; border-collapse:collapse; margin-bottom:6px;">
    <tbody>
      <tr>
        <td style="width:45%; border:none !important; vertical-align:top; padding:2px 8px 2px 0; text-align:left !important;">
          <table border="0" cellpadding="0" cellspacing="0" class="header-fill-table" style="width:100%; border:none !important; border-collapse:collapse; margin-bottom:0;">
            <tbody>
              <tr>
                <td style="border:none !important; width:1%; white-space:nowrap; font-weight:bold; padding:2px 6px 2px 0; text-align:left !important;">${schoolPrefix}</td>
                <td class="header-dotted-cell" style="border:none !important; border-bottom:1pt dotted #000000 !important; padding:2px 0;">&nbsp;</td>
              </tr>
              <tr>
                <td style="border:none !important; width:1%; white-space:nowrap; padding:2px 6px 2px 0; text-align:left !important;">L\u1EDBp:</td>
                <td class="header-dotted-cell" style="border:none !important; border-bottom:1pt dotted #000000 !important; padding:2px 0;">&nbsp;</td>
              </tr>
              <tr>
                <td style="border:none !important; width:1%; white-space:nowrap; padding:2px 6px 2px 0; text-align:left !important;">H\u1ECD v\xE0 t\xEAn:</td>
                <td class="header-dotted-cell" style="border:none !important; border-bottom:1pt dotted #000000 !important; padding:2px 0;">&nbsp;</td>
              </tr>
            </tbody>
          </table>
        </td>
        <td style="width:55%; border:none !important; text-align:center !important; vertical-align:top; padding:2px;">
          <b>${examTitleLabel}</b><br>
          <b>${subjectGradeLine}</b><br>
          <i>Th\u1EDDi gian l\xE0m b\xE0i: ${duration} ph\xFAt</i>${examCode ? `<br><span class="direct-exam-code" style="display:inline-block; margin-top:3px; padding:1px 8px; border:1px solid #000000; font-weight:bold;">M\xE3 \u0111\u1EC1: ${escapeHtmlBasic(examCode)}</span>` : ""}
        </td>
      </tr>
    </tbody>
  </table>
  <table border="1" cellspacing="0" cellpadding="5" style="width:100%; border-collapse:collapse; border:1px solid #000000; margin:6px 0 10px 0;">
    <tbody>
      <tr>
        <td style="width:30%; height:72px; border:1px solid #000000; padding:5px; text-align:center !important; vertical-align:top;"><b>\u0110i\u1EC3m</b></td>
        <td style="width:70%; height:72px; border:1px solid #000000; padding:5px; text-align:left !important; vertical-align:top;"><b>L\u1EDDi nh\u1EADn x\xE9t c\u1EE7a th\u1EA7y (c\xF4) gi\xE1o:</b></td>
      </tr>
    </tbody>
  </table>
  <h2 style="text-align: center; font-weight: bold; margin: 12px 0 8px 0; text-transform: uppercase;"><b>\u0110\u1EC0 B\xC0I</b></h2>
</div>`;
}
function appendScratchIfNeeded(stemHtml, scratchCode) {
  const sc = (scratchCode || "").trim();
  if (!sc) return stemHtml;
  if (/\[SCRATCH\]/i.test(stemHtml)) return stemHtml;
  return `${stemHtml}<p style="margin:4pt 0;">${formatScratchTagBlock(sc)}</p>`;
}
function renderExamFromJson(parsed, blueprint, data) {
  const isOmrSheet = data.examFormat === "omr-sheet";
  const examPartsHtml = [];
  const keyPartsHtml = [];
  for (const typeInfo of blueprint.activeTypes) {
    const slots = blueprint.slotsByType.get(typeInfo.key) || [];
    if (slots.length === 0) continue;
    const rangeTxt = buildRangeText(slots);
    if (typeInfo.key === "type1") {
      const rawMcqs = Array.isArray(parsed.mcqQuestions) ? parsed.mcqQuestions : [];
      const normalizedMcqs = slots.map((slot, idx) => {
        const raw = rawMcqs[idx] || {};
        const letter = String(raw.correctOption || "A").trim().toUpperCase();
        const correctIdx = Math.max(0, ["A", "B", "C", "D"].indexOf(letter));
        return {
          slot,
          stem: stripLeadingQuestionPrefix(raw.stem || ""),
          scratchCode: (raw.scratchCode || "").trim(),
          options: [
            stripLeadingOptionPrefix(raw.optionA || "", "A"),
            stripLeadingOptionPrefix(raw.optionB || "", "B"),
            stripLeadingOptionPrefix(raw.optionC || "", "C"),
            stripLeadingOptionPrefix(raw.optionD || "", "D")
          ],
          correctIdx
        };
      });
      balanceMcqOptions(normalizedMcqs);
      const totalPts = formatScoreVi(slots.reduce((s, x) => s + x.score, 0));
      const sectionBlocks = [];
      sectionBlocks.push(
        `<p style="margin:10pt 0 4pt 0;"><b>${typeInfo.phanLabel}. TR\u1EAEC NGHI\u1EC6M NHI\u1EC0U L\u1EF0A CH\u1ECCN (${totalPts} \u0111i\u1EC3m)</b></p>`
      );
      sectionBlocks.push(
        `<p style="margin:0 0 6pt 0;"><i>Th\xED sinh tr\u1EA3 l\u1EDDi ${rangeTxt}. M\u1ED7i c\xE2u h\u1ECFi th\xED sinh ch\u1EC9 ch\u1ECDn m\u1ED9t ph\u01B0\u01A1ng \xE1n.</i></p>`
      );
      if (!isOmrSheet) {
        sectionBlocks.push(
          buildMcqHorizontalGridTableHtml(
            normalizedMcqs.map((m) => ({ qNum: m.slot.num, answerText: "" })),
            false
          )
        );
      }
      const LETTERS = ["A", "B", "C", "D"];
      for (const item of normalizedMcqs) {
        const metaTag = formatQuestionMetaTag(item.slot);
        const stemParagraph = `<p style="margin:6pt 0 2pt 0;"><b>C\xE2u ${item.slot.num}.</b> ${escapeHtmlBasic(metaTag)} ${formatSafeRichText(item.stem)}</p>`;
        sectionBlocks.push(appendScratchIfNeeded(stemParagraph, item.scratchCode));
        LETTERS.forEach((ltr, oi) => {
          sectionBlocks.push(
            `<p style="margin:1pt 0 1pt 14pt;"><b>${ltr}.</b> ${formatSafeRichText(item.options[oi])}</p>`
          );
        });
      }
      examPartsHtml.push(sectionBlocks.join("\n"));
      const keyBlocks = [];
      keyBlocks.push(
        `<p style="margin:10pt 0 4pt 0;"><b>${typeInfo.phanLabel}. TR\u1EAEC NGHI\u1EC6M NHI\u1EC0U L\u1EF0A CH\u1ECCN (${totalPts} \u0111i\u1EC3m)</b></p>`
      );
      keyBlocks.push(
        `<p style="margin:0 0 4pt 0;"><i>M\u1ED7i c\xE2u tr\u1EA3 l\u1EDDi \u0111\xFAng \u0111\u01B0\u1EE3c 0.25 \u0111i\u1EC3m.</i></p>`
      );
      keyBlocks.push(
        buildMcqHorizontalGridTableHtml(
          normalizedMcqs.map((m) => ({
            qNum: m.slot.num,
            answerText: LETTERS[m.correctIdx] || "A"
          })),
          true
        )
      );
      keyPartsHtml.push(keyBlocks.join("\n"));
    } else if (typeInfo.key === "type2") {
      const rawTfs = Array.isArray(parsed.trueFalseQuestions) ? parsed.trueFalseQuestions : [];
      const totalPts = formatScoreVi(slots.reduce((s, x) => s + x.score, 0));
      const tfLabels = ["a", "b", "c", "d"];
      const sectionBlocks = [];
      sectionBlocks.push(
        `<p style="margin:10pt 0 4pt 0;"><b>${typeInfo.phanLabel}. \u0110\xDANG/SAI (${totalPts} \u0111i\u1EC3m)</b></p>`
      );
      sectionBlocks.push(
        `<p style="margin:0 0 6pt 0;"><i>${isOmrSheet ? `Th\xED sinh tr\u1EA3 l\u1EDDi ${rangeTxt}. Trong m\u1ED7i \xFD a), b), c), d) \u1EDF m\u1ED7i c\xE2u, th\xED sinh ch\u1ECDn \u0110\xFAng ho\u1EB7c Sai v\xE0 t\xF4 v\xE0o Phi\u1EBFu tr\u1EA3 l\u1EDDi tr\u1EAFc nghi\u1EC7m.` : `Th\xED sinh tr\u1EA3 l\u1EDDi ${rangeTxt}. Trong m\u1ED7i \xFD a), b), c), d) \u1EDF m\u1ED7i c\xE2u, th\xED sinh \u0111\xE1nh d\u1EA5u X v\xE0o c\u1ED9t \u0110\xFAng (\u0110) ho\u1EB7c Sai (S).`}</i></p>`
      );
      const keyBlocks = [];
      keyBlocks.push(
        `<p style="margin:10pt 0 4pt 0;"><b>${typeInfo.phanLabel}. \u0110\xDANG/SAI (${totalPts} \u0111i\u1EC3m)</b></p>`
      );
      keyBlocks.push(
        `<p style="margin:0 0 4pt 0;"><i>\u0110i\u1EC3m t\u1ED1i \u0111a c\u1EE7a 01 c\xE2u h\u1ECFi l\xE0 1.0 \u0111i\u1EC3m (\u0111\xFAng 1 \xFD: 0.1\u0111; \u0111\xFAng 2 \xFD: 0.25\u0111; \u0111\xFAng 3 \xFD: 0.5\u0111; \u0111\xFAng 4 \xFD: 1.0\u0111).</i></p>`
      );
      slots.forEach((slot, idx) => {
        const raw = rawTfs[idx] || {};
        const metaTag = formatQuestionMetaTag(slot);
        const stemClean = stripLeadingQuestionPrefix(raw.stem || "");
        const stemParagraph = `<p style="margin:6pt 0 3pt 0;"><b>C\xE2u ${slot.num}.</b> ${escapeHtmlBasic(metaTag)} ${formatSafeRichText(stemClean)}</p>`;
        sectionBlocks.push(appendScratchIfNeeded(stemParagraph, raw.scratchCode));
        const stmts = tfLabels.map((lbl, si) => {
          const found = (Array.isArray(raw.statements) ? raw.statements.find(
            (s) => String(s?.label || "").trim().toLowerCase() === lbl
          ) : void 0) || raw.statements?.[si];
          return {
            label: lbl,
            text: stripLeadingSubPrefix(found?.text || ""),
            isTrue: Boolean(found?.isTrue)
          };
        });
        if (isOmrSheet) {
          const itemPs = stmts.map(
            (st) => `<p class="omr-tf-item" style="margin:2pt 0 2pt 16pt; text-align:justify;"><b>${st.label})</b> ${formatSafeRichText(st.text)}</p>`
          ).join("\n");
          sectionBlocks.push(`<div class="omr-tf-list" style="margin:2pt 0 6pt 0;">
${itemPs}
</div>`);
        } else {
          const rows = stmts.map(
            (st) => `<tr>
                <td style="width:78%; border:1px solid #000000; padding:5px; text-align:justify;"><b>${st.label})</b> ${formatSafeRichText(st.text)}</td>
                <td style="width:11%; border:1px solid #000000; padding:5px; text-align:center;">&nbsp;</td>
                <td style="width:11%; border:1px solid #000000; padding:5px; text-align:center;">&nbsp;</td>
              </tr>`
          ).join("\n");
          sectionBlocks.push(
            `<table border="1" cellspacing="0" cellpadding="5" style="width:100%; border-collapse:collapse; border:1px solid #000000; margin:4pt 0 8pt 0;">
              <thead>
                <tr>
                  <th style="width:78%; border:1px solid #000000; padding:5px; text-align:center; font-weight:bold;">L\u1EC7nh h\u1ECFi</th>
                  <th style="width:11%; border:1px solid #000000; padding:5px; text-align:center; font-weight:bold;">\u0110</th>
                  <th style="width:11%; border:1px solid #000000; padding:5px; text-align:center; font-weight:bold;">S</th>
                </tr>
              </thead>
              <tbody>${rows}</tbody>
            </table>`
          );
        }
        keyBlocks.push(`<p style="margin:6pt 0 2pt 0;"><b>C\xE2u ${slot.num}:</b></p>`);
        const keyRows = stmts.map(
          (st) => `<tr>
              <td style="width:50%; border:1px solid #000000; padding:4px; text-align:center;"><b>${st.label})</b></td>
              <td style="width:25%; border:1px solid #000000; padding:4px; text-align:center; font-weight:bold;">${st.isTrue ? "X" : "&nbsp;"}</td>
              <td style="width:25%; border:1px solid #000000; padding:4px; text-align:center; font-weight:bold;">${!st.isTrue ? "X" : "&nbsp;"}</td>
            </tr>`
        ).join("\n");
        keyBlocks.push(
          `<table border="1" cellspacing="0" cellpadding="4" style="width:60%; border-collapse:collapse; border:1px solid #000000; margin:2pt 0 8pt 0;">
            <thead>
              <tr>
                <th style="width:50%; border:1px solid #000000; padding:4px; text-align:center; font-weight:bold;">Ph\u01B0\u01A1ng \xE1n</th>
                <th style="width:25%; border:1px solid #000000; padding:4px; text-align:center; font-weight:bold;">\u0110\xFAng</th>
                <th style="width:25%; border:1px solid #000000; padding:4px; text-align:center; font-weight:bold;">Sai</th>
              </tr>
            </thead>
            <tbody>${keyRows}</tbody>
          </table>`
        );
      });
      examPartsHtml.push(sectionBlocks.join("\n"));
      keyPartsHtml.push(keyBlocks.join("\n"));
    } else if (typeInfo.key === "type3") {
      const rawMatches = Array.isArray(parsed.matchingQuestions) ? parsed.matchingQuestions : [];
      const totalPts = formatScoreVi(slots.reduce((s, x) => s + x.score, 0));
      const sectionBlocks = [];
      sectionBlocks.push(
        `<p style="margin:10pt 0 4pt 0;"><b>${typeInfo.phanLabel}. GH\xC9P N\u1ED0I (${totalPts} \u0111i\u1EC3m)</b></p>`
      );
      sectionBlocks.push(
        `<p style="margin:0 0 6pt 0;"><i>Th\xED sinh tr\u1EA3 l\u1EDDi ${rangeTxt}. Gh\xE9p m\u1ED7i n\u1ED9i dung \u1EDF C\u1ED9t A v\u1EDBi m\u1ED9t n\u1ED9i dung t\u01B0\u01A1ng \u1EE9ng \u1EDF C\u1ED9t B.</i></p>`
      );
      const keyBlocks = [];
      keyBlocks.push(
        `<p style="margin:10pt 0 4pt 0;"><b>${typeInfo.phanLabel}. GH\xC9P N\u1ED0I (${totalPts} \u0111i\u1EC3m)</b></p>`
      );
      keyBlocks.push(
        `<p style="margin:0 0 4pt 0;"><i>M\u1ED7i c\u1EB7p gh\xE9p \u0111\xFAng \u0111\u01B0\u1EE3c 0.25 \u0111i\u1EC3m (\u0111\xFAng c\u1EA3 4 c\u1EB7p \u0111\u01B0\u1EE3c 1.0 \u0111i\u1EC3m).</i></p>`
      );
      const LETTERS = ["A", "B", "C", "D"];
      slots.forEach((slot, idx) => {
        const raw = rawMatches[idx] || {};
        const metaTag = formatQuestionMetaTag(slot);
        const stemClean = stripLeadingQuestionPrefix(raw.stem || "");
        sectionBlocks.push(
          `<p style="margin:6pt 0 3pt 0;"><b>C\xE2u ${slot.num}.</b> ${escapeHtmlBasic(metaTag)} ${formatSafeRichText(stemClean)}</p>`
        );
        const colAHeader = escapeHtmlBasic(
          sanitizeVietnameseText(raw.columnAHeader || "C\u1ED9t A", { trim: true })
        );
        const colBHeader = escapeHtmlBasic(
          sanitizeVietnameseText(raw.columnBHeader || "C\u1ED9t B", { trim: true })
        );
        const colA = [1, 2, 3, 4].map((numIdx, i) => {
          const found = (Array.isArray(raw.columnA) ? raw.columnA.find((c) => Number(c?.index) === numIdx) : void 0) || raw.columnA?.[i];
          return {
            index: numIdx,
            text: stripLeadingIndexPrefix(found?.text || "")
          };
        });
        const rawColB = LETTERS.map((ltr, i) => {
          const found = (Array.isArray(raw.columnB) ? raw.columnB.find(
            (c) => String(c?.label || "").trim().toUpperCase() === ltr
          ) : void 0) || raw.columnB?.[i];
          return {
            label: ltr,
            text: stripLeadingOptionPrefix(found?.text || "", ltr)
          };
        });
        const rawPairMap = /* @__PURE__ */ new Map();
        const usedRight = /* @__PURE__ */ new Set();
        if (Array.isArray(raw.correctPairs)) {
          for (const p of raw.correctPairs) {
            const left = Number(p?.leftIndex);
            const right = String(p?.rightLabel || "").trim().toUpperCase();
            if (left >= 1 && left <= 4 && LETTERS.includes(right) && !rawPairMap.has(left) && !usedRight.has(right)) {
              rawPairMap.set(left, right);
              usedRight.add(right);
            }
          }
        }
        const unusedRight = LETTERS.filter((l) => !usedRight.has(l));
        for (const left of [1, 2, 3, 4]) {
          if (!rawPairMap.has(left)) {
            rawPairMap.set(left, unusedRight.shift() || LETTERS[left - 1]);
          }
        }
        const targetColBIdxForRow = [0, 1, 2, 3].map((ri) => {
          const ltr = rawPairMap.get(ri + 1) || LETTERS[ri];
          return Math.max(0, LETTERS.indexOf(ltr));
        });
        const allPerms4 = [];
        const genPerms4 = (cur, usedMask) => {
          if (cur.length === 4) {
            allPerms4.push(cur);
            return;
          }
          for (let v = 0; v < 4; v++) {
            if (!(usedMask & 1 << v)) {
              genPerms4([...cur, v], usedMask | 1 << v);
            }
          }
        };
        genPerms4([], 0);
        const zeroMatchPerms = allPerms4.filter(
          (p) => p.every((oldBIdx, rowIdx) => oldBIdx !== targetColBIdxForRow[rowIdx])
        );
        const validPerms = zeroMatchPerms.length > 0 ? zeroMatchPerms : allPerms4.filter(
          (p) => p.reduce(
            (cnt, oldBIdx, rowIdx) => cnt + (oldBIdx === targetColBIdxForRow[rowIdx] ? 1 : 0),
            0
          ) <= 1
        );
        let mSeed = slot.num * 2654435761 + stemClean.length * 97;
        for (let ci = 0; ci < Math.min(16, stemClean.length); ci++) {
          mSeed = mSeed * 31 + stemClean.charCodeAt(ci) >>> 0;
        }
        const chosenPerm = validPerms[mSeed % validPerms.length] || [1, 2, 3, 0];
        const colB = [0, 1, 2, 3].map((ri) => ({
          label: LETTERS[ri],
          text: rawColB[chosenPerm[ri]]?.text || ""
        }));
        const pairMap = /* @__PURE__ */ new Map();
        for (let ri = 0; ri < 4; ri++) {
          const oldBIdx = targetColBIdxForRow[ri];
          const newPos = chosenPerm.indexOf(oldBIdx);
          pairMap.set(ri + 1, LETTERS[newPos >= 0 ? newPos : ri]);
        }
        const bodyRows = [0, 1, 2, 3].map((ri) => {
          const a = colA[ri];
          const b = colB[ri];
          return `<tr>
              <td style="width:50%; border:1px solid #000000; padding:5px; vertical-align:top; text-align:justify;"><b>${a.index}.</b> ${formatSafeRichText(a.text)}</td>
              <td style="width:50%; border:1px solid #000000; padding:5px; vertical-align:top; text-align:justify;"><b>${b.label}.</b> ${formatSafeRichText(b.text)}</td>
            </tr>`;
        }).join("\n");
        sectionBlocks.push(
          `<table class="omr-matching-table" border="1" cellspacing="0" cellpadding="5" style="width:100%; border-collapse:collapse; border:1px solid #000000; table-layout:fixed; margin:4pt 0 8pt 0;">
            <colgroup>
              <col style="width:50%;" />
              <col style="width:50%;" />
            </colgroup>
            <thead>
              <tr>
                <th style="width:50%; border:1px solid #000000; padding:5px; text-align:center; font-weight:bold;">${colAHeader}</th>
                <th style="width:50%; border:1px solid #000000; padding:5px; text-align:center; font-weight:bold;">${colBHeader}</th>
              </tr>
            </thead>
            <tbody>${bodyRows}</tbody>
          </table>`
        );
        const pairLine = [1, 2, 3, 4].map((left) => `${left} - ${pairMap.get(left)}`).join("; ");
        keyBlocks.push(
          `<p style="margin:3pt 0;"><b>C\xE2u ${slot.num}:</b> ${pairLine}</p>`
        );
      });
      examPartsHtml.push(sectionBlocks.join("\n"));
      keyPartsHtml.push(keyBlocks.join("\n"));
    } else if (typeInfo.key === "type4") {
      const rawFbs = Array.isArray(parsed.fillBlankQuestions) ? parsed.fillBlankQuestions : [];
      const totalPts = formatScoreVi(slots.reduce((s, x) => s + x.score, 0));
      const sectionBlocks = [];
      sectionBlocks.push(
        `<p style="margin:10pt 0 4pt 0;"><b>${typeInfo.phanLabel}. \u0110I\u1EC0N KHUY\u1EBET (${totalPts} \u0111i\u1EC3m)</b></p>`
      );
      sectionBlocks.push(
        `<p style="margin:0 0 6pt 0;"><i>Th\xED sinh tr\u1EA3 l\u1EDDi ${rangeTxt}. \u0110i\u1EC1n t\u1EEB ho\u1EB7c c\u1EE5m t\u1EEB th\xEDch h\u1EE3p v\xE0o ch\u1ED7 tr\u1ED1ng.</i></p>`
      );
      const keyBlocks = [];
      keyBlocks.push(
        `<p style="margin:10pt 0 4pt 0;"><b>${typeInfo.phanLabel}. \u0110I\u1EC0N KHUY\u1EBET (${totalPts} \u0111i\u1EC3m)</b></p>`
      );
      slots.forEach((slot, idx) => {
        const raw = rawFbs[idx] || {};
        const metaTag = formatQuestionMetaTag(slot);
        const stemClean = stripLeadingQuestionPrefix(raw.stem || "");
        const stemParagraph = `<p style="margin:6pt 0 3pt 0;"><b>C\xE2u ${slot.num}.</b> ${escapeHtmlBasic(metaTag)} ${formatSafeRichText(stemClean)}</p>`;
        sectionBlocks.push(appendScratchIfNeeded(stemParagraph, raw.scratchCode));
        keyBlocks.push(
          `<p style="margin:3pt 0;"><b>C\xE2u ${slot.num}:</b> ${formatSafeRichText(raw.answer || "")} (${formatScoreVi(slot.score)} \u0111i\u1EC3m)</p>`
        );
      });
      examPartsHtml.push(sectionBlocks.join("\n"));
      keyPartsHtml.push(keyBlocks.join("\n"));
    } else if (typeInfo.key === "essay") {
      const rawEssays = Array.isArray(parsed.essayQuestions) ? parsed.essayQuestions : [];
      const totalPts = formatScoreVi(slots.reduce((s, x) => s + x.score, 0));
      const sectionBlocks = [];
      sectionBlocks.push(
        `<p style="margin:10pt 0 4pt 0;"><b>${typeInfo.phanLabel}. T\u1EF0 LU\u1EACN (${totalPts} \u0111i\u1EC3m)</b></p>`
      );
      sectionBlocks.push(
        `<p style="margin:0 0 6pt 0;"><i>Th\xED sinh tr\u1EA3 l\u1EDDi ${rangeTxt}.</i></p>`
      );
      const keyBlocks = [];
      keyBlocks.push(
        `<p style="margin:10pt 0 4pt 0;"><b>${typeInfo.phanLabel}. T\u1EF0 LU\u1EACN (${totalPts} \u0111i\u1EC3m)</b></p>`
      );
      slots.forEach((slot, idx) => {
        const raw = rawEssays[idx] || {};
        const metaTag = formatQuestionMetaTag(slot);
        const lockedPtsStr = formatScoreVi(slot.score);
        const stemClean = stripLeadingQuestionPrefix(raw.stem || "");
        const stemParagraph = `<p style="margin:6pt 0 4pt 0;"><b>C\xE2u ${slot.num}.</b> ${escapeHtmlBasic(metaTag)} <b>(${lockedPtsStr} \u0111i\u1EC3m)</b> ${formatSafeRichText(stemClean)}</p>`;
        sectionBlocks.push(appendScratchIfNeeded(stemParagraph, raw.scratchCode));
        const normalizedRubric = normalizeEssayRubricPoints(
          raw.gradingRubric || [],
          slot.score
        );
        keyBlocks.push(
          `<p style="margin:6pt 0 3pt 0;"><b>C\xE2u ${slot.num} (${lockedPtsStr} \u0111i\u1EC3m):</b></p>`
        );
        const rubricRows = normalizedRubric.map(
          (step) => `<tr>
              <td style="width:18%; border:1px solid #000000; padding:5px; text-align:center; font-weight:bold;">${escapeHtmlBasic(sanitizeVietnameseText(step.stepLabel, { trim: true }))}</td>
              <td style="width:68%; border:1px solid #000000; padding:5px; text-align:justify;">${formatSafeRichText(step.content)}</td>
              <td style="width:14%; border:1px solid #000000; padding:5px; text-align:center; font-weight:bold;">${formatScoreVi(step.points)}</td>
            </tr>`
        ).join("\n");
        keyBlocks.push(
          `<table border="1" cellspacing="0" cellpadding="5" style="width:100%; border-collapse:collapse; border:1px solid #000000; margin:2pt 0 10pt 0;">
            <thead>
              <tr>
                <th style="width:18%; border:1px solid #000000; padding:5px; text-align:center; font-weight:bold;">\xDD/B\u01B0\u1EDBc gi\u1EA3i</th>
                <th style="width:68%; border:1px solid #000000; padding:5px; text-align:center; font-weight:bold;">N\u1ED9i dung tr\u1EA3 l\u1EDDi chi ti\u1EBFt</th>
                <th style="width:14%; border:1px solid #000000; padding:5px; text-align:center; font-weight:bold;">\u0110i\u1EC3m</th>
              </tr>
            </thead>
            <tbody>${rubricRows}</tbody>
          </table>`
        );
      });
      examPartsHtml.push(sectionBlocks.join("\n"));
      keyPartsHtml.push(keyBlocks.join("\n"));
    }
  }
  const grandTotalPts = formatScoreVi(
    blueprint.allSlots.reduce((sum, s) => sum + s.score, 0)
  );
  return sanitizeVietnameseHtml(`<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="UTF-8" />
<style>
  body { font-family: 'Times New Roman', serif; font-size: 14pt; line-height: 1.15; color: #000000; }
  p { text-align: justify; margin-top: 0pt; margin-bottom: 4pt; line-height: 1.15; }
  .exam-header-block, .exam-header-block p, .exam-header-block td, .exam-header-block th { text-align: center !important; }
  .header-table td:not(.omr-exam-code-cell), .header-table p, .header-fill-table td, .omr-header-table td, .omr-candidate-table td:not(.omr-exam-code-cell) { border: none !important; padding: 2px; text-align: left !important; vertical-align: top; }
  .omr-exam-code-cell { border: 1.5px solid #000000 !important; text-align: center !important; padding: 6px 10px !important; font-weight: bold !important; }
  .header-dotted-cell { border: none !important; border-bottom: 1pt dotted #000000 !important; }
  h1, h2, h3, h4, .exam-title { text-align: center !important; font-weight: bold !important; margin: 12px 0 8px 0; text-transform: uppercase; }
  table { width: 100%; border-collapse: collapse !important; margin-bottom: 10px; border: 1px solid #000000 !important; margin-left: auto; margin-right: auto; }
  td, th { border: 1px solid #000000 !important; padding: 5px; vertical-align: top; text-align: justify; }
  thead th, thead td { text-align: center !important; vertical-align: middle !important; font-weight: bold; }
</style>
</head>
<body>
${renderHeaderHtml(data)}
${examPartsHtml.join("\n")}
<p style="text-align:center; font-style:italic; margin:12pt 0 16pt 0;">----- H\u1EBET -----</p>
<h2 style="text-align: center; font-weight: bold; margin: 16px 0 8px 0; text-transform: uppercase;">H\u01AF\u1EDANG D\u1EAAN CH\u1EA4M V\xC0 THANG \u0110I\u1EC2M</h2>
${keyPartsHtml.join("\n")}
<p style="text-align:right; font-weight:bold; margin-top:8pt;">T\u1ED5ng \u0111i\u1EC3m to\xE0n b\xE0i: ${grandTotalPts} \u0111i\u1EC3m</p>
</body>
</html>`);
}
var VI_STOP_WORDS = /* @__PURE__ */ new Set([
  "c\xE2u",
  "h\u1ECFi",
  "h\xE3y",
  "em",
  "cho",
  "bi\u1EBFt",
  "sau",
  "\u0111\xE2y",
  "n\xE0o",
  "l\xE0",
  "c\u1EE7a",
  "v\xE0",
  "c\xE1c",
  "trong",
  "m\u1ED9t",
  "nh\u1EEFng",
  "\u0111\u01B0\u1EE3c",
  "v\u1EDBi",
  "khi",
  "\u0111\u1EC3",
  "c\xF3",
  "kh\xF4ng",
  "ph\u01B0\u01A1ng",
  "\xE1n",
  "\u0111\xE1p",
  "ch\u1ECDn",
  "\u0111\xFAng",
  "sai",
  "v\xE0o",
  "t\u1EEB",
  "\u0111\u1EBFn",
  "theo",
  "tr\xEAn",
  "d\u01B0\u1EDBi",
  "nh\u01B0",
  "v\u1EC1",
  "t\u1EA1i",
  "b\u1EB1ng",
  "n\u1EBFu",
  "th\xEC",
  "ho\u1EB7c",
  "hay",
  "c\xF2n",
  "nh\u01B0ng",
  "m\xE0",
  "\u0111\xE3",
  "\u0111ang",
  "s\u1EBD",
  "r\u1EA5t",
  "h\u01A1n",
  "nh\u1EA5t",
  "n\xE0y",
  "\u0111\xF3",
  "kia",
  "g\xEC",
  "sao",
  "nhi\u1EC1u",
  "\xEDt",
  "c\u1ED9t",
  "l\u1EC7nh",
  "b\xE0i",
  "\u0111i\u1EC3m",
  "nb",
  "th",
  "vd",
  "vdc",
  "m\u1EC7nh",
  "\u0111\u1EC1",
  "gh\xE9p",
  "n\u1ED1i",
  "t\u01B0\u01A1ng",
  "\u1EE9ng",
  "tr\u1EA3",
  "l\u1EDDi",
  "vi\u1EBFt",
  "ch\u01B0\u01A1ng",
  "tr\xECnh",
  "scratch",
  "ph\u1EA7n",
  "d\u1EA1ng",
  "th\u1EF1c",
  "hi\u1EC7n",
  "s\u1EED",
  "d\u1EE5ng",
  "d\xF9ng",
  "gi\xE1",
  "tr\u1ECB",
  "k\u1EBFt",
  "qu\u1EA3"
]);
function normalizeTextToContentTokens(raw) {
  const cleaned = (raw || "").toLowerCase().replace(/\[\/?scratch\]/gi, " ").replace(/\b(?:câu|bài)\s*\d+\b/gi, " ").replace(/\(\s*(?:nb|th|vd|vdc)[^)]*\)/gi, " ").replace(/\(\s*\d+(?:[.,]\d+)?\s*(?:điểm|đ)\s*\)/gi, " ").replace(/[^a-zà-ỹ0-9\s]/gi, " ").replace(/\s+/g, " ").trim();
  if (!cleaned) return [];
  return cleaned.split(" ").filter((w) => w.length >= 2 && !VI_STOP_WORDS.has(w));
}
function computeTextSimilarityScore(textA, textB) {
  const tokensA = normalizeTextToContentTokens(textA);
  const tokensB = normalizeTextToContentTokens(textB);
  if (tokensA.length === 0 || tokensB.length === 0) return 0;
  const setA = new Set(tokensA);
  const setB = new Set(tokensB);
  let intersectWords = 0;
  for (const w of setA) {
    if (setB.has(w)) intersectWords++;
  }
  const unionWords = setA.size + setB.size - intersectWords;
  const jaccard = unionWords > 0 ? intersectWords / unionWords : 0;
  const bigramsA = /* @__PURE__ */ new Set();
  for (let i = 0; i + 1 < tokensA.length; i++) {
    bigramsA.add(`${tokensA[i]} ${tokensA[i + 1]}`);
  }
  const bigramsB = /* @__PURE__ */ new Set();
  for (let i = 0; i + 1 < tokensB.length; i++) {
    bigramsB.add(`${tokensB[i]} ${tokensB[i + 1]}`);
  }
  let intersectBi = 0;
  for (const bg of bigramsA) {
    if (bigramsB.has(bg)) intersectBi++;
  }
  const diceBigram = bigramsA.size + bigramsB.size > 0 ? 2 * intersectBi / (bigramsA.size + bigramsB.size) : 0;
  const minSetSize = Math.min(setA.size, setB.size);
  const overlapCoeff = minSetSize >= 5 ? intersectWords / minSetSize : jaccard;
  return Math.max(
    jaccard,
    diceBigram,
    0.5 * jaccard + 0.5 * overlapCoeff
  );
}
function validateBackupExamDistinctness(parsed, blueprint, officialExamHtml) {
  if (!parsed || !officialExamHtml?.trim()) {
    return {
      passed: true,
      totalChecked: 0,
      distinctCount: 0,
      distinctPercent: 100,
      meets70PercentRule: true,
      allEssaysDistinct: true,
      overlappingQuestions: [],
      overlappingEssays: []
    };
  }
  const official = extractOfficialQuestionsStructured(officialExamHtml);
  if (official.allQuestions.length === 0) {
    return {
      passed: true,
      totalChecked: 0,
      distinctCount: 0,
      distinctPercent: 100,
      meets70PercentRule: true,
      allEssaysDistinct: true,
      overlappingQuestions: [],
      overlappingEssays: []
    };
  }
  const officialEssays = official.essayQuestions.length > 0 ? official.essayQuestions : official.allQuestions;
  const overlappingQuestions = [];
  const overlappingEssays = [];
  let totalChecked = 0;
  const checkAgainstOfficial = (backupQNum, type, backupFullText, backupStemOnly) => {
    totalChecked++;
    const threshold = type === "essay" ? 0.3 : type === "type1" ? 0.45 : 0.42;
    const pool = type === "essay" ? officialEssays : official.allQuestions;
    let bestSim = 0;
    let bestMatch = pool[0];
    for (const off of pool) {
      const simFull = computeTextSimilarityScore(backupFullText, off.fullText);
      const simStem = backupStemOnly && backupStemOnly.length >= 15 ? computeTextSimilarityScore(backupStemOnly, off.fullText) : 0;
      const sim = Math.max(simFull, simStem);
      if (sim > bestSim) {
        bestSim = sim;
        bestMatch = off;
      }
    }
    if (bestMatch && bestSim >= threshold) {
      const item = {
        backupQNum,
        type,
        matchedOfficialQNum: bestMatch.qNum,
        similarity: Math.round(bestSim * 100) / 100,
        backupPreview: backupFullText.replace(/\s+/g, " ").slice(0, 140),
        officialPreview: bestMatch.fullText.replace(/\s+/g, " ").slice(0, 140)
      };
      overlappingQuestions.push(item);
      if (type === "essay") {
        overlappingEssays.push(item);
      }
    }
  };
  for (const typeInfo of blueprint.activeTypes) {
    const slots = blueprint.slotsByType.get(typeInfo.key) || [];
    if (typeInfo.key === "type1") {
      const items = Array.isArray(parsed.mcqQuestions) ? parsed.mcqQuestions : [];
      slots.forEach((slot, idx) => {
        const q = items[idx];
        if (!q) return;
        const full = [
          q.stem,
          q.scratchCode || "",
          q.optionA,
          q.optionB,
          q.optionC,
          q.optionD
        ].join(" ");
        checkAgainstOfficial(
          slot.num,
          "type1",
          full,
          `${q.stem || ""} ${q.scratchCode || ""}`.trim()
        );
      });
    } else if (typeInfo.key === "type2") {
      const items = Array.isArray(parsed.trueFalseQuestions) ? parsed.trueFalseQuestions : [];
      slots.forEach((slot, idx) => {
        const q = items[idx];
        if (!q) return;
        const full = [
          q.stem,
          q.scratchCode || "",
          ...Array.isArray(q.statements) ? q.statements.map((s) => s.text) : []
        ].join(" ");
        checkAgainstOfficial(slot.num, "type2", full);
      });
    } else if (typeInfo.key === "type3") {
      const items = Array.isArray(parsed.matchingQuestions) ? parsed.matchingQuestions : [];
      slots.forEach((slot, idx) => {
        const q = items[idx];
        if (!q) return;
        const full = [
          q.stem,
          ...Array.isArray(q.columnA) ? q.columnA.map((c) => c.text) : [],
          ...Array.isArray(q.columnB) ? q.columnB.map((c) => c.text) : []
        ].join(" ");
        checkAgainstOfficial(slot.num, "type3", full);
      });
    } else if (typeInfo.key === "type4") {
      const items = Array.isArray(parsed.fillBlankQuestions) ? parsed.fillBlankQuestions : [];
      slots.forEach((slot, idx) => {
        const q = items[idx];
        if (!q) return;
        checkAgainstOfficial(
          slot.num,
          "type4",
          `${q.stem || ""} ${q.scratchCode || ""} ${q.answer || ""}`
        );
      });
    } else if (typeInfo.key === "essay") {
      const items = Array.isArray(parsed.essayQuestions) ? parsed.essayQuestions : [];
      slots.forEach((slot, idx) => {
        const q = items[idx];
        if (!q) return;
        checkAgainstOfficial(
          slot.num,
          "essay",
          `${q.stem || ""} ${q.scratchCode || ""}`.trim()
        );
      });
    }
  }
  const distinctCount = Math.max(0, totalChecked - overlappingQuestions.length);
  const distinctPercent = totalChecked > 0 ? Math.round(distinctCount / totalChecked * 100) : 100;
  const meets70PercentRule = distinctPercent >= 70;
  const allEssaysDistinct = overlappingEssays.length === 0;
  return {
    passed: meets70PercentRule && allEssaysDistinct,
    totalChecked,
    distinctCount,
    distinctPercent,
    meets70PercentRule,
    allEssaysDistinct,
    overlappingQuestions,
    overlappingEssays
  };
}

// server/gemini.ts
var STATIC_FLASH_FALLBACK = ["gemini-4-hydrogen", "gemini-3.8-flash"];
var STATIC_FLASH_LITE_FALLBACK = ["gemini-3.5-flash-lite"];
var STATIC_PRO_FALLBACK = ["gemini-4-neon"];
var MODEL_CACHE_TTL_MS = 15 * 60 * 1e3;
var cachedAi = null;
var cachedModelCatalog = null;
function getRequiredApiKey() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    const err = new Error(
      "Ch\u01B0a c\u1EA5u h\xECnh GEMINI_API_KEY tr\xEAn m\xE1y ch\u1EE7. Tr\xEAn AI Studio: ki\u1EC3m tra Settings > Secrets; tr\xEAn Vercel: th\xEAm bi\u1EBFn m\xF4i tr\u01B0\u1EDDng GEMINI_API_KEY trong Project Settings > Environment Variables r\u1ED3i Redeploy."
    );
    err.statusCode = 500;
    throw err;
  }
  return apiKey;
}
function getAI() {
  const apiKey = getRequiredApiKey();
  if (!cachedAi) {
    cachedAi = new GoogleGenAI({
      apiKey,
      apiVersion: "v1beta",
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build"
        }
      }
    });
  }
  return cachedAi;
}
function isDeprecatedOrNonTextModel(id) {
  const lower = id.toLowerCase();
  if (lower.endsWith("-latest") || lower.includes("gemini-1.") || lower.includes("gemini-2.") || lower.includes("gemini-3.1") || lower.includes("gemini-3-flash") || lower.includes("gemini-3-pro") || lower === "gemini-pro" || lower.startsWith("gemini-pro-") || lower.includes("gemma") || lower.includes("nano-banana") || lower.includes("customtools") || lower.includes("deep-research") || lower.includes("embedding") || lower.includes("tts") || lower.includes("image") || lower.includes("imagen") || lower.includes("veo") || lower.includes("omni") || lower.includes("genie") || lower.includes("lyria") || lower.includes("transcribe") || lower.includes("live") || lower.includes("robotics") || lower.includes("computer-use")) {
    return true;
  }
  return false;
}
function rankByPreference(models, priorityOrder) {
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
async function getValidModels(forceRefresh = false) {
  const apiKey = getRequiredApiKey();
  const keySuffix = apiKey.slice(-6);
  const now = Date.now();
  if (!forceRefresh && cachedModelCatalog && cachedModelCatalog.keySuffix === keySuffix && now - cachedModelCatalog.data.discoveredAt < MODEL_CACHE_TTL_MS) {
    return cachedModelCatalog.data;
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5e3);
    try {
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}&pageSize=100`,
        {
          method: "GET",
          signal: controller.signal,
          headers: { "User-Agent": "aistudio-build" }
        }
      );
      if (resp.ok) {
        const json = await resp.json();
        const rawNames = (json.models || []).filter(
          (m) => typeof m?.name === "string" && Array.isArray(m?.supportedGenerationMethods) && m.supportedGenerationMethods.includes("generateContent")
        ).map((m) => m.name.replace(/^models\//, "").trim()).filter((id) => id.length > 0 && !isDeprecatedOrNonTextModel(id));
        const flashCandidates = rawNames.filter(
          (id) => (id.includes("flash") || id.includes("hydrogen")) && !id.includes("lite")
        );
        const flashLiteCandidates = rawNames.filter(
          (id) => id.includes("lite") && id.includes("flash")
        );
        const proCandidates = rawNames.filter(
          (id) => id.includes("pro") || id.includes("neon")
        );
        const flash = rankByPreference(flashCandidates, [
          "gemini-4-hydrogen",
          "gemini-3.8-flash"
        ]);
        const flashLite = rankByPreference(flashLiteCandidates, [
          "gemini-3.5-flash-lite"
        ]);
        const pro = rankByPreference(proCandidates, ["gemini-4-neon"]);
        if (flash.length > 0 || flashLite.length > 0 || pro.length > 0) {
          const catalog = {
            flash: flash.length > 0 ? flash : [...STATIC_FLASH_FALLBACK],
            flashLite: flashLite.length > 0 ? flashLite : [...STATIC_FLASH_LITE_FALLBACK],
            pro: pro.length > 0 ? pro : [...STATIC_PRO_FALLBACK],
            all: Array.from(/* @__PURE__ */ new Set([...flash, ...flashLite, ...pro])),
            source: "api-v1beta",
            discoveredAt: now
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
  const fallbackCatalog = {
    flash: [...STATIC_FLASH_FALLBACK],
    flashLite: [...STATIC_FLASH_LITE_FALLBACK],
    pro: [...STATIC_PRO_FALLBACK],
    all: Array.from(
      /* @__PURE__ */ new Set([
        ...STATIC_FLASH_FALLBACK,
        ...STATIC_FLASH_LITE_FALLBACK,
        ...STATIC_PRO_FALLBACK
      ])
    ),
    source: "fallback",
    discoveredAt: now
  };
  cachedModelCatalog = { keySuffix, data: fallbackCatalog };
  return fallbackCatalog;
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
function getModeDisplayLabel(mode) {
  if (mode === "pro-priority") return "Chuy\xEAn s\xE2u \xB7 Paid";
  if (mode === "flash-economy") return "Ti\u1EBFt ki\u1EC7m & Nhanh";
  return "T\u1EF1 \u0111\u1ED9ng th\xF4ng minh";
}
function formatModelDisplayName(modelId) {
  const known = {
    "gemini-4-hydrogen": "Gemini 4 Hydrogen",
    "gemini-4-neon": "Gemini 4 Neon",
    "gemini-3.8-flash": "Gemini 3.8 Flash",
    "gemini-3.5-flash-lite": "Gemini 3.5 Flash Lite"
  };
  if (known[modelId]) return known[modelId];
  return modelId.split("-").map(
    (part) => part.length > 0 ? part[0].toUpperCase() + part.slice(1) : part
  ).join(" ");
}
function getThinkingLabel(level) {
  if (level === "xhigh") return "Suy lu\u1EADn t\u1ED1i \u0111a";
  if (level === "high") return "Suy lu\u1EADn cao";
  if (level === "medium") return "Suy lu\u1EADn c\xE2n b\u1EB1ng";
  if (level === "minimal") return "T\u1ED1i gi\u1EA3n \xB7 Si\xEAu t\u1ED1c";
  return "Suy lu\u1EADn th\u1EA5p \xB7 Si\xEAu t\u1ED1c";
}
function buildOrderedCandidates(preferredOrder, fallbackPool, catalog) {
  const availableSet = new Set(catalog.all);
  const pickedPreferred = catalog.source === "api-v1beta" ? preferredOrder.filter((m) => availableSet.has(m)) : preferredOrder;
  return Array.from(/* @__PURE__ */ new Set([...pickedPreferred, ...fallbackPool]));
}
function getCandidateModelsForTask(requestedMode, task, catalog) {
  const mode = normalizeAIMode(requestedMode);
  const modeLabel = getModeDisplayLabel(mode);
  const flashGroup = catalog.flash.length > 0 ? catalog.flash : STATIC_FLASH_FALLBACK;
  const liteGroup = catalog.flashLite.length > 0 ? catalog.flashLite : STATIC_FLASH_LITE_FALLBACK;
  const proGroup = catalog.pro.length > 0 ? catalog.pro : STATIC_PRO_FALLBACK;
  if (mode === "flash-economy") {
    return {
      candidates: buildOrderedCandidates(
        ["gemini-3.5-flash-lite", "gemini-3.8-flash", "gemini-4-hydrogen"],
        [...liteGroup, ...flashGroup],
        catalog
      ),
      thinkingStrategy: "low",
      modeLabel
    };
  }
  if (mode === "pro-priority") {
    if (task === "exam") {
      return {
        candidates: buildOrderedCandidates(
          [
            "gemini-4-neon",
            "gemini-4-hydrogen",
            "gemini-3.8-flash",
            "gemini-3.5-flash-lite"
          ],
          [...proGroup, ...flashGroup, ...liteGroup],
          catalog
        ),
        thinkingStrategy: "high",
        modeLabel
      };
    }
    return {
      candidates: buildOrderedCandidates(
        ["gemini-4-hydrogen", "gemini-3.8-flash", "gemini-3.5-flash-lite"],
        [...flashGroup, ...liteGroup],
        catalog
      ),
      thinkingStrategy: "low",
      modeLabel
    };
  }
  return {
    candidates: buildOrderedCandidates(
      ["gemini-4-hydrogen", "gemini-3.8-flash", "gemini-3.5-flash-lite"],
      [...flashGroup, ...liteGroup],
      catalog
    ),
    thinkingStrategy: task === "exam" ? "high" : "low",
    modeLabel
  };
}
function isApiKeyInvalidError(err) {
  const msg = String(err?.message || "");
  return msg.includes("API_KEY_INVALID") || err?.status === 401;
}
function isPermissionDeniedError(err) {
  const status = err?.status || err?.statusCode;
  const msg = String(err?.message || "");
  return status === 403 || msg.includes("PERMISSION_DENIED") || msg.toLowerCase().includes("billing") || msg.toLowerCase().includes("paid");
}
function isPaidOnlyModel(model) {
  return /neon|carbon|argon|pro/i.test(model);
}
function isTimeoutError(err) {
  const msg = String(err?.message || "").toLowerCase();
  const status = err?.status || err?.statusCode;
  return err?.name === "AbortError" || status === 408 || status === 504 || msg.includes("timed out") || msg.includes("timeout") || msg.includes("aborted") || msg.includes("etimedout");
}
function isModelNotFoundError(err) {
  const status = err?.status || err?.statusCode;
  const msg = String(err?.message || "");
  return status === 404 || msg.includes("NOT_FOUND");
}
function isQuotaOrServerError(err) {
  const status = err?.status || err?.statusCode;
  const msg = String(err?.message || "");
  return status === 429 || status === 503 || status === 500 || msg.includes("RESOURCE_EXHAUSTED") || msg.includes("UNAVAILABLE") || msg.includes("overloaded") || msg.includes("quota") || msg.includes("limit: 0");
}
function isFallbackableError(err, model) {
  if (isApiKeyInvalidError(err)) return false;
  if (isPermissionDeniedError(err)) {
    return isPaidOnlyModel(model);
  }
  return isTimeoutError(err) || isModelNotFoundError(err) || isQuotaOrServerError(err) || err?.status === 400;
}
function isThinkingConfigError(err) {
  const status = err?.status || err?.statusCode;
  const msg = String(err?.message || "").toLowerCase();
  return status === 400 && (msg.includes("thinking") || msg.includes("thinking_level") || msg.includes("thinking_budget"));
}
function resolveThinkingLevelForModel(model, thinkingStrategy) {
  if (model.startsWith("gemini-4-")) {
    return thinkingStrategy === "high" ? { level: "high", sdkEnum: ThinkingLevel.HIGH } : { level: "low", sdkEnum: ThinkingLevel.LOW };
  }
  if (model.includes("3.5-flash-lite")) {
    return thinkingStrategy === "high" ? { level: "medium", sdkEnum: ThinkingLevel.MEDIUM } : { level: "low", sdkEnum: ThinkingLevel.LOW };
  }
  return thinkingStrategy === "high" ? { level: "high", sdkEnum: ThinkingLevel.HIGH } : { level: "low", sdkEnum: ThinkingLevel.LOW };
}
function buildConfigForModel(model, baseConfig, thinkingStrategy = "low", stripThinking = false, abortSignal) {
  const cfg = baseConfig ? { ...baseConfig } : {};
  const resolved = resolveThinkingLevelForModel(model, thinkingStrategy);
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
      thinkingLevel: resolved.sdkEnum
    };
  }
  if (abortSignal) {
    cfg.abortSignal = abortSignal;
  }
  return {
    config: Object.keys(cfg).length > 0 ? cfg : void 0,
    thinkingLevel: resolved.level
  };
}
async function generateContentWithFallback(requestedMode, task, contents, config) {
  const catalog = await getValidModels();
  const { candidates, thinkingStrategy, modeLabel } = getCandidateModelsForTask(
    requestedMode,
    task,
    catalog
  );
  const isVercel = Boolean(process.env.VERCEL);
  const totalBudgetMs = isVercel ? 54e3 : 11e4;
  const deadline = Date.now() + totalBudgetMs;
  let quotaRetryCount = 0;
  const MAX_QUOTA_RETRIES = 2;
  let lastError;
  for (let i = 0; i < candidates.length; i++) {
    const model = candidates[i];
    const hasNext = i < candidates.length - 1;
    const remainingMs = deadline - Date.now();
    if (remainingMs <= 3e3) {
      break;
    }
    const isPaidDeepModel = isPaidOnlyModel(model);
    let attemptTimeoutMs = remainingMs;
    if (hasNext) {
      if (isPaidDeepModel) {
        attemptTimeoutMs = Math.min(
          isVercel ? 24e3 : 32e3,
          Math.max(8e3, remainingMs - 18e3)
        );
      } else {
        attemptTimeoutMs = Math.min(
          isVercel ? 28e3 : 35e3,
          Math.max(1e4, remainingMs - 14e3)
        );
      }
    }
    const runAttempt = async (stripThinking) => {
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
          ...sanitizedConfig ? { config: sanitizedConfig } : {}
        });
        return { response, thinkingLevel };
      } catch (err) {
        if (controller.signal.aborted && !isTimeoutError(err)) {
          throw timeoutError;
        }
        throw err;
      } finally {
        clearTimeout(timer);
      }
    };
    const buildMeta = (thinkingLevel) => ({
      modelUsed: model,
      modelDisplayName: formatModelDisplayName(model),
      thinkingLevel,
      thinkingLabel: getThinkingLabel(thinkingLevel),
      modeLabel
    });
    try {
      const { response, thinkingLevel } = await runAttempt(false);
      return { response, ...buildMeta(thinkingLevel) };
    } catch (err) {
      if (isThinkingConfigError(err)) {
        try {
          const { response, thinkingLevel } = await runAttempt(true);
          return { response, ...buildMeta(thinkingLevel) };
        } catch (retryErr) {
          lastError = retryErr;
          if (!hasNext || !isFallbackableError(retryErr, model)) {
            throw retryErr;
          }
          const isZeroQuotaHop2 = isModelNotFoundError(retryErr) || isPermissionDeniedError(retryErr) && isPaidOnlyModel(model);
          if (!isZeroQuotaHop2) {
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
      const isZeroQuotaHop = isModelNotFoundError(err) || isPermissionDeniedError(err) && isPaidOnlyModel(model);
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
  const { response, ...meta } = await generateContentWithFallback(
    "smart-auto",
    "extract",
    { parts }
  );
  const text = response.text || "";
  if (!text || text.length < 50) {
    throw new Error("N\u1ED9i dung ph\u1EA3n h\u1ED3i qu\xE1 ng\u1EAFn ho\u1EB7c kh\xF4ng \u0111\u1ECDc \u0111\u01B0\u1EE3c file.");
  }
  return {
    html: text.replace(/```html/g, "").replace(/```/g, ""),
    ...meta
  };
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
  const { response, ...meta } = await generateContentWithFallback(
    "smart-auto",
    "extract",
    { parts },
    {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type2.OBJECT,
        properties: {
          subject: {
            type: Type2.STRING,
            description: "T\xEAn m\xF4n h\u1ECDc (v\xED d\u1EE5: To\xE1n, Ng\u1EEF v\u0103n, V\u1EADt l\xED...)"
          },
          grade: {
            type: Type2.STRING,
            description: "Kh\u1ED1i l\u1EDBp (v\xED d\u1EE5: Kh\u1ED1i 6, Kh\u1ED1i 7, Kh\u1ED1i 8, Kh\u1ED1i 9...)"
          },
          chapters: {
            type: Type2.ARRAY,
            description: "Danh s\xE1ch c\xE1c ch\u01B0\u01A1ng ho\u1EB7c ch\u1EE7 \u0111\u1EC1 l\u1EDBn",
            items: {
              type: Type2.OBJECT,
              properties: {
                id: {
                  type: Type2.STRING,
                  description: "M\xE3 \u0111\u1ECBnh danh ch\u01B0\u01A1ng \u0111\u1ED9c nh\u1EA5t (v\xED d\u1EE5: c1, c2, ...)"
                },
                name: {
                  type: Type2.STRING,
                  description: "T\xEAn ch\u01B0\u01A1ng ho\u1EB7c ch\u1EE7 \u0111\u1EC1 l\u1EDBn"
                },
                totalPeriods: {
                  type: Type2.INTEGER,
                  description: "T\u1ED5ng s\u1ED1 ti\u1EBFt h\u1ECDc c\u1EE7a c\u1EA3 ch\u01B0\u01A1ng"
                },
                lessons: {
                  type: Type2.ARRAY,
                  description: "Danh s\xE1ch c\xE1c b\xE0i h\u1ECDc thu\u1ED9c ch\u01B0\u01A1ng n\xE0y",
                  items: {
                    type: Type2.OBJECT,
                    properties: {
                      id: {
                        type: Type2.STRING,
                        description: "M\xE3 \u0111\u1ECBnh danh b\xE0i h\u1ECDc \u0111\u1ED9c nh\u1EA5t"
                      },
                      name: {
                        type: Type2.STRING,
                        description: "T\xEAn b\xE0i h\u1ECDc c\u1EE5 th\u1EC3"
                      },
                      periods: {
                        type: Type2.INTEGER,
                        description: "S\u1ED1 ti\u1EBFt h\u1ECDc c\u1EE7a b\xE0i h\u1ECDc"
                      },
                      objectives: {
                        type: Type2.OBJECT,
                        description: "Y\xEAu c\u1EA7u c\u1EA7n \u0111\u1EA1t chi ti\u1EBFt cho 3 m\u1EE9c \u0111\u1ED9 (Bi\u1EBFt, Hi\u1EC3u, V\u1EADn d\u1EE5ng). Kh\xF4ng \u0111\u01B0\u1EE3c \u0111\u1EC3 tr\u1ED1ng.",
                        properties: {
                          biet: {
                            type: Type2.STRING,
                            description: "Y\xEAu c\u1EA7u c\u1EA7n \u0111\u1EA1t m\u1EE9c \u0111\u1ED9 Nh\u1EADn bi\u1EBFt"
                          },
                          hieu: {
                            type: Type2.STRING,
                            description: "Y\xEAu c\u1EA7u c\u1EA7n \u0111\u1EA1t m\u1EE9c \u0111\u1ED9 Th\xF4ng hi\u1EC3u"
                          },
                          van_dung: {
                            type: Type2.STRING,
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
  const parsed = sanitizeAndParseJson(
    response?.text || "",
    {}
  );
  if (!parsed || !Array.isArray(parsed?.chapters) || parsed.chapters.length === 0) {
    throw new Error(
      "Kh\xF4ng t\xECm th\u1EA5y n\u1ED9i dung b\xE0i h\u1ECDc/ch\u01B0\u01A1ng trong t\xE0i li\u1EC7u. H\xE3y ki\u1EC3m tra l\u1EA1i file \u0111\u1EA7u v\xE0o."
    );
  }
  return {
    subject: typeof parsed?.subject === "string" ? parsed.subject : "",
    grade: typeof parsed?.grade === "string" ? parsed.grade : "",
    chapters: parsed.chapters,
    ...meta
  };
}
function sanitizeAndParseJson(rawText, fallback) {
  if (typeof rawText !== "string" || !rawText.trim()) return fallback;
  const trimmed = rawText.trim();
  const stripped = trimmed.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").replace(/```(?:json)?/gi, "").replace(/```/g, "").trim();
  for (const candidate of [trimmed, stripped]) {
    if (!candidate) continue;
    try {
      const val = JSON.parse(candidate);
      if (val !== null && val !== void 0) return val;
    } catch {
    }
  }
  const firstObj = stripped.indexOf("{");
  const lastObj = stripped.lastIndexOf("}");
  const firstArr = stripped.indexOf("[");
  const lastArr = stripped.lastIndexOf("]");
  const slices = [];
  if (firstArr !== -1 && lastArr > firstArr) {
    slices.push(stripped.slice(firstArr, lastArr + 1));
  }
  if (firstObj !== -1 && lastObj > firstObj) {
    slices.push(stripped.slice(firstObj, lastObj + 1));
  }
  for (const slice of slices) {
    try {
      const val = JSON.parse(slice);
      if (val !== null && val !== void 0) return val;
    } catch {
    }
  }
  return fallback;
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
  const { response, ...meta } = await generateContentWithFallback(
    "smart-auto",
    "extract",
    { parts },
    {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type2.ARRAY,
        description: "Danh s\xE1ch c\xE1c c\xE2u h\u1ECFi tr\xEDch xu\u1EA5t \u0111\u01B0\u1EE3c",
        items: {
          type: Type2.OBJECT,
          properties: {
            subject: {
              type: Type2.STRING,
              description: "M\xF4n h\u1ECDc n\u1EBFu c\xF3 th\xF4ng tin"
            },
            grade: {
              type: Type2.STRING,
              description: "Kh\u1ED1i l\u1EDBp n\u1EBFu c\xF3 th\xF4ng tin"
            },
            lesson: {
              type: Type2.STRING,
              description: "T\xEAn b\xE0i h\u1ECDc/ch\u1EE7 \u0111\u1EC1 li\xEAn quan \u0111\u1EBFn c\xE2u h\u1ECFi"
            },
            type: {
              type: Type2.STRING,
              description: "D\u1EA1ng c\xE2u h\u1ECFi: type1 (Tr\u1EAFc nghi\u1EC7m 4 l\u1EF1a ch\u1ECDn), type2 (\u0110\xFAng/Sai), type3 (Gh\xE9p n\u1ED1i), type4 (\u0110i\u1EC1n khuy\u1EBFt), essay (T\u1EF1 lu\u1EADn)"
            },
            level: {
              type: Type2.STRING,
              description: "M\u1EE9c \u0111\u1ED9 nh\u1EADn th\u1EE9c: biet, hieu, van_dung, van_dung_cao"
            },
            content: {
              type: Type2.STRING,
              description: "N\u1ED9i dung c\xE2u h\u1ECFi \u0111\u1EA7y \u0111\u1EE7 (gi\u1EEF nguy\xEAn \u0111\u1ECBnh d\u1EA1ng HTML c\u01A1 b\u1EA3n n\u1EBFu c\xF3)"
            },
            answer: {
              type: Type2.STRING,
              description: "\u0110\xE1p \xE1n ho\u1EB7c h\u01B0\u1EDBng d\u1EABn gi\u1EA3i chi ti\u1EBFt (gi\u1EEF nguy\xEAn \u0111\u1ECBnh d\u1EA1ng HTML c\u01A1 b\u1EA3n n\u1EBFu c\xF3)"
            }
          },
          required: ["type", "level", "content", "answer"]
        }
      }
    }
  );
  const questions = sanitizeAndParseJson(
    response?.text || "",
    []
  );
  return {
    questions: Array.isArray(questions) ? questions : [],
    ...meta
  };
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

  **D\u1EEE LI\u1EC6U \u0110\u1EA6U V\xC0O (JSON G\u1ECCN):**
  ${JSON.stringify(selectedChapters)}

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
  const { response, ...meta } = await generateContentWithFallback(
    aiMode,
    "matrix",
    prompt,
    {
      systemInstruction: SYSTEM_INSTRUCTION,
      temperature: 0.2
    }
  );
  const text = (response.text || "L\u1ED7i t\u1EA1o ma tr\u1EADn.").replace(/```html/g, "").replace(/```/g, "").trim();
  return {
    html: reconcileMatrixHtml(text, data, selectedLessonIdsList),
    ...meta
  };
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
  const compactMatrix = buildCompactMatrixForSpecsPrompt(matrixContent, data);
  const matrixInputText = compactMatrix.length > 0 ? JSON.stringify(compactMatrix) : matrixContent;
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
  2. MA TR\u1EACN \u0110\u1EC0 THI (JSON G\u1ECCN):
  ${matrixInputText}
  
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
  3. **N\u1ED8I DUNG C\u1ED8T "M\u1EE9c \u0111\u1ED9 ki\u1EC3m tra, \u0111\xE1nh gi\xE1" (\u0110\u1ED2NG B\u1ED8 CHU\u1EA8N GDPT 2018):**
     - PH\u1EA2I vi\u1EBFt **\u0111\u1EA7y \u0111\u1EE7, tr\u1ECDn v\u1EB9n c\xE1c ch\u1EC9 b\xE1o Y\xEAu c\u1EA7u c\u1EA7n \u0111\u1EA1t (YCC\u0110)** theo \u0111\xFAng Ch\u01B0\u01A1ng tr\xECnh GDPT 2018 cho c\u1EA3 3 m\u1EE9c \u0111\u1ED9 **Bi\u1EBFt**, **Hi\u1EC3u**, **V\u1EADn d\u1EE5ng** c\u1EE7a m\u1ED7i b\xE0i h\u1ECDc \u2014 KH\xD4NG t\xF3m t\u1EAFt qua loa ch\u1EC9 m\u1ED9t \xFD h\u1EB9p \u2014 \u0111\u1EC3 \u0111\u1EA3m b\u1EA3o \u0111\u1EE7 kh\xF4ng gian ki\u1EBFn th\u1EE9c cho c\u1EA3 \u0110\u1EC1 ch\xEDnh th\u1EE9c l\u1EABn \u0110\u1EC1 d\u1EF1 ph\xF2ng khai th\xE1c.
     - Ph\xE2n t\xE1ch r\u1EA1ch r\xF2i chu\u1EA9n \u0111\u1ED9ng t\u1EEB h\xE0nh vi theo 3 m\u1EE9c:
       * **Bi\u1EBFt:** Ch\u1EC9 ghi c\xE1c ch\u1EC9 b\xE1o nh\u1EADn di\u1EC7n, n\xEAu t\xEAn, k\u1EC3 t\xEAn, li\u1EC7t k\xEA kh\xE1i ni\u1EC7m/th\xE0nh ph\u1EA7n t\u01B0\u1EDDng minh (KH\xD4NG \u0111\u01B0a "Tr\xECnh b\xE0y vai tr\xF2/\xFD ngh\u0129a/so s\xE1nh" v\xE0o m\u1EE9c Bi\u1EBFt).
       * **Hi\u1EC3u:** Ghi c\xE1c ch\u1EC9 b\xE1o gi\u1EA3i th\xEDch, tr\xECnh b\xE0y vai tr\xF2/\xFD ngh\u0129a/t\xE1c d\u1EE5ng, so s\xE1nh, ph\xE2n bi\u1EC7t, di\u1EC5n gi\u1EA3i nguy\xEAn l\xED/k\u1EBFt qu\u1EA3.
       * **V\u1EADn d\u1EE5ng:** Ghi c\xE1c ch\u1EC9 b\xE1o x\u1EED l\xFD t\xECnh hu\u1ED1ng th\u1EF1c t\u1EBF, thi\u1EBFt k\u1EBF gi\u1EA3i ph\xE1p; n\u1EBFu l\xE0 b\xE0i th\u1EF1c h\xE0nh/m\xF4 ph\u1ECFng ph\u1EA3i n\xEAu r\xF5 t\xEAn ph\u1EA7n m\u1EC1m/c\xF4ng c\u1EE5 c\u1EE5 th\u1EC3 (v\xED d\u1EE5: PhET, GeoGebra, Crocodile Physics, Scratch, Excel, PowerPoint...).
     - ${subjectStr.toLowerCase().includes("tin h\u1ECDc") ? '\u01AFU TI\xCAN s\u1EED d\u1EE5ng v\xE0 m\u1EDF r\u1ED9ng \u0111\u1EA7y \u0111\u1EE7 n\u1ED9i dung t\u1EEB "T\xC0I LI\u1EC6U THAM KH\u1EA2O \u0110\u1EB6C T\u1EA2 M\xD4N TIN H\u1ECCC" \u1EDF tr\xEAn n\u1EBFu b\xE0i h\u1ECDc t\u01B0\u01A1ng \u1EE9ng c\xF3 trong t\xE0i li\u1EC7u.' : "D\u1EF1a v\xE0o Ch\u01B0\u01A1ng tr\xECnh GDPT 2018 c\u1EE7a m\xF4n h\u1ECDc \u0111\u1EC3 vi\u1EBFt \u0111\u1EA7y \u0111\u1EE7 c\xE1c ch\u1EC9 b\xE1o YCC\u0110 chi ti\u1EBFt."}
     - N\u1EBFu d\u1EEF li\u1EC7u \u0111\u1EA7u v\xE0o (Y\xEAu c\u1EA7u c\u1EA7n \u0111\u1EA1t) b\u1ECB thi\u1EBFu ho\u1EB7c ch\u1EC9 c\xF3 d\u1EA5u "...", b\u1EA1n C\xD3 TR\xC1CH NHI\u1EC6M t\u1EF1 so\u1EA1n th\u1EA3o \u0111\u1EA7y \u0111\u1EE7 c\xE1c ch\u1EC9 b\xE1o Y\xEAu c\u1EA7u c\u1EA7n \u0111\u1EA1t chu\u1EA9n GDPT 2018 cho b\xE0i h\u1ECDc \u0111\xF3 d\u1EF1a tr\xEAn t\xEAn b\xE0i, m\xF4n h\u1ECDc v\xE0 kh\u1ED1i l\u1EDBp.
     - TUY\u1EC6T \u0110\u1ED0I KH\xD4NG \u0110\u01AF\u1EE2C \u0111\u1EC3 tr\u1ED1ng ho\u1EB7c ch\u1EC9 ghi d\u1EA5u ba ch\u1EA5m "...".
     - \u0110\u1ECBnh d\u1EA1ng: 
       <strong>Bi\u1EBFt:</strong> [\u0110\u1EA7y \u0111\u1EE7 c\xE1c ch\u1EC9 b\xE1o YCC\u0110 m\u1EE9c Bi\u1EBFt]<br/>
       <strong>Hi\u1EC3u:</strong> [\u0110\u1EA7y \u0111\u1EE7 c\xE1c ch\u1EC9 b\xE1o YCC\u0110 m\u1EE9c Hi\u1EC3u]<br/>
       <strong>V\u1EADn d\u1EE5ng:</strong> [\u0110\u1EA7y \u0111\u1EE7 c\xE1c ch\u1EC9 b\xE1o YCC\u0110 m\u1EE9c V\u1EADn d\u1EE5ng]
  4. **C\xC1C C\u1ED8T ${activeDangList}:**
     - \u0110i\u1EC1n CH\xCDNH X\xC1C m\xE3 c\xE2u h\u1ECFi (C1, C2, C13*, C17 (1.5\u0111)...) l\u1EA5y \u0111\xFAng t\u1EEBng h\xE0ng v\xE0 \u0111\xFAng t\u1EEBng d\u1EA1ng th\u1EE9c t\u1EEB Ma tr\u1EADn sang. Gi\u1EEF \u0111\xFAng s\u1ED1 h\xE0ng b\xE0i h\u1ECDc 1:1 v\u1EDBi Ma tr\u1EADn v\xE0 \`rowspan\` ch\xEDnh x\xE1c cho c\u1ED9t TT v\xE0 Ch\u1EE7 \u0111\u1EC1 (kh\xF4ng tr\xE0n xu\u1ED1ng Footer).
  5. **FOOTER (T\u1ED4NG K\u1EBET) - K\xCDN KHUNG:**
     - Hi\u1EC3n th\u1ECB \u0111\u1EA7y \u0111\u1EE7 3 h\xE0ng footer: T\u1ED5ng s\u1ED1 c\xE2u, T\u1ED5ng \u0111i\u1EC3m, T\u1EC9 l\u1EC7 % (100%).
     - \u1EDE c\u1EA3 3 h\xE0ng footer, \xF4 b\xEAn tr\xE1i B\u1EAET BU\u1ED8C d\xF9ng \`<td colspan="4" style="border:1px solid #000000; text-align:right; font-weight:bold;">\` (g\u1ED9p \u0111\u1EE7 4 c\u1ED9t TT, Ch\u1EE7 \u0111\u1EC1, N\u1ED9i dung, M\u1EE9c \u0111\u1ED9 ki\u1EC3m tra \u0111\xE1nh gi\xE1) \u0111\u1EC3 b\u1EA3ng k\xEDn khung h\xECnh ch\u1EEF nh\u1EADt.
  6. KH\xD4NG tr\u1EA3 v\u1EC1 markdown fences. B\u1EAFt bu\u1ED9c d\xF9ng th\u1EBB <table border="1" cellspacing="0" cellpadding="0" style="border-collapse:collapse; width:100%; table-layout:fixed; font-family:'Times New Roman', serif; font-size:9.5pt;">.
  `;
  const { response, ...meta } = await generateContentWithFallback(
    aiMode,
    "specs",
    prompt,
    {
      systemInstruction: SYSTEM_INSTRUCTION,
      temperature: 0.2
    }
  );
  const text = (response.text || "L\u1ED7i t\u1EA1o \u0111\u1EB7c t\u1EA3.").replace(/```html/g, "").replace(/```/g, "").trim();
  return {
    html: reconcileSpecsHtml(text, matrixContent, data),
    ...meta
  };
}
async function serverGenerateStep3Exam(specsContent, data, aiModeOrModel, backupContext) {
  const isBackupMode = Boolean(backupContext?.officialExamHtml?.trim());
  const groundTruth = resolveSpecsGroundTruth(
    specsContent,
    data,
    backupContext?.officialExamHtml
  );
  const effectiveData = {
    ...data,
    questionConfig: groundTruth.questionConfig,
    essayScoreDistribution: groundTruth.essayScoreDistribution
  };
  const blueprint = buildExamRenderBlueprint(groundTruth);
  const activeTypes = blueprint.activeTypes;
  const activeTypeKeySet = new Set(
    activeTypes.map((t) => t.key)
  );
  const totalGlobalQuestions = blueprint.totalQuestions;
  const subjectStr = effectiveData.subject || "";
  const subjectLower = subjectStr.toLowerCase();
  const isIT = subjectLower.includes("tin") || subjectLower.includes("informatics") || subjectLower.includes("c\xF4ng ngh\u1EC7") || subjectLower.includes("computer");
  const scratchInstruction = isIT ? `**Y\xCAU C\u1EA6U V\u1EC0 KH\u1ED0I L\u1EC6NH SCRATCH CHU\u1EA8N SCRATCHBLOCKS 3.0 (B\u1EAET BU\u1ED8C TU\xC2N TH\u1EE6 TUY\u1EC6T \u0110\u1ED0I):**
1. N\u1EBFu c\xE2u h\u1ECFi thu\u1ED9c ch\u1EE7 \u0111\u1EC1 "Gi\u1EA3i quy\u1EBFt v\u1EA5n \u0111\u1EC1 v\u1EDBi s\u1EF1 tr\u1EE3 gi\xFAp c\u1EE7a m\xE1y t\xEDnh", **B\u1EAET BU\u1ED8C CH\u1EC8 \u0110\u01AF\u1EE2C PH\xC9P** d\xF9ng ng\xF4n ng\u1EEF **SCRATCH** (tuy\u1EC7t \u0111\u1ED1i KH\xD4NG d\xF9ng Python/Pascal/C++).
2. **C\u1EA4M TUY\u1EC6T \u0110\u1ED0I** t\u1EF1 vi\u1EBFt th\u1EBB \`<svg>\`, HTML/CSS gi\u1EA3 l\u1EADp, ho\u1EB7c TikZ cho kh\u1ED1i l\u1EC7nh Scratch. Khi c\u1EA7n kh\u1ED1i l\u1EC7nh Scratch:
   - V\u1EDBi l\u1EDDi d\u1EABn c\xE2u h\u1ECFi: \u0111i\u1EC1n m\xE3 l\u1EC7nh Scratch thu\u1EA7n t\xFAy (m\u1ED7i l\u1EC7nh 1 d\xF2ng) v\xE0o tr\u01B0\u1EDDng \`scratchCode\` HO\u1EB6C \u0111\u1EB7t trong \`[SCRATCH]...[/SCRATCH]\` \u1EDF \`stem\`.
   - V\u1EDBi \u0111\xE1p \xE1n A/B/C/D, m\u1EC7nh \u0111\u1EC1 \u0110\xFAng/Sai, ho\u1EB7c bi\u1EC3u \u0111i\u1EC3m T\u1EF1 lu\u1EADn: \u0111\u1EB7t tr\u1EF1c ti\u1EBFp trong \`[SCRATCH]...[/SCRATCH]\` (m\u1ED7i l\u1EC7nh 1 d\xF2ng thu\u1EA7n t\xFAy, KH\xD4NG ch\xE8n th\u1EBB HTML b\xEAn trong).
3. **T\u1EEA KH\xD3A L\u1EC6NH CHU\u1EA8N SCRATCH 3.0 TI\u1EBENG VI\u1EC6T:**
   - S\u1EF1 ki\u1EC7n: \`khi b\u1EA5m v\xE0o @greenFlag\`, \`khi b\u1EA5m ph\xEDm [tr\u1EAFng v]\`, \`khi b\u1EA5m v\xE0o nh\xE2n v\u1EADt n\xE0y\`, \`khi nh\u1EADn [tin1 v]\`, \`ph\xE1t tin [tin1 v]\`.
   - Bi\u1EBFn s\u1ED1 & Danh s\xE1ch: \`\u0111\u1EB7t [bi\u1EBFn v] th\xE0nh (gi\xE1_tr\u1ECB)\`, \`thay \u0111\u1ED5i [bi\u1EBFn v] m\u1ED9t l\u01B0\u1EE3ng (1)\`, \`th\xEAm ph\u1EA7n t\u1EED (x) v\xE0o trong [DS v]\`, \`x\xF3a ph\u1EA7n t\u1EED th\u1EE9 (1) c\u1EE7a [DS v]\`, \`(ph\u1EA7n t\u1EED th\u1EE9 (1) c\u1EE7a [DS v])\`, \`(k\xEDch th\u01B0\u1EDBc c\u1EE7a [DS v])\`.
   - \u0110i\u1EC1u khi\u1EC3n: \`l\u1EB7p l\u1EA1i (10)\`, \`li\xEAn t\u1EE5c\`, \`n\u1EBFu <\u0111i\u1EC1u_ki\u1EC7n> th\xEC\`, \`kh\xF4ng th\xEC\`, \`l\u1EB7p l\u1EA1i cho \u0111\u1EBFn khi <\u0111i\u1EC1u_ki\u1EC7n>\`, \`\u0111\u1EE3i (1) gi\xE2y\`, \`d\u1EEBng l\u1EA1i [t\u1EA5t c\u1EA3 v]\`. M\u1ECDi kh\u1ED1i C-block PH\u1EA2I \u0111\xF3ng b\u1EB1ng \`h\u1EBFt\` tr\xEAn d\xF2ng ri\xEAng.
   - Ph\xE9p to\xE1n: \`(() + ())\`, \`(() - ())\`, \`(() * ())\`, \`(() / ())\`, \`(() chia l\u1EA5y d\u01B0 ())\`, \`<() = ()>\`, \`<() > ()>\`, \`<() < ()>\`, \`<<> v\xE0 <>>\`, \`<<> ho\u1EB7c <>>\`, \`<kh\xF4ng ph\u1EA3i <>>\`, \`(k\u1EBFt h\u1EE3p [a] [b])\`.
   - Chuy\u1EC3n \u0111\u1ED9ng / Hi\u1EC3n th\u1ECB / C\u1EA3m bi\u1EBFn: \`di chuy\u1EC3n (10) b\u01B0\u1EDBc\`, \`xoay @turnRight (15) \u0111\u1ED9\`, \`\u0111i t\u1EDBi \u0111i\u1EC3m x: (0) y: (0)\`, \`n\xF3i [n\u1ED9i_dung] trong (2) gi\xE2y\`, \`n\xF3i [n\u1ED9i_dung]\`, \`h\u1ECFi [c\xE2u_h\u1ECFi] v\xE0 \u0111\u1EE3i\`, \`(tr\u1EA3 l\u1EDDi)\`.` : "";
  const typeFieldNameMap = {
    type1: "mcqQuestions (Tr\u1EAFc nghi\u1EC7m 4 l\u1EF1a ch\u1ECDn)",
    type2: "trueFalseQuestions (\u0110\xFAng/Sai)",
    type3: "matchingQuestions (Gh\xE9p n\u1ED1i)",
    type4: "fillBlankQuestions (\u0110i\u1EC1n khuy\u1EBFt)",
    essay: "essayQuestions (T\u1EF1 lu\u1EADn)"
  };
  const sectionSummaryLines = activeTypes.map((t) => {
    const slots = blueprint.slotsByType.get(t.key) || [];
    if (slots.length === 0) return "";
    const rangeStr = slots[0].num === slots[slots.length - 1].num ? `C\xE2u ${slots[0].num}` : `C\xE2u ${slots[0].num} \u2192 C\xE2u ${slots[slots.length - 1].num}`;
    const ptsDetail = t.key === "essay" ? ` \u2014 KH\xD3A C\u1EE8NG \u0111i\u1EC3m t\u1EEBng c\xE2u: ${slots.map((s) => `C\xE2u ${s.num}: ${s.score} \u0111i\u1EC3m`).join(", ")}` : ` (${t.pointsPerQuestion}\u0111/c\xE2u)`;
    return `- \`${typeFieldNameMap[t.key]}\`: B\u1EAET BU\u1ED8C \u0111\xFAng **${slots.length} c\xE2u** (${rangeStr})${ptsDetail}`;
  }).filter(Boolean).join("\n");
  const detailedBlueprintLines = blueprint.allSlots.map((s) => {
    const lessonPart = s.lessonName ? ` | B\xE0i: ${s.lessonName}` : "";
    const reqPart = s.specRequirement ? ` | YCC\u0110: ${s.specRequirement}` : "";
    return `  - C\xE2u ${s.num} [${s.type}] | M\u1EE9c: ${s.levelCode} (${s.levelLabel}) | \u0110i\u1EC3m kh\xF3a c\u1EE9ng: ${s.score}\u0111${lessonPart}${reqPart}`;
  }).join("\n");
  const compactSpecs = buildCompactSpecsForExamPrompt(
    specsContent,
    effectiveData,
    backupContext?.officialExamHtml
  );
  const compactSpecsSection = compactSpecs.length > 0 ? `
**B\u1EA2NG \u0110\u1EB6C T\u1EA2 \u0110\xC3 N\xC9N (JSON G\u1ECCN \u2014 KH\u1EDAP 100% MA TR\u1EACN & \u0110\u1EB6C T\u1EA2):**
${JSON.stringify(compactSpecs)}
` : "";
  let preSelectedQuestionsText = "";
  if (!isBackupMode && effectiveData.preSelectedQuestions && effectiveData.preSelectedQuestions.length > 0) {
    preSelectedQuestionsText = `
**C\xC2U H\u1ECEI CH\u1EC8 \u0110\u1ECANH T\u1EEA KHO (\u01AFU TI\xCAN \u0110\u01AFA V\xC0O \u0110\xDANG PH\u1EA6N T\u01AF\u01A0NG \u1EE8NG):**
`;
    effectiveData.preSelectedQuestions.forEach((q, idx) => {
      preSelectedQuestionsText += `- C\xE2u ch\u1EC9 \u0111\u1ECBnh ${idx + 1} (D\u1EA1ng: ${q.type}, M\u1EE9c: ${q.level}): ${q.content} | \u0110\xE1p \xE1n: ${q.answer || "Kh\xF4ng c\xF3"}
`;
    });
  }
  const wordRefText = (effectiveData.referenceFiles || []).map(
    (f) => f.docxText ? `--- T\xC0I LI\u1EC6U THAM KH\u1EA2O (${f.name}) ---
${f.docxText}
--- H\u1EBET ---` : ""
  ).filter(Boolean).join("\n\n");
  const officialExamSummary = isBackupMode ? extractCompactExamSummaryForBackupPrompt(backupContext.officialExamHtml) : "";
  const officialExtracted = isBackupMode ? extractOfficialQuestionsStructured(backupContext.officialExamHtml) : null;
  const officialEssayBlacklist = isBackupMode && officialExtracted && officialExtracted.essayQuestions.length > 0 ? officialExtracted.essayQuestions.map((q) => `- [T\u1EF0 LU\u1EACN \u0110\u1EC0 CH\xCDNH TH\u1EE8C - C\xE2u ${q.qNum}]: ${q.fullText.replace(/\n+/g, " | ")}`).join("\n") : "";
  const backupAntiDuplicationBlock = isBackupMode ? `
**CH\u1EBE \u0110\u1ED8 SINH \u0110\u1EC0 D\u1EF0 PH\xD2NG \u0110\u1ED8C L\u1EACP \u2014 B\u1EAET BU\u1ED8C KH\xC1C H\u1EB2N >= 70%\u2013100% N\u1ED8I DUNG SO V\u1EDAI \u0110\u1EC0 CH\xCDNH TH\u1EE8C:**
B\u1EA1n \u0111ang bi\xEAn so\u1EA1n **\u0110\u1EC0 D\u1EF0 PH\xD2NG (\u0110\u1EC0 T\u01AF\u01A0NG \u0110\u01AF\u01A0NG)** cho \u0111\u1EE3t ki\u1EC3m tra l\u1EA1i / ph\xF2ng thi d\u1EF1 ph\xF2ng tr\xEAn c\xF9ng Ma tr\u1EADn & B\u1EA3ng \u0111\u1EB7c t\u1EA3.
1. **KH\u1EDAP 100% KHUNG C\xC2U H\u1ECEI & THANG \u0110I\u1EC2M:** Sinh \u0110\xDANG s\u1ED1 l\u01B0\u1EE3ng, \u0110\xDANG d\u1EA1ng th\u1EE9c (tuy\u1EC7t \u0111\u1ED1i KH\xD4NG th\xEAm d\u1EA1ng ngo\xE0i schema), \u0110\xDANG b\xE0i h\u1ECDc, \u0110\xDANG m\u1EE9c \u0111\u1ED9 nh\u1EADn th\u1EE9c (\`NB\`, \`TH\`, \`VD\`) v\xE0 \u0110\xDANG \u0111i\u1EC3m s\u1ED1 kh\xF3a c\u1EE9ng c\u1EE7a t\u1EEBng c\xE2u.
2. **Y\xCAU C\u1EA6U KH\xC1C BI\u1EC6T N\u1ED8I DUNG NGHI\xCAM NG\u1EB6T (>= 70%\u2013100% C\xC2U H\u1ECEI HO\xC0N TO\xC0N M\u1EDAI):**
   - **TUY\u1EC6T \u0110\u1ED0I C\u1EA4M** ch\u1EC9 s\u1EEDa v\xE0i t\u1EEB, thay \u0111\u1ED5i 1-2 con s\u1ED1 nh\u1ECF, ho\u1EB7c \u0111\u1EA3o th\u1EE9 t\u1EF1 c\xE2u h\u1ECFi c\u1EE7a \u0110\u1EC1 ch\xEDnh th\u1EE9c r\u1ED3i bi\u1EBFn th\xE0nh \u0110\u1EC1 d\u1EF1 ph\xF2ng!
   - **\xCDt nh\u1EA5t 70% \u0111\u1EBFn 100% c\xE2u h\u1ECFi** (t\u1EEB Tr\u1EAFc nghi\u1EC7m, \u0110\xFAng/Sai \u0111\u1EBFn Gh\xE9p n\u1ED1i) PH\u1EA2I ki\u1EC3m tra **kh\xEDa c\u1EA1nh ki\u1EBFn th\u1EE9c kh\xE1c / g\xF3c h\u1ECFi kh\xE1c / t\xECnh hu\u1ED1ng th\u1EF1c t\u1EBF kh\xE1c / v\xED d\u1EE5 minh h\u1ECDa kh\xE1c / \u0111o\u1EA1n l\u1EC7nh Scratch m\u1EDBi** trong c\xF9ng Y\xEAu c\u1EA7u c\u1EA7n \u0111\u1EA1t c\u1EE7a b\xE0i h\u1ECDc \u0111\xF3.
   - \u0110\u1ED5i ho\xE0n to\xE0n ng\u1EEF c\u1EA3nh, nh\xE2n v\u1EADt, \u0111\u1ED1i t\u01B0\u1EE3ng d\u1EEF li\u1EC7u, b\u1ED9 ph\u01B0\u01A1ng \xE1n nhi\u1EC5u v\xE0 c\xE2u d\u1EABn.
3. **B\u1EAET BU\u1ED8C \u0110\u1ED4I M\u1EDAI 100% T\u1EA4T C\u1EA2 C\xC1C C\xC2U T\u1EF0 LU\u1EACN (0% SAO CH\xC9P):**
   - **TUY\u1EC6T \u0110\u1ED0I C\u1EA4M** l\u1EA5y l\u1EA1i y nguy\xEAn ho\u1EB7c vi\u1EBFt na n\xE1 b\xE0i to\xE1n/t\xECnh hu\u1ED1ng T\u1EF1 lu\u1EADn c\u1EE7a \u0110\u1EC1 ch\xEDnh th\u1EE9c!
   - Ph\u1EA3i ngh\u0129 ra **B\xC0I TO\xC1N HO\xC0N TO\xC0N M\u1EDAI** (ch\u1EE7 \u0111\u1EC1 th\u1EF1c t\u1EBF m\u1EDBi, d\u1EEF li\u1EC7u \u0111\u1EA7u v\xE0o/\u0111\u1EA7u ra m\u1EDBi, thu\u1EADt to\xE1n/k\u1ECBch b\u1EA3n Scratch m\u1EDBi, y\xEAu c\u1EA7u ph\xE2n t\xEDch m\u1EDBi) c\xF3 c\xF9ng m\u1EE9c \u0111\u1ED9 nh\u1EADn th\u1EE9c v\xE0 \u0111\xFAng \u0111i\u1EC3m kh\xF3a c\u1EE9ng.
4. **\u0110\u1ED2NG B\u1ED8 2 CHI\u1EC0U B\u1EA2NG \u0110\u1EB6C T\u1EA2 (\`updatedSpecDescriptions\`):**
   - N\u1EBFu c\xE2u h\u1ECFi \u1EDF \u0110\u1EC1 d\u1EF1 ph\xF2ng khai th\xE1c m\u1ED9t kh\xEDa c\u1EA1nh YCC\u0110 m\u1EDBi h\u1EE3p l\u1EC7 theo Ch\u01B0\u01A1ng tr\xECnh GDPT 2018 c\u1EE7a b\xE0i h\u1ECDc m\xE0 d\xF2ng \`yeuCauCanDat\` hi\u1EC7n t\u1EA1i trong B\u1EA3ng \u0111\u1EB7c t\u1EA3 ch\u01B0a n\xEAu t\u01B0\u1EDDng minh, h\xE3y \u0111i\u1EC1n b\u1ED5 sung ng\u1EAFn g\u1ECDn v\xE0o tr\u01B0\u1EDDng \`updatedSpecDescriptions\` \u0111\xFAng \`lessonName\` v\xE0 m\u1EE9c \u0111\u1ED9 (\`bietAddition\`, \`hieuAddition\` ho\u1EB7c \`vanDungAddition\`) \u0111\u1EC3 h\u1EC7 th\u1ED1ng t\u1EF1 \u0111\u1ED9ng c\u1EADp nh\u1EADt \u0111\u1ED3ng b\u1ED9 B\u1EA3ng \u0111\u1EB7c t\u1EA3.
${officialEssayBlacklist ? `
**C\xC1C C\xC2U T\u1EF0 LU\u1EACN \u0110\u1EC0 CH\xCDNH TH\u1EE8C (DANH S\xC1CH \u0110EN \u2014 C\u1EA4M L\u1EA4Y L\u1EA0I D\u01AF\u1EDAI M\u1ECCI H\xCCNH TH\u1EE8C):**
${officialEssayBlacklist}
` : ""}
**TO\xC0N B\u1ED8 N\u1ED8I DUNG \u0110\u1EC0 CH\xCDNH TH\u1EE8C C\u1EA6N TR\xC1NH TR\xD9NG L\u1EB6P (BLACKLIST):**
\`\`\`
${officialExamSummary}
\`\`\`
` : "";
  const prompt = `
H\xE3y bi\xEAn so\u1EA1n d\u1EEF li\u1EC7u JSON cho **${isBackupMode ? "\u0110\u1EC0 D\u1EF0 PH\xD2NG (T\u01AF\u01A0NG \u0110\u01AF\u01A0NG)" : "\u0110\u1EC0 THI CH\xCDNH TH\u1EE8C"}** m\xF4n **${subjectStr}**, kh\u1ED1i **${effectiveData.grade || ""}**, lo\u1EA1i \u0111\u1EC1 **${effectiveData.examType || "\u0110\u1ECBnh k\u1EF3"}** (${effectiveData.duration || 45} ph\xFAt).
${compactSpecsSection}
**KHUNG C\xC2U H\u1ECEI KH\xD3A C\u1EE8NG (B\u1EAET BU\u1ED8C KH\u1EDAP 100% \u2014 T\u1ED4NG ${totalGlobalQuestions} C\xC2U):**
${sectionSummaryLines}

**DANH S\xC1CH CHI TI\u1EBET T\u1EEANG C\xC2U H\u1ECEI (1 \u2192 ${totalGlobalQuestions}):**
${detailedBlueprintLines}
${backupAntiDuplicationBlock}
${wordRefText ? `
**T\xC0I LI\u1EC6U THAM KH\u1EA2O WORD:**
${wordRefText}
` : ""}
${effectiveData.additionalNotes ? `
**GHI CH\xDA B\u1ED4 SUNG T\u1EEA GI\xC1O VI\xCAN (B\u1EAET BU\u1ED8C TU\xC2N TH\u1EE6):**
${effectiveData.additionalNotes}
` : ""}
${preSelectedQuestionsText}
${scratchInstruction}

**QUY T\u1EAEC CH\u1EA4T L\u01AF\u1EE2NG CHUY\xCAN M\xD4N & \u0110\u1ECANH D\u1EA0NG JSON (B\u1EAET BU\u1ED8C TU\xC2N TH\u1EE6):**
1. **KH\xD4NG VI\u1EBET HTML B\u1EA2NG BI\u1EC2U:** Ch\u1EC9 tr\u1EA3 v\u1EC1 d\u1EEF li\u1EC7u JSON s\u1EA1ch \u0111\xFAng theo schema. H\u1EC7 th\u1ED1ng s\u1EBD t\u1EF1 \u0111\u1ED9ng render to\xE0n b\u1ED9 khung \u0111\u1EC1, b\u1EA3ng \u0111i\u1EC1n \u0111\xE1p \xE1n Ph\u1EA7n I, b\u1EA3ng \u0110\xFAng/Sai, b\u1EA3ng Gh\xE9p n\u1ED1i 2 c\u1ED9t \xD7 5 h\xE0ng v\xE0 H\u01B0\u1EDBng d\u1EABn ch\u1EA5m.
2. **KH\xD4NG L\u1EB6P TI\u1EC0N T\u1ED0:** Trong \`stem\` KH\xD4NG vi\u1EBFt \`C\xE2u 1.\`, \`(NB - B\xE0i 2)\` hay \`(2.0 \u0111i\u1EC3m)\`; trong \`optionA..D\` KH\xD4NG vi\u1EBFt \`A.\`..\`D.\`; trong \`statements[].text\` KH\xD4NG vi\u1EBFt \`a)\`..\`d)\`; trong \`columnA[].text\` KH\xD4NG vi\u1EBFt \`1.\`..\`4.\`; trong \`columnB[].text\` KH\xD4NG vi\u1EBFt \`A.\`..\`D.\`. Kh\xF4ng g\xF5 l\u1EB7p t\u1EEB/l\u1EB7p ch\u1EEF trong ti\u1EBFng Vi\u1EC7t (nh\u01B0 "ng\u1EAFn ng\u1EAFn g\u1ECDn", "\u0111\u01B0\u1EE3c \u0111\u01B0\u1EE3c").
3. **\u0110\xDANG M\u1EE8C \u0110\u1ED8 NH\u1EACN TH\u1EE8C (R\xC0NG BU\u1ED8C CHUY\xCAN M\xD4N NGHI\xCAM NG\u1EB6T):**
   - **NB (Nh\u1EADn bi\u1EBFt):** Ch\u1EC9 h\u1ECFi ghi nh\u1EDB/nh\u1EADn di\u1EC7n kh\xE1i ni\u1EC7m, \u0111\u1EB7c \u0111i\u1EC3m, thao t\xE1c/c\xF4ng c\u1EE5 t\u01B0\u1EDDng minh \u0111\xFAng YCC\u0110 m\u1EE9c Bi\u1EBFt. **TUY\u1EC6T \u0110\u1ED0I KH\xD4NG** h\u1ECFi d\u1EA1ng "Tr\xECnh b\xE0y vai tr\xF2/\xFD ngh\u0129a/t\xE1c d\u1EE5ng" hay ph\xE2n t\xEDch s\xE2u \u1EDF c\xE2u NB (\u0111\xF3 l\xE0 m\u1EE9c Hi\u1EC3u).
   - **TH (Th\xF4ng hi\u1EC3u):** Y\xEAu c\u1EA7u gi\u1EA3i th\xEDch b\u1EA3n ch\u1EA5t, tr\xECnh b\xE0y vai tr\xF2/\xFD ngh\u0129a, so s\xE1nh, ph\xE2n bi\u1EC7t, di\u1EC5n gi\u1EA3i k\u1EBFt qu\u1EA3 ho\u1EB7c t\xECm l\u1ED7i sai \u0111\xFAng YCC\u0110 m\u1EE9c Hi\u1EC3u.
   - **VD (V\u1EADn d\u1EE5ng):** G\u1EAFn t\xECnh hu\u1ED1ng th\u1EF1c t\u1EBF/h\u1ECDc t\u1EADp c\u1EE5 th\u1EC3, x\u1EED l\xFD d\u1EEF li\u1EC7u ho\u1EB7c thi\u1EBFt k\u1EBF thu\u1EADt to\xE1n/gi\u1EA3i ph\xE1p \u0111\xFAng YCC\u0110 m\u1EE9c V\u1EADn d\u1EE5ng. \u0110\u1EB7c bi\u1EC7t v\u1EDBi **b\xE0i h\u1ECDc th\u1EF1c h\xE0nh / ph\u1EA7n m\u1EC1m m\xF4 ph\u1ECFng**, c\xE2u h\u1ECFi V\u1EADn d\u1EE5ng B\u1EAET BU\u1ED8C ph\u1EA3i g\u1EAFn v\u1EDBi t\xECnh hu\u1ED1ng thao t\xE1c c\u1EE5 th\u1EC3 v\xE0 n\xEAu \u0111\xFAng t\xEAn ph\u1EA7n m\u1EC1m (v\xED d\u1EE5: PhET, GeoGebra, Crocodile Physics, Scratch, Excel...).
4. **R\xC0NG BU\u1ED8C PH\u1EA6N \u0110\xDANG/SAI (TUY\u1EC6T \u0110\u1ED0I KH\xD4NG VI PH\u1EA0M):**
   - M\u1ED7i c\xE2u h\u1ECFi \u0110\xFAng/Sai c\xF3 \u0111\xFAng 4 m\u1EC7nh \u0111\u1EC1 \`a\`, \`b\`, \`c\`, \`d\`.
   - **B\u1EAET BU\u1ED8C** c\xF3 \xEDt nh\u1EA5t 1 m\u1EC7nh \u0111\u1EC1 \`isTrue: true\` v\xE0 \xEDt nh\u1EA5t 1 m\u1EC7nh \u0111\u1EC1 \`isTrue: false\` (ch\u1EC9 ch\u1EA5p nh\u1EADn t\u1EF7 l\u1EC7 **2 \u0110\xFAng - 2 Sai**, **3 \u0110\xFAng - 1 Sai**, ho\u1EB7c **1 \u0110\xFAng - 3 Sai**).
   - **TUY\u1EC6T \u0110\u1ED0I C\u1EA4M** c\u1EA3 4 m\u1EC7nh \u0111\u1EC1 \u0111\u1EC1u \`true\` ho\u1EB7c c\u1EA3 4 m\u1EC7nh \u0111\u1EC1 \u0111\u1EC1u \`false\`.
5. **R\xC0NG BU\u1ED8C PH\u1EA6N GH\xC9P N\u1ED0I:**
   - \u0110\xFAng 4 m\u1EE5c \u1EDF \`columnA\` (index 1..4) v\xE0 4 m\u1EE5c \u1EDF \`columnB\` (label A..D, \u0111\xE3 x\xE1o tr\u1ED9n th\u1EE9 t\u1EF1 so v\u1EDBi C\u1ED9t A).
   - \`correctPairs\` g\u1ED3m \u0111\u1EE7 4 c\u1EB7p gh\xE9p n\u1ED1i 1-1 ch\xEDnh x\xE1c.
6. **R\xC0NG BU\u1ED8C PH\u1EA6N T\u1EF0 LU\u1EACN:**
   - M\u1ED7i c\xE2u T\u1EF1 lu\u1EADn PH\u1EA2I c\xF3 \`gradingRubric\` chia nh\u1ECF \u0111\u1EBFn \`0.25\` ho\u1EB7c \`0.5\` \u0111i\u1EC3m sao cho **t\u1ED5ng \u0111i\u1EC3m c\u1EE7a c\xE1c b\u01B0\u1EDBc trong \`gradingRubric\` b\u1EB1ng CH\xCDNH X\xC1C \u0111i\u1EC3m \u0111\xE3 kh\xF3a c\u1EE9ng c\u1EE7a c\xE2u \u0111\xF3** (v\xED d\u1EE5 c\xE2u 2.0 \u0111i\u1EC3m th\xEC t\u1ED5ng rubric = 2.0; c\xE2u 1.0 \u0111i\u1EC3m th\xEC t\u1ED5ng rubric = 1.0).
`;
  let contents = prompt;
  const supportedInlineFiles = (effectiveData.referenceFiles || []).filter(
    (f) => {
      if (!f?.base64) return false;
      const lower = (f.name || "").toLowerCase();
      return !(lower.endsWith(".docx") || lower.endsWith(".doc") || lower.endsWith(".xlsx") || lower.endsWith(".xls"));
    }
  );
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
  let finalSystemInstruction = SYSTEM_INSTRUCTION + "\n\nB\u1EAET BU\u1ED8C: Ch\u1EC9 xu\u1EA5t d\u1EEF li\u1EC7u JSON \u0111\xFAng schema. Tuy\u1EC7t \u0111\u1ED1i kh\xF4ng sinh th\xEAm d\u1EA1ng c\xE2u h\u1ECFi kh\xF4ng c\xF3 trong schema. Trong c\xE2u \u0110\xFAng/Sai (a,b,c,d), b\u1EAFt bu\u1ED9c c\xF3 \xEDt nh\u1EA5t 1 m\u1EC7nh \u0111\u1EC1 \u0110\xFAng (true) v\xE0 \xEDt nh\u1EA5t 1 m\u1EC7nh \u0111\u1EC1 Sai (false).";
  if (isBackupMode) {
    finalSystemInstruction += "\nB\u1EAET BU\u1ED8C KHI T\u1EA0O \u0110\u1EC0 D\u1EF0 PH\xD2NG: \xCDt nh\u1EA5t 70%\u2013100% n\u1ED9i dung c\xE2u h\u1ECFi ph\u1EA3i KH\xC1C H\u1EB2N \u0110\u1EC1 ch\xEDnh th\u1EE9c (kh\xF4ng \u0111\u01B0\u1EE3c ch\u1EC9 s\u1EEDa v\xE0i t\u1EEB hay \u0111\u1EA3o th\u1EE9 t\u1EF1 c\xE2u). \u0110\u1EB7c bi\u1EC7t 100% c\xE2u T\u1EF1 lu\u1EADn ph\u1EA3i l\xE0 b\xE0i to\xE1n/t\xECnh hu\u1ED1ng/k\u1ECBch b\u1EA3n Scratch M\u1EDAI HO\xC0N TO\xC0N, tuy\u1EC7t \u0111\u1ED1i kh\xF4ng l\u1EA5y l\u1EA1i \u0111\u1EC1 t\u1EF1 lu\u1EADn c\u0169.";
  }
  const temp = typeof effectiveData.temperature === "number" && Number.isFinite(effectiveData.temperature) ? Math.min(1, Math.max(0, effectiveData.temperature)) : isBackupMode ? 0.85 : 0.6;
  const responseSchema = buildExamResponseSchema(activeTypeKeySet, isBackupMode);
  const requestConfig = {
    systemInstruction: finalSystemInstruction,
    temperature: temp,
    responseMimeType: "application/json",
    responseSchema
  };
  const firstRun = await generateContentWithFallback(
    aiModeOrModel,
    "exam",
    contents,
    requestConfig
  );
  let parsed = sanitizeAndParseJson(
    firstRun.response.text || "",
    null
  );
  let validation = validateStructuredExamJson(parsed, blueprint);
  let distinctCheck = isBackupMode ? validateBackupExamDistinctness(
    parsed,
    blueprint,
    backupContext.officialExamHtml
  ) : null;
  let finalMeta = {
    modelUsed: firstRun.modelUsed,
    modelDisplayName: firstRun.modelDisplayName,
    thinkingLevel: firstRun.thinkingLevel,
    thinkingLabel: firstRun.thinkingLabel,
    modeLabel: firstRun.modeLabel
  };
  const scoreCandidate = (p, v, d) => {
    if (!p) return -1e4;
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
  const maxRepairAttempts = isBackupMode ? 2 : 1;
  for (let attempt = 0; attempt < maxRepairAttempts; attempt++) {
    const needsStructuralRepair = !parsed || !validation.valid;
    const needsDistinctnessRepair = Boolean(distinctCheck && !distinctCheck.passed);
    if (!needsStructuralRepair && !needsDistinctnessRepair) {
      break;
    }
    const repairSections = [];
    if (needsStructuralRepair) {
      const issueSummary = validation.issues.slice(0, 12).map((i) => `- ${i.message}`).join("\n");
      repairSections.push(
        `**1. L\u1ED6I C\u1EA4U TR\xDAC / T\u1EF6 L\u1EC6 \u0110\xDANG-SAI C\u1EA6N S\u1EECA NGAY:**
${issueSummary}
- \u0110\u1EA3m b\u1EA3o \u0111\u1EE7 ch\xEDnh x\xE1c s\u1ED1 c\xE2u c\u1EE7a t\u1EEBng ph\u1EA7n.
- M\u1ED6I c\xE2u \u0110\xFAng/Sai (a, b, c, d) B\u1EAET BU\u1ED8C c\xF3 \xEDt nh\u1EA5t 1 m\u1EC7nh \u0111\u1EC1 \`isTrue: true\` v\xE0 1 m\u1EC7nh \u0111\u1EC1 \`isTrue: false\` (C\u1EA4M 4 \u0110\xFAng ho\u1EB7c 4 Sai).`
      );
    }
    if (needsDistinctnessRepair && distinctCheck) {
      const overlapLines = distinctCheck.overlappingQuestions.slice(0, 18).map(
        (o) => `- **C\xE2u ${o.backupQNum} (${o.type === "essay" ? "T\u1EF0 LU\u1EACN \u2014 B\u1EAET BU\u1ED8C \u0110\u1ED4I 100%" : o.type})** \u0111ang b\u1ECB tr\xF9ng/gi\u1ED1ng t\u1EDBi ${Math.round(o.similarity * 100)}% v\u1EDBi C\xE2u ${o.matchedOfficialQNum} c\u1EE7a \u0110\u1EC1 ch\xEDnh th\u1EE9c ("${o.officialPreview}...")`
      ).join("\n");
      repairSections.push(
        `**2. VI PH\u1EA0M CH\u1ED0NG TR\xD9NG L\u1EB6P \u0110\u1EC0 D\u1EF0 PH\xD2NG (HI\u1EC6N M\u1EDAI KH\xC1C ${distinctCheck.distinctPercent}%, Y\xCAU C\u1EA6U B\u1EAET BU\u1ED8C >= 70% V\xC0 100% C\xC2U T\u1EF0 LU\u1EACN KH\xC1C HO\xC0N TO\xC0N):**
C\xE1c c\xE2u b\u1ECB ph\xE1t hi\u1EC7n gi\u1ED1ng/na n\xE1 \u0110\u1EC1 ch\xEDnh th\u1EE9c g\u1ED3m:
${overlapLines}

**M\u1EC6NH L\u1EC6NH B\u1EAET BU\u1ED8C KHI VI\u1EBET L\u1EA0I:**
- **VI\u1EBET M\u1EDAI HO\xC0N TO\xC0N 100%** t\u1EA5t c\u1EA3 c\xE1c c\xE2u b\u1ECB li\u1EC7t k\xEA \u1EDF tr\xEAn (\u0111\u1EB7c bi\u1EC7t M\u1ECCI c\xE2u T\u1EF1 lu\u1EADn b\u1ECB tr\xF9ng).
- Tuy\u1EC7t \u0111\u1ED1i KH\xD4NG gi\u1EEF l\u1EA1i ng\u1EEF c\u1EA3nh, b\xE0i to\xE1n, s\u1ED1 li\u1EC7u, t\xECnh hu\u1ED1ng, nh\xE2n v\u1EADt, \u0111o\u1EA1n m\xE3 Scratch hay c\xE2u d\u1EABn c\u0169; h\xE3y ch\u1ECDn m\u1ED9t g\xF3c ki\u1EBFn th\u1EE9c kh\xE1c / b\xE0i to\xE1n th\u1EF1c ti\u1EC5n ho\xE0n to\xE0n kh\xE1c trong c\xF9ng Y\xEAu c\u1EA7u c\u1EA7n \u0111\u1EA1t c\u1EE7a b\xE0i h\u1ECDc \u0111\xF3.
- Gi\u1EEF nguy\xEAn nh\u1EEFng c\xE2u \u0111\xE3 \u0111\u1EA1t \u0111\u1ED9 kh\xE1c bi\u1EC7t t\u1ED1t v\xE0 tr\u1EA3 v\u1EC1 TO\xC0N B\u1ED8 JSON ho\xE0n ch\u1EC9nh \u0111\u1EE7 ${totalGlobalQuestions} c\xE2u.`
      );
    }
    const repairPrompt = `${prompt}

**Y\xCAU C\u1EA6U S\u1EECA L\u1ED6I H\u1EACU KI\u1EC2M L\u1EA6N ${attempt + 1} (B\u1EAET BU\u1ED8C KH\u1EAEC PH\u1EE4C TRI\u1EC6T \u0110\u1EC2):**
${repairSections.join("\n\n")}`;
    try {
      const retryContents = typeof contents === "string" ? repairPrompt : {
        ...contents,
        parts: [
          ...(contents.parts || []).slice(0, -1),
          { text: repairPrompt }
        ]
      };
      const retryRun = await generateContentWithFallback(
        aiModeOrModel,
        "exam",
        retryContents,
        requestConfig
      );
      const retryParsed = sanitizeAndParseJson(
        retryRun.response.text || "",
        null
      );
      if (retryParsed) {
        const retryValidation = validateStructuredExamJson(
          retryParsed,
          blueprint
        );
        const retryDistinct = isBackupMode ? validateBackupExamDistinctness(
          retryParsed,
          blueprint,
          backupContext.officialExamHtml
        ) : null;
        if (scoreCandidate(retryParsed, retryValidation, retryDistinct) > scoreCandidate(parsed, validation, distinctCheck)) {
          parsed = retryParsed;
          validation = retryValidation;
          distinctCheck = retryDistinct;
          finalMeta = {
            modelUsed: retryRun.modelUsed,
            modelDisplayName: retryRun.modelDisplayName,
            thinkingLevel: retryRun.thinkingLevel,
            thinkingLabel: retryRun.thinkingLabel,
            modeLabel: retryRun.modeLabel
          };
        }
      }
    } catch {
      break;
    }
  }
  if (!parsed) {
    throw new Error(
      "AI kh\xF4ng tr\u1EA3 v\u1EC1 d\u1EEF li\u1EC7u \u0111\u1EC1 thi \u0111\xFAng c\u1EA5u tr\xFAc JSON. Vui l\xF2ng th\u1EED t\u1EA1o l\u1EA1i \u0111\u1EC1 thi."
    );
  }
  const renderedHtml = renderExamFromJson(parsed, blueprint, effectiveData);
  let updatedSpecsHtml;
  if (isBackupMode && Array.isArray(parsed.updatedSpecDescriptions) && parsed.updatedSpecDescriptions.length > 0) {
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
    ...updatedSpecsHtml ? { updatedSpecsHtml } : {},
    ...finalMeta
  };
}
async function serverGenerateBackupExam(specsContent, officialExamHtml, data, aiModeOrModel) {
  const backupExamCode = !data.examCode || data.examCode.trim() === "101" ? "201" : data.examCode;
  return serverGenerateStep3Exam(
    specsContent,
    {
      ...data,
      examCode: backupExamCode
    },
    aiModeOrModel,
    { officialExamHtml }
  );
}

// server/apiApp.ts
var MAX_FILES_PER_REQUEST = 20;
function formatApiError(err, fallbackMessage) {
  const rawMessage = typeof err?.message === "string" ? err.message : "";
  const status = typeof err?.status === "number" ? err.status : typeof err?.statusCode === "number" ? err.statusCode : 500;
  if (status === 504 || status === 408 || err?.name === "AbortError" || rawMessage.toLowerCase().includes("timed out")) {
    return {
      status: 504,
      message: "M\xE1y ch\u1EE7 AI x\u1EED l\xFD qu\xE1 th\u1EDDi gian (\u0111\xE3 t\u1EF1 \u0111\u1ED9ng chuy\u1EC3n m\xF4 h\xECnh d\u1EF1 ph\xF2ng). Vui l\xF2ng th\u1EED l\u1EA1i ho\u1EB7c ch\u1ECDn ch\u1EBF \u0111\u1ED9 'Ti\u1EBFt ki\u1EC7m & Nhanh (\u01AFu ti\xEAn Flash)'."
    };
  }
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
async function handleGetModels(req, res) {
  if (req.method && req.method !== "GET") {
    return res.status(405).json({ error: "Method Not Allowed" });
  }
  try {
    const force = req.query?.refresh === "1";
    const catalog = await getValidModels(force);
    return res.status(200).json(catalog);
  } catch (err) {
    console.error("Error in /api/gemini/models:", err);
    const { status, message } = formatApiError(
      err,
      "Kh\xF4ng th\u1EC3 l\u1EA5y danh s\xE1ch model AI kh\u1EA3 d\u1EE5ng."
    );
    return res.status(status).json({ error: message });
  }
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
    const result = await serverConvertMatrixFileToHtml(file);
    return res.status(200).json(result);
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
    const result = await serverBatchExtractQuestions(files);
    return res.status(200).json(result);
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
    const result = await serverGenerateStep1Matrix(
      data,
      selectedLessonIds,
      aiMode
    );
    return res.status(200).json(result);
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
    const result = await serverGenerateStep2Specs(
      matrixContent,
      data,
      selectedLessonIds,
      aiMode
    );
    return res.status(200).json(result);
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
    const result = await serverGenerateStep3Exam(
      specsContent,
      data,
      aiMode || modelName
    );
    return res.status(200).json(result);
  } catch (err) {
    console.error("Error in /api/gemini/exam:", err);
    const { status, message } = formatApiError(err, "L\u1ED7i API Gemini.");
    return res.status(status).json({ error: message });
  }
}
async function handleGenerateBackupExam(req, res) {
  if (req.method && req.method !== "POST") {
    return res.status(405).json({ error: "Method Not Allowed" });
  }
  try {
    const { specsContent, officialExamHtml, data, aiMode, modelName } = req.body || {};
    if (typeof specsContent !== "string" || typeof officialExamHtml !== "string" || !officialExamHtml.trim() || !data || typeof data !== "object" || !data.questionConfig) {
      return res.status(400).json({
        error: "D\u1EEF li\u1EC7u \u0111\u1EA7u v\xE0o \u0111\u1EC3 t\u1EA1o \u0110\u1EC1 d\u1EF1 ph\xF2ng kh\xF4ng h\u1EE3p l\u1EC7 (thi\u1EBFu B\u1EA3ng \u0111\u1EB7c t\u1EA3 ho\u1EB7c \u0110\u1EC1 ch\xEDnh th\u1EE9c)."
      });
    }
    const result = await serverGenerateBackupExam(
      specsContent,
      officialExamHtml,
      data,
      aiMode || modelName
    );
    return res.status(200).json(result);
  } catch (err) {
    console.error("Error in /api/gemini/backup-exam:", err);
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
  handleGenerateBackupExam,
  handleGenerateExam,
  handleGenerateMatrix,
  handleGenerateSpecs,
  handleGetModels,
  handleHealth,
  registerApiRoutes
};
