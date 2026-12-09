import { test, expect } from '@playwright/test';

const PAGE = '/src/plugins/comparators/test/playwright/cesium/comparators-cesium.html';
const WAIT = { timeout: 60000 };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const LAYERS = [0, 1, 2, 3].map((i) => `WMS*Capa ${i}*https://wms.comparators.test/wms?*capa${i}*image/png*false`);
const CAPABILITIES = `<?xml version="1.0" encoding="UTF-8"?>
<WMS_Capabilities version="1.3.0" xmlns="http://www.opengis.net/wms" xmlns:xlink="http://www.w3.org/1999/xlink">
  <Service>
    <Name>WMS</Name>
    <Title>Comparators</Title>
    <OnlineResource xlink:href="https://wms.comparators.test/wms?"/>
  </Service>
  <Capability>
    <Request>
      <GetMap>
        <Format>image/png</Format>
        <DCPType><HTTP><Get><OnlineResource xlink:href="https://wms.comparators.test/wms?"/></Get></HTTP></DCPType>
      </GetMap>
    </Request>
    <Layer>
      <Title>Comparators</Title>
      ${[0, 1, 2, 3].map((i) => `<Layer queryable="0">
        <Name>capa${i}</Name>
        <Title>Capa ${i}</Title>
        <EX_GeographicBoundingBox>
          <westBoundLongitude>-10</westBoundLongitude>
          <eastBoundLongitude>5</eastBoundLongitude>
          <southBoundLatitude>35</southBoundLatitude>
          <northBoundLatitude>44</northBoundLatitude>
        </EX_GeographicBoundingBox>
      </Layer>`).join('\n      ')}
    </Layer>
  </Capability>
</WMS_Capabilities>`;

test.describe.configure({ timeout: 180000 });

const openMap = async (page) => {
  await page.route(/^https?:\/\/(?!localhost)/, (route) => {
    const url = route.request().url();
    if (/wms\.comparators\.test/i.test(url) && /REQUEST=GetCapabilities/i.test(url)) {
      return route.fulfill({
        status: 200,
        contentType: 'text/xml',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: CAPABILITIES,
      });
    }
    const image = /wms\.comparators\.test|GetMap/i.test(url);
    return route.fulfill({
      status: image ? 200 : 404,
      contentType: image ? 'image/png' : 'text/plain',
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: image ? PNG : '',
    });
  });
  await page.goto(PAGE, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    IDEE.config.baseLayer = [];
    if (IDEE.config.terrain) IDEE.config.terrain.default = [];
    window.mapjs = IDEE.map({
      container: 'mapjs', controls: [], layers: [], center: [-3.7, 40.4], zoom: 6,
    });
    window.activeControl = () => window.mp.controls[0].control;
  });
};

const addPlugin = (page, options) => page.evaluate((pluginOptions) => {
  window.mp = new IDEE.plugin.Comparators({
    collapsed: false, listLayers: pluginOptions.layers, ...pluginOptions.options,
  });
  window.mapjs.addPlugin(window.mp);
}, { layers: LAYERS, options });

const nativeLayers = (page) => page.evaluate(() => {
  const { LEFT, RIGHT } = Cesium.SplitDirection;
  const describe = (layer) => {
    const imageryLayer = layer.getImpl().getLayer();
    return imageryLayer ? {
      split: ({ [LEFT]: 'left', [RIGHT]: 'right' })[imageryLayer.splitDirection] || 'none',
      cutout: imageryLayer.cutoutRectangle === Cesium.Rectangle.MAX_VALUE,
      alpha: imageryLayer.alpha,
    } : null;
  };
  return Object.fromEntries(window.mapjs.getLayers()
    .filter((layer) => /^capa\d$/.test(layer.name))
    .map((layer) => [layer.name, describe(layer)]));
});

