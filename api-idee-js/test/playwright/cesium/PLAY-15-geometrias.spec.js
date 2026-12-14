import { test, expect } from '@playwright/test';
import { measurements } from '../../../src/geoprocesses';

/*
 * Geometrías de Cesium: polígonos con agujeros, objetos multiparte (una entidad por
 * parte y un solo objeto geográfico), altas asíncronas de la capa vectorial y área
 * esférica de geoprocesses.
 */
const PAGE = '/test/playwright/cesium/basic-cesium.html';
const WAIT = { timeout: 25000 };

const OUTER = [[-3.8, 40.3], [-3.6, 40.3], [-3.6, 40.5], [-3.8, 40.5], [-3.8, 40.3]];
const HOLE = [[-3.75, 40.35], [-3.65, 40.35], [-3.65, 40.45], [-3.75, 40.45], [-3.75, 40.35]];
const SECOND = [[-3.4, 40.3], [-3.3, 40.3], [-3.3, 40.4], [-3.4, 40.4], [-3.4, 40.3]];
const THIRD = [[-3.2, 40.3], [-3.1, 40.3], [-3.1, 40.4], [-3.2, 40.4], [-3.2, 40.3]];

/** Crea una capa vectorial con un objeto de la geometría indicada. */
const addLayerWith = (page, geometry) => page.evaluate((geom) => {
  window.layer = new IDEE.layer.Vector({ name: 'geometrias', legend: 'Geometrías' });
  window.map.addLayers(window.layer);
  window.feature = new IDEE.Feature('f1', { type: 'Feature', geometry: geom, properties: { nombre: 'uno' } });
  window.layer.addFeatures([window.feature]);
}, geometry);

/** Número de entidades de la capa en el visor. */
const entityCount = (page) => page.evaluate(() => window.layer.getImpl().getLayer().entities.values.length);

/** Elimina la Z de una geometría GeoJSON para compararla con los datos de origen. */
const flat = (page) => page.evaluate(() => {
  const strip = (value) => (typeof value[0] === 'number' ? value.slice(0, 2).map((n) => Number(n.toFixed(6))) : value.map(strip));
  const { geometry } = window.feature.getGeoJSON();
  return { type: geometry.type, coordinates: strip(geometry.coordinates) };
});

test('Área esférica de geoprocesses igual que ol/sphere', () => {
  const square = { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]] };
  expect(measurements.calculateArea(square)).toBeCloseTo(12363718145.18, 1);
  const withHole = {
    type: 'Polygon',
    coordinates: [square.coordinates[0], [[0.25, 0.25], [0.75, 0.25], [0.75, 0.75], [0.25, 0.75], [0.25, 0.25]]],
  };
  expect(measurements.calculateArea(withHole)).toBeLessThan(measurements.calculateArea(square));
  expect(measurements.calculateArea({ type: 'MultiPolygon', coordinates: [square.coordinates, square.coordinates] }))
    .toBeCloseTo(2 * 12363718145.18, 1);
  expect(measurements.calculateArea({ type: 'LineString', coordinates: [[0, 0], [1, 1]] })).toBe(0);
});

test.describe.configure({ timeout: 90000 });

