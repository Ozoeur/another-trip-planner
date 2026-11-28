import type { Day, ExtraProviderId, Language, MealKind, Settings, Stop, Trip } from '../types';
import { HttpError, PROVIDERS, chatJson, listProviderModels, pickProviderModel, providerMeta } from './providers';
import { uid } from '../lib/id';
import { haversineKm } from '../lib/geo';
import {
  buildAlternativePrompt,
  buildDayPrompt,
  buildDaysPrompt,
  buildNearbyPrompt,
  maxDetourKm,
  nearbySchema,
  daysSchema,
  parseDaysResponse,
  buildMealPrompt,
  buildPlaceDetailsPrompt,
  daySchema,
  parseDayResponse,
  sanitizeStop,
  singleStopSchema,
  type ParsedDay,
} from './prompts';

export type AiErrorCode = 'NO_KEY' | 'QUOTA' | 'INVALID_KEY' | 'BAD_RESPONSE' | 'NETWORK' | 'ABORTED';

export interface CallOptions {
  /** Prévenu quand on passe au fournisseur suivant. */
  onFallback?: (label: string) => void;
  /** Annulation (bouton « Arrêter »). */
  signal?: AbortSignal;
  /** Texte reçu au fil de l'eau (Gemini en flux), pour afficher les étapes dès qu'elles arrivent. */
  onText?: (text: string) => void;
}

export class AiError extends Error {
  constructor(public code: AiErrorCode, message?: string) {
    super(message ?? code);
  }
}

/** API REST Gemini (v1beta) appelée directement : pas de bibliothèque à télécharger (≈ 390 Ko de moins). */
const GEMINI_API = 'https://generativelanguage.googleapis.com/v1beta';

/** Erreur HTTP de l'API Gemini, au format attendu par classify() (status + message JSON). */
class GeminiHttpError extends Error {
  constructor(public status: number, body: string) {
    super(body || `HTTP ${status}`);
  }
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

/**
 * Réflexion minimale : pour planifier une journée, la réflexion par défaut des modèles Flash
 * double ou triple le temps de réponse sans gain visible.
 */
export function thinkingFor(model: string): Record<string, unknown> | undefined {
  if (/gemini-(1\.|2\.0)/.test(model)) return undefined;
  if (/gemini-2\.5/.test(model)) return /pro/.test(model) ? { thinkingBudget: 128 } : { thinkingBudget: 0 };
  return { thinkingLevel: /pro/.test(model) ? 'LOW' : 'MINIMAL' };
}
/** Modèles qui refusent le réglage de réflexion (mémorisé pour la session). */
const noThinking = new Set<string>();

async function callModel(apiKey: string, model: string, prompt: string, schema: unknown, structured: boolean, opts: CallOptions = {}): Promise<string> {
  const text = structured
    ? prompt
    : `${prompt}\n\nRespond ONLY with a JSON object that follows this JSON schema (no markdown, no comments):\n${JSON.stringify(schema)}`;
  const base: Record<string, unknown> = structured
    ? { responseMimeType: 'application/json', responseJsonSchema: schema, temperature: 0.7 }
    : { responseMimeType: 'application/json', temperature: 0.7 };
  const run = async (generationConfig: Record<string, unknown>) => {
    const stream = !!opts.onText;
    const url = `${GEMINI_API}/models/${encodeURIComponent(model)}:${stream ? 'streamGenerateContent?alt=sse' : 'generateContent'}`;
    const res = await fetch(url, {
      method: 'POST',
      signal: opts.signal,
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text }] }], generationConfig }),
    });
    if (!res.ok) throw new GeminiHttpError(res.status, await res.text());
    type Chunk = { candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[] };
    const partsText = (c: Chunk) =>
      (c.candidates?.[0]?.content?.parts ?? [])
        .filter((p) => !p.thought)
        .map((p) => p.text ?? '')
        .join('');
    if (!stream) return partsText((await res.json()) as Chunk).trim();
    // Flux SSE : lignes « data: {…} », chaque morceau complète le texte.
    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let out = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let nl: number;
      while ((nl = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, nl).trim();
        buffer = buffer.slice(nl + 1);
        if (!line.startsWith('data:')) continue;
        try {
          out += partsText(JSON.parse(line.slice(5)) as Chunk);
          opts.onText!(out);
        } catch {
          /* ligne incomplète */
        }
      }
    }
    return out.trim();
  };
  const thinking = noThinking.has(model) ? undefined : thinkingFor(model);
  let out: string;
  try {
    out = await run(thinking ? { ...base, thinkingConfig: thinking } : base);
  } catch (err) {
    if (!thinking || opts.signal?.aborted || !/thinking/i.test(errorDetail(err))) throw err;
    noThinking.add(model); // réglage refusé par ce modèle : on réessaie sans
    out = await run(base);
  }
  if (!out) throw new AiError('BAD_RESPONSE', `${model}: réponse vide`);
  return extractJson(out);
}

