/** Minimal async key-value interface the room server needs (Redis semantics, string values). */
export interface KV {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSeconds?: number): Promise<void>;
  del(key: string): Promise<void>;
  /** Set only if the key does not exist (used for short locks). Resolves to whether the key was set. */
  setNX(key: string, value: string, ttlMs: number): Promise<boolean>;
}

export type Env = Record<string, string | undefined>;

interface Entry {
  value: string;
  expiresAt: number | null;
}

/** In-process store for local dev and tests. */
export class MemoryStore implements KV {
  private readonly data = new Map<string, Entry>();

  private live(key: string): Entry | undefined {
    const entry = this.data.get(key);
    if (entry && entry.expiresAt !== null && entry.expiresAt <= Date.now()) {
      this.data.delete(key);
      return undefined;
    }
    return entry;
  }

  async get(key: string): Promise<string | null> {
    return this.live(key)?.value ?? null;
  }

  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    this.data.set(key, { value, expiresAt: ttlSeconds ? Date.now() + ttlSeconds * 1000 : null });
  }

  async del(key: string): Promise<void> {
    this.data.delete(key);
  }

  async setNX(key: string, value: string, ttlMs: number): Promise<boolean> {
    if (this.live(key)) return false;
    this.data.set(key, { value, expiresAt: Date.now() + ttlMs });
    return true;
  }
}

/** Upstash Redis over its REST API (one JSON command array per POST). */
export class UpstashStore implements KV {
  private readonly url: string;

  constructor(
    url: string,
    private readonly token: string,
    private readonly fetchImpl: typeof fetch = (input, init) => fetch(input, init),
  ) {
    this.url = url.replace(/\/+$/, '');
  }

  private async command(args: (string | number)[]): Promise<unknown> {
    const res = await this.fetchImpl(this.url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
    });
    const body = (await res.json().catch(() => ({}))) as { result?: unknown; error?: string };
    if (!res.ok || body.error) throw new Error(`Upstash ${String(args[0])} failed: ${body.error ?? res.status}`);
    return body.result ?? null;
  }

  async get(key: string): Promise<string | null> {
    const result = await this.command(['GET', key]);
    return typeof result === 'string' ? result : null;
  }

  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    await this.command(ttlSeconds ? ['SET', key, value, 'EX', ttlSeconds] : ['SET', key, value]);
  }

  async del(key: string): Promise<void> {
    await this.command(['DEL', key]);
  }

  async setNX(key: string, value: string, ttlMs: number): Promise<boolean> {
    return (await this.command(['SET', key, value, 'NX', 'PX', ttlMs])) === 'OK';
  }
}

interface MemoryHolder {
  __bloodRageMemoryStore?: MemoryStore;
}

/** Survives Vite's SSR module reloads so dev rooms are not lost when server code is re-evaluated. */
function sharedMemoryStore(): MemoryStore {
  const holder = globalThis as MemoryHolder;
  return (holder.__bloodRageMemoryStore ??= new MemoryStore());
}

/**
 * Upstash/Vercel KV when configured through env vars, an in-memory store outside production,
 * otherwise `null` (the handler then answers `storeNotConfigured`).
 *
 * The standard names are tried first. Vercel's storage integration lets you choose a custom prefix, so any
 * `<PREFIX>..._REST_..._URL` variable with a matching `..._TOKEN` sibling is accepted as well.
 */
export function getStore(env: Env): KV | null {
  const pairs: [string | undefined, string | undefined][] = [
    [env.UPSTASH_REDIS_REST_URL, env.UPSTASH_REDIS_REST_TOKEN],
    [env.KV_REST_API_URL, env.KV_REST_API_TOKEN],
  ];
  for (const [url, token] of pairs) {
    if (url && token) return new UpstashStore(url, token);
  }
  for (const [key, url] of Object.entries(env)) {
    if (!url || !/REST.*URL$/.test(key)) continue;
    const token = env[key.replace(/URL$/, 'TOKEN')];
    if (token) return new UpstashStore(url, token);
  }
  if (env.NODE_ENV !== 'production') return sharedMemoryStore();
  return null;
}

/**
 * Safe configuration check for `GET /api/room?diag`: reports which store would be used and the NAMES (never the
 * values) of storage-related variables the function can see.
 */
export function diagnoseStore(env: Env): { store: 'upstash' | 'memory' | 'none'; envNames: string[] } {
  const store = getStore(env);
  return {
    store: store instanceof UpstashStore ? 'upstash' : store ? 'memory' : 'none',
    envNames: Object.keys(env)
      .filter((k) => /REDIS|KV_|UPSTASH|STORAGE/i.test(k))
      .sort(),
  };
}
