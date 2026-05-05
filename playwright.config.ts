import { defineConfig, devices } from '@playwright/test';

/**
 * Playwright E2E Test Configuration for BuzzerLive
 *
 * Para correr los tests:
 *   1. Copiar .env.e2e.example a .env.e2e y configurar las credenciales
 *   2. Levantar el dev server: npm run dev
 *   3. Correr tests: npx playwright test
 *   4. Ver reporte: npx playwright show-report
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: false, // Tests secuenciales para evitar conflictos de estado
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  reporter: [
    ['html', { open: 'never' }],
    ['list'],
  ],
  use: {
    baseURL: process.env.E2E_BASE_URL || 'http://localhost:5173',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'on-first-retry',
    locale: 'es-AR',
    timezoneId: 'America/Argentina/Buenos_Aires',
  },

  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'mobile',
      use: { ...devices['Pixel 5'] },
    },
  ],

  /* Levantar el dev server automáticamente si no está corriendo */
  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:5173',
    reuseExistingServer: true,
    timeout: 30_000,
  },
});
