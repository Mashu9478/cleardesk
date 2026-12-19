/**
 * Minimal Claude client (plain fetch, no SDK).
 *
 * Everything that uses Claude must also work without an API key: callers check `hasClaude(s)`
 * first, or treat a `null` / thrown result as "use the built-in template instead".
 */
import type { Settings } from './settings';

const API_URL = 'https://api.anthropic.com/v1/messages';

export type ClaudeOptions = {
  /** 'writer' = settings.claude_model_writer (emails), 'fast' = settings.claude_model_fast (classifying). */
  model?: 'writer' | 'fast';
  system?: string;
  prompt: string;
  maxTokens?: number;
  /** Ignored: current Claude models reject a temperature setting. Kept so callers need no change. */
  temperature?: number;
  /** Abort the HTTP call after this many ms (default 30 s). */
  timeoutMs?: number;
};

export function hasClaude(s: Pick<Settings, 'anthropic_api_key'>): boolean {
  return !!s.anthropic_api_key?.trim();
}

/** Call Claude and return its text answer. Throws on HTTP / network errors. */
export async function claude(s: Settings, o: ClaudeOptions): Promise<string> {
  if (!hasClaude(s)) throw new Error('No Anthropic API key set');
  const model = o.model === 'fast' ? s.claude_model_fast : s.claude_model_writer;
  const res = await fetch(API_URL, {
    method: 'POST',
    headers: {
      'x-api-key': s.anthropic_api_key.trim(),
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model,
      max_tokens: o.maxTokens ?? 700,
      ...(o.system ? { system: o.system } : {}),
      messages: [{ role: 'user', content: o.prompt }],
    }),
    signal: AbortSignal.timeout(o.timeoutMs ?? 30_000),
  });
  const data: any = await res.json().catch(() => null);
  if (!res.ok) {
    const msg = data?.error?.message || `HTTP ${res.status}`;
    throw new Error(`Claude API error: ${msg}`);
  }
  const text = (data?.content ?? [])
    .filter((b: any) => b?.type === 'text')
    .map((b: any) => b.text)
    .join('')
    .trim();
  if (!text) throw new Error('Claude returned an empty answer');
  return text;
}

/** Pull the first balanced {...} block out of a text answer and parse it. Returns null if impossible. */
export function extractJson<T = unknown>(text: string): T | null {
  const start = text.indexOf('{');
  if (start < 0) return null;
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) {
        try {
          return JSON.parse(text.slice(start, i + 1)) as T;
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

/**
 * Ask Claude for a JSON object. Never throws: returns null when there is no key,
 * the call fails, or the answer is not valid JSON — callers then fall back to templates.
 */
export async function claudeJson<T = Record<string, unknown>>(s: Settings, o: ClaudeOptions): Promise<T | null> {
  if (!hasClaude(s)) return null;
  try {
    const text = await claude(s, {
      ...o,
      system: [o.system, 'Answer with one JSON object only. No markdown, no code fences, no text before or after it.']
        .filter(Boolean)
        .join('\n\n'),
    });
    return extractJson<T>(text);
  } catch (e) {
    console.error('[ai] claudeJson failed:', (e as Error).message);
    return null;
  }
}
