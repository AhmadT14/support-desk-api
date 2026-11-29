const DIACRITICS = /[\u064B-\u065F\u0670]/g;
const TATWEEL = /\u0640/g;

export function normalize(text: string): string {
  return text
    .normalize("NFKC")
    .replace(DIACRITICS, "")
    .replace(TATWEEL, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/[’‘]/g, "'")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

const NOT_AFTER_LETTER = "(?<![\\p{L}\\p{N}])";
const NOT_BEFORE_LETTER = "(?![\\p{L}\\p{N}])";
const ARABIC_PREFIX = "[وف]?(?:ال|[بلك]ال?|لل)?";
const SUFFIX = "(?:s|es|ed|ing|ي|ك|نا|كم|هم|ها|ات|ين|ون)?";

function anyOf(words: string[]): string {
  return `(?:${words.map(normalize).join("|")})`;
}

export function keywordPattern(keywords: string[]): RegExp {
  return new RegExp(
    `${NOT_AFTER_LETTER}${ARABIC_PREFIX}${anyOf(keywords)}${SUFFIX}${NOT_BEFORE_LETTER}`,
    "u"
  );
}

export function phrasePattern(firsts: string[], seconds: string[]): RegExp {
  return new RegExp(
    `${NOT_AFTER_LETTER}${ARABIC_PREFIX}${anyOf(firsts)} (?:\\S+ ){0,2}${ARABIC_PREFIX}${anyOf(seconds)}${SUFFIX}${NOT_BEFORE_LETTER}`,
    "u"
  );
}
