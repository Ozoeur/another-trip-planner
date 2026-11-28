// Fonction Vercel : /api/llm?provider=groq&path=chat/completions
import { relay } from './_relay';

export function GET(request: Request) {
  return relay(request);
}

export function POST(request: Request) {
  return relay(request);
}
