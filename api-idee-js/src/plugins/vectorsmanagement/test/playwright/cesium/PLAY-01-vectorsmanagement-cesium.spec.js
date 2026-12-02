// eslint-disable-next-line import/no-extraneous-dependencies
import { test, expect } from '@playwright/test';
import { PLATFORM_TOOLS, WAIT, openCesiumMap } from './cesium-helpers';

/**
 * VectorsManagement en Cesium: el plugin arranca, todas las herramientas tienen
 * implementación 3D y cada fachada se compone con su implementación Cesium.
 */

test.describe.configure({ timeout: 120000 });

test('El plugin arranca en Cesium con todas las herramientas disponibles', async ({ page }) => {
  const errors = await openCesiumMap(page);

  await Promise.all([
    ...Object.keys(PLATFORM_TOOLS).map((tool) => `#m-vectorsmanagement-${tool}`),
    '#m-vectorsmanagement-style',
    '#m-vectorsmanagement-download',
    '#m-vectorsmanagement-help',
    '#layerdrawing',
  ].map((selector) => expect(page.locator(selector)).toBeEnabled(WAIT)));
  await expect(page.locator('.m-vectorsmanagement-unavailable')).toHaveCount(0);

  const state = await page.evaluate((tools) => {
    const main = window.mp.controls[0];
    return {
      main: main.getImpl() instanceof IDEE.impl.control.VectorsManagementControl
        && main.getImpl().facadeControl === main,
      tools: Object.entries(tools).map(([tool, [facade, impl]]) => {
        const control = main[`${tool}Control`];
        return IDEE.control[facade].isSupported()
          && control.getImpl() instanceof IDEE.impl.control[impl]
          && control.getImpl().facadeControl === control;
      }),
    };
  }, PLATFORM_TOOLS);
  expect(state.main).toBe(true);
  expect(state.tools).toEqual([true, true, true, true, true]);
  expect(errors).toEqual([]);
});

test('Las herramientas que solo usan la fachada siguen disponibles en Cesium', async ({ page }) => {
  const errors = await openCesiumMap(page);
  await page.locator('#m-vectorsmanagement-layer-selector').click();
  await page.locator('#m-vectorsmanagement-layer-selector-options span').first().click();
  await expect(page.locator('#m-vectorsmanagement-previews')).toBeVisible();

  await page.locator('#m-vectorsmanagement-help').click();
  await expect(page.locator('#addlayer-title')).toBeVisible();
  expect(errors).toEqual([]);
});
