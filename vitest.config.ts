import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Some tests search every place, which takes longer on a busy or a small computer.
    testTimeout: 60_000,
    exclude: [...configDefaults.exclude, "admin/**", "e2e/**"],
  },
});
