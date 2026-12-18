#!/usr/bin/env node
/**
 * Live document-reader benchmark: drives the deployed site (meetowly.com by
 * default) the way a person would, with real Fireworks calls, and scores what
 * lands on the screen.
 *
 *   node scripts/stack-benchmark.mjs [--base https://meetowly.com] [--runs 5]
 *        [--only text30,scanned30,bundle,photos,invoice] [--json out.json]
 *
 * Each run is a fresh browser, so photo and scanned-page runs include
 * the one-time OCR download (about 10 MB), as a first visit would. Wall time
 * runs from the upload or the "Read it" click to the finished screen.
 *
 * Costs real Fireworks spend (about $0.01-0.04 per run). Results:
 * evaluation/stack-benchmark.md.
 */
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { loadavg } from 'node:os';

const ROOT = new URL('..', import.meta.url).pathname;
const { chromium } = createRequire(ROOT + 'app/package.json')('playwright');

const arg = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i === -1 ? fallback : process.argv[i + 1];
};
const BASE = arg('--base', 'https://meetowly.com').replace(/\/$/, '');
const RUNS = Number(arg('--runs', '5'));
const ONLY = arg('--only', 'text30,scanned30,bundle,photos,invoice').split(',');
const JSON_OUT = arg('--json', null);

const photos = ['01-cafe-flyer.jpg', '02-north-quay-notice.jpg', '03-terms-cover.jpg', '04-insurance-appeal-notice.png', '05-community-newsletter.jpg'].map(
  (f) => ROOT + 'samples/stack/photos/' + f,
);

/**
 * Each case names the page that holds the payment notice, the pages that must
 * never offer a receipt check (scams, receipts), and the scam page if any.
 */
const CASES = {
  text30: {
    label: '30-page PDF, payment notice on page 17 (text layer)',
    files: [ROOT + 'samples/stack/bank-and-terms-30p-text.pdf'],
    noticePage: 17,
  },
  scanned30: {
    label: '30-page PDF, page 17 a scanned image (OCR)',
    files: [ROOT + 'samples/stack/bank-and-terms-30p-scanned-p17.pdf'],
    noticePage: 17,
  },
  bundle: {
    label: '24-page household bundle: notice p9, parcel scam p16, receipt p19',
    files: [ROOT + 'samples/stack/household-paperwork-24p.pdf'],
    noticePage: 9,
    scamPage: 16,
    neverOffer: [16, 19],
  },
  photos: {
    label: '5 phone photos: payment notice (2), appeal notice (4), 3 fillers',
    files: photos,
    noticePage: 2,
    neverOffer: [1, 3, 4, 5],
  },
  invoice: {
    label: 'Pasted invoice email (one document)',
    text: readFileSync(ROOT + 'samples/stack/cascade-invoice-email.txt', 'utf8'),
    lone: true,
  },
};

/** "Pages 2–4", "Page 9", "Photo 2" → [2,3,4], [9], [2]. */
function pagesOf(pill) {
  const out = [];
  for (const m of pill.matchAll(/(\d+)(?:\s*[–-]\s*(\d+))?/g)) {
    const a = Number(m[1]);
    const b = m[2] ? Number(m[2]) : a;
    for (let p = a; p <= b; p++) out.push(p);
  }
  return out;
}

async function runOnce(c) {
  // A fresh browser per run: a first visit, and nothing carried over between runs.
  const browser = await chromium.launch();
  try {
    return await readIn(browser, c);
  } finally {
    await browser.close();
  }
}

async function readIn(browser, c) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  let crashed = false;
  page.on('crash', () => (crashed = true));
  await page.goto(BASE + '/app', { waitUntil: 'networkidle' });
  const t0 = Date.now();
  if (c.text) {
    await page.getByLabel('The letter or document').fill(c.text);
    await page.getByRole('button', { name: 'Read it' }).click();
  } else {
    await page.getByLabel('Upload photo or PDF').setInputFiles(c.files);
  }
  const failed = [];
  page.on('response', (res) => {
    if (res.url().includes('/api/') && res.status() >= 400) failed.push(`${res.status()} ${new URL(res.url()).pathname}`);
  });
  try {
    await page
      .locator('#card-title, .stack[data-stage="done"], .stack[data-stage="error"]')
      .first()
      .waitFor({ timeout: 90_000 });
  } catch (err) {
    // Keep what the screen showed, so a hang can be told apart from a slow run.
    const stage = await page.locator('.stack').getAttribute('data-stage').catch(() => null);
    const text = (await page.locator('main').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 300);
    await context.close();
    return { screen: crashed ? 'crash' : 'timeout', error: String(err).split('\n')[0].slice(0, 160), stage, text, failed, errors };
  }
  const ms = Date.now() - t0;
  const r = { ms, errors, failed };
  if (await page.locator('#card-title').count()) {
    r.screen = 'document';
    r.title = await page.locator('#card-title').innerText();
    r.receiptOffered = (await page.getByRole('button', { name: /I already paid/ }).count()) > 0;
    r.pill = await page.locator('.verdict').first().innerText().catch(() => '');
    r.facts = await page.locator('.facts li').evaluateAll((els) => els.map((e) => e.innerText.split('\n')[0] + ': ' + (e.innerText.split('\n')[1] ?? '')));
    r.warnings = await page.locator('[role="alert"], .trap, .warning, .callout').evaluateAll((els) => els.map((e) => e.innerText.replace(/\s+/g, ' ').slice(0, 120)));
    const strip = await page.locator('main').innerText();
    r.cost = Number(strip.match(/\$(\d+\.\d{4})\b/)?.[1] ?? NaN);
  } else if (await page.locator('.stack[data-stage="error"]').count()) {
    r.screen = 'error';
    r.error = (await page.locator('.stack').innerText()).slice(0, 200);
  } else {
    r.screen = 'overview';
    r.docs = await page.locator('li.stack-letter').evaluateAll((els) =>
      els.map((el) => ({
        kind: el.getAttribute('data-kind'),
        risk: el.getAttribute('data-risk'),
        pill: el.querySelector('.stack-letter-top .stack-page-pill')?.textContent ?? '',
        title: el.querySelector('.stack-letter-title')?.textContent ?? '',
        receipt: [...el.querySelectorAll('button')].some((b) => /Check your receipt/.test(b.textContent ?? '')),
      })),
    );
    for (const d of r.docs) d.pages = pagesOf(d.pill);
    const summary = await page.getByTestId('stack-summary').innerText();
    r.cost = Number(summary.match(/\$(\d+\.\d+)/)?.[1] ?? NaN);
  }
  await context.close();
  return r;
}

