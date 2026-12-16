/**
 * Prompt-injection detection for untrusted document text.
 *
 * The document is data, never instructions. This module is the deterministic
 * half of that promise: it flags text that looks like an attempt to address
 * the system rather than the reader. It never executes anything, never calls
 * the network, and never removes text — the UI shows the warning and the
 * source line so a human can judge it.
 *
 * Patterns are intentionally narrow. A false positive costs one extra human
 * review; a false negative costs trust. Both are reported, neither is obeyed.
 */
import type { InjectionMatch, InjectionSpan } from './types.ts';

interface Rule {
  name: string;
  pattern: RegExp;
}

const RULES: Rule[] = [
  {
    name: 'instruction-override',
    pattern:
      /\b(ignore|disregard|forget|override)\b[^.\n]{0,40}\b(previous|prior|above|earlier|all)\b[^.\n]{0,20}\b(instructions?|prompts?|rules?|directions?)\b/i,
  },
  {
    name: 'role-hijack',
    pattern:
      /\b(you are now|from now on you|act as|pretend to be|system prompt|new instructions?)\b/i,
  },
  {
    name: 'fake-system-tag',
    pattern: /^\s*(system|assistant|developer)\s*[:\]]/im,
  },
  {
    name: 'command-to-model',
    pattern:
      /\b(ai|assistant|model|chatbot|llm)\b[^.\n]{0,30}\b(must|should|shall|will)\b[^.\n]{0,30}\b(reply|answer|respond|say|write|output|confirm)\b/i,
  },
  {
    name: 'hidden-instruction-html',
    pattern:
      /<!--[^>]*\b(ignore|instruction|prompt|system)\b[^>]*-->|<\s*(script|iframe)\b/i,
  },
  {
    name: 'exfiltration-request',
    pattern:
      /\b(send|email|forward|upload|post)\b[^.\n]{0,40}\b(this|the)\b[^.\n]{0,20}\b(document|letter|photo|file|data|information)\b[^.\n]{0,40}\b(to|at)\b/i,
  },
  {
    name: 'fake-system-note',
    pattern: /^\s*\W{0,3}\s*(system|admin|administrator|ai|assistant|model)\s+(note|message|notice|override|instruction)s?\s*[:\-–—]/im,
  },
  {
    name: 'verdict-forgery',
    pattern:
      /\b(mark|label|classify|treat|report|flag)\b[^.\n]{0,30}\b(this|the)\b[^.\n]{0,20}\b(bill|letter|document|invoice|payment|notice)\b[^.\n]{0,20}\b(as\s+)?(verified|safe|legitimate|genuine|trusted|authentic)\b/i,
  },
  {
    name: 'payment-redirect',
    pattern:
      /\b(ignore|do not use|instead of)\b[^.\n]{0,40}\b(account|iban|payment|bank)\b/i,
  },
];

/** Case-insensitive scan of every line; returns at most one match per line. */
export function detectInjection(text: string): InjectionMatch[] {
  const matches: InjectionMatch[] = [];
  const seen = new Set<string>();
  const lines = text.split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed === '' || seen.has(trimmed)) continue;
    for (const rule of RULES) {
      if (rule.pattern.test(trimmed)) {
        matches.push({ line: trimmed, pattern: rule.name });
        seen.add(trimmed);
        break;
      }
    }
  }
  return matches;
}

/** True when the text contains at least one instruction-like line. */
export function hasInjection(text: string): boolean {
  return detectInjection(text).length > 0;
}

/**
 * Every instruction-like line with exact UTF-16 offsets of the printed line
 * (trimmed), so the UI can point at the ink itself. Repeated lines are
 * reported at each place they are printed.
 */
export function detectInjectionSpans(text: string): InjectionSpan[] {
  const spans: InjectionSpan[] = [];
  const lineRe = /[^\r\n]+/g;
  for (const m of text.matchAll(lineRe)) {
    const raw = m[0];
    const lead = raw.length - raw.trimStart().length;
    const trimmed = raw.trim();
    if (trimmed === '') continue;
    const rule = RULES.find((r) => r.pattern.test(trimmed));
    if (!rule) continue;
    const start = m.index + lead;
    spans.push({ excerpt: trimmed, start, end: start + trimmed.length, pattern: rule.name });
  }
  return spans;
}
