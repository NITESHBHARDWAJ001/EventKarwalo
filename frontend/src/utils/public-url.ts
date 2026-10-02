/**
 * Where links meant for other people should point. In the browser that's the current site; inside the Android app the
 * origin is "localhost", so set VITE_PUBLIC_URL (e.g. https://event-karwalo.vercel.app) for that build.
 */
export const publicUrl = (path: string) => `${(import.meta.env.VITE_PUBLIC_URL as string | undefined)?.replace(/\/$/, '') || window.location.origin}${path}`;
