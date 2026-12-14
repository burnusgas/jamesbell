# Search build tools

`messages.html` has two kinds of transcript search, both static files under `search/`:

* **Word search** (`search/index.json`, `search/search.js`, `search/minisearch.js`): exact words,
  phrases, scripture references and close spellings. Each chunk is
  `[messageIndex, startSec, text, durSec]`.
* **Meaning search** (`search/sem/`): ~60-second passages (45–90 s, one chunk of overlap)
  embedded with `Xenova/multi-qa-MiniLM-L6-cos-v1` (int8/q8 ONNX). The browser loads
  `search/sem.js` → `search/sem/transformers.bundle.mjs` (transformers.js 4.3.2 +
  onnxruntime-web wasm, vendored) → the same model from `search/sem/models/`, embeds the query
  and ranks passages by cosine similarity. Nothing loads from another site.

## Adding messages

1. Rebuild `search/index.json` and `messages.html` as before.
2. `cd tools && npm ci && node build_semantic.mjs`  (~1.5 min on the Mac mini; writes
   `search/sem/passages.json` and `search/sem/vectors.bin`).

`node bundle_transformers.mjs` re-creates the vendored transformers.js bundle and the ONNX
Runtime wasm files (only needed when upgrading `@huggingface/transformers`).
If you change the model, copy its `config.json`, `tokenizer.json`, `tokenizer_config.json`
and `onnx/model_quantized.onnx` into `search/sem/models/<org>/<name>/` and run
`SEM_MODEL=<org>/<name> node build_semantic.mjs`.

## Mobile responsiveness (Dec 13)

* `search/sem.js` runs ONNX Runtime in a worker (`wasm.proxy=true`), so loading the model
  doesn't block typing.
* `messages.html` starts loading the meaning search only after the word index is built
  (source: `/Users/codex/jbwork/ts/page.js` → `build_page.py`, which live outside this repo).
* `search/search.js` builds the word index in batches of 150 chunks (was 2,500), so each
  batch is a short task and typing stays responsive on a phone.
