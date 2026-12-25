/**
 * Shared by the offline tests and acceptance scripts: turns a compact `{ choices, usage }` reply into
 * the Messages API wire format, so each test states only what the model said.
 */
interface CompactReply {
  id?: string;
  model?: string;
  choices?: { message?: { content?: string | null }; finish_reason?: string }[];
  /** USD. Encoded as output tokens at the default model's price. */
  usage?: { cost?: number };
}

export function messagesReply(body: unknown): unknown {
  const reply = body as CompactReply | null;
  if (!reply || typeof reply !== 'object' || !Array.isArray(reply.choices)) return body;
  const choice = reply.choices[0];
  return {
    id: reply.id ?? 'msg_test',
    type: 'message',
    role: 'assistant',
    model: reply.model ?? 'claude-haiku-5-5',
    content: [{ type: 'text', text: choice?.message?.content ?? '' }],
    stop_reason: choice?.finish_reason === 'length' ? 'max_tokens' : 'end_turn',
    stop_sequence: null,
    usage: { input_tokens: 0, output_tokens: Math.round(((reply.usage?.cost ?? 0) * 1e6) / 0.5) },
  };
}

export interface MessagesRequest {
  model: string;
  max_tokens: number;
  system: string;
  messages: { role: 'user' | 'assistant'; content: string }[];
  thinking?: { type: string };
}

/** The request as one message list, system prompt first. */
export function requestMessages(body: MessagesRequest) {
  return [{ role: 'system' as const, content: body.system }, ...body.messages];
}
