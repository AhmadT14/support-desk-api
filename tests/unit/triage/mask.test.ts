import { describe, expect, it } from "vitest";
import { maskPersonalData } from "../../../src/triage/mask.js";

describe("maskPersonalData", () => {
  it.each([
    ["Contact ali.k+x@mail.co.uk now", "Contact [EMAIL] now"],
    ["بريدي ahmad@test.com شكرا", "بريدي [EMAIL] شكرا"],
    ["mail josé@example.com", "mail [EMAIL]"],
    ["mail user@münchen.de", "mail [EMAIL]"],
    ["بريدي أحمد@مثال.كوم", "بريدي [EMAIL]"]
  ])("masks the email in %j", (input, expected) => {
    expect(maskPersonalData(input)).toBe(expected);
  });

  it.each([
    ["card 4111111111111111 ok", "card [CARD] ok"],
    ["card 4111 1111 1111 1111 ok", "card [CARD] ok"],
    ["card 4111-1111-1111-1111 ok", "card [CARD] ok"],
    ["13 digits 4222222222222", "13 digits [CARD]"],
    ["19 digits 4111111111111111110", "19 digits [CARD]"]
  ])("masks the card number in %j", (input, expected) => {
    expect(maskPersonalData(input)).toBe(expected);
  });

  it.each([
    ["call +970 59 123 4567", "call [PHONE]"],
    ["call (059) 123-4567", "call [PHONE]"],
    ["call 0591234567", "call [PHONE]"],
    ["رقمي ٠٥٩١٢٣٤٥٦٧", "رقمي [PHONE]"],
    ["on 2026-11-26 call 0591234567", "on 2026-11-26 call [PHONE]"],
    ["Order #12345678", "Order #[PHONE]"]
  ])("masks the phone number in %j", (input, expected) => {
    expect(maskPersonalData(input)).toBe(expected);
  });

  it.each([
    "on 2026-11-26 and 26/11/2026",
    "at 2026-11-26 10:30",
    "at 26/11/2026 10:30:15",
    "meeting at 10:30",
    "order 12345 error 500",
    "version 1.2.3",
    "nothing here",
    ""
  ])("leaves %j unchanged", (input) => {
    expect(maskPersonalData(input)).toBe(input);
  });

  it.each(["059-123-4567 056-765-4321", "+970 59 123 4567 059 765 4321"])(
    "masks two phone numbers in a row in %j with no digits left",
    (input) => {
      expect(maskPersonalData(input)).toBe("[PHONE]");
    }
  );

  it.each(["4111111111111112", "4111 1111 1111 1112"])(
    "does not treat %j as a card because it fails the Luhn check, but still masks it",
    (input) => {
      const masked = maskPersonalData(input);

      expect(masked).not.toContain("[CARD]");
      expect(masked).not.toMatch(/\d/);
    }
  );

  it("does not treat a 20-digit number as a card, but still masks it", () => {
    const masked = maskPersonalData("ref 41111111111111111111");

    expect(masked).not.toContain("[CARD]");
    expect(masked).not.toMatch(/\d/);
  });

  it("masks several kinds of personal data in one text", () => {
    expect(
      maskPersonalData("mail a@b.co, phone 0591234567, card 4111111111111111")
    ).toBe("mail [EMAIL], phone [PHONE], card [CARD]");
  });
});
