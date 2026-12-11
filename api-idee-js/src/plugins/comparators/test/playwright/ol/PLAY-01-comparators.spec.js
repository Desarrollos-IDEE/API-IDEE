import { test, expect } from '@playwright/test';

const PAGE = '/src/plugins/comparators/test/playwright/ol/comparators-ol.html';
const WAIT = { timeout: 30000 };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const LAYERS = [0, 1, 2, 3].map((i) => `WMS*Capa ${i}*https://wms.comparators.test/wms?*capa${i}*image/png*false`);

const routeExternal = (page) => page.route(/^https?:\/\/(?!localhost)/, (route) => {
  const image = /wms\.comparators\.test|GetMap/i.test(route.request().url());
  return route.fulfill({
    status: image ? 200 : 404,
    contentType: image ? 'image/png' : 'text/plain',
    headers: { 'Access-Control-Allow-Origin': '*' },
    body: image ? PNG : '',
  });
});

const openMap = async (page) => {
  await routeExternal(page);
  await page.goto(PAGE, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    window.mapjs = IDEE.map({ container: 'mapjs', controls: [] });
    window.activeControl = () => window.mp.controls[0].control;
  });
};

const addPlugin = (page, options) => page.evaluate((pluginOptions) => {
  window.mp = new IDEE.plugin.Comparators({
    collapsed: false, listLayers: pluginOptions.layers, ...pluginOptions.options,
  });
  window.mapjs.addPlugin(window.mp);
}, { layers: LAYERS, options });

test('Test plugin Comparators', async ({ page }) => {
  // Sin esperar al evento load: depende de iconos y fuentes remotos que la prueba no necesita
  await page.goto('/src/plugins/comparators/test/playwright/ol/comparators-ol.html', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    window.mapjs = IDEE.map({
      container: 'mapjs',
    });
    window.mp = new IDEE.plugin.Comparators();
    window.mapjs.addPlugin(window.mp);
  });

  const nPlugins = await page.evaluate(() => window.mapjs.getPlugins(window.mp.name).length);
  expect(nPlugins).toBe(1);
});

test.describe('Comparators en OpenLayers', () => {
  test.beforeEach(async ({ page }) => {
    await openMap(page);
  });

  test('el espejo comparte la vista y destruye los mapas secundarios al cerrarse', async ({ page }) => {
    await addPlugin(page, {
      defaultCompareMode: 'mirrorpanelParams',
      mirrorpanelParams: { defaultCompareViz: 1, modeVizTypes: [0, 1, 2, 3, 4, 5] },
    });
    await expect(page.locator('.ol-viewport')).toHaveCount(2, WAIT);
    const shared = await page.evaluate(() => {
      window.mapB = window.activeControl().mapL.B;
      return window.mapB.getMapImpl().getView() === window.mapjs.getMapImpl().getView();
    });
    expect(shared).toBe(true);

    await page.locator('#mirrorpanel-btn').click();
    await expect(page.locator('.ol-viewport')).toHaveCount(1, WAIT);
    await expect(page.locator('#lienzo')).toHaveCount(0);
    expect(await page.evaluate(() => window.mapB.getMapImpl())).toBeNull();
  });

  test('la lupa atiende cada atajo una sola vez y respeta los límites del radio', async ({ page }) => {
    await addPlugin(page, {
      defaultCompareMode: 'transparecyParams',
      enabledKeyFunctions: true,
      transparencyParams: { radius: 100, minRadius: 50, maxRadius: 150 },
    });
    await page.waitForSelector('#m-transparency-lyr');
    const radius = () => page.evaluate(() => window.activeControl().radius);

    await page.locator('#transparency-btn').click();
    await page.locator('#transparency-btn').click();
    await page.waitForSelector('#m-transparency-lyr');
    await page.keyboard.press('Control+Shift+ArrowUp');
    expect(await radius()).toBe(120);

    await [1, 2, 3].reduce(
      (previous) => previous.then(() => page.keyboard.press('Control+Shift+ArrowUp')),
      Promise.resolve(),
    );
    expect(await radius()).toBe(150);
    await [1, 2, 3, 4, 5, 6].reduce(
      (previous) => previous.then(() => page.keyboard.press('Control+Shift+ArrowDown')),
      Promise.resolve(),
    );
    expect(await radius()).toBe(50);
    expect(await page.locator('#input-transparent-radius').inputValue()).toBe('50');
  });

  test('las ventanas cargan los recursos de OpenLayers y sincronizan la vista', async ({ page }) => {
    await page.evaluate(() => {
      const container = document.createElement('div');
      container.id = 'mapjs2';
      container.style.cssText = 'position:absolute;left:0;bottom:0;width:320px;height:240px;z-index:2000';
      document.body.appendChild(container);
      window.map2 = IDEE.map({
        container: 'mapjs2', controls: [], center: [0, 0], zoom: 3,
      });
    });
    await addPlugin(page, { defaultCompareMode: 'windowsyncParams', windowsyncParams: {} });
    await page.waitForSelector('#new_windowsync');

    const scripts = await page.evaluate(() => window.activeControl().getScriptAndLink('script'));
    expect(scripts.some((script) => script.includes('.ol.min.'))).toBe(true);
    expect(scripts.some((script) => script.includes('.cesium.min.'))).toBe(false);
    expect(scripts.findIndex((script) => script.includes('configuration')))
      .toBe(scripts.findIndex((script) => script.includes('apiidee.ol.min.js')) + 1);

    await page.evaluate(() => {
      window.fakeWindow = {
        NEW_API_MAP: window.map2,
        closed: false,
        close() { this.closed = true; },
      };
      window.activeControl().addEventMap(window.fakeWindow);
    });
    const sameView = () => page.evaluate(() => {
      const [a, b] = [window.mapjs, window.map2].map((map) => map.getMapImpl().getView());
      return Math.abs(a.getZoom() - b.getZoom()) < 1e-6
        && a.getCenter().every((value, i) => Math.abs(value - b.getCenter()[i]) < 1e-6);
    });
    await expect.poll(sameView, WAIT).toBe(true);

    await page.evaluate(() => window.mapjs.setCenter({ x: -400000, y: 4900000 }));
    await expect.poll(sameView, WAIT).toBe(true);
  });
});
