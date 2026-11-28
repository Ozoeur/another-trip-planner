/**
 * Fournisseurs d'IA de secours, tous compatibles avec l'API OpenAI (chat/completions)
 * et dotés d'une offre gratuite. Groq et Cerebras refusent les appels directs depuis
 * le navigateur : ils passent par la fonction Vercel /api/llm.
 */
import type { ExtraProviderId } from '../types';
export type { ExtraProviderId };

export interface ProviderMeta {
  id: ExtraProviderId;
  label: string;
  /** Page où créer une clé gratuite. */
  keyUrl: string;
  defaultModel: string;
  /** Ordre de préférence pour choisir un modèle disponible si le modèle configuré n'existe plus. */
  preferred: RegExp[];
  /** Appel direct (CORS autorisé) ou via le relais Vercel. */
  direct?: string;
  extraHeaders?: Record<string, string>;
}

export const PROVIDERS: ProviderMeta[] = [
  {
    id: 'groq',
    label: 'Groq',
    keyUrl: 'https://console.groq.com/keys',
    defaultModel: 'openai/gpt-oss-120b',
    preferred: [/gpt-oss-120b/, /llama-3\.3-70b/, /llama-4/, /qwen/, /gpt-oss/],
  },
  {
    id: 'cerebras',
    label: 'Cerebras',
    keyUrl: 'https://cloud.cerebras.ai/',
    defaultModel: 'gpt-oss-120b',
    preferred: [/gpt-oss-120b/, /llama-3\.3-70b/, /qwen-3/, /llama/],
  },
  {
    id: 'mistral',
    label: 'Mistral',
    keyUrl: 'https://console.mistral.ai/api-keys',
    defaultModel: 'mistral-small-latest',
    preferred: [/^mistral-small-latest$/, /^mistral-medium-latest$/, /^mistral-large-latest$/, /small/],
    direct: 'https://api.mistral.ai/v1',
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    keyUrl: 'https://openrouter.ai/settings/keys',
    defaultModel: 'openrouter/free',
    preferred: [/^openrouter\/free$/, /:free$/],
    direct: 'https://openrouter.ai/api/v1',
    extraHeaders: { 'X-Title': 'Another Trip Planner' },
  },
];

export const providerMeta = (id: ExtraProviderId) => PROVIDERS.find((p) => p.id === id)!;

function endpoint(meta: ProviderMeta, path: 'chat/completions' | 'models'): string {
  if (meta.direct) return `${meta.direct}/${path}`;
  const base = import.meta.env.BASE_URL.replace(/\/$/, '');
  return `${base}/api/llm?provider=${meta.id}&path=${encodeURIComponent(path)}`;
}

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function request(meta: ProviderMeta, apiKey: string, path: 'chat/completions' | 'models', body?: unknown, signal?: AbortSignal): Promise<unknown> {
  const res = await fetch(endpoint(meta, path), {
    signal,
    method: body ? 'POST' : 'GET',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...meta.extraHeaders,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new HttpError(res.status, text || res.statusText);
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(502, `Réponse illisible du relais (${text.slice(0, 80)})`);
  }
}

/** Appel chat/completions en mode JSON. Si le mode JSON est refusé, réessaie sans. */
export async function chatJson(meta: ProviderMeta, apiKey: string, model: string, prompt: string, schema: unknown, signal?: AbortSignal): Promise<string> {
  const messages = [
    {
      role: 'system',
      content: 'You are a travel planning assistant. You always answer with a single valid JSON object and nothing else.',
    },
    {
      role: 'user',
      content: `${prompt}\n\nAnswer ONLY with a JSON object that follows this JSON schema (no markdown, no comments):\n${JSON.stringify(schema)}`,
    },
  ];
  // gpt-oss raisonne beaucoup par défaut : effort minimal, bien plus rapide.
  let reasoning = /gpt-oss/.test(model);
  const run = (jsonMode: boolean) =>
    request(
      meta,
      apiKey,
      'chat/completions',
      {
        model,
        messages,
        temperature: 0.7,
        ...(jsonMode ? { response_format: { type: 'json_object' } } : {}),
        ...(reasoning ? { reasoning_effort: 'low' } : {}),
      },
      signal,
    );
  const runJson = async () => {
    try {
      return await run(true);
    } catch (err) {
      if (err instanceof HttpError && err.status === 400 && /response_format|json/i.test(err.message)) return run(false);
      throw err;
    }
  };
  let data: unknown;
  try {
    data = await runJson();
  } catch (err) {
    if (!(reasoning && err instanceof HttpError && err.status === 400 && /reasoning/i.test(err.message))) throw err;
    reasoning = false;
    data = await runJson();
  }
  const content = (data as { choices?: { message?: { content?: string } }[] })?.choices?.[0]?.message?.content;
  if (!content?.trim()) throw new HttpError(502, `${model} : réponse vide`);
  return content;
}

export async function listProviderModels(meta: ProviderMeta, apiKey: string): Promise<string[]> {
  const data = (await request(meta, apiKey, 'models')) as { data?: { id: string }[] };
  const ids = (data.data ?? []).map((m) => m.id).filter((id) => !/whisper|tts|embed|guard|vision|audio|image|moderation|ocr/i.test(id));
  if (meta.id === 'openrouter') return ['openrouter/free', ...ids.filter((id) => id.endsWith(':free'))];
  return ids;
}

/** Choisit un modèle disponible selon les préférences du fournisseur. */
export function pickProviderModel(meta: ProviderMeta, available: string[]): string | undefined {
  for (const re of meta.preferred) {
    const hit = available.find((id) => re.test(id));
    if (hit) return hit;
  }
  return available[0];
}
