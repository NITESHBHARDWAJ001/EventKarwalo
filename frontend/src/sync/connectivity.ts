import { useSyncExternalStore } from 'react';

/**
 * `navigator.onLine` only says whether there is a network interface, not whether OUR API is reachable
 * (captive portals, dead Wi-Fi, server down). So we combine it with real request outcomes and a health probe.
 */
type Listener = () => void;

const API = import.meta.env.VITE_API_URL as string;
const HEALTH_URL = `${new URL(API, window.location.origin).origin}/health`;

let online = typeof navigator === 'undefined' ? true : navigator.onLine;
let forcedOffline = false;
let probeTimer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<Listener>();

function set(next: boolean) {
  const value = next && !forcedOffline;
  if (value === online) return;
  online = value;
  listeners.forEach((l) => l());
  if (!online) scheduleProbe(); // start looking for the way back
}

async function probe(): Promise<void> {
  probeTimer = null;
  if (forcedOffline) return scheduleProbe();
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 4000);
    const res = await fetch(HEALTH_URL, { cache: 'no-store', signal: ctl.signal });
    clearTimeout(t);
    if (res.ok) return set(true);
  } catch { /* still down */ }
  scheduleProbe();
}

function scheduleProbe() {
  if (probeTimer || online) return;
  probeTimer = setTimeout(() => void probe(), 4000);
}

window.addEventListener('offline', () => set(false));
// The browser saying "online" is only a hint: confirm with the API before trusting it.
window.addEventListener('online', () => { if (!online) void probe(); });
if (!online) scheduleProbe();

export const connectivity = {
  isOnline: () => online,
  subscribe(l: Listener) { listeners.add(l); return () => { listeners.delete(l); }; },
  /** Call when a request to our API failed at the network level. */
  reportFailure: () => set(false),
  /** Call when a request to our API succeeded. */
  reportSuccess: () => set(true),
  /** Test/demo hook: pretend there is no network. */
  setForcedOffline(v: boolean) {
    forcedOffline = v;
    if (v) set(false); else { online = false; void probe(); }
  },
  /** Ask now, instead of waiting for the next probe. */
  recheck: () => probe(),
};

export const useConnectivity = (): boolean => useSyncExternalStore(connectivity.subscribe, connectivity.isOnline);

// Development-only handle so the offline flow can be exercised from the console / automated checks.
if (import.meta.env.DEV) (window as unknown as { __ek?: unknown }).__ek = { connectivity };
