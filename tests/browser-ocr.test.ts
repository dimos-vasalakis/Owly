import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, beforeEach, test } from 'node:test';

import { getFixture } from '../app/src/lib/fixtures.ts';
import type { ExtractionResult } from '../app/src/lib/types.ts';
import type { PhotoLine } from '../app/src/lib/photo-geometry.ts';
import { readPhoto } from '../app/src/lib/photo.ts';
import { BROWSER_OCR_MIME as CLIENT_MIME, averageConfidence, mergeShadedRows, readingLines } from '../app/src/lib/browser-ocr.ts';
import type { ReadLine } from '../app/src/lib/browser-ocr.ts';
import { BROWSER_OCR_MIME, isBrowserOcrRequest, parseBrowserOcrPayload } from '../scripts/lib/browser-ocr-intake.ts';
import { messagesReply } from '../scripts/lib/model-stub.ts';

const clean = getFixture('en-insurance-denial-clean')!;
assert.equal(clean.result.kind, 'card');
const cleanCard = clean.result.card;
const TEXT = 'SYNTHETIC NOTICE\nAPPEAL DEADLINE: January 14, 2027\nAmount: $412.00';

/** Smallest JPEG the header reader accepts: SOI + SOF0 with the given size. */
function jpeg(width = 1200, height = 1600): Buffer {
  const b = Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0, 0, 0, 0, 0x03, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1, 0xff, 0xd9]);
  b.writeUInt16BE(height, 7);
  b.writeUInt16BE(width, 9);
  return b;
}

function linesFor(text: string): PhotoLine[] {
  let offset = 0;
  return text.split('\n').map((line, index) => {
    const start = offset;
    offset = start + line.length + 1;
    return { start, end: start + line.length, rect: { x: 0.1, y: 0.1 + index * 0.05, width: 0.6, height: 0.03 } };
  });
}

function payload(overrides: Record<string, unknown> = {}, ocr: Record<string, unknown> = {}) {
  return {
    image_base64: jpeg().toString('base64'),
    mime_type: 'image/jpeg',
    ocr: { text: TEXT, width: 1200, height: 1600, lines: linesFor(TEXT), average_confidence: 0.9, ...ocr },
    ...overrides,
  };
}

let upstreamCalls = 0;
let lastUpstreamBody = '';
const upstream = createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    upstreamCalls++;
    lastUpstreamBody = body;
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(
      JSON.stringify(messagesReply({
        id: 'chatcmpl-browser-ocr',
        model: 'stub-model',
        choices: [{ message: { content: JSON.stringify(cleanCard) }, finish_reason: 'stop' }],
        usage: { cost: 0.0001 },
      })),
    );
  });
});