test.describe('Geometrías en Cesium', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(PAGE);
    await page.evaluate(() => {
      IDEE.config.baseLayer = [];
      IDEE.config.terrain.default = [];
      window.map = IDEE.map({
        container: 'map', controls: [], layers: [], center: [-3.7, 40.4], zoom: 9,
      });
    });
  });

  test('Un polígono con agujero conserva sus dos anillos', async ({ page }) => {
    await addLayerWith(page, { type: 'Polygon', coordinates: [OUTER, HOLE] });
    await expect.poll(() => page.evaluate(() => window.layer.getFeatures().length), WAIT).toBe(1);
    expect(await flat(page)).toEqual({ type: 'Polygon', coordinates: [OUTER, HOLE] });

    await page.evaluate((rings) => window.feature.setGeometry({ type: 'Polygon', coordinates: rings }), [OUTER]);
    expect(await flat(page)).toEqual({ type: 'Polygon', coordinates: [OUTER] });
    await page.evaluate((rings) => window.feature.setGeometry({ type: 'Polygon', coordinates: rings }), [OUTER, HOLE]);
    expect(await flat(page)).toEqual({ type: 'Polygon', coordinates: [OUTER, HOLE] });
  });

  test('Un MultiPolygon es un solo objeto con una entidad por parte', async ({ page }) => {
    await addLayerWith(page, { type: 'MultiPolygon', coordinates: [[OUTER, HOLE], [SECOND]] });
    await expect.poll(() => page.evaluate(() => window.layer.getFeatures().length), WAIT).toBe(1);
    await expect.poll(() => entityCount(page), WAIT).toBe(2);
    expect(await flat(page)).toEqual({ type: 'MultiPolygon', coordinates: [[OUTER, HOLE], [SECOND]] });
    expect(await page.evaluate(() => ({
      parts: window.feature.getImpl().getParts().length,
      type: window.feature.getImpl().getMultiType(),
      extent: window.layer.getFeaturesExtent().map((n) => Number(n.toFixed(4))),
    }))).toEqual({ parts: 2, type: 'MultiPolygon', extent: [-3.8, 40.3, -3.3, 40.5] });
  });

  test('setGeometry añade y quita partes y el estilo llega a todas', async ({ page }) => {
    await addLayerWith(page, { type: 'MultiPolygon', coordinates: [[OUTER]] });
    await expect.poll(() => page.evaluate(() => window.layer.getFeatures().length), WAIT).toBe(1);
    await page.evaluate((polygons) => window.feature.setGeometry({ type: 'MultiPolygon', coordinates: polygons }), [[OUTER], [SECOND], [THIRD]]);
    expect(await entityCount(page)).toBe(3);
    expect(await flat(page)).toEqual({ type: 'MultiPolygon', coordinates: [[OUTER], [SECOND], [THIRD]] });

    await page.evaluate(() => window.layer.setStyle(new IDEE.style.Polygon({ fill: { color: '#ff0000', opacity: 1 } })));
    await expect.poll(() => page.evaluate(() => window.feature.getImpl().getParts()
      .map((part) => part.polygon.material.color.getValue().toCssHexString())), WAIT)
      .toEqual(['#ff0000', '#ff0000', '#ff0000']);

    await page.evaluate((polygons) => window.feature.setGeometry({ type: 'MultiPolygon', coordinates: polygons }), [[SECOND]]);
    expect(await entityCount(page)).toBe(1);
    expect(await flat(page)).toEqual({ type: 'MultiPolygon', coordinates: [[SECOND]] });
  });

  test('MultiPoint y MultiLineString se leen y escriben como un solo objeto', async ({ page }) => {
    await addLayerWith(page, { type: 'MultiLineString', coordinates: [OUTER.slice(0, 3), SECOND.slice(0, 3)] });
    await expect.poll(() => page.evaluate(() => window.layer.getFeatures().length), WAIT).toBe(1);
    expect(await flat(page)).toEqual({ type: 'MultiLineString', coordinates: [OUTER.slice(0, 3), SECOND.slice(0, 3)] });

    await page.evaluate(() => {
      window.feature = new IDEE.Feature('f2', { type: 'Feature', geometry: { type: 'MultiPoint', coordinates: [[-3.7, 40.4], [-3.6, 40.5]] }, properties: {} });
      window.layer.addFeatures([window.feature]);
    });
    await expect.poll(() => page.evaluate(() => window.layer.getFeatures().length), WAIT).toBe(2);
    expect(await flat(page)).toEqual({ type: 'MultiPoint', coordinates: [[-3.7, 40.4], [-3.6, 40.5]] });
  });

  test('containsFeature ve las altas pendientes y removeFeatures las cancela', async ({ page }) => {
    await addLayerWith(page, { type: 'Point', coordinates: [-3.7, 40.4] });
    await expect.poll(() => page.evaluate(() => window.layer.getFeatures().length), WAIT).toBe(1);
    const sync = await page.evaluate(() => {
      const feature = new IDEE.Feature('f2', { type: 'Feature', geometry: { type: 'Point', coordinates: [-3.6, 40.5] }, properties: {} });
      window.pending = feature;
      window.layer.addFeatures([feature]);
      const contained = window.layer.getImpl().containsFeature(feature);
      window.layer.removeFeatures([feature]);
      return { contained, afterRemove: window.layer.getImpl().containsFeature(feature) };
    });
    expect(sync).toEqual({ contained: true, afterRemove: false });
    await page.waitForTimeout(1000);
    expect(await page.evaluate(() => window.layer.getFeatures().includes(window.pending))).toBe(false);
    expect(await entityCount(page)).toBe(1);
  });
});
