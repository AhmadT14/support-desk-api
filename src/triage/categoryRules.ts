import type { Category } from "../domain/enums.js";
import { keywordPattern } from "./normalize.js";

const BUG_KEYWORDS = [
  "error",
  "crash",
  "broken",
  "not working",
  "bug",
  "fail",
  "exception",
  "خطأ",
  "لا يعمل",
  "عطل",
  "تعطل",
  "مش شغال"
];

export const REPORTS_A_PROBLEM = keywordPattern(BUG_KEYWORDS);

const FEATURE_REQUEST_PHRASES = [
  "please add",
  "would be nice",
  "suggestion",
  "feature request",
  "اقتراح",
  "اقترح",
  "أتمنى إضافة"
];

const HOW_TO_PHRASES = [
  "how do i",
  "how to",
  "how can i",
  "where can i",
  "كيف",
  "طريقة",
  "وين",
  "أين أجد"
];

export const QUESTION_OR_REQUEST = keywordPattern([
  ...FEATURE_REQUEST_PHRASES,
  ...HOW_TO_PHRASES
]);

const CATEGORY_KEYWORDS: [Category, string[]][] = [
  [
    "billing",
    [
      "charge",
      "charged",
      "refund",
      "invoice",
      "payment",
      "subscription",
      "billing",
      "استرجاع",
      "استرداد",
      "فاتورة",
      "دفع",
      "اشتراك",
      "خصم",
      "مبلغ"
    ]
  ],
  [
    "account_access",
    [
      "login",
      "log in",
      "sign in",
      "password",
      "locked",
      "2fa",
      "كلمة المرور",
      "كلمة السر",
      "تسجيل الدخول",
      "حسابي مقفل",
      "رمز التحقق"
    ]
  ],
  ["bug", BUG_KEYWORDS],
  ["feature_request", ["feature", "ميزة", ...FEATURE_REQUEST_PHRASES]],
  ["how_to", HOW_TO_PHRASES]
];

const CATEGORY_RULES = CATEGORY_KEYWORDS.map(([category, keywords]) => ({
  category,
  pattern: keywordPattern(keywords)
}));

export function findCategory(normalizedText: string): Category {
  const match = CATEGORY_RULES.find(({ pattern }) =>
    pattern.test(normalizedText)
  );
  return match?.category ?? "other";
}