/* ---------- Chaîne de fournisseurs ---------- */

export interface Attempt {
  provider: 'gemini' | ExtraProviderId;
  label: string;
  model: string;
}

/** Ordre d'essai : Gemini (principal puis secours), puis chaque fournisseur qui a une clé. */
export function buildChain(settings: Settings): Attempt[] {
  const chain: Attempt[] = [];
  if (resolveApiKey(settings)) {
    [settings.model, settings.fallbackModel]
      .map((m) => m.trim())
      .filter((m, i, a) => m && a.indexOf(m) === i)
      .forEach((model) => chain.push({ provider: 'gemini', label: 'Gemini', model }));
  }
  PROVIDERS.forEach((meta) => {
    const p = settings.providers?.[meta.id];
    if (p?.apiKey.trim()) chain.push({ provider: meta.id, label: meta.label, model: p.model.trim() || meta.defaultModel });
  });
  return chain;
}

/* Pause des fournisseurs dont le quota est atteint, pour ne pas gaspiller d'appels. */
const COOLDOWN_KEY = 'atp.cooldown.v1';
function cooldowns(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(COOLDOWN_KEY) ?? '{}');
  } catch {
    return {};
  }
}
const attemptKey = (a: Attempt) => `${a.provider}:${a.model}`;
export function isCoolingDown(a: Attempt, now = Date.now()): boolean {
  return (cooldowns()[attemptKey(a)] ?? 0) > now;
}

/** Durée de pause selon le message de quota : délai indiqué, sinon 1 h pour un quota journalier, 2 min sinon. */
export function cooldownMs(message: string): number {
  const retry = message.match(/retry(?:Delay)?[^0-9]{0,20}(\d+(?:\.\d+)?)\s*s/i) ?? message.match(/try again in\s*(?:(\d+)m)?\s*(\d+(?:\.\d+)?)s/i);
  if (retry) {
    const secs = retry.length > 2 && retry[2] ? Number(retry[1] ?? 0) * 60 + Number(retry[2]) : Number(retry[1]);
    if (Number.isFinite(secs) && secs > 0) return Math.min(secs, 3600) * 1000 + 2000;
  }
  if (/per ?day|daily|PerDay|RPD|tokens per day/i.test(message)) return 60 * 60 * 1000;
  return 2 * 60 * 1000;
}
function markCooldown(a: Attempt, message: string) {
  try {
    const all = cooldowns();
    const now = Date.now();
    Object.keys(all).forEach((k) => all[k] < now && delete all[k]);
    all[attemptKey(a)] = now + cooldownMs(message);
    localStorage.setItem(COOLDOWN_KEY, JSON.stringify(all));
  } catch {
    /* stockage indisponible */
  }
}

