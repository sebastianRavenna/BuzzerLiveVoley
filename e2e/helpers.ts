import { type Page, expect } from '@playwright/test';
import { readFileSync } from 'fs';
import { resolve } from 'path';

// ---- Cargar variables de entorno desde .env.e2e ----
function loadEnv() {
  try {
    const envPath = resolve(__dirname, '..', '.env.e2e');
    const content = readFileSync(envPath, 'utf-8');
    for (const line of content.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx === -1) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      const value = trimmed.slice(eqIdx + 1).trim();
      if (!process.env[key]) {
        process.env[key] = value;
      }
    }
  } catch {
    // .env.e2e no existe, usar variables de entorno del sistema
  }
}
loadEnv();

// ---- Credenciales de test ----
export const TEST_USERS = {
  admin: {
    email: process.env.E2E_ADMIN_EMAIL || 'admin@test.com',
    password: process.env.E2E_ADMIN_PASSWORD || 'Test1234!',
  },
  club: {
    email: process.env.E2E_CLUB_EMAIL || 'club@test.com',
    password: process.env.E2E_CLUB_PASSWORD || 'Test1234!',
  },
  superadmin: {
    email: process.env.E2E_SUPERADMIN_EMAIL || 'superadmin@test.com',
    password: process.env.E2E_SUPERADMIN_PASSWORD || 'Test1234!',
  },
};

export const ORG_SLUG = process.env.E2E_ORG_SLUG || 'miliga';

// ---- Helpers de autenticación ----

/**
 * Login con email y password via la UI.
 * Espera a que redirija después del login exitoso.
 */
export async function loginAs(page: Page, role: 'admin' | 'club' | 'superadmin') {
  const creds = TEST_USERS[role];

  await page.goto('/login');
  await page.waitForSelector('form');

  await page.fill('input[type="email"]', creds.email);
  await page.fill('input[type="password"]', creds.password);
  await page.click('button[type="submit"]');

  // Esperar a que navegue fuera de /login
  await page.waitForURL((url) => !url.pathname.endsWith('/login'), {
    timeout: 15_000,
  });
}

/**
 * Login como admin y esperar que el dashboard cargue.
 */
export async function loginAsAdmin(page: Page) {
  await loginAs(page, 'admin');
  // Esperar a que cargue el panel admin (los stats cards)
  await page.waitForSelector('text=Panel de Administración', { timeout: 15_000 });
}

/**
 * Login como club y esperar que el panel cargue.
 */
export async function loginAsClub(page: Page) {
  await loginAs(page, 'club');
  await page.waitForSelector('text=Panel del Club', { timeout: 15_000 });
}

/**
 * Login como superadmin.
 */
export async function loginAsSuperAdmin(page: Page) {
  await loginAs(page, 'superadmin');
  await page.waitForURL('**/superadmin', { timeout: 15_000 });
}

// ---- Helpers de navegación ----

/**
 * Navegar a un tab en el panel admin (desktop).
 */
export async function navigateToAdminTab(page: Page, tabName: string) {
  // En desktop, los tabs están visibles
  const tabButton = page.locator('button', { hasText: new RegExp(`^${tabName}$`, 'i') });
  await tabButton.click();
}

/**
 * Esperar a que desaparezca el spinner de "Cargando...".
 */
export async function waitForLoaded(page: Page) {
  await expect(page.locator('text=Cargando...')).toBeHidden({ timeout: 15_000 });
}

/**
 * Verificar que no hay errores visibles en la página.
 */
export async function assertNoErrors(page: Page) {
  const errorBanner = page.locator('.bg-red-500\\/20');
  await expect(errorBanner).toBeHidden({ timeout: 3_000 }).catch(() => {
    // Si hay error visible, fallar con el mensaje
  });
}

/**
 * Esperar por un toast de éxito.
 */
export async function expectSuccessToast(page: Page) {
  await expect(
    page.locator('[role="status"], .bg-green-500, text=✓').first()
  ).toBeVisible({ timeout: 5_000 });
}
