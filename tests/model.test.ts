/** The model client, what a call costs, and the hosted spending limits. */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, beforeEach, test } from 'node:test';

import { getFixture } from '../app/src/lib/fixtures.ts';
import { DEFAULT_MODEL, callModel, spendMeter, tokenCost } from '../scripts/lib/model.ts';
import { messagesReply } from '../scripts/lib/model-stub.ts';

const letter = getFixture('en-insurance-denial-clean')!.source.text;
const reply = (cost: number) => messagesReply({ choices: [{ message: { content: 'hello' }, finish_reason: 'stop' }], usage: { cost } });
const ask = (fetchImpl: typeof fetch, over = {}) =>
  callModel({ apiKey: 'test', messages: [{ role: 'system', content: 'S' }, { role: 'user', content: 'U' }], maxTokens: 100, timeoutMs: 5000, fetchImpl, ...over });

test('cost: published prices, five times higher over 100K prompt tokens, unknown for other models', () => {
  assert.equal(tokenCost('claude-haiku-5-5', 1_000, 1_000), 0.0006);
  assert.equal(tokenCost('claude-haiku-5-5', 200_000, 1_000), 0.1025);
  assert.equal(tokenCost('some-other-model', 1_000, 1_000), null);
});

test('model call: system prompt is separate, thinking has room, and the spend is metered', async () => {
  let sent: Record<string, unknown> = {};
  let metered = 0;
  const res = await spendMeter.run((usd) => { metered += usd; }, () =>
    ask(async (_url, init) => { sent = JSON.parse(String(init?.body)); return Response.json(reply(0.002)); }));
  assert.ok(res.ok && res.content === 'hello' && res.usage.cost === 0.002);
  assert.equal(metered, 0.002);
  assert.equal(sent.model, DEFAULT_MODEL);
  assert.equal(sent.system, 'S');
  assert.deepEqual(sent.messages, [{ role: 'user', content: 'U' }]);
  assert.ok((sent.max_tokens as number) >= 8192);
});

test('model call: a provider rate limit is told apart from a failure, and a slow call times out', async () => {
  const limited = await ask(async () => Response.json({ error: 'secret page text' }, { status: 429, headers: { 'retry-after-ms': '1' } }));
  assert.ok(!limited.ok && limited.error === 'rate_limited' && !limited.detail.includes('secret'));
  const broken = await ask(async () => Response.json({}, { status: 400 }));
  assert.ok(!broken.ok && broken.error === 'http_error' && broken.status === 400);
  const slow = await ask((_url, init) => new Promise((_r, reject) => init?.signal?.addEventListener('abort', () => reject(new DOMException('x', 'AbortError')))), { timeoutMs: 30 });
  assert.ok(!slow.ok && slow.error === 'timeout');
});

/* Hosted limits ------------------------------------------------------------ */

let upstreamCalls = 0;
const upstream = createServer((req, res) => {
  req.resume().on('end', () => {
    upstreamCalls++;
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(reply(0.004)));
  });
});
let site: ReturnType<typeof createServer>;
let base = '';
before(async () => {
  await new Promise<void>((r) => upstream.listen(0, '127.0.0.1', r));
  process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${(upstream.address() as AddressInfo).port}`;
  process.env.ANTHROPIC_API_KEY = 'test-key-not-real';
  const { default: handler } = await import('../scripts/vercel-api.ts');
  site = createServer(handler);
  await new Promise<void>((r) => site.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(site.address() as AddressInfo).port}`;
});
after(() => {
  for (const s of [site, upstream]) { s.closeAllConnections(); s.close(); }
});
beforeEach(() => {
  upstreamCalls = 0;
  delete process.env.OWLY_VISITOR_USD_PER_DAY;
  delete process.env.OWLY_TOTAL_USD_PER_DAY;
});
const read = (ip: string) =>
  fetch(`${base}/api/extract`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': ip }, body: JSON.stringify({ text: letter }) });

test('hosted: a visitor who has used up the day is stopped before any model call; others are not', async () => {
  process.env.OWLY_VISITOR_USD_PER_DAY = '0.001';
  assert.equal((await read('10.0.0.1')).status, 200);
  const calls = upstreamCalls;
  assert.ok(calls > 0);
  const blocked = await read('10.0.0.1');
  assert.equal(blocked.status, 429);
  assert.deepEqual(await blocked.json(), { error: 'daily_limit' });
  assert.equal(upstreamCalls, calls);
  assert.equal((await read('10.0.0.2')).status, 200);
});

test('hosted: the overall daily budget stops everyone', async () => {
  process.env.OWLY_TOTAL_USD_PER_DAY = '0.001'; // the test above already spent more
  assert.equal((await read('10.0.0.3')).status, 429);
  assert.equal(upstreamCalls, 0);
});

test('hosted: the translation endpoint is gone', async () => {
  assert.equal((await fetch(`${base}/api/translate-card`, { method: 'POST', body: '{}' })).status, 404);
});
