import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "path";

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: "api-server",
          include: ["artifacts/api-server/**/*.test.ts", "lib/**/*.test.ts"],
          environment: "node",
          setupFiles: ["./artifacts/api-server/vitest.setup.ts"],
        },
      },
      {
        plugins: [react()],
        resolve: {
          alias: {
            "@": path.resolve(__dirname, "artifacts/lyric-assistant/src"),
          },
        },
        test: {
          name: "lyric-assistant",
          include: [
            "artifacts/lyric-assistant/**/*.test.tsx",
            "artifacts/lyric-assistant/**/*.test.ts",
          ],
          environment: "jsdom",
          globals: true,
          setupFiles: ["./artifacts/lyric-assistant/src/test/setup.ts"],
        },
      },
      {
        test: {
          name: "scripts",
          include: ["scripts/**/*.test.mjs"],
          environment: "node",
          testTimeout: 15000,
        },
      },
      {
        test: {
          name: "tools",
          include: ["tools/**/*.test.mjs"],
          environment: "node",
        },
      },
    ],
  },
});
