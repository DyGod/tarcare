import comments from "@eslint-community/eslint-plugin-eslint-comments";
import js from "@eslint/js";
import astro from "eslint-plugin-astro";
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

const noDocComments = {
  meta: {
    type: "suggestion",
    schema: [],
    messages: { doc: "Say why in a // comment, or cut it." },
  },
  create(context) {
    return {
      Program() {
        for (const comment of context.sourceCode.getAllComments())
          if (comment.type === "Block" && comment.value.startsWith("*"))
            context.report({ loc: comment.loc, messageId: "doc" });
      },
    };
  },
};

// Which folders a folder may not import from. docs/coding-standards.md has the table.
const keepOut = (files, ...group) => ({
  files,
  rules: { "no-restricted-imports": ["error", { patterns: [{ group }] }] },
});

const folders = (...names) => names.map((name) => `**/${name}/**`);

export default defineConfig(
  {
    ignores: [
      "admin/",
      ".venv/",
      ".cache/",
      "dist/",
      ".astro/",
      ".wrangler/",
      "worker-configuration.d.ts",
    ],
  },
  js.configs.recommended,
  astro.configs["jsx-a11y-strict"],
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
      tarcare: {
        rules: { "no-doc-comments": noDocComments, "todo-names-an-issue": todoNamesAnIssue },
      },
    },
    linterOptions: { reportUnusedDisableDirectives: "error" },
    rules: {
      eqeqeq: "error",
      "no-console": ["error", { allow: ["info", "warn", "error"] }],
      "eslint-comments/require-description": "error",
      "eslint-comments/no-unlimited-disable": "error",
      "eslint-comments/no-restricted-disable": ["error", "tarcare/no-doc-comments"],
      "tarcare/no-doc-comments": "error",
      "tarcare/todo-names-an-issue": "error",
    },
  },
  keepOut(["src/rules/**"], "../*"),
  keepOut(["src/offline/**"], "../*"),
  keepOut(
    ["src/data/**"],
    ...folders("pages", "components", "browser", "styles", "worker", "tools", "e2e"),
  ),
  {
    files: ["src/data/**"],
    ignores: ["src/data/this-site.ts"],
    rules: {
      "no-restricted-properties": [
        "error",
        { object: "process", property: "env", message: "Only this-site.ts reads the settings." },
      ],
    },
  },
  keepOut(["src/pages/**"], ...folders("worker", "tools", "e2e")),
  keepOut(["src/components/**"], ...folders("pages", "browser", "data", "worker", "tools", "e2e")),
  keepOut(["src/browser/**"], ...folders("pages", "components", "data", "worker", "tools", "e2e")),
  keepOut(
    ["worker/**"],
    ...folders("pages", "components", "browser", "data", "styles", "tools", "e2e"),
  ),
  keepOut(["tools/**"], ...folders("pages", "components", "browser", "styles", "worker", "e2e")),
  keepOut(["e2e/**"], "../*"),
  // These run in a terminal, so printing is how they answer.
  { files: ["tools/**"], rules: { "no-console": "off" } },
);
