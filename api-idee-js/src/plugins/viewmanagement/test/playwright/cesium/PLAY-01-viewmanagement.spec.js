import { test, expect } from '@playwright/test';

const PAGE = '/src/plugins/viewmanagement/test/playwright/cesium/viewmanagement-cesium.html';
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

const addPlugin = async (page, options = {}) => {
  await page.evaluate((pluginOptions) => {
    window.mp = new IDEE.plugin.ViewManagement({ collapsed: false, ...pluginOptions });
    window.mapjs.addPlugin(window.mp);
  }, options);
  await page.waitForSelector('#m-viewmanagement-previews');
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
  const rectangle = cesiumCamera.computeViewRectangle();
  return {
    lon: Cesium.Math.toDegrees(position.longitude),
    lat: Cesium.Math.toDegrees(position.latitude),
    height: position.height,
    pitch: cesiumCamera.pitch,
    centerLon: rectangle ? Cesium.Math.toDegrees((rectangle.west + rectangle.east) / 2) : null,
    centerLat: rectangle ? Cesium.Math.toDegrees((rectangle.south + rectangle.north) / 2) : null,
  };
});

const setCamera = (page, [lon, lat, height], pitch = -90) => page.evaluate(([x, y, h, p]) => {
  return new Promise((resolve) => {
    const { camera: cesiumCamera } = window.mapjs.getMapImpl();
    cesiumCamera.cancelFlight();
    const remove = cesiumCamera.moveEnd.addEventListener(() => {
      remove();
      resolve();
    });
    cesiumCamera.setView({
      destination: Cesium.Cartesian3.fromDegrees(x, y, h),
      orientation: { heading: 0, pitch: Cesium.Math.toRadians(p), roll: 0 },
    });
  });
}, [lon, lat, height, pitch]);

const ZOOM_TOLERANCE = 50;

const waitForGlobe = (page) => expect.poll(() => page.evaluate(() => new Promise((resolve) => {
  const { scene } = window.mapjs.getMapImpl();
  const remove = scene.postRender.addEventListener(() => {
    remove();
    resolve(scene.globe.tilesLoaded);
  });
  scene.requestRender();
})), WAIT).toBe(true);

const clickZoom = async (page, id) => {
  await waitForGlobe(page);
  await page.locator(`#${id}`).click();
};

const direction = (page) => page.evaluate(() => {
  const { x, y, z } = window.mapjs.getMapImpl().camera.directionWC;
  return [x, y, z];
});

const toLonLat = (page, point) => page.evaluate((xy) => proj4('EPSG:3857', 'EPSG:4326', xy), point);

const toPixel = (page, [lon, lat]) => page.evaluate(([x, y]) => {
  const { scene } = window.mapjs.getMapImpl();
  const point = Cesium.SceneTransforms.worldToWindowCoordinates(
    scene,
    Cesium.Cartesian3.fromDegrees(x, y),
  );
  const rect = scene.canvas.getBoundingClientRect();
  return { x: rect.left + point.x, y: rect.top + point.y };
}, [lon, lat]);

const drag = async (page, from, to) => {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2);
  await page.mouse.move(to.x, to.y);
  await page.mouse.up();
};

const rotateEnabled = (page) => page.evaluate(() => {
  return window.mapjs.getMapImpl().scene.screenSpaceCameraController.enableRotate;
});

