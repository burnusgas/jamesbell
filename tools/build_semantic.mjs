#!/usr/bin/env node
// Build the meaning-based ("semantic") search data for messages.html.
//
//   cd tools && npm ci && node build_semantic.mjs
//
// Input : ../search/index.json  (the transcript chunks used by the word search:
//                                [messageIndex, startSec, text, durSec])
//         ../messages.html      (titles, dates and places)
// Output: ../search/sem/passages.json  (one row per passage, see below)
//         ../search/sem/vectors.bin    (N x DIM int8 vectors, then N float32 scales)
//
// Passages are runs of consecutive chunks, ~45-90 s long (target 60 s), each one
// overlapping the previous by one chunk, so every passage keeps a start time for
// play-at-timestamp. Each passage is embedded with the same quantized ONNX model
// the browser uses (search/sem/models/...), mean-pooled and L2-normalised.
// To add new messages: rebuild search/index.json and messages.html, then run this.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { pipeline, env } from '@huggingface/transformers';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MODEL = process.env.SEM_MODEL || 'Xenova/multi-qa-MiniLM-L6-cos-v1';
const OUTDIR = process.env.SEM_OUT || path.join(ROOT, 'search/sem');
const TARGET = 60, MIN = 45, MAX = 90, MAXWORDS = 200;

env.allowRemoteModels = false;
env.localModelPath = path.join(ROOT, 'search/sem/models') + '/';

const idx = JSON.parse(readFileSync(path.join(ROOT, 'search/index.json'), 'utf8'));
const html = readFileSync(path.join(ROOT, 'messages.html'), 'utf8');

// --- titles / dates / places from messages.html
const meta = {};
for (const m of html.matchAll(/<article class="msg"[^>]*\sid="m([^"]+)"[\s\S]*?<\/article>/g)) {
  const a = m[0];
  const title = (a.match(/<h3[^>]*>([\s\S]*?)<\/h3>/) || [, ''])[1].replace(/<[^>]+>/g, '').trim();
  const info = (a.match(/<p class="meta">([\s\S]*?)<\/p>/) || [, ''])[1].replace(/<[^>]+>/g, '').replace(/&middot;/g, '\u00b7').split('\u00b7').map(s => s.trim());
  meta[m[1]] = [decode(title), decode(info[0] || ''), decode(info[1] || '')];
}
function decode(s) {
  return s.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
    .replace(/&quot;/g, '"').replace(/&rsquo;/g, '\u2019').replace(/&mdash;/g, '\u2014').replace(/&amp;/g, '&');
}

// --- passages
function joinNoOverlap(a, b) { // chunks share one whisper segment at the seam
  const aw = a.split(' '), bw = b.split(' ');
  for (let L = Math.min(60, aw.length, bw.length); L > 0; L--) {
    if (aw.slice(-L).join(' ') === bw.slice(0, L).join(' ')) return a + ' ' + bw.slice(L).join(' ');
  }
  return a + ' ' + b;
}
const byMsg = new Map();
idx.c.forEach((c, i) => { if (!byMsg.has(c[0])) byMsg.set(c[0], []); byMsg.get(c[0]).push(i); });
const P = [], T = [];
for (const [mi, list] of byMsg) {
  let s = 0;
  while (s < list.length) {
    let e = s, text = idx.c[list[s]][2];
    const t0 = idx.c[list[s]][1];
    const endOf = k => idx.c[list[k]][1] + (idx.c[list[k]][3] || 0);
    while (e + 1 < list.length) {
      const dur = endOf(e) - t0, words = text.split(' ').length;
      if (dur >= TARGET || words >= MAXWORDS) break;
      if (endOf(e + 1) - t0 > MAX && dur >= MIN) break;
      e++; text = joinNoOverlap(text, idx.c[list[e]][2]);
    }
    P.push([mi, t0, Math.max(1, Math.round(endOf(e) - t0)), list[s], list[e]]);
    T.push(text);
    if (e + 1 >= list.length) break;
    s = Math.max(s + 1, e); // one-chunk overlap
  }
}
console.log('messages', byMsg.size, 'passages', P.length, 'avg sec', (P.reduce((a, p) => a + p[2], 0) / P.length).toFixed(1));

// --- embed
const fe = await pipeline('feature-extraction', MODEL, { dtype: 'q8' });
const dim = fe.model.config.hidden_size;
const q = new Int8Array(P.length * dim), scale = new Float32Array(P.length);
const B = 32, t1 = Date.now();
for (let i = 0; i < P.length; i += B) {
  const out = await fe(T.slice(i, i + B), { pooling: 'mean', normalize: true });
  const v = out.data;
  for (let r = 0; r < out.dims[0]; r++) {
    let mx = 1e-9; for (let k = 0; k < dim; k++) mx = Math.max(mx, Math.abs(v[r * dim + k]));
    const sc = mx / 127; scale[i + r] = sc;
    for (let k = 0; k < dim; k++) q[(i + r) * dim + k] = Math.round(v[r * dim + k] / sc);
  }
  if ((i / B) % 25 === 0) process.stdout.write(`\r${i}/${P.length}`);
}
console.log(`\rembedded ${P.length} in ${((Date.now() - t1) / 1000).toFixed(1)} s`);

const bin = Buffer.concat([Buffer.from(q.buffer), Buffer.from(scale.buffer)]);
writeFileSync(path.join(OUTDIR, 'vectors.bin'), bin);
const ids = idx.ids;
const out = {
  v: 1, model: MODEL, dtype: 'q8', dim, n: P.length, pooling: 'mean', normalize: true,
  vectors: 'vectors.bin', vectorsSha256: createHash('sha256').update(bin).digest('hex').slice(0, 16),
  built: new Date().toISOString(),
  ids, meta: Object.fromEntries(ids.map(id => [id, meta[id] || ['', '', '']])),
  // [messageIndex, startSec, durSec, firstChunk, lastChunk] (chunks index search/index.json "c")
  p: P,
};
writeFileSync(path.join(OUTDIR, 'passages.json'), JSON.stringify(out));
console.log('wrote', path.join(OUTDIR, 'vectors.bin'), bin.length, 'bytes;', 'passages.json', JSON.stringify(out).length, 'bytes');
