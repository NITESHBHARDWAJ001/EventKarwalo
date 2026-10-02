import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.eventkarwalo.app',
  appName: 'Event Karwalo',
  webDir: 'dist',
  // The app runs from https://localhost inside the WebView, so the API's CORS_ORIGIN must include it.
  // (To test against a plain-http API on your PC, add: server: { androidScheme: 'http', cleartext: true }
  //  and allow http://localhost in CORS_ORIGIN.)
};

export default config;
