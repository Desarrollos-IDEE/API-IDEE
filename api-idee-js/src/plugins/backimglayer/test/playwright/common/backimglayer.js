import { test, expect } from '@playwright/test';

export const PAGES = {
  ol: '/src/plugins/backimglayer/test/playwright/ol/backimglayer-ol.html',
  cesium: '/src/plugins/backimglayer/test/playwright/cesium/backimglayer-cesium.html',
};

const CENTER = { ol: [-411884, 4927603], cesium: [-3.7, 40.4] };
const TIMEOUT = { ol: 10000, cesium: 40000 };
export const SERVICE = 'https://servicios.backimglayer.test';
const PNG_1PX = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

export const wmts = (name, transparent = false) => `WMTS*${SERVICE}/wmts?*${name}*GoogleMapsCompatible*${name}*${transparent}*image/png*false*false*true*false`;

export const REST_OPTIONS = {
  ids: 'mapa,hibrido',
  titles: 'Mapa,Híbrido',
  previews: `${SERVICE}/mapa.png,${SERVICE}/hibrido.png`,
  layers: `${wmts('mapa')},${wmts('orto')}sumar${wmts('etiquetas', true)}`,
};

export const openMap = async (page, impl, { plugin = {}, map = {}, userLayer = false } = {}) => {
  await page.route(`${SERVICE}/**`, (route) => route.fulfill({
    status: 200,
    headers: { 'access-control-allow-origin': '*' },
    contentType: 'image/png',
    body: PNG_1PX,
  }));
  await page.goto(PAGES[impl], { waitUntil: 'domcontentloaded' });
  await page.evaluate(({
    center, mapOptions, pluginOptions, withUserLayer, service,
  }) => {
    IDEE.config.baseLayer = [];
    if (IDEE.config.terrain) IDEE.config.terrain.default = [];
    window.mapjs = IDEE.map({
      container: 'mapjs', controls: [], center, zoom: 6, ...mapOptions,
    });
    if (withUserLayer) {
      window.mapjs.addLayers(new IDEE.layer.XYZ({
        url: `${service}/usuario/{z}/{x}/{y}.png`, name: 'usuario', legend: 'usuario', transparent: true,
      }));
    }
    window.mp = new IDEE.plugin.BackImgLayer({ collapsed: false, ...pluginOptions });
    window.mapjs.addPlugin(window.mp);
  }, {
    center: CENTER[impl],
    mapOptions: map,
    pluginOptions: plugin,
    withUserLayer: userLayer,
    service: SERVICE,
  });
  await expect(page.locator('#backimglayer-previews')).toBeVisible({ timeout: TIMEOUT[impl] });
};

export const backgroundState = (page) => page.evaluate(() => {
  const control = window.mp.controls[0];
  const options = control.flattedLayers;
  return {
    active: control.activeLayer,
    visible: control.visible,
    layers: window.mapjs.getLayers().filter((layer) => options.includes(layer))
      .map((layer) => [layer.name, layer.getZIndex()])
      .sort(([a], [b]) => a.localeCompare(b)),
    marked: [...document.querySelectorAll('#backimglayer-previews .m-backimglayer-active')]
      .map((element) => element.id),
  };
});

export const chooseOption = (page, id) => page.locator(`#backimglayer-layer-${id}`).click();

export const MAPLIBRE_OPTIONS = {
  ids: 'mapa,btn',
  titles: 'Mapa,BTN',
  previews: `${SERVICE}/mapa.png,${SERVICE}/btn.png`,
  layers: `${wmts('mapa')},MapLibre*url=${SERVICE}/style.json;name=btn`,
};

