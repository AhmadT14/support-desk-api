import type { Language } from "../domain/enums.js";
import { maskPersonalData } from "./mask.js";

const ARABIC_LETTER = /[\u0600-\u06FF]/g;
const LATIN_LETTER = /[a-z]/gi;
const PLACEHOLDER = /\[(?:EMAIL|PHONE|CARD)\]/g;
const URL = /\b(?:https?:\/\/|www\.)\S+/gi;

function countMatches(text: string, pattern: RegExp): number {
  return text.match(pattern)?.length ?? 0;
}

export function detectLanguage(text: string): Language {
  const clean = maskPersonalData(text)
    .replace(PLACEHOLDER, " ")
    .replace(URL, " ");
  const arabic = countMatches(clean, ARABIC_LETTER);
  const latin = countMatches(clean, LATIN_LETTER);
  return arabic > latin ? "ar" : "en";
}
