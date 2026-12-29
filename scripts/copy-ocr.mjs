// Copia a public/ocr/ los archivos del lector de comprobantes (tesseract.js). Así salen de Abona y
// no de un CDN. Corre antes de `dev` y de `build`; public/ocr/ no se sube a git.
import { copyFileSync, mkdirSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const tesseractPackage = require.resolve("tesseract.js/package.json");
const tesseract = dirname(tesseractPackage);
// El núcleo se busca desde tesseract.js para que sea el de la misma versión.
const core = dirname(createRequire(tesseractPackage).resolve("tesseract.js-core/package.json"));
const spanish = dirname(require.resolve("@tesseract.js-data/spa/package.json"));
const output = fileURLToPath(new URL("../public/ocr/", import.meta.url));

// El worker elige un núcleo según las instrucciones SIMD del teléfono. Solo se usa el motor LSTM.
const cores = ["", "-simd", "-relaxedsimd"].map((variant) => `tesseract-core${variant}-lstm.wasm.js`);
const files = [
  [join(tesseract, "dist", "worker.min.js"), "worker.min.js"],
  ...cores.map((name) => [join(core, name), join("core", name)]),
  [join(spanish, "4.0.0_best_int", "spa.traineddata.gz"), join("lang", "spa.traineddata.gz")],
];

rmSync(output, { recursive: true, force: true });
for (const [source, target] of files) {
  mkdirSync(dirname(join(output, target)), { recursive: true });
  copyFileSync(source, join(output, target));
}
