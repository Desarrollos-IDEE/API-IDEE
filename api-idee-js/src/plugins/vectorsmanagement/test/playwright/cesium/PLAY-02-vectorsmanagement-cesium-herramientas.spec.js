// eslint-disable-next-line import/no-extraneous-dependencies
import { test, expect } from '@playwright/test';
import {
  LINE,
  POLYGON,
  WAIT,
  chooseFormas,
  clickAt,
  cornerOf,
  openCesiumMap,
  pixelOf,
  previewOf,
  settle,
} from './cesium-helpers';

const { measurements } = require('../../../../../geoprocesses');

/**
 * Herramientas de VectorsManagement en Cesium: selección, dibujo, edición, análisis y
 * conversión GeoJSON de Turf sobre una capa de formas de ejemplo.
 */

test.describe.configure({ timeout: 120000 });

const selectedIds = (page) => page.evaluate(() => window.mp.controls[0].getSelectedFeatures()
  .map((feature) => feature.getId()));

const geometryOf = (page, id) => page.evaluate((featureId) => (
  window.formas.getFeatureById(featureId).getGeometry()
), id);

test('Selección con clic y Ctrl para añadir objetos', async ({ page }) => {
  const errors = await openCesiumMap(page);
  await chooseFormas(page);
  await page.locator('#m-vectorsmanagement-selection').click();
  await settle(page);
  await page.evaluate(() => {
    window.selectedEvents = [];
    window.formas.on(IDEE.evt.SELECT_FEATURES, (features) => {
      window.selectedEvents.push(features.length);
    });
  });

  await clickAt(page, [-3.7, 40.4]);
  await expect.poll(() => selectedIds(page), WAIT).toEqual(['poligono']);
  for (let i = 0; i < 4; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    await clickAt(page, [-3.7, 40.4]);
  }
  await expect.poll(() => page.evaluate(() => window.selectedEvents), WAIT)
    .toEqual([1, 1, 1, 1, 1]);
  expect(await selectedIds(page)).toEqual(['poligono']);

  await page.keyboard.down('Control');
  await clickAt(page, [-3.74, 40.4]);
  await page.keyboard.up('Control');
  await expect.poll(() => selectedIds(page), WAIT).toEqual(['poligono', 'punto']);
  expect(errors).toEqual([]);
});

test('Dibujo de un polígono con clics y doble clic, con la altura del globo', async ({ page }) => {
  const errors = await openCesiumMap(page);
  await chooseFormas(page);
  await page.locator('#m-vectorsmanagement-creation').click();
  await page.locator('#polygondrawing').click();
  await settle(page);

  await clickAt(page, [-3.7, 40.43]);
  await clickAt(page, [-3.66, 40.43]);
  await clickAt(page, [-3.66, 40.45]);
  const [x, y] = await pixelOf(page, [-3.7, 40.45]);
  await page.mouse.dblclick(x, y);

  await expect.poll(() => page.evaluate(() => window.formas.getFeatures().length), WAIT).toBe(4);
  const drawn = await page.evaluate(() => {
    const feature = window.formas.getFeatures()[3];
    return {
      geometry: feature.getGeometry(),
      selected: window.mp.controls[0].getSelectedFeatures().includes(feature),
    };
  });
  expect(drawn.geometry.type).toBe('Polygon');
  expect(drawn.geometry.coordinates[0].length).toBeGreaterThanOrEqual(5);
  drawn.geometry.coordinates[0].forEach((coordinate) => expect(coordinate).toHaveLength(3));
  expect(drawn.selected).toBe(true);
  expect(errors).toEqual([]);
});

