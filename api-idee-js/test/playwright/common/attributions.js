/* eslint-disable max-len */
import { test, expect } from '@playwright/test';
import { CORS, routePng } from './mocks';

/*
 * Control Attributions, común a OpenLayers y Cesium: atribuciones de texto, HTML y objeto de
 * varias capas (añadidas antes y después del control), visibilidad, grupos, baja de capas,
 * cambios de atribución, texto escapado, atribuciones nativas de las fuentes, atribuciones por
 * zona por debajo de la escala, atribución del mapa (fichero por zona, capa propia, valor por
 * defecto y configuración global), API del mapa y ciclo de vida del control. Las teselas y los GeoJSON de las zonas se simulan en hosts .test.
 */
const TILES = 'https://teselas.attributions.test';
const ZONES = 'https://datos.attributions.test/zonas.geojson';
const MAP_ZONES = 'https://datos.attributions.test/mapa.geojson';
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

const polygon = (west, east, south = 39.5, north = 41.5) => ({
  type: 'Polygon', coordinates: [[[west, south], [east, south], [east, north], [west, north], [west, south]]],
});

const MAP_ZONES_GEOJSON = {
  type: 'FeatureCollection',
  features: [
    { type: 'Feature', properties: { organismo: 'Organismo Oeste', enlace: 'https://org-oeste.attributions.test/' }, geometry: polygon(-4.5, -3.7) },
    { type: 'Feature', properties: { organismo: 'Organismo sin enlace' }, geometry: polygon(-3.7, -2.9) },
    { type: 'Feature', properties: { organismo: 'Lejano', enlace: 'https://lejos.attributions.test/' }, geometry: polygon(-16, -15, 28, 29) },
  ],
};

/** Texto e identificador de cada atribución del panel, en orden. */
export const panelEntries = (page) => page.evaluate(() => [...document
  .querySelectorAll('#m-attributions-container .attributionElements')]
  .map((element) => ({
    id: element.id,
    text: element.textContent.replace(/\s+/g, ' ').trim(),
    shown: element.style.display !== 'none',
    map: element.classList.contains('m-attributions-map'),
    native: element.classList.contains('m-attributions-native'),
    links: [...element.querySelectorAll('a')].map((link) => link.getAttribute('href')),
  })));

/** Atribuciones del panel sin la del mapa ni las nativas. */
const layerEntries = async (page) => (await panelEntries(page))
  .filter((entry) => !entry.map && !entry.native);

