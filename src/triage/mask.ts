const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";
const PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
const EASTERN_DIGIT = /[٠-٩۰-۹]/g;

const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const CARD = /(?<!\d)(?:\d[ -]?){12,18}\d(?!\d)/g;
const PHONE_CANDIDATE = /\+?\(?\d[\d\s().-]*\d/g;
const DATE =
  /^(?:\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4})$/;

const MIN_PHONE_DIGITS = 7;

function toWesternDigits(text: string): string {
  return text.replace(EASTERN_DIGIT, (digit) => {
    const arabic = ARABIC_DIGITS.indexOf(digit);
    return String(arabic >= 0 ? arabic : PERSIAN_DIGITS.indexOf(digit));
  });
}

function countDigits(text: string): number {
  return text.replace(/\D/g, "").length;
}

function maskPhone(candidate: string): string {
  if (DATE.test(candidate) || countDigits(candidate) < MIN_PHONE_DIGITS) {
    return candidate;
  }
  return "[PHONE]";
}

export function maskPersonalData(text: string): string {
  return toWesternDigits(text)
    .replace(EMAIL, "[EMAIL]")
    .replace(CARD, "[CARD]")
    .replace(PHONE_CANDIDATE, maskPhone);
}
