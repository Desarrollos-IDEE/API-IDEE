/* eslint-disable max-len */
import { test, expect } from '@playwright/test';
import { CORS, routePng } from './mocks';

/*
 * Control Attributions, común a OpenLayers y Cesium: atribuciones de texto, HTML y objeto de
 * varias capas (añadidas antes y después del control), visibilidad, grupos, baja de capas,
 * atribuciones por zona por debajo de la escala y ciclo de vida del control. Las teselas y
 * el GeoJSON de las zonas se simulan en hosts .test.
 */
const TILES = 'https://teselas.attributions.test';
const ZONES = 'https://datos.attributions.test/zonas.geojson';
const CENTERS = {
  ol: { center: [-411884, 4927603], scaleCenter: [-411884, 4927603] },
  cesium: { center: [-3.7, 40.4], scaleCenter: [-3.7, 40.4] },
};

const ZONES_GEOJSON = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      properties: { atribucion: 'Vuelo Oeste', url: 'https://oeste.attributions.test/' },
      geometry: {
        type: 'Polygon', coordinates: [[[-4.5, 39.5], [-3.7, 39.5], [-3.7, 41.5], [-4.5, 41.5], [-4.5, 39.5]]],
      },
    },
    {
      type: 'Feature',
      properties: { atribucion: 'Vuelo Este', url: 'https://este.attributions.test/' },
      geometry: {
        type: 'Polygon', coordinates: [[[-3.7, 39.5], [-2.9, 39.5], [-2.9, 41.5], [-3.7, 41.5], [-3.7, 39.5]]],
      },
    },
    {
      type: 'Feature',
      properties: { atribucion: 'Vuelo Oeste', url: 'https://oeste.attributions.test/' },
      geometry: {
        type: 'Polygon', coordinates: [[[-4.5, 39.5], [-4.4, 39.5], [-4.4, 39.6], [-4.5, 39.6], [-4.5, 39.5]]],
      },
    },
  ],
};

/** Texto e identificador de cada atribución del panel, en orden. */
export const panelEntries = (page) => page.evaluate(() => [...document
  .querySelectorAll('#m-attributions-container .attributionElements')]
  .map((element) => ({
    id: element.id,
    text: element.textContent.replace(/\s+/g, ' ').trim(),
    shown: element.style.display !== 'none',
    links: [...element.querySelectorAll('a')].map((link) => link.getAttribute('href')),
  })));

/**
 * Registra las pruebas del control Attributions para un motor.
 * @param {String} engine 'ol' o 'cesium'.
 */
