import { readFileSync } from 'fs';
import { test, expect } from '@playwright/test';

test('Test plugin Infocoordinates', async ({ page }) => {
  // Sin esperar al evento load: depende de iconos y fuentes remotos que la prueba no necesita
  await page.goto('/src/plugins/infocoordinates/test/playwright/ol/infocoordinates-ol.html', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    window.mapjs = IDEE.map({
      container: 'mapjs',
    });
    window.mp = new IDEE.plugin.Infocoordinates();
    window.mapjs.addPlugin(window.mp);
  });

  const nPlugins = await page.evaluate(() => window.mapjs.getPlugins(window.mp.name).length);
  expect(nPlugins).toBe(1);
});

const PAGE = '/src/plugins/infocoordinates/test/playwright/ol/infocoordinates-ol.html';
const WAIT = { timeout: 15000 };
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'POST, OPTIONS',
  'access-control-allow-headers': 'accept, content-type',
};

const mockServices = async (page, altitude) => {
  const requests = [];
  await page.route('https://epsg.io/**', (route) => route.fulfill({ status: 404, headers: CORS, body: '' }));
  await page.route('https://api-processes.idee.es/**', (route) => {
    let response;
    if (route.request().method() === 'OPTIONS') {
      response = route.fulfill({ status: 204, headers: CORS });
    } else {
      requests.push(route.request().postDataJSON());
      response = route.fulfill({
        status: 200,
        headers: CORS,
        contentType: 'application/json',
        body: JSON.stringify({ values: [altitude] }),
      });
    }
    return response;
  });
  return requests;
};

const openMap = async (page, options = {}) => {
  await page.goto(PAGE, { waitUntil: 'domcontentloaded' });
  await page.evaluate((pluginOptions) => {
    IDEE.config.baseLayer = [];
    window.mapjs = IDEE.map({
      container: 'mapjs', controls: [], layers: [], center: [-411884, 4927603], zoom: 6,
    });
    window.mp = new IDEE.plugin.Infocoordinates({ collapsed: false, ...pluginOptions });
    window.mapjs.addPlugin(window.mp);
  }, options);
  await expect.poll(() => page.evaluate(() => document.body.style.cursor), WAIT).toBe('crosshair');
};

const tabs = (page) => page.locator('.m-infocoordinates-tabs .tablinks');

const clickMap = async (page, [dx, dy]) => {
  const previous = await tabs(page).count();
  const pixel = await page.evaluate(([offsetX, offsetY]) => {
    const box = window.mapjs.getMapImpl().getViewport().getBoundingClientRect();
    return [box.width / 2 + offsetX, box.height / 2 + offsetY, box.left, box.top];
  }, [dx, dy]);
  await page.mouse.click(pixel[2] + pixel[0], pixel[3] + pixel[1]);
  await expect(tabs(page)).toHaveCount(previous + 1, WAIT);
  return page.evaluate(([x, y]) => window.mapjs.getMapImpl().getCoordinateFromPixel([x, y]), pixel);
};

const text = (page, selector) => page.locator(selector).textContent();

const toNumber = (value) => Number(value.replace(/\./g, '').replace(',', '.'));

const transform = (page, coordinate, srs) => page.evaluate(([xy, code]) => ol.proj.transform(xy, 'EPSG:3857', code), [coordinate, srs]);

const crosshairs = (page) => page.evaluate(() => {
  const layer = window.mapjs.getLayers().find((l) => l.name === 'infocoordinatesLayerFeatures');
  return layer
    ? layer.getFeatures().map((feature) => {
      const { icon } = feature.getStyle().getOptions();
      return { glyph: icon.class, color: icon.color };
    })
    : null;
});

const chooseSRS = async (page, code) => {
  await page.locator('#m-infocoordinates-epsg-input').focus();
  await page.locator(`#m-infocoordinates-epsg-list [data-value="${code}"]`).dispatchEvent('mousedown');
};

