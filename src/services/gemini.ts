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
    cached = { key: apiKey, client: new GoogleGenAI({ apiKey, apiVersion: 'v1beta' }) };
  }
  return cached.client;
}

export function resolveApiKey(settings: Settings): string {
  return settings.apiKey.trim() || (import.meta.env.VITE_GEMINI_API_KEY as string | undefined)?.trim() || '';
}

/** Extrait le message lisible d'une erreur de l'API Gemini (souvent du JSON dans le message). */
export function errorDetail(err: unknown): string {
  const raw = (err as { message?: string })?.message ?? String(err);
  try {
    const json = JSON.parse(raw.slice(raw.indexOf('{')));
    const m = json?.error?.message ?? json?.message;
    if (typeof m === 'string') return m.split('\n')[0].slice(0, 220);
  } catch {
    /* pas du JSON */
  }
  return raw.split('\n')[0].slice(0, 220);
}

function statusOf(err: unknown): number | undefined {
  const e = err as { status?: number; code?: number; message?: string };
  if (typeof e?.status === 'number') return e.status;
  if (typeof e?.code === 'number') return e.code;
  const m = e?.message?.match(/"code":\s*(\d{3})/) ?? e?.message?.match(/\b(4\d\d|5\d\d)\b/);
  return m ? Number(m[1]) : undefined;
}

function classify(err: unknown): AiError {
  if (err instanceof AiError) return err;
  const msg = (err as { message?: string })?.message ?? String(err);
  const status = statusOf(err);
  const detail = errorDetail(err);
  if (status === 429 || /RESOURCE_EXHAUSTED/i.test(msg)) return new AiError('QUOTA', detail);
  if (/API key not valid|API_KEY_INVALID|API key expired/i.test(msg) || status === 401 || status === 403) return new AiError('INVALID_KEY', detail);
  if (status === undefined && /fetch|network/i.test(msg)) return new AiError('NETWORK', detail);
  return new AiError('BAD_RESPONSE', detail);
}

/** Nettoie une réponse texte : retire les blocs ```json et garde l'objet JSON. */
export function extractJson(text: string): string {
  const t = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  const first = t.indexOf('{');
  const last = t.lastIndexOf('}');
  return first >= 0 && last > first ? t.slice(first, last + 1) : t;
}

async function callModel(apiKey: string, model: string, prompt: string, schema: unknown, structured: boolean): Promise<string> {
  const ai = await client(apiKey);
  const res = await ai.models.generateContent({
    model,
    contents: structured
      ? prompt
      : `${prompt}\n\nRespond ONLY with a JSON object that follows this JSON schema (no markdown, no comments):\n${JSON.stringify(schema)}`,
    config: structured
      ? { responseMimeType: 'application/json', responseJsonSchema: schema, temperature: 0.7 }
      : { responseMimeType: 'application/json', temperature: 0.7 },
  });
  const text = res.text?.trim();
  if (!text) throw new AiError('BAD_RESPONSE', `${model}: réponse vide`);
  return extractJson(text);
}

/**
 * Appel JSON avec plusieurs filets de sécurité :
 * 1. sortie structurée (schéma) ; 2. si le schéma est refusé ou la réponse illisible, même modèle sans schéma ;
 * 3. modèle de secours en cas de quota, de modèle indisponible ou d'échec.
 * `parse` valide la réponse : si elle lève une erreur, on passe à la tentative suivante.
 */
async function generateJson<T>(
  settings: Settings,
  prompt: string,
  schema: unknown,
  parse: (text: string) => T,
  onFallback?: () => void,
): Promise<T> {
  const apiKey = resolveApiKey(settings);
  if (!apiKey) throw new AiError('NO_KEY');
  const models = [settings.model, settings.fallbackModel].map((m) => m.trim()).filter((m, i, a) => m && a.indexOf(m) === i);
  const errors: AiError[] = [];
  for (const [i, model] of models.entries()) {
    for (const structured of [true, false]) {
      try {
        return parse(await callModel(apiKey, model, prompt, schema, structured));
      } catch (err) {
        const e = classify(err);
        console.error(`[Gemini] ${model} (${structured ? 'schéma' : 'texte'})`, err);
        errors.push(new AiError(e.code, `${model} : ${e.message}`));
        if (e.code === 'INVALID_KEY' || e.code === 'NETWORK') throw errors[errors.length - 1];
        // Quota ou modèle indisponible : inutile de réessayer ce modèle sans schéma.
        if (e.code === 'QUOTA' || /not found|is not supported|no longer available/i.test(e.message)) break;
      }
    }
    if (i < models.length - 1) onFallback?.();
  }
  // Modèles introuvables : on cherche un modèle disponible pour cette clé et on réessaie une fois.
  if (errors.length && errors.every((e) => /not found|is not supported|no longer available/i.test(e.message))) {
    try {
      const available = await listModels(apiKey);
      const tried = new Set(models);
      const alt = [pickFlashModel(available), pickFlashModel(available, true)].find((m) => m && !tried.has(m));
      if (alt) {
        onFallback?.();
        return parse(await callModel(apiKey, alt, prompt, schema, true));
      }
    } catch (err) {
      errors.push(classify(err));
    }
  }
  // Toutes les tentatives ont échoué : on remonte l'erreur la plus parlante (quota en priorité).
  const quota = errors.find((e) => e.code === 'QUOTA');
  if (quota && errors.every((e) => e.code === 'QUOTA')) throw quota;
  throw errors.find((e) => e.code !== 'QUOTA') ?? errors[errors.length - 1] ?? new AiError('BAD_RESPONSE');
}

