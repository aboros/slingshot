import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

const alias = { "@": fileURLToPath(new URL("./src", import.meta.url)) };

export default defineConfig({
  test: {
    projects: [
      {
        resolve: { alias },
        test: {
          name: "unit",
          include: [
            "src/**/*.test.ts",
            "src/**/*.test.tsx",
            "scripts/**/*.test.ts",
            "tests/golden/**/*.test.ts",
          ],
          environment: "node",
        },
      },
      {
        // Runs against the local Supabase stack (`supabase start`).
        resolve: { alias },
        test: {
          name: "rls",
          include: ["tests/rls/**/*.test.ts"],
          environment: "node",
          testTimeout: 20000,
          // The import test floods Realtime; run files one at a time.
          fileParallelism: false,
        },
      },
    ],
  },
});
