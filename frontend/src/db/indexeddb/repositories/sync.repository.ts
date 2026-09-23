import { db } from '../database';

export const syncRepository = {
  async get<T>(key: string): Promise<T | undefined> {
    return (await db.syncMetadata.get(key))?.value as T | undefined;
  },
  async set(key: string, value: unknown): Promise<void> {
    await db.syncMetadata.put({ key, value });
  },
  /** A stable id for this browser/device, sent with every scan so conflicts can be traced. */
  async deviceId(): Promise<string> {
    const existing = await this.get<string>('deviceId');
    if (existing) return existing;
    const id = `dev-${crypto.randomUUID().slice(0, 8)}`;
    await this.set('deviceId', id);
    return id;
  },
};
