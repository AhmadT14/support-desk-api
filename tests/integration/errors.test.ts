import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../../src/createApp.js";

const app = createApp();

function postLogin(rawBody: string) {
  return request(app)
    .post("/auth/login")
    .set("Content-Type", "application/json")
    .send(rawBody);
}

describe("request body errors", () => {
  it("answers invalid JSON with VALIDATION_ERROR and no parser message", async () => {
    const response = await postLogin('{"email":');

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      error: {
        code: "VALIDATION_ERROR",
        message: "Request body is not valid JSON",
        details: {}
      }
    });
  });

  it("answers a body over the limit with PAYLOAD_TOO_LARGE", async () => {
    const tooLarge = JSON.stringify({ padding: "x".repeat(200 * 1024) });

    const response = await postLogin(tooLarge);

    expect(response.status).toBe(413);
    expect(response.body).toEqual({
      error: {
        code: "PAYLOAD_TOO_LARGE",
        message: "Request body is too large",
        details: {}
      }
    });
  });

  it("answers a Discord body over the limit with PAYLOAD_TOO_LARGE", async () => {
    const tooLarge = JSON.stringify({ padding: "x".repeat(200 * 1024) });

    const response = await request(app)
      .post("/discord/interactions")
      .set("Content-Type", "application/json")
      .send(tooLarge);

    expect(response.status).toBe(413);
    expect(response.body).toMatchObject({
      error: { code: "PAYLOAD_TOO_LARGE" }
    });
  });
});