export interface ModelInfo {
  id: string;
  label: string;
}

/** Modèles Gemini texte disponibles pour cette clé (API v1beta). */
export async function listModels(apiKey: string): Promise<ModelInfo[]> {
  const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', {
    headers: { 'x-goog-api-key': apiKey },
  });
  if (!res.ok) throw classify({ status: res.status, message: await res.text() });
  const data = (await res.json()) as { models?: { name: string; displayName?: string; supportedGenerationMethods?: string[] }[] };
  return (data.models ?? [])
    .filter((m) => m.supportedGenerationMethods?.includes('generateContent'))
    .map((m) => ({ id: m.name.replace(/^models\//, ''), label: m.displayName ?? m.name }))
    .filter((m) => /gemini/i.test(m.id) && !/embed|image|tts|audio|live|vision|robotics|computer-use|native/i.test(m.id));
}

/** Choisit le meilleur modèle « flash » disponible (le plus récent, stable de préférence). */
export function pickFlashModel(models: ModelInfo[], lite = false): string | undefined {
  const version = (id: string) => Number(id.match(/gemini-(\d+(?:\.\d+)?)/)?.[1] ?? 0);
  const candidates = models
    .map((m) => m.id)
    .filter((id) => /flash/.test(id) && (lite ? /lite/.test(id) : !/lite/.test(id)))
    .sort((a, b) => {
      const alias = (id: string) => (/-latest$/.test(id) ? 1 : 0);
      const preview = (id: string) => (/preview|exp/.test(id) ? 1 : 0);
      return alias(b) - alias(a) || preview(a) - preview(b) || version(b) - version(a);
    });
  return candidates[0];
}

/** Teste la clé sur chaque modèle configuré (bouton « Tester » des Réglages). */
export async function testModels(settings: Settings): Promise<{ model: string; ok: boolean; message: string }[]> {
  const apiKey = resolveApiKey(settings);
  if (!apiKey) throw new AiError('NO_KEY');
  const models = [settings.model, settings.fallbackModel].map((m) => m.trim()).filter((m, i, a) => m && a.indexOf(m) === i);
  const schema = { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'] };
  const results = [];
  for (const model of models) {
    try {
      const text = await callModel(apiKey, model, 'Reply with {"ok": true}.', schema, true);
      JSON.parse(text);
      results.push({ model, ok: true, message: 'OK' });
    } catch (err) {
      const e = classify(err);
      results.push({ model, ok: false, message: `${e.code} — ${e.message}` });
    }
  }
  return results;
}

export async function generateDay(
  settings: Settings,
  trip: Trip,
  dayIndex: number,
  exclude: string[],
  onFallback?: () => void,
): Promise<ParsedDay> {
  const prompt = buildDayPrompt({ trip, dayIndex, language: settings.language, exclude });
  return generateJson(settings, prompt, daySchema, (text) => parseDayResponse(text, () => uid('stop')), onFallback);
}

function parseSingle(text: string): Stop {
  const stop = sanitizeStop(JSON.parse(text), () => uid('stop'));
  if (!stop) throw new AiError('BAD_RESPONSE', 'étape sans nom ou coordonnées');
  return stop;
}

export async function generateAlternative(settings: Settings, trip: Trip, day: Day, stop: Stop, exclude: string[]): Promise<Stop> {
  return generateJson(settings, buildAlternativePrompt(trip, day, stop, settings.language, exclude), singleStopSchema, parseSingle);
}

export async function suggestMeal(
  settings: Settings,
  trip: Trip,
  near: { lat: number; lng: number },
  meal: MealKind,
  exclude: string[],
  city?: string,
): Promise<Stop> {
  const stop = await generateJson(settings, buildMealPrompt(trip, near, meal, settings.language, exclude, city), singleStopSchema, parseSingle);
  return { ...stop, meal };
}

export async function getPlaceDetails(settings: Settings, placeName: string, city: string): Promise<Stop> {
  const stop = await generateJson(settings, buildPlaceDetailsPrompt(placeName, city, settings.language as Language), singleStopSchema, parseSingle);
  return { ...stop, meal: undefined };
}