export default function registerAttributionsTests(engine) {
  const { center, scaleCenter } = CENTERS[engine];

  const openPage = async (page) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await routePng(page, `${TILES}/**`);
    await page.route(ZONES, (route) => route.fulfill({
      status: 200, headers: CORS, contentType: 'application/geo+json', body: JSON.stringify(ZONES_GEOJSON),
    }));
    await page.goto(`/test/playwright/${engine}/basic-${engine}.html`);
    await page.evaluate((tiles) => {
      IDEE.config.baseLayer = [];
      if (IDEE.config.terrain) IDEE.config.terrain.default = [];
      window.xyz = (name, attribution, extra = {}) => new IDEE.layer.XYZ({
        url: `${tiles}/${name}/{z}/{x}/{y}.png`, name, legend: name, transparent: true, attribution, ...extra,
      });
      window.prepareScene = (map) => {
        const { scene } = map.getMapImpl();
        if (!scene) return;
        scene.requestRenderMode = true;
        scene.maximumRenderTimeChange = Infinity;
        scene.globe.show = false;
        scene.requestRender();
      };
    }, TILES);
    return errors;
  };

  const createMap = (page, zoom = 6) => page.evaluate(({ mapCenter, mapZoom }) => {
    window.mapjs = IDEE.map({
      container: 'map', controls: [], layers: [], center: mapCenter, zoom: mapZoom,
    });
    window.prepareScene(window.mapjs);
  }, { mapCenter: center, mapZoom: zoom });

  const addControl = (page, options = {}) => page.evaluate(async (controlOptions) => {
    window.control = new IDEE.control.Attributions({ collapsed: false, ...controlOptions });
    window.mapjs.addControls(window.control);
    await new Promise((resolve) => {
      const check = () => (window.control.getElement?.()?.isConnected ? resolve() : setTimeout(check, 50));
      check();
    });
  }, options);

  test.describe(`IDEE.control.Attributions (${engine})`, () => {
    test.describe.configure({ timeout: engine === 'cesium' ? 90000 : 30000 });

    test('el panel se pliega y se despliega', async ({ page }) => {
      const errors = await openPage(page);
      await page.evaluate(() => {
        window.mapjs = IDEE.map({ container: 'map', controls: ['attributions'] });
        window.prepareScene(window.mapjs);
      });
      await page.waitForFunction(() => window.mapjs.isFinished());
      const attributions = page.locator('.m-attributions').first();
      await expect(attributions).toHaveClass(/collapsed/);
      await attributions.locator('button.m-control-panel-btn').click();
      await expect(attributions).toHaveClass(/opened/);
      await attributions.locator('button.m-control-panel-btn').click();
      await expect(attributions).toHaveClass(/collapsed/);
      expect(errors).toEqual([]);
    });

    test('muestra la atribución de cada capa: texto, HTML y objetos sin identificador, antes y después del control', async ({ page }) => {
      const errors = await openPage(page);
      await createMap(page);
      await page.evaluate(() => {
        window.mapjs.addLayers([
          window.xyz('texto', 'Texto de la capa A'),
          window.xyz('html', '<a href="https://html.attributions.test/">Capa HTML</a>'),
          window.xyz('objeto1', { name: 'Fuente uno', url: 'https://uno.attributions.test/' }),
        ]);
      });
      await addControl(page);
      await page.evaluate(() => {
        window.mapjs.addLayers([
          window.xyz('objeto2', { name: 'Fuente dos', url: 'https://dos.attributions.test/' }),
          window.xyz('despues', 'Texto añadido después'),
        ]);
      });
      await expect.poll(async () => (await panelEntries(page)).length).toBe(5);
      const entries = await panelEntries(page);
      const ids = await page.evaluate(() => Object.fromEntries(window.mapjs.getLayers()
        .filter((layer) => layer.attribution).map((layer) => [layer.name, layer.idLayer])));
      const byId = Object.fromEntries(entries.map((entry) => [entry.id, entry]));
      expect(byId[ids.texto].text).toBe('Texto de la capa A');
      expect(byId[ids.html].links).toEqual(['https://html.attributions.test/']);
      expect(byId[ids.objeto1]).toEqual(expect.objectContaining({ text: 'Fuente uno Fuente uno, Gobierno de España', links: ['https://uno.attributions.test/'] }));
      expect(byId[ids.objeto2].links).toEqual(['https://dos.attributions.test/']);
      expect(byId[ids.despues].text).toBe('Texto añadido después');
      expect(entries.every(({ text }) => !text.includes('undefined'))).toBe(true);
      expect(errors).toEqual([]);
    });

    test('la visibilidad de la capa oculta su atribución, también en las anteriores al control y en los hijos de un grupo', async ({ page }) => {
      const errors = await openPage(page);
      await createMap(page);
      await page.evaluate(() => {
        window.antes = window.xyz('antes', 'Capa anterior');
        window.hija = window.xyz('hija', 'Hija del grupo');
        window.mapjs.addLayers(window.antes);
      });
      await addControl(page);
      await page.evaluate(() => {
        window.grupo = new IDEE.layer.LayerGroup({ name: 'grupo', legend: 'Grupo', layers: [window.hija] });
        window.mapjs.addLayers(window.grupo);
      });
      const shown = async (name) => {
        const id = await page.evaluate((layerName) => window[layerName].idLayer, name);
        return (await panelEntries(page)).find((entry) => entry.id === id)?.shown ?? null;
      };
      await expect.poll(() => shown('hija')).toBe(true);
      expect(await shown('antes')).toBe(true);
      await page.evaluate(() => {
        window.antes.setVisible(false);
        window.hija.setVisible(false);
      });
      expect(await shown('antes')).toBe(false);
      expect(await shown('hija')).toBe(false);
      await page.evaluate(() => window.antes.setVisible(true));
      expect(await shown('antes')).toBe(true);
      expect(errors).toEqual([]);
    });

    test('quitar una capa quita su atribución, también el texto y el HTML compartido con otra capa', async ({ page }) => {
      const errors = await openPage(page);
      await createMap(page);
      await addControl(page);
      await page.evaluate(() => {
        const shared = '<a href="https://comun.attributions.test/">Común</a>';
        window.a = window.xyz('a', shared);
        window.b = window.xyz('b', shared);
        window.c = window.xyz('c', 'Solo texto');
        window.mapjs.addLayers([window.a, window.b, window.c]);
      });
      await expect.poll(async () => (await panelEntries(page)).length).toBe(3);
      await page.evaluate(() => window.mapjs.removeLayers([window.a, window.c]));
      const ids = await page.evaluate(() => [window.b.idLayer]);
      await expect.poll(async () => (await panelEntries(page)).map((entry) => entry.id)).toEqual(ids);
      expect(errors).toEqual([]);
    });

    test('por debajo de la escala muestra las atribuciones de las zonas visibles, sin repetirlas', async ({ page }) => {
      const errors = await openPage(page);
      await createMap(page, 6);
      await addControl(page);
      await page.evaluate((url) => {
        window.mapjs.addLayers(window.xyz('pnoa', {
          name: 'Ortofoto', url: 'https://pnoa.attributions.test/', contentAttributions: url, contentType: 'geojson',
        }));
      }, ZONES);
      await expect.poll(() => page.evaluate(() => window.mapjs.getLayers()
        .find((layer) => /_attributions$/.test(layer.name))?.getFeatures().length ?? 0), { timeout: 20000 }).toBe(3);
      expect(await page.evaluate(() => window.control.scale_)).toBe(10000);
      await page.evaluate(({ mapCenter }) => {
        window.mapjs.setCenter({ x: mapCenter[0], y: mapCenter[1] });
        window.mapjs.setZoom(17);
      }, { mapCenter: scaleCenter });
      await expect.poll(async () => (await panelEntries(page)).flatMap((entry) => entry.links), { timeout: 20000 })
        .toEqual(['https://pnoa.attributions.test/', 'https://oeste.attributions.test/', 'https://este.attributions.test/']);
      expect(errors).toEqual([]);
    });

    test('al recrear el control no quedan escuchadores viejos y al quitarlo se limpia el mapa', async ({ page }) => {
      const errors = await openPage(page);
      await createMap(page);
      await page.evaluate(() => {
        window.capa = window.xyz('capa', 'Capa con atribución');
        window.mapjs.addLayers(window.capa);
      });
      for (let i = 0; i < 3; i += 1) {
        // eslint-disable-next-line no-await-in-loop
        await addControl(page);
        // eslint-disable-next-line no-await-in-loop
        await page.evaluate(() => window.mapjs.removeControls(window.control));
      }
      await addControl(page);
      await page.evaluate(() => {
        window.mapjs.setZoom(window.mapjs.getZoom() + 1);
        window.capa.setVisible(false);
        window.capa.setVisible(true);
      });
      await expect.poll(async () => (await panelEntries(page)).length).toBe(1);
      expect(await page.evaluate(() => document.querySelectorAll('#m-attributions-container').length)).toBe(1);
      await page.evaluate(() => window.mapjs.removeControls(window.control));
      expect(await page.evaluate(() => ({
        control: window.mapjs.controlAttributions,
        panels: document.querySelectorAll('#m-attributions-container').length,
      }))).toEqual({ control: null, panels: 0 });
      await page.evaluate(() => window.capa.setVisible(false));
      expect(errors).toEqual([]);
    });
  });
}
