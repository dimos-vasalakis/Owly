/**
 * Browser OCR benchmark: Tesseract (the hosted site's photo reader, same
 * languages and models) against Apple Vision (local runs), on the V3 benchmark
 * phone photos and the app's sample pictures.
 *
 *   node scripts/browser-ocr-bench.ts
 *
 * Score = key facts read exactly (every token with 3+ digits in the frozen
 * ground-truth lines: references, amounts, dates, IDs). Needs macOS (Vision)
 * and the photos under evaluation/cases/photos/ (kept out of git; set
 * OWLY_PHOTOS_ROOT to another checkout that has them). Results:
 * evaluation/browser-ocr.md.
 */
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
const ROOT = new URL('..', import.meta.url).pathname;
const TMP = mkdtempSync(join(tmpdir(), 'owly-ocr-'));
const LANG = join(TMP, 'lang');
mkdirSync(LANG);
for (const l of ['eng', 'ell', 'spa']) copyFileSync(`${ROOT}app/node_modules/@tesseract.js-data/${l}/4.0.0_best_int/${l}.traineddata.gz`, join(LANG, `${l}.traineddata.gz`));
const { CASE_BENCHMARK_PAIRS } = await import(ROOT + 'evaluation/cases/manifest.ts');
const { ocrPhotoBuffer } = await import(ROOT + 'scripts/lib/photo-ocr.ts');
// The hosted site's own orientation rule: the reading with the most real words wins.
const { ocrReadingScore, pickOrientation, CLEARLY_READABLE, CLEARLY_UPRIGHT } = await import(ROOT + 'app/src/lib/browser-ocr.ts');
// The phone photos are kept out of git; point OWLY_PHOTOS_ROOT at a checkout that has them.
const PHOTOS_ROOT = process.env.OWLY_PHOTOS_ROOT ? process.env.OWLY_PHOTOS_ROOT.replace(/\/?$/, '/') : ROOT;
const { createWorker } = createRequire(ROOT + 'app/package.json')('tesseract.js');
const docs: { id: string; path: string; truth: string[] }[] = [];
for (const p of CASE_BENCHMARK_PAIRS) for (const d of [p.bill, p.receipt]) if (d?.imagePath) docs.push({ id: d.imagePath.split('/').pop(), path: PHOTOS_ROOT + d.imagePath, truth: [...d.rawLines] });
for (const f of ['notice', 'receipt-b', 'receipt-c', 'receipt-d', 'receipt-e']) docs.push({ id: 'sample:' + f, path: ROOT + 'app/public/samples/' + f + '.jpg', truth: [] });
const norm = (s: string) => s.toLowerCase().replace(/[\s.,:;]/g, '');
const keys = (lines: string[]) => [...new Set(lines.join(' ').split(/\s+/).filter((t) => /\d/.test(t) && t.replace(/\D/g, '').length >= 3).map(norm))];
const t0 = Date.now();
const vision: Record<string, string> = {};
const visionRun = (async () => { for (const d of docs) { const r = await ocrPhotoBuffer(readFileSync(d.path), 'image/jpeg'); vision[d.id] = r.ok ? r.text : 'FAIL:' + r.code; } })();
const tess: Record<string, { text: string; conf: number; ms: number }> = {};
const queue = [...docs];
const tessRun = Promise.all([0, 1, 2].map(async () => {
  const w = await createWorker(['eng', 'ell', 'spa'], 1, { langPath: LANG, cachePath: join(TMP, 'cache'), gzip: true });
  const read = async (path: string, rotateRadians = 0) => (await w.recognize(path, { rotateRadians }, { text: true, blocks: true })).data;
  for (let d; (d = queue.shift()); ) {
    const s = Date.now();
    // Same order and stops as readUpright in app/src/lib/browser-ocr.ts.
    const tried = [{ data: await read(d.path), rot: 0 }];
    const best = () => tried[pickOrientation(tried.map((t) => t.data))];
    const settled = () => best().data.confidence >= 80 && ocrReadingScore(best().data) >= CLEARLY_READABLE;
    if (tried[0].data.confidence < 75 && (tried[0].data.blocks?.length ?? 0) > 0 && ocrReadingScore(tried[0].data) < CLEARLY_UPRIGHT) {
      for (const r of [Math.PI / 2, -Math.PI / 2]) {
        if (settled()) break;
        tried.push({ data: await read(d.path, r), rot: r });
      }
      if (ocrReadingScore(best().data) < CLEARLY_READABLE) tried.push({ data: await read(d.path, Math.PI), rot: Math.PI });
    }
    const { data, rot } = best();
    tess[d.id] = { text: data.text, conf: data.confidence, ms: Date.now() - s, rot };
  }
  await w.terminate();
}));
await Promise.all([visionRun, tessRun]);
const rows = docs.map((d) => {
  const k = keys(d.truth.length ? d.truth : vision[d.id].split('\n'));
  const hit = (t: string) => k.filter((x) => norm(t).includes(x)).length;
  return { id: d.id, keys: k.length, vision: hit(vision[d.id]), tess: hit(tess[d.id].text), conf: Math.round(tess[d.id].conf), rot: tess[d.id].rot, ms: tess[d.id].ms, missed: k.filter((x) => !norm(tess[d.id].text).includes(x)).slice(0, 4) };
});
rmSync(TMP, { recursive: true, force: true });
for (const r of rows) console.log(r.id.padEnd(22), 'keys', String(r.keys).padStart(2), 'vision', String(r.vision).padStart(2), 'tess', String(r.tess).padStart(2), 'conf', r.conf, 'rot', (r.rot*180/Math.PI).toFixed(0), r.ms + 'ms', r.missed.join(' '));
const sum = (f: (r: any) => number, rs = rows.filter((r) => !r.id.startsWith('sample'))) => rs.reduce((a, r) => a + f(r), 0);
console.log('benchmark photos: vision', sum((r) => r.vision), '/', sum((r) => r.keys), ' tesseract', sum((r) => r.tess), '/', sum((r) => r.keys), ' total', Date.now() - t0, 'ms');
