import { test, expect } from '@playwright/test';
import { TEST_USERS, ORG_SLUG } from './helpers';

test.describe('Login Page', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/login');
  });

  test('muestra el formulario de login', async ({ page }) => {
    await expect(page.locator('h1')).toContainText('BuzzerLive');
    await expect(page.locator('h2')).toContainText('Iniciar Sesión');
    await expect(page.locator('input[type="email"]')).toBeVisible();
    await expect(page.locator('input[type="password"]')).toBeVisible();
    await expect(page.locator('button[type="submit"]')).toContainText('Ingresar');
  });

  test('valida email vacío', async ({ page }) => {
    await page.fill('input[type="password"]', 'cualquiera');
    await page.click('button[type="submit"]');

    // El input tiene "required", así que el browser muestra validación nativa
    // o la app muestra error propio
    const emailInput = page.locator('input[type="email"]');
    const isInvalid = await emailInput.evaluate(
      (el: HTMLInputElement) => !el.validity.valid
    );
    expect(isInvalid).toBe(true);
  });

  test('muestra error con credenciales inválidas', async ({ page }) => {
    await page.fill('input[type="email"]', 'noexiste@test.com');
    await page.fill('input[type="password"]', 'wrongpassword');
    await page.click('button[type="submit"]');

    // Esperar mensaje de error
    await expect(page.locator('.bg-red-500\\/20')).toBeVisible({ timeout: 10_000 });
  });

  test('login exitoso como admin redirige al dashboard', async ({ page }) => {
    await page.fill('input[type="email"]', TEST_USERS.admin.email);
    await page.fill('input[type="password"]', TEST_USERS.admin.password);
    await page.click('button[type="submit"]');

    // Esperar redirección fuera de /login
    await page.waitForURL((url) => !url.pathname.endsWith('/login'), {
      timeout: 15_000,
    });

    // Debe estar en el dashboard del admin (/:orgSlug)
    expect(page.url()).toContain(ORG_SLUG);
  });

  test('login exitoso como club redirige a mi-club', async ({ page }) => {
    await page.fill('input[type="email"]', TEST_USERS.club.email);
    await page.fill('input[type="password"]', TEST_USERS.club.password);
    await page.click('button[type="submit"]');

    await page.waitForURL((url) => !url.pathname.endsWith('/login'), {
      timeout: 15_000,
    });

    expect(page.url()).toContain('mi-club');
  });

  test('botón de recuperar contraseña muestra formulario de reset', async ({ page }) => {
    await page.click('text=¿Olvidaste tu contraseña?');

    await expect(page.locator('h2')).toContainText('Recuperar Contraseña');
    await expect(page.locator('button[type="submit"]')).toContainText('Enviar email de recuperación');
  });

  test('volver al login desde reset', async ({ page }) => {
    await page.click('text=¿Olvidaste tu contraseña?');
    await expect(page.locator('h2')).toContainText('Recuperar Contraseña');

    await page.click('text=Volver al login');
    await expect(page.locator('h2')).toContainText('Iniciar Sesión');
  });

  test('links a Términos y Privacidad existen', async ({ page }) => {
    const terminosLink = page.locator('a[href="/terminos"]');
    const privacidadLink = page.locator('a[href="/privacidad"]');

    await expect(terminosLink).toBeVisible();
    await expect(privacidadLink).toBeVisible();
  });

  test('botón Ingresar se deshabilita mientras carga', async ({ page }) => {
    await page.fill('input[type="email"]', TEST_USERS.admin.email);
    await page.fill('input[type="password"]', TEST_USERS.admin.password);

    const submitButton = page.locator('button[type="submit"]');
    await submitButton.click();

    // Debe mostrar "Ingresando..." brevemente
    await expect(submitButton).toContainText('Ingresando...');
  });
});