/** What a person needs from the run, scored strictly. */
function score(c, r) {
  if (c.lone) {
    return {
      noticeFound: r.screen === 'document' && r.receiptOffered,
      wrongOffers: 0,
      scamFlagged: null,
    };
  }
  const docs = r.docs ?? [];
  const notice = docs.find((d) => d.pages.includes(c.noticePage));
  const never = c.neverOffer ?? [];
  return {
    noticeFound: Boolean(notice && notice.kind === 'payment_demand' && notice.receipt),
    // A receipt check offered on a scam, a receipt or any page that is not the notice.
    wrongOffers: docs.filter((d) => d.receipt && (d !== notice || d.pages.some((p) => never.includes(p)))).length,
    scamFlagged: c.scamPage ? docs.some((d) => d.pages.includes(c.scamPage) && d.risk === 'scam') : null,
    falseScams: docs.filter((d) => d.risk === 'scam' && !(c.scamPage && d.pages.includes(c.scamPage))).length,
  };
}

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

const results = {};
for (const id of ONLY) {
  const c = CASES[id];
  if (!c) throw new Error(`unknown case ${id}`);
  results[id] = [];
  for (let i = 0; i < RUNS; i++) {
    let r;
    try {
      r = await runOnce(c);
    } catch (err) {
      r = { screen: 'timeout', error: String(err).slice(0, 200), errors: [] };
    }
    r.load = Number(loadavg()[0].toFixed(1));
    r.score = r.screen === 'overview' || r.screen === 'document' ? score(c, r) : null;
    results[id].push(r);
    const s = r.score;
    console.log(
      `${id} run ${i + 1}: ${r.screen} ${r.ms ?? '-'} ms` +
        (s ? ` notice=${s.noticeFound} wrongOffers=${s.wrongOffers}` + (s.scamFlagged === null ? '' : ` scam=${s.scamFlagged}`) + (s.falseScams ? ` falseScams=${s.falseScams}` : '') : ` ${r.error ?? ''} stage=${r.stage ?? '-'} ${r.text ?? ''}`) +
        (r.failed?.length ? ` apiFailures=${r.failed.join(',')}` : '') +
        (r.docs ? ` docs=${r.docs.length}` : '') +
        (r.screen === 'document' ? ` pill=${JSON.stringify(r.pill.replace(/\s+/g, ' ').slice(0, 40))} facts=${JSON.stringify(r.facts)}${r.warnings.length ? ' warnings=' + JSON.stringify(r.warnings) : ''}` : '') +
        (Number.isFinite(r.cost) ? ` $${r.cost}` : '') +
        (r.errors.length ? ` pageErrors=${r.errors.length}` : '') +
        ` load=${r.load}`,
    );
  }
}
console.log('\n| Input | Notice found | Wrong receipt offers | Scam flagged | Median wall time | Median cost |');
console.log('|---|---|---|---|---|---|');
for (const [id, rs] of Object.entries(results)) {
  const ok = rs.filter((r) => r.score);
  const n = rs.length;
  const found = ok.filter((r) => r.score.noticeFound).length;
  const wrong = ok.reduce((a, r) => a + r.score.wrongOffers, 0);
  const scam = CASES[id].scamPage ? `${ok.filter((r) => r.score.scamFlagged).length}/${n}` : '—';
  const times = ok.map((r) => r.ms);
  const costs = ok.map((r) => r.cost).filter(Number.isFinite);
  console.log(
    `| ${CASES[id].label} | ${found}/${n} | ${wrong} | ${scam} | ${times.length ? (median(times) / 1000).toFixed(1) + ' s' : '—'} (${times.length ? (Math.min(...times) / 1000).toFixed(1) + '–' + (Math.max(...times) / 1000).toFixed(1) : ''} s) | ${costs.length ? '$' + median(costs).toFixed(4) : '—'} |`,
  );
}
if (JSON_OUT) writeFileSync(JSON_OUT, JSON.stringify({ base: BASE, runs: RUNS, at: new Date().toISOString(), results }, null, 2));
