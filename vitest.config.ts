import dotenv from "dotenv";
import { defineConfig } from "vitest/config";

dotenv.config({ quiet: true });

const devUrl =
  process.env.DATABASE_URL ??
  "postgresql://username:pass@localhost:5432/contracts";
const testDbUrl = process.env.TEST_DATABASE_URL ?? `${devUrl}_test`;

export default defineConfig({
  test: {
    globals: true,
    env: {
      DATABASE_URL: testDbUrl,
      JWT_SECRET: "test-secret-that-is-at-least-32-characters",
      PORT: "3000",
      TZ: "UTC"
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
