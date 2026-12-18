import assert from 'node:assert/strict';
import { copyFile, mkdir, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { buildV3DemoKitSheets, escapeHtml } from './print-v3-demo-kit.ts';

const { chromium } = createRequire(new URL('../app/package.json', import.meta.url))('playwright');
const output = resolve('dist/owly-demo');
const receipts = join(output, '02-receipts');
const extras = join(output, 'extras');
await mkdir(receipts, { recursive: true });
await mkdir(extras, { recursive: true });
await copyFile('app/public/samples/owly-sample-stack.pdf', join(output, '01-household.pdf'));
for (const [index, code] of ['c', 'b', 'd', 'e'].entries()) {
  await copyFile(`app/public/samples/receipt-${code}.jpg`, join(index < 2 ? receipts : extras, `transfer-${index + 1}.jpg`));
}
await copyFile('samples/stack/cascade-invoice-email.txt', join(extras, 'invoice.txt'));
await copyFile('docs/PITCH.md', join(output, 'RUN-OF-SHOW.md'));

const { results } = JSON.parse(await readFile('evaluation/stack-benchmark.json', 'utf8'));
const runs = Object.values(results).flat();
const stacks = runs.filter((run) => run.screen === 'overview');
const pairs = (await readFile('evaluation/cases/latest.jsonl', 'utf8')).trim().split('\n').map((line) => JSON.parse(line).fullPipeline);
const eligible = pairs.filter((pair) => pair.expectedVerdict === 'match_ready');
const negatives = pairs.filter((pair) => pair.expectedVerdict !== 'match_ready');
const matches = (rows) => rows.filter((pair) => pair.actualVerdict === 'match_ready').length;
assert.deepEqual([runs.length, stacks.length, results.bundle.length, eligible.length, negatives.length], [25, 20, 5, 8, 16], 'Benchmark mix changed: review the narration');
assert.ok(runs.every((run) => run.score.noticeFound) && stacks.every((run) => run.score.wrongOffers === 0));
assert.ok(results.bundle.every((run) => run.score.scamFlagged));
assert.deepEqual([matches(eligible), matches(negatives)], [7, 0], 'Update the recorded receipt claims');

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  const sheets = buildV3DemoKitSheets({ idCollision: true }).slice(0, 3);
  await page.setContent(`<style>
    @page {size: A4; margin: 20mm} body {margin:0; font: 15pt/1.5 Arial; color:#172539}
    section {break-after:page} section:last-child {break-after:auto}
    header {border-block: 2pt solid; padding: 6mm 0; text-transform:uppercase; letter-spacing:2px}
    h1 {font: bold 27pt Georgia; margin:0} h2 {margin: 16mm 0 8mm; font-size:22pt}
    div {display:flex; justify-content:space-between; border-bottom:1px solid #89939f; padding:5mm 0}
    strong {font-variant-numeric:tabular-nums} p {font-size:13pt; margin:12mm 0}
    footer {font-size:10pt; border-top:1pt solid; padding-top:4mm}
  </style>${sheets.map((sheet) => `<section><header><h1>${escapeHtml(sheet.issuer)}</h1></header>
    <h2>${escapeHtml(sheet.documentTitle)}</h2>${sheet.fields.map((field) => `<div>${escapeHtml(field.label)}<strong>${escapeHtml(field.value)}</strong></div>`).join('')}
    <p>${escapeHtml(sheet.bodyNote)}</p><footer>${escapeHtml(sheet.footerNote)}</footer></section>`).join('')}`);
  await page.pdf({ path: join(output, 'optional-props.pdf'), preferCSSPageSize: true });

  const owl = await readFile('docs/img/owl.svg', 'utf8');
  const cards = [
    ['reader', 'What needs attention?', 'Live reader • 5 inputs, 5 runs each', [['25/25', 'Runs found the notice'], ['5/5', 'Bundle runs flagged the scam'], ['0/20', 'Stacks with a wrong receipt offer']], 'Repeated inputs, not 25 distinct documents.   /   evaluation/stack-benchmark.md'],
    ['receipts', 'Which payment fits?', 'Live receipt comparison • 24 pairs', [['7/8', 'Eligible matches found'], ['0/16', 'False matches']], 'Post-fix rerun on the same pairs, not blind.   /   evaluation/cases/latest.md'],
  ];
  for (const [name, title, subtitle, metrics, note] of cards) {
    await page.setContent(`<style>
      body {margin:0; padding:110px 150px; font:40px Arial; color:#11223d; background:linear-gradient(155deg,#cdeaff,#fff 66%,#ffead7)}
      header {display:flex; align-items:center; gap:26px; font-weight:bold} svg {width:92px; height:96px}
      h1 {font:104px Georgia; letter-spacing:-3px; margin:84px 0 20px}
      main {display:flex; gap:65px; margin:90px 0; border-top:2px solid #8199ac; padding-top:55px}
      section {flex:1; line-height:1.25} b {display:block; font-size:110px; color:#155392; margin-bottom:12px}
      footer {font-size:30px; color:#40536e; position:absolute; bottom:100px}
    </style><header>${owl}Owly</header><h1>${title}</h1>${subtitle}
      <main>${metrics.map(([value, label]) => `<section><b>${value}</b>${label}</section>`).join('')}</main><footer>${note}</footer>`);
    await page.screenshot({ path: join(output, `proof-${name}.png`) });
  }
} finally {
  await browser.close();
}
console.log(`Demo kit ready: ${output}`);
