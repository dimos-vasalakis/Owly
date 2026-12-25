/**
 * The one place Owly calls a model: Claude Haiku 5.5 through the Anthropic SDK.
 * Server-side only. ANTHROPIC_API_KEY never reaches the browser.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import Anthropic from '@anthropic-ai/sdk';

export const DEFAULT_MODEL = process.env.OWLY_MODEL ?? 'claude-haiku-5-5';
/** Thinking counts towards max_tokens, so a short answer still needs room. */
const MIN_MAX_TOKENS = 8192;
/** The SDK waits and retries on 429, 5xx and dropped connections, inside the call's own timeout. */
const MAX_RETRIES = 2;

export type Message = { role: 'system' | 'user' | 'assistant'; content: string };

export interface ModelUsage {
  input_tokens: number;
  output_tokens: number;
  /** USD, from the published token prices. Null for a model without a known price. */
  cost: number | null;
}

export interface ModelRequest {
  apiKey: string;
  messages: Message[];
  maxTokens: number;
  timeoutMs: number;
  model?: string;
  /** Skip thinking: used to retry an answer that ran out of room. */
  directAnswer?: boolean;
  signal?: AbortSignal;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
}

interface CallBase {
  latency_ms: number;
}
export type ModelReply = CallBase &
  (
    | { ok: true; content: string; model: string; id: string; finish_reason: string | null; usage: ModelUsage }
    | { ok: false; error: 'timeout' | 'rate_limited' | 'http_error'; status: number | null; detail: string }
  );

/** USD per million tokens. Prompts over 100K tokens cost five times as much. */
const PRICES: Record<string, { input: number; output: number }> = {
  'claude-haiku-5-5': { input: 0.1, output: 0.5 },
};

/** Counted against the daily limits for a model with no price above, so changing OWLY_MODEL cannot switch them off. */
const UNKNOWN_PRICE = { input: 10, output: 50 };

export function tokenCost(model: string, input: number, output: number): number | null {
  const price = PRICES[model];
  return price ? usd(price, input, output) : null;
}

function usd(price: { input: number; output: number }, input: number, output: number): number {
  const long = input > 100_000 ? 5 : 1;
  return Number((((input * price.input + output * price.output) * long) / 1e6).toFixed(8));
}

/** Set around a request to follow the model calls inside it and what each one cost. */
export interface SpendMeter {
  started(): void;
  ended(usd: number): void;
}
export const spendMeter = new AsyncLocalStorage<SpendMeter>();

export async function callModel(req: ModelRequest): Promise<ModelReply> {
  const model = req.model ?? DEFAULT_MODEL;
  const controller = new AbortController();
  const cancel = () => controller.abort();
  const timer = setTimeout(cancel, req.timeoutMs);
  if (req.signal?.aborted) cancel();
  req.signal?.addEventListener('abort', cancel, { once: true });
  const started = performance.now();
  const latency = () => Math.round(performance.now() - started);
  const maxTokens = Math.max(req.maxTokens, MIN_MAX_TOKENS);
  const price = PRICES[model] ?? UNKNOWN_PRICE;
  const meter = spendMeter.getStore();
  let billed = 0;
  /** A request the provider may be working on: billable even if we stop waiting for it. */
  let unanswered = false;
  let lastStatus: number | null = null;
  const send = req.fetchImpl ?? fetch;
  const trackedFetch: typeof fetch = async (url, init) => {
    unanswered = true;
    try {
      const res = await send(url, init);
      lastStatus = res.status;
      if (!res.ok) unanswered = false;
      return res;
    } catch (error) {
      if (!controller.signal.aborted) unanswered = false;
      throw error;
    }
  };
  meter?.started();
  try {
    const client = new Anthropic({
      apiKey: req.apiKey,
      maxRetries: MAX_RETRIES,
      ...(req.baseUrl ? { baseURL: req.baseUrl } : {}),
      fetch: trackedFetch,
    });
    const reply = await client.messages.create(
      {
        model,
        max_tokens: maxTokens,
        system: req.messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n'),
        messages: req.messages.flatMap((m) => (m.role === 'system' ? [] : [{ role: m.role, content: m.content }])),
        output_config: { effort: 'low' },
        ...(req.directAnswer ? { thinking: { type: 'disabled' as const } } : {}),
      },
      { signal: controller.signal },
    );
    const { input_tokens, output_tokens } = reply.usage;
    const cost = tokenCost(model, input_tokens, output_tokens);
    billed = cost ?? usd(price, input_tokens, output_tokens);
    unanswered = false;
    return {
      ok: true,
      content: reply.content.map((block) => (block.type === 'text' ? block.text : '')).join(''),
      model: reply.model,
      id: reply.id,
      finish_reason: reply.stop_reason === 'max_tokens' ? 'length' : reply.stop_reason,
      usage: { input_tokens, output_tokens, cost },
      latency_ms: latency(),
    };
  } catch (error) {
    // Out of time while waiting to retry a 429: the provider was busy, not slow.
    if (controller.signal.aborted && lastStatus === 429 && !unanswered) {
      return { ok: false, error: 'rate_limited', status: 429, detail: 'http_429', latency_ms: latency() };
    }
    if (controller.signal.aborted) return { ok: false, error: 'timeout', status: null, detail: 'timeout', latency_ms: latency() };
    const status = error instanceof Anthropic.APIError ? error.status ?? null : null;
    return {
      ok: false,
      error: status === 429 ? 'rate_limited' : 'http_error',
      status,
      // Status or error class only: provider messages can quote the request.
      detail: status ? `http_${status}` : error instanceof Error ? error.name : 'unknown',
      latency_ms: latency(),
    };
  } finally {
    // No usage came back, so count the most the call could have cost.
    if (unanswered) {
      const chars = req.messages.reduce((n, m) => n + m.content.length, 0);
      billed = usd(price, Math.ceil(chars / 3), maxTokens);
    }
    meter?.ended(billed);
    clearTimeout(timer);
    req.signal?.removeEventListener('abort', cancel);
  }
}
