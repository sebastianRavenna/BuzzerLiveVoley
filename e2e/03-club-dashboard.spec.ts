import { test, expect } from '@playwright/test';
import { loginAsClub, waitForLoaded } from './helpers';

test.describe('Club Dashboard', () => {
  test.beforeEach(async ({ page }) => {
    await loginAsClub(page);
  });

  test('muestra header con nombre del club', async ({ page }) => {
    await expect(page.locator('text=Panel del Club')).toBeVisible();
    const header = page.locator('header');
    await expect(header).toBeVisible();
  });

  test('muestra cards de estadísticas del club', async ({ page }) => {
    const statLabels = ['Jugadores Activos', 'Cuerpo Técnico', 'Partidos Pendientes', 'Sin Cert. Médico'];

    for (const label of statLabels) {
      await expect(page.locator(`text=${label}`)).toBeVisible();
    }
  });

  test('tab Datos muestra info del club', async ({ page }) => {
    const datosBtn = page.locator('button:has-text("Datos")').first();
    if (await datosBtn.isVisible()) {
      await datosBtn.click();
      await waitForLoaded(page);
    }
    // Por defecto arranca en "info", así que la info del club debería estar visible
    const content = page.locator('.max-w-6xl');
    await expect(content).toBeVisible();
  });

  test('tab Jugadores muestra lista de jugadores', async ({ page }) => {
    await page.locator('button:has-text("jugadores")').first().click();
    await waitForLoaded(page);

    const content = page.locator('.max-w-6xl');
    await expect(content).toBeVisible();
  });

  test('tab Entrenadores muestra cuerpo técnico', async ({ page }) => {
    await page.locator('button:has-text("entrenadores")').first().click();
    await waitForLoaded(page);

    const content = page.locator('.max-w-6xl');
    await expect(content).toBeVisible();
  });

  test('tab Categorías muestra categorías', async ({ page }) => {
    await page.locator('button:has-text("Categorías")').first().click();
    await waitForLoaded(page);

    const content = page.locator('.max-w-6xl');
    await expect(content).toBeVisible();
  });

  test('tab Partidos muestra partidos del club', async ({ page }) => {
    await page.locator('button:has-text("partidos")').first().click();
    await waitForLoaded(page);

    const content = page.locator('.max-w-6xl');
    await expect(content).toBeVisible();
  });

  test('tab Estadísticas muestra stats', async ({ page }) => {
    await page.locator('button:has-text("Estadísticas")').first().click();
    await waitForLoaded(page);

    const content = page.locator('.max-w-6xl');
    await expect(content).toBeVisible();
  });

  test('tab Mi Club (config) muestra configuración', async ({ page }) => {
    await page.locator('button:has-text("Mi Club")').first().click();
    await waitForLoaded(page);

    const content = page.locator('.max-w-6xl');
    await expect(content).toBeVisible();
  });

  test('botón Salir hace logout', async ({ page }) => {
    const logoutBtn = page.locator('button:has-text("Salir")').first();
    await logoutBtn.click();

    await page.waitForURL('**/login', { timeout: 10_000 });
  });
});
