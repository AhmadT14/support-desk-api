import type { Category, Priority } from "../domain/enums.js";
import { keywordPattern } from "./normalize.js";

const PRIORITY_KEYWORDS: [Priority, string[]][] = [
  [
    "urgent",
    [
      "charged twice",
      "charged two times",
      "charged me twice",
      "double charge",
      "double charged",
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
      "cannot use the app",
      "cannot use the product",
      "nothing works",
      "completely down",
      "خصم مرتين",
      "انخصم مرتين",
      "دفعت مرتين",
      "سحب المبلغ مرتين",
      "فقدت بياناتي",
      "ضاعت بياناتي",
      "حذفت بياناتي",
      "اختراق",
      "مخترق",
      "تم اختراق",
      "لا أستطيع استخدام التطبيق",
      "لا شيء يعمل",
      "متوقف تماما"
    ]
  ],
  [
    "high",
    [
      "can't log in",
      "can't login",
      "cannot log in",
      "cannot login",
      "unable to log in",
      "can't sign in",
      "cannot sign in",
      "locked out",
      "no workaround",
      "لا أستطيع تسجيل الدخول",
      "لا أستطيع الدخول",
      "ما بقدر أدخل",
      "مش قادر أدخل",
      "حسابي مقفل",
      "لا يوجد حل بديل"
    ]
  ]
];

const PRIORITY_RULES = PRIORITY_KEYWORDS.map(([priority, keywords]) => ({
  priority,
  pattern: keywordPattern(keywords)
}));

const LOW_CATEGORIES: readonly Category[] = ["how_to", "feature_request"];

export function findPriority(
  normalizedText: string,
  category: Category
): Priority {
  const match = PRIORITY_RULES.find(({ pattern }) =>
    pattern.test(normalizedText)
  );
  if (match) {
    return match.priority;
  }
  return LOW_CATEGORIES.includes(category) ? "low" : "normal";
}
