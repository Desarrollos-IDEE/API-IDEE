import { test, expect } from '@playwright/test';

test('Test plugin ViewManagement', async ({ page }) => {
  await page.goto('/src/plugins/viewmanagement/test/playwright/ol/viewmanagement-ol.html', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    window.mapjs = IDEE.map({
      container: 'mapjs',
    });
    window.mp = new IDEE.plugin.ViewManagement();
    window.mapjs.addPlugin(window.mp);
  });

  const nPlugins = await page.evaluate(() => window.mapjs.getPlugins(window.mp.name).length);
  expect(nPlugins).toBe(1);
});

const PAGE = '/src/plugins/viewmanagement/test/playwright/ol/viewmanagement-ol.html';
const BBOX = [-500000, 4800000, -300000, 5000000];
const CENTER = [-412305.1, 4926696.7];
const DEFAULT_CENTER = [-356188.1915089525, 4742037.53423241];

const openMap = async (page, projection = 'EPSG:3857*m') => {
  await page.goto(PAGE, { waitUntil: 'domcontentloaded' });
  await page.evaluate((code) => {
    IDEE.config.baseLayer = [];
    window.mapjs = IDEE.map({
      container: 'mapjs', controls: [], layers: [], projection: code,
    });
  }, projection);
};

const addPlugin = async (page, options = {}) => {
  await page.evaluate((pluginOptions) => {
    window.mp = new IDEE.plugin.ViewManagement({ collapsed: false, ...pluginOptions });
    window.mapjs.addPlugin(window.mp);
  }, options);
  await page.waitForSelector('#m-viewmanagement-previews');
};

const view = (page) => page.evaluate(() => {
  const olView = window.mapjs.getMapImpl().getView();
  return { center: olView.getCenter(), zoom: olView.getZoom() };
});

const toLonLat = (page, point) => page.evaluate((xy) => ol.proj.toLonLat(xy), point);

const expectNear = (actual, expected, tolerance) => {
  expect(Math.abs(actual[0] - expected[0])).toBeLessThan(tolerance);
  expect(Math.abs(actual[1] - expected[1])).toBeLessThan(tolerance);
};

const moveTo = (page, center, zoom) => page.evaluate(([xy, level]) => new Promise((resolve) => {
  const olMap = window.mapjs.getMapImpl();
  olMap.once('moveend', () => resolve());
  olMap.getView().setCenter(xy);
  olMap.getView().setZoom(level);
}), [center, zoom]);

