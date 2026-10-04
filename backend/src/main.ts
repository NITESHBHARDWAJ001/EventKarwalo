import { env } from './config/env';
import { createApp } from './app';
import { sweepRequirements } from './modules/requirements/requirements.service';
import { sweepBookings } from './modules/bookings/bookings.service';

createApp().listen(env.PORT, () => {
  console.log(`Event Karwalo API listening on http://localhost:${env.PORT}/api/v1`);
});

// Close requests nobody acted on (also done lazily whenever requests are read).
setInterval(() => {
  sweepRequirements().catch((e) => console.error('requirement sweep failed', e));
  sweepBookings().catch((e) => console.error('booking sweep failed', e));
}, 10 * 60_000).unref();
