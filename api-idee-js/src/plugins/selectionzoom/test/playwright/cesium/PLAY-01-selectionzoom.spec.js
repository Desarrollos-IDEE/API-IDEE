import { test, expect } from '@playwright/test';

const PAGE = '/src/plugins/selectionzoom/test/playwright/cesium/selectionzoom-cesium.html';
const WAIT = { timeout: 30000 };
const BBOX = [256034.8, 4757545.5, 389618.2, 4863036.4];
const CENTER = [-412305.1, 4926696.7];
const ZOOM = 12;

test.describe.configure({ timeout: 120000 });

const openMap = async (page) => {
  await page.goto(PAGE, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    IDEE.config.baseLayer = [];
    if (IDEE.config.terrain) IDEE.config.terrain.default = [];
    window.mapjs = IDEE.map({
      container: 'mapjs', controls: [], layers: [], center: [-3.7, 40.4], zoom: 6,
    });
  });
};

const addPlugin = async (page, options) => {
  await page.evaluate((pluginOptions) => {
    window.mp = new IDEE.plugin.SelectionZoom({ collapsed: false, options: pluginOptions });
    window.mapjs.addPlugin(window.mp);
  }, options);
  await page.waitForSelector('#m-selectionzoom-previews');
};

const useTerrain = (page, height) => page.evaluate((value) => {
  const provider = new Cesium.CustomHeightmapTerrainProvider({
    width: 2,
    height: 2,
    callback: () => new Float32Array(4).fill(value),
  });
  Object.defineProperty(provider, 'availability', {
    value: { computeMaximumLevelAtPosition: () => 1 },
  });
  window.mapjs.getMapImpl().terrainProvider = provider;
}, height);

const camera = (page) => page.evaluate(() => {
  const { camera: cesiumCamera } = window.mapjs.getMapImpl();
  const position = cesiumCamera.positionCartographic;
  return {
    lon: Cesium.Math.toDegrees(position.longitude),
    lat: Cesium.Math.toDegrees(position.latitude),
    height: position.height,
    pitch: cesiumCamera.pitch,
    heading: cesiumCamera.heading,
  };
});

const toLonLat = (page, point) => page.evaluate((xy) => proj4('EPSG:3857', 'EPSG:4326', xy), point);

const range = (page, zoom) => page.evaluate((level) => window.mapjs.zoom_meters[level], zoom);

const expectCameraAbove = async (page, point, height) => {
  const [lon, lat] = await toLonLat(page, point);
  await expect.poll(async () => Math.abs((await camera(page)).height - height), WAIT).toBeLessThan(1);
  const state = await camera(page);
  expect(Math.abs(state.lon - lon)).toBeLessThan(1e-6);
  expect(Math.abs(state.lat - lat)).toBeLessThan(1e-6);
  expect(Math.abs(state.pitch + Math.PI / 2)).toBeLessThan(1e-6);
};

test.describe('SelectionZoom en Cesium', () => {
  let errors;

  test.beforeEach(async ({ page }) => {
    errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await openMap(page);
  });

  test('bbox en EPSG:3857 encuadra la extensión en vertical y orientada al norte', async ({ page }) => {
    await addPlugin(page, [{ id: 'mallorca', title: 'Illes Balears', bbox: BBOX }]);
    await page.locator('#m-selectionzoom-lyr-mallorca').click();

    const [minLon, minLat] = await toLonLat(page, [BBOX[0], BBOX[1]]);
    const [maxLon, maxLat] = await toLonLat(page, [BBOX[2], BBOX[3]]);
    const state = await page.evaluate(() => {
      const { camera: cesiumCamera } = window.mapjs.getMapImpl();
      const rectangle = cesiumCamera.computeViewRectangle();
      return {
        west: Cesium.Math.toDegrees(rectangle.west),
        south: Cesium.Math.toDegrees(rectangle.south),
        east: Cesium.Math.toDegrees(rectangle.east),
        north: Cesium.Math.toDegrees(rectangle.north),
        pitch: cesiumCamera.pitch,
        heading: cesiumCamera.heading,
      };
    });
    expect(state.west).toBeLessThanOrEqual(minLon + 0.01);
    expect(state.south).toBeLessThanOrEqual(minLat + 0.01);
    expect(state.east).toBeGreaterThanOrEqual(maxLon - 0.01);
    expect(state.north).toBeGreaterThanOrEqual(maxLat - 0.01);
    expect(Math.abs((state.west + state.east) / 2 - (minLon + maxLon) / 2)).toBeLessThan(0.05);
    expect(Math.abs((state.south + state.north) / 2 - (minLat + maxLat) / 2)).toBeLessThan(0.05);
    expect(Math.abs(state.pitch + Math.PI / 2)).toBeLessThan(1e-6);
    expect(Math.min(state.heading, 2 * Math.PI - state.heading)).toBeLessThan(1e-6);
  });

  test('center + zoom coloca la cámara a la distancia del zoom sobre la Z del destino', async ({ page }) => {
    await addPlugin(page, [
      { id: 'con-z', center: [...CENTER, 3000], zoom: ZOOM },
      { id: 'sin-z', center: CENTER, zoom: ZOOM },
    ]);
    const distance = await range(page, ZOOM);

    await page.locator('#m-selectionzoom-lyr-con-z').click();
    await expectCameraAbove(page, CENTER, 3000 + distance);

    await page.locator('#m-selectionzoom-lyr-sin-z').click();
    await expectCameraAbove(page, CENTER, distance);
  });

  test('sin Z, la distancia se mide desde la altura del terreno', async ({ page }) => {
    await useTerrain(page, 500);
    await addPlugin(page, [{ id: 'sin-z', center: CENTER, zoom: ZOOM }]);
    const distance = await range(page, ZOOM);

    await page.locator('#m-selectionzoom-lyr-sin-z').click();
    await expectCameraAbove(page, CENTER, 500 + distance);
  });

  test('al desactivar restaura la cámara y al eliminar el plugin no quedan errores', async ({ page }) => {
    await addPlugin(page, [{ id: 'madrid', center: CENTER, zoom: ZOOM }]);
    const initial = await camera(page);

    await page.locator('#m-selectionzoom-lyr-madrid').click();
    await expect.poll(async () => (await camera(page)).height, WAIT).not.toBeCloseTo(initial.height, 0);
    await page.locator('#m-selectionzoom-lyr-madrid').click();

    const restored = await camera(page);
    expect(Math.abs(restored.lon - initial.lon)).toBeLessThan(1e-6);
    expect(Math.abs(restored.lat - initial.lat)).toBeLessThan(1e-6);
    expect(Math.abs(restored.height - initial.height)).toBeLessThan(1);

    await page.evaluate(() => {
      window.mapjs.removePlugins(window.mp);
    });
    await expect(page.locator('#m-selectionzoom-previews')).toHaveCount(0);
    await page.waitForTimeout(500);
    expect(errors).toEqual([]);
  });
});
