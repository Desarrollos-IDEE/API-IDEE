import { test, expect } from '@playwright/test';

/**
 * Páginas de prueba con el núcleo y el plugin compilados en local para cada
 * implementación (npm run build:ol-core / build:cesium-core y npm run build
 * en el plugin).
 */
export const PAGES = {
  ol: '/src/plugins/layerswitcher/test/playwright/ol/layerswitcher-ol.html',
  cesium: '/src/plugins/layerswitcher/test/playwright/cesium/layerswitcher-cesium.html',
};

/**
 * Tiempo máximo de espera de las aserciones. En Cesium los objetos vectoriales se
 * insertan cuando el globo ha cargado sus teselas, que en navegadores sin GPU va a
 * pocos fotogramas por segundo (más de 10 s con dos navegadores en paralelo).
 */
export const TIMEOUT = { ol: 10000, cesium: 40000 };

/** Centro inicial: en 3D (EPSG:4979) va en grados. */
export const CENTER = { ol: [-411884, 4927603], cesium: [-3.7, 40.4] };

/** Servidor de teselas simulado para las capas ráster de prueba. */
export const TILES_URL = 'https://tiles.layerswitcher.test';

const CORS = { 'access-control-allow-origin': '*' };
const PNG_1PX = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

const DIAGNOSIS_TIMEOUT = 5000;

const readCesiumState = (page) => page.evaluate(() => new Promise((resolve) => {
  const scene = window.mapjs?.getMapImpl()?.scene;
  const start = performance.now();
  let frames = 0;
  let firstFrame;
  const countFrame = () => {
    frames += 1;
    if (firstFrame === undefined) firstFrame = Math.round(performance.now() - start);
  };
  scene?.postRender.addEventListener(countFrame);
  scene?.requestRender();
  setTimeout(() => {
    scene?.postRender.removeEventListener(countFrame);
    const requests = typeof Cesium === 'undefined' ? undefined : Cesium.RequestScheduler.statistics;
    resolve({
      pintaBajoDemanda: scene?.requestRenderMode,
      msHastaFotogramaPedido: scene ? (firstFrame ?? 'ninguno en 2 s') : 'sin mapa',
      fotogramasEn2s: scene ? frames : 'sin mapa',
      teselasCargadas: scene?.globe?.tilesLoaded,
      peticionesCesiumActivas: requests?.numberOfActiveRequests,
      animacionesCSS: document.getAnimations().length,
      hardwareConcurrency: window.navigator.hardwareConcurrency,
      userAgent: window.navigator.userAgent,
    });
  }, 2000);
}));

const logCesiumState = async ({ page }, testInfo) => {
  if (testInfo.status === testInfo.expectedStatus) return;
  let timer;
  let state;
  try {
    state = await Promise.race([
      readCesiumState(page),
      new Promise((resolve) => {
        timer = setTimeout(() => resolve('la página no responde en 5 s'), DIAGNOSIS_TIMEOUT);
      }),
    ]);
  } catch (err) {
    state = `no disponible: ${err.message.split('\n')[0]}`;
  } finally {
    clearTimeout(timer);
  }
  // eslint-disable-next-line no-console
  console.log(`[diagnóstico Cesium] ${testInfo.titlePath.join(' › ')} (intento ${testInfo.retry}): ${JSON.stringify(state)}`);
};

/**
 * Ajusta el tiempo de los tests a la implementación y, en Cesium, escribe en el
 * log el estado del visor cuando un test falla.
 *
 * @param {String} impl 'ol' o 'cesium'.
 */
export const configureEngine = (impl) => {
  test.describe.configure({ timeout: impl === 'cesium' ? 120000 : 45000 });
  if (impl === 'cesium') test.afterEach(logCesiumState);
};

/**
 * Responde a cualquier petición de teselas de TILES_URL con un PNG de 1 píxel.
 *
 * @param {Page} page Página de Playwright.
 */
export const mockTiles = async (page) => {
  await page.route(`${TILES_URL}/**`, (route) => route.fulfill({
    status: 200, headers: CORS, contentType: 'image/png', body: PNG_1PX,
  }));
};

/** Tiempo máximo de la navegación, menor que el del test para que falle con su propio error. */
const NAVIGATION_TIMEOUT = { ol: 30000, cesium: 60000 };