let liveServer: typeof import('../scripts/live-server.ts');
before(async () => {
  await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', () => resolve()));
  process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${(upstream.address() as AddressInfo).port}`;
  process.env.ANTHROPIC_API_KEY = 'test-key-not-real';
  liveServer = await import('../scripts/live-server.ts');
});
after(() => new Promise<void>((resolve) => upstream.close(() => resolve())));
beforeEach(() => {
  upstreamCalls = 0;
  lastUpstreamBody = '';
});

test('browser OCR payload: client and server agree on the content type', () => {
  assert.equal(CLIENT_MIME, BROWSER_OCR_MIME);
  assert.ok(isBrowserOcrRequest(`${BROWSER_OCR_MIME}; charset=utf-8`));
  assert.ok(!isBrowserOcrRequest('image/jpeg'));
  assert.ok(!isBrowserOcrRequest(undefined));
});

test('browser OCR payload: valid input becomes a JPEG photo with the browser text', async () => {
  const intake = parseBrowserOcrPayload(JSON.stringify(payload()));
  assert.ok(intake);
  assert.equal(intake.contentType, 'image/jpeg');
  const result = await intake.ocr({ buffer: intake.buffer, mime: 'image/jpeg', timeoutMs: 1000 });
  assert.ok(result.ok);
  assert.equal(result.text, TEXT);
  assert.equal(result.mimeType, 'image/jpeg');
  assert.equal(result.width, 1200);
  assert.equal(result.averageConfidence, 0.9);
});

test('browser OCR payload: malformed or mismatched input is refused', () => {
  assert.equal(parseBrowserOcrPayload('not json'), null);
  assert.equal(parseBrowserOcrPayload(JSON.stringify(payload({ mime_type: 'image/png' }))), null);
  assert.equal(parseBrowserOcrPayload(JSON.stringify(payload({ image_base64: Buffer.from('GIF89a').toString('base64') }))), null);
  assert.equal(parseBrowserOcrPayload(JSON.stringify(payload({}, { width: 999 }))), null, 'boxes must match the image size');
  assert.equal(parseBrowserOcrPayload(JSON.stringify(payload({}, { text: 'x'.repeat(20_001) }))), null);
  assert.equal(parseBrowserOcrPayload(JSON.stringify(payload({}, { lines: 'nope' }))), null);
});

async function withServer(opts: Parameters<typeof liveServer.createLiveServer>[0], run: (base: string) => Promise<void>) {
  const server = liveServer.createLiveServer(opts);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  try {
    await run(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

test('photo route: browser-read photo is checked like a Vision read, without the Vision helper', async () => {
  await withServer({ photoEnabled: false, browserOcr: true }, async (base) => {
    const res = await fetch(`${base}/api/photo`, {
      method: 'POST',
      headers: { 'content-type': BROWSER_OCR_MIME },
      body: JSON.stringify(payload()),
    });
    assert.equal(res.status, 200);
    const body = (await res.json()) as {
      result: ExtractionResult;
      photo: { mime_type: string; width: number; height: number; lines: PhotoLine[]; image_base64: string };
    };
    assert.equal(body.result.kind, 'card');
    assert.equal(body.photo.mime_type, 'image/jpeg');
    assert.equal(body.photo.width, 1200);
    assert.deepEqual(body.photo.lines, linesFor(TEXT));
    assert.ok(upstreamCalls >= 1);
    const readCalls = upstreamCalls;
    assert.match(lastUpstreamBody, /SYNTHETIC NOTICE/);
    assert.doesNotMatch(lastUpstreamBody, /image_base64|"rect"/, 'only text goes to the model');

    // Raw image uploads still need the Vision helper, which is off here.
    const raw = await fetch(`${base}/api/photo`, { method: 'POST', headers: { 'content-type': 'image/jpeg' }, body: jpeg() });
    assert.equal(raw.status, 404);

    const bad = await fetch(`${base}/api/photo`, {
      method: 'POST',
      headers: { 'content-type': BROWSER_OCR_MIME },
      body: JSON.stringify(payload({ mime_type: 'image/gif' })),
    });
    assert.equal(bad.status, 400);
    assert.equal(((await bad.json()) as { result: ExtractionResult }).result.kind, 'failure');
    assert.equal(upstreamCalls, readCalls, 'refused payloads never reach the model');
  });
});

test('photo route: browser payloads are refused when browser OCR is off', async () => {
  await withServer({ photoEnabled: false }, async (base) => {
    const res = await fetch(`${base}/api/photo`, {
      method: 'POST',
      headers: { 'content-type': BROWSER_OCR_MIME },
      body: JSON.stringify(payload()),
    });
    assert.equal(res.status, 404);
    assert.equal(upstreamCalls, 0);
  });
});

test('photo route: garbled browser text is refused before the model', async () => {
  await withServer({ photoEnabled: false, browserOcr: true }, async (base) => {
    const garbled = '~~ |] ;; ^^ ## ~~\n|| [] ;; ^^';
    const res = await fetch(`${base}/api/photo`, {
      method: 'POST',
      headers: { 'content-type': BROWSER_OCR_MIME },
      body: JSON.stringify(payload({}, { text: garbled, lines: linesFor(garbled), average_confidence: 0.2 })),
    });
    const body = (await res.json()) as { result: ExtractionResult };
    assert.equal(body.result.kind, 'failure');
    assert.equal(upstreamCalls, 0);
  });
});

test('readPhoto: with a browser reader the photo is sent as text plus boxes, and the JPEG is shown', async () => {
  let sent: { contentType: string | null; body: string } | null = null;
  const fetchImpl: typeof fetch = async (_url, init) => {
    sent = { contentType: new Headers(init?.headers).get('content-type'), body: String(init?.body) };
    return Response.json({
      result: { ...clean.result, source: { ...clean.result.source!, text: TEXT } },
      photo: { image_base64: jpeg().toString('base64'), mime_type: 'image/jpeg', width: 1200, height: 1600, lines: linesFor(TEXT) },
    });
  };
  const file = new File([jpeg()], 'letter.jpg', { type: 'image/jpeg' });
  const { result, photo } = await readPhoto(file, {
    fetchImpl,
    browserReader: async () => payload() as never,
    createObjectURL: () => 'blob:jpeg',
  });
  assert.ok(sent);
  assert.equal(sent!.contentType, BROWSER_OCR_MIME);
  assert.equal(JSON.parse(sent!.body).ocr.text, TEXT);
  assert.equal(result.kind, 'card');
  assert.equal(photo?.imageUrl, 'blob:jpeg');
});

test('readPhoto: a failed device read sends nothing and asks for a better photo', async () => {
  let calls = 0;
  const { result } = await readPhoto(new File([jpeg()], 'letter.jpg', { type: 'image/jpeg' }), {
    fetchImpl: async () => {
      calls++;
      return Response.json({});
    },
    browserReader: async () => {
      throw new Error('wasm failed');
    },
  });
  assert.equal(calls, 0);
  assert.equal(result.kind, 'failure');
  assert.equal(result.kind === 'failure' && result.failure, 'needs_better_scan');
});

test('hosted rate limit (429 JSON): both photo flows say to wait, not "network" or "malformed"', async () => {
  const limited: typeof fetch = async () => Response.json({ error: 'rate_limited' }, { status: 429 });
  const file = new File([jpeg()], 'letter.jpg', { type: 'image/jpeg' });
  const { result } = await readPhoto(file, { fetchImpl: limited, browserReader: async () => payload() as never });
  assert.equal(result.kind, 'failure');
  assert.match(result.kind === 'failure' ? result.message : '', /a lot of letters/);

  const { readCaseDocument } = await import('../app/src/lib/case/read.ts');
  const caseRead = await readCaseDocument(file, 'receipt', { fetchImpl: limited, browserReader: async () => payload() });
  assert.equal(caseRead.ok, false);
  assert.equal(!caseRead.ok && caseRead.error.code, 'rate_limited');
});

test('cleanOcrLine: table border bars at the line edges are dropped, inner bars kept', async () => {
  const { cleanOcrLine } = await import('../app/src/lib/browser-ocr.ts');
  assert.equal(cleanOcrLine('| Amount requested: EUR 1,240.00'), 'Amount requested: EUR 1,240.00');
  assert.equal(cleanOcrLine('|| Due date: 18 Jan 2027 |'), 'Due date: 18 Jan 2027');
  assert.equal(cleanOcrLine('│ Ref:  842719 ¦'), 'Ref: 842719');
  assert.equal(cleanOcrLine('Plan A | Plan B'), 'Plan A | Plan B');
  assert.equal(cleanOcrLine('  |  '), '');
});

/** A Tesseract reading with the given words, as `recognize(..., { blocks: true })` returns it. */
function reading(confidence: number, words: Array<[string, number]>) {
  return { confidence, blocks: [{ paragraphs: [{ lines: [{ words: words.map(([text, c]) => ({ text, confidence: c })) }] }] }] };
}

test('photo orientation: the reading with real words wins, not the one with the higher mean confidence', async () => {
  const { ocrReadingScore, pickOrientation } = await import('../app/src/lib/browser-ocr.ts');
  // Measured on a sideways phone photo of a wire confirmation (4080x3060, no
  // rotation tag). Upside down, Tesseract's mean confidence is the highest of
  // the four, but every "word" is noise; only the upright turn reads the slip.
  const asTaken = reading(52, [['E', 90], ['aa.', 80], ['ΐ', 85], ['Ξ', 95]]);
  const quarter = reading(42, [['ee', 70], ['ida', 77], ['ss', 76]]);
  const upright = reading(56, [
    ['Crestline', 93], ['Credit', 94], ['Union', 95], ['Transaction', 92], ['ID:', 90], ['CR-774102', 88],
    ['Payment', 93], ['Ref:', 91], ['047392', 90], ['Amount:', 92], ['EUR', 95], ['685.50', 91], ['Ξ', 40],
  ]);
  const upsideDown = reading(61, [['Sse', 62], ['ES', 80], ['Ξ', 96], ['==', 99], ['Elbe', 77]]);

  assert.ok(ocrReadingScore(upright) > 50);
  assert.ok(ocrReadingScore(upsideDown) < 10, 'symbols and one-letter noise do not count, however confident');
  // The app tries the photo as taken, then a quarter turn each way, then upside down.
  assert.equal(pickOrientation([asTaken, quarter, upright, upsideDown]), 2);
  // A photo already upright and readable is kept, even if a turn scores a hair more.
  assert.equal(pickOrientation([upright, reading(57, [['Crestline', 93], ['Credit', 94], ['Union', 95], ['Transaction', 92], ['ID:', 90], ['CR-774102', 88], ['Payment', 93], ['Ref:', 91], ['047392', 90], ['Amount:', 92], ['EUR', 95], ['685.50', 91], ['Wire', 90]])]), 0);
  // Nothing readable anywhere: keep the photo as taken.
  assert.equal(pickOrientation([asTaken, quarter, upsideDown]), 0);
});

/** A read line on a row of the page; every word read at the given confidence. */
function row(text: string, y: number, confidence: number, x0 = 50, x1 = 800): ReadLine {
  return {
    text,
    bbox: { x0, y0: y, x1, y1: y + 30 },
    confidence,
    words: text.split(' ').map((w) => ({ text: w, confidence })),
  };
}

test('two readings distinguish detached margin scraps from printed digits', () => {
  for (const leading of [true, false]) {
    const clean = row(leading ? 'Completed: 3 May 2025' : 'Recipient: Pine Hall', 100, 96, 160, 800);
    const noisy = row(leading ? `1 ${clean.text}` : `${clean.text} 5`, 100, 96, 40, 960);
    const extra = noisy.words[leading ? 0 : noisy.words.length - 1];
    extra.confidence = 72;
    extra.bbox = { x0: leading ? 40 : 950, x1: leading ? 45 : 960, y0: 100, y1: 115 };
    assert.deepEqual(mergeShadedRows([noisy], [clean], 1000), [clean]);
    assert.deepEqual(mergeShadedRows([noisy], [noisy], 1000), [noisy]);
    const column = row('Item quantity 5', 100, 96, 160, 960);
    column.words[2] = { ...extra, text: '5' };
    assert.deepEqual(mergeShadedRows([column], [row('Item quantity', 100, 96, 160, 800)], 1000), [column]);
    extra.confidence = 96;
    assert.deepEqual(mergeShadedRows([noisy], [clean], 1000), [noisy]);
    extra.confidence = 72;
    extra.bbox = { x0: 810, x1: 820, y0: 100, y1: 115 };
    assert.deepEqual(mergeShadedRows([noisy], [clean], 1000), [noisy]);
  }
});

test('shaded rows: a page the first reading got right comes out exactly as it was', () => {
  const base = [row('HARBORVIEW BANK', 100, 96), row('Status Completed', 200, 94), row('Payment reference 842719', 300, 94)];
  const shaded = [row('Status Completed', 202, 95), row('Payment reference 842719', 299, 95)];
  assert.deepEqual(mergeShadedRows(base, shaded), base);
});

test('shaded rows: a grey row the first reading lost is put back in its place, once', () => {
  const base = [row('HARBORVIEW BANK', 100, 96), row('Completed 8 Dec 2026', 250, 91), row('Charges EUR 0.00', 400, 88)];
  // The light text on the dark header band is lost by the second reading: it never removes a row.
  const shaded = [row('Recipient North Quay Housing', 300, 95), row('Payment reference 842719', 350, 95), row('Completed 8 Dec 2026', 251, 93)];
  assert.deepEqual(mergeShadedRows(base, shaded).map((l) => l.text), [
    'HARBORVIEW BANK',
    'Completed 8 Dec 2026',
    'Recipient North Quay Housing',
    'Payment reference 842719',
    'Charges EUR 0.00',
  ]);
});

test('shaded rows: a garbled row is replaced only by a clearly better reading, and noise is never added', () => {
  const garbled = row('Pavmnt refrnce 8427I9', 300, 40);
  const merged = mergeShadedRows([row('HARBORVIEW BANK', 100, 96), garbled], [row('Payment reference 842719', 301, 94), row('~ ., -', 600, 90), row('a', 700, 99)]);
  assert.deepEqual(merged.map((l) => l.text), ['HARBORVIEW BANK', 'Payment reference 842719']);
  // A row read as confidently the first time is kept, even when the second reading differs.
  const kept = mergeShadedRows([row('Payment reference 842719', 300, 94)], [row('Payment reference 842718', 300, 94)]);
  assert.deepEqual(kept.map((l) => l.text), ['Payment reference 842719']);
});

test('OCR confidence: desk scraps do not sink a clearly read page; a blurry page still scores low', () => {
  // Line confidences from the live read of the printed transfer receipt (sheet 9):
  // the printed lines are read well, eight short scraps from the photo edge are not.
  const printed = [
    ['Harborview Bank ELECTRONIC PAYMENTS', 93], ['Transfer receipt', 95], ['Status: Completed', 94],
    ['Completed: 8 Dec 2026', 92], ['Recipient: North Quay Housing', 93], ['Amount: EUR 1,240.00', 91],
    ['Payment reference: 842719', 94], ['Bank Transaction ID: TXN-55820419', 90],
    ['This record confirms that the bank completed the transfer instruction shown above.', 92],
  ] as const;
  const scraps = [['Beis', 16], ['=', 51], ['Ss sa', 18], ['AE A A A E ERC A', 36], ['lb', 51], ['e', 0], ['e: NM', 31], ['Ao a E', 37]] as const;
  const lines = [...printed, ...scraps].map(([text, confidence]) => ({ text, confidence }));
  const perLine = lines.reduce((s, l) => s + l.confidence, 0) / lines.length / 100;
  assert.ok(perLine < 0.75, 'a plain per-line mean falls under the retake threshold');
  assert.ok(averageConfidence(lines) >= 0.8, `weighted by text it is a clear page (${averageConfidence(lines)})`);

  const blurry = printed.map(([text]) => ({ text, confidence: 55 }));
  assert.ok(averageConfidence([...blurry, ...scraps.map(([text, confidence]) => ({ text, confidence }))]) < 0.6);
  assert.equal(averageConfidence([]), 0);
});

/** A Tesseract line as read, from `[word, confidence]` pairs (each word 40 px wide). */
function tessLine(y: number, words: ReadonlyArray<readonly [string, number]>) {
  const ws = words.map(([text, confidence], i) => ({ text, confidence, bbox: { x0: 50 + i * 50, y0: y, x1: 90 + i * 50, y1: y + 30 } }));
  const confidence = ws.length ? ws.reduce((s, w) => s + w.confidence, 0) / ws.length : 0;
  return { text: words.map(([t]) => t).join(' '), confidence, bbox: { x0: 50, y0: y, x1: 40 + ws.length * 50, y1: y + 30 }, words: ws };
}

test('desk and grey-row noise: printed lines come out clean, noise-only lines are dropped', () => {
  // Word confidences from Tesseract on a phone photo of the printed transfer receipt (sheet 10).
  const data = {
    blocks: [{
      paragraphs: [{
        lines: [
          tessLine(100, [['E', 37], ['NN', 30], ['EU', 22], ['a', 13], ['UC', 25], ['UA', 34], ['o', 31]]),
          tessLine(200, [['e', 33], ['Status:', 96], ['E', 40]]),
          tessLine(250, [['EE', 36], ['Completed', 96], ['πε.', 15]]),
          tessLine(300, [['o', 22], ['Recipient:', 92], ['North', 96], ['Quay', 96], ['Housing', 96], ['o', 17]]),
          tessLine(350, [['Aon', 24], ['Amount:', 94], ['EUR', 96], ['1,240.00', 96], ['seh', 29]]),
          tessLine(400, [['A', 3], ['Payment', 96], ['reference:', 95], ['842718', 96], ['uu', 9]]),
          tessLine(450, [['Z', 71], ['Ve:', 49], ['USES', 22], ['CO', 37]]),
          tessLine(500, [[':', 69], ['|', 96], ['e', 20]]),
          tessLine(550, [['1208', 63]]),
          // A printed line keeps a weakly read word inside it: only the edges are trimmed.
          tessLine(600, [['It', 96], ['does', 96], ['nt', 41], ['confirm', 96]]),
        ],
      }],
    }],
  };
  const lines = readingLines(data);
  assert.deepEqual(lines.map((l) => l.text), [
    'Status:',
    'Completed',
    'Recipient: North Quay Housing',
    'Amount: EUR 1,240.00',
    'Payment reference: 842718',
    'It does nt confirm',
  ]);
  // The box and confidence describe the words kept, not the noise around them.
  const amount = lines[3];
  assert.equal(amount.bbox.x0, 100);
  assert.equal(amount.bbox.x1, 240);
  assert.ok(amount.confidence > 90, `kept words decide the line confidence (${amount.confidence})`);
  // A clean line is untouched.
  const clean = tessLine(700, [['Transfer', 96], ['information', 96]]);
  assert.deepEqual(readingLines({ blocks: [{ paragraphs: [{ lines: [clean] }] }] }), [
    { text: 'Transfer information', bbox: clean.bbox, confidence: clean.confidence, words: clean.words },
  ]);
});

test('desk and grey-row noise: a blurry page is not cleaned into a confident one', () => {
  const blurry = [
    tessLine(100, [['Payment', 55], ['reference:', 52], ['842718', 50]]),
    tessLine(150, [['Amount:', 54], ['EUR', 50], ['1,240.00', 48]]),
  ];
  const lines = readingLines({ blocks: [{ paragraphs: [{ lines: blurry }] }] });
  assert.ok(averageConfidence(lines) < 0.75 || lines.length === 0, 'nothing confident is invented');
});
