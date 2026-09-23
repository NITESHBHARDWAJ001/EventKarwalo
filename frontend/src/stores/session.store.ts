import { create } from 'zustand';
import { api, refreshSession, setAccessToken, setAuthLostHandler } from '@/api/client';
import type { AuthResponse, MeResponse } from '@/api/types';
import type { LoginInput, RegisterInput } from '@/features/auth/auth.schemas';
import { db } from '@/db/indexeddb/database';
import { clearOfflineCache } from '@/utils/offline-cache';

type Status = 'loading' | 'authed' | 'anon';

interface SessionState {
  status: Status;
  me: MeResponse | null;
  bootstrap: () => Promise<void>;
  login: (input: LoginInput) => Promise<void>;
  register: (input: RegisterInput) => Promise<void>;
  /** Re-reads /auth/me, e.g. after creating or renaming an organization. */
  refreshMe: () => Promise<void>;
  logout: () => Promise<void>;
}

const ME_KEY = 'ek:me';
const cacheMe = (me: MeResponse) => { try { localStorage.setItem(ME_KEY, JSON.stringify(me)); } catch { /* ignore */ } };
const cachedMe = (): MeResponse | null => { try { return JSON.parse(localStorage.getItem(ME_KEY) ?? 'null') as MeResponse | null; } catch { return null; } };

/**
 * On sign-out, drop what a shared device shouldn't keep (people's names, permissions).
 * The outbox of unsent check-ins is deliberately kept: losing attendance data is worse than keeping it.
 */
async function clearLocalPersonalData() {
  clearOfflineCache();
  await Promise.all([db.rosters.clear(), db.passes.clear(), db.qrScans.clear()]).catch(() => undefined);
}

export const useSession = create<SessionState>((set) => ({
  status: 'loading',
  me: null,

  async bootstrap() {
    // The refresh cookie is httpOnly, so we can't peek at it: just try.
    const outcome = await refreshSession();
    if (outcome === 'network') {
      // No connection (or the server is down). Being offline is not being signed out: reopen with the last known
      // identity so a scanner can still be used. Requests will re-authenticate once the network is back.
      const me = cachedMe();
      return set(me ? { status: 'authed', me } : { status: 'anon', me: null });
    }
    if (outcome === 'denied') return set({ status: 'anon', me: null });
    try {
      const me = await api<MeResponse>('/auth/me');
      cacheMe(me);
      set({ status: 'authed', me });
    } catch {
      const me = cachedMe();
      set(me ? { status: 'authed', me } : { status: 'anon', me: null });
    }
  },

  async login(input) {
    const res = await api<AuthResponse>('/auth/login', { method: 'POST', body: input, skipRefresh: true });
    setAccessToken(res.accessToken);
    const me = await api<MeResponse>('/auth/me');
    cacheMe(me);
    set({ status: 'authed', me });
  },

  async register(input) {
    const res = await api<AuthResponse>('/auth/register', { method: 'POST', body: input, skipRefresh: true });
    setAccessToken(res.accessToken);
    const me = await api<MeResponse>('/auth/me');
    cacheMe(me);
    set({ status: 'authed', me });
  },

  async refreshMe() {
    const me = await api<MeResponse>('/auth/me');
    cacheMe(me);
    set({ me });
  },

  async logout() {
    await api('/auth/logout', { method: 'POST', skipRefresh: true }).catch(() => undefined);
    setAccessToken(null);
    await clearLocalPersonalData();
    set({ status: 'anon', me: null });
  },
}));

setAuthLostHandler(() => useSession.setState({ status: 'anon', me: null }));
