import type { Priority } from "../domain/enums.js";
import { QUESTION_OR_REQUEST, REPORTS_A_PROBLEM } from "./categoryRules.js";
import { keywordPattern, phrasePattern } from "./normalize.js";

const CANT = [
  "can'?t",
  "cannot",
  "can not",
  "unable to",
  "not able to",
  "لا يمكنني",
  "لا أستطيع",
  "مش قادر",
  "ما بقدر"
];
const LOG_IN = ["log ?in", "sign ?in", "تسجيل", "أسجل", "أدخل", "الدخول"];

const PRIORITY_RULES: [Priority, RegExp[]][] = [
  [
    "urgent",
    [
      keywordPattern([
        "charged twice",
        "charged two times",
        "charged me twice",
        "double charge",
        "double charged",
        "double-charged",
        "paid twice",
        "data loss",
        "lost my data",
        "lost all my",
        "data is gone",
        "deleted my data",
        "hacked",
        "security issue",
        "security breach",
        "someone else logged in",
        "can't use the app",
        "can't use the product",
        "can't use the application",
        "cannot use the application",
        "cannot use the app",
        "cannot use the product",
        "nothing works",
        "completely down",
        "دفعت مرتين",
        "فقدت بياناتي",
        "ضاعت بياناتي",
        "حذفت بياناتي",
        "اختراق",
        "مخترق",
        "تم اختراق",
        "لا أستطيع استخدام التطبيق",
        "لا شيء يعمل",
        "متوقف تماما"
      ]),
      phrasePattern(["خصم", "انخصم", "سحب"], ["مرتين"])
    ]
  ],
  [
    "high",
    [
      keywordPattern([
        "locked out",
        "account locked",
        "no workaround",
        "لا أستطيع الدخول",
        "حسابي مقفل",
        "حسابي انقفل",
        "انقفل حسابي",
        "لا يوجد حل بديل"
      ]),
      phrasePattern(CANT, LOG_IN),
      phrasePattern(["account"], ["locked"])
    ]
  ]
];

export function findPriority(normalizedText: string): Priority {
  const match = PRIORITY_RULES.find(([, patterns]) =>
    patterns.some((pattern) => pattern.test(normalizedText))
  );
  if (match) {
    return match[0];
  }
  if (REPORTS_A_PROBLEM.test(normalizedText)) {
    return "normal";
  }
  return QUESTION_OR_REQUEST.test(normalizedText) ? "low" : "normal";
}
