import { test, expect } from '@playwright/test';
import { routePng } from '../common/mocks';

const WMS = 'https://wms.tileload.test/wms';

test('Capa WMS - tileLoadFunction', async ({ page }) => {
  let loadedTiles = 0;

  page.on('console', (message) => {
    if (message.type() === 'log' && message.text() === 'tile cargada') {
      loadedTiles += 1;
    }
  });
  await routePng(page, `${WMS}**`);

  await page.goto('/test/playwright/ol/basic-ol.html');

  await page.evaluate((url) => {
    IDEE.config.baseLayer = [];
    window.mapjs = IDEE.map({
      container: 'map',
      layers: [],
    });
    const wms = new IDEE.layer.WMS(
      {
        url,
        name: 'AU.AdministrativeBoundary',
        tiled: true,
        useCapabilities: false,
      },
      {
      },
      {
        tileLoadFunction: (imageTile, src) => {
          // eslint-disable-next-line no-param-reassign
          imageTile.getImage().src = src;
          // eslint-disable-next-line no-console -- el test escucha este mensaje en la consola
          console.log('tile cargada');
        },
      },
    );
    window.mapjs.addLayers([wms]);
  }, WMS);
  await expect.poll(() => loadedTiles, { timeout: 15000 }).toBeGreaterThan(0);
});
