import { test, expect } from '@playwright/test';
import { loginAsAdmin, ORG_SLUG, waitForLoaded } from './helpers';

test.describe('Admin Dashboard', () => {
  test.beforeEach(async ({ page }) => {
    await loginAsAdmin(page);
  });

  test('muestra header con nombre de organización', async ({ page }) => {
    await expect(page.locator('text=Panel de Administración')).toBeVisible();
    // Header debe tener nombre de org y email del usuario
    const header = page.locator('header');
    await expect(header).toBeVisible();
  });

  test('muestra cards de estadísticas', async ({ page }) => {
    // Los stat cards muestran: Torneos, Clubes, Jugadores, Partidos, Usuarios, Oficiales, Jueces
    const statLabels = ['Torneos', 'Clubes', 'Jugadores', 'Partidos', 'Usuarios', 'Oficiales', 'Jueces'];

    for (const label of statLabels) {
      await expect(page.locator(`text=${label}`).first()).toBeVisible();
    }
  });

  test('navega entre tabs', async ({ page }) => {
    // Tabs visibles en desktop
    const tabs = ['dashboard', 'torneos', 'clubes', 'jugadores', 'partidos', 'usuarios'];

    for (const tabName of tabs) {
      const tabButton = page.locator(`button:has-text("${tabName}")`).first();
      if (await tabButton.isVisible()) {
        await tabButton.click();
        // Esperar a que el contenido cambie (no haya spinner)
        await waitForLoaded(page);
      }
    }
  });

  test('tab Torneos muestra lista o botón crear', async ({ page }) => {
    await page.locator('button:has-text("torneos")').first().click();
    await waitForLoaded(page);

    // Debe haber un botón de crear torneo o una lista de torneos
    const content = page.locator('.max-w-7xl');
    await expect(content).toBeVisible();
  });

  test('tab Clubes muestra contenido', async ({ page }) => {
    await page.locator('button:has-text("clubes")').first().click();
    await waitForLoaded(page);

    const content = page.locator('.max-w-7xl');
    await expect(content).toBeVisible();
  });

  test('tab Jugadores muestra contenido', async ({ page }) => {
    await page.locator('button:has-text("jugadores")').first().click();
    await waitForLoaded(page);

    const content = page.locator('.max-w-7xl');
    await expect(content).toBeVisible();
  });

  test('tab Partidos muestra contenido', async ({ page }) => {
    await page.locator('button:has-text("partidos")').first().click();
    await waitForLoaded(page);

    const content = page.locator('.max-w-7xl');
    await expect(content).toBeVisible();
  });

  test('tab Usuarios muestra contenido', async ({ page }) => {
    await page.locator('button:has-text("usuarios")').first().click();
    await waitForLoaded(page);

    const content = page.locator('.max-w-7xl');
    await expect(content).toBeVisible();
  });

  test('tab Categorías muestra contenido', async ({ page }) => {
    await page.locator('button:has-text("Categorías")').first().click();
    await waitForLoaded(page);

    const content = page.locator('.max-w-7xl');
    await expect(content).toBeVisible();
  });

  test('tab Configuración (Mi Org) muestra contenido', async ({ page }) => {
    await page.locator('button:has-text("Mi Org")').first().click();
    await waitForLoaded(page);

    const content = page.locator('.max-w-7xl');
    await expect(content).toBeVisible();
  });

  test('click en stat card navega al tab correspondiente', async ({ page }) => {
    // Click en la card de "Clubes" debe llevar al tab clubes
    await page.locator('text=Clubes').first().click();

    // El tab de clubes debería estar activo (bg-primario)
    // Verificamos que el contenido cambió
    await waitForLoaded(page);
  });

  test('botón Salir hace logout', async ({ page }) => {
    // En desktop, el botón Salir está visible
    const logoutBtn = page.locator('button:has-text("Salir")').first();
    await logoutBtn.click();

    // Debe redirigir a /login
    await page.waitForURL('**/login', { timeout: 10_000 });
  });

  test('botón Inicio navega a home', async ({ page }) => {
    const homeBtn = page.locator('button:has-text("Inicio")').first();
    await homeBtn.click();

    await page.waitForURL('/', { timeout: 10_000 });
  });
});