/** Atribución del mapa en el panel, o null. */
const mapEntry = async (page) => (await panelEntries(page)).find((entry) => entry.map) ?? null;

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
    await page.evaluate(({ tiles, mapEngine }) => {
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
      if (mapEngine === 'ol') {
        window.setNative = (layer, html) => layer.getImpl().getLayer().getSource().setAttributions(html);
      } else {
        window.setNative = (layer, html) => {
          const viewer = window.mapjs.getMapImpl();
          const Credit = viewer.creditDisplay.constructor.cesiumCredit.constructor;
          const provider = layer.getImpl().getLayer().imageryProvider;
          Object.defineProperty(provider, 'credit', { value: new Credit(html), configurable: true });
          viewer.scene.requestRender();
        };
      }
    }, { tiles: TILES, mapEngine: engine });
    return errors;
  };

  const createMap = (page, zoom = 6) => page.evaluate(({ mapCenter, mapZoom }) => {
    window.mapjs = IDEE.map({
      container: 'map', controls: [], layers: [], center: mapCenter, zoom: mapZoom,
    });
    window.prepareScene(window.mapjs);
  }, { mapCenter: center, mapZoom: zoom });

  const addControl = (page, options = {}) => page.evaluate(async (controlOptions) => {
    const { layerVariable, ...rest } = controlOptions;
    window.control = new IDEE.control.Attributions({
      collapsed: false, ...rest, ...(layerVariable ? { layer: window[layerVariable] } : {}),
    });
    window.mapjs.addControls(window.control);
    await new Promise((resolve) => {
      const check = () => (window.control.getElement?.()?.isConnected ? resolve() : setTimeout(check, 50));
      check();
    });
  }, options);

  const zoomTo = (page, zoom) => page.evaluate(({ mapCenter, mapZoom }) => {
    window.mapjs.setCenter({ x: mapCenter[0], y: mapCenter[1] });
    window.mapjs.setZoom(mapZoom);
  }, { mapCenter: scaleCenter, mapZoom: zoom });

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
          window.xyz('escapada', {
            name: '<img src=x onerror="window.inyectado = true">Peligrosa',
            description: 'Texto &amp; entidad',
            url: 'https://escapada.attributions.test/',
          }),
        ]);
      });
      await expect.poll(async () => (await layerEntries(page)).length).toBe(6);
      const entries = await layerEntries(page);
      const ids = await page.evaluate(() => Object.fromEntries(window.mapjs.getLayers()
        .filter((layer) => layer.attribution).map((layer) => [layer.name, layer.idLayer])));
      const byId = Object.fromEntries(entries.map((entry) => [entry.id, entry]));
      expect(byId[ids.texto].text).toBe('Texto de la capa A');
      expect(byId[ids.html].links).toEqual(['https://html.attributions.test/']);
      expect(byId[ids.objeto1]).toEqual(expect.objectContaining({ text: 'Fuente uno Fuente uno, Gobierno de España', links: ['https://uno.attributions.test/'] }));
      expect(byId[ids.objeto2].links).toEqual(['https://dos.attributions.test/']);
      expect(byId[ids.despues].text).toBe('Texto añadido después');
      expect(byId[ids.escapada]).toEqual(expect.objectContaining({
        text: '<img src=x onerror="window.inyectado = true">Peligrosa Texto & entidad',
        links: ['https://escapada.attributions.test/'],
      }));
      expect(await page.evaluate(() => ({
        images: document.querySelectorAll('#m-attributions-container img').length,
        injected: window.inyectado ?? null,
      }))).toEqual({ images: 0, injected: null });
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
      await expect.poll(async () => (await layerEntries(page)).length).toBe(3);
      await page.evaluate(() => window.mapjs.removeLayers([window.a, window.c]));
      const ids = await page.evaluate(() => [window.b.idLayer]);
      await expect.poll(async () => (await layerEntries(page)).map((entry) => entry.id)).toEqual(ids);
      expect(errors).toEqual([]);
    });

    test('por debajo de la escala muestra las atribuciones de las zonas visibles, sin repetirlas', async ({ page }) => {
      const errors = await openPage(page);
      await createMap(page, 6);
      await addControl(page, { url: false });
      await page.evaluate((url) => {
        window.mapjs.addLayers(window.xyz('pnoa', {
          name: 'Ortofoto', url: 'https://pnoa.attributions.test/', contentAttributions: url, contentType: 'geojson',
        }));
      }, ZONES);
      await expect.poll(() => page.evaluate(() => window.mapjs.getLayers()
        .find((layer) => /_attributions$/.test(layer.name))?.getFeatures().length ?? 0), { timeout: 20000 }).toBe(3);
      // eslint-disable-next-line no-underscore-dangle
      expect(await page.evaluate(() => window.control.scale_)).toBe(10000);
      await zoomTo(page, 17);
      await expect.poll(async () => (await layerEntries(page)).flatMap((entry) => entry.links), { timeout: 20000 })
        .toEqual(['https://pnoa.attributions.test/', 'https://oeste.attributions.test/', 'https://este.attributions.test/']);
      expect((await mapEntry(page)).links).toEqual(['https://www.ign.es/']);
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
      await expect.poll(async () => (await layerEntries(page)).length).toBe(1);
      expect(await page.evaluate(() => document.querySelectorAll('#m-attributions-container').length)).toBe(1);
      await page.evaluate(() => window.mapjs.removeControls(window.control));
      expect(await page.evaluate(() => ({
        control: window.mapjs.controlAttributions,
        panels: document.querySelectorAll('#m-attributions-container').length,
      }))).toEqual({ control: null, panels: 0 });
      await page.evaluate(() => window.capa.setVisible(false));
      expect(errors).toEqual([]);
    });

    test('muestra las atribuciones nativas de las fuentes visibles sin repetirlas, salvo las de capas con atribución propia', async ({ page }) => {
      const errors = await openPage(page);
      await createMap(page);
      await addControl(page);
      const html = '© <a href="https://nativa.attributions.test/">Nativa</a>';
      await page.evaluate((native) => {
        window.nativaA = window.xyz('nativa_a');
        window.nativaB = window.xyz('nativa_b');
        window.declarada = window.xyz('declarada', 'Atribución declarada');
        window.mapjs.addLayers([window.nativaA, window.nativaB, window.declarada]);
        window.setNative(window.nativaA, native);
        window.setNative(window.nativaB, native);
        window.setNative(window.declarada, '© Oculta');
      }, html);
      const natives = async () => (await panelEntries(page)).filter((entry) => entry.native)
        .map(({ id, links }) => ({ id, links }));
      const ids = await page.evaluate(() => [window.nativaA.idLayer, window.nativaB.idLayer]);
      await expect.poll(natives).toEqual([{ id: ids[0], links: ['https://nativa.attributions.test/'] }]);
      expect((await panelEntries(page)).some(({ text }) => text.includes('Oculta'))).toBe(false);
      expect((await layerEntries(page)).map(({ text }) => text)).toEqual(['Atribución declarada']);
      await page.evaluate(() => window.nativaA.setVisible(false));
      await expect.poll(natives).toEqual([{ id: ids[1], links: ['https://nativa.attributions.test/'] }]);
      await page.evaluate(() => window.nativaB.setVisible(false));
      await expect.poll(natives).toEqual([]);
      expect(errors).toEqual([]);
    });

    test('atribución del mapa: la de por defecto y, por debajo de la escala, las zonas del fichero, cargado solo entonces', async ({ page }) => {
      const errors = await openPage(page);
      const requests = [];
      await page.route(MAP_ZONES, (route) => {
        requests.push(route.request().url());
        return route.fulfill({
          status: 200, headers: CORS, contentType: 'application/geo+json', body: JSON.stringify(MAP_ZONES_GEOJSON),
        });
      });
      await createMap(page);
      await addControl(page, {
        url: MAP_ZONES,
        type: 'geojson',
        layerName: 'zonas_mapa',
        scale: 20000,
        attributionParam: 'organismo',
        urlParam: 'enlace',
        urlAttribute: 'Texto final',
        defaultAttribution: 'Organismo &amp; defecto',
        defaultURL: 'https://defecto.attributions.test/',
      });
      await expect.poll(() => mapEntry(page)).toEqual(expect.objectContaining({
        text: 'Organismo & defecto, Texto final', links: ['https://defecto.attributions.test/'],
      }));
      expect(requests).toEqual([]);
      expect(await page.evaluate(() => window.mapjs.getLayers().some((layer) => layer.name === 'zonas_mapa'))).toBe(false);
      await zoomTo(page, 17);
      await expect.poll(() => mapEntry(page), { timeout: 20000 }).toEqual(expect.objectContaining({
        text: 'Organismo Oeste, Organismo sin enlace, Texto final',
        links: ['https://org-oeste.attributions.test/', 'https://defecto.attributions.test/'],
      }));
      expect(requests).toHaveLength(1);
      await expect.poll(() => page.evaluate(() => {
        const layer = window.mapjs.getLayers().find((mapLayer) => mapLayer.name === 'zonas_mapa');
        return { display: layer.displayInLayerSwitcher, opacity: layer.getOpacity(), visible: layer.isVisible() };
      })).toEqual({ display: false, opacity: 0, visible: false });
      await zoomTo(page, 6);
      await expect.poll(async () => (await mapEntry(page)).links).toEqual(['https://defecto.attributions.test/']);
      await page.evaluate(() => window.mapjs.removeControls(window.control));
      expect(await page.evaluate(() => window.mapjs.getLayers().some((layer) => layer.name === 'zonas_mapa'))).toBe(false);
      expect(errors).toEqual([]);
    });

    test('atribución del mapa: configuración global, capa propia y sin atribución por defecto', async ({ page }) => {
      const errors = await openPage(page);
      await page.evaluate(() => IDEE.config('attributions', {
        defaultAttribution: 'Desde configuración', defaultURL: 'https://config.attributions.test/', url: false,
      }));
      await createMap(page);
      await addControl(page);
      expect(await mapEntry(page)).toEqual(expect.objectContaining({
        text: 'Desde configuración, Gobierno de España', links: ['https://config.attributions.test/'],
      }));
      await page.evaluate((url) => {
        window.mapjs.removeControls(window.control);
        window.zonasUsuario = new IDEE.layer.GeoJSON({ name: 'zonas_usuario', url });
      }, ZONES);
      await addControl(page, { layerVariable: 'zonasUsuario', defaultAttribution: false });
      expect(await mapEntry(page)).toBeNull();
      await zoomTo(page, 17);
      await expect.poll(() => mapEntry(page), { timeout: 20000 }).toEqual(expect.objectContaining({
        text: 'Vuelo Oeste, Vuelo Este, Gobierno de España',
        links: ['https://oeste.attributions.test/', 'https://este.attributions.test/'],
      }));
      const state = (variable) => page.evaluate((name) => [window[name].displayInLayerSwitcher,
        window[name].getOpacity(), window[name].isVisible(), window.mapjs.getLayers().includes(window[name])], variable);
      await expect.poll(() => state('zonasUsuario')).toEqual([false, 0, false, true]);
      await page.evaluate((url) => {
        window.mapjs.removeControls(window.control);
        window.zonasMapa = new IDEE.layer.GeoJSON({ name: 'zonas_en_mapa', url });
        window.mapjs.addLayers(window.zonasMapa);
      }, ZONES);
      expect((await state('zonasUsuario'))[3]).toBe(false);
      await expect.poll(() => page.evaluate(() => window.zonasMapa.getFeatures().length), { timeout: 20000 })
        .toBeGreaterThan(0);
      const userLayer = await state('zonasMapa');
      expect(userLayer).toEqual([true, expect.any(Number), true, true]);
      await addControl(page, { layerVariable: 'zonasMapa', defaultAttribution: false });
      await expect.poll(() => mapEntry(page), { timeout: 20000 }).toEqual(expect.objectContaining({
        text: 'Vuelo Oeste, Vuelo Este, Gobierno de España',
      }));
      expect(await state('zonasMapa')).toEqual(userLayer);
      await page.evaluate(() => window.mapjs.removeControls(window.control));
      expect(await state('zonasMapa')).toEqual(userLayer);
      expect(errors).toEqual([]);
    });

    test('la atribución de una capa se puede cambiar y el mapa delega en el control para añadir, quitar y consultar', async ({ page }) => {
      const errors = await openPage(page);
      await createMap(page);
      await page.evaluate(async () => {
        window.mapjs.createAttribution({
          position: 'RIGHT', collapsed: false, defaultAttribution: false, collectionsAttributions: ['<p>Colección</p>'],
        });
        await new Promise((resolve) => {
          const check = () => (window.mapjs.controlAttributions?.getElement?.()?.isConnected
            ? resolve() : setTimeout(check, 50));
          check();
        });
        window.capa = window.xyz('capa');
        window.mapjs.addLayers(window.capa);
      });
      expect(await page.evaluate(() => window.mapjs.controlAttributions.position)).toBe('right');
      expect((await layerEntries(page)).map(({ text }) => text)).toEqual(['Colección']);
      const id = await page.evaluate(() => window.capa.idLayer);
      await page.evaluate(() => window.capa.setAttribution('Atribución nueva'));
      expect((await layerEntries(page)).find((entry) => entry.id === id)?.text).toBe('Atribución nueva');
      await page.evaluate(() => {
        window.capa.attribution = { name: 'Otra fuente', url: 'https://otra.attributions.test/' };
      });
      expect((await layerEntries(page)).filter((entry) => entry.id === id).map(({ links }) => links))
        .toEqual([['https://otra.attributions.test/']]);
      const api = await page.evaluate(() => {
        window.mapjs.addAttribution('<p>Manual</p>');
        window.mapjs.addAttribution({ name: 'Manual objeto', url: 'https://manual.attributions.test/' });
        const describe = (list) => list.map(({ attribuccion, name }) => name ?? attribuccion);
        const manual = describe(window.mapjs.getAttributions());
        const all = describe(window.mapjs.getAttributions(true));
        // eslint-disable-next-line no-underscore-dangle
        const view = describe(window.mapjs._attributionsMap);
        const { id: manualId } = window.mapjs.getAttributions().find(({ attribuccion }) => attribuccion === '<p>Manual</p>');
        window.mapjs.removeAttribution(manualId);
        window.mapjs.removeAttribution('Manual objeto');
        return {
          manual, all, view, afterRemove: describe(window.mapjs.getAttributions()),
        };
      });
      expect(api).toEqual({
        manual: ['<p>Colección</p>', '<p>Manual</p>', 'Manual objeto'],
        all: ['<p>Colección</p>', 'Otra fuente', '<p>Manual</p>', 'Manual objeto'],
        view: ['<p>Colección</p>', '<p>Manual</p>', 'Manual objeto'],
        afterRemove: ['<p>Colección</p>'],
      });
      expect((await layerEntries(page)).map((entry) => entry.id)).toEqual([expect.any(String), id]);
      await page.evaluate(() => window.capa.setAttribution(''));
      expect((await layerEntries(page)).map(({ text }) => text)).toEqual(['Colección']);
      expect(await page.evaluate(() => window.mapjs.getAttributions(true).length)).toBe(1);
      expect(errors).toEqual([]);
    });
  });
}
