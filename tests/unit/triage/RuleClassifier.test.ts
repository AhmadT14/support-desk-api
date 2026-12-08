import { describe, expect, it } from "vitest";
import { RuleClassifier } from "../../../src/triage/RuleClassifier.js";

const classifier = new RuleClassifier();

function classify(body: string) {
  return classifier.classify({
    ticketId: "11111111-1111-1111-1111-111111111111",
    subject: "",
    body
  });
}

describe("RuleClassifier: priority", () => {
  it.each([
    ["I was charged twice this month", "urgent"],
    ["I was double-charged", "urgent"],
    ["تم خصم المبلغ مرتين من بطاقتي", "urgent"],
    ["I lost my data after the update", "urgent"],
    ["I cant log in", "high"],
    ["I can’t log in", "high"],
    ["unable to sign in", "high"],
    ["I can't seem to log in", "high"],
    ["لا يمكنني تسجيل الدخول", "high"],
    ["مش قادر أسجل دخول", "high"],
    ["My account got locked", "high"],
    ["حسابي مقفل", "high"],
    ["How do I reset my password?", "low"],
    ["كيف أغير كلمة المرور؟", "low"],
    ["Please add login with Google", "low"],
    ["أين أجد الفاتورة", "low"],
    ["The export feature is not working", "normal"],
    ["I can't find the settings page", "normal"],
    ["My invoice has the wrong address", "normal"],
    ["The app crashes when I pay, how can I finish my order?", "normal"],
    ["التطبيق لا يعمل، كيف بدي أشتغل؟", "normal"],
    ["Payment page shows an error. How do I pay now?", "normal"],
    ["How do I update my payment method?", "low"]
  ])("%j -> %s", async (body, priority) => {
    expect((await classify(body)).priority).toBe(priority);
  });
});

describe("RuleClassifier: category", () => {
  it.each([
    ["فاتورة", "billing"],
    ["أين أجد الفاتورة", "billing"],
    ["خطأ في الدفع", "billing"],
    ["كلمة المرور", "account_access"],
    ["مـــيزة جديدة", "feature_request"],
    ["فَاتُورَة", "billing"],
    ["LOGIN failed", "account_access"],
    ["How do I change my avatar?", "how_to"],
    ["hello", "other"],
    ["والفاتورة غلط", "billing"],
    ["اشتراكي انتهى", "billing"],
    ["I want my refunds", "billing"],
    ["The upload failed", "bug"]
  ])("%j -> %s", async (body, category) => {
    expect((await classify(body)).category).toBe(category);
  });

  it.each([
    ["خدمة مميزة", "feature_request"],
    ["عطلة سعيدة", "bug"],
    ["عناوين الشحن", "how_to"],
    ["my charger broke", "billing"]
  ])(
    "%j is not %s, because the keyword is inside another word",
    async (body, category) => {
      expect((await classify(body)).category).not.toBe(category);
    }
  );
});

describe("RuleClassifier: language", () => {
  it.each([
    ["مرحبا، ايميلي ahmad.tayeh.support@example.com", "ar"],
    ["لا يعمل a@b.com 0599123456", "ar"],
    [
      "مرحبا، الرابط https://support.example.com/account/settings/profile لا يفتح",
      "ar"
    ],
    ["الموقع www.example.com/help/billing لا يعمل", "ar"],
    ["My invoice is wrong", "en"],
    ["الفاتورة غلط", "ar"]
  ])("%j -> %s", async (body, language) => {
    expect((await classify(body)).language).toBe(language);
  });
});

describe("RuleClassifier: sentiment", () => {
  it.each([
    ["I am angry", "negative"],
    ["أنا غاضبة جدا", "negative"],
    ["Thanks for the help", "neutral"]
  ])("%j -> %s", async (body, sentiment) => {
    expect((await classify(body)).sentiment).toBe(sentiment);
  });
});
