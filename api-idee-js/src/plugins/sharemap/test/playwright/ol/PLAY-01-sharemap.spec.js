import { test, expect } from '@playwright/test';

const DATA = 'https://datos.sharemap.test';

const ZONES_GEOJSON = {
  type: 'FeatureCollection',
  features: [{
    type: 'Feature',
    properties: { atribucion: 'Zona de prueba', url: 'https://zona.sharemap.test/' },
    geometry: {
      type: 'Polygon',
      coordinates: [[[-20, 25], [10, 25], [10, 50], [-20, 50], [-20, 25]]],
    },
  }],
};

test('Test plugin ShareMap', async ({ page }) => {
  await page.route(`${DATA}/**`, (route) => route.fulfill({
    contentType: 'application/json',
    body: JSON.stringify(ZONES_GEOJSON),
  }));
  await page.goto('/src/plugins/sharemap/test/playwright/ol/sharemap-ol.html', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    window.mapjs = IDEE.map({
      container: 'mapjs',
    });
    window.mp = new IDEE.plugin.ShareMap({ shareLayer: true });
    window.mapjs.addPlugin(window.mp);
  });

  const nPlugins = await page.evaluate(() => window.mapjs.getPlugins(window.mp.name).length);
  expect(nPlugins).toBe(1);

  await page.evaluate((data) => {
    window.mapjs.addLayers(new IDEE.layer.GeoJSON({ name: 'capa_usuario', url: `${data}/usuario.geojson` }));
    window.mapjs.addControls(new IDEE.control.Attributions({
      url: `${data}/zonas.geojson`, type: 'geojson', layerName: 'zonas_sharemap', scale: 100000000,
    }));
  }, DATA);
  await expect.poll(() => page.evaluate(() => window.mapjs.getLayers()
    .some((layer) => layer.name === 'zonas_sharemap'))).toBe(true);

  const params = await page.evaluate(() => window.mp.controls[0].getLayers().join('|'));
  expect(params).toContain('capa_usuario');
  expect(params).not.toContain('zonas_sharemap');
});