test.describe('ViewManagement en OpenLayers', () => {
  test('las vistas se leen en EPSG:3857 y se transforman; Z se ignora', async ({ page }) => {
    await openMap(page, 'EPSG:4326*d');
    await addPlugin(page, {
      predefinedZoom: [
        { name: 'Vista A', bbox: BBOX },
        { name: 'Vista B', center: CENTER, zoom: 8 },
        { name: 'Vista C', center: [...CENTER, 3000], zoom: 8 },
        { center: CENTER, zoom: 8 },
      ],
    });
    await page.locator('#m-viewmanagement-predefinedzoom').click();
    const buttons = page.locator('#m-predefinedzoom-panel .m-predefinedzoom-button-container');
    await expect(buttons).toHaveText(['Vista A', 'Vista B', 'Vista C', 'Vista 4']);
    await expect(page.locator('#m-predefinedzoom-4')).toHaveAttribute('title', 'Vista 4');

    await buttons.nth(1).click();
    const withoutZ = await view(page);
    expect(withoutZ.zoom).toBe(8);
    expectNear(withoutZ.center, await toLonLat(page, CENTER), 0.0001);

    await buttons.nth(2).click();
    expect(await view(page)).toEqual(withoutZ);

    await buttons.nth(0).click();
    const bboxCenter = await toLonLat(page, [(BBOX[0] + BBOX[2]) / 2, (BBOX[1] + BBOX[3]) / 2]);
    expectNear((await view(page)).center, bboxCenter, 0.05);
  });

  test('la vista por defecto se transforma a la proyección del mapa', async ({ page }) => {
    await openMap(page, 'EPSG:4326*d');
    await addPlugin(page);
    await page.locator('#m-viewmanagement-predefinedzoom').click();
    const state = await view(page);
    expect(state.zoom).toBe(6);
    expectNear(state.center, await toLonLat(page, DEFAULT_CENTER), 0.0001);
  });

  test('una configuración inválida se notifica en un diálogo y el resto de controles siguen', async ({ page }) => {
    await openMap(page);
    await addPlugin(page, { predefinedZoom: [{ name: 'Mixta', bbox: BBOX, zoom: 3 }] });

    const dialog = page.locator('.m-dialog.error');
    await expect(dialog).toHaveCount(1);
    await expect(dialog).toContainText('Mixta');
    await expect(page.locator('#m-viewmanagement-predefinedzoom')).toHaveCount(0);
    await expect(page.locator('#m-viewmanagement-zoomextent')).toHaveCount(1);
    await expect(page.locator('#m-viewmanagement-viewhistory')).toHaveCount(1);
    await expect(page.locator('#m-viewmanagement-zoompanel')).toHaveCount(1);
  });

  test('el zoom al recuadro activa DragZoom y Escape lo desactiva', async ({ page }) => {
    await openMap(page);
    await page.evaluate(() => {
      window.mapDragZooms = window.mapjs.getMapImpl().getInteractions().getArray()
        .filter((interaction) => interaction instanceof ol.interaction.DragZoom);
    });
    await addPlugin(page);
    const dragZoomActive = () => page.evaluate(() => window.mapjs.getMapImpl().getInteractions()
      .getArray().filter((interaction) => interaction instanceof ol.interaction.DragZoom
        && !window.mapDragZooms.includes(interaction))
      .map((interaction) => interaction.getActive()));

    await page.locator('#m-viewmanagement-zoomextent').click();
    expect(await dragZoomActive()).toEqual([true]);
    await page.keyboard.press('Escape');
    expect(await dragZoomActive()).toEqual([false]);
    await expect(page.locator('#m-viewmanagement-zoomextent')).not.toHaveClass(/activated/);
  });

  test('el historial vuelve atrás y adelante y descarta la rama futura', async ({ page }) => {
    await openMap(page);
    await addPlugin(page);
    await moveTo(page, [-400000, 4900000], 7);
    await moveTo(page, [-300000, 4800000], 8);
    await moveTo(page, [-200000, 4700000], 9);
    await page.locator('#m-viewmanagement-viewhistory').click();

    await page.locator('#m-historyprevious-button').click();
    expect(await view(page)).toEqual({ center: [-300000, 4800000], zoom: 8 });
    await page.locator('#m-historyprevious-button').click();
    expect(await view(page)).toEqual({ center: [-400000, 4900000], zoom: 7 });
    await page.locator('#m-historynext-button').click();
    expect(await view(page)).toEqual({ center: [-300000, 4800000], zoom: 8 });

    await moveTo(page, [-100000, 4600000], 10);
    await page.locator('#m-historynext-button').click();
    expect(await view(page)).toEqual({ center: [-100000, 4600000], zoom: 10 });
    await page.locator('#m-historyprevious-button').click();
    expect(await view(page)).toEqual({ center: [-300000, 4800000], zoom: 8 });
  });

  test('las herramientas de zoom suman y restan un nivel', async ({ page }) => {
    await openMap(page);
    await addPlugin(page);
    await moveTo(page, CENTER, 8);
    await page.locator('#m-viewmanagement-zoompanel').click();

    await page.locator('#m-zoompanel-zoomin').click();
    expect((await view(page)).zoom).toBe(9);
    await page.locator('#m-zoompanel-zoomout').click();
    await page.locator('#m-zoompanel-zoomout').click();
    expect((await view(page)).zoom).toBe(7);
  });
});
