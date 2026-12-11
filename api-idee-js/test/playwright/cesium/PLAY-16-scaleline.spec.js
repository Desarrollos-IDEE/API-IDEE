import { test, expect } from '@playwright/test';

const PAGE = '/test/playwright/cesium/basic-cesium.html';
const WAIT = { timeout: 30000 };
const SCALE = '.m-scaleline-line, .m-scaleline-bar';
const METERS_PER_DEGREE = (2 * Math.PI * 6370997) / 360;
const METERS = {
  m: 1,
  km: 1000,
  NM: 1852,
  '°': METERS_PER_DEGREE,
  '′': METERS_PER_DEGREE / 60,
  '″': METERS_PER_DEGREE / 3600,
};
const IMPERIAL = { in: 0.0254, ft: 0.3048, mi: 1609.344 };
const US = { in: 1 / 39.37, ft: 0.30480061, mi: 1609.3472 };

test.describe.configure({ timeout: 120000 });

const openMap = async (page, vendorOptions, addControl = true) => {
  await page.goto(PAGE, { waitUntil: 'domcontentloaded' });
  await page.evaluate(({ options, add }) => {
    IDEE.config.baseLayer = [];
    if (IDEE.config.terrain) IDEE.config.terrain.default = [];
    window.mapjs = IDEE.map({ container: 'map', controls: [], layers: [] });
    window.mapjs.getMapImpl().camera.setView({
      destination: Cesium.Cartesian3.fromDegrees(-3.7, 40.4, 20000),
    });
    if (add) {
      window.scaleline = new IDEE.control.ScaleLine({ vendorOptions: options });
      window.mapjs.addControls(window.scaleline);
    }
  }, { options: vendorOptions, add: addControl });
  if (addControl) {
    await expect(page.locator(SCALE)).toBeVisible(WAIT);
  }
};

const setView = (page, view) => page.evaluate(({ height, heading, pitch }) => {
  window.mapjs.getMapImpl().camera.setView({
    destination: Cesium.Cartesian3.fromDegrees(-3.7, 40.4, height),
    orientation: {
      heading: Cesium.Math.toRadians(heading),
      pitch: Cesium.Math.toRadians(pitch),
      roll: 0,
    },
  });
}, { heading: 0, pitch: -90, ...view });

/**
 * Lee la escala dibujada y mide aparte, con la API de Cesium, la distancia geodésica entre
 * los puntos del elipsoide bajo sus extremos, centrada en la vista.
 */
const readScale = (page) => page.evaluate(() => {
  const { scene } = window.mapjs.getMapImpl();
  const root = document.querySelector('.m-scaleline-line, .m-scaleline-bar');
  const inner = root.firstElementChild;
  const width = parseFloat(inner.style.width);
  const [, value, suffix] = root.getAttribute('aria-label').match(/: (\S+) (\S+)$/);
  const x = scene.canvas.clientWidth / 2;
  const y = scene.canvas.clientHeight / 2;
  const pick = (px) => Cesium.Cartographic.fromCartesian(scene.camera
    .pickEllipsoid(new Cesium.Cartesian2(px, y), scene.globe.ellipsoid));
  const geodesic = new Cesium.EllipsoidGeodesic(pick(x - width / 2), pick(x + width / 2));
  return {
    value: Number(value),
    suffix,
    width,
    distance: geodesic.surfaceDistance,
    visible: root.style.display !== 'none',
  };
});

const toMeters = ({ value, suffix }, units = 'metric') => {
  const table = { imperial: IMPERIAL, us: US }[units] || METERS;
  return value * table[suffix];
};

const expectCoherent = (page, units) => expect.poll(async () => {
  const scale = await readScale(page);
  const meters = toMeters(scale, units);
  return Math.abs(scale.distance - meters) / meters;
}, WAIT).toBeLessThan(0.03);

