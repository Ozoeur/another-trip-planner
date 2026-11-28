import type { GoogleGenAI } from '@google/genai';
import type { Day, Language, MealKind, Settings, Stop, Trip } from '../types';
import { uid } from '../lib/id';
import {
  buildAlternativePrompt,
  buildDayPrompt,
  buildMealPrompt,
  buildPlaceDetailsPrompt,
  daySchema,
  parseDayResponse,
  sanitizeStop,
  singleStopSchema,
  type ParsedDay,
} from './prompts';

export type AiErrorCode = 'NO_KEY' | 'QUOTA' | 'INVALID_KEY' | 'BAD_RESPONSE' | 'NETWORK';

export class AiError extends Error {
  constructor(public code: AiErrorCode, message?: string) {
    super(message ?? code);
  }
}

let cached: { key: string; client: GoogleGenAI } | null = null;
/** Le SDK est chargé à la demande pour alléger le premier affichage. */
async function client(apiKey: string): Promise<GoogleGenAI> {
  if (!cached || cached.key !== apiKey) {
    const { GoogleGenAI } = await import('@google/genai');
    cached = { key: apiKey, client: new GoogleGenAI({ apiKey }) };
  }
  return cached.client;
}

export function resolveApiKey(settings: Settings): string {
  return settings.apiKey.trim() || (import.meta.env.VITE_GEMINI_API_KEY as string | undefined)?.trim() || '';
}

function classify(err: unknown): AiError {
  if (err instanceof AiError) return err;
  const e = err as { status?: number; message?: string };
  const msg = e?.message ?? String(err);
  if (e?.status === 429 || /429|RESOURCE_EXHAUSTED|quota/i.test(msg)) return new AiError('QUOTA', msg);
  if (e?.status === 400 && /API key/i.test(msg)) return new AiError('INVALID_KEY', msg);
  if (e?.status === 401 || e?.status === 403 || /API_KEY_INVALID|permission/i.test(msg)) return new AiError('INVALID_KEY', msg);
  if (/fetch|network|Failed to fetch/i.test(msg)) return new AiError('NETWORK', msg);
  return new AiError('BAD_RESPONSE', msg);
}

/** Appel JSON structuré, avec bascule sur le modèle de secours en cas de quota ou de modèle indisponible. */
async function generateJson(settings: Settings, prompt: string, schema: unknown, onFallback?: () => void): Promise<string> {
  const apiKey = resolveApiKey(settings);
  if (!apiKey) throw new AiError('NO_KEY');
  const models = [settings.model, settings.fallbackModel].filter((m, i, a) => m && a.indexOf(m) === i);
  let lastError: AiError | null = null;
  for (const [i, model] of models.entries()) {
    try {
      const res = await (await client(apiKey)).models.generateContent({
        model,
        contents: prompt,
        config: { responseMimeType: 'application/json', responseJsonSchema: schema, temperature: 0.7 },
      });
      const text = res.text?.trim();
      if (!text) throw new AiError('BAD_RESPONSE', 'empty');
      return text;
    } catch (err) {
      lastError = classify(err);
      const status = (err as { status?: number })?.status;
      const retryable = lastError.code === 'QUOTA' || status === 404 || status === 503 || status === 500;
      if (!retryable || i === models.length - 1) throw lastError;
      onFallback?.();
    }
  }
  throw lastError ?? new AiError('BAD_RESPONSE');
}

export async function generateDay(
  settings: Settings,
  trip: Trip,
  dayIndex: number,
  exclude: string[],
  onFallback?: () => void,
): Promise<ParsedDay> {
  const prompt = buildDayPrompt({ trip, dayIndex, language: settings.language, exclude });
  const text = await generateJson(settings, prompt, daySchema, onFallback);
  try {
    return parseDayResponse(text, () => uid('stop'));
  } catch {
    throw new AiError('BAD_RESPONSE');
  }
}

function parseSingle(text: string): Stop {
  let stop: Stop | null = null;
  try {
    stop = sanitizeStop(JSON.parse(text), () => uid('stop'));
  } catch {
    /* handled below */
  }
  if (!stop) throw new AiError('BAD_RESPONSE');
  return stop;
}

export async function generateAlternative(settings: Settings, trip: Trip, day: Day, stop: Stop, exclude: string[]): Promise<Stop> {
  const text = await generateJson(settings, buildAlternativePrompt(trip, day, stop, settings.language, exclude), singleStopSchema);
  return parseSingle(text);
}

export async function suggestMeal(
  settings: Settings,
  trip: Trip,
  near: { lat: number; lng: number },
  meal: MealKind,
  exclude: string[],
  city?: string,
): Promise<Stop> {
  const text = await generateJson(settings, buildMealPrompt(trip, near, meal, settings.language, exclude, city), singleStopSchema);
  const stop = parseSingle(text);
  return { ...stop, meal };
}

export async function getPlaceDetails(settings: Settings, placeName: string, city: string): Promise<Stop> {
  const text = await generateJson(settings, buildPlaceDetailsPrompt(placeName, city, settings.language as Language), singleStopSchema);
  return { ...parseSingle(text), meal: undefined };
}
