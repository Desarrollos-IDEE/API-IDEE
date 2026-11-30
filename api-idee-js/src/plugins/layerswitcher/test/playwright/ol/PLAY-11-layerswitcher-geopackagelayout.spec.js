import { test, expect } from '@playwright/test';
import path from 'path';
import {
  createVisorGeoPackage, createStyleCatalog, STYLE_CATALOG_URL, VISOR_KINDS,
} from '../../../../../../test/playwright/ol/fixtures/visorgeopackage';
import { createGeoPackage } from '../../../../../../test/playwright/ol/fixtures/geopackage';
import { openMap } from '../common/helpers';

const prepare = async (page, { catalogue = true } = {}) => {
  const catalogueRequests = [];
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
  await page.route(STYLE_CATALOG_URL, (route) => {
    catalogueRequests.push(route.request().url());
    return catalogue
      ? route.fulfill({ json: createStyleCatalog(), headers: { 'access-control-allow-origin': '*' } })
      : route.abort();
  });
  await openMap(page, 'ol');
  await page.evaluate(() => {
    window.notices = [];
    const { warning } = IDEE.toast;
    IDEE.toast.warning = (message, ...rest) => {
      window.notices.push(message);
      return warning(message, ...rest);
    };
    window.loadPackage = async (url, name) => {
      window.gpkg = new IDEE.layer.GeoPackage({ url, name });
      window.mapjs.addLayers(window.gpkg);
      await window.gpkg.whenReady();
    };
    window.toc = () => [...document.querySelectorAll('#layerswitcher-layers li[data-layer-type="Section"]')]
      .map((li) => ({
        title: li.querySelector('.m-layerswitcher-sectionPanel-header').textContent.trim(),
        children: [...li.querySelectorAll('.layerswitcher-ul-layersGroup > li')].map((child) => child.getAttribute('data-layer-name')),
      }));
    window.styleOf = (table, id) => window.gpkg.getLayer(table).getFeatures(true)
      .find((feature) => Number(feature.getAttribute('id')) === id).getStyle()?.getOptions() || null;
  });
  return catalogueRequests;
};

const waitForStyles = (page) => page.waitForFunction(() => window.gpkg.getLayer('zonas').getFeatures(true)
  .every((feature) => feature.getStyle() !== null));

test('paquete de visor: carpetas por grupo, títulos, estilos por código y leyenda', async ({ page }) => {
  await prepare(page);
  await page.evaluate(() => window.loadPackage('/fixtures/visor/valid.gpkg', 'valid'));
  await waitForStyles(page);
  await expect.poll(() => page.evaluate(() => window.toc())).toEqual([
    { title: 'Ordenación', children: ['valid:zonas'] },
    { title: 'Detalle', children: ['valid:ordenanzas'] },
  ]);
  const result = await page.evaluate(() => ({
    titles: ['zonas', 'ordenanzas'].map((table) => window.gpkg.getLayer(table).legend),
    residential: window.styleOf('zonas', 10).polygon.fill,
    unstyled: window.styleOf('ordenanzas', 20),
    legend: String(window.gpkg.getLayer('zonas').getLegendURL()).startsWith('data:image/png'),
    notices: window.notices,
  }));
  expect(result).toEqual({
    titles: ['Zonas', 'Ordenanzas'],
    residential: { color: 'rgb(220,78,67)', opacity: 0.3 },
    unstyled: null,
    legend: true,
    notices: [],
  });
});

test('sin catálogo de estilos: se aplican los del paquete con un aviso', async ({ page }) => {
  await prepare(page, { catalogue: false });
  await page.evaluate(() => window.loadPackage('/fixtures/visor/valid.gpkg', 'valid'));
  await waitForStyles(page);
  expect(await page.evaluate(() => window.styleOf('zonas', 11).polygon.fill.pattern.name)).toBe('hatch');
  expect(await page.evaluate(() => window.notices.length)).toBe(1);
});

test('GeoPackage ordinario: sin carpetas, avisos ni peticiones de estilos', async ({ page }) => {
  const catalogueRequests = await prepare(page);
  await page.evaluate(() => window.loadPackage('/fixtures/geopackage/vector.gpkg', 'ordinario'));
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => [window.mapjs.getSections().length, window.notices.length])).toEqual([0, 0]);
  expect(catalogueRequests).toEqual([]);
});

test('borrar del TOC las carpetas de un paquete y cargar otro no recupera las capas del primero', async ({ page }) => {
  await prepare(page);
  await page.evaluate(() => window.loadPackage('/fixtures/visor/valid.gpkg', 'primero'));
  await waitForStyles(page);
  await expect.poll(() => page.evaluate(() => window.toc().length)).toBe(2);
  await page.evaluate(() => { window.first = window.gpkg; });
  const trash = page.locator('#layerswitcher-layers li[data-layer-type="Section"] > .m-layerswitcher-sectionPanel-header .g-cartografia-btn-layerswitcher-delete');
  await trash.first().click();
  await expect.poll(() => page.evaluate(() => window.toc().length)).toBe(1);
  await trash.first().click();
  await expect.poll(() => page.evaluate(() => window.mapjs.getSections().length)).toBe(0);
  await page.evaluate(() => window.loadPackage('/fixtures/visor/second.gpkg', 'segundo'));
  await waitForStyles(page);
  await expect.poll(() => page.evaluate(() => window.toc())).toEqual([
    { title: 'Ordenación', children: ['segundo:zonas'] },
    { title: 'Detalle', children: ['segundo:ordenanzas'] },
  ]);
  expect(await page.evaluate(() => ['zonas', 'ordenanzas']
    .some((table) => window.mapjs.getLayers().includes(window.first.getLayer(table))))).toBe(false);
});
