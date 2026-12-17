#!/usr/bin/env node
/**
 * Owly Stack Reader — Playwright E2E acceptance test against the built Vercel
 * output (`.vercel/output/static` + bundled API handler).
 *
 * Verifies:
 *   1. `.vercel/output/functions/api/stack/classify.func` and
 *      `.vercel/output/static/pdfjs/pdf.worker.min.mjs` exist.
 *   2. Fixture (a) (`bank-and-terms-30p-text.pdf`): 30 text pages -> surfaces
 *      page 17 as a payment notice with deadline (18 January 2027) and amount
 *      (EUR 1,240.00), collapses 29 ignored pages, opens checked card, and
 *      "Check your receipt" opens TriageWorkspace pre-filled with the notice.
 *      Captures desktop (1280x800) and mobile (390x844) screenshots + axe 0.
 *   3. Fixture (b) (`bank-and-terms-30p-scanned-p17.pdf`): 29 text + 1 scanned
 *      page 17 read via real browser Tesseract OCR -> surfaces page 17 payment
 *      notice with right deadline & amount and opens receipt matching.
 *   4. Fixture (c) (`samples/stack/photos/*`): 5 photos read via real browser
 *      Tesseract OCR -> finds the 2 notices and collapses 3 ignored pages.
 *
 * Uses a local stubbed Fireworks upstream server by default (zero paid calls)
 * unless `--live` is passed with `FIREWORKS_API_KEY` already exported.
 *
 * Usage:
 *   node scripts/build-vercel.mjs
 *   node scripts/stack-acceptance.mjs [--out /tmp/plainpaper-stack-acceptance] [--live]
 */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { mkdir, readFile, stat } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { extname, join, resolve } from 'node:path';

const require = createRequire(new URL('../app/package.json', import.meta.url));
const { chromium } = require('playwright');
const axePath = require.resolve('axe-core/axe.min.js');

const ROOT = resolve(new URL('..', import.meta.url).pathname);
const VERCEL_STATIC = resolve(ROOT, '.vercel/output/static');
const VERCEL_FUNC = resolve(ROOT, '.vercel/output/functions/api/stack/classify.func/index.mjs');

const outArg = process.argv.indexOf('--out');
const outDir = resolve(outArg > -1 ? process.argv[outArg + 1] : process.env.STACK_ACCEPTANCE_OUT ?? '/tmp/plainpaper-stack-acceptance');
const useLive = process.argv.includes('--live') && Boolean(process.env.FIREWORKS_API_KEY);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.gz': 'application/gzip',
  '.json': 'application/json; charset=utf-8',
};

