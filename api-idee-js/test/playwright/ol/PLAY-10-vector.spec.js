import { test, expect } from '@playwright/test';
import registerLoadFilesTests from '../common/load-files';

test.describe('Vector layers', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/test/playwright/ol/basic-ol.html');
    await page.evaluate(() => {
      const map = IDEE.map({ container: 'map' });
      window.map = map;

      // Las capas vectoriales solo muestran su información si el control getfeatureinfo está activo
      map.addControls('getfeatureinfo');
      map.getControls('getfeatureinfo').forEach((control) => control.activate());
    });
  });

  test('Param template', async ({ page }) => {
    const textPopup = 'Popup personalizado';
    const customTemplate = `<div>${textPopup}</div>`;

    await page.waitForFunction(() => window.map.isFinished());
    await page.evaluate((temp) => {
      const ogc001 = new IDEE.layer.OGCAPIFeatures({
        url: 'https://api-features.ign.es/collections/',
        name: 'administrativeunit',
        legend: 'AU Unidades administrativas',
        extract: true,
        conditional: { nameunit: 'Lepe' },
        limit: 30,
        template: temp,
      });

      window.ogc001 = ogc001;
    }, customTemplate);

    await page.evaluate(() => {
      return new Promise((resolve) => {
        window.ogc001.on(IDEE.evt.LOAD, () => {
          resolve();
        });
        window.map.addLayers(window.ogc001);
      });
    });

    await page.click('#map', { position: { x: 599, y: 132 } });
    const popup = await page.locator('.m-popup .m-body');
    // try {
    const text = await popup.innerText({ timeout: 2000 });
    expect(text).toContain(textPopup);
    const template = await page.evaluate(() => window.ogc001.template);
    expect(template).toEqual(customTemplate);
    /* } catch (e) {
      console.warn('⚠️ Popup no apareció. El servicio podría no haber cargado los features.');
    } */
  });
});

registerLoadFilesTests('ol');
