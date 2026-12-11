import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Two altitudes, one command: `test` runs both projects; `--project integration`
// narrows to the RLS/database seam.
export default defineConfig({
  resolve: {
    // `server-only` throws unless resolved with the react-server condition;
    // Vitest has no such condition, so point it at the package's empty module.
    alias: {
      "server-only": fileURLToPath(
        new URL("./node_modules/server-only/empty.js", import.meta.url),
      ),
    },
  },
  test: {
    projects: [
      {
        test: {
          name: "unit",
          include: [
            "features/**/*.test.ts",
            "lib/**/*.test.ts",
            "!features/**/*.integration.test.ts",
            "!lib/**/*.integration.test.ts",
          ],
        },
      },
      {
        test: {
          name: "integration",
          include: [
            "features/**/*.integration.test.ts",
            "lib/**/*.integration.test.ts",
          ],
          fileParallelism: false,
          testTimeout: 30000,
          hookTimeout: 30000,
        },
      },
    ],
  },
});