/** Hoja de Google Fonts que importa la hoja del núcleo (idee.css). */
const GOOGLE_FONTS = 'https://fonts.googleapis.com/**';

/**
 * Abre la página de la implementación. Espera a DOMContentLoaded: los scripts del
 * núcleo y del plugin ya se han ejecutado y no hace falta esperar al resto de
 * recursos (fuentes, imágenes...). Si la navegación no termina, el error indica
 * las peticiones que seguían pendientes.
 *
 * @param {Page} page Página de Playwright.
 * @param {String} impl 'ol' o 'cesium'.
 */
export const openPage = async (page, impl) => {
  await page.route(GOOGLE_FONTS, (route) => route.fulfill({ contentType: 'text/css', body: '' }));
  const pending = new Set();
  const onRequest = (request) => pending.add(request);
  const onDone = (request) => pending.delete(request);
  page.on('request', onRequest);
  page.on('requestfinished', onDone);
  page.on('requestfailed', onDone);
  try {
    await page.goto(PAGES[impl], { waitUntil: 'domcontentloaded', timeout: NAVIGATION_TIMEOUT[impl] });
  } catch (err) {
    const urls = [...pending].map((request) => request.url()).join(', ') || 'ninguna';
    throw new Error(`${err.message}\nPeticiones sin terminar: ${urls}`);
  } finally {
    page.off('request', onRequest);
    page.off('requestfinished', onDone);
    page.off('requestfailed', onDone);
  }
};

/**
 * Oculta el globo de Cesium en las pruebas que no lo necesitan (paneles y diálogos que no
 * comprueban teselas ni lo que se pinta): sin GPU, el globo ocupa la página varios segundos
 * después de crear el mapa. En OpenLayers no hace nada.
 *
 * @param {Page} page Página de Playwright.
 * @param {String} impl 'ol' o 'cesium'.
 */
export const hideGlobe = async (page, impl) => {
  if (impl !== 'cesium') return;
  await page.evaluate(() => {
    const { scene } = window.mapjs.getMapImpl();
    scene.globe.show = false;
    scene.requestRender();
  });
};

/**
 * Abre la página de la implementación, crea un mapa sin capa base ni terreno
 * (sin red) y añade el plugin abierto.
 *
 * @param {Page} page Página de Playwright.
 * @param {String} impl 'ol' o 'cesium'.
 * @param {Object} pluginOptions Opciones adicionales del plugin.
 */
export const openMap = async (page, impl, pluginOptions = {}) => {
  await openPage(page, impl);
  await page.evaluate(({ options, center }) => {
    IDEE.config.baseLayer = [];
    if (IDEE.config.terrain) IDEE.config.terrain.default = [];
    window.mapjs = IDEE.map({
      container: 'mapjs', controls: [], layers: [], center, zoom: 6,
    });
    window.mp = new IDEE.plugin.Layerswitcher({
      collapsed: false, precharged: { services: [] }, ...options,
    });
    window.mapjs.addPlugin(window.mp);
  }, { options: pluginOptions, center: CENTER[impl] });
  expect(await page.evaluate(() => window.mapjs.getImplementation())).toBe(impl);
};

/**
 * Añade al mapa una capa vectorial con datos en línea ("puntos") y, salvo que se
 * indique lo contrario, una capa ráster XYZ con teselas simuladas ("teselas").
 *
 * @param {Page} page Página de Playwright.
 * @param {Object} options Opciones.
 * @param {Boolean} options.raster Añade la capa XYZ (por defecto, verdadero).
 */
export const addSampleLayers = async (page, { raster = true } = {}) => {
  await page.evaluate(({ tilesUrl, withRaster }) => {
    window.puntos = new IDEE.layer.GeoJSON({
      name: 'puntos',
      legend: 'Puntos',
      source: {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature', id: 'a', geometry: { type: 'Point', coordinates: [2.1, 41.4] }, properties: { nombre: 'A' },
          },
          {
            type: 'Feature', id: 'b', geometry: { type: 'Point', coordinates: [2.2, 41.5] }, properties: { nombre: 'B' },
          },
        ],
      },
    });
    if (!withRaster) {
      window.mapjs.addLayers(window.puntos);
      return;
    }
    window.teselas = new IDEE.layer.XYZ({
      url: `${tilesUrl}/{z}/{x}/{y}.png`,
      name: 'teselas',
      legend: 'Teselas',
      transparent: true,
    });
    window.mapjs.addLayers([window.puntos, window.teselas]);
  }, { tilesUrl: TILES_URL, withRaster: raster });
};

