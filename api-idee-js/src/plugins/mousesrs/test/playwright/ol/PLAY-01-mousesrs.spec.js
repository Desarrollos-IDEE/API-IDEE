import { test, expect } from '@playwright/test';

test('Test plugin MouseSRS', async ({ page }) => {
  await page.goto('/src/plugins/mousesrs/test/playwright/ol/mousesrs-ol.html', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    window.mapjs = IDEE.map({
      container: 'mapjs',
    });
    window.mp = new IDEE.plugin.MouseSRS();
    window.mapjs.addPlugin(window.mp);
  });

  const nPlugins = await page.evaluate(() => window.mapjs.getPlugins(window.mp.name).length);
  expect(nPlugins).toBe(1);
});

const PAGE = '/src/plugins/mousesrs/test/playwright/ol/mousesrs-ol.html';
const READOUT = '.m-mousesrs-container .m-mouse-srs';
const COVERAGE = 'OGCApiCoverage';
const WAIT = { timeout: 15000 };

const openMap = async (page) => {
  await page.route('https://epsg.io/**', (route) => route.fulfill({
    status: 404, headers: { 'access-control-allow-origin': '*' }, body: '',
  }));
  await page.route(/^https:\/\/(servicios|api-coverages)\.idee\.es\//, (route) => route.abort());
  await page.goto(PAGE, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    IDEE.config.baseLayer = [];
    window.mapjs = IDEE.map({
      container: 'mapjs', controls: [], layers: [], center: [-411884, 4927603], zoom: 6,
    });
  });
};

const addPlugin = async (page, options) => {
  await page.evaluate((pluginOptions) => {
    window.mp = new IDEE.plugin.MouseSRS(pluginOptions);
    window.mapjs.addPlugin(window.mp);
  }, options);
  await page.waitForSelector(READOUT, { state: 'attached' });
};

const moveToCenter = async (page) => {
  const rect = await page.evaluate(() => {
    const box = window.mapjs.getMapImpl().getViewport().getBoundingClientRect();
    return {
      left: box.left, top: box.top, width: box.width, height: box.height,
    };
  });
  await page.mouse.move(rect.left + rect.width / 2 + 1, rect.top + rect.height / 2);
  await page.mouse.move(rect.left + rect.width / 2, rect.top + rect.height / 2);
  return [rect.width / 2, rect.height / 2];
};

const readout = (page) => page.evaluate((selector) => {
  const element = document.querySelector(selector);
  const text = element ? element.textContent : '';
  const [values, label] = text.split(' | ');
  return {
    values: (values || '').split(/ +/).filter(Boolean),
    label: (label || '').trim(),
    hasZ: element !== null && element.querySelector('.m-mousesrs-z') !== null,
  };
}, READOUT);

const expectCoordinates = async (page, pixel, srs, tolerance) => {
  await expect.poll(async () => (await readout(page)).values.length, WAIT).toBe(2);
  const expected = await page.evaluate(([x, y, code]) => {
    const olMap = window.mapjs.getMapImpl();
    const coordinate = olMap.getCoordinateFromPixel([x, y]);
    return ol.proj.transform(coordinate, olMap.getView().getProjection(), code);
  }, [...pixel, srs]);
  const { values } = await readout(page);
  expect(Math.abs(Number(values[0].replace(',', '.')) - expected[0])).toBeLessThan(tolerance);
  expect(Math.abs(Number(values[1].replace(',', '.')) - expected[1])).toBeLessThan(tolerance);
};

const replacesReadout = async (page, action) => {
  const previous = await page.locator(READOUT).elementHandle();
  await action();
  await expect.poll(() => previous.evaluate((element) => element.isConnected), WAIT).toBe(false);
  await page.waitForSelector(READOUT, { state: 'attached' });
};

const typeEPSG = async (page, code) => {
  await page.locator(READOUT).click();
  await page.locator('#m-mousesrs-epsg-input').focus();
  await page.locator('#m-mousesrs-epsg-add').dispatchEvent('mousedown');
  await page.locator('#m-mousesrs-epsg-input').fill(code);
  await replacesReadout(page, () => page.keyboard.press('Enter'));
};

test.describe('MouseSRS en OpenLayers', () => {
  test.beforeEach(async ({ page }) => {
    await openMap(page);
  });

  test('sin activeZ, o con activeZ false, muestra X e Y en EPSG:4326 sin Z', async ({ page }) => {
    await addPlugin(page, { activeZ: false });
    const pixel = await moveToCenter(page);
    await expectCoordinates(page, pixel, 'EPSG:4326', 0.001);
    expect(await readout(page)).toMatchObject({ label: 'WGS84', hasZ: false });
    await page.evaluate(() => window.mapjs.removePlugins(window.mp));

    await addPlugin(page, {});
    await moveToCenter(page);
    expect(await page.evaluate(() => window.mp.activeZ)).toBe(false);
    await expectCoordinates(page, pixel, 'EPSG:4326', 0.001);
    expect((await readout(page)).hasZ).toBe(false);
  });

  test('el selector cambia a EPSG:25830 y un EPSG inválido vuelve a EPSG:4326', async ({ page }) => {
    await addPlugin(page, {});
    const pixel = await moveToCenter(page);
    await page.locator(READOUT).click();
    await page.locator('#m-mousesrs-epsg-input').focus();
    await replacesReadout(page, () => page.locator('#m-mousesrs-epsg-list [data-value="EPSG:25830"]').dispatchEvent('mousedown'));
    await moveToCenter(page);
    await expectCoordinates(page, pixel, 'EPSG:25830', 1);
    expect((await readout(page)).label).toBe('EPSG:25830');

    await typeEPSG(page, '999999');
    await expect(page.locator('.m-dialog.error')).toBeVisible(WAIT);
    await page.locator('.m-dialog.error div.m-button > button').click();
    await moveToCenter(page);
    await expectCoordinates(page, pixel, 'EPSG:4326', 0.001);
    expect((await readout(page)).label).not.toBe('EPSG:999999');
  });

  test('ogcapicoverage con activeZ añade la capa de cobertura oculta y la quita al eliminar el plugin', async ({ page }) => {
    const coverage = () => page.evaluate((name) => window.mapjs.getLayers()
      .filter((layer) => layer.name === name)
      .map((layer) => layer.displayInLayerSwitcher), COVERAGE);

    await addPlugin(page, { activeZ: true, mode: 'wcs' });
    expect(await coverage()).toEqual([]);
    await page.evaluate(() => window.mapjs.removePlugins(window.mp));

    await addPlugin(page, { activeZ: true, mode: 'ogcapicoverage' });
    await expect.poll(coverage, WAIT).toEqual([false]);
    await page.evaluate(() => window.mapjs.removePlugins(window.mp));
    expect(await coverage()).toEqual([]);
  });
});
