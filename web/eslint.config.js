import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";

// Carried-over v1 code is linted at warning level for style rules so the
// scaffold can land; real errors (and fetch use outside the API module) fail.
export default tseslint.config(
  { ignores: ["dist"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["**/*.{ts,tsx,js,jsx}"],
    languageOptions: { globals: { ...globals.browser } },
    plugins: { "react-hooks": reactHooks },
    rules: {
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "warn",
      "@typescript-eslint/no-explicit-any": "off",
      "@typescript-eslint/no-unused-vars": "warn",
      "@typescript-eslint/no-unused-expressions": "warn",
      "@typescript-eslint/no-empty-object-type": "warn",
      "no-restricted-globals": ["error", { name: "fetch", message: "Call the API through src/api/client.ts." }],
      "no-restricted-properties": ["error", { object: "window", property: "fetch", message: "Call the API through src/api/client.ts." }],
    },
  },
  { files: ["src/api/client.ts", "src/api/client.test.ts", "vite.config.ts"], rules: { "no-restricted-globals": "off", "no-restricted-properties": "off" } },
  { files: ["vite.config.ts"], languageOptions: { globals: { ...globals.node } } },
);
