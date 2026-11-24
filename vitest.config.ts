import dotenv from "dotenv";
import { defineConfig } from "vitest/config";

dotenv.config({ quiet: true });

const testDbName =
  process.env.TEST_DB_NAME ?? `${process.env.DB_NAME ?? "support_desk"}_test`;

export default defineConfig({
  test: {
    globals: true,
    env: {
      DB_NAME: testDbName,
      JWT_SECRET: "test-secret-that-is-at-least-32-characters",
      PORT: "3000",
      TZ: "UTC",
      RABBITMQ_HOST: "localhost",
      RABBITMQ_PORT: "5672",
      RABBITMQ_USERNAME: "support",
      RABBITMQ_PASSWORD: "support",
      DISCORD_APP_ID: "test-app",
      DISCORD_BOT_TOKEN: "test-token",
      DISCORD_PUBLIC_KEY: "0".repeat(64),
      DISCORD_ALERTS_WEBHOOK_URL: ""
    },
    coverage: {
      provider: "v8",
      include: ["src/services/**"],
      thresholds: { lines: 80, functions: 80, branches: 80, statements: 80 }
    },
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          include: ["tests/unit/**/*.test.ts"]
        }
      },
      {
        extends: true,
        test: {
          name: "integration",
          include: ["tests/integration/**/*.test.ts"],
          globalSetup: ["tests/integration/globalSetup.ts"],
          setupFiles: ["tests/integration/setup.ts"],
          fileParallelism: false,
          testTimeout: 20000,
          hookTimeout: 30000
        }
      }
    ]
  }
});
