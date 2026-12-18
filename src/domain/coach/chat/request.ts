import { MAX_CHAT_MESSAGES, MAX_MESSAGE_CHARS, MAX_SESSION_ROLLS } from './config';

export type ChatMessage = { role: 'user' | 'assistant'; content: string };
/** A roll as the app stores it. hardWay is the total when the dice are a double, else null. */
export type SessionRoll = { total: number; hardWay: number | null };

export type ChatRequest = {
  messages: ChatMessage[];
  rolls: SessionRoll[];
  /** The table minimum the player is at. Place and line bets are sized from it. */
  tableMinimum: number;
};

export const MAX_TABLE_MINIMUM = 1_000;
export const DEFAULT_TABLE_MINIMUM = 15;

type Obj = Record<string, unknown>;

function isObject(value: unknown): value is Obj {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Checks a chat request from the client and rebuilds it from known fields only. Returns null when
 * anything is off, so the model never sees a malformed history or session.
 */
export function parseChatRequest(input: unknown): ChatRequest | null {
  if (!isObject(input)) return null;

  const messages = parseMessages(input.messages);
  if (!messages) return null;

  const rolls = parseRolls(input.rolls);
  if (!rolls) return null;

  const tableMinimum = input.tableMinimum ?? DEFAULT_TABLE_MINIMUM;
  if (!Number.isInteger(tableMinimum) || (tableMinimum as number) < 1 || (tableMinimum as number) > MAX_TABLE_MINIMUM) {
    return null;
  }

  return { messages, rolls, tableMinimum: tableMinimum as number };
}

function parseMessages(raw: unknown): ChatMessage[] | null {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_CHAT_MESSAGES) return null;
  const messages: ChatMessage[] = [];
  for (const item of raw) {
    if (!isObject(item)) return null;
    if (item.role !== 'user' && item.role !== 'assistant') return null;
    if (typeof item.content !== 'string') return null;
    const content = item.content.trim();
    if (content.length === 0 || content.length > MAX_MESSAGE_CHARS) return null;
    messages.push({ role: item.role, content });
  }
  // The conversation must end with the player's question, so the model answers it.
  if (messages[messages.length - 1].role !== 'user') return null;
  return messages;
}

function parseRolls(raw: unknown): SessionRoll[] | null {
  if (!Array.isArray(raw) || raw.length > MAX_SESSION_ROLLS) return null;
  const rolls: SessionRoll[] = [];
  for (const item of raw) {
    if (!isObject(item)) return null;
    if (!Number.isInteger(item.total) || (item.total as number) < 2 || (item.total as number) > 12) return null;
    const total = item.total as number;
    // A hard way is a double, so it is null or the roll's own total.
    if (item.hardWay !== null && item.hardWay !== total) return null;
    rolls.push({ total, hardWay: item.hardWay as number | null });
  }
  return rolls;
}
