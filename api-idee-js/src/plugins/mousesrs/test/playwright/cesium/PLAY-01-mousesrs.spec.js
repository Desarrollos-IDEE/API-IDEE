import { test, expect } from '@playwright/test';

const PAGE = '/src/plugins/mousesrs/test/playwright/cesium/mousesrs-cesium.html';
const WAIT = { timeout: 30000 };
const WEST = [-3.7, 40.4];
const EAST = [2.17, 41.39];
const DEGREES_TOLERANCE = 0.05;
const METERS_TOLERANCE = 5000;
const READOUT = '.m-mousesrs-container .m-mouse-srs';
const PROJ_3042 = '+proj=utm +zone=30 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs +type=crs';
const WKT_3042 = 'PROJCRS["ETRS89 / UTM zone 30N (N-E)",BASEGEOGCRS["ETRS89",ID["EPSG",4258]],'
  + 'CONVERSION["UTM zone 30N",ID["EPSG",16030]],CS[Cartesian,2],'
  + 'AXIS["northing (N)",north,ORDER[1],LENGTHUNIT["metre",1]],'
  + 'AXIS["easting (E)",east,ORDER[2],LENGTHUNIT["metre",1]],'
  + 'USAGE[SCOPE["Engineering survey"],AREA["Europe between 6°W and 0°W"],BBOX[35.26,-6,80.49,0]],'
  + 'ID["EPSG",3042]]';

test.describe.configure({ timeout: 120000 });

const openMap = async (page) => {
  await page.goto(PAGE, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    IDEE.config.baseLayer = [];
    if (IDEE.config.terrain) IDEE.config.terrain.default = [];
    window.mapjs = IDEE.map({
      container: 'mapjs', controls: [], layers: [], center: [-0.8, 40.9], zoom: 8,
    });
  });
  const globeLoaded = () => page.evaluate(() => window.mapjs.getMapImpl().scene.globe.tilesLoaded);
  await expect.poll(globeLoaded, WAIT).toBe(true);
};

const mockEPSG = (page) => page.route('https://epsg.io/**', (route) => {
  const url = route.request().url();
  const bodies = { '/3042.proj4': PROJ_3042, '/3042.wkt2': WKT_3042 };
  const key = Object.keys(bodies).find((suffix) => url.endsWith(suffix));
  return route.fulfill({
    status: key ? 200 : 404,
    headers: { 'access-control-allow-origin': '*' },
    contentType: 'text/plain',
    body: key ? bodies[key] : '',
  });
});

const TERRAIN_SAMPLES = 33;

const useTerrain = (page, { west, east, slowWest = false }) => page.evaluate((values) => {
  window.westPending = [];
  window.releaseWest = () => window.westPending.splice(0).forEach((resolve) => resolve());
  const provider = new Cesium.CustomHeightmapTerrainProvider({
    width: values.samples,
    height: values.samples,
    callback: (x, y, level) => {
      const rectangle = provider.tilingScheme.tileXYToRectangle(x, y, level);
      const isWest = rectangle.east <= 0;
      const heights = new Float32Array(values.samples ** 2)
        .fill(isWest ? values.west : values.east);
      let result = heights;
      if (values.slowWest && isWest && level === 1) {
        result = new Promise((resolve) => {
          window.westPending.push(() => resolve(heights));
        });
      }
      return result;
    },
  });
  Object.defineProperty(provider, 'availability', {
    value: { computeMaximumLevelAtPosition: () => 1 },
  });
  window.mapjs.getMapImpl().terrainProvider = provider;
}, {
  west, east, slowWest, samples: TERRAIN_SAMPLES,
});

const addPlugin = async (page, options) => {
  await page.evaluate((pluginOptions) => {
    window.mp = new IDEE.plugin.MouseSRS(pluginOptions);
    window.mapjs.addPlugin(window.mp);
  }, options);
  await page.waitForSelector(READOUT, { state: 'attached' });
};

const removePlugin = (page) => page.evaluate(() => {
  window.mapjs.removePlugins(window.mp);
});

const moveTo = async (page, [lon, lat]) => {
  const pixel = await page.evaluate(([x, y]) => {
    const { scene } = window.mapjs.getMapImpl();
    const point = Cesium.SceneTransforms.worldToWindowCoordinates(
      scene,
      Cesium.Cartesian3.fromDegrees(x, y),
    );
    const rect = scene.canvas.getBoundingClientRect();
    return { x: rect.left + point.x, y: rect.top + point.y };
  }, [lon, lat]);
  await page.mouse.move(pixel.x + 1, pixel.y);
  await page.mouse.move(pixel.x, pixel.y);
};

const readout = (page) => page.evaluate((selector) => {
  const element = document.querySelector(selector);
  const text = element ? element.textContent : '';
  const [values, label] = text.split(' | ');
  const z = element ? element.querySelector('.m-mousesrs-z') : null;
  return {
    values: (values || '').split(/ +/).filter(Boolean),
    label: (label || '').trim(),
    z: z ? z.textContent : null,
  };
}, READOUT);

const toNumber = (value) => Number(value.replace(',', '.'));

const expectCoordinates = async (page, [lon, lat], srs, tolerance) => {
  const expected = await page.evaluate(([x, y, code]) => proj4('EPSG:4326', code, [x, y]), [lon, lat, srs]);
  const { values } = await readout(page);
  expect(Math.abs(toNumber(values[0]) - expected[0])).toBeLessThan(tolerance);
  expect(Math.abs(toNumber(values[1]) - expected[1])).toBeLessThan(tolerance);
};

