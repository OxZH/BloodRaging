import { describe, expect, it } from 'vitest';
import room from '../netlify/functions/room.mts';

const post = (body: unknown) =>
  room(new Request('https://example.test/api/room', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) }));

describe('Netlify room function', () => {
  it('serves the room API (create → poll) as JSON', async () => {
    const res = await post({ op: 'create', name: 'Ragnar' });
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const created = (await res.json()) as { ok: boolean; token: string; room: { code: string; version: number } };
    expect(created.ok).toBe(true);
    const polled = await post({ op: 'poll', code: created.room.code, token: created.token, since: created.room.version });
    expect(((await polled.json()) as { changed: boolean }).changed).toBe(false);
  });

  it('rejects non-POST requests and malformed bodies', async () => {
    expect((await room(new Request('https://example.test/api/room'))).status).toBe(405);
    const bad = await post('{not json');
    expect(bad.status).toBe(400);
    expect(((await bad.json()) as { error: string }).error).toBe('badRequest');
  });
});
