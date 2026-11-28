/**
 * Relais minimal vers les API d'IA qui refusent les appels directs depuis un navigateur (CORS).
 * Il ne stocke rien : la clé de l'utilisateur est transmise telle quelle dans l'en-tête Authorization.
 * Seuls quelques hôtes et chemins sont autorisés, pour ne pas servir de proxy ouvert.
 */
export const UPSTREAMS: Record<string, string> = {
  groq: 'https://api.groq.com/openai/v1',
  cerebras: 'https://api.cerebras.ai/v1',
};
const PATHS = new Set(['chat/completions', 'models']);
const MAX_BODY = 256 * 1024;

/**
 * Origines autorisées : le site de l'app (et ses déploiements de prévisualisation Vercel), le poste local.
 * ALLOWED_ORIGINS (variable d'environnement, séparée par des virgules) remplace la liste par défaut.
 */
export function isAllowedOrigin(origin: string | null, allowed = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.ALLOWED_ORIGINS): boolean {
  if (!origin) return false;
  let host: string;
  try {
    host = new URL(origin).hostname;
  } catch {
    return false;
  }
  if (allowed) return allowed.split(',').some((o) => o.trim() && (o.trim() === origin || o.trim() === host));
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === 'another-trip-planner.vercel.app' ||
    /^another-trip-planner(-[a-z0-9-]+)?\.vercel\.app$/.test(host)
  );
}

/** Limite simple par adresse IP (mémoire de l'instance) : 40 requêtes par tranche de 5 minutes. */
const WINDOW_MS = 5 * 60 * 1000;
const LIMIT = 40;
const hits = new Map<string, { n: number; since: number }>();
export function rateLimited(ip: string, now = Date.now()): boolean {
  const h = hits.get(ip);
  if (!h || now - h.since > WINDOW_MS) {
    hits.set(ip, { n: 1, since: now });
    if (hits.size > 5000) hits.clear();
    return false;
  }
  h.n++;
  return h.n > LIMIT;
}

export async function relay(request: Request): Promise<Response> {
  const url = new URL(request.url);
  // Réservé à l'application : pas de relais ouvert pour d'autres sites ou des scripts.
  const origin = request.headers.get('origin') ?? request.headers.get('referer');
  if (!isAllowedOrigin(origin)) return json({ error: { message: 'Origine non autorisée.' } }, 403);
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'local';
  if (rateLimited(ip)) return json({ error: { message: 'Trop de requêtes : réessayez dans quelques minutes.' } }, 429);
  const provider = url.searchParams.get('provider') ?? '';
  const path = url.searchParams.get('path') ?? '';
  const base = UPSTREAMS[provider];
  if (!base || !PATHS.has(path)) return json({ error: { message: 'Fournisseur ou chemin non autorisé.' } }, 400);
  if (request.method !== 'GET' && request.method !== 'POST') return json({ error: { message: 'Méthode non autorisée.' } }, 405);
  const auth = request.headers.get('authorization');
  if (!auth?.startsWith('Bearer ')) return json({ error: { message: 'Clé API manquante.' } }, 401);

  let body: string | undefined;
  if (request.method === 'POST') {
    body = await request.text();
    if (body.length > MAX_BODY) return json({ error: { message: 'Requête trop volumineuse.' } }, 413);
  }
  const upstream = await fetch(`${base}/${path}`, {
    method: request.method,
    headers: { Authorization: auth, 'Content-Type': 'application/json' },
    body,
  });
  return new Response(await upstream.text(), {
    status: upstream.status,
    headers: { 'Content-Type': upstream.headers.get('content-type') ?? 'application/json', 'Cache-Control': 'no-store' },
  });
}

function json(data: unknown, status: number): Response {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
}
