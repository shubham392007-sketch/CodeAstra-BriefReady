interface CacheEntry<T> {
  data: T;
  updatedAt: number;
}

const cache = new Map<string, CacheEntry<unknown>>();
const inflight = new Map<string, Promise<unknown>>();

export function getCachedValue<T>(
  userId: string | undefined,
  key: string,
  maxAgeMs = 30_000
): T | undefined {
  if (!userId) return undefined;
  const fullKey = `${userId}:${key}`;
  const entry = cache.get(fullKey);
  if (!entry) return undefined;
  if (Date.now() - entry.updatedAt > maxAgeMs) {
    cache.delete(fullKey);
    return undefined;
  }
  return entry.data as T;
}

export function setCachedValue<T>(
  userId: string | undefined,
  key: string,
  data: T
): void {
  if (!userId) return;
  cache.set(`${userId}:${key}`, { data, updatedAt: Date.now() });
}

export function invalidateUserCache(userId?: string): void {
  if (!userId) {
    cache.clear();
    inflight.clear();
    return;
  }
  const prefix = `${userId}:`;
  for (const key of cache.keys()) {
    if (key.startsWith(prefix)) cache.delete(key);
  }
  for (const key of inflight.keys()) {
    if (key.startsWith(prefix)) inflight.delete(key);
  }
}

export async function fetchWithDedupe<T>(
  userId: string | undefined,
  key: string,
  fetcher: () => Promise<T>
): Promise<T> {
  const fullKey = `${userId || "anon"}:${key}`;
  const existing = inflight.get(fullKey) as Promise<T> | undefined;
  if (existing) return existing;

  const task = fetcher()
    .then((data) => {
      if (userId) {
        setCachedValue(userId, key, data);
      }
      return data;
    })
    .finally(() => {
      inflight.delete(fullKey);
    });

  inflight.set(fullKey, task);
  return task;
}
