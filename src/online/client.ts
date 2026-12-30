import type { ApiRequest, ApiResponse } from './protocol';

/** POST a request to the serverless room endpoint. Network failures become `{ok:false,error:'network'}`. */
export async function api(req: ApiRequest): Promise<ApiResponse> {
  try {
    const res = await fetch('/api/room', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req),
    });
    const text = await res.text();
    try {
      return JSON.parse(text) as ApiResponse;
    } catch {
      return { ok: false, error: res.status === 404 ? 'noApi' : 'badResponse' };
    }
  } catch {
    return { ok: false, error: 'network' };
  }
}
