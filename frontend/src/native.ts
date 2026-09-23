import { Capacitor } from '@capacitor/core';

/** True only inside the Android/iOS shell. The web build never takes any native-only path. */
export const isNative = Capacitor.isNativePlatform();

const KEY = 'ek:refresh';

/** The app can't use the API's cross-origin httpOnly cookie, so it keeps the refresh token in native storage. */
export const nativeToken = {
  async get(): Promise<string | null> {
    const { Preferences } = await import('@capacitor/preferences');
    return (await Preferences.get({ key: KEY })).value;
  },
  async set(token: string): Promise<void> {
    const { Preferences } = await import('@capacitor/preferences');
    await Preferences.set({ key: KEY, value: token });
  },
  async clear(): Promise<void> {
    const { Preferences } = await import('@capacitor/preferences');
    await Preferences.remove({ key: KEY });
  },
};
