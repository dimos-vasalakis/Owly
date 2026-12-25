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
 *   5. Fixture (g): a photo of a scam letter, rendered here and read via real
 *      browser Tesseract OCR -> safe mode shows only claims whose value is
 *      printed in their line, and links quoted reasons to the page.
 *
 * Uses a local stubbed Fireworks upstream server by default (zero paid calls)
 * unless `--live` is passed with `ANTHROPIC_API_KEY` already exported.
 *
 * Usage:
 *   node scripts/build-vercel.mjs
 *   node scripts/stack-acceptance.mjs [--out /tmp/plainpaper-stack-acceptance] [--live]
 */
import assert from 'node:assert/strict';
import { messagesReply } from './lib/model-stub.ts';
import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { mkdir, readFile, stat } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { extname, join, resolve } from 'node:path';

const require = createRequire(new URL('../app/package.json', import.meta.url));
const { chromium } = require('playwright');
const axePath = require.resolve('axe-core/axe.min.js');

// The fictional invoice email from the one-way-in check: pasted text must be recognised as a payment request.
const INVOICE_TEXT = `Subject: Payment Notice — Invoice #88412 Due January 15, 2027

Date: December 18, 2026

Dear Jordan Taylor,

This is a notice that your payment for Cascade Cloud Services is now due. Please submit the balance below by the deadline to avoid late fees or an interruption in your service.

Invoice Number: #88412

Service Period: December 1 – December 31, 2026

Amount Due: $340.00

Payment Deadline: January 15, 2027

If you do not submit payment by January 15, 2027, a 5% late fee ($17.00) will be applied to your account.

If you have already sent this payment, please disregard this notice. For questions call us at (555) 014-8820.

Thank you,

Accounts Receivable

Cascade Cloud Services`;

const ROOT = resolve(new URL('..', import.meta.url).pathname);
const VERCEL_STATIC = resolve(ROOT, '.vercel/output/static');
const VERCEL_FUNC = resolve(ROOT, '.vercel/output/functions/api/stack/classify.func/index.mjs');

const outArg = process.argv.indexOf('--out');
const outDir = resolve(outArg > -1 ? process.argv[outArg + 1] : process.env.STACK_ACCEPTANCE_OUT ?? '/tmp/plainpaper-stack-acceptance');
// `--only ace` runs just those fixtures (they are independent, so they can run in parallel).
const onlyArg = process.argv.indexOf('--only');
const only = (fixture) => onlyArg === -1 || process.argv[onlyArg + 1].includes(fixture);
const useLive = process.argv.includes('--live') && Boolean(process.env.ANTHROPIC_API_KEY);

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

// Set when an Ask prompt ever carries the scam page's text (it must not).
let askSawScamPage = false;

function stubAskAnswer(usr) {
  const blocks = [...usr.matchAll(/<page index="(\d+)">\n([\s\S]*?)\n<\/page>/g)].map((m) => ({ index: Number(m[1]), body: m[2] }));
  if (blocks.some((b) => /gift card/i.test(b.body))) askSawScamPage = true;
  const question = usr.match(/<question>\n([\s\S]*?)\n<\/question>/)?.[1] ?? '';
  const find = (re) => {
    for (const b of blocks) {
      const line = b.body.split('\n').map((l) => l.trim()).find((l) => re.test(l));
      if (line) return { page: b.index, quote: line };
    }
    return null;
  };
  const say = (text, hit) => (hit ? [{ text, ...hit }] : []);
  if (/insurance|renew/i.test(question)) {
    const premium = find(/annual premium/);
    return [
      ...say('Your home insurance renews automatically on 1 Mar 2027.', find(/renews automatically/)),
      ...say('Contents are covered up to EUR 40,000.00, with an excess of EUR 250.00 per claim.', find(/^Contents cover/)),
      // A computed figure: must be dropped by the grounding gate.
      ...(premium ? [{ text: 'The premium went up by EUR 74.40.', ...premium }] : []),
    ];
  }
  if (/rent/i.test(question)) return say('Rent is EUR 1,100.00 a month, paid in advance on the 1st.', find(/^Monthly rent/));
  if (/pay before|end of January/i.test(question)) {
    return say('Pay North Quay Housing EUR 1,240.00 by 18 Jan 2027, using reference 842719.', find(/^Please pay EUR/));
  }
  if (/invoice/i.test(question)) return say('The invoice is due by January 15, 2027.', find(/^Payment Deadline/));
  return [];
}

