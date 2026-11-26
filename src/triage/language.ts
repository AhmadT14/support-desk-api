import type { Language } from "../domain/enums.js";

const ARABIC_LETTER = /[\u0600-\u06FF]/g;
const LATIN_LETTER = /[a-z]/gi;

function countMatches(text: string, pattern: RegExp): number {
  return text.match(pattern)?.length ?? 0;
}

export function detectLanguage(text: string): Language {
  const arabic = countMatches(text, ARABIC_LETTER);
  const latin = countMatches(text, LATIN_LETTER);
  return arabic > latin ? "ar" : "en";
}
