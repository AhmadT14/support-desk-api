import type { Sentiment } from "../domain/enums.js";
import { keywordPattern } from "./normalize.js";

const NEGATIVE = keywordPattern([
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
  "غاضبة",
  "زعلان",
  "زعلانة",
  "مستاء",
  "مستاءة",
  "محبط",
  "محبطة",
  "سيئ",
  "سيء",
  "سيئة",
  "أسوأ",
  "غير مقبول",
  "مهزلة",
  "تعبت",
  "زفت"
]);

const EXCLAMATION = /!/g;
const MIN_EXCLAMATIONS = 3;

export function findSentiment(normalizedText: string): Sentiment {
  const exclamations = normalizedText.match(EXCLAMATION)?.length ?? 0;
  if (exclamations >= MIN_EXCLAMATIONS || NEGATIVE.test(normalizedText)) {
    return "negative";
  }
  return "neutral";
}
