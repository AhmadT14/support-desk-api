import { describe, expect, it } from "vitest";
import {
  hashPassword,
  verifyPassword
} from "../../../src/auth/password.js";

const PASSWORD = "Password123!";

describe("hashPassword", () => {
  it("stores a salt and a key, not the password itself", async () => {
    const hash = await hashPassword(PASSWORD);

    expect(hash).toMatch(/^[0-9a-f]{32}:[0-9a-f]{128}$/);
    expect(hash).not.toContain(PASSWORD);
  });

  it("gives a different hash each time for the same password", async () => {
    const first = await hashPassword(PASSWORD);
    const second = await hashPassword(PASSWORD);

    expect(first).not.toBe(second);
  });
});

describe("verifyPassword", () => {
  it("accepts the password the hash was made from", async () => {
    const hash = await hashPassword(PASSWORD);

    await expect(verifyPassword(PASSWORD, hash)).resolves.toBe(true);
  });

  it("rejects a different password", async () => {
    const hash = await hashPassword(PASSWORD);

    await expect(verifyPassword("WrongPassword1!", hash)).resolves.toBe(false);
  });

  it.each(["", "no-separator", ":abcd", "abcd:"])(
    "rejects the malformed hash %j",
    async (hash) => {
      await expect(verifyPassword(PASSWORD, hash)).resolves.toBe(false);
    }
  );

  it("rejects a hash whose key has the wrong length", async () => {
    const [salt = ""] = (await hashPassword(PASSWORD)).split(":");

    await expect(verifyPassword(PASSWORD, `${salt}:abcd`)).resolves.toBe(false);
  });
});