test('Edición: mover un vértice, abrir un agujero y desplazar el polígono', async ({ page }) => {
  const errors = await openCesiumMap(page);
  await chooseFormas(page);
  await page.locator('#m-vectorsmanagement-edition').click();
  await page.locator('#edit').click();
  await settle(page);

  await clickAt(page, [-3.7, 40.4]);
  await settle(page);
  const [vx, vy] = await pixelOf(page, POLYGON[0]);
  await page.mouse.move(vx, vy);
  await page.mouse.down();
  await page.mouse.move(vx - 25, vy + 25, { steps: 5 });
  expect(await previewOf(page, 'poligono')).toEqual({ shown: false, copies: 1 });
  await page.mouse.up();
  await expect.poll(async () => (await geometryOf(page, 'poligono')).coordinates[0][0][0], WAIT)
    .toBeLessThan(POLYGON[0][0]);

  await page.locator('#edit').click();
  await page.locator('#holedrawing').click();
  await settle(page);
  await clickAt(page, [-3.71, 40.39]);
  await clickAt(page, [-3.69, 40.39]);
  await clickAt(page, [-3.69, 40.41]);
  const [hx, hy] = await pixelOf(page, [-3.71, 40.41]);
  await page.mouse.dblclick(hx, hy);
  await expect.poll(async () => (await geometryOf(page, 'poligono')).coordinates.length, WAIT)
    .toBe(2);

  await page.locator('#holedrawing').click();
  await page.evaluate(() => window.mp.controls[0].getFeatureSelection()
    .select([window.formas.getFeatureById('poligono')]));
  await page.locator('#movedrawing').click();
  await settle(page);
  const before = await geometryOf(page, 'poligono');
  const [mx, my] = await pixelOf(page, [-3.715, 40.415]);
  await page.mouse.move(mx, my);
  await page.mouse.down();
  await page.mouse.move(mx + 40, my, { steps: 5 });
  expect(await previewOf(page, 'poligono')).toEqual({ shown: false, copies: 1 });
  expect(await geometryOf(page, 'poligono')).toEqual(before);
  await page.mouse.up();
  await expect.poll(async () => (await geometryOf(page, 'poligono')).coordinates[0][1][0], WAIT)
    .toBeGreaterThan(before.coordinates[0][1][0]);
  await expect.poll(() => previewOf(page, 'poligono'), WAIT).toEqual({ shown: true, copies: 0 });
  expect(errors).toEqual([]);
});

