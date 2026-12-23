import comments from "@eslint-community/eslint-plugin-eslint-comments";
import js from "@eslint/js";
import { defineConfig } from "eslint/config";
import tseslint from "typescript-eslint";

const todoNamesAnIssue = {
  meta: {
    type: "suggestion",
    schema: [],
    messages: { bare: "Name the issue this waits on (#123), or do it now." },
  },
  create(context) {
    return {
      Program() {
        for (const comment of context.sourceCode.getAllComments()) {
          const unfinished = /\b(todo|fixme)\b/i.test(comment.value);
          const namesAnIssue = /(?:^|[\s(])#\d+\b/.test(comment.value);
          if (unfinished && !namesAnIssue) context.report({ loc: comment.loc, messageId: "bare" });
        }
      },
    };
  },
};

export default defineConfig(
  { ignores: ["admin/", "dist/", ".astro/", ".wrangler/", "worker-configuration.d.ts"] },
  js.configs.recommended,
  {
    files: ["**/*.ts"],
    extends: [tseslint.configs.strictTypeChecked],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
      "@typescript-eslint/restrict-template-expressions": ["error", { allowNumber: true }],
      "@typescript-eslint/switch-exhaustiveness-check": "error",
    },
  },
  {
    plugins: {
      "eslint-comments": comments,
      tarcare: { rules: { "todo-names-an-issue": todoNamesAnIssue } },
    },
    linterOptions: { reportUnusedDisableDirectives: "error" },
    rules: {
      eqeqeq: "error",
      "no-console": ["error", { allow: ["info", "warn", "error"] }],
      "eslint-comments/require-description": "error",
      "eslint-comments/no-unlimited-disable": "error",
      "tarcare/todo-names-an-issue": "error",
    },
  },
  // These run in a terminal, so printing is how they answer.
  { files: ["tools/**"], rules: { "no-console": "off" } },
);
