import { ApiError } from '@/api/client';

const PREFIX = 'ek:cache:';

/**
 * Remember the last good answer for a read, and serve it if the network is unreachable.
 * This is what lets the app shell open at an event with no signal. It is only a fallback: online, the live answer wins.
 */
export async function withOfflineCache<T>(key: string, fn: () => Promise<T>): Promise<T> {
  try {
    const value = await fn();
    try { localStorage.setItem(PREFIX + key, JSON.stringify(value)); } catch { /* storage full or unavailable */ }
    return value;
  } catch (e) {
    if (e instanceof ApiError && e.status === 0) {
      try {
        const raw = localStorage.getItem(PREFIX + key);
        if (raw) return JSON.parse(raw) as T;
      } catch { /* corrupt entry: fall through */ }
    }
    throw e;
  }
}

/** On sign-out, forget everything we cached about people and permissions. */
export function clearOfflineCache(): void {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith(PREFIX) || k === 'ek:me') localStorage.removeItem(k);
  } catch { /* ignore */ }
}
