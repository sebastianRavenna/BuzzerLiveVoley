import { test, expect } from '@playwright/test';
import { ORG_SLUG, loginAsAdmin, loginAsClub } from './helpers';

test.describe('Guards de Navegación y Acceso', () => {
  test('acceso a /superadmin sin login redirige a /login', async ({ page }) => {
    await page.goto('/superadmin');

    await page.waitForURL('**/login', { timeout: 10_000 });
    expect(page.url()).toContain('/login');
  });

  test('acceso a /:orgSlug/mi-club sin login redirige a /login', async ({ page }) => {
    await page.goto(`/${ORG_SLUG}/mi-club`);

    await page.waitForURL('**/login', { timeout: 10_000 });
    expect(page.url()).toContain('/login');
  });

  test('acceso a /:orgSlug sin login redirige al dashboard público', async ({ page }) => {
    await page.goto(`/${ORG_SLUG}`);

    // Sin auth, /:orgSlug redirige a /:orgSlug/public
    await page.waitForURL(`**/${ORG_SLUG}/public`, { timeout: 10_000 });
    expect(page.url()).toContain('/public');
  });

  test('admin no puede acceder a mi-club', async ({ page }) => {
    await loginAsAdmin(page);

    // Intentar navegar a mi-club (debería redirigir o mostrar error)
    await page.goto(`/${ORG_SLUG}/mi-club`);

    // Admin no tiene rol 'club', debería redirigir a /login
    await page.waitForURL('**/login', { timeout: 10_000 });
  });

  test('club no puede acceder al panel admin', async ({ page }) => {
    await loginAsClub(page);

    // Intentar navegar al panel admin
    await page.goto(`/${ORG_SLUG}`);

    // Club no tiene rol 'admin', debería redirigir al dashboard público
    await page.waitForURL(`**/${ORG_SLUG}/public`, { timeout: 10_000 });
  });

  test('rutas públicas son accesibles sin login', async ({ page }) => {
    // Privacidad
    await page.goto('/privacidad');
    await expect(page.locator('body')).toBeVisible();
    expect(page.url()).toContain('/privacidad');

    // Términos
    await page.goto('/terminos');
    await expect(page.locator('body')).toBeVisible();
    expect(page.url()).toContain('/terminos');
  });

  test('partido público es accesible sin login', async ({ page }) => {
    // La ruta /:orgSlug/partido/:id es pública
    // Usamos un ID ficticio - debería cargar la página (aunque muestre error de partido no encontrado)
    await page.goto(`/${ORG_SLUG}/partido/00000000-0000-0000-0000-000000000000`);

    // No debe redirigir a /login
    expect(page.url()).toContain('/partido/');
  });

  test('partido live es accesible sin login', async ({ page }) => {
    await page.goto(`/${ORG_SLUG}/partido/00000000-0000-0000-0000-000000000000/live`);

    // No debe redirigir a /login
    expect(page.url()).toContain('/live');
  });

  test('home page carga correctamente', async ({ page }) => {
    await page.goto('/');

    await expect(page.locator('body')).toBeVisible();
    const content = await page.locator('body').textContent();
    expect(content!.length).toBeGreaterThan(0);
  });
});
