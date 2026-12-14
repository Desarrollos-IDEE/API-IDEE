import { test, expect } from '@playwright/test';

const DATA = 'https://datos.incicarto.test';

const POLYGON_GEOJSON = {
  type: 'FeatureCollection',
  features: [{
    type: 'Feature',
    properties: { atribucion: 'Zona de prueba', url: 'https://zona.incicarto.test/' },
    geometry: {
      type: 'Polygon',
      coordinates: [[[-20, 25], [10, 25], [10, 50], [-20, 50], [-20, 25]]],
    },
  }],
};

test('Test plugin Incicarto', async ({ page }) => {
  await page.route(`${DATA}/**`, (route) => route.fulfill({
    contentType: 'application/json',
    body: JSON.stringify(POLYGON_GEOJSON),
  }));
  // Sin esperar al evento load: depende de iconos y fuentes remotos que la prueba no necesita
  await page.goto('/src/plugins/incicarto/test/playwright/ol/incicarto-ol.html', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    window.mapjs = IDEE.map({
      container: 'mapjs',
    });
    window.mp = new IDEE.plugin.Incicarto();
    window.mapjs.addPlugin(window.mp);
  });

  const nPlugins = await page.evaluate(() => window.mapjs.getPlugins(window.mp.name).length);
  expect(nPlugins).toBe(1);

  await page.evaluate((data) => {
    window.mapjs.addLayers(new IDEE.layer.GeoJSON({ name: 'capa_usuario', url: `${data}/usuario.geojson` }));
    window.mapjs.addLayers(new IDEE.layer.GeoJSON(
      { name: 'capa_oculta', url: `${data}/oculta.geojson` },
      { displayInLayerSwitcher: false },
    ));
    window.mapjs.addControls(new IDEE.control.Attributions({
      url: `${data}/zonas.geojson`, type: 'geojson', layerName: 'zonas_incicarto', scale: 100000000,
    }));
  }, DATA);
  await expect.poll(() => page.evaluate(() => ['capa_usuario', 'capa_oculta', 'zonas_incicarto']
    .map((name) => window.mapjs.getLayers().find((layer) => layer.name === name))
    .map((layer) => layer?.getFeatures().length ?? 0)))
    .toEqual([1, 1, 1]);

  const rows = await page.evaluate(() => {
    window.mp.control.renderLayers();
    return [...window.mp.control.html.querySelectorAll('li.m-incicarto-layer')]
      .map((row) => row.getAttribute('name')).sort();
  });
  expect(rows).toEqual(['capa_oculta', 'capa_usuario']);
});
