import { test, expect } from '@playwright/test';

test('Test plugin SelectionZoom', async ({ page }) => {
  await page.goto('/src/plugins/selectionzoom/test/playwright/ol/selectionzoom-ol.html', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    window.mapjs = IDEE.map({
      container: 'mapjs',
    });
    window.mp = new IDEE.plugin.SelectionZoom();
    window.mapjs.addPlugin(window.mp);
  });

  const nPlugins = await page.evaluate(() => window.mapjs.getPlugins(window.mp.name).length);
  expect(nPlugins).toBe(1);
});

const PAGE = '/src/plugins/selectionzoom/test/playwright/ol/selectionzoom-ol.html';
const BBOX = [-500000, 4800000, -300000, 5000000];
const CENTER = [-412305.1, 4926696.7];

const openMap = async (page, projection = 'EPSG:3857*m') => {
  await page.goto(PAGE, { waitUntil: 'domcontentloaded' });
  await page.evaluate((code) => {
    IDEE.config.baseLayer = [];
    window.mapjs = IDEE.map({
      container: 'mapjs', controls: [], layers: [], projection: code,
    });
  }, projection);
};

const addPlugin = async (page, options) => {
  await page.evaluate((pluginOptions) => {
    window.mp = new IDEE.plugin.SelectionZoom({ collapsed: false, options: pluginOptions });
    window.mapjs.addPlugin(window.mp);
  }, options);
  await page.waitForSelector('#m-selectionzoom-previews');
};

const view = (page) => page.evaluate(() => {
  const olView = window.mapjs.getMapImpl().getView();
  return { center: olView.getCenter(), zoom: olView.getZoom() };
});

const expectNear = (actual, expected, tolerance) => {
  expect(Math.abs(actual[0] - expected[0])).toBeLessThan(tolerance);
  expect(Math.abs(actual[1] - expected[1])).toBeLessThan(tolerance);
};

test.describe('SelectionZoom en OpenLayers', () => {
  test('bbox y center + zoom mueven la vista, Z se ignora y al desactivar se restaura', async ({ page }) => {
    await openMap(page);
    await addPlugin(page, [
      { id: 'zona-a', bbox: BBOX },
      { id: 'zona-b', center: CENTER, zoom: 10 },
      { id: 'zona-c', center: [...CENTER, 3000], zoom: 10 },
    ]);
    const initial = await view(page);

    await page.locator('#m-selectionzoom-lyr-zona-a').click();
    expectNear((await view(page)).center, [(BBOX[0] + BBOX[2]) / 2, (BBOX[1] + BBOX[3]) / 2], 1000);

    await page.locator('#m-selectionzoom-lyr-zona-b').click();
    const withoutZ = await view(page);
    expect(withoutZ.zoom).toBe(10);
    expectNear(withoutZ.center, CENTER, 1);

    await page.locator('#m-selectionzoom-lyr-zona-c').click();
    expect(await view(page)).toEqual(withoutZ);
    await expect(page.locator('.activeSelectionZoomDiv')).toHaveCount(1);

    await page.locator('#m-selectionzoom-lyr-zona-c').click();
    await expect(page.locator('.activeSelectionZoomDiv')).toHaveCount(0);
    const restored = await view(page);
    expect(Math.round(restored.zoom)).toBe(Math.round(initial.zoom));
    expectNear(restored.center, initial.center, 50000);
  });

  test('center en EPSG:3857 se transforma a la proyección del mapa', async ({ page }) => {
    await openMap(page, 'EPSG:4326*d');
    await addPlugin(page, [{ id: 'madrid', center: CENTER, zoom: 10 }]);
    await page.locator('#m-selectionzoom-lyr-madrid').click();
    const expected = await page.evaluate((point) => ol.proj.toLonLat(point), CENTER);
    expectNear((await view(page)).center, expected, 0.0001);
  });

  test('sin title ni preview muestra el id y las opciones inválidas se excluyen en un diálogo', async ({ page }) => {
    const requests = [];
    page.on('request', (request) => requests.push(request.url()));
    await openMap(page);
    await addPlugin(page, [
      { id: 'sin-titulo', bbox: BBOX },
      { id: 'Illes Balears', title: 'Illes Balears', bbox: BBOX },
      { id: 'mal', center: [1, 2] },
      { id: 'mixta', bbox: BBOX, zoom: 3 },
    ]);

    const cards = page.locator('#m-selectionzoom-previews > div');
    await expect(cards).toHaveCount(2);
    await expect(cards.nth(0)).toHaveText('sin-titulo');
    await expect(cards.nth(0)).toHaveAttribute('aria-label', 'sin-titulo');
    await expect(cards.nth(1)).toHaveText('Illes Balears');
    await expect(page.locator('#m-selectionzoom-previews img')).toHaveCount(0);
    expect(requests.filter((url) => url.endsWith('/undefined'))).toEqual([]);

    const dialog = page.locator('.m-dialog.error');
    await expect(dialog).toHaveCount(1);
    await expect(dialog).toContainText('mal');
    await expect(dialog).toContainText('mixta');
    await dialog.locator('div.m-button > button').click();

    await cards.nth(0).click();
    await expect(cards.nth(0)).toHaveClass(/activeSelectionZoomDiv/);
  });
});