function classifyProvider(err: unknown): AiError {
  if (err instanceof AiError) return err;
  if (err instanceof HttpError) {
    const detail = errorDetail({ message: err.message });
    if (err.status === 429 || /rate limit|quota|RESOURCE_EXHAUSTED/i.test(err.message)) return new AiError('QUOTA', detail);
    if (err.status === 401 || err.status === 403) return new AiError('INVALID_KEY', detail);
    return new AiError('BAD_RESPONSE', detail);
  }
  return classify(err);
}

const isModelMissing = (m: string) => /not found|is not supported|no longer available|does not exist|model_not_found|decommissioned|invalid model/i.test(m);

async function runAttempt(settings: Settings, a: Attempt, prompt: string, schema: unknown, opts: CallOptions = {}): Promise<string> {
  if (a.provider === 'gemini') {
    const key = resolveApiKey(settings);
    try {
      return await callModel(key, a.model, prompt, schema, true, opts);
    } catch (err) {
      const e = classify(err);
      if (e.code !== 'BAD_RESPONSE' || isModelMissing(e.message) || opts.signal?.aborted) throw err;
      return callModel(key, a.model, prompt, schema, false, opts); // schéma refusé : réessai en texte
    }
  }
  const meta = providerMeta(a.provider);
  const key = settings.providers[a.provider].apiKey.trim();
  try {
    const text = extractJson(await chatJson(meta, key, a.model, prompt, schema, opts.signal));
    opts.onText?.(text);
    return text;
  } catch (err) {
    if (opts.signal?.aborted) throw err;
    // Modèle retiré : on prend un modèle disponible chez ce fournisseur.
    if (err instanceof HttpError && (err.status === 404 || isModelMissing(err.message))) {
      const alt = pickProviderModel(meta, await listProviderModels(meta, key));
      if (alt && alt !== a.model) return extractJson(await chatJson(meta, key, alt, prompt, schema, opts.signal));
    }
    throw err;
  }
}

/**
 * Appel JSON à travers la chaîne de fournisseurs. Passe au suivant en cas de quota, de clé refusée,
 * de modèle introuvable ou de réponse illisible. `parse` valide la réponse.
 */