test.describe('ViewManagement en Cesium', () => {
  let errors;

  test.beforeEach(async ({ page }) => {
    errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await openMap(page);
  });

  test('las vistas predefinidas mueven la cámara: bbox, y center + zoom con y sin Z', async ({ page }) => {
    await addPlugin(page, {
      predefinedZoom: [
        { name: 'Bbox', bbox: BBOX },
        { name: 'Con Z', center: [...CENTER, 3000], zoom: ZOOM },
        { name: 'Sin Z', center: CENTER, zoom: ZOOM },
      ],
    });
    const distance = await page.evaluate((level) => window.mapjs.zoom_meters[level], ZOOM);
    const [lon, lat] = await toLonLat(page, CENTER);
    await page.locator('#m-viewmanagement-predefinedzoom').click();
    const buttons = page.locator('#m-predefinedzoom-panel .m-predefinedzoom-button-container');

    await buttons.nth(1).click();
    await expect.poll(async () => Math.abs((await camera(page)).height - (3000 + distance)), WAIT)
      .toBeLessThan(1);
    const withZ = await camera(page);
    expect(Math.abs(withZ.lon - lon)).toBeLessThan(1e-6);
    expect(Math.abs(withZ.lat - lat)).toBeLessThan(1e-6);
    expect(Math.abs(withZ.pitch + Math.PI / 2)).toBeLessThan(1e-6);

    await buttons.nth(2).click();
    await expect.poll(async () => Math.abs((await camera(page)).height - distance), WAIT).toBeLessThan(1);

    await buttons.nth(0).click();
    const [minLon, minLat] = await toLonLat(page, [BBOX[0], BBOX[1]]);
    const [maxLon, maxLat] = await toLonLat(page, [BBOX[2], BBOX[3]]);
    const fitted = await camera(page);
    expect(Math.abs(fitted.centerLon - (minLon + maxLon) / 2)).toBeLessThan(0.05);
    expect(Math.abs(fitted.centerLat - (minLat + maxLat) / 2)).toBeLessThan(0.05);
  });

  test('sin Z, la distancia del zoom se mide desde la altura del terreno', async ({ page }) => {
    await useTerrain(page, 500);
    await addPlugin(page, { predefinedZoom: [{ name: 'Sin Z', center: CENTER, zoom: ZOOM }] });
    const distance = await page.evaluate((level) => window.mapjs.zoom_meters[level], ZOOM);

    await page.locator('#m-viewmanagement-predefinedzoom').click();
    await expect.poll(async () => Math.abs((await camera(page)).height - (500 + distance)), WAIT)
      .toBeLessThan(1);
  });

  test('el zoom al recuadro encuadra el área dibujada y avisa si una esquina está en el cielo', async ({ page }) => {
    await addPlugin(page);
    await page.locator('#m-viewmanagement-zoomextent').click();
    expect(await rotateEnabled(page)).toBe(false);

    const from = await toPixel(page, [-6, 38]);
    const to = await toPixel(page, [-2, 41]);
    await drag(page, from, to);
    await expect.poll(async () => {
      const state = await camera(page);
      return Math.abs(state.centerLon + 4) < 0.5 && Math.abs(state.centerLat - 39.5) < 0.5;
    }, WAIT).toBe(true);

    await setCamera(page, [-3.7, 40.4, 60000000]);
    const before = await camera(page);
    const { top, right } = await page.evaluate(() => window.mapjs.getMapImpl().scene.canvas
      .getBoundingClientRect().toJSON());
    await drag(page, { x: right - 60, y: top + 5 }, { x: right - 5, y: top + 60 });
    await expect(page.locator('.m-toast')).toBeVisible(WAIT);
    expect(Math.abs((await camera(page)).height - before.height)).toBeLessThan(1);

    await page.keyboard.press('Escape');
    expect(await rotateEnabled(page)).toBe(true);
  });

  test('el historial vuelve atrás y adelante y descarta la rama futura', async ({ page }) => {
    await addPlugin(page);
    await setCamera(page, [-6, 38, 800000]);
    await setCamera(page, [-4, 40, 600000]);
    await setCamera(page, [-2, 42, 400000]);
    await page.locator('#m-viewmanagement-viewhistory').click();

    await page.locator('#m-historyprevious-button').click();
    expect(Math.abs((await camera(page)).height - 600000)).toBeLessThan(1);
    await page.locator('#m-historyprevious-button').click();
    expect(Math.abs((await camera(page)).height - 800000)).toBeLessThan(1);
    await page.locator('#m-historynext-button').click();
    expect(Math.abs((await camera(page)).height - 600000)).toBeLessThan(1);

    await setCamera(page, [0, 44, 200000]);
    await page.locator('#m-historynext-button').click();
    expect(Math.abs((await camera(page)).height - 200000)).toBeLessThan(1);
    await page.locator('#m-historyprevious-button').click();
    expect(Math.abs((await camera(page)).height - 600000)).toBeLessThan(1);
  });

  test('las herramientas de zoom dividen y doblan la distancia y conservan la inclinación', async ({ page }) => {
    await addPlugin(page);
    await setCamera(page, [-3.7, 40.4, 400000]);
    await page.locator('#m-viewmanagement-zoompanel').click();

    await clickZoom(page, 'm-zoompanel-zoomin');
    expect(Math.abs((await camera(page)).height - 200000)).toBeLessThan(ZOOM_TOLERANCE);
    await clickZoom(page, 'm-zoompanel-zoomout');
    await clickZoom(page, 'm-zoompanel-zoomout');
    expect(Math.abs((await camera(page)).height - 800000)).toBeLessThan(ZOOM_TOLERANCE);

    await setCamera(page, [-3.7, 38, 400000], -45);
    const tilted = await direction(page);
    await page.locator('#m-zoompanel-zoomin').click();
    const zoomed = await direction(page);
    const cosine = tilted.reduce((sum, value, index) => sum + value * zoomed[index], 0);
    expect(1 - cosine).toBeLessThan(1e-9);
  });

  test('cambiar de herramienta o eliminar el plugin devuelve los movimientos a la cámara', async ({ page }) => {
    await addPlugin(page);
    await page.locator('#m-viewmanagement-zoomextent').click();
    expect(await rotateEnabled(page)).toBe(false);
    await page.locator('#m-viewmanagement-zoompanel').click();
    expect(await rotateEnabled(page)).toBe(true);

    await page.locator('#m-viewmanagement-zoomextent').click();
    await page.evaluate(() => {
      window.mapjs.removePlugins(window.mp);
    });
    expect(await rotateEnabled(page)).toBe(true);
    await expect(page.locator('#m-viewmanagement-previews')).toHaveCount(0);
    await page.waitForTimeout(500);
    expect(errors).toEqual([]);
  });
});
