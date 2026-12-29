import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// The soak imports the Lab receipt. Resolve its Vite-only shared alias to
// the same workspace contract the bus uses, without adding a Lab dependency.
export default defineConfig({
  test: {
    environment: "node",
    include: ["test/**/*.test.ts", "../../examples/**/*.test.ts"],
  },
  resolve: { alias: { "@r2-t3/shared": fileURLToPath(new URL("../shared/src/index.ts", import.meta.url)) } },
});