test.describe('ScaleLine en Cesium', () => {
  let errors;

  test.beforeEach(async ({ page }) => {
    errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
  });

  test('dibuja en su panel una escala cuya longitud corresponde a la distancia indicada', async ({ page }) => {
    await openMap(page, {});
    expect(await page.evaluate(() => window.scaleline.getImpl().getUnits())).toBe('metric');
    await expect(page.locator('.m-control-panel.m-scaleline .m-scaleline-line')).toHaveCount(1);
    const scale = await readScale(page);
    expect(`${scale.value}`).toMatch(/^[125]0*$/);
    expect(['m', 'km']).toContain(scale.suffix);
    expect(scale.width).toBeGreaterThanOrEqual(64);
    await expectCoherent(page);
  });

  test('representa la misma distancia en cada unidad', async ({ page }) => {
    await openMap(page, {});
    const suffixes = {
      metric: ['m', 'km'],
      imperial: ['in', 'ft', 'mi'],
      nautical: ['NM'],
      us: ['in', 'ft', 'mi'],
      degrees: ['°', '′', '″'],
    };
    const checkUnits = async ([units, expected]) => {
      await page.evaluate((value) => window.scaleline.getImpl().setUnits(value), units);
      expect(expected).toContain((await readScale(page)).suffix);
      await expectCoherent(page, units);
    };
    await Object.entries(suffixes).reduce(
      (previous, entry) => previous.then(() => checkUnits(entry)),
      Promise.resolve(),
    );

    const error = await page.evaluate(() => {
      let message = '';
      try {
        window.scaleline.getImpl().setUnits('leguas');
      } catch (exception) {
        message = String(exception);
      }
      return message;
    });
    expect(error).toContain('leguas');
    expect(await page.evaluate(() => window.scaleline.getImpl().getUnits())).toBe('degrees');
  });

  test('aplica minWidth y las opciones de la barra', async ({ page }) => {
    await openMap(page, { minWidth: 150 });
    expect((await readScale(page)).width).toBeGreaterThanOrEqual(150);
    await expectCoherent(page);

    await openMap(page, { bar: true, steps: 2, text: true });
    await expect(page.locator('.m-scaleline-singlebar')).toHaveCount(2);
    await expect(page.locator('.m-scaleline-text')).toHaveText(/^1 : \S/);
    await expectCoherent(page);
  });

  test('se actualiza al acercar, rotar, inclinar y cambiar el tamaño de la vista', async ({ page }) => {
    await openMap(page, {});
    const initial = toMeters(await readScale(page));

    await setView(page, { height: 4000 });
    await expect.poll(async () => toMeters(await readScale(page)), WAIT).toBeLessThan(initial);
    await expectCoherent(page);

    await setView(page, { height: 4000, heading: 45 });
    await expectCoherent(page);

    await setView(page, { height: 4000, pitch: -45 });
    await expectCoherent(page);

    await setView(page, { height: 4000 });
    await page.setViewportSize({ width: 700, height: 500 });
    await expectCoherent(page);
    expect(errors).toEqual([]);
  });

  test('se oculta sin superficie bajo la vista y vuelve al recuperarla', async ({ page }) => {
    await openMap(page, {});
    await setView(page, { height: 30000000, pitch: 90 });
    await expect(page.locator(SCALE)).toBeHidden(WAIT);

    await setView(page, { height: 20000 });
    await expect(page.locator(SCALE)).toBeVisible(WAIT);
    await expectCoherent(page);
  });

  test('no vuelve a medir mientras la cámara y el lienzo no cambian', async ({ page }) => {
    await openMap(page, {});
    await expect.poll(() => page.evaluate(() => {
      return window.mapjs.getMapImpl().scene.globe.tilesLoaded;
    }), WAIT).toBe(true);
    await page.waitForTimeout(500);
    await page.evaluate(() => {
      const { scene } = window.mapjs.getMapImpl();
      const pick = scene.globe.pick.bind(scene.globe);
      window.picks = 0;
      scene.globe.pick = (...args) => {
        window.picks += 1;
        return pick(...args);
      };
    });
    await page.waitForTimeout(1000);
    expect(await page.evaluate(() => window.picks)).toBe(0);

    await setView(page, { height: 8000 });
    await expect.poll(() => page.evaluate(() => window.picks), WAIT).toBeGreaterThan(0);
  });

  test('al eliminarse da de baja sus escuchadores y quita la escala', async ({ page }) => {
    await openMap(page, {}, false);
    const listeners = () => page.evaluate(() => {
      const { scene } = window.mapjs.getMapImpl();
      return [
        scene.postRender.numberOfListeners,
        scene.globe.tileLoadProgressEvent.numberOfListeners,
      ];
    });
    const before = await listeners();
    await page.evaluate(() => {
      window.scaleline = new IDEE.control.ScaleLine();
      window.mapjs.addControls(window.scaleline);
    });
    await expect(page.locator(SCALE)).toBeVisible(WAIT);
    expect(await listeners()).toEqual([before[0] + 1, before[1] + 1]);

    await page.evaluate(() => window.mapjs.removeControls(window.scaleline));
    await expect(page.locator(SCALE)).toHaveCount(0);
    expect(await listeners()).toEqual(before);
    await setView(page, { height: 9000 });
    await page.waitForTimeout(500);
    expect(errors).toEqual([]);
  });
});
