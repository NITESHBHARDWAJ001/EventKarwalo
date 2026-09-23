import { useSyncExternalStore } from 'react';
import { queueRepository } from '@/db/indexeddb/repositories/qr.repository';
import { backoffMs } from './conflict-handler';
import { connectivity } from './connectivity';
import { flushOutbox, refreshRoster } from './sync-engine';

export interface SyncState {
  syncing: boolean;
  lastSyncAt: string | null;
  lastError: string | null;
  failures: number;
}

const ROSTER_EVERY_MS = 60_000;
const FLUSH_EVERY_MS = 10_000;

/**
 * Keeps a scanning screen healthy: uploads the outbox whenever there is something to send and a connection,
 * retries with backoff, and refreshes the roster in the background. One instance per app.
 */
class SyncManager {
  private state: SyncState = { syncing: false, lastSyncAt: null, lastError: null, failures: 0 };
  private listeners = new Set<() => void>();
  private ctx: { orgId: string; eventId: string } | null = null;
  private users = 0;
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private rosterTimer: ReturnType<typeof setInterval> | null = null;
  private unsubscribe: (() => void) | null = null;
  private running: Promise<void> | null = null;

  getState = (): SyncState => this.state;
  subscribe = (l: () => void) => { this.listeners.add(l); return () => { this.listeners.delete(l); }; };

  private set(patch: Partial<SyncState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((l) => l());
  }

  /** Start syncing for an event; returns a stop function (reference-counted so React strict-mode double mounts are fine). */
  start(orgId: string, eventId: string): () => void {
    this.ctx = { orgId, eventId };
    this.users += 1;
    if (this.users === 1) {
      this.unsubscribe = connectivity.subscribe(() => { if (connectivity.isOnline()) void this.kick(); });
      this.rosterTimer = setInterval(() => { if (connectivity.isOnline() && this.ctx) void this.refresh(); }, ROSTER_EVERY_MS);
    }
    void this.refresh().catch(() => undefined);
    void this.kick();
    return () => {
      this.users -= 1;
      if (this.users === 0) {
        this.unsubscribe?.();
        if (this.rosterTimer) clearInterval(this.rosterTimer);
        if (this.flushTimer) clearTimeout(this.flushTimer);
        this.flushTimer = null;
        this.ctx = null;
      }
    };
  }

  /** Refresh the cached roster now (also used by a manual "refresh" button). */
  async refresh(): Promise<void> {
    if (!this.ctx || !connectivity.isOnline()) return;
    await refreshRoster(this.ctx.orgId, this.ctx.eventId).catch(() => undefined);
  }

  /** Upload the outbox if we can. Safe to call as often as you like; concurrent calls share one run. */
  kick(): Promise<void> {
    if (this.running) return this.running;
    this.running = this.flush().finally(() => { this.running = null; });
    return this.running;
  }

  private async flush(): Promise<void> {
    if (!connectivity.isOnline()) return;
    if ((await queueRepository.all()).length === 0) return;

    this.set({ syncing: true });
    const report = await flushOutbox();
    if (report.failed) {
      const failures = this.state.failures + 1;
      this.set({ syncing: false, failures, lastError: report.error ?? 'Sync failed' });
      this.scheduleRetry(backoffMs(failures));
      return;
    }
    this.set({ syncing: false, failures: 0, lastError: null, lastSyncAt: new Date().toISOString() });
    // Now that the server has our scans, pick up everyone else's.
    void this.refresh();
    // Something may have been queued while we were uploading.
    if ((await queueRepository.all()).length > 0) this.scheduleRetry(FLUSH_EVERY_MS);
  }

  private scheduleRetry(ms: number) {
    if (this.flushTimer) clearTimeout(this.flushTimer);
    this.flushTimer = setTimeout(() => { this.flushTimer = null; void this.kick(); }, ms);
  }
}

export const syncManager = new SyncManager();
export const useSyncState = (): SyncState => useSyncExternalStore(syncManager.subscribe, syncManager.getState);