const expectZ = async (page, point, z) => {
  await moveTo(page, point);
  await expect.poll(async () => (await readout(page)).z, WAIT).toBe(z);
  expect((await readout(page)).values).toHaveLength(3);
};

const expectNoZ = async (page, point) => {
  await moveTo(page, point);
  await expect.poll(async () => (await readout(page)).values.length, WAIT).toBe(2);
  await page.waitForTimeout(1000);
  expect(await readout(page)).toMatchObject({ z: null });
  expect((await readout(page)).values).toHaveLength(2);
};

const replacesReadout = async (page, action) => {
  const previous = await page.locator(READOUT).elementHandle();
  await action();
  await expect.poll(() => previous.evaluate((element) => element.isConnected), WAIT).toBe(false);
  await page.waitForSelector(READOUT, { state: 'attached' });
};

const openSelector = async (page) => {
  await page.locator(READOUT).click();
  await page.locator('#m-mousesrs-epsg-input').focus();
};

const typeEPSG = async (page, code) => {
  await openSelector(page);
  await page.locator('#m-mousesrs-epsg-add').dispatchEvent('mousedown');
  await page.locator('#m-mousesrs-epsg-input').fill(code);
  await replacesReadout(page, () => page.keyboard.press('Enter'));
};

test.describe('MouseSRS en Cesium', () => {
  let errors;

  test.beforeEach(async ({ page }) => {
    errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await openMap(page);
  });

  test('muestra X, Y y Z con activeZ false y sin activeZ', async ({ page }) => {
    await useTerrain(page, { west: 345.6, east: 345.6 });

    await addPlugin(page, { activeZ: false });
    await expectZ(page, WEST, '346');
    await expectCoordinates(page, WEST, 'EPSG:4326', DEGREES_TOLERANCE);
    expect((await readout(page)).label).toBe('WGS84');
    expect(await page.evaluate(() => window.mp.activeZ)).toBe(false);
    await removePlugin(page);

    await addPlugin(page, {});
    await expectZ(page, WEST, '346');
    await expectCoordinates(page, WEST, 'EPSG:4326', DEGREES_TOLERANCE);
  });

  test('oculta Z con altura 0 o negativa, como en 2D, y la actualiza al mover el ratón', async ({ page }) => {
    await useTerrain(page, { west: 345.6, east: 0 });
    await addPlugin(page, {});
    await expectZ(page, WEST, '346');
    await expectNoZ(page, EAST);

    await useTerrain(page, { west: -12.4, east: 345.6 });
    await expectNoZ(page, WEST);
    await expectZ(page, EAST, '346');
  });

  test('sin terreno no muestra Z y mantiene X e Y', async ({ page }) => {
    await addPlugin(page, {});
    await expectNoZ(page, WEST);
    await expectCoordinates(page, WEST, 'EPSG:4326', DEGREES_TOLERANCE);
  });

  test('descarta la altura de una posición anterior', async ({ page }) => {
    await useTerrain(page, {
      west: 111, east: 222, slowWest: true,
    });
    await addPlugin(page, {});
    await moveTo(page, WEST);
    await page.waitForTimeout(500);
    expect(await readout(page)).toMatchObject({ z: null });
    expect((await readout(page)).values).toHaveLength(2);

    await expectZ(page, EAST, '222');
    await page.evaluate(() => window.releaseWest());
    await page.waitForTimeout(500);
    expect((await readout(page)).z).toBe('222');
  });

  test('transforma al SRS elegido en el selector sin ofrecer los geocéntricos', async ({ page }) => {
    await addPlugin(page, {});
    await moveTo(page, WEST);
    await openSelector(page);
    await expect(page.locator('#m-mousesrs-epsg-list [data-value="EPSG:4978"]')).toHaveCount(0);
    await replacesReadout(page, () => page.locator('#m-mousesrs-epsg-list [data-value="EPSG:25830"]').dispatchEvent('mousedown'));

    await expectNoZ(page, WEST);
    expect((await readout(page)).label).toBe('EPSG:25830');
    await expectCoordinates(page, WEST, 'EPSG:25830', METERS_TOLERANCE);
  });

  test('registra un EPSG nuevo y vuelve a EPSG:4326 con uno inválido', async ({ page }) => {
    await mockEPSG(page);
    await addPlugin(page, {});
    await moveTo(page, WEST);

    await typeEPSG(page, '3042');
    await expectNoZ(page, WEST);
    expect((await readout(page)).label).toBe('EPSG:3042');
    await expectCoordinates(page, WEST, 'EPSG:3042', METERS_TOLERANCE);

    await typeEPSG(page, '999999');
    await expect(page.locator('.m-dialog.error')).toBeVisible(WAIT);
    await page.locator('.m-dialog.error div.m-button > button').click();
    await expectNoZ(page, WEST);
    expect((await readout(page)).label).not.toBe('EPSG:999999');
    await expectCoordinates(page, WEST, 'EPSG:4326', DEGREES_TOLERANCE);
  });

  test('al eliminar el plugin libera el indicador y la consulta pendiente', async ({ page }) => {
    await useTerrain(page, { west: 50, east: 50 });
    await addPlugin(page, {});
    await moveTo(page, WEST);
    await removePlugin(page);

    await expect(page.locator(READOUT)).toHaveCount(0);
    await moveTo(page, EAST);
    await page.waitForTimeout(500);
    expect(errors).toEqual([]);
  });
});