function startStubModelServer() {
  return createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      const parsed = JSON.parse(raw);
      const sys = parsed.system ?? '';
      const usr = parsed.messages?.[0]?.content ?? '';

      let content = '{}';
      if (sys.includes('You answer one question about')) {
        content = JSON.stringify({ sentences: stubAskAnswer(usr) });
      } else if (sys.includes('RED-TEAM SKEPTIC')) {
        content = JSON.stringify({ findings: [] });
      } else if (sys.includes('single photographed bill/payment notice')) {
        const fields = new Map([
          ['status', 'payment_status'], ['completed', 'completed_date'], ['recipient', 'recipient'],
          ['amount', 'amount'], ['payment reference', 'payment_reference'], ['bank transaction id', 'transaction_id'],
        ]);
        const facts = [];
        for (const line of usr.split('\n')) {
          const match = line.trim().match(/^([^:]+):\s*(.+)$/);
          if (!match) continue;
          const field = fields.get(match[1].toLowerCase());
          if (field) facts.push({ field, label_quote: `${match[1]}:`, raw_value: match[2], context_quote: match[0] });
        }
        content = JSON.stringify({ detected_role: 'receipt', facts });
      } else if (sys.includes('triage pages')) {
        // Deterministic triage from the real extracted/OCR text. A page continues the
        // previous one when both carry the same document family line (the eyebrow).
        const blocks = [...usr.matchAll(/<page index="(\d+)">\n([\s\S]*?)\n<\/page>/g)].map((m) => ({ index: Number(m[1]), body: m[2] }));
        const family = (body) => (body.split('\n').map((l) => l.trim()).find(Boolean) ?? '').toUpperCase();
        const pages = blocks.map(({ index, body }, i) => {
          const prev = blocks[i - 1];
          const continues = Boolean(prev && prev.index === index - 1 && family(prev.body) === family(body) && !/BLANK|ADVERTISEMENT/i.test(body));
          const page = (kind, why) => ({ index, kind, language: 'en', why, continues_previous: kind === 'irrelevant' ? false : continues });
          if (/TRANSFER\s+RECEIPT|WIRE\s+CONFIRMATION|Bank\s+Transaction\s+ID|Keep\s+this\s+receipt/i.test(body)) return page('informational', 'A bank receipt for a completed payment.');
          if (/Invoice\s+#|Amount\s+Due/i.test(body)) return page('payment_demand', 'Cascade Cloud Services invoice asking for $340.00 by January 15, 2027.');
          if (/FINAL\s+PAYMENT\s+NOTICE|Amount\s+requested|842719/i.test(body)) return page('payment_demand', 'Final payment notice from North Quay Housing requesting EUR 1,240.00 by 18 Jan 2027.');
          if (/gift card|release fee/i.test(body)) return page('deadline_or_action', 'Parcel customs fee demand with scam signals.');
          if (/MAPLE\s+HARBOR|APPEAL\s+DEADLINE|DENIAL|412\.00/i.test(body)) return page('deadline_or_action', 'Insurance notice with an appeal deadline requiring action.');
          if (/renews automatically/i.test(body)) return page('deadline_or_action', 'Insurance renewal with a cancellation deadline.');
          if (/intentionally left blank|ADVERTISEMENT|Harbor Roast Coffee|bulletin|Household paperwork/i.test(body) || !body.trim()) return page('irrelevant', 'Cover, blank page or advert.');
          return page('informational', 'Document for your records.');
        });
        content = JSON.stringify({ pages });
      } else if (sys.includes('You summarise one document')) {
        const blocks = [...usr.matchAll(/<page index="(\d+)">\n([\s\S]*?)\n<\/page>/g)].map((m) => ({ index: Number(m[1]), body: m[2] }));
        const all = blocks.map((b) => b.body).join('\n');
        const lines = (body) => body.split('\n').map((l) => l.trim()).filter(Boolean);
        const heading = (body) => lines(body).find((l) => !/SYNTHETIC|^Page \d|ref:|Policy number|Account:/i.test(l)) ?? lines(body)[0] ?? 'Document';
        const facts = [];
        for (const b of blocks) {
          for (const m of b.body.matchAll(/EUR\s?[\d,]+\.\d{2}/g)) facts.push({ label: 'Amount', value: m[0], page: b.index });
          for (const m of b.body.matchAll(/\b\d{1,2} (?:Jan|Feb|Mar|Dec) 20\d\d\b/g)) facts.push({ label: 'Date', value: m[0], page: b.index });
        }
        const scam = /gift card|release fee/i.test(all);
        const notice = /FINAL\s+PAYMENT\s+NOTICE/i.test(all) && /842719/.test(all);
        const caution = /renews automatically/i.test(all);
        content = JSON.stringify({
          title: notice ? 'Final payment notice from North Quay Housing' : heading(blocks[0]?.body ?? '').slice(0, 80),
          summary: notice
            ? 'North Quay Housing asks for EUR 1,240.00 in housing charges by 18 January 2027, quoting reference 842719.'
            : scam
            ? 'A message about a parcel held at customs that asks for a small release fee and your card details.'
            : `${heading(blocks[0]?.body ?? '')}: ${blocks.length} ${blocks.length === 1 ? 'page' : 'pages'} for your records.`,
          key_points: notice ? ['Check whether you already paid before paying again.'] : scam ? [] : ['Keep this with your records.'],
          facts: facts.slice(0, 8),
          pages: blocks.map((b) => ({ index: b.index, summary: `${heading(b.body)}.` })),
          risk: scam
            ? {
                level: 'scam',
                reasons: [
                  { text: 'Asks for payment by gift card.', quote: lines(all).find((l) => /gift card/i.test(l)) ?? '' },
                  // Not printed on the page: kept, but never linked.
                  { text: 'Asks for your card number and PIN.', quote: 'reply with your PIN' },
                  // Quoted in sentence case: the page prints it in capitals.
                  { text: 'Says your parcel is held at customs.', quote: 'Your parcel is on hold at customs' },
                ],
              }
            : caution
              ? { level: 'caution', reasons: ['Renews automatically at a higher price unless you cancel by 15 Feb 2027.'] }
              : { level: 'none', reasons: [] },
        });
      } else {
        // Extractor pass: quote exact lines present in `<document>...</document>` so Ink-Lock verifies every span!
        const docMatch = usr.match(/<document>\n([\s\S]*?)\n<\/document>/);
        const doc = docMatch ? docMatch[1] : '';
        const lines = doc.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
        const findLine = (re) => lines.find((l) => re.test(l)) ?? null;

        const card = (fields) => JSON.stringify({ things_not_to_do: [], consequence_if_ignored: null, warning_signs: [], questions_for_a_human: [], uncertainties: [], failure_state: 'none', ...fields });
        if (/TRANSFER\s+RECEIPT|WIRE\s+CONFIRMATION|Bank\s+Transaction\s+ID|Keep\s+this\s+receipt/i.test(doc)) {
          const amtLine = findLine(/^Amount/i);
          const senderLine = findLine(/BANK|CREDIT\s+UNION/i);
          content = card({
            document_type: 'Bank transfer receipt',
            summary_plain_language: 'A receipt for a completed bank transfer. Keep it with your records.',
            urgency: 'file_only',
            deadline: { date: null, evidence: null, confidence: 'unknown' },
            amounts: amtLine ? [{ label: 'Amount', value: amtLine.replace(/^Amount:?\s*/i, ''), evidence: amtLine, confidence: 'high' }] : [],
            sender: { name: 'Harborview Bank', evidence: senderLine },
            required_actions: [],
          });
        } else if (/Invoice\s+#|Amount\s+Due/i.test(doc)) {
          content = card({
            document_type: 'Payment notice',
            summary_plain_language: 'Cascade Cloud Services asks for $340.00 for invoice #88412 by January 15, 2027.',
            urgency: 'act_soon',
            deadline: { date: '2027-01-15', evidence: findLine(/^Payment Deadline/i), confidence: 'high' },
            amounts: [{ label: 'Amount due', value: '$340.00', evidence: findLine(/^Amount Due/i), confidence: 'high' }],
            sender: { name: 'Cascade Cloud Services', evidence: findLine(/^Cascade Cloud Services$/i) },
            required_actions: [{ text: 'Pay $340.00 by January 15, 2027, or check that you already paid.', evidence: findLine(/^Payment Deadline/i) }],
          });
        } else if (/gift card|release fee/i.test(doc)) {
          const feeLine = findLine(/release fee/i);
          content = card({
            document_type: 'Parcel customs fee demand',
            summary_plain_language: 'PostLink Delivery says your parcel is held until you pay a EUR 2.99 release fee.',
            urgency: 'act_now',
            // Worked out from "within 24 hours": no such date is printed, so it must never show.
            deadline: { date: '2027-01-01', evidence: findLine(/within 24 hours/i), confidence: 'medium' },
            amounts: [
              { label: 'Customs release fee', value: 'EUR 2.99', evidence: feeLine, confidence: 'high' },
              // Not printed on its line: must never show.
              { label: 'Handling charge', value: 'EUR 5.00', evidence: feeLine, confidence: 'low' },
            ],
            sender: { name: 'PostLink Delivery', evidence: findLine(/^PostLink Delivery$/i) },
            required_actions: [],
          });
        } else if (/NORTH\s+QUAY|1,?240|842719/i.test(doc)) {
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
        JSON.stringify(messagesReply({
          id: 'cmpl-stack-e2e',
          model: 'stub-auto',
          choices: [{ message: { content }, finish_reason: 'stop' }],
          usage: { cost: 0.0002 },
        })),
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
  stubUpstream = startStubModelServer();
  await new Promise((r) => stubUpstream.listen(0, '127.0.0.1', r));
  process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${stubUpstream.address().port}`;
  process.env.ANTHROPIC_API_KEY = 'stub-e2e-key';
  // Every fixture runs from one address within a minute; the hosted per-visitor
  // limit (120/min) is for real visitors, not this stubbed run.
  process.env.OWLY_RATE_PER_MIN ??= '100000';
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
  if (only('a')) {
    const page = await browser.newPage();
    let releaseHealth;
    const pendingHealth = new Promise(resolveHealth => { releaseHealth = resolveHealth; });
    await page.route('**/api/health', async route => {
      await pendingHealth;
      await route.continue();
    });
    await page.goto(`${baseUrl}/`);
    await page.getByRole('link', { name: 'Open app' }).click();
    await page.locator('[data-live="checking"]').waitFor();
    assert.equal(await page.locator('.drop').count(), 0);
    const input = page.locator('.inbox textarea');
    await input.fill('Keep my text');
    releaseHealth();
    await page.locator('[data-live="on"]').waitFor();
    assert.equal(await input.inputValue(), 'Keep my text');
    assert.ok(await input.evaluate(element => element === document.activeElement));
    await page.unroute('**/api/health');
    for (const mode of ['text', 'photo']) {
      const offline = Promise.withResolvers();
      await page.route('**/api/health', async route => {
        await offline.promise;
        await route.fulfill({ json: { live: false } });
      });
      await page.goto(`${baseUrl}/app`);
      await page.locator('[data-live="checking"]').waitFor();
      if (mode === 'text') await input.fill('Keep offline text');
      else await page.getByLabel('Upload photo or PDF').setInputFiles(resolve(ROOT, 'app/public/samples/notice.jpg'));
      offline.resolve();
      if (mode === 'text') {
        await page.locator('[data-live="off"]').waitFor();
        assert.ok(await page.locator('.drop').isVisible());
        const editor = page.locator('.composer textarea');
        assert.ok(await editor.isVisible());
        assert.equal(await editor.inputValue(), 'Keep offline text');
      } else {
        await page.getByRole('heading', { name: 'Check this photo before reading' }).waitFor();
      }
      await page.unroute('**/api/health');
    }
    await page.close();
    console.log('PASS stable intake during health check and offline fallback');
  }

  // === Fixture (a): 30-page text PDF (desktop + mobile screenshots + axe + receipt handoff) ===
  if (only('a')) for (const vp of [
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
    assert.match(summary, /30 pages read in .* · 4 documents · 1 needs you · 1 payment/);
    assert.equal(await page.locator('.stack-letter[data-kind="payment_demand"]').count(), 1, 'exactly 1 payment request (page 17)');
    assert.equal(await page.locator('.stack-letter').count(), 4, 'statement, two terms runs and the notice are each a document');
    const letterText = await page.locator('.stack-letter').first().innerText();
    assert.match(letterText, /Page 17/);
    assert.match(letterText, /Payment request/);
    assert.match(letterText, /EUR 1,240\.00|1,240\.00/);
    assert.match(letterText, /18 January 2027/);
    assert.match(await page.locator('#stack-info-heading').innerText(), /For your records/i);
    assert.match(await page.locator('.stack-letter[data-kind="informational"]').first().innerText(), /Pages 1–6/);
    assert.equal(await page.locator('.stack-ignored').count(), 0, 'no filler pages in this PDF');

    await noOverflow(page, `fixture (a) ${vp.name}`);
    assert.deepEqual(await axeViolations(page), [], `fixture (a) ${vp.name} axe`);

    await page.screenshot({ path: join(outDir, `stack-overview-${vp.name}.png`), fullPage: false });

    if (vp.name === 'desktop') {
      // The overview is compact: no key points or page-by-page on a row.
      assert.equal(await page.locator('.stack-letter[data-mode="row"] .stack-points, .stack-letter[data-mode="row"] .stack-pages').count(), 0);
      assert.equal(await page.getByRole('button', { name: /Open checked card/ }).count(), 0, 'no second hop on the overview');
      // Open on a document that needs you lands straight on its checked card, with its summary underneath.
      await page.locator('.stack-letter[data-kind="payment_demand"]').getByRole('button', { name: /^Open:/ }).click();
      await page.locator('#card-title').waitFor({ timeout: 5_000 });
      const section = page.getByRole('region', { name: 'Summary and pages' });
      assert.match(await section.innerText(), /Check whether you already paid/);
      assert.deepEqual(await axeViolations(page), [], 'checked card with summary axe');
      await page.screenshot({ path: join(outDir, 'stack-checked-card-desktop.png'), fullPage: true });
      await page.getByRole('button', { name: /Back to documents · Page 17/ }).click();
      await page.locator('.stack[data-stage="done"]:not([data-view])').waitFor({ timeout: 5_000 });
      await page.waitForFunction(() => /^Open:/.test(document.activeElement?.getAttribute('aria-label') ?? ''), null, { timeout: 2_000 });
      assert.match(await page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? ''), /Final payment notice/, 'focus returns to the row it came from');

      // Receipt matching hand-off opens TriageWorkspace pre-filled with the notice
      await page.getByRole('button', { name: /Check your receipt/ }).click();
      await page.getByRole('heading', { level: 1, name: 'Which receipt pays this notice?' }).waitFor({ timeout: 5_000 });
      const noticeBar = await page.locator('.notice-bar').innerText();
      assert.match(noticeBar, /North Quay Housing/);
      assert.match(noticeBar, /842719/);
      assert.match(noticeBar, /1,240\.00/);
      assert.equal(await page.locator('.rc-drop--sample, .demo-kit').count(), 0, 'no sample receipts for uploaded PDFs');
      assert.ok(await page.locator('.rc-drop input[multiple]').isEnabled());
    }

    assert.deepEqual(errors, [], `fixture (a) ${vp.name} page errors`);
    await page.close();
  }
  if (only('a')) console.log(`PASS fixture (a): 30-page text PDF -> page 17 payment notice + receipt hand-off + desktop/mobile screenshots + axe 0 (${timings.fixtureA_ms} ms)`);

  // === Fixture (b): 30-page PDF with scanned page 17 (real Tesseract OCR in browser!) ===
  if (only('b')) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${baseUrl}/app`, { waitUntil: 'networkidle' });
    const t0 = Date.now();
    await page.getByLabel('Upload photo or PDF').setInputFiles(resolve(ROOT, 'samples/stack/bank-and-terms-30p-scanned-p17.pdf'));
    await page.locator('.stack[data-stage="done"]').waitFor({ timeout: 90_000 });
    timings.fixtureB_ms = Date.now() - t0;

    const summary = await page.getByTestId('stack-summary').innerText();
    assert.match(summary, /30 pages read in .* · 4 documents · 1 needs you · 1 payment/);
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
  if (only('b')) console.log(`PASS fixture (b): 30-page PDF with scanned page 17 via browser Tesseract OCR -> payment notice + receipt hand-off (${timings.fixtureB_ms} ms)`);

  // === Fixture (c): 5 photos (3 irrelevant + 2 notices via real Tesseract OCR in browser!) ===
  if (only('c')) {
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
    assert.match(summary, /5 pages read in .* · 2 documents · 2 need you · 1 payment/);
    assert.equal(await page.locator('.stack-letter[data-kind="payment_demand"], .stack-letter[data-kind="deadline_or_action"]').count(), 2, 'found exactly the 2 notices');
    assert.match(await page.locator('.stack-letter[data-kind="payment_demand"]').innerText(), /Photo 2/);
    // The cafe flyer, the handbook cover sheet and the newsletter are filler.
    assert.match(await page.locator('.stack-ignored-summary').innerText(), /3 pages of filler/);
    assert.equal(await page.getByRole('button', { name: /Check your receipt/ }).count(), 1, 'receipt check offered on payment notice');
    assert.deepEqual(errors, [], 'fixture (c) page errors');
    await page.close();
  }
  if (only('c')) console.log(`PASS fixture (c): 5 photos via browser Tesseract OCR -> 2 notices need you, 3 filler pages (${timings.fixtureC_ms} ms)`);

  // === Fixture (d): the 24-page household bundle via the intake link, then the deep link ===
  if (only('d')) for (const vp of [
    { name: 'desktop', width: 1280, height: 800 },
    { name: 'mobile', width: 390, height: 844 },
  ]) {
    const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height }, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${baseUrl}/app`, { waitUntil: 'networkidle' });
    const t0 = Date.now();
    await page.getByRole('button', { name: /Try a 24-page bundle/ }).click();
    await page.locator('.stack[data-stage="done"]').waitFor({ timeout: 30_000 });
    if (vp.name === 'desktop') timings.fixtureD_ms = Date.now() - t0;

    assert.match(await page.getByTestId('stack-summary').innerText(), /24 pages read in .* · 8 documents · 3 need you · 1 payment/);
    // Scam banner at the top, linking to the scam document.
    const banner = page.getByTestId('stack-scam-banner');
    assert.match(await banner.innerText(), /1 document looks like a scam/);
    assert.match(await banner.innerText(), /Page 16/);
    const scamDoc = page.locator('.stack-letter[data-risk="scam"]');
    assert.equal(await scamDoc.count(), 1);
    assert.match(await scamDoc.innerText(), /Looks like a scam/i);
    assert.match(await scamDoc.innerText(), /gift card/);
    assert.equal(await scamDoc.getByRole('button', { name: /Check your receipt/ }).count(), 0, 'no receipt check on a scam');
    assert.equal(await scamDoc.getByRole('button', { name: /Open checked card/ }).count(), 0);
    // The real payment notice still offers it.
    const notice = page.locator('.stack-letter[data-kind="payment_demand"]:not([data-risk="scam"])');
    assert.match(await notice.innerText(), /Page 9/);
    const headline = await notice.locator('.stack-facts').innerText();
    assert.match(headline, /Amount requested\s+EUR 1,240\.00/i);
    assert.doesNotMatch(headline, /45\.00|14 Dec 2026/);
    assert.equal(await notice.getByRole('button', { name: /Check your receipt/ }).count(), 1);
    // Insurance renewal: needs action, flagged to check carefully.
    assert.match(await page.locator('.stack-letter[data-risk="caution"]').innerText(), /Pages 17–18[\s\S]*Check carefully/i);
    // The tenancy agreement is summarised page by page with facts tied to pages.
    const tenancy = page.locator('.stack-letter', { hasText: 'Pages 2–4' });
    assert.match(await tenancy.innerText(), /For your records/i);
    assert.equal(await tenancy.locator('.stack-pages').count(), 0, 'page by page lives on the document page');
    await tenancy.getByRole('button', { name: /^Open:/ }).click();
    const tenancyPage = page.locator('.stack[data-view="document"]');
    await tenancyPage.waitFor({ timeout: 5_000 });
    assert.match(await tenancyPage.innerText(), /EUR 1,100\.00/);
    await tenancyPage.getByText('Page by page (3)').click();
    assert.equal(await tenancyPage.locator('.stack-page-row').count(), 3);
    assert.deepEqual(await axeViolations(page), [], `fixture (d) ${vp.name} document page axe`);
    await noOverflow(page, `fixture (d) ${vp.name} document page`);
    if (vp.name === 'desktop') await page.screenshot({ path: join(outDir, 'stack-document-page-desktop.png'), fullPage: true });
    await page.getByRole('button', { name: 'All documents' }).click();
    await page.locator('.stack[data-stage="done"]:not([data-view])').waitFor({ timeout: 5_000 });
    // Open on the notice: its checked card, with the multi-document summary underneath.
    await notice.getByRole('button', { name: /^Open:/ }).click();
    await page.locator('#card-title').waitFor({ timeout: 5_000 });
    assert.equal(await page.getByRole('region', { name: 'Summary and pages' }).count(), 1);
    await page.getByRole('button', { name: /Back to documents · Page 9/ }).click();
    await page.locator('.stack[data-stage="done"]:not([data-view])').waitFor({ timeout: 5_000 });
    // A record's own page still warns about the scam elsewhere in the pile, and opens it.
    await tenancy.getByRole('button', { name: /^Open:/ }).click();
    const noticePage = page.locator('.stack[data-view="document"]');
    await noticePage.getByTestId('stack-scam-banner').getByRole('button', { name: /Page 16/ }).click();
    await page.locator('.stack-letter[data-mode="page"][data-risk="scam"]').waitFor({ timeout: 5_000 });
    assert.match(await page.locator('.stack-letter[data-mode="page"]').innerText(), /Asks for your card number and PIN/);
    assert.equal(await page.getByTestId('stack-scam-banner').count(), 0, 'no banner about itself');
    await page.getByRole('button', { name: 'All documents' }).click();
    await page.locator('.stack[data-stage="done"]:not([data-view])').waitFor({ timeout: 5_000 });
    assert.match(await page.locator('.stack-ignored-summary').innerText(), /4 pages of filler/);

    await noOverflow(page, `fixture (d) ${vp.name}`);
    assert.deepEqual(await axeViolations(page), [], `fixture (d) ${vp.name} axe`);
    await page.screenshot({ path: join(outDir, `stack-bundle-${vp.name}.png`), fullPage: true });
    if (vp.name === 'desktop') {
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: join(outDir, 'stack-bundle-desktop-top.png') });
    }
    if (!useLive) {
      await notice.getByRole('button', { name: /Check your receipt/ }).click();
      // Desktop uploads two photos; mobile uses the built-in sample receipts (B, C, D, E, read live).
      const viaSamples = vp.name === 'mobile';
      if (viaSamples) await page.getByRole('button', { name: /Add the four sample receipts/ }).click();
      else await page.locator('.rc-drop input[multiple]').setInputFiles(['c', 'b'].map((code) => resolve(ROOT, `app/public/samples/receipt-${code}.jpg`)));
      const expected = viaSamples ? 4 : 2;
      await page.waitForFunction((n) => document.querySelectorAll('.rc[data-status]:not([data-status="reading"])').length === n, expected, { timeout: 90_000 });
      const cards = await page.locator('.rc[data-status]').allInnerTexts();
      const match = page.locator('.rc[data-status="match_ready"]');
      assert.equal(await match.count(), 1, cards.join('\n'));
      assert.match(await page.locator('.rc[data-status="conflict"]', { hasText: 'receipt-c.jpg' }).innerText(), /Right digits, wrong field/);
      if (viaSamples) {
        assert.equal(await page.getByRole('button', { name: /Add the four sample receipts/ }).count(), 0);
        console.log(`PASS ${vp.name}: bundle → sample receipts B, C, D, E read live → one match, wrong field rejected`);
      } else {
        const review = page.getByRole('checkbox', { name: /I have reviewed this draft/ });
        assert.equal(await review.count(), 1, await page.locator('#triage-reply').innerText());
        await review.check();
        const copy = page.getByRole('button', { name: /Copy reply/ });
        assert.ok(await copy.isEnabled());
        await match.getByRole('button', { name: 'Remove' }).click();
        assert.equal(await review.count(), 0);
        assert.equal(await copy.count(), 0);
        assert.ok(await page.locator('.withdrawn').isVisible());
        console.log(`PASS ${vp.name}: bundle → two OCR receipts → wrong field rejected → match removed → export withdrawn`);
      }
    }
    assert.deepEqual(errors, [], `fixture (d) ${vp.name} page errors`);
    await page.close();
  }
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
    await page.goto(`${baseUrl}/app?stack=sample`, { waitUntil: 'networkidle' });
    await page.locator('.stack[data-stage="done"]').waitFor({ timeout: 30_000 });
    assert.match(await page.locator('.stack-source').innerText(), /household-paperwork-24-pages\.pdf/);
    await page.close();
  }
  if (only('d')) console.log(`PASS fixture (d): 24-page bundle -> 8 documents, scam flagged with no receipt check, notice offers receipt check, page by page, axe 0; ?stack=sample deep link (${timings.fixtureD_ms} ms)`);
  // === Fixture (f): Ask your papers on the 24-page bundle (stubbed model, real PDF pages) ===
  if (only('f') && !useLive) for (const vp of [
    { name: 'desktop', width: 1280, height: 800 },
    { name: 'mobile', width: 390, height: 844 },
  ]) {
    const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height }, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${baseUrl}/app`, { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: /Try a 24-page bundle/ }).click();
    await page.locator('.stack[data-stage="done"]').waitFor({ timeout: 30_000 });
    const ask = page.getByTestId('ask-papers');
    assert.equal(await ask.locator('.ask-suggestion').count(), 3, 'three suggested questions for the sample');

    // 1. A suggestion: two grounded sentences, one computed figure dropped, the scam page never sent.
    await ask.getByRole('button', { name: /When does my home insurance renew/ }).click();
    await page.waitForFunction(() => document.querySelectorAll('.ask-sentence').length > 0, null, { timeout: 15_000 });
    const sentences = await ask.locator('.ask-sentence-text').allInnerTexts();
    assert.deepEqual(sentences, [
      'Your home insurance renews automatically on 1 Mar 2027.',
      'Contents are covered up to EUR 40,000.00, with an excess of EUR 250.00 per claim.',
    ]);
    const meta = await ask.locator('.ask-meta').innerText();
    assert.match(meta, /Answered in \d+\.\d s/);
    assert.match(meta, /1 sentence was dropped/);
    assert.match(meta, /1 page from a likely scam/);
    assert.equal(askSawScamPage, false, 'the scam page was never sent');
    // The first sentence's page shows at once, with the quoted line boxed on the page picture.
    assert.equal(await ask.getByRole('button', { name: 'Show where this comes from: page 17' }).getAttribute('aria-pressed'), 'true');
    const source = page.getByTestId('ask-source');
    await source.locator('.photo-box[data-box="active"]').first().waitFor({ timeout: 15_000 });
    assert.match(await source.locator('.letter-title').innerText(), /Where this comes from · Page 17/);
    if (vp.name === 'desktop') await page.screenshot({ path: join(outDir, 'ask-insurance-desktop.png'), fullPage: true });
    // 2. Another sentence's chip switches the page.
    await ask.getByRole('button', { name: 'Show where this comes from: page 18' }).click();
    await page.waitForFunction(() => /Page 18/.test(document.querySelector('.ask-source .letter-title')?.textContent ?? ''), null, { timeout: 15_000 });
    await source.locator('.photo-box[data-box="active"]').first().waitFor({ timeout: 15_000 });
    assert.equal(await ask.getByRole('button', { name: 'Show where this comes from: page 18' }).getAttribute('aria-pressed'), 'true');
    assert.deepEqual(await axeViolations(page), [], `fixture (f) ${vp.name} answer axe`);
    await noOverflow(page, `fixture (f) ${vp.name} answer`);
    await page.getByRole('button', { name: 'Display' }).click();
    await page.getByRole('switch', { name: /Larger text/ }).click();
    await page.getByRole('switch', { name: /High contrast/ }).click();
    await page.keyboard.press('Escape');
    await noOverflow(page, `fixture (f) ${vp.name} large + high contrast`);
    assert.deepEqual(await axeViolations(page), [], `fixture (f) ${vp.name} axe large + high contrast`);
    await page.getByRole('button', { name: 'Display' }).click();
    await page.getByRole('switch', { name: /Larger text/ }).click();
    await page.getByRole('switch', { name: /High contrast/ }).click();
    await page.keyboard.press('Escape');
    // 3. A typed question, submitted with Enter.
    await ask.getByRole('textbox', { name: 'Your question' }).fill('How much is my rent?');
    await ask.getByRole('textbox', { name: 'Your question' }).press('Enter');
    await page.waitForFunction(() => /1,100\.00/.test(document.querySelector('.ask-sentences')?.textContent ?? ''), null, { timeout: 15_000 });
    assert.equal(await ask.locator('.ask-sentence').count(), 1);
    await page.waitForFunction(() => /Page 3/.test(document.querySelector('.ask-source .letter-title')?.textContent ?? ''), null, { timeout: 15_000 });
    // 4. A question the papers do not answer.
    await ask.getByRole('textbox', { name: 'Your question' }).fill('What is the name of my dog?');
    await ask.getByRole('button', { name: 'Ask', exact: true }).click();
    await page.getByText('I couldn’t find that in your papers. Nothing was guessed.').waitFor({ timeout: 15_000 });
    assert.equal(await page.getByTestId('ask-source').count(), 0);
    // 5. The answer survives opening a document and coming back.
    await ask.getByRole('button', { name: /What do I need to pay before the end of January/ }).click();
    await page.waitForFunction(() => /1,240\.00/.test(document.querySelector('.ask-sentences')?.textContent ?? ''), null, { timeout: 15_000 });
    await page.locator('.stack-letter', { hasText: 'Pages 2–4' }).getByRole('button', { name: /^Open:/ }).click();
    await page.locator('.stack[data-view="document"]').waitFor({ timeout: 5_000 });
    await page.getByRole('button', { name: 'All documents' }).click();
    await page.locator('.stack[data-stage="done"]:not([data-view])').waitFor({ timeout: 5_000 });
    assert.match(await page.locator('.ask-sentences').innerText(), /1,240\.00/);
    // ...and a round trip through a checked card: the same answer and question on the card page and back.
    const askedJan = 'What do I need to pay before the end of January?';
    await page.locator('.stack-letter[data-kind="payment_demand"]:not([data-risk="scam"])').getByRole('button', { name: /^Open:/ }).click();
    await page.locator('#card-title').waitFor({ timeout: 5_000 });
    assert.match(await page.getByTestId('ask-papers').locator('.ask-sentences').innerText(), /1,240\.00/, 'answer shown on the card page');
    assert.equal(await page.getByTestId('ask-papers').getByRole('textbox', { name: 'Your question' }).inputValue(), askedJan);
    assert.equal(await page.locator('[id="source-title"]').count(), 0, 'no hard-coded duplicate heading id');
    await page.getByRole('button', { name: /Back to documents · Page 9/ }).click();
    await page.locator('.stack[data-stage="done"]:not([data-view])').waitFor({ timeout: 5_000 });
    assert.match(await page.locator('.ask-sentences').innerText(), /1,240\.00/, 'answer kept after the card round trip');
    assert.equal(await ask.getByRole('textbox', { name: 'Your question' }).inputValue(), askedJan);
    assert.deepEqual(await axeViolations(page), [], `fixture (f) ${vp.name} axe`);
    await noOverflow(page, `fixture (f) ${vp.name}`);
    assert.deepEqual(errors, [], `fixture (f) ${vp.name} page errors`);
    await page.close();
  }
  if (only('f') && !useLive) console.log('PASS fixture (f): Ask your papers -> grounded sentences with page chips, quote boxed on the page picture, computed figure dropped, scam page never sent, not-found answer, axe 0 default + large text + high contrast, desktop + mobile');
  // === Fixture (e): one way in. Pasted text and a single photo open straight onto their document ===
  if (only('e')) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${baseUrl}/app`, { waitUntil: 'networkidle' });
    assert.equal(await page.getByRole('button', { name: /Paste text/ }).count(), 0, 'one box: no separate paste drawer');
    await page.screenshot({ path: join(outDir, 'intake-one-way-in.png') });

    // Pasted invoice email -> its own checked page, recognised as a payment request with a receipt check.
    const t0 = Date.now();
    await page.getByLabel('The letter or document').fill(INVOICE_TEXT);
    await page.getByRole('button', { name: 'Read it' }).click();
    await page.locator('#card-title').waitFor({ timeout: 20_000 });
    timings.fixtureE_text_ms = Date.now() - t0;
    assert.match(await page.locator('main').innerText(), /Cascade Cloud Services/);
    assert.match(await page.locator('main').innerText(), /340\.00/);
    assert.equal(await page.getByRole('button', { name: /I already paid/ }).count(), 1, 'payment request offers the receipt check');
    assert.equal(await page.getByRole('button', { name: 'All documents' }).count(), 1);
    assert.equal(await page.getByRole('region', { name: 'Summary and pages' }).count(), 1, 'the summary sits under the checked card');
    // Ask works on a lone document's own page too: the quote is marked in the pasted text.
    const askHere = page.getByTestId('ask-papers');
    assert.equal(await askHere.count(), 1, 'Ask sits on the lone document page');
    await askHere.getByRole('textbox', { name: 'Your question' }).fill('When is the invoice due?');
    await askHere.getByRole('textbox', { name: 'Your question' }).press('Enter');
    await page.waitForFunction(() => /January 15, 2027/.test(document.querySelector('.ask-sentences')?.textContent ?? ''), null, { timeout: 15_000 });
    await page.locator('.ask-source mark[data-active="true"]').first().waitFor({ timeout: 10_000 });
    assert.match(await page.locator('.ask-source mark[data-active="true"]').first().innerText(), /Payment Deadline: January 15, 2027/);
    await askHere.scrollIntoViewIfNeeded();
    await page.screenshot({ path: join(outDir, 'ask-lone-page.png') });
    assert.deepEqual(await axeViolations(page), [], 'fixture (e) pasted text axe');
    await page.screenshot({ path: join(outDir, 'one-way-in-text.png') });
    await page.getByRole('button', { name: /I already paid/ }).click();
    await page.getByRole('heading', { level: 1, name: 'Which receipt pays this notice?' }).waitFor({ timeout: 5_000 });
    assert.match(await page.locator('.notice-bar').innerText(), /Cascade Cloud Services/);
    assert.equal(await page.locator('.rc-drop--sample, .demo-kit').count(), 0, 'no sample receipts for pasted notices');
    assert.ok(await page.locator('.rc-drop input[multiple]').isEnabled());

    // A single photo of a notice: no confirm step, straight to the page with the photo.
    await page.goto(`${baseUrl}/app`, { waitUntil: 'networkidle' });
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Upload payment notice' }).click();
    await (await chooser).setFiles(resolve(ROOT, 'samples/stack/photos/02-north-quay-notice.jpg'));
    await page.locator('#card-title').waitFor({ timeout: 60_000 });
    assert.match(await page.locator('main').innerText(), /North Quay Housing/);
    assert.equal(await page.getByRole('button', { name: /I already paid/ }).count(), 1);
    assert.ok((await page.locator('main img').count()) > 0, 'the photo is shown beside the facts');
    await page.getByRole('button', { name: /I already paid/ }).click();
    await page.locator('.rc-drop input[multiple]').waitFor({ state: 'attached' });
    assert.equal(await page.locator('.rc-drop--sample, .demo-kit').count(), 0, 'no sample receipts for uploaded photos');
    assert.ok(await page.locator('.rc-drop input[multiple]').isEnabled());

    // A single receipt photo: its own page, and never a receipt check.
    await page.goto(`${baseUrl}/app`, { waitUntil: 'networkidle' });
    await page.getByLabel('Upload photo or PDF').setInputFiles(resolve(ROOT, 'app/public/samples/receipt-b.jpg'));
    await page.locator('#card-title').waitFor({ timeout: 60_000 });
    assert.match(await page.locator('main').innerText(), /Harborview Bank|transfer receipt/i);
    assert.equal(await page.getByRole('button', { name: /I already paid/ }).count(), 0, 'a receipt never offers a receipt check');
    await page.screenshot({ path: join(outDir, 'one-way-in-receipt.png') });
    await page.getByRole('button', { name: 'All documents' }).click();
    // A lone document comes back to its one row on the overview, and Open returns to its checked card.
    await page.locator('.stack[data-stage="done"]:not([data-view])').waitFor({ timeout: 5_000 });
    const loneRow = page.locator('.stack-letter[data-mode="row"]');
    assert.equal(await loneRow.count(), 1);
    assert.match(await loneRow.innerText(), /For your records/i);
    await loneRow.getByRole('button', { name: /^Open:/ }).click();
    await page.locator('#card-title').waitFor({ timeout: 5_000 });
    assert.deepEqual(errors, [], 'fixture (e) page errors');
    await page.close();
  }
  if (only('e')) console.log(`PASS fixture (e): pasted invoice -> its page + receipt check; single notice photo -> its page; single receipt photo -> its page, no receipt check (${timings.fixtureE_text_ms} ms text)`);

  // === Fixture (g): a photo of a scam letter, read by browser Tesseract -> safe mode ===
  // Claims show only values printed in their own line; reasons link to the words
  // on the page even when the model quotes them in another case.
  if (only('g')) {
    const scamPhoto = join(outDir, 'scam-letter-photo.jpg');
    const painter = await browser.newPage({ viewport: { width: 1200, height: 1500 } });
    await painter.setContent(`<html><body style="margin:0;background:#6b5b4b;display:flex;align-items:center;justify-content:center;width:1200px;height:1500px">
      <div style="background:#fbf8f0;width:1040px;padding:56px;font-family:Georgia,serif;font-size:24px;line-height:1.5">
        <p style="font-size:15px;letter-spacing:2px">SYNTHETIC DEMO DOCUMENT · FICTIONAL SCAM EXAMPLE</p>
        <h1 style="font-family:Arial,sans-serif">PostLink Delivery</h1>
        <h2 style="font-family:Arial,sans-serif">YOUR PARCEL IS ON HOLD AT CUSTOMS</h2>
        <p>Parcel: PL-88213-IE</p>
        <p>Your parcel cannot be delivered until a customs release fee of EUR 2.99 is paid.</p>
        <p>Pay within 24 hours or your parcel will be destroyed.</p>
        <p>Buy a EUR 50 gift card and text the code to +353 87 555 0147.</p>
        <p>To reschedule delivery, reply with your card number, expiry date and PIN.</p>
      </div></body></html>`);
    await painter.screenshot({ path: scamPhoto, type: 'jpeg', quality: 80 });
    await painter.close();

    const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${baseUrl}/app`, { waitUntil: 'networkidle' });
    await page.getByLabel('Upload photo or PDF').setInputFiles(scamPhoto);
    // A lone scam stays on the overview; its banner opens the photo in safe mode.
    const banner = page.getByTestId('stack-scam-banner');
    await banner.waitFor({ timeout: 60_000 });
    await banner.getByRole('button', { name: /Page 1|PostLink|Parcel/i }).first().click();
    const verdict = page.locator('article[data-scam="true"]');
    await verdict.waitFor({ timeout: 10_000 });
    assert.ok((await page.locator('main img.photo-still').count()) > 0, 'the photo is shown');

    const claims = page.locator('.scam-claims');
    await claims.waitFor({ timeout: 5_000 });
    const claimText = await claims.innerText();
    assert.match(claimText, /Claims to be from[\s\S]*PostLink Delivery/);
    assert.match(claimText, /Customs release fee[\s\S]*EUR 2\.99/);
    assert.doesNotMatch(claimText, /EUR 5\.00|Handling charge/, 'an amount not printed on its line never shows');
    assert.doesNotMatch(claimText, /Demands action by|2027/, 'a date worked out from "within 24 hours" never shows');

    // Two reasons are linked to their printed words (one quoted in sentence case
    // against a capitals heading); the PIN reason quotes words not on the page.
    const reasonButtons = page.locator('.risk-reason-btn');
    assert.equal(await reasonButtons.count(), 2, 'quoted reasons link to the page');
    assert.match(await reasonButtons.nth(0).innerText(), /gift card/);
    assert.match(await reasonButtons.nth(1).innerText(), /held at customs/);
    assert.match(await verdict.innerText(), /Asks for your card number and PIN\./);
    assert.equal(await page.locator('.risk-reason-btn', { hasText: 'PIN' }).count(), 0, 'an unprinted quote is never linked');

    await reasonButtons.nth(1).click();
    await page.locator('.photo-box[data-box="active"]').first().waitFor({ timeout: 5_000 });
    assert.equal(await reasonButtons.nth(1).getAttribute('aria-pressed'), 'true');
    await page.locator('[data-claim="claim-amount-0"] button').click();
    await page.locator('.photo-box[data-box="active"]').first().waitFor({ timeout: 5_000 });
    assert.equal(await page.locator('[data-claim="claim-amount-0"] button').getAttribute('aria-pressed'), 'true');

    assert.equal(await page.getByRole('button', { name: /I already paid|Check your receipt/ }).count(), 0, 'no receipt check on a scam');
    await page.screenshot({ path: join(outDir, 'scam-photo-safe-mode.png'), fullPage: true });
    assert.deepEqual(await axeViolations(page), [], 'fixture (g) axe');
    assert.deepEqual(errors, [], 'fixture (g) page errors');
    await page.close();
    console.log('PASS fixture (g): scam letter photo via browser Tesseract OCR -> safe mode, printed claims only, reasons linked to the page, axe 0');
  }

  console.log(`Screenshots saved to: ${outDir}`);
  console.log(`TIMINGS_JSON=${JSON.stringify({ mode: useLive ? 'live' : 'stubbed-model-real-browser-ocr', ...timings })}`);
} finally {
  await browser.close();
  await new Promise((r) => host.close(r));
  if (stubUpstream) await new Promise((r) => stubUpstream.close(r));
}
