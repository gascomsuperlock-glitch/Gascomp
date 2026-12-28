import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ["src/shared/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": ["error", {
        patterns: [{ group: ["@/features/**", "@/app/**"], message: "Shared modules must not depend on features or routes." }],
      }],
    },
  },
  {
    files: ["src/features/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": ["error", {
        patterns: [{ group: ["@/app/**"], message: "Features own their actions and must not import routes." }],
      }],
    },
  },
  {
    files: ["src/**/*.{ts,tsx,mjs}"],
    rules: {
      "no-restricted-syntax": ["error", {
        selector: "ImportDeclaration[source.value=/(^|\\/)main-site\\/(assets|check|core|html|lib|pipeline|routes|site)\\//]",
        message: "The Next.js application must not import the Bun main site tools.",
      }],
    },
  },
  {
    // Bun tools: output must not depend on the machine locale, time zone or on Next.js.
    files: ["main-site/**/*.ts"],
    rules: {
      "no-restricted-imports": ["error", {
        patterns: [{ group: ["@/*", "next", "next/*", "react", "react-dom", "react/*"], message: "The main site tools are independent of the Next.js application." }],
      }],
      "no-restricted-properties": ["error",
        { object: "Date", property: "parse", message: "Use parseIsoMs from core/seo." },
        { property: "localeCompare", message: "Use compareUtf8 from lib/order." },
        { property: "toLocaleString", message: "Output must not depend on the locale." },
        { property: "toLocaleDateString", message: "Output must not depend on the locale." },
        { property: "toLocaleLowerCase", message: "Output must not depend on the locale." },
        { property: "toLocaleUpperCase", message: "Output must not depend on the locale." },
      ],
      "no-restricted-globals": ["error", { name: "Intl", message: "Output must not depend on the locale." }],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    ".data/**",
    "scraping/.venv/**",
    "scraping/.private/**",
  ]),
]);

export default eslintConfig;
