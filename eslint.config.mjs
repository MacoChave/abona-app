import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores([".next/**", "out/**", "build/**", "coverage/**", "next-env.d.ts", "public/ocr/**"]),
  {
    // Tipado explícito en todo el código propio. components/ui es código de shadcn/ui.
    files: ["**/*.ts", "**/*.tsx"],
    ignores: ["components/ui/**"],
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/explicit-module-boundary-types": "error",
      "@typescript-eslint/explicit-function-return-type": [
        "error",
        { allowExpressions: true, allowTypedFunctionExpressions: true },
      ],
      "@typescript-eslint/typedef": [
        "error",
        {
          parameter: true,
          arrowParameter: true,
          propertyDeclaration: true,
          memberVariableDeclaration: true,
          variableDeclaration: true,
          variableDeclarationIgnoreFunction: true,
        },
      ],
    },
  },
  {
    // Aquí el tipo se deriva del valor (z.infer, `as const`); anotarlo lo perdería.
    files: ["**/schemas.ts", "**/constants.ts", "features/*/errors.ts", "lib/drive/errors.ts", "lib/collections.ts", "lib/env.ts", "lib/secret-box.ts"],
    rules: { "@typescript-eslint/typedef": "off" },
  },
]);

export default eslintConfig;
