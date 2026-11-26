import type { Sentiment } from "../domain/enums.js";
import { keywordPattern } from "./normalize.js";

const SENTIMENT_KEYWORDS: [Sentiment, string[]][] = [
  [
    "negative",
    [
      "angry",
      "terrible",
      "awful",
      "worst",
      "horrible",
      "unacceptable",
      "frustrated",
      "frustrating",
      "disappointed",
      "ridiculous",
      "not happy",
      "fed up",
      "غاضب",
      "زعلان",
      "مستاء",
      "محبط",
      "سيئ",
      "سيء",
      "أسوأ",
      "غير مقبول",
      "مهزلة",
      "تعبت"
    ]
  ],
  [
    "positive",
    [
      "thank",
      "great",
      "love",
      "appreciate",
      "awesome",
      "excellent",
      "شكرا",
      "مشكور",
      "ممتاز",
      "رائع",
      "يعطيكم العافية"
    ]
  ]
];

const SENTIMENT_RULES = SENTIMENT_KEYWORDS.map(([sentiment, keywords]) => ({
  sentiment,
  pattern: keywordPattern(keywords)
}));

export function findSentiment(normalizedText: string): Sentiment {
  const match = SENTIMENT_RULES.find(({ pattern }) =>
    pattern.test(normalizedText)
  );
  return match?.sentiment ?? "neutral";
}
