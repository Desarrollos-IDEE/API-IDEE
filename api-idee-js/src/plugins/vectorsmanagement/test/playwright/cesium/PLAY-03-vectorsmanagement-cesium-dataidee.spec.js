// eslint-disable-next-line import/no-extraneous-dependencies
import { test, expect } from '@playwright/test';
import { createDataIDEEFake } from '../ol/dataidee-fake';
import {
  PAGE,
  WAIT,
  clickAt,
  settle,
} from './cesium-helpers';

/**
 * Sesión de edición de DataIDEE en Cesium con el servicio simulado: la zona se carga con
 * sus objetos multiparte, abrirla no deja cambios pendientes, los cambios se guardan sin
 * la Z que añaden las herramientas 3D (la colección es 2D) y descartar los deshace.
 */

test.describe.configure({ timeout: 120000 });

/**
 * Abre un mapa 3D con la colección local demo y el plugin, y simula el servicio.
 * @param {Page} page Página de Playwright.
 * @returns {Promise<Array<Object>>} Escrituras recibidas por el servicio.
 */
const openDataIDEE = async (page) => {
  const fake = createDataIDEEFake();
  const writes = [];
  await page.route('**/local/**', (route) => {
    const request = route.request();
    if (['POST', 'PATCH', 'PUT', 'DELETE'].includes(request.method())) {
      writes.push({ method: request.method(), url: request.url(), body: request.postData() });
    }
    const result = fake.handle({
      method: request.method(),
      url: request.url(),
      headers: request.headers(),
      body: request.postData() || '',
    });
    let handled;
    if (result.abort) {
      handled = route.abort();
    } else {
      handled = route.fulfill({
        status: result.status, headers: result.headers, body: result.body,
      });
    }
    return handled;
  });
  await page.goto(PAGE, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.evaluate(() => {
    IDEE.language.setLang('es');
    IDEE.config.baseLayer = [];
    if (IDEE.config.terrain) IDEE.config.terrain.default = [];
    window.mapjs = IDEE.map({
      container: 'mapjs', controls: [], layers: [], center: [0, 0], zoom: 5,
    });
    window.layer = new IDEE.layer.DataIDEE({
      url: `${window.location.origin}/local`,
      name: 'demo',
      legend: 'Colección local demo',
      limit: 250,
    }, {
      bboxStrategy: false,
      editingLimits: {
        pageSize: 2, maxFeatures: 1000, maxCoordinates: 100000, maxBytes: 10 * 1024 * 1024,
      },
      dataideeDefaultProperties: { category: 'demo' },
    });
    window.mapjs.addLayers(window.layer);
    window.mp = new IDEE.plugin.VectorsManagement({
      collapsed: false,
      selection: true,
      creation: true,
      edition: true,
      download: false,
      analysis: false,
      style: false,
      help: false,
      addlayer: false,
    });
    window.mapjs.addPlugin(window.mp);
  });
  await expect.poll(() => page.evaluate(() => window.layer.getFeatures().length), WAIT).toBe(5);
  await page.locator('#m-vectorsmanagement-layer-selector').click();
  await page.locator('#m-vectorsmanagement-layer-selector-options span').first().click();
  await page.locator('#m-vectorsmanagement-edition').click();
  await expect(page.locator('#m-vectorsmanagement-editing-save')).toBeEnabled(WAIT);
  return writes;
};

const pending = (page) => page.evaluate(() => window.layer.getEditingSession()?.count);

test('La sesión 3D guarda cambios de geometría y bajas sin Z en una colección 2D', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error));
  const writes = await openDataIDEE(page);

  expect(await page.evaluate(() => ({
    multipolygon: window.layer.getFeatureById(5).getGeometry().type,
    parts: window.layer.getFeatureById(5).getImpl().getParts().length,
    hole: window.layer.getFeatureById(3).getGeometry().coordinates.length,
  }))).toEqual({ multipolygon: 'MultiPolygon', parts: 2, hole: 2 });
  await page.waitForTimeout(1000);
  expect(await pending(page)).toBe(0);

  await page.evaluate(() => {
    window.layer.getFeatureById(0).setGeometry({ type: 'Point', coordinates: [0.5, 0.5, 123] });
  });
  await expect.poll(() => pending(page), WAIT).toBe(1);
  await page.evaluate(() => window.layer.removeFeatures([window.layer.getFeatureById(2)]));
  await expect.poll(() => pending(page), WAIT).toBe(2);

  await page.locator('#m-vectorsmanagement-editing-save').click();
  await expect(page.locator('#m-vectorsmanagement-editing-status')).toContainText('Guardadas 2', WAIT);
  const update = writes.find((write) => ['PATCH', 'PUT'].includes(write.method));
  expect(JSON.parse(update.body).geometry).toEqual({ type: 'Point', coordinates: [0.5, 0.5] });
  expect(writes.some((write) => write.method === 'DELETE' && /\/items\/2$/.test(write.url))).toBe(true);
  expect(errors).toEqual([]);
});

test('Descartar deshace los cambios de la sesión 3D', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error));
  const writes = await openDataIDEE(page);

  await page.evaluate(() => {
    window.layer.getFeatureById(3).setGeometry({
      type: 'Polygon', coordinates: [[[-2, -2], [2, -2], [2, 2], [-2, 2], [-2, -2]]],
    });
  });
  await expect.poll(() => pending(page), WAIT).toBe(1);
  await page.locator('#m-vectorsmanagement-editing-discard').click();
  await expect.poll(() => pending(page), WAIT).toBe(0);
  expect(await page.evaluate(() => window.layer.getFeatureById(3).getGeometry().coordinates.length))
    .toBe(2);
  expect(writes).toEqual([]);
  expect(errors).toEqual([]);
});

test('La sesión 3D crea objetos y cambia atributos con el formulario de DataIDEE', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error));
  const writes = await openDataIDEE(page);
  const form = page.locator('.m-vectorsmanagement-dataidee-fields');

  await page.evaluate(() => window.mp.controls[0].selectionControl
    .onSelect({ features: [window.layer.getFeatureById(0)] }));
  await expect(page.locator('#editattribute')).toBeEnabled(WAIT);
  await page.locator('#editattribute').click();
  await form.locator('[data-value-path="/name"]').fill('Punto editado en 3D');
  await page.locator('#m-vectorsmanagement-dataidee-apply').click();
  await expect.poll(() => pending(page), WAIT).toBe(1);

  await page.locator('#m-vectorsmanagement-creation').click();
  await page.locator('#pointdrawing').click();
  await settle(page);
  await clickAt(page, [1.5, 1.5]);
  await form.locator('[data-value-path="/name"]').fill('Creado en 3D');
  await page.locator('#m-vectorsmanagement-dataidee-apply').click();
  await expect.poll(() => pending(page), WAIT).toBe(2);

  await page.locator('#m-vectorsmanagement-editing-save').click();
  await expect(page.locator('#m-vectorsmanagement-editing-status')).toContainText('Guardadas 2', WAIT);
  const created = JSON.parse(writes.find((write) => write.method === 'POST').body);
  expect(created.properties.name).toBe('Creado en 3D');
  expect(created.geometry.type).toBe('Point');
  expect(created.geometry.coordinates).toHaveLength(2);
  expect(created.id).toBeUndefined();
  const updated = JSON.parse(writes.find((write) => ['PATCH', 'PUT'].includes(write.method)).body);
  expect(updated.properties.name).toBe('Punto editado en 3D');
  expect(errors).toEqual([]);
});
