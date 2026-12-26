import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    // Die langen Simulationen brauchen auf einem beschäftigten Rechner mehr als die üblichen fünf Sekunden.
    testTimeout: 30_000,
  },
});
