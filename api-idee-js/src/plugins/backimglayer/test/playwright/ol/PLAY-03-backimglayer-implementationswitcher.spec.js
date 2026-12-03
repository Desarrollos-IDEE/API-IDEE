import { test, expect } from '@playwright/test';
import {
  openMap, backgroundState, chooseOption, wmts, REST_OPTIONS, SERVICE,
} from '../common/backimglayer';

const DIST = '/src/plugins/backimglayer/dist';
const IMPLEMENTATIONS = [
  {
    id: 'OL',
    type: 'ol',
    title: 'OpenLayers',
    js: '/dist/js/apiidee.ol.min.js',
    css: '/dist/assets/css/apiidee.ol.min.css',
    plugins: {
      backimglayer: { js: `${DIST}/backimglayer.ol.min.js`, css: `${DIST}/backimglayer.ol.min.css` },
    },
  },
  {
    id: 'CS',
    type: 'cesium',
    title: 'Cesium',
    js: '/dist/js/apiidee.cesium.min.js',
    css: '/dist/assets/css/apiidee.cesium.min.css',
    plugins: {
      backimglayer: { js: `${DIST}/backimglayer.cesium.min.js`, css: `${DIST}/backimglayer.cesium.min.css` },
    },
  },
];

const HYBRID = {
  active: 1, visible: true, layers: [['etiquetas', 17], ['orto', 0]], marked: ['backimglayer-layer-hibrido'],
};

const backgroundLayerNames = (page) => page.evaluate(() => window.mapjs.getLayers()
  .map((layer) => layer.name)
  .filter((name) => ['mapa', 'orto', 'etiquetas'].includes(name))
  .sort());

test.describe.configure({ timeout: 180000 });

test('BackImgLayer: conserva layerOpts y la opción elegida al pasar a 3D y volver a 2D', async ({ page }) => {
  await openMap(page, 'ol', { plugin: { ...REST_OPTIONS, layerId: 0 } });
  await page.evaluate(({ specs, service, implementations }) => {
    window.mapjs.removePlugins(window.mp);
    window.mp = new IDEE.plugin.BackImgLayer({
      collapsed: false,
      layerId: 0,
      layerOpts: [
        {
          id: 'mapa', title: 'Mapa', preview: `${service}/mapa.png`, layers: [new IDEE.layer.WMTS(specs.mapa)],
        },
        {
          id: 'hibrido',
          title: 'Híbrido',
          preview: `${service}/hibrido.png`,
          layers: [new IDEE.layer.WMTS(specs.orto), new IDEE.layer.WMTS(specs.etiquetas)],
        },
        {
          id: 'btn',
          title: 'BTN',
          preview: `${service}/btn.png`,
          layers: [new IDEE.layer.MapLibre({ url: `${service}/style.json`, name: 'btn', legend: 'BTN' })],
        },
      ],
    });
    window.mapjs.addPlugin(window.mp);
    IDEE.config('implementationswitcher', implementations);
    window.changes = 0;
    window.addEventListener(IDEE.evt.IMPLEMENTATION_CHANGE, ({ detail }) => {
      window.mapjs = detail.map;
      window.mp = detail.map.getPlugins().find((plugin) => plugin.name === 'backimglayer');
      window.changes += 1;
    });
    window.mapjs.addControls(new IDEE.control.ImplementationSwitcher({ collapsed: false }));
  }, {
    specs: { mapa: wmts('mapa'), orto: wmts('orto'), etiquetas: wmts('etiquetas', true) },
    service: SERVICE,
    implementations: IMPLEMENTATIONS,
  });
  await expect(page.locator('#backimglayer-layer-hibrido')).toBeVisible();
  await chooseOption(page, 'hibrido');
  expect(await backgroundState(page)).toEqual(HYBRID);

  const select = page.locator('select#m-implementationswitcher-select');
  await select.selectOption({ index: 1 });
  await expect.poll(() => page.evaluate(() => window.changes), { timeout: 60000 }).toBe(1);
  await expect.poll(() => backgroundState(page), { timeout: 60000 }).toEqual(HYBRID);
  expect(await page.evaluate(() => window.mapjs.getImplementation())).toBe('cesium');
  await expect(page.locator('#backimglayer-layer-btn')).toHaveAttribute('aria-disabled', 'true');
  expect(await backgroundLayerNames(page)).toEqual(['etiquetas', 'orto']);

  await select.selectOption({ index: 0 });
  await expect.poll(() => page.evaluate(() => window.changes), { timeout: 60000 }).toBe(2);
  await expect.poll(() => backgroundState(page), { timeout: 60000 }).toEqual(HYBRID);
  expect(await page.evaluate(() => window.mapjs.getImplementation())).toBe('ol');
  await expect(page.locator('#backimglayer-layer-btn')).not.toHaveAttribute('aria-disabled', 'true');
  expect(await backgroundLayerNames(page)).toEqual(['etiquetas', 'orto']);
  expect(await page.evaluate(() => window.mp.getAPIRest())).toMatch(/layerId=1/);
});
