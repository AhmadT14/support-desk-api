const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";
const PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
const EASTERN_DIGIT = /[٠-٩۰-۹]/g;

const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu;
const CARD = /(?<!\d[ -]?)(?:\d[ -]?){12,18}\d(?![ -]?\d)/g;
const PHONE_CANDIDATE = /\+?\(?\d[\d\s().:/-]*\d/g;
const DATE =
  /^(?:\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4})(?:\s+\d{1,2}:\d{2}(?::\d{2})?)?$/;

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

function passesLuhn(candidate: string): boolean {
  const digits = candidate.replace(/\D/g, "");
  let sum = 0;
  for (let i = 0; i < digits.length; i += 1) {
    let digit = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) {
      digit *= 2;
      if (digit > 9) {
        digit -= 9;
      }
    }
    sum += digit;
  }
  return sum % 10 === 0;
}

function maskCard(candidate: string): string {
  return passesLuhn(candidate) ? "[CARD]" : candidate;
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
    .replace(CARD, maskCard)
    .replace(PHONE_CANDIDATE, maskPhone);
}
