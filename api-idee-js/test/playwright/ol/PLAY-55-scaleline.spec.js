import { test, expect } from '@playwright/test';

const PAGE = '/test/playwright/ol/basic-ol.html';

const openMap = async (page, vendorOptions) => {
  await page.goto(PAGE, { waitUntil: 'domcontentloaded' });
  await page.evaluate((options) => {
    IDEE.config.baseLayer = [];
    window.mapjs = IDEE.map({
      container: 'map', controls: [], layers: [], center: [-411884, 4927603], zoom: 8,
    });
    window.scaleline = new IDEE.control.ScaleLine({ vendorOptions: options });
    window.mapjs.addControls(window.scaleline);
  }, vendorOptions);
};

test.describe('ScaleLine en OpenLayers', () => {
  test('usa ol/control/ScaleLine, cambia de unidades y se quita al eliminarlo', async ({ page }) => {
    await openMap(page, {});
    expect(await page.evaluate(() => window.scaleline.getImpl() instanceof ol.control.ScaleLine))
      .toBe(true);
    expect(await page.evaluate(() => window.scaleline.options.position)).toBe('down');
    const inner = page.locator('.m-control-panel.m-scaleline .ol-scale-line .ol-scale-line-inner');
    await expect(inner).toHaveText(/^\d+ (m|km)$/);

    await page.evaluate(() => window.scaleline.getImpl().setUnits('imperial'));
    await expect(inner).toHaveText(/^\d+ (in|ft|mi)$/);

    await page.evaluate(() => window.mapjs.removeControls(window.scaleline));
    await expect(page.locator('.ol-scale-line')).toHaveCount(0);
  });

  test('mantiene la barra por tramos de OpenLayers', async ({ page }) => {
    await openMap(page, { bar: true, steps: 2, text: true });
    await expect(page.locator('.ol-scale-bar .ol-scale-singlebar')).toHaveCount(2);
    await expect(page.locator('.ol-scale-bar .ol-scale-text')).toHaveText(/^1 : \S/);
  });
});
