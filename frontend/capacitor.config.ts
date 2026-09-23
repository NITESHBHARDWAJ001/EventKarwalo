import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.eventkarwalo.app',
  appName: 'Event Karwalo',
  webDir: 'dist',
  // Dev builds talk to a plain-http API on the PC. For a production build, host the API on https and remove
  // `cleartext` and `androidScheme: 'http'` (then allow https://localhost in the backend CORS_ORIGIN).
  server: { androidScheme: 'http', cleartext: true },
};

export default config;
