import { BANNED_PHRASES, MAX_SENTENCES } from './prompt';

/**
 * Layer 1 checks: deterministic rules a recap must pass before it is scored. A failed gate scores 0.
 * Numbers are checked against the prompt and the findings message, which together hold every
 * value the model is allowed to quote.
 */
export type GateFailure = 'empty' | 'banned-phrase' | 'sentence-limit' | 'markdown' | 'unsupported-number';

export type GateContext = {
  systemPrompt: string;
  userMessage: string;
};

const NUMBER = /\d+(?:\.\d+)?/g;
const MARKDOWN = /[*_`#>]|^\s*[-•]\s/m;

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function numbersIn(text: string): number[] {
  return (text.match(NUMBER) ?? []).map(Number);
}

function sentenceCount(text: string): number {
  return text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0).length;
}

/** Every gate that fails for this narration. An empty list means it passed. */
export function runGates(narration: string, context: GateContext): GateFailure[] {
  const text = narration.trim();
  if (text.length === 0) return ['empty'];

  const failures: GateFailure[] = [];

  if (BANNED_PHRASES.some((phrase) => new RegExp(`\\b${escapeRegExp(phrase)}\\b`, 'i').test(text))) {
    failures.push('banned-phrase');
  }
  if (sentenceCount(text) > MAX_SENTENCES) failures.push('sentence-limit');
  if (MARKDOWN.test(text)) failures.push('markdown');

  const allowed = new Set(numbersIn(`${context.systemPrompt}\n${context.userMessage}`));
  if (numbersIn(text).some((n) => !allowed.has(n))) failures.push('unsupported-number');

  return failures;
}
