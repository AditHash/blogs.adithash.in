import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";

export default defineConfig([
  ...nextVitals,
  globalIgnores([".next/**", "out/**", "build/**", "dist/**"]),
  {
    rules: {
      // JSX text is escaped by React; normal apostrophes are allowed in copy.
      "react/no-unescaped-entities": "off",
    },
  },
]);
