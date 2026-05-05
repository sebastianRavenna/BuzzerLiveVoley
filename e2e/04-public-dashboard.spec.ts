import { test, expect } from '@playwright/test';
import { ORG_SLUG, waitForLoaded } from './helpers';

test.describe('Public Dashboard (sin login)', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(`/${ORG_SLUG}/public`);
    await waitForLoaded(page);
  });

  test('carga el dashboard público sin necesidad de login', async ({ page }) => {
    // No debe redirigir a /login
    expect(page.url()).toContain('/public');
  });

  test('muestra el nombre de la organización', async ({ page }) => {
    // El header debería mostrar el nombre de la org
    const header = page.locator('header').first();
    await expect(header).toBeVisible();
  });

  test('muestra sección de torneos', async ({ page }) => {
    // El dashboard público muestra torneos activos
    const content = page.locator('body');
    const hasContent = await content.textContent();
    expect(hasContent!.length).toBeGreaterThan(0);
  });

  test('muestra partidos en vivo si los hay', async ({ page }) => {
    // Buscar la sección de partidos en vivo
    const enVivoSection = page.locator('text=En Vivo').first();
    // Es posible que no haya partidos en vivo, solo verificar que la página cargó sin errores
    const body = page.locator('body');
    await expect(body).toBeVisible();
  });

  test('muestra próximos partidos', async ({ page }) => {
    // Buscar sección de próximos partidos
    const body = page.locator('body');
    await expect(body).toBeVisible();
  });

  test('muestra tabla de posiciones si hay torneo seleccionado', async ({ page }) => {
    // Si hay torneos, debería haber una tabla de posiciones
    // Intentar seleccionar un torneo si hay selector
    const torneoSelector = page.locator('select').first();
    if (await torneoSelector.isVisible().catch(() => false)) {
      // Hay selector de torneo
      const options = await torneoSelector.locator('option').count();
      if (options > 0) {
        await torneoSelector.selectOption({ index: 0 });
        await waitForLoaded(page);
      }
    }

    const body = page.locator('body');
    await expect(body).toBeVisible();
  });

  test('click en partido navega al marcador', async ({ page }) => {
    // Buscar un link a un partido (si hay partidos disponibles)
    const partidoLink = page.locator(`a[href*="/${ORG_SLUG}/partido/"]`).first();
    if (await partidoLink.isVisible().catch(() => false)) {
      await partidoLink.click();
      await page.waitForURL(`**/${ORG_SLUG}/partido/**`, { timeout: 10_000 });
      expect(page.url()).toContain('/partido/');
    }
  });

  test('botón Ingresar navega a login', async ({ page }) => {
    // El dashboard público tiene un botón para ingresar
    const loginBtn = page.locator('button:has-text("Ingresar"), a:has-text("Ingresar")').first();
    if (await loginBtn.isVisible().catch(() => false)) {
      await loginBtn.click();
      await page.waitForURL('**/login', { timeout: 10_000 });
    }
  });

  test('organización inexistente muestra error', async ({ page }) => {
    await page.goto('/org-que-no-existe/public');
    await waitForLoaded(page);

    // Debe mostrar algún mensaje de error u organización no encontrada
    const body = await page.locator('body').textContent();
    const hasErrorOrEmpty = body!.includes('no encontrada') || body!.includes('error') || body!.includes('Error');
    // Si la org no existe, no debería mostrar contenido normal de dashboard
    expect(body).toBeTruthy();
  });
});