const overlays = (page) => page.evaluate(() => [...document.querySelectorAll('.m-comparators-overlay')]
  .map((overlay) => ({ visible: overlay.style.display !== 'none', clip: overlay.style.clipPath })));

const splitPosition = (page) => page.evaluate(() => window.mapjs.getMapImpl().scene.splitPosition);

const mainCanvasBox = (page) => page.locator('.cesium-widget > canvas').first().boundingBox();

test.describe('Comparators en Cesium', () => {
  let errors;

  test.beforeEach(async ({ page }) => {
    errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await openMap(page);
  });

  test.afterEach(() => {
    expect(errors).toEqual([]);
  });

  test('cortina: división nativa, vistas superpuestas, puntero, arrastre, opacidad y limpieza', async ({ page }) => {
    await addPlugin(page, {
      defaultCompareMode: 'lyrcompareParams',
      lyrcompareParams: {
        defaultLyrA: 1,
        defaultLyrB: 0,
        defaultLyrC: 3,
        defaultLyrD: 2,
        defaultCompareViz: 1,
        staticDivision: 0,
      },
    });

    await expect.poll(async () => (await nativeLayers(page)).capa1?.split, WAIT).toBe('left');
    expect((await nativeLayers(page)).capa0.split).toBe('right');
    expect(await splitPosition(page)).toBeCloseTo(0.5, 5);

    const box = await mainCanvasBox(page);
    await page.mouse.move(box.x + box.width * 0.25, box.y + box.height / 2);
    await expect.poll(() => splitPosition(page), WAIT).toBeCloseTo(0.25, 1);

    await page.evaluate(() => {
      const input = document.querySelector('#input-transparent-opacity');
      input.value = '50';
      input.dispatchEvent(new Event('input'));
    });
    await expect.poll(async () => (await nativeLayers(page)).capa1.alpha, WAIT).toBe(0.5);

    await page.selectOption('#m-lyrcompare-lyrA', 'capa3');
    await expect.poll(async () => (await nativeLayers(page)).capa3?.split, WAIT).toBe('left');
    expect((await nativeLayers(page)).capa1.split).toBe('none');

    await page.evaluate(() => document.querySelector('#div-m-lyrcompare-transparent-mixed').click());
    await expect.poll(() => splitPosition(page), WAIT).toBeCloseTo(0.5, 5);
    const handle = await page.locator('.lyrcompare-swipe-control').boundingBox();
    await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.3, handle.y + handle.height / 2, { steps: 5 });
    await page.mouse.up();
    await expect.poll(() => splitPosition(page), WAIT).toBeCloseTo(0.3, 1);

    await page.locator('#m-lyrcompare-hcurtain').click();
    const visibleOverlays = async () => (await overlays(page)).filter((o) => o.visible).length;
    await expect.poll(visibleOverlays, WAIT).toBe(2);
    await expect.poll(async () => (await nativeLayers(page)).capa3.cutout, WAIT).toBe(true);
    expect((await nativeLayers(page)).capa3.split).toBe('none');
    expect((await overlays(page)).map((o) => o.clip).join(' ')).toMatch(/inset\(.*50%.*inset\(.*50%/);

    await page.locator('#m-lyrcompare-multicurtain').click();
    await expect.poll(async () => {
      const layers = await nativeLayers(page);
      return ['capa0', 'capa1', 'capa2', 'capa3'].every((name) => layers[name]?.cutout);
    }, WAIT).toBe(true);
    expect(await visibleOverlays()).toBe(2);

    await page.locator('#lyrcompare-btn').click();
    await expect.poll(async () => (await overlays(page)).length, WAIT).toBe(0);
    const layers = await nativeLayers(page);
    expect(Object.values(layers).filter((l) => l && (l.cutout || l.split !== 'none'))).toEqual([]);
    await expect(page.locator('.lyrcompare-swipe-control')).toHaveCount(0);
  });

  test('lupa: sigue al puntero, se congela, respeta los límites del radio y se retira', async ({ page }) => {
    await addPlugin(page, {
      defaultCompareMode: 'transparecyParams',
      enabledKeyFunctions: true,
      transparencyParams: { radius: 100, minRadius: 50, maxRadius: 150 },
    });
    await expect.poll(async () => (await nativeLayers(page)).capa0?.cutout, WAIT).toBe(true);

    const box = await mainCanvasBox(page);
    const ring = page.locator('.m-comparators-spyring');
    await page.mouse.move(box.x + 300, box.y + 250);
    const ringBox = () => ring.evaluate((el) => [el.style.left, el.style.top, el.style.width]);
    await expect.poll(ringBox, WAIT).toEqual(['200px', '150px', '200px']);
    expect((await overlays(page))[0].clip).toBe('circle(100px at 300px 250px)');

    await page.keyboard.press('Control+Shift+ArrowUp');
    await page.keyboard.press('Control+Shift+ArrowUp');
    await page.keyboard.press('Control+Shift+ArrowUp');
    await expect.poll(() => ring.evaluate((el) => el.style.width), WAIT).toBe('300px');
    await [1, 2, 3, 4, 5, 6].reduce(
      (previous) => previous.then(() => page.keyboard.press('Control+Shift+ArrowDown')),
      Promise.resolve(),
    );
    await expect.poll(() => ring.evaluate((el) => el.style.width), WAIT).toBe('100px');

    await page.keyboard.press('Control+Shift+Enter');
    await expect(ring).toHaveClass(/frozen/);
    await page.mouse.move(box.x + 400, box.y + 300);
    expect(await ring.evaluate((el) => el.style.left)).toBe('250px');
    await page.keyboard.press('Control+Shift+Enter');
    await expect(ring).not.toHaveClass(/frozen/);

    await page.selectOption('#m-transparency-lyr', 'capa2');
    await expect.poll(async () => (await nativeLayers(page)).capa2?.cutout, WAIT).toBe(true);
    expect((await nativeLayers(page)).capa0.cutout).toBe(false);

    await page.locator('#transparency-btn').click();
    await expect.poll(async () => (await overlays(page)).length, WAIT).toBe(0);
    await expect(ring).toHaveCount(0);
    expect((await nativeLayers(page)).capa2.cutout).toBe(false);
  });

  test('espejo: mapas por distribución, cámara en los dos sentidos sin bucles, cursores y destrucción', async ({ page }) => {
    await addPlugin(page, {
      defaultCompareMode: 'mirrorpanelParams',
      mirrorpanelParams: {
        defaultCompareViz: 1, showCursors: true, modeVizTypes: [0, 1, 2, 3, 4, 5],
      },
    });
    const canvases = page.locator('.cesium-widget > canvas');
    await expect(canvases).toHaveCount(2, WAIT);

    const sameCamera = () => page.evaluate(() => {
      const [a, b] = [window.mapjs.getMapImpl(), window.activeControl().mapL.B.getMapImpl()];
      return Cesium.Cartesian3.distance(a.camera.positionWC, b.camera.positionWC) < 1
        && Cesium.Cartesian3.dot(a.camera.directionWC, b.camera.directionWC) > 0.999999;
    });
    const fly = (main, lon) => page.evaluate(([isMain, longitude]) => {
      const map = isMain ? window.mapjs : window.activeControl().mapL.B;
      const viewer = map.getMapImpl();
      viewer.camera.setView({ destination: Cesium.Cartesian3.fromDegrees(longitude, 40, 800000) });
      viewer.scene.requestRender();
    }, [main, lon]);

    await fly(true, -2);
    await expect.poll(sameCamera, WAIT).toBe(true);
    await fly(false, -6);
    await expect.poll(sameCamera, WAIT).toBe(true);

    await page.waitForTimeout(1000);
    await page.evaluate(() => {
      window.applied = 0;
      [window.mapjs.getMapImpl(), window.activeControl().mapL.B.getMapImpl()].forEach((viewer) => {
        const { camera } = viewer;
        const original = camera.lookAtTransform.bind(camera);
        camera.lookAtTransform = (...args) => {
          window.applied += 1;
          return original(...args);
        };
      });
    });
    await page.waitForTimeout(2000);
    expect(await page.evaluate(() => window.applied)).toBe(0);

    const box = await page.locator('#mapjsA .cesium-widget > canvas').boundingBox();
    const initial = await page.evaluate(() => window.activeControl()
      .featureLyrCursor.B.getGeometry().coordinates);
    await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.3);
    await expect.poll(() => page.evaluate(() => {
      const mirror = window.activeControl();
      const [lon] = mirror.featureLyrCursor.B.getGeometry().coordinates;
      return mirror.lyrCursor.B.isVisible() && lon;
    }), WAIT).not.toBe(initial[0]);

    await page.locator('#set-mirror-3').click();
    await expect(canvases).toHaveCount(4, WAIT);

    await page.locator('#mirrorpanel-btn').click();
    await expect(canvases).toHaveCount(1, WAIT);
    await expect(page.locator('#lienzo')).toHaveCount(0);
  });

  test('ventanas: sincronizan la cámara en moveEnd sin ciclos y se retiran al cerrarse', async ({ page }) => {
    await page.evaluate(() => {
      const container = document.createElement('div');
      container.id = 'mapjs2';
      container.style.cssText = 'position:absolute;left:0;bottom:0;width:320px;height:240px;z-index:2000';
      document.body.appendChild(container);
      window.map2 = IDEE.map({
        container: 'mapjs2', controls: [], layers: [], center: [10, 50], zoom: 4,
      });
    });
    await addPlugin(page, { defaultCompareMode: 'windowsyncParams', windowsyncParams: {} });
    await page.waitForSelector('#new_windowsync');

    await page.evaluate(() => {
      window.fakeWindow = {
        NEW_API_MAP: window.map2,
        closed: false,
        close() { this.closed = true; },
      };
      window.activeControl().addEventMap(window.fakeWindow);
      window.lastMoveEnd = Date.now();
      [window.mapjs, window.map2].forEach((map) => {
        map.getMapImpl().camera.moveEnd.addEventListener(() => {
          window.lastMoveEnd = Date.now();
        });
      });
    });

    const sameCamera = () => page.evaluate(() => {
      const [a, b] = [window.mapjs.getMapImpl(), window.map2.getMapImpl()];
      return Cesium.Cartesian3.distance(a.camera.positionWC, b.camera.positionWC) < 1
        && Cesium.Cartesian3.dot(a.camera.directionWC, b.camera.directionWC) > 0.999999;
    });
    const fly = (main, lon) => page.evaluate(([isMain, longitude]) => {
      const viewer = (isMain ? window.mapjs : window.map2).getMapImpl();
      viewer.camera.setView({ destination: Cesium.Cartesian3.fromDegrees(longitude, 40, 900000) });
      viewer.scene.requestRender();
    }, [main, lon]);

    await expect.poll(sameCamera, WAIT).toBe(true);
    await fly(true, -1);
    await expect.poll(sameCamera, WAIT).toBe(true);
    await fly(false, -8);
    await expect.poll(sameCamera, WAIT).toBe(true);

    await expect.poll(() => page.evaluate(() => Date.now() - window.lastMoveEnd), WAIT)
      .toBeGreaterThan(4000);
    expect(await sameCamera()).toBe(true);

    await page.evaluate(() => { window.fakeWindow.closed = true; });
    const windows = () => page.evaluate(() => window.activeControl().getImpl().maps.length);
    await expect.poll(windows, WAIT).toBe(1);
    await fly(true, 2);
    await page.waitForTimeout(2000);
    expect(await sameCamera()).toBe(false);
  });
});
