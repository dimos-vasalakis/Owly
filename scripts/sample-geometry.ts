/**
 * Real line positions for the offline sample pictures.
 *
 * Runs the same macOS Vision reader the live photo path uses on each picture in
 * app/public/samples/, matches every line of the fixture's text to the line
 * Vision found, and writes the boxes to app/src/lib/sample-geometry.json. The
 * side-by-side view then highlights the checked line on the actual picture.
 *
 * Usage (macOS only): node scripts/sample-geometry.ts
 */
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { CASE_FIXTURES } from '../tests/case-fixtures.ts';

type Rect = { x: number; y: number; width: number; height: number };
type OcrResult = { ok: boolean; text: string; width: number; height: number; lines: { start: number; end: number; rect: Rect }[] };

const SAMPLES = [
  { file: 'notice.jpg', doc: CASE_FIXTURES.sheetA },
  { file: 'receipt-b.jpg', doc: CASE_FIXTURES.sheetB },
  { file: 'receipt-c.jpg', doc: CASE_FIXTURES.triageWrongFieldC },
  { file: 'receipt-d.jpg', doc: CASE_FIXTURES.triageCroppedD },
  { file: 'receipt-e.jpg', doc: CASE_FIXTURES.triageWrongPeriodE },
];

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const round = (r: Rect): Rect => ({ x: +r.x.toFixed(4), y: +r.y.toFixed(4), width: +r.width.toFixed(4), height: +r.height.toFixed(4) });

const out: Record<string, { width: number; height: number; lines: (Rect | null)[] }> = {};
for (const { file, doc } of SAMPLES) {
  const raw = execFileSync('node', ['scripts/intake.ts', 'photo', `app/public/samples/${file}`], { encoding: 'utf8' });
  const ocr = JSON.parse(raw) as OcrResult;
  if (!ocr.ok) throw new Error(`Vision could not read ${file}`);
  const found = ocr.lines.map((l) => ({ key: norm(ocr.text.slice(l.start, l.end)), rect: l.rect }));
  const rawLines = doc.ocr.text.split('\n');
  const lines = rawLines.map((line) => {
    const key = norm(line);
    if (!key) return null;
    const hit = found.find((f) => f.key === key) ?? found.find((f) => f.key.startsWith(key) || key.startsWith(f.key));
    if (!hit) throw new Error(`${file}: no Vision line for "${line}"`);
    return round(hit.rect);
  });
  out[doc.contentDigest] = { width: ocr.width, height: ocr.height, lines };
  console.log(`${file}: ${lines.filter(Boolean).length}/${rawLines.length} lines placed`);
}
writeFileSync('app/src/lib/sample-geometry.json', `${JSON.stringify(out, null, 2)}\n`);