async function generateJson<T>(
  settings: Settings,
  prompt: string,
  schema: unknown,
  parse: (text: string) => T,
  opts: CallOptions = {},
): Promise<T> {
  const chain = buildChain(settings);
  if (!chain.length) throw new AiError('NO_KEY');
  // Les fournisseurs en pause passent en dernier (au cas où tous le seraient).
  const ordered = [...chain.filter((a) => !isCoolingDown(a)), ...chain.filter((a) => isCoolingDown(a))];
  const errors: AiError[] = [];
  for (const [i, a] of ordered.entries()) {
    if (i > 0 && isCoolingDown(a) && errors.length) break; // inutile d'insister : déjà en pause
    if (opts.signal?.aborted) throw new AiError('ABORTED');
    if (i > 0) opts.onFallback?.(`${a.label} (${a.model})`);
    try {
      return parse(await runAttempt(settings, a, prompt, schema, opts));
    } catch (err) {
      if (opts.signal?.aborted) throw new AiError('ABORTED');
      const e = a.provider === 'gemini' ? classify(err) : classifyProvider(err);
      console.error(`[IA] ${a.label} ${a.model}`, err);
      if (e.code === 'QUOTA') markCooldown(a, `${e.message} ${(err as Error)?.message ?? ''}`);
      if (e.code === 'NETWORK' && a.provider === 'gemini' && ordered.length === 1) throw e;
      errors.push(new AiError(e.code, `${a.label} ${a.model} : ${e.message}`));
    }
  }
  if (errors.length && errors.every((e) => e.code === 'QUOTA')) {
    throw new AiError('QUOTA', errors.map((e) => e.message).join('\n'));
  }
  if (!errors.length) {
    throw new AiError('QUOTA', chain.map((a) => `${a.label} ${a.model}`).join(', '));
  }
  throw errors.find((e) => e.code !== 'QUOTA') ?? errors[errors.length - 1];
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

/** Teste chaque fournisseur configuré (bouton « Tester » des Réglages). */
export async function testModels(settings: Settings): Promise<{ model: string; ok: boolean; message: string }[]> {
  const chain = buildChain(settings);
  if (!chain.length) throw new AiError('NO_KEY');
  const schema = { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'] };
  return Promise.all(
    chain.map(async (a) => {
      const name = `${a.label} · ${a.model}`;
      try {
        JSON.parse(await runAttempt(settings, a, 'Reply with {"ok": true}.', schema));
        return { model: name, ok: true, message: 'OK' };
      } catch (err) {
        const e = a.provider === 'gemini' ? classify(err) : classifyProvider(err);
        if (e.code === 'QUOTA') markCooldown(a, e.message);
        return { model: name, ok: false, message: `${e.code} — ${e.message}` };
      }
    }),
  );
}

export async function generateDay(
  settings: Settings,
  trip: Trip,
  dayIndex: number,
  exclude: string[],
  opts: CallOptions & { instructions?: string } = {},
): Promise<ParsedDay> {
  const prompt = buildDayPrompt({ trip, dayIndex, language: settings.language, exclude, instructions: opts.instructions });
  return generateJson(settings, prompt, daySchema, (text) => parseDayResponse(text, () => uid('stop')), opts);
}

/** Plusieurs journées en un seul appel. Renvoie celles qui sont exploitables. */
export async function generateDays(
  settings: Settings,
  trip: Trip,
  indices: number[],
  exclude: string[],
  opts: CallOptions & { instructions?: string } = {},
): Promise<Map<number, ParsedDay>> {
  if (indices.length === 1) return new Map([[indices[0], await generateDay(settings, trip, indices[0], exclude, opts)]]);
  const prompt = buildDaysPrompt(trip, indices, settings.language, exclude);
  return generateJson(settings, prompt, daysSchema, (text) => parseDaysResponse(text, indices, () => uid('stop')), opts);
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

/**
 * Étapes à proximité, à insérer après `stop` : triées par détour, celles qui s'éloignent trop sont écartées
 * (on garde au moins la plus proche).
 */
export async function suggestNearby(
  settings: Settings,
  trip: Trip,
  day: Day,
  stop: Stop,
  exclude: string[],
  freeMin?: number,
): Promise<(Stop & { detourKm: number })[]> {
  const idx = day.stops.findIndex((s) => s.id === stop.id);
  const next = day.stops.slice(idx + 1).find((s) => !s.placeholder) ?? day.end;
  const raw = await generateJson(settings, buildNearbyPrompt(trip, day, stop, settings.language, exclude, freeMin), nearbySchema, (text) => {
    const data = JSON.parse(text) as { suggestions?: unknown[] };
    const list = (data.suggestions ?? []).map((r) => sanitizeStop(r, () => uid('stop'))).filter((x): x is Stop => !!x);
    if (!list.length) throw new AiError('BAD_RESPONSE', 'aucune suggestion exploitable');
    return list;
  });
  const lower = new Set(exclude.map((n) => n.toLowerCase()));
  const scored = raw
    .filter((s) => !lower.has(s.name.toLowerCase()))
    .map((s) => ({
      ...s,
      meal: s.meal && s.category !== 'cafe' ? s.meal : undefined,
      detourKm: next ? Math.max(0, haversineKm(stop, s) + haversineKm(s, next) - haversineKm(stop, next)) : haversineKm(stop, s),
    }))
    .sort((a, b) => a.detourKm - b.detourKm);
  const limit = maxDetourKm(trip.mode === 'roadtrip' ? 'car' : trip.options.transport) * 1.5;
  const ok = scored.filter((s) => s.detourKm <= limit);
  return ok.length ? ok : scored.slice(0, 1);
}
