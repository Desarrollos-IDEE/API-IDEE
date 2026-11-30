import { test, expect } from '@playwright/test';
import path from 'path';
import { createVisorGeoPackage, VISOR_KINDS } from '../../../../../../test/playwright/ol/fixtures/visorgeopackage';
import { createGeoPackage } from '../../../../../../test/playwright/ol/fixtures/geopackage';

const SELECT = '.m-bidirectionallink [data-bl-role="selector"] select';

test.beforeEach(async ({ page }) => {
  await page.route('**/sql-wasm.wasm', (route) => route.fulfill({
    path: require.resolve('sql.js/dist/sql-wasm.wasm'),
    contentType: 'application/wasm',
  }));
  await page.route('**/fixtures/visor/*.gpkg', async (route) => {
    const kind = path.basename(new URL(route.request().url()).pathname, '.gpkg');
    await route.fulfill({ body: await createVisorGeoPackage(VISOR_KINDS[kind]), contentType: 'application/geopackage+sqlite3' });
  });
  await page.route('**/fixtures/geopackage/*.gpkg', async (route) => {
    const kind = path.basename(new URL(route.request().url()).pathname, '.gpkg');
    await route.fulfill({ body: await createGeoPackage(kind), contentType: 'application/geopackage+sqlite3' });
  });
  await page.goto('/src/plugins/bidirectionallink/test/playwright/ol/bidirectionallink-ol.html', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    IDEE.config.baseLayer = [];
    window.mapjs = IDEE.map({
      container: 'mapjs', controls: [], layers: [], center: [-411884, 4927603], zoom: 6,
    });
    window.plugin = new IDEE.plugin.BidirectionalLink();
    window.mapjs.addPlugin(window.plugin);
    window.loadPackage = async (url, name) => {
      const gpkg = new IDEE.layer.GeoPackage({ url, name, legend: name });
      window.mapjs.addLayers(gpkg);
      await gpkg.whenReady();
      return gpkg;
    };
    window.selectFeature = (gpkg, table, id) => {
      if (window.selected) {
        window.selected.layer.fire(IDEE.evt.UNSELECT_FEATURES, [[window.selected.feature], {}]);
      }
      const layer = gpkg.getLayer(table);
      const feature = layer.getFeatures(true).find((f) => Number(f.getAttribute('id')) === id);
      window.selected = { layer, feature };
      layer.fire(IDEE.evt.SELECT_FEATURES, [[feature], {}]);
    };
    window.panelState = () => {
      const root = document.querySelector('.m-bidirectionallink');
      const part = (role) => root.querySelector(`[data-bl-role="${role}"]`);
      const highlight = window.mapjs.getLayers().find((layer) => layer.name === '__bidirectionallink_highlight__');
      const state = {
        open: window.plugin.button.pressed === true,
        session: window.plugin.getControl().getSession() !== null,
        highlighted: highlight ? highlight.getFeatures(true).length : 0,
        package: '',
        articles: 0,
        resultLinks: [],
        selector: { visible: false, options: [], selected: '' },
      };
      if (root) {
        const select = part('selector').querySelector('select');
        Object.assign(state, {
          package: part('package').textContent,
          articles: part('document').querySelectorAll('.m-bidirectionallink-article').length,
          resultLinks: [...part('result').querySelectorAll('[data-bl-action="goto"]')]
            .map((link) => Number(link.getAttribute('data-bl-article'))),
          selector: {
            visible: !part('selector').hidden,
            options: [...select.options].map((option) => option.textContent),
            selected: select.selectedOptions[0]?.textContent || '',
          },
        });
      }
      return state;
    };
  });
});

const waitForPackage = (page, name) => page.waitForFunction(
  (expected) => window.panelState().package === expected && window.panelState().articles > 0,
  name,
);

test('detección: un paquete de visor abre el panel con su normativa y un GeoPackage ordinario no', async ({ page }) => {
  await page.evaluate(() => window.loadPackage('/fixtures/geopackage/vector.gpkg', 'Ordinario'));
  expect(await page.evaluate(() => window.panelState())).toMatchObject({ open: false, session: false });
  await page.evaluate(() => window.loadPackage('/fixtures/visor/valid.gpkg', 'Plan A'));
  await waitForPackage(page, 'Plan A');
  expect(await page.evaluate(() => window.panelState())).toMatchObject({ open: true, session: true, articles: 4 });
});

