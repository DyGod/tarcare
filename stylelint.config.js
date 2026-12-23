/** Colours and text sizes come only from tokens.css. */
export default {
  rules: {
    "block-no-empty": true,
    "color-named": "never",
    "color-no-hex": true,
    "color-no-invalid-hex": true,
    "custom-property-no-missing-var-function": true,
    "declaration-block-no-duplicate-properties": true,
    "declaration-property-value-allowed-list": { "font-size": ["/^var\\(--text-/", "inherit"] },
    "function-disallowed-list": ["rgb", "rgba", "hsl", "hsla", "oklch", "color-mix"],
    "no-duplicate-selectors": true,
    "property-no-unknown": true,
    "unit-no-unknown": true,
  },
  overrides: [{ files: ["src/styles/tokens.css"], rules: { "color-no-hex": null } }],
};
