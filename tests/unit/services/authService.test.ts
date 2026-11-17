import { beforeEach, describe, expect, it, vi } from "vitest";
import { verifyToken } from "../../../src/api/auth/jwt.js";
import { hashPassword } from "../../../src/api/auth/password.js";
import type { User } from "../../../src/db/entities/User.js";
import { findUserByEmail } from "../../../src/db/repositories/userRepository.js";
import { UnauthorizedError } from "../../../src/errors/appErrors.js";
import { logIn } from "../../../src/services/authService.js";

const jwtConfig = vi.hoisted(() => ({
  secret: "unit-test-secret-that-is-at-least-32-characters",
  expiresIn: "1h"
}));

vi.mock("../../../src/db/repositories/userRepository.js", () => ({
  findUserByEmail: vi.fn()
}));
vi.mock("../../../src/api/auth/jwtConfig.js", () => ({ jwtConfig }));

const PASSWORD = "Password123!";
const INVALID_LOGIN_MESSAGE = "Invalid email or password";

async function buildUser(overrides: Partial<User> = {}): Promise<User> {
  return {
    id: 7,
    email: "agent@example.com",
    discordUserId: null,
    passwordHash: await hashPassword(PASSWORD),
    role: "agent",
    maxOpenTickets: 5,
    lastAssignedAt: null,
    createdAt: new Date("2026-01-01T00:00:00Z"),
    ...overrides
  };
}

describe("logIn", () => {
  beforeEach(() => {
    vi.mocked(findUserByEmail).mockReset();
  });

  it("returns a token for the user when the password matches", async () => {
    vi.mocked(findUserByEmail).mockResolvedValue(await buildUser());

    const token = await logIn({
      email: "agent@example.com",
      password: PASSWORD
    });

    expect(findUserByEmail).toHaveBeenCalledWith("agent@example.com");
    expect(verifyToken(token, jwtConfig)).toEqual({ id: 7, role: "agent" });
  });

  it("rejects an email that has no user", async () => {
    vi.mocked(findUserByEmail).mockResolvedValue(null);

    const attempt = logIn({ email: "nobody@example.com", password: PASSWORD });

    await expect(attempt).rejects.toThrow(UnauthorizedError);
    await expect(attempt).rejects.toThrow(INVALID_LOGIN_MESSAGE);
  });

  it("rejects a user that has no password, like a Discord customer", async () => {
    vi.mocked(findUserByEmail).mockResolvedValue(
      await buildUser({ role: "customer", passwordHash: null })
    );

    const attempt = logIn({ email: "agent@example.com", password: PASSWORD });

    await expect(attempt).rejects.toThrow(UnauthorizedError);
    await expect(attempt).rejects.toThrow(INVALID_LOGIN_MESSAGE);
  });

  it("rejects a wrong password with the same message as an unknown email", async () => {
    vi.mocked(findUserByEmail).mockResolvedValue(await buildUser());

    const attempt = logIn({
      email: "agent@example.com",
      password: "WrongPassword1!"
    });

    await expect(attempt).rejects.toThrow(UnauthorizedError);
    await expect(attempt).rejects.toThrow(INVALID_LOGIN_MESSAGE);
  });
});