/**
 * Fila del panel de una capa por su nombre.
 *
 * @param {Page} page Página de Playwright.
 * @param {String} name Nombre de la capa.
 * @returns {Locator} Fila de la capa.
 */
export const layerRow = (page, name) => page.locator(`#layerswitcher-layers li[data-layer-name="${name}"]`);

/**
 * Cambia la opacidad desde el control deslizante de una capa.
 *
 * @param {Page} page Página de Playwright.
 * @param {String} name Nombre de la capa.
 * @param {Number} value Opacidad entre 0 y 1.
 */
export const setOpacitySlider = async (page, name, value) => {
  await layerRow(page, name).locator('input.layerswitcher-transparency').evaluate((input, v) => {
    const slider = input;
    slider.value = String(v);
    slider.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
};

/**
 * Extensión visible del mapa en grados o en unidades del mapa.
 *
 * @param {Page} page Página de Playwright.
 * @returns {Promise<Array<Number>>} [minx, miny, maxx, maxy].
 */
export const getBbox = (page) => page.evaluate(() => {
  const bbox = window.mapjs.getBbox();
  return [bbox.x.min, bbox.y.min, bbox.x.max, bbox.y.max];
});

/**
 * Colores, grosor y etiqueta con los que la implementación pinta un objeto
 * geográfico: en OpenLayers, la función de estilo de la capa (o del objeto); en
 * Cesium, la entidad. Los colores se normalizan con un canvas para compararlos.
 *
 * @param {Page} page Página de Playwright.
 * @param {String} impl 'ol' o 'cesium'.
 * @param {String} legend Leyenda de la capa.
 * @param {String} name Atributo "nombre" (o "name") del objeto geográfico.
 * @returns {Promise<Object|null>} { fill, stroke, width, label } o null si aún no está.
 */
export const renderedStyle = (page, impl, legend, name) => page.evaluate(
  ({ engine, layerLegend, featureName }) => {
    const layer = window.mapjs.getLayers().find((l) => l.legend === layerLegend);
    const feature = layer?.getFeatures().find((f) => f.getAttribute('nombre') === featureName
      || f.getAttribute('name') === featureName);
    if (!feature) return null;
    const context = document.createElement('canvas').getContext('2d');
    const css = (color) => {
      if (color === null || color === undefined) return null;
      context.fillStyle = '#010203';
      context.fillStyle = Array.isArray(color) ? `rgba(${color.join(',')})` : String(color);
      return context.fillStyle;
    };
    const native = feature.getImpl().getFeature();
    if (engine === 'ol') {
      const olLayer = layer.getImpl().getLayer();
      const styleFn = native.getStyleFunction() || olLayer.getStyleFunction();
      const resolution = window.mapjs.getMapImpl().getView().getResolution();
      const styles = [].concat(styleFn ? styleFn(native, resolution) : []).filter(Boolean);
      return styles.reduce((result, style) => {
        const image = style.getImage?.();
        const fill = style.getFill?.() || image?.getFill?.();
        const stroke = style.getStroke?.() || image?.getStroke?.();
        return {
          fill: result.fill ?? css(fill?.getColor?.()),
          stroke: result.stroke ?? css(stroke?.getColor?.()),
          width: result.width ?? stroke?.getWidth?.() ?? null,
          label: result.label ?? style.getText?.()?.getText?.() ?? null,
        };
      }, {
        fill: null, stroke: null, width: null, label: null,
      });
    }
    const time = Cesium.JulianDate.now();
    const value = (property) => (property && typeof property.getValue === 'function'
      ? property.getValue(time) : property);
    const color = (cesiumColor) => (cesiumColor ? css(cesiumColor.toCssColorString()) : null);
    const label = value(native.label?.text) ?? null;
    if (native.polygon && native.polyline) {
      return {
        fill: color(value(native.polygon.material?.color)),
        stroke: color(value(native.polyline.material?.color)),
        width: value(native.polyline.width) ?? null,
        label,
      };
    }
    if (native.polygon) {
      return {
        fill: color(value(native.polygon.material?.color)),
        stroke: native.polygon.outline && value(native.polygon.outline) === false
          ? null : color(value(native.polygon.outlineColor)),
        width: value(native.polygon.outlineWidth) ?? null,
        label,
      };
    }
    if (native.polyline) {
      return {
        fill: null,
        stroke: color(value(native.polyline.material?.color)),
        width: value(native.polyline.width) ?? null,
        label,
      };
    }
    if (native.point) {
      return {
        fill: color(value(native.point.color)),
        stroke: color(value(native.point.outlineColor)),
        width: value(native.point.outlineWidth) ?? null,
        label,
      };
    }
    return {
      fill: null, stroke: null, width: null, label,
    };
  },
  { engine: impl, layerLegend: legend, featureName: name },
);

/**
 * Devuelve las opciones y la seleccionada del selector de estilos abierto.
 *
 * @param {Page} page Página de Playwright.
 * @returns {Promise<Object>} { options: [{ value, label, unsupported }], selected }.
 */
export const readStyleSelector = async (page) => {
  const select = page.locator('#m-layerswitcher-style-select');
  await expect(select).toHaveCount(1);
  return select.evaluate((element) => ({
    options: Array.from(element.options).filter((option) => !option.disabled).map((option) => ({
      value: option.value,
      label: option.textContent.trim(),
      unsupported: option.dataset.unsupported || '',
    })),
    selected: element.value,
  }));
};

/**
 * Abre el selector de estilos de una capa y devuelve sus opciones y la seleccionada.
 *
 * @param {Page} page Página de Playwright.
 * @param {String|Locator} target Nombre de la capa o fila del panel.
 * @returns {Promise<Object>} { options: [{ value, label, unsupported }], selected }.
 */
export const openStyleSelector = async (page, target) => {
  const row = typeof target === 'string' ? layerRow(page, target) : target;
  const select = page.locator('#m-layerswitcher-style-select');
  // Con la página muy cargada (Cesium en Firefox) el click puede perderse: se repite
  // solo si el selector aún no está abierto, para no cerrarlo si ya apareció
  await expect(async () => {
    if ((await select.count()) === 0) {
      await row.locator('.m-layerswitcher-icons-style').click({ timeout: 5000 });
    }
    await expect(select).toHaveCount(1, { timeout: 5000 });
  }).toPass({ timeout: 30000, intervals: [500, 1000, 2000] });
  return readStyleSelector(page);
};

/**
 * Aplica el estilo elegido en el selector abierto con el botón «Cambiar».
 *
 * @param {Page} page Página de Playwright.
 */
export const applySelectedStyle = async (page) => {
  await page.locator('#m-layerswitcher-style .m-layerswitcher-style-change-button').click();
  await expect(page.locator('#m-layerswitcher-style')).toHaveCount(0);
};

/**
 * Elige un estilo en el selector abierto y lo aplica.
 *
 * @param {Page} page Página de Playwright.
 * @param {String} value Valor de la opción.
 */
export const chooseStyle = async (page, value) => {
  await page.selectOption('#m-layerswitcher-style-select', value);
  await applySelectedStyle(page);
};

/**
 * Añade una capa desde el listado de servicios precargados del diálogo de añadir
 * capas (GeoJSON, KML, GeoTIFF...: servicios de una sola capa con modal de leyenda).
 *
 * @param {Page} page Página de Playwright.
 * @param {String} service Nombre del servicio en el listado.
 * @param {String} legend Leyenda de la capa.
 * @param {Number} timeout Tiempo máximo de espera.
 */
export const addFromCatalog = async (page, service, legend, timeout) => {
  await page.locator('#layerswitcher-add-layer').click();
  await page.locator('#m-layerswitcher-addservices-list-btn').click();
  await page.locator('#m-layerswitcher-addservices-suggestions .m-layerswitcher-suggestion', { hasText: service }).click();
  await expect(page.locator('#m-layerswitcher-layer-legend')).toHaveCount(1, { timeout });
  await page.fill('#m-layerswitcher-layer-legend', legend);
  await page.locator('#m-layerswitcher-layer-button').click();
};
