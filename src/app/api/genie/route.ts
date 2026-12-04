import { NextRequest, NextResponse } from 'next/server';

const FALLBACK_RESPONSES: [string, string, string] = [
  'The universe leans close — it was already waiting for you.',
  'So let it be written in light, in bloom, in every season.',
  'Sealed in starlight and carried on every blossom — granted.',
];

const MAX_WISH_LENGTH = 200;
const GEMINI_TIMEOUT_MS = 8000;

function sanitizeWish(input: unknown): string {
  if (typeof input !== 'string') return 'a secret wish';
  const cleaned = input.replace(/[\u0000-\u001F\u007F]/g, ' ').trim().slice(0, MAX_WISH_LENGTH);
  return cleaned || 'a secret wish';
}

function extractResponses(raw: string): [string, string, string] | null {
  const cleaned = raw.replace(/```(?:json)?/gi, '').trim();
  const candidates = [cleaned];
  const firstBracket = cleaned.indexOf('[');
  const lastBracket = cleaned.lastIndexOf(']');
  if (firstBracket !== -1 && lastBracket > firstBracket) {
    candidates.push(cleaned.slice(firstBracket, lastBracket + 1));
  }

  for (const candidate of candidates) {
    try {
      const parsed: unknown = JSON.parse(candidate);
      if (
        Array.isArray(parsed) &&
        parsed.length === 3 &&
        parsed.every((item): item is string => typeof item === 'string' && item.trim().length > 0)
      ) {
        return parsed.map(item => item.trim()) as [string, string, string];
      }
    } catch {
      // Try next candidate
    }
  }
  return null;
}

async function callGemini(
  model: string,
  apiKey: string,
  prompt: string,
  signal: AbortSignal,
  includeThinkingBudget: boolean
): Promise<Response> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  const generationConfig: Record<string, unknown> = {
    responseMimeType: 'application/json',
    responseSchema: {
      type: 'ARRAY',
      minItems: 3,
      maxItems: 3,
      items: { type: 'STRING' },
    },
  };
  if (includeThinkingBudget) {
    generationConfig.thinkingConfig = { thinkingBudget: 0 };
  }

  return fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    signal,
    body: JSON.stringify({
      contents: [
        {
          parts: [{ text: prompt }],
        },
      ],
      generationConfig,
    }),
  });
}

export async function POST(request: NextRequest) {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 });
  }

  if (
    typeof payload !== 'object' ||
    payload === null ||
    Array.isArray(payload) ||
    !('wishes' in payload) ||
    !Array.isArray((payload as { wishes: unknown }).wishes)
  ) {
    return NextResponse.json({ error: 'Expected wishes array' }, { status: 400 });
  }

  const rawWishes = (payload as { wishes: unknown[] }).wishes;
  if (rawWishes.length < 1 || rawWishes.length > 3 || !rawWishes.every(w => typeof w === 'string')) {
    return NextResponse.json({ error: 'Expected up to 3 string wishes' }, { status: 400 });
  }

  const w1 = sanitizeWish(rawWishes[0]);
  const w2 = sanitizeWish(rawWishes[1]);
  const w3 = sanitizeWish(rawWishes[2]);

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json({ responses: FALLBACK_RESPONSES });
  }

  const prompt = `You are a thoughtful, warm presence granting three wishes. For each wish, craft ONE deeply personal sentence (10-15 words).

CRITICAL INSTRUCTION: Match the tone and weight of each wish.
- If the wish is casual, simple, or fun (e.g., watching a movie, taking a walk), respond with warm, grounded, natural language. Do NOT use overly dramatic or flowery poetry for everyday activities.
- If the wish is deep, abstract, or emotional, respond with a more poetic, resonant blessing.

Wish 1: ${JSON.stringify(w1)}
Wish 2: ${JSON.stringify(w2)}
Wish 3: ${JSON.stringify(w3)}

Return a JSON array of exactly 3 non-empty strings corresponding to Wish 1, Wish 2, and Wish 3.`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), GEMINI_TIMEOUT_MS);

  try {
    let response = await callGemini('gemini-2.5-flash', apiKey, prompt, controller.signal, true);

    // If auto-routing or upstream schema rejects legacy thinkingBudget on 400, retry cleanly without it
    if (response.status === 400 && !controller.signal.aborted) {
      response = await callGemini('gemini-3.5-flash-lite', apiKey, prompt, controller.signal, false);
    }

    if (!response.ok) {
      console.error(`Genie API upstream returned status ${response.status}`);
      return NextResponse.json({ responses: FALLBACK_RESPONSES });
    }

    const data = await response.json();
    const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    if (typeof raw !== 'string' || !raw.trim()) {
      return NextResponse.json({ responses: FALLBACK_RESPONSES });
    }

    const extracted = extractResponses(raw);
    if (!extracted) {
      return NextResponse.json({ responses: FALLBACK_RESPONSES });
    }

    return NextResponse.json({ responses: extracted });
  } catch {
    return NextResponse.json({ responses: FALLBACK_RESPONSES });
  } finally {
    clearTimeout(timeoutId);
  }
}
