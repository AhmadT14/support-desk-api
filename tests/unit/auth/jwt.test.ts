import jwt from "jsonwebtoken";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  signToken,
  verifyToken,
  type JwtConfig
} from "../../../src/api/auth/jwt.js";
import { UnauthorizedError } from "../../../src/errors/appErrors.js";

const config: JwtConfig = {
  secret: "unit-test-secret-that-is-at-least-32-characters",
  expiresIn: "1h"
};
const INVALID_TOKEN_MESSAGE = "Invalid or expired token";

function expectInvalid(token: string): void {
  expect(() => verifyToken(token, config)).toThrow(UnauthorizedError);
  expect(() => verifyToken(token, config)).toThrow(INVALID_TOKEN_MESSAGE);
}

describe("signToken and verifyToken", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("gives back the user the token was signed for", () => {
    const token = signToken({ id: 7, role: "agent" }, config);

    expect(verifyToken(token, config)).toEqual({ id: 7, role: "agent" });
  });

  it("rejects a token signed with another secret", () => {
    const token = signToken(
      { id: 7, role: "agent" },
      { ...config, secret: "another-secret-that-is-at-least-32-characters" }
    );

    expectInvalid(token);
  });

  it("rejects a token after it expires", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T10:00:00Z"));
    const token = signToken({ id: 7, role: "agent" }, config);

    vi.setSystemTime(new Date("2026-01-01T11:00:01Z"));

    expectInvalid(token);
  });

  it("rejects text that isn't a token", () => {
    expectInvalid("not-a-token");
  });

  it("rejects a token with a role that doesn't exist", () => {
    const token = jwt.sign({ role: "owner" }, config.secret, { subject: "7" });

    expectInvalid(token);
  });

  it("rejects a token whose subject isn't a user id", () => {
    const token = jwt.sign({ role: "agent" }, config.secret, {
      subject: "abc"
    });

    expectInvalid(token);
  });

  it("rejects an unsigned token", () => {
    const token = jwt.sign({ role: "admin" }, "", {
      algorithm: "none",
      subject: "7"
    });

    expectInvalid(token);
  });
});
