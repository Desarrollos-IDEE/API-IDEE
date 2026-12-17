// Los tests fijan la sesión (sessionId_) directamente para no depender del servicio
/* eslint-disable no-underscore-dangle */
import { test, expect } from '@playwright/test';

const PAGE = '/src/plugins/aiassistant/test/playwright/ol/aiassistant-ol.html';
const SERVICE_URL = 'https://aiassistant.test';

test.beforeEach(async ({ page }) => {
  // El servicio del asistente no está disponible en las pruebas: se simula
  await page.route(`${SERVICE_URL}/**`, (route) => route.fulfill({
    json: { status: 'ok', service: 'test', version: '0' },
  }));
  await page.goto(PAGE, { waitUntil: 'domcontentloaded' });
  await page.evaluate((serviceUrl) => {
    IDEE.language.setLang('es');
    window.mapjs = IDEE.map({
      container: 'mapjs',
    });
    window.mp = new IDEE.plugin.AIAssistant({ serviceUrl });
    window.mapjs.addPlugin(window.mp);
  }, SERVICE_URL);
});

test('Test plugin AIAssistant', async ({ page }) => {
  const nPlugins = await page.evaluate(() => window.mapjs.getPlugins(window.mp.name).length);
  expect(nPlugins).toBe(1);
});

test('AIAssistant: API REST', async ({ page }) => {
  const apiRest = await page.evaluate(() => window.mp.getAPIRest());
  expect(apiRest).toBe(`aiassistant=right*true*0*Asistente IA*${SERVICE_URL}`);
});

test('AIAssistant: posiciones de API-IDEE 1.x', async ({ page }) => {
  const positions = await page.evaluate(() => ['TL', 'BL', 'TR', 'BR', 'left']
    .map((position) => new IDEE.plugin.AIAssistant({ position }).position));
  expect(positions).toEqual(['left', 'left', 'right', 'right', 'left']);
});

test('AIAssistant: abre el panel de chat', async ({ page }) => {
  await page.locator('#aiassistant-button').click();
  await expect(page.locator('#m-aiassistant-input')).toBeVisible();
  await expect(page.locator('.m-aiassistant-message').first()).toHaveText('Servicio operativo (test v0)');
});

test('AIAssistant: conserva la conversación al recrearse (cambio de implementación)', async ({ page }) => {
  await page.locator('#aiassistant-button').click();
  await expect(page.locator('.m-aiassistant-message').first()).toHaveText('Servicio operativo (test v0)');
  const result = await page.evaluate((serviceUrl) => {
    const control = window.mp.getControls()[0];
    control.addMessage('Pregunta\nen dos líneas', 'user');
    control.sessionId_ = 'S1';
    // Como el ImplementationSwitcher: se elimina y se vuelve a crear en el mismo ciclo
    window.mapjs.removePlugins(window.mp);
    window.mp = new IDEE.plugin.AIAssistant({ serviceUrl });
    window.mapjs.addPlugin(window.mp);
    return {
      sessionId: window.mp.getControls()[0].sessionId_,
      panelOpen: !window.mp.getPanel().isCollapsed(),
    };
  }, SERVICE_URL);
  expect(result).toEqual({ sessionId: 'S1', panelOpen: true });
  const messages = page.locator('.m-aiassistant-message');
  await expect(messages).toHaveCount(2);
  await expect(messages.nth(1)).toHaveAttribute('data-text', 'Pregunta\nen dos líneas');
});

test('AIAssistant: al eliminarlo cierra la sesión en el servicio', async ({ page }) => {
  const forget = page.waitForRequest((request) => request.method() === 'DELETE'
    && request.url() === `${SERVICE_URL}/sessions/S1`);
  await page.evaluate(() => {
    window.mp.getControls()[0].sessionId_ = 'S1';
    window.mapjs.removePlugins(window.mp);
  });
  await forget;
});

test('AIAssistant: elimina el plugin', async ({ page }) => {
  const result = await page.evaluate(() => {
    window.mapjs.removePlugins(window.mp);
    return {
      plugins: window.mapjs.getPlugins('aiassistant').length,
      button: document.querySelector('#aiassistant-button') !== null,
    };
  });
  expect(result).toEqual({ plugins: 0, button: false });
});