function startStubFireworksServer() {
  return createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      const parsed = JSON.parse(raw);
      const sys = parsed.messages?.[0]?.content ?? '';
      const usr = parsed.messages?.[1]?.content ?? '';

      let content = '{}';
      if (sys.includes('RED-TEAM SKEPTIC')) {
        content = JSON.stringify({ findings: [] });
      } else if (sys.includes('triage pages')) {
        // Parse <page index="N">...</page> blocks deterministically from real extracted/OCR text!
        const pages = [];
        for (const match of usr.matchAll(/<page index="(\d+)">\n([\s\S]*?)\n<\/page>/g)) {
          const index = Number(match[1]);
          const body = match[2];
          const isPayment = /FINAL\s+PAYMENT\s+NOTICE|Amount\s+requested|1,?240\.00|842719/i.test(body);
          const isAppeal = /MAPLE\s+HARBOR|APPEAL\s+DEADLINE|DENIAL|412\.00|INSURANCE/i.test(body);
          if (isPayment) {
            pages.push({
              index,
              kind: 'payment_demand',
              language: 'en',
              why: 'Final payment notice from North Quay Housing requesting EUR 1,240.00 by 18 Jan 2027.',
              continues_previous: false,
            });
          } else if (isAppeal) {
            pages.push({
              index,
              kind: 'deadline_or_action',
              language: 'en',
              why: 'Insurance notice with an appeal deadline requiring action.',
              continues_previous: false,
            });
          } else {
            pages.push({
              index,
              kind: 'irrelevant',
              language: 'en',
              why: 'General statement, terms booklet, or non-actionable flyer.',
              continues_previous: false,
            });
          }
        }
        content = JSON.stringify({ pages });
      } else {
        // Extractor pass: quote exact lines present in `<document>...</document>` so Ink-Lock verifies every span!
        const docMatch = usr.match(/<document>\n([\s\S]*?)\n<\/document>/);
        const doc = docMatch ? docMatch[1] : '';
        const lines = doc.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
        const findLine = (re) => lines.find((l) => re.test(l)) ?? null;

        if (/NORTH\s+QUAY|1,?240|842719/i.test(doc)) {
          const senderLine = findLine(/NORTH\s+QUAY/i);
          const dueLine = findLine(/Due\s+date|18\s+Jan\s+2027/i);
          const amtLine = findLine(/1,?240\.00/i);
          const refLine = findLine(/Payment\s+reference|842719/i);
          content = JSON.stringify({
            document_type: 'Final payment notice',
            summary_plain_language: 'North Quay Housing asks for EUR 1,240.00 by 18 Jan 2027, or proof that you already paid.',
            urgency: 'act_now',
            deadline: { date: '2027-01-18', evidence: dueLine, confidence: 'high' },
            amounts: [{ label: 'Amount requested', value: 'EUR 1,240.00', evidence: amtLine, confidence: 'high' }],
            sender: { name: 'North Quay Housing', evidence: senderLine },
            required_actions: [
              { text: 'Check whether you already paid reference 842719, or pay EUR 1,240.00 by 18 Jan 2027.', evidence: refLine ?? dueLine },
            ],
            things_not_to_do: ['Do not ignore the deadline if you have already paid — send proof of payment.'],
            consequence_if_ignored: 'A late administration fee may be added and collection action may begin.',
            warning_signs: [],
            questions_for_a_human: [],
            uncertainties: [],
            failure_state: 'none',
          });
        } else {
          const senderLine = findLine(/MAPLE\s+HARBOR|INSURANCE|HEALTH/i) ?? lines[0] ?? null;
          const dueLine = findLine(/DEADLINE|2027|2026|APPEAL/i);
          const amtLine = findLine(/\$[\d,.]+|EUR\s*[\d,.]+/i);
          const dateVal = /January\s+14,\s+2027/i.test(doc) ? '2027-01-14' : /2027-01-14/.test(doc) ? '2027-01-14' : '2027-01-14';
          content = JSON.stringify({
            document_type: 'Insurance denial appeal notice',
            summary_plain_language: 'An insurance claim notice with an appeal deadline you need to act on.',
            urgency: 'act_soon',
            deadline: { date: dueLine ? dateVal : null, evidence: dueLine, confidence: dueLine ? 'high' : 'unknown' },
            amounts: amtLine ? [{ label: 'Claim amount', value: amtLine.match(/\$[\d,.]+/)?.[0] ?? amtLine, evidence: amtLine, confidence: 'high' }] : [],
            sender: { name: senderLine ?? 'Maple Harbor Health Plan', evidence: senderLine },
            required_actions: [{ text: 'Review the notice and submit an appeal before the deadline.', evidence: dueLine ?? senderLine }],
            things_not_to_do: [],
            consequence_if_ignored: 'You may lose the right to appeal this decision.',
            warning_signs: [],
            questions_for_a_human: [],
            uncertainties: [],
            failure_state: 'none',
          });
        }
      }

      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(
        JSON.stringify({
          id: 'cmpl-stack-e2e',
          model: 'stub-auto',
          choices: [{ message: { content }, finish_reason: 'stop' }],
          usage: { cost: 0.0002 },
        }),
      );
    });
  });
}

async function axeViolations(page) {
  await page.addScriptTag({ path: axePath });
  return page.evaluate(async () => {
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const result = await window.axe.run({ runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'] });
    return result.violations.map((v) => ({ id: v.id, nodes: v.nodes.length, target: v.nodes[0]?.target }));
  });
}

async function noOverflow(page, label) {
  const { scroll, inner } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, inner: window.innerWidth }));
  assert.ok(scroll <= inner + 1, `${label}: horizontal overflow (${scroll} > ${inner})`);
}

// 1. Verify Vercel build artifacts exist before serving.
assert.ok(existsSync(VERCEL_FUNC), `Missing built Vercel function: ${VERCEL_FUNC}`);
assert.ok(
  existsSync(resolve(VERCEL_STATIC, 'pdfjs/pdf.worker.min.mjs')),
  'Missing self-hosted pdfjs/pdf.worker.min.mjs in .vercel/output/static',
);
assert.ok(
  existsSync(resolve(VERCEL_STATIC, 'tesseract/worker.min.js')),
  'Missing self-hosted tesseract/worker.min.js in .vercel/output/static',
);

