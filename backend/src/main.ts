import { env } from './config/env';
import { createApp } from './app';

createApp().listen(env.PORT, () => {
  console.log(`Event Karwalo API listening on http://localhost:${env.PORT}/api/v1`);
});
