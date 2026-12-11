import { test, expect } from '@playwright/test';

const PAGE = '/src/plugins/infocoordinates/test/playwright/cesium/infocoordinates-cesium.html';
const WAIT = { timeout: 30000 };
const WEST = [-3.7, 40.4];
const EAST = [-1.5, 41.5];
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'POST, OPTIONS',
  'access-control-allow-headers': 'accept, content-type',
};

test.describe.configure({ timeout: 120000 });

const mockElevation = async (page, respond) => {
  const requests = [];
  await page.route('https://api-processes.idee.es/**', (route) => {
    let response;
    if (route.request().method() === 'OPTIONS') {
      response = route.fulfill({ status: 204, headers: CORS });
    } else {
      requests.push(route.request().postDataJSON());
      response = respond(route, requests.length);
    }
    return response;
  });
  return requests;
};

const fulfillAltitude = (route, altitude) => route.fulfill({
  status: 200,
  headers: CORS,
  contentType: 'application/json',
  body: JSON.stringify({ values: [altitude] }),
});

const openMap = async (page) => {
  await page.goto(PAGE, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    IDEE.config.baseLayer = [];
    if (IDEE.config.terrain) IDEE.config.terrain.default = [];
    window.mapjs = IDEE.map({
      container: 'mapjs', controls: [], layers: [], center: [-2.6, 41], zoom: 7,
    });
    window.mp = new IDEE.plugin.Infocoordinates({ collapsed: false });
    window.mapjs.addPlugin(window.mp);
  });
  await expect.poll(() => page.evaluate(() => document.body.style.cursor), WAIT).toBe('crosshair');
};

const tabs = (page) => page.locator('.m-infocoordinates-tabs .tablinks');

const clickPixel = async (page, pixel) => {
  await page.mouse.move(pixel.x + 1, pixel.y);
  await page.mouse.click(pixel.x, pixel.y);
};

const clickGlobe = async (page, [lon, lat]) => {
  const previous = await tabs(page).count();
  const pixel = await page.evaluate(([x, y]) => {
    const { scene } = window.mapjs.getMapImpl();
    const point = Cesium.SceneTransforms.worldToWindowCoordinates(
      scene,
      Cesium.Cartesian3.fromDegrees(x, y),
    );
    const rect = scene.canvas.getBoundingClientRect();
    return { x: rect.left + point.x, y: rect.top + point.y };
  }, [lon, lat]);
  await clickPixel(page, pixel);
  await expect(tabs(page)).toHaveCount(previous + 1, WAIT);
};

const toNumber = (value) => Number(value.replace(/\./g, '').replace(',', '.'));

const panelNumber = async (page, selector) => toNumber(await page.locator(selector).textContent());

const entities = (page) => page.evaluate(() => {
  const [dataSource] = window.mapjs.getMapImpl().dataSources.getByName('infocoordinates');
  return dataSource
    ? dataSource.entities.values.map((entity) => ({
      id: entity.id,
      text: entity.label.text.getValue(),
      show: entity.label.show === undefined ? true : entity.label.show.getValue(),
    }))
    : null;
});

const crosshairPixels = (page) => page.evaluate(() => {
  const [dataSource] = window.mapjs.getMapImpl().dataSources.getByName('infocoordinates');
  const images = dataSource.entities.values
    .filter((entity) => entity.billboard)
    .map((entity) => entity.billboard.image.getValue());
  return Promise.all(images.map((src) => new Promise((resolve) => {
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const context = canvas.getContext('2d');
      context.drawImage(image, 0, 0);
      const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
      resolve(data.filter((value, index) => index % 4 === 3 && value > 0).length);
    };
    image.src = src;
  })));
});

const chooseSRS = async (page, code) => {
  await page.locator('#m-infocoordinates-epsg-input').focus();
  await page.locator(`#m-infocoordinates-epsg-list [data-value="${code}"]`).dispatchEvent('mousedown');
};