test.describe('Infocoordinates en OpenLayers', () => {
  test('muestra las coordenadas del punto pulsado y la altitud del servicio', async ({ page }) => {
    const requests = await mockServices(page, 657.891);
    await openMap(page);
    await expect(page.locator('.arrow-down')).toHaveCount(0);

    const coordinate = await clickMap(page, [0, 0]);
    await expect(page.locator('#m-infocoordinates-point')).toHaveText('1');
    await expect(page.locator('#m-infocoordinates-altitude')).toHaveText('657,89', WAIT);
    expect(Math.abs(toNumber(await text(page, '#m-infocoordinates-coordX')) - coordinate[0])).toBeLessThan(1);
    expect(Math.abs(toNumber(await text(page, '#m-infocoordinates-coordY')) - coordinate[1])).toBeLessThan(1);
    expect(requests[0].inputs.crs).toBe(3857);

    await chooseSRS(page, 'EPSG:4326');
    const lonLat = await transform(page, coordinate, 'EPSG:4326');
    await expect(page.locator('#m-infocoordinates-geo-coords')).toBeVisible();
    expect(Math.abs(toNumber(await text(page, '#m-infocoordinates-longitude')) - lonLat[0])).toBeLessThan(0.001);
    expect(Math.abs(toNumber(await text(page, '#m-infocoordinates-latitude')) - lonLat[1])).toBeLessThan(0.001);

    await page.locator('#m-infocoordinates-buttonConversorFormat').check();
    await expect(page.locator('#m-infocoordinates-latitude')).toHaveText(/^\d+° \d{2}′ \d{2},\d{2}″ N$/);
    await expect(page.locator('#m-infocoordinates-longitude')).toHaveText(/^\d+° \d{2}′ \d{2},\d{2}″ W$/);
  });

  test('muestra «Sin datos» si el servicio no tiene altitud', async ({ page }) => {
    await mockServices(page, -9999);
    await openMap(page);
    await clickMap(page, [0, 0]);
    await expect(page.locator('#m-infocoordinates-altitude')).toHaveText('Sin datos', WAIT);
  });

  test('cambia a EPSG:25830 y mantiene el SRS si el EPSG escrito no es válido', async ({ page }) => {
    await mockServices(page, 100);
    await openMap(page);
    const coordinate = await clickMap(page, [0, 0]);

    await chooseSRS(page, 'EPSG:25830');
    const expected = await transform(page, coordinate, 'EPSG:25830');
    await expect(page.locator('#m-infocoordinates-epsg-input')).toHaveValue('EPSG:25830');
    expect(Math.abs(toNumber(await text(page, '#m-infocoordinates-coordX')) - expected[0])).toBeLessThan(1);
    expect(Math.abs(toNumber(await text(page, '#m-infocoordinates-coordY')) - expected[1])).toBeLessThan(1);

    await page.locator('#m-infocoordinates-epsg-input').focus();
    await page.locator('#m-infocoordinates-epsg-add').dispatchEvent('mousedown');
    await page.locator('#m-infocoordinates-epsg-input').fill('999999');
    await page.keyboard.press('Enter');
    await expect(page.locator('.m-dialog.error')).toBeVisible(WAIT);
    await expect(page.locator('#m-infocoordinates-epsg-input')).toHaveValue('EPSG:25830');
  });

  test('con epsgResults muestra todos los EPSG sin selector', async ({ page }) => {
    await mockServices(page, 100);
    await openMap(page, { epsgResults: [25830, 4326] });
    await expect(page.locator('#m-infocoordinates-epsg-input')).toHaveCount(0);

    const coordinate = await clickMap(page, [0, 0]);
    const expected = await transform(page, coordinate, 'EPSG:25830');
    expect(Math.abs(toNumber(await text(page, '#m-infocoordinates-coordX-EPSG-25830')) - expected[0])).toBeLessThan(1);
    await expect(page.locator('#m-infocoordinates-latitude-EPSG-4326')).not.toHaveText('--');
  });

  test('renumera al eliminar un punto y muestra u oculta sus coordenadas', async ({ page }) => {
    await mockServices(page, 100);
    await openMap(page);
    await clickMap(page, [-100, 0]);
    await clickMap(page, [0, 0]);
    await clickMap(page, [100, 0]);

    await page.locator('#tablink2').click();
    await page.locator('#m-infocoordinates-buttonRemovePoint').click();
    await expect(tabs(page)).toHaveText(['1', '2']);
    await expect(page.locator('#tablink2')).toHaveClass(/active/);
    await expect(page.locator('.contenedorPunto, .contenedorPuntoSelect')).toHaveCount(2);
    expect(await crosshairs(page)).toEqual([
      { glyph: '+', color: '#2690e7' },
      { glyph: '+', color: 'black' },
    ]);

    await page.locator('#m-infocoordinates-buttonDisplayAllPoints').click();
    await expect(page.locator('.m-infocoordinates-annotation')).toHaveCount(2);
    await expect(page.locator('.contenedorPuntoSelect')).toBeHidden();

    await page.locator('#m-infocoordinates-buttonDisplayAllPoints').click();
    await expect(page.locator('.m-infocoordinates-annotation')).toHaveCount(0);
    await expect(page.locator('.contenedorPuntoSelect')).toBeVisible();
  });

  test('descarga las coordenadas en CSV', async ({ page }) => {
    await mockServices(page, 657.891);
    await openMap(page, { outputDownloadFormat: 'csv' });
    const coordinate = await clickMap(page, [0, 0]);
    await expect(page.locator('#m-infocoordinates-altitude')).toHaveText('657,89', WAIT);

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('#m-infocoordinates-buttonImportAllPoints').click(),
    ]);
    const lines = readFileSync(await download.path(), 'utf8').trim().split('\n');
    expect(lines[0]).toBe('Punto,X,Y,Alt,EPSG');
    const [number, x, y, altitude, srs] = lines[1].split(',');
    expect(number).toBe('1');
    expect(Math.abs(Number(x) - coordinate[0])).toBeLessThan(1);
    expect(Math.abs(Number(y) - coordinate[1])).toBeLessThan(1);
    expect(altitude).toBe('657.89');
    expect(srs).toBe('EPSG:3857');
  });

  test('conserva su estado al recrearse con sus opciones tras beforeImplementationChange', async ({ page }) => {
    const panel = () => page.evaluate(() => [
      'point', 'latitude', 'longitude', 'altitude',
    ].map((field) => document.getElementById(`m-infocoordinates-${field}`).textContent));
    await mockServices(page, 657.891);
    await openMap(page);
    await clickMap(page, [-100, 0]);
    await clickMap(page, [100, 0]);
    await expect(page.locator('#m-infocoordinates-altitude')).toHaveText('657,89', WAIT);
    await page.locator('#tablink1').click();
    await chooseSRS(page, 'EPSG:4326');
    await page.locator('#m-infocoordinates-buttonConversorFormat').check();
    const before = await panel();

    const saved = await page.evaluate(() => ({
      accepted: window.mp.beforeImplementationChange(),
      state: window.mp.options.implementationState,
      rest: window.mp.getAPIRest(),
    }));
    expect(saved.accepted).toBe(true);
    expect(saved.state).toMatchObject({ selected: 0, srs: 'EPSG:4326', gms: true });
    expect(saved.state.points.map(({ altitude }) => altitude)).toEqual([657.891, 657.891]);
    expect(saved.rest).not.toContain('implementationState');

    const restored = await page.evaluate(() => {
      const options = structuredClone(window.mp.options);
      window.mapjs.removePlugins(window.mp);
      window.mp = new IDEE.plugin.Infocoordinates(options);
      window.mapjs.addPlugin(window.mp);
      return 'implementationState' in window.mp.options;
    });
    expect(restored).toBe(false);
    await expect(tabs(page)).toHaveText(['1', '2'], WAIT);
    await expect(page.locator('#tablink1')).toHaveClass(/active/);
    await expect(page.locator('#m-infocoordinates-epsg-input')).toHaveValue('EPSG:4326');
    await expect(page.locator('#m-infocoordinates-buttonConversorFormat')).toBeChecked();
    expect(await panel()).toEqual(before);
    expect(await crosshairs(page)).toHaveLength(2);
  });
});