test('Análisis: medidas, área de influencia, proyección y perfil', async ({ page }) => {
  await page.route('https://api-processes.idee.es/processes/elevationProfile/execution', (route) => route.fulfill({
    status: 200,
    headers: { 'access-control-allow-origin': '*' },
    contentType: 'application/json',
    body: JSON.stringify({
      values: [[-407434, 4925280, 650], [-405000, 4926500, 700], [-403000, 4928000, 680]],
    }),
  }));
  const errors = await openCesiumMap(page);
  const result = await page.evaluate(async () => {
    const analysis = window.mp.controls[0].analysisControl;
    const feature = (id) => window.formas.getFeatureById(id);
    const buffer = analysis.createFeatureBuffer(feature('punto'), 100, 'formas');
    const profile = await analysis.calculateProfile(feature('linea'));
    analysis.showProfile(profile, 'profile,elevationGain');
    return {
      length: analysis.getFeatureLength(feature('linea')),
      area: analysis.getFeatureArea(feature('poligono')),
      areaGeoJSON: analysis.getAreaGeoJSON([feature('poligono')])[0].properties.area.m2,
      buffer: buffer.getGeometry().type,
      parent: buffer.getAttribute('parentID'),
      units: analysis.getImpl().getProjectionInfo('EPSG:4979').units,
      profile: profile.map((point) => point.length),
      length3D: analysis.get3DLength(profile) > 0,
    };
  });
  const [a, b] = LINE;
  expect(result.length).toBeCloseTo(measurements.calculateDistance(a[1], a[0], b[1], b[0]), 3);
  const area = measurements.calculateArea({ type: 'Polygon', coordinates: [POLYGON] });
  expect(result.area).toBeCloseTo(area, 3);
  expect(result.areaGeoJSON).toBeCloseTo(area, 3);
  expect(result).toMatchObject({
    buffer: 'Polygon', parent: 'formas', units: 'd', profile: [3, 3, 3], length3D: true,
  });
  await expect(page.locator('.ol-profil')).toBeVisible(WAIT);
  await page.evaluate(() => window.mp.controls[0].analysisControl.closeProfile());
  await expect(page.locator('.ol-profil')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('Turf: un MultiPolygon de GeoJSON es un solo objeto y vuelve a GeoJSON igual', async ({ page }) => {
  const errors = await openCesiumMap(page);
  const result = await page.evaluate((polygon) => {
    const impl = window.mp.controls[0].turfControl.getImpl();
    const shifted = polygon.map(([x, y]) => [x + 0.1, y]);
    const [feature] = impl.fromGeoJSON({
      type: 'Feature',
      geometry: { type: 'MultiPolygon', coordinates: [[polygon], [shifted]] },
      properties: { nombre: 'Dos partes' },
    });
    const geojson = impl.toGeoJSON([feature]).features[0];
    return {
      type: feature.getGeometry().type,
      parts: feature.getImpl().getParts().length,
      back: geojson.geometry.type,
      backParts: geojson.geometry.coordinates.length,
      nombre: geojson.properties.nombre,
    };
  }, POLYGON);
  expect(result).toEqual({
    type: 'MultiPolygon', parts: 2, back: 'MultiPolygon', backParts: 2, nombre: 'Dos partes',
  });
  expect(errors).toEqual([]);
});

const featureCount = (page) => page.evaluate(() => window.formas.getFeatures().length);

const lastFeature = (page) => page.evaluate(() => {
  const features = window.formas.getFeatures();
  const feature = features[features.length - 1];
  return {
    geometry: feature.getGeometry(),
    label: feature.getStyle()?.get('point.label.text'),
  };
});

/** Arrastra el ratón entre dos coordenadas del globo. */
const dragBetween = async (page, from, to) => {
  const [fx, fy] = await pixelOf(page, from);
  const [tx, ty] = await pixelOf(page, to);
  await page.mouse.move(fx, fy);
  await page.mouse.down();
  await page.mouse.move(tx, ty, { steps: 6 });
  await page.mouse.up();
};

test('Selección: realce, clic sobre una parte de un multipolígono y limpieza al cambiar de capa', async ({ page }) => {
  const errors = await openCesiumMap(page);
  await page.evaluate((polygon) => {
    const second = polygon.map(([x, y]) => [x, y + 0.06]);
    const third = polygon.map(([x, y]) => [x + 0.06, y + 0.06]);
    window.formas.addFeatures([new IDEE.Feature('multi', {
      type: 'Feature',
      geometry: { type: 'MultiPolygon', coordinates: [[second], [third]] },
      properties: { nombre: 'Multipolígono' },
    })]);
  }, POLYGON);
  await expect.poll(() => featureCount(page), WAIT).toBe(4);
  await chooseFormas(page);
  await page.locator('#m-vectorsmanagement-selection').click();
  await settle(page);

  await clickAt(page, [-3.64, 40.46]);
  await expect.poll(() => selectedIds(page), WAIT).toEqual(['multi']);
  await expect.poll(() => page.evaluate(() => window.mapjs.getLayers()
    .find((layer) => layer.name === 'selectLayer')?.getFeatures().length || 0), WAIT).toBe(1);

  await chooseFormas(page);
  await expect.poll(() => selectedIds(page), WAIT).toEqual([]);
  await expect(page.locator('#m-vectorsmanagement-selection')).not.toHaveClass(/activated/);
  expect(errors).toEqual([]);
});

test('Creación: punto por coordenadas, texto y ajuste a un vértice existente', async ({ page }) => {
  const errors = await openCesiumMap(page);
  await chooseFormas(page);
  await page.locator('#m-vectorsmanagement-creation').click();

  await page.locator('#pointlocateddrawing').click();
  await page.locator('#m-point-coordinates-srs').selectOption('EPSG:4326');
  await page.locator('#LON').fill('-3.65');
  await page.locator('#LAT').fill('40.36');
  await page.locator('#m-vectormanagement-coordinates-draw').click();
  await expect.poll(() => featureCount(page), WAIT).toBe(4);
  const located = (await lastFeature(page)).geometry;
  expect(located.type).toBe('Point');
  expect(located.coordinates[0]).toBeCloseTo(-3.65, 6);
  expect(located.coordinates[1]).toBeCloseTo(40.36, 6);
  expect(located.coordinates).toHaveLength(3);

  await page.locator('#textdrawing').click();
  await page.locator('#textContent').fill('Hola 3D');
  await settle(page);
  await clickAt(page, [-3.65, 40.44]);
  await expect.poll(() => featureCount(page), WAIT).toBe(5);
  expect((await lastFeature(page)).label).toBe('Hola 3D');

  await page.locator('#pointdrawing').click();
  await settle(page);
  const [vx, vy] = await pixelOf(page, POLYGON[2]);
  await page.mouse.move(vx + 4, vy + 3);
  await page.mouse.click(vx + 4, vy + 3);
  await expect.poll(() => featureCount(page), WAIT).toBe(6);
  const snapped = (await lastFeature(page)).geometry.coordinates;
  expect(snapped[0]).toBeCloseTo(POLYGON[2][0], 9);
  expect(snapped[1]).toBeCloseTo(POLYGON[2][1], 9);
  expect(errors).toEqual([]);
});

test('Edición: insertar y borrar vértices, girar, escalar, atributos y borrar la selección', async ({ page }) => {
  const errors = await openCesiumMap(page);
  await chooseFormas(page);
  await page.locator('#m-vectorsmanagement-edition').click();
  await page.locator('#edit').click();
  await settle(page);
  await clickAt(page, [-3.7, 40.4]);
  await settle(page);
  const ring = async () => (await geometryOf(page, 'poligono')).coordinates[0];

  await dragBetween(page, [-3.7, 40.38], [-3.7, 40.37]);
  await expect.poll(async () => (await ring()).length, WAIT).toBe(6);
  await settle(page);
  const [dx, dy] = await pixelOf(page, POLYGON[1]);
  await page.keyboard.down('Alt');
  await page.mouse.click(dx, dy);
  await page.keyboard.up('Alt');
  await expect.poll(async () => (await ring()).length, WAIT).toBe(5);
  await page.locator('#edit').click();

  const selectPolygon = () => page.evaluate(() => window.mp.controls[0].getFeatureSelection()
    .select([window.formas.getFeatureById('poligono')]));
  await selectPolygon();
  await page.locator('#rotatedrawing').click();
  await settle(page);
  const beforeRotate = JSON.stringify(await ring());
  const rotateHandle = await cornerOf(page, 'poligono', 3);
  await dragBetween(page, rotateHandle, [rotateHandle[0] + 0.005, rotateHandle[1] + 0.03]);
  await expect.poll(async () => JSON.stringify(await ring()), WAIT).not.toBe(beforeRotate);
  await page.locator('#rotatedrawing').click();

  await selectPolygon();
  await page.locator('#scaledrawing').click();
  await settle(page);
  const minX = async () => Math.min(...(await ring()).map(([x]) => x));
  const beforeScale = await minX();
  const scaleHandle = await cornerOf(page, 'poligono', 0);
  await dragBetween(page, scaleHandle, [scaleHandle[0] - 0.02, scaleHandle[1] - 0.01]);
  await expect.poll(() => minX(), WAIT).toBeLessThan(beforeScale);
  await page.locator('#scaledrawing').click();

  await selectPolygon();
  await page.locator('#editattribute').click();
  await expect(page.locator('#m-vectorsmanagement-attribute-table-container')).toBeVisible(WAIT);
  await expect(page.locator('#attribute-table input[name="nombre"]').first()).toHaveValue('Polígono');
  await page.locator('.m-dialog.info .m-modal .m-button button').click();
  await expect(page.locator('#editattribute')).not.toHaveClass(/activated/);

  await selectPolygon();
  await page.locator('#cleanAll').click();
  await page.locator('#m-vectorsmanagement-clean-confirm').click();
  await expect.poll(() => page.evaluate(() => window.formas.getFeatures()
    .map((feature) => feature.getId())), WAIT).toEqual(['linea', 'punto']);
  expect(errors).toEqual([]);
});

test('Turf: buffer y unión en 3D crean capas de resultados, la unión como un solo MultiPolygon', async ({ page }) => {
  const errors = await openCesiumMap(page);
  const zonas = await page.evaluate((polygon) => {
    const shifted = polygon.map(([x, y]) => [x + 0.1, y]);
    window.zonas = new IDEE.layer.Vector({ name: 'zonas', legend: 'Zonas' });
    window.mapjs.addLayers(window.zonas);
    window.zonas.addFeatures([
      new IDEE.Feature('z1', { type: 'Feature', geometry: { type: 'Polygon', coordinates: [polygon] }, properties: { zona: 1 } }),
      new IDEE.Feature('z2', { type: 'Feature', geometry: { type: 'Polygon', coordinates: [shifted] }, properties: { zona: 2 } }),
    ]);
    return window.zonas.idLayer;
  }, POLYGON);
  await expect.poll(() => page.evaluate(() => window.zonas.getFeatures().length), WAIT).toBe(2);

  const run = (id, config) => page.evaluate(({ opId, opConfig }) => {
    const result = window.mp.controls[0].turfControl.runLayerOperation(opId, opConfig);
    window.turfResult = result;
    return {
      error: result.error ? (result.error.key || result.error.message) : null,
      count: result.count,
    };
  }, { opId: id, opConfig: config });
  const resultGeometries = () => page.evaluate(() => window.turfResult.layer.getFeatures()
    .map((feature) => ({
      type: feature.getGeometry().type,
      parts: feature.getImpl().getParts().length,
    })));
  const input = [{ layerId: zonas, scope: 'all' }];

  expect(await run('buffer', { inputs: { input }, params: { radius: 50 } }))
    .toEqual({ error: null, count: 2 });
  await expect.poll(resultGeometries, WAIT).toEqual([
    { type: 'Polygon', parts: 1 }, { type: 'Polygon', parts: 1 },
  ]);

  expect(await run('union', { inputs: { input } })).toEqual({ error: null, count: 1 });
  await expect.poll(resultGeometries, WAIT).toEqual([{ type: 'MultiPolygon', parts: 2 }]);
  expect(errors).toEqual([]);
});

const colorsOf = (page) => page.evaluate(() => {
  const time = Cesium.JulianDate.now();
  const hex = (color) => color?.toCssHexString().slice(0, 7);
  const entity = (id) => window.formas.getFeatureById(id).getImpl().getFeature();
  const polygon = entity('poligono');
  const line = entity('linea').polyline.material.getValue(time);
  const point = entity('punto').point;
  return {
    poligono: [
      hex(polygon.polygon.material.getValue(time).color),
      hex(polygon.polyline
        ? polygon.polyline.material.getValue(time).color
        : polygon.polygon.outlineColor.getValue(time)),
    ],
    linea: [hex(line.color), hex(line.outlineColor), entity('linea').polyline.width.getValue(time)],
    punto: [hex(point.color.getValue(time)), hex(point.outlineColor.getValue(time))],
  };
});

const applyStyle = async (page, fill, stroke) => {
  if (await page.locator('#options-content.closed').count() > 0) {
    await page.locator('#options').click();
  }
  await page.locator('#colorSelectorFill').fill(fill);
  await page.locator('#colorSelector').fill(stroke);
  await page.locator('#thicknessSelector').fill('3');
  await page.locator('#set-style-btn').click();
};

const reopenStyle = async (page) => {
  await page.locator('#m-vectorsmanagement-style').click();
  await page.locator('#m-vectorsmanagement-style').click();
};

test('Estilo: el de la capa y el de un objeto se aplican y se muestran como en 2D', async ({ page }) => {
  const warnings = [];
  page.on('console', (message) => {
    if (message.type() === 'warning') warnings.push(message.text());
  });
  const errors = await openCesiumMap(page);
  await chooseFormas(page);
  await page.locator('#m-vectorsmanagement-style').click();
  await expect(page.locator('#colorSelectorFill')).toHaveValue('#f78c4d');
  await expect(page.locator('#colorSelector')).toHaveValue('#ff5e00');

  await applyStyle(page, '#ff0000', '#00ff00');
  await expect.poll(() => colorsOf(page), WAIT).toEqual({
    poligono: ['#ff0000', '#00ff00'],
    linea: ['#ff0000', '#00ff00', 3],
    punto: ['#ff0000', '#00ff00'],
  });

  await page.locator('#m-vectorsmanagement-selection').click();
  await settle(page);
  await clickAt(page, [-3.7, 40.4]);
  await expect.poll(() => selectedIds(page), WAIT).toEqual(['poligono']);
  await expect(page.locator('#colorSelectorFill')).toHaveValue('#ff0000');
  await applyStyle(page, '#0000ff', '#ffff00');
  await expect.poll(() => colorsOf(page), WAIT).toEqual({
    poligono: ['#0000ff', '#ffff00'],
    linea: ['#ff0000', '#00ff00', 3],
    punto: ['#ff0000', '#00ff00'],
  });

  await page.locator('#m-vectorsmanagement-selection').click();
  await reopenStyle(page);
  await expect(page.locator('#colorSelectorFill')).toHaveValue('#ff0000');
  await applyStyle(page, '#ff00ff', '#00ffff');
  await expect.poll(() => colorsOf(page), WAIT).toEqual({
    poligono: ['#0000ff', '#ffff00'],
    linea: ['#ff00ff', '#00ffff', 3],
    punto: ['#ff00ff', '#00ffff'],
  });

  await page.locator('#m-vectorsmanagement-selection').click();
  await settle(page);
  await clickAt(page, [-3.7, 40.4]);
  await expect.poll(() => selectedIds(page), WAIT).toEqual(['poligono']);
  await expect(page.locator('#colorSelectorFill')).toHaveValue('#0000ff');
  expect(await page.evaluate(() => window.formas.getFeatureById('poligono').getStyle()
    .getOptions().polygon.fill.color)).toBe('#0000ff');
  expect(warnings.filter((text) => /IDEE\.style\.Point/.test(text))).toEqual([]);
  expect(errors).toEqual([]);
});
