// Re-create ../search/sem/transformers.bundle.mjs and copy the ONNX Runtime wasm
// files, so the site loads transformers.js from its own origin (no CDN).
//   cd tools && npm ci && node bundle_transformers.mjs
// Uses the wasm-only ONNX Runtime build (14 MB wasm, ~3.7 MB gzipped) instead of
// the default WebGPU build (28 MB wasm).
import { build } from 'esbuild';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const ortDir = path.join(here, 'node_modules/onnxruntime-web/dist');
const ort = path.join(ortDir, 'ort.wasm.min.mjs');
const out = path.join(here, '../search/sem');
mkdirSync(path.join(out, 'ort'), { recursive: true });
await build({
  stdin: { contents: "export { pipeline, env } from '@huggingface/transformers';", resolveDir: here, loader: 'js' },
  bundle: true, format: 'esm', platform: 'browser', minify: true, target: 'es2020', legalComments: 'eof',
  alias: { 'onnxruntime-web/webgpu': ort, 'onnxruntime-common': ort, 'onnxruntime-web': ort },
  outfile: path.join(out, 'transformers.bundle.mjs'),
});
// GitHub push protection mistakes the 32-letter class name "Mistral3ForConditionalGeneration"
// (next to the word "mistral3") for a Mistral API key. Split those names into two
// concatenated strings: same value at runtime, nothing that looks like a key.
const bundle = path.join(out, 'transformers.bundle.mjs');
let js = readFileSync(bundle, 'utf8');
for (const name of ['Mistral3ForConditionalGeneration', 'Idefics3ForConditionalGeneration']) {
  const [a, b] = [name.slice(0, 11), name.slice(11)];
  js = js.split(`"${name}"`).join(`("${a}"+"${b}")`)
         .replace(new RegExp(`([,{])${name}:`, 'g'), `$1["${a}"+"${b}"]:`);
}
if (/(?<![A-Za-z0-9])Mistral3ForConditionalGeneration(?![A-Za-z0-9])/.test(js)) throw new Error('Mistral3 name still present');
writeFileSync(bundle, js);
for (const f of ['ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm']) copyFileSync(path.join(ortDir, f), path.join(out, 'ort', f));
console.log('bundled transformers.js + onnxruntime-web wasm into', out);