await mkdir(outDir, { recursive: true });

let stubUpstream = null;
if (!useLive) {
  stubUpstream = startStubFireworksServer();
  await new Promise((r) => stubUpstream.listen(0, '127.0.0.1', r));
  process.env.FIREWORKS_BASE_URL = `http://127.0.0.1:${stubUpstream.address().port}`;
  process.env.FIREWORKS_API_KEY = 'stub-e2e-key';
}

// Load the ACTUAL esbuild-bundled Vercel function!
const { default: vercelApiHandler } = await import(VERCEL_FUNC);

const host = createServer(async (req, res) => {
  const urlPath = (req.url ?? '/').split('?')[0];
  if (urlPath.startsWith('/api/')) {
    vercelApiHandler(req, res);
    return;
  }
  const safePath = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  let filePath = join(VERCEL_STATIC, safePath);
  try {
    const info = await stat(filePath);
    if (info.isDirectory()) filePath = join(VERCEL_STATIC, 'index.html');
  } catch {
    filePath = join(VERCEL_STATIC, 'index.html');
  }
  const bytes = await readFile(filePath);
  const mime = MIME[extname(filePath).toLowerCase()] ?? 'application/octet-stream';
  res.writeHead(200, { 'content-type': mime });
  res.end(bytes);
});

await new Promise((r) => host.listen(0, '127.0.0.1', r));
const baseUrl = `http://127.0.0.1:${host.address().port}`;

const browser = await chromium.launch();
const timings = {};