test.describe('Infocoordinates en Cesium', () => {
  let errors;

  test.beforeEach(async ({ page }) => {
    errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
  });

  test('añade el punto pulsado sobre el globo con sus coordenadas y altitud', async ({ page }) => {
    const requests = await mockElevation(page, (route) => fulfillAltitude(route, 845.5));
    await openMap(page);

    await clickGlobe(page, WEST);
    await expect(page.locator('#m-infocoordinates-point')).toHaveText('1');
    await expect(page.locator('#m-infocoordinates-altitude')).toHaveText('845,50', WAIT);
    await expect(page.locator('#m-infocoordinates-epsg-input')).toHaveValue('EPSG:4979');
    expect(Math.abs(await panelNumber(page, '#m-infocoordinates-longitude') - WEST[0])).toBeLessThan(0.05);
    expect(Math.abs(await panelNumber(page, '#m-infocoordinates-latitude') - WEST[1])).toBeLessThan(0.05);
    expect(await entities(page)).toEqual([{ id: 'infocoordinates-1', text: '1', show: true }]);
    const pixels = await crosshairPixels(page);
    expect(pixels).toHaveLength(1);
    expect(pixels[0]).toBeGreaterThan(0);

    const expected = await page.evaluate((lonLat) => proj4('EPSG:4326', 'EPSG:3857', lonLat), WEST);
    const { crs, geom } = requests[0].inputs;
    const [x, y] = JSON.parse(geom).geometry.coordinates;
    expect(crs).toBe(3857);
    expect(Math.abs(x - expected[0])).toBeLessThan(5000);
    expect(Math.abs(y - expected[1])).toBeLessThan(5000);
  });

  test('no añade puntos al pulsar sobre el cielo', async ({ page }) => {
    await mockElevation(page, (route) => fulfillAltitude(route, 100));
    await openMap(page);
    await page.evaluate(() => {
      window.mapjs.getMapImpl().camera.setView({
        destination: Cesium.Cartesian3.fromDegrees(-3.7, 40.4, 30000000),
      });
    });
    const corner = await page.evaluate(() => {
      const rect = window.mapjs.getMapImpl().scene.canvas.getBoundingClientRect();
      return { x: rect.left + 10, y: rect.top + 10 };
    });
    await clickPixel(page, corner);
    await page.waitForTimeout(1000);
    await expect(tabs(page)).toHaveCount(0);
    expect(await entities(page)).toEqual([]);
  });

  test('transforma a los SRS elegidos sin ofrecer los geocéntricos', async ({ page }) => {
    await mockElevation(page, (route) => fulfillAltitude(route, 100));
    await openMap(page);
    await clickGlobe(page, WEST);
    await expect(page.locator('#m-infocoordinates-epsg-list [data-value="EPSG:4978"]')).toHaveCount(0);

    await chooseSRS(page, 'EPSG:4326');
    const lonLat = [
      await panelNumber(page, '#m-infocoordinates-longitude'),
      await panelNumber(page, '#m-infocoordinates-latitude'),
    ];
    await chooseSRS(page, 'EPSG:25830');
    await expect(page.locator('#m-infocoordinates-utm-coords')).toBeVisible();
    const expected = await page.evaluate((xy) => proj4('EPSG:4326', 'EPSG:25830', xy), lonLat);
    expect(Math.abs(await panelNumber(page, '#m-infocoordinates-coordX') - expected[0])).toBeLessThan(20);
    expect(Math.abs(await panelNumber(page, '#m-infocoordinates-coordY') - expected[1])).toBeLessThan(20);
  });

  test('no escribe en un punto la altitud que llega tarde de otro', async ({ page }) => {
    const pending = [];
    await mockElevation(page, (route, count) => {
      let response;
      if (count === 1) {
        pending.push(route);
      } else {
        response = fulfillAltitude(route, 222);
      }
      return response;
    });
    await openMap(page);

    await clickGlobe(page, WEST);
    await expect(page.locator('#m-infocoordinates-altitude')).toHaveText('Consultando...');
    await expect.poll(() => pending.length, WAIT).toBe(1);
    await clickGlobe(page, EAST);
    await expect(page.locator('#m-infocoordinates-altitude')).toHaveText('222,00', WAIT);

    await fulfillAltitude(pending[0], 111);
    await page.waitForTimeout(500);
    await expect(page.locator('#m-infocoordinates-altitude')).toHaveText('222,00');
    await page.locator('#tablink1').click();
    await expect(page.locator('#m-infocoordinates-altitude')).toHaveText('111,00', WAIT);
  });

  test('muestra las coordenadas en paneles HTML que siguen a sus puntos', async ({ page }) => {
    await mockElevation(page, (route) => fulfillAltitude(route, 100));
    await openMap(page);
    await clickGlobe(page, WEST);
    await clickGlobe(page, EAST);
    await expect(page.locator('#m-infocoordinates-altitude')).toHaveText('100,00', WAIT);

    await page.locator('#m-infocoordinates-buttonDisplayAllPoints').click();
    const panels = page.locator('.m-infocoordinates-annotation');
    await expect(panels).toHaveCount(2);
    await expect(panels.nth(0)).toContainText('Punto: 1');
    await expect(panels.nth(0)).toContainText('Altitud (m): 100,00');
    await expect(panels.nth(1)).toContainText('Punto: 2');
    expect((await entities(page)).map((entity) => entity.show)).toEqual([false, false]);

    const before = await panels.nth(0).boundingBox();
    await page.evaluate(() => window.mapjs.getMapImpl().camera.moveRight(50000));
    await expect.poll(async () => (await panels.nth(0).boundingBox()).x, WAIT).not.toBe(before.x);

    await page.evaluate(() => {
      window.mapjs.getMapImpl().camera.setView({
        destination: Cesium.Cartesian3.fromDegrees(176.3, -40.4, 20000000),
      });
    });
    await expect(panels.nth(0)).toBeHidden(WAIT);

    await page.locator('#m-infocoordinates-buttonDisplayAllPoints').click();
    await expect(panels).toHaveCount(0);
    expect((await entities(page)).map((entity) => entity.show)).toEqual([true, true]);
  });

  test('al eliminar el plugin quita los puntos y deja de capturar clics', async ({ page }) => {
    await mockElevation(page, (route) => fulfillAltitude(route, 100));
    await openMap(page);
    await clickGlobe(page, WEST);
    await page.locator('#m-infocoordinates-buttonDisplayAllPoints').click();
    await expect(page.locator('.m-infocoordinates-annotation')).toHaveCount(1);
    await page.evaluate(() => window.mapjs.removePlugins(window.mp));

    expect(await entities(page)).toBeNull();
    await expect(page.locator('.m-infocoordinates-annotation')).toHaveCount(0);
    await expect(page.locator('.m-infocoordinates-tabs')).toHaveCount(0);
    expect(await page.evaluate(() => document.body.style.cursor)).toBe('default');
    await clickPixel(page, await page.evaluate(() => {
      const rect = window.mapjs.getMapImpl().scene.canvas.getBoundingClientRect();
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    }));
    await page.waitForTimeout(500);
    expect(errors).toEqual([]);
  });
});
