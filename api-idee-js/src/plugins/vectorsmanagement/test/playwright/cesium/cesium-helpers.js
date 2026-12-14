// eslint-disable-next-line import/no-extraneous-dependencies
import { expect } from '@playwright/test';

/**
 * Utilidades de las pruebas de VectorsManagement en Cesium: mapa sin capa base ni terreno
 * (el globo se pica sobre el elipsoide), capa de formas de ejemplo y conversión de
 * coordenadas a píxeles de la página.
 */

export const PAGE = '/src/plugins/vectorsmanagement/test/playwright/cesium/'
  + 'vectorsmanagement-cesium.html';

export const WAIT = { timeout: 40000 };

/** Herramientas con implementación de plataforma: fachada e implementación registradas. */
export const PLATFORM_TOOLS = {
  selection: ['SelectionControl', 'Selectioncontrol'],
  creation: ['CreationControl', 'Creationcontrol'],
  edition: ['EditionControl', 'Editioncontrol'],
  analysis: ['AnalysisControl', 'Analysiscontrol'],
  turf: ['TurfControl', 'Turfcontrol'],
};

export const POLYGON = [
  [-3.72, 40.38], [-3.68, 40.38], [-3.68, 40.42], [-3.72, 40.42], [-3.72, 40.38],
];
export const LINE = [[-3.66, 40.38], [-3.62, 40.42]];
export const POINT = [-3.74, 40.4];

/**
 * Abre la página, crea el mapa centrado en las formas de ejemplo y añade el plugin.
 * @param {Page} page Página de Playwright.
 * @param {Object} [pluginOptions] Opciones del plugin.
 * @returns {Promise<Array<Error>>} Errores de la página.
 */
export const openCesiumMap = async (page, pluginOptions = {}) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error));
  await page.goto(PAGE, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.evaluate(({
    options, polygon, line, point,
  }) => {
    IDEE.language.setLang('es');
    IDEE.config.baseLayer = [];
    if (IDEE.config.terrain) IDEE.config.terrain.default = [];
    window.mapjs = IDEE.map({
      container: 'mapjs', controls: [], layers: [], center: [-3.69, 40.4], zoom: 12,
    });
    window.formas = new IDEE.layer.Vector({ name: 'formas', legend: 'Formas' });
    window.mapjs.addLayers(window.formas);
    window.formas.addFeatures([
      new IDEE.Feature('poligono', { type: 'Feature', geometry: { type: 'Polygon', coordinates: [polygon] }, properties: { nombre: 'Polígono' } }),
      new IDEE.Feature('linea', { type: 'Feature', geometry: { type: 'LineString', coordinates: line }, properties: { nombre: 'Línea' } }),
      new IDEE.Feature('punto', { type: 'Feature', geometry: { type: 'Point', coordinates: point }, properties: { nombre: 'Punto' } }),
    ]);
    window.mp = new IDEE.plugin.VectorsManagement({ collapsed: false, ...options });
    window.mapjs.addPlugin(window.mp);
  }, {
    options: pluginOptions, polygon: POLYGON, line: LINE, point: POINT,
  });
  expect(await page.evaluate(() => window.mapjs.getImplementation())).toBe('cesium');
  await expect(page.locator('#m-vectorsmanagement-layer-selector')).toBeVisible(WAIT);
  await expect.poll(() => page.evaluate(() => window.formas.getFeatures().length), WAIT).toBe(3);
  return errors;
};

/**
 * Píxel de la página de una coordenada [lon, lat] sobre el elipsoide.
 * @param {Page} page Página de Playwright.
 * @param {Array<Number>} coordinate Coordenada.
 * @returns {Promise<Array<Number>>} [x, y] de la página.
 */
export const pixelOf = (page, coordinate) => page.evaluate(([lon, lat]) => {
  const viewer = window.mapjs.getMapImpl();
  const pixel = Cesium.SceneTransforms.worldToWindowCoordinates(
    viewer.scene,
    Cesium.Cartesian3.fromDegrees(lon, lat, 0),
  );
  const rect = viewer.canvas.getBoundingClientRect();
  return [rect.left + pixel.x, rect.top + pixel.y];
}, coordinate);

/** Espera a que el visor haya pintado unos fotogramas (el pick necesita la escena dibujada). */
export const settle = (page) => page.evaluate(() => new Promise((resolve) => {
  const { scene } = window.mapjs.getMapImpl();
  let frames = 0;
  const remove = scene.postRender.addEventListener(() => {
    frames += 1;
    if (frames > 3) {
      remove();
      resolve();
    } else {
      scene.requestRender();
    }
  });
  scene.requestRender();
}));

/** Elige la capa de formas en el selector del plugin. */
export const chooseFormas = async (page) => {
  await page.locator('#m-vectorsmanagement-layer-selector').click();
  await page.locator('#m-vectorsmanagement-layer-selector-options span', { hasText: 'Formas' }).click();
};

/** Hace clic en una coordenada del globo. */
export const clickAt = async (page, coordinate, options) => {
  const [x, y] = await pixelOf(page, coordinate);
  await page.mouse.click(x, y, options);
};

/**
 * Esquina del recuadro de un objeto de la capa de formas, en el orden de los tiradores
 * (ol.geom.Polygon.fromExtent): [minX, minY], [minX, maxY], [maxX, maxY] y [maxX, minY].
 * @param {Page} page Página de Playwright.
 * @param {String} id Identificador del objeto.
 * @param {Number} index Esquina.
 * @returns {Promise<Array<Number>>} Coordenada [lon, lat].
 */
export const cornerOf = (page, id, index) => page.evaluate(([featureId, corner]) => {
  const flat = (c) => (typeof c[0] === 'number' ? [c] : c.flatMap(flat));
  const points = flat(window.formas.getFeatureById(featureId).getGeometry().coordinates);
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const [minX, minY] = [Math.min(...xs), Math.min(...ys)];
  const [maxX, maxY] = [Math.max(...xs), Math.max(...ys)];
  return [[minX, minY], [minX, maxY], [maxX, maxY], [maxX, minY]][corner];
}, [id, index]);

/**
 * Vista previa de un polígono que se edita: si sus entidades se ven y cuántas copias suyas
 * hay en el boceto de las interacciones.
 * @param {Page} page Página de Playwright.
 * @param {String} id Identificador del objeto.
 * @returns {Promise<{shown: Boolean, copies: Number}>} Estado.
 */
export const previewOf = (page, id) => page.evaluate((featureId) => {
  const viewer = window.mapjs.getMapImpl();
  const shown = window.formas.getFeatureById(featureId).getImpl().getParts()
    .some((entity) => entity.show);
  let copies = 0;
  for (let i = 0; i < viewer.dataSources.length; i += 1) {
    const source = viewer.dataSources.get(i);
    if (source.name === 'vectorsmanagement-interaction') {
      copies += source.entities.values.filter((entity) => entity.polygon).length;
    }
  }
  return { shown, copies };
}, id);
