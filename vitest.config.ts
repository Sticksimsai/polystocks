import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["packages/**/test/**/*.test.ts", "services/**/test/**/*.test.ts"],
    environment: "node",
    // Integration suites share one test database; run files one at a time.
    fileParallelism: false,
  },
});