test('vinculación: una geometría muestra todos sus artículos y un artículo resalta todas sus geometrías', async ({ page }) => {
  await page.evaluate(async () => {
    window.gpkg = await window.loadPackage('/fixtures/visor/valid.gpkg', 'Plan A');
  });
  await waitForPackage(page, 'Plan A');
  await page.evaluate(() => window.selectFeature(window.gpkg, 'zonas', 10));
  expect((await page.evaluate(() => window.panelState())).resultLinks).toEqual([1, 2]);
  await page.evaluate(() => window.selectFeature(window.gpkg, 'ordenanzas', 10));
  expect((await page.evaluate(() => window.panelState())).resultLinks).toEqual([3]);
  await page.click('.m-bidirectionallink-article-heading[data-bl-article="1"]');
  expect((await page.evaluate(() => window.panelState())).highlighted).toBe(2);
});

test('seguridad: el HTML del paquete no ejecuta código', async ({ page }) => {
  await page.evaluate(() => window.loadPackage('/fixtures/visor/malicious.gpkg', 'Malicioso'));
  await waitForPackage(page, 'Malicioso');
  const result = await page.evaluate(() => {
    const doc = document.querySelector('.m-bidirectionallink [data-bl-role="document"]');
    return {
      probe: window.xssProbe,
      scripts: doc.querySelectorAll('script, svg, iframe').length,
      handlers: [...doc.querySelectorAll('*')].some((element) => [...element.attributes]
        .some((attribute) => attribute.name.startsWith('on'))),
      javascriptLinks: [...doc.querySelectorAll('a')].some((a) => /javascript:/i.test(a.getAttribute('href') || '')),
    };
  });
  expect(result).toEqual({
    probe: undefined, scripts: 0, handlers: false, javascriptLinks: false,
  });
});

test('quitar las capas de un paquete y cargar otro no reactiva el primero', async ({ page }) => {
  await page.evaluate(async () => {
    window.first = await window.loadPackage('/fixtures/visor/valid.gpkg', 'Plan A');
  });
  await waitForPackage(page, 'Plan A');
  await page.evaluate(() => window.mapjs.removeLayers(window.first.getLayers()));
  expect((await page.evaluate(() => window.panelState())).session).toBe(false);
  await page.evaluate(async () => {
    window.second = await window.loadPackage('/fixtures/visor/second.gpkg', 'Plan B');
  });
  await waitForPackage(page, 'Plan B');
  const state = await page.evaluate(() => ({
    active: window.plugin.getControl().getSession().getGeoPackage() === window.second,
    firstOnMap: window.first.getLayers().some((layer) => window.mapjs.getLayers().includes(layer)),
    selector: window.panelState().selector.visible,
  }));
  expect(state).toEqual({ active: true, firstOnMap: false, selector: false });
});

test('varios paquetes: el selector elige qué normativa se muestra', async ({ page }) => {
  await page.evaluate(async () => {
    window.first = await window.loadPackage('/fixtures/visor/valid.gpkg', 'Plan A');
    window.second = await window.loadPackage('/fixtures/visor/second.gpkg', 'Plan B');
  });
  await waitForPackage(page, 'Plan B');
  expect((await page.evaluate(() => window.panelState())).selector)
    .toEqual({ visible: true, options: ['Plan A', 'Plan B'], selected: 'Plan B' });
  await page.selectOption(SELECT, { label: 'Plan A' });
  await waitForPackage(page, 'Plan A');
  await page.evaluate(() => window.selectFeature(window.first, 'zonas', 10));
  expect((await page.evaluate(() => window.panelState())).resultLinks).toEqual([1, 2]);
  await page.evaluate(() => window.mapjs.removeGeoPackage(window.first));
  expect((await page.evaluate(() => window.panelState())).session).toBe(false);
  await page.evaluate(() => window.plugin.button.activate());
  expect((await page.evaluate(() => window.panelState())).selector.options.slice(1)).toEqual(['Plan B']);
  await page.selectOption(SELECT, { label: 'Plan B' });
  await waitForPackage(page, 'Plan B');
  expect((await page.evaluate(() => window.panelState())).selector.visible).toBe(false);
});
