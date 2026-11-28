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

export async function relay(request: Request): Promise<Response> {
  const url = new URL(request.url);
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