export const registerBackImgLayerTests = (impl) => {
  test.describe(`BackImgLayer (${impl})`, () => {
    test.describe.configure({ timeout: impl === 'cesium' ? 120000 : 45000 });

    test('el plugin se añade con su opción por defecto', async ({ page }) => {
      await openMap(page, impl, { plugin: { layerId: 0 } });
      expect(await page.evaluate(() => window.mapjs.getPlugins(window.mp.name).length)).toBe(1);
      expect(await page.locator('#backimglayer-previews [id^="backimglayer-layer-"]').count()).toBe(1);
    });

    test('las opciones REST crean una miniatura por opción y muestran la elegida', async ({ page }) => {
      await openMap(page, impl, { plugin: { ...REST_OPTIONS, layerId: 0 } });
      await expect(page.locator('#backimglayer-previews span')).toHaveText(['Mapa', 'Híbrido']);
      expect(await backgroundState(page)).toEqual({
        active: 0, visible: true, layers: [['mapa', 0]], marked: ['backimglayer-layer-mapa'],
      });
    });

    test('cambiar de opción sustituye las capas y su pila queda siempre bajo las del usuario', async ({ page }) => {
      await openMap(page, impl, { plugin: { ...REST_OPTIONS, layerId: 0 }, userLayer: true });
      const hybrid = {
        active: 1, visible: true, layers: [['etiquetas', 17], ['orto', 0]], marked: ['backimglayer-layer-hibrido'],
      };
      await chooseOption(page, 'hibrido');
      expect(await backgroundState(page)).toEqual(hybrid);
      await chooseOption(page, 'mapa');
      await chooseOption(page, 'hibrido');
      expect(await backgroundState(page)).toEqual(hybrid);
      const userZIndex = await page.evaluate(() => window.mapjs.getLayers()
        .find((layer) => layer.name === 'usuario').getZIndex());
      expect(userZIndex).toBeGreaterThan(17);
    });

    test('pulsar la opción activa la oculta y, con empty, marca «Ninguna»', async ({ page }) => {
      await openMap(page, impl, { plugin: { ...REST_OPTIONS, layerId: 0, empty: true } });
      await chooseOption(page, 'mapa');
      expect(await backgroundState(page)).toEqual({
        active: 0, visible: false, layers: [], marked: ['backimglayer-layer-empty'],
      });
      await chooseOption(page, 'hibrido');
      await chooseOption(page, 'empty');
      expect(await backgroundState(page)).toEqual({
        active: 1, visible: false, layers: [], marked: ['backimglayer-layer-empty'],
      });
    });

    test('visible: false no muestra ninguna opción hasta que se elige una', async ({ page }) => {
      await openMap(page, impl, { plugin: { ...REST_OPTIONS, layerId: 1, visible: false } });
      expect(await backgroundState(page)).toMatchObject({ visible: false, layers: [], marked: [] });
      await chooseOption(page, 'hibrido');
      expect(await backgroundState(page)).toMatchObject({
        active: 1, visible: true, layers: [['etiquetas', 17], ['orto', 0]],
      });
    });

    test('la capa base pedida al mapa elige su opción o añade una nueva', async ({ page }) => {
      await openMap(page, impl, { plugin: REST_OPTIONS, map: { baseLayer: wmts('orto') } });
      expect(await page.locator('#backimglayer-previews [id^="backimglayer-layer-"]').count()).toBe(3);
      expect(await backgroundState(page)).toMatchObject({
        active: 2, visible: true, marked: ['backimglayer-layer-baselayer'],
      });

      await openMap(page, impl, { plugin: REST_OPTIONS, map: { baseLayer: wmts('mapa') } });
      expect(await page.locator('#backimglayer-previews [id^="backimglayer-layer-"]').count()).toBe(2);
      expect(await backgroundState(page)).toMatchObject({ active: 0, visible: true, layers: [['mapa', 0]] });
    });

    test('getAPIRest incluye las opciones de layerOpts y sus capas se pueden volver a cargar', async ({ page }) => {
      await openMap(page, impl, { plugin: { layerId: 0 } });
      const result = await page.evaluate(({ wmtsSpec, service }) => {
        const source = new IDEE.plugin.BackImgLayer({
          layerId: 0,
          layerOpts: [
            {
              id: 'capa', title: 'Capa', preview: 'capa.png', layers: [new IDEE.layer.WMTS(wmtsSpec)],
            },
            {
              id: 'xyz',
              title: 'XYZ',
              preview: 'xyz.png',
              layers: [new IDEE.layer.XYZ({ url: `${service}/xyz/{z}/{x}/{y}.png`, name: 'xyz', legend: 'xyz' })],
            },
          ],
        });
        const apiRest = source.getAPIRest();
        const [ids, titles, previews, layers] = source.turnLayerOptsIntoUrl().split('*!');
        window.mapjs.removePlugins(window.mp);
        window.mp = new IDEE.plugin.BackImgLayer({
          collapsed: false, visible: false, layerId: 0, ids, titles, previews, layers,
        });
        window.mapjs.addPlugin(window.mp);
        return {
          apiRest,
          parts: [ids, titles, previews],
          layers: layers.split(','),
          reloaded: window.mp.controls[0].layers
            .map((option) => option.layers.map((layer) => [layer.type, layer.name])),
        };
      }, { wmtsSpec: wmts('capa'), service: SERVICE });
      expect(result.parts).toEqual(['capa,xyz', 'Capa,XYZ', 'capa.png,xyz.png']);
      expect(result.layers[0])
        .toMatch(/^WMTS\*https:\/\/servicios\.backimglayer\.test\/wmts\?\*capa\*GoogleMapsCompatible\*capa\*/);
      expect(result.layers[1]).toMatch(/^XYZ\*/);
      expect(result.reloaded).toEqual([[['WMTS', 'capa']], [['XYZ', 'xyz']]]);
      expect(result.apiRest).toMatch(/^backimglayer=layerId=0;ids=.*;layers=/);
    });
  });
};
