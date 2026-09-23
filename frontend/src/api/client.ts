import { isNative, nativeToken } from '@/native';


const BASE = import.meta.env.VITE_API_URL as string;

let accessToken: string | null = null;
let onAuthLost: (() => void) | null = null;

export const setAccessToken = (t: string | null) => { accessToken = t; };
export const getAccessToken = () => accessToken;
export const setAuthLostHandler = (fn: () => void) => { onAuthLost = fn; };

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly code?: string,
    public readonly details?: Record<string, string | string[]>,
  ) {
    super(message);
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  /** Skip the refresh-and-retry dance (used by the auth endpoints themselves). */
  skipRefresh?: boolean;
}

async function send(path: string, { method = 'GET', body }: RequestOptions): Promise<Response> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  let payload = body;
  if (isNative) {
    headers['X-Client'] = 'native';
    if (path === '/auth/refresh' || path === '/auth/logout') {
      headers['Content-Type'] = 'application/json';
      payload = { refreshToken: (await nativeToken.get()) ?? '' };
    }
  }
  try {
    return await fetch(`${BASE}${path}`, {
      method,
      headers,
      credentials: isNative ? 'omit' : 'include',
      body: payload === undefined ? undefined : JSON.stringify(payload),
    });
  } catch {
    throw new ApiError(0, 'Cannot reach the server. Check your connection.', 'NETWORK');
  }
}

export type RefreshOutcome = 'ok' | 'denied' | 'network';
let refreshing: Promise<RefreshOutcome> | null = null;

/** Single-flight refresh so parallel 401s trigger only one rotation. */
export function refreshSession(): Promise<RefreshOutcome> {
  refreshing ??= (async () => {
    try {
      const res = await send('/auth/refresh', { method: 'POST' });
      if (!res.ok) return 'denied';
      const data = (await res.json()) as { accessToken: string; refreshToken?: string };
      accessToken = data.accessToken;
      if (isNative && data.refreshToken) await nativeToken.set(data.refreshToken);
      return 'ok';
    } catch (e) {
      // send() throws ApiError(0) when the server can't be reached: that is not the same as being logged out.
      return e instanceof ApiError && e.status === 0 ? 'network' : 'denied';
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

export async function api<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  let res = await send(path, opts);
  if (res.status === 401 && !opts.skipRefresh) {
    const outcome = await refreshSession();
    if (outcome === 'ok') res = await send(path, opts);
    else if (outcome === 'network') throw new ApiError(0, 'Cannot reach the server. Check your connection.', 'NETWORK');
    else {
      accessToken = null;
      onAuthLost?.();
    }
  }
  if (res.status === 204) {
    if (isNative && path === '/auth/logout') await nativeToken.clear();
    return undefined as T;
  }
  const data: unknown = await res.json().catch(() => null);
  if (isNative && res.ok && (path === '/auth/login' || path === '/auth/register')) {
    const t = (data as { refreshToken?: string } | null)?.refreshToken;
    if (t) await nativeToken.set(t);
  }
  if (!res.ok) {
    const err = (data as { error?: { message?: string; code?: string; details?: Record<string, string[]> } } | null)?.error;
    throw new ApiError(res.status, err?.message ?? 'Request failed', err?.code, err?.details);
  }
  return data as T;
}
