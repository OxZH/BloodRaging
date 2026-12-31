import { diagnoseStore, getStore } from '../../server/store';
import { handleRequest } from '../../server/room';
import type { ApiRequest } from '../../src/online/protocol';

/** Largest request body we accept (the real payloads are a few hundred bytes). */
const MAX_BODY_CHARS = 64 * 1024;

function json(status: number, body: unknown, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra },
  });
}

/**
 * Netlify Function (v2) serving `POST /api/room` — same room API as the Vercel `api/room.js` handler.
 * Needs the env vars UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN (or KV_REST_API_URL + KV_REST_API_TOKEN).
 */
export default async function room(req: Request): Promise<Response> {
  if (req.method === 'GET' && new URL(req.url).searchParams.has('diag')) return json(200, diagnoseStore(process.env));
  if (req.method !== 'POST') return json(405, { ok: false, error: 'badRequest' }, { Allow: 'POST' });

  const store = getStore(process.env);
  if (!store) return json(503, { ok: false, error: 'storeNotConfigured' });

  let payload: unknown;
  try {
    const text = await req.text();
    if (text.length > MAX_BODY_CHARS) return json(400, { ok: false, error: 'badRequest' });
    payload = JSON.parse(text);
  } catch {
    return json(400, { ok: false, error: 'badRequest' });
  }

  const result = await handleRequest(payload as ApiRequest, store);
  return json(result.status, result.body);
}

export const config = { path: '/api/room' };