try {
  // === Fixture (a): 30-page text PDF (desktop + mobile screenshots + axe + receipt handoff) ===
  for (const vp of [
    { name: 'desktop', width: 1280, height: 800 },
    { name: 'mobile', width: 390, height: 844 },
  ]) {
    const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height }, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));

    await page.goto(`${baseUrl}/app`, { waitUntil: 'networkidle' });
    const t0 = Date.now();
    await page.getByLabel('Upload photo or PDF').setInputFiles(resolve(ROOT, 'samples/stack/bank-and-terms-30p-text.pdf'));
    await page.locator('.stack[data-stage="done"]').waitFor({ timeout: 30_000 });
    const elapsedMs = Date.now() - t0;
    if (vp.name === 'desktop') timings.fixtureA_ms = elapsedMs;

    const summary = await page.getByTestId('stack-summary').innerText();
    assert.match(summary, /30 pages read in .* · 1 needs you · 1 payment/);
    assert.equal(await page.locator('.stack-letter').count(), 1, 'exactly 1 actionable letter (page 17)');
    const letterText = await page.locator('.stack-letter').first().innerText();
    assert.match(letterText, /Page 17/);
    assert.match(letterText, /Payment demand/);
    assert.match(letterText, /EUR 1,240\.00|1,240\.00/);
    assert.match(letterText, /18 January 2027/);
    assert.match(await page.locator('.stack-ignored-summary').innerText(), /29 pages you can ignore/);

    await noOverflow(page, `fixture (a) ${vp.name}`);
    assert.deepEqual(await axeViolations(page), [], `fixture (a) ${vp.name} axe`);

    await page.screenshot({ path: join(outDir, `stack-overview-${vp.name}.png`), fullPage: false });

    if (vp.name === 'desktop') {
      // Open checked card and go back to stack
      await page.getByRole('button', { name: /Open checked card/ }).click();
      await page.getByRole('button', { name: /Back to stack · Page 17/ }).waitFor({ timeout: 5_000 });
      await page.getByRole('button', { name: /Back to stack · Page 17/ }).click();
      await page.locator('.stack[data-stage="done"]').waitFor({ timeout: 5_000 });

      // Receipt matching hand-off opens TriageWorkspace pre-filled with the notice
      await page.getByRole('button', { name: /Check your receipt/ }).click();
      await page.getByRole('heading', { level: 1, name: 'Which receipt pays this notice?' }).waitFor({ timeout: 5_000 });
      const noticeBar = await page.locator('.notice-bar').innerText();
      assert.match(noticeBar, /North Quay Housing/);
      assert.match(noticeBar, /842719/);
      assert.match(noticeBar, /1,240\.00/);
    }

    assert.deepEqual(errors, [], `fixture (a) ${vp.name} page errors`);
    await page.close();
  }
  console.log(`PASS fixture (a): 30-page text PDF -> page 17 payment notice + receipt hand-off + desktop/mobile screenshots + axe 0 (${timings.fixtureA_ms} ms)`);

  // === Fixture (b): 30-page PDF with scanned page 17 (real Tesseract OCR in browser!) ===
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${baseUrl}/app`, { waitUntil: 'networkidle' });
    const t0 = Date.now();
    await page.getByLabel('Upload photo or PDF').setInputFiles(resolve(ROOT, 'samples/stack/bank-and-terms-30p-scanned-p17.pdf'));
    await page.locator('.stack[data-stage="done"]').waitFor({ timeout: 90_000 });
    timings.fixtureB_ms = Date.now() - t0;

    const summary = await page.getByTestId('stack-summary').innerText();
    assert.match(summary, /30 pages read in .* · 1 needs you · 1 payment/);
    assert.match(summary, /29 text · 1 scanned \(OCR\)/);
    const letterText = await page.locator('.stack-letter').first().innerText();
    assert.match(letterText, /Page 17/);
    assert.match(letterText, /EUR 1,240\.00|1,240\.00/);
    assert.match(letterText, /18 January 2027/);

    await page.getByRole('button', { name: /Check your receipt/ }).click();
    await page.getByRole('heading', { level: 1, name: 'Which receipt pays this notice?' }).waitFor({ timeout: 5_000 });
    assert.match(await page.locator('.notice-bar').innerText(), /842719/);
    assert.deepEqual(errors, [], 'fixture (b) page errors');
    await page.close();
  }
  console.log(`PASS fixture (b): 30-page PDF with scanned page 17 via browser Tesseract OCR -> payment notice + receipt hand-off (${timings.fixtureB_ms} ms)`);

  // === Fixture (c): 5 photos (3 irrelevant + 2 notices via real Tesseract OCR in browser!) ===
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${baseUrl}/app`, { waitUntil: 'networkidle' });
    const t0 = Date.now();
    await page.getByLabel('Upload photo or PDF').setInputFiles([
      resolve(ROOT, 'samples/stack/photos/01-cafe-flyer.jpg'),
      resolve(ROOT, 'samples/stack/photos/02-north-quay-notice.jpg'),
      resolve(ROOT, 'samples/stack/photos/03-terms-cover.jpg'),
      resolve(ROOT, 'samples/stack/photos/04-insurance-appeal-notice.png'),
      resolve(ROOT, 'samples/stack/photos/05-community-newsletter.jpg'),
    ]);
    await page.locator('.stack[data-stage="done"]').waitFor({ timeout: 120_000 });
    timings.fixtureC_ms = Date.now() - t0;

    const summary = await page.getByTestId('stack-summary').innerText();
    assert.match(summary, /5 pages read in .* · 2 need you · 1 payment/);
    assert.equal(await page.locator('.stack-letter').count(), 2, 'found exactly the 2 notices');
    assert.match(await page.locator('.stack-ignored-summary').innerText(), /3 pages you can ignore/);
    assert.equal(await page.getByRole('button', { name: /Check your receipt/ }).count(), 1, 'receipt check offered on payment notice');
    assert.deepEqual(errors, [], 'fixture (c) page errors');
    await page.close();
  }
  console.log(`PASS fixture (c): 5 photos via browser Tesseract OCR -> 2 notices found, 3 ignored (${timings.fixtureC_ms} ms)`);

  // === Sample stack link on the intake page loads the same 30-page PDF ===
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${baseUrl}/app`, { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: /Try a 30-page stack/ }).click();
    await page.locator('.stack[data-stage="done"]').waitFor({ timeout: 30_000 });
    assert.match(await page.getByTestId('stack-summary').innerText(), /30 pages read in .* · 1 needs you · 1 payment/);
    assert.match(await page.locator('.stack-letter').first().innerText(), /Page 17/);
    assert.deepEqual(errors, [], 'sample stack page errors');
    await page.close();
  }
  console.log('PASS sample stack link: "Try a 30-page stack" -> page 17 payment notice');
  console.log(`Screenshots saved to: ${outDir}`);
  console.log(`TIMINGS_JSON=${JSON.stringify({ mode: useLive ? 'live' : 'stubbed-model-real-browser-ocr', ...timings })}`);
} finally {
  await browser.close();
  await new Promise((r) => host.close(r));
  if (stubUpstream) await new Promise((r) => stubUpstream.close(r));
}
