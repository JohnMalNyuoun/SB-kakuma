import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/transactions/**/*.test.ts"],
    fileParallelism: false,
    maxWorkers: 1,
    testTimeout: 30_000,
    hookTimeout: 300_000
  }
});
