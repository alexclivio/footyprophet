import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    // TZ set to a UTC-negative zone so date tests prove midnight-UTC timestamps
    // don't shift to the previous calendar day (the bug this guards against).
    // No existing tests depend on the system timezone.
    env: { TZ: 'America/Los_Angeles' },
  },
});
