// eslint-disable-next-line import/no-extraneous-dependencies
import { test, expect } from '@playwright/test';

const { measurements } = require('../../../../../geoprocesses');

const ELEVATION_URLS = [
  'https://api-processes.idee.es/processes/getElevation/execution',
  'https://api-processes.idee.es/processes/elevationProfile/execution',
];

const EARTH_RADIUS_3857 = 6378137;

/** Coordenada EPSG:3857 en grados [lon, lat]. */
const toLonLat = ([x, y]) => [
  (x / EARTH_RADIUS_3857) * (180 / Math.PI),
  ((2 * Math.atan(Math.exp(y / EARTH_RADIUS_3857))) - (Math.PI / 2)) * (180 / Math.PI),
];

/** Longitud elipsoidal de un segmento EPSG:3857. */
const segmentLength = (a, b) => {
  const [lonA, latA] = toLonLat(a);
  const [lonB, latB] = toLonLat(b);
  return measurements.calculateDistance(latA, lonA, latB, lonB);
};

test('Test Plugin VectorsManagement', async ({ page }) => {
  await page.goto('/src/plugins/vectorsmanagement/test/playwright/ol/vectorsmanagement-ol.html', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    window.mapjs = IDEE.map({
      container: 'mapjs',
    });
    window.mp = new IDEE.plugin.VectorsManagement();
    window.mapjs.addPlugin(window.mp);
  });

  const nPlugins = await page.evaluate(() => window.mapjs.getPlugins(window.mp.name).length);
  expect(nPlugins).toBe(1);
});

test('El perfil de punto, montado en document.body, usa los tokens de diseño', async ({ page }) => {
  await page.goto('/src/plugins/vectorsmanagement/test/playwright/ol/vectorsmanagement-ol.html', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    IDEE.config.token.perfil = {
      typography: { fontFamily: '"Courier New", monospace', fontSize: { body_m: '20px' } },
      shape: { borderRadius: '8px' },
    };
    IDEE.config.activeTOKEN = 'perfil';
    window.mapjs = IDEE.map({ container: 'mapjs' });
    window.mp = new IDEE.plugin.VectorsManagement();
    window.mapjs.addPlugin(window.mp);
    // Estructura de templates/pointprofile.html, que analysiscontrol.js añade a document.body
    const profile = document.createElement('div');
    profile.id = 'vectorsmanagement-point-profile-container';
    profile.innerHTML = '<p class="popup-title">Perfil</p><div><p id="profile-text">Altitud</p></div>';
    document.body.appendChild(profile);
  });

  const styles = await page.evaluate(() => {
    const css = (selector) => window.getComputedStyle(document.querySelector(selector));
    return {
      outside: !document.querySelector('.m-api-idee-container #vectorsmanagement-point-profile-container'),
      family: css('#profile-text').fontFamily,
      size: css('#profile-text').fontSize,
      radius: css('#vectorsmanagement-point-profile-container .popup-title').borderTopLeftRadius,
    };
  });
  expect(styles.outside).toBe(true);
  expect(styles.family).toContain('Courier New');
  // body_s = body_m * 0.875
  expect(styles.size).toBe('17.5px');
  expect(styles.radius).toBe('8px');
});

test('Iconos compartidos del núcleo (perfil y selección) con el estilo del plugin y perfil con los textos comunes', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error));
  await page.goto('/src/plugins/vectorsmanagement/test/playwright/ol/vectorsmanagement-ol.html', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    window.mapjs = IDEE.map({ container: 'mapjs' });
    const layer = new IDEE.layer.Vector({ name: 'lineas' });
    window.mapjs.addLayers(layer);
    layer.addFeatures([new IDEE.Feature('l', {
      type: 'Feature',
      geometry: { type: 'LineString', coordinates: [[-400000, 4900000], [-390000, 4910000]] },
      properties: {},
    })]);
    window.mp = new IDEE.plugin.VectorsManagement({ collapsed: false });
    window.mapjs.addPlugin(window.mp);
  });
  await page.locator('#m-vectorsmanagement-layer-selector').click();
  await page.locator('#m-vectorsmanagement-layer-selector-options span').first().click();
  await page.locator('#m-vectorsmanagement-analysis').click();
  const look = (selector) => page.evaluate((css) => {
    const element = document.querySelector(css);
    const before = window.getComputedStyle(element, '::before');
    return {
      className: element.className,
      mask: before.maskImage || before.webkitMaskImage,
      width: before.width,
      color: before.color,
      display: before.display,
    };
  }, selector);
  const profile = await look('#topographic-profile-btn');
  const buffer = await look('#buffer-btn');
  const selection = await look('#m-vectorsmanagement-selection');
  expect(profile.className).toBe('vectorsmanagement-icon-profile g-cartografia-perfil');
  expect(profile.mask).toContain('icons_cota/icn_perfil.svg');
  expect(selection.className).toBe('vectorsmanagement-icon-seleccionar g-cartografia-seleccionar');
  expect(selection.mask).toContain('icons_cota/icn_seleccion.svg');
  expect({ width: profile.width, color: profile.color, display: profile.display })
    .toEqual({ width: buffer.width, color: buffer.color, display: buffer.display });
  await page.locator('#buffer-btn').click();
  const bufferActive = await look('#buffer-btn');
  await page.locator('#topographic-profile-btn').click();
  const profileActive = await look('#topographic-profile-btn');
  expect(profileActive.className).toContain('activated');
  expect(profileActive.color).toBe(bufferActive.color);
  expect(profileActive.color).not.toBe(profile.color);

  const texts = await page.evaluate(() => ['es', 'en', 'ca'].map((lang) => {
    IDEE.language.setLang(lang);
    const common = IDEE.language.getValue('profile');
    const profil = new IDEE.impl.ol.js.ext.Profil({ draggable: true });
    const { element } = profil;
    const result = {
      lang,
      close: element.querySelector('.profile-close-button').title === common.close,
      download: element.querySelector('.profile-download-button').title === common.download,
      move: element.querySelector('.profile-move-button').title === common.move,
      zmin: element.querySelector('.track-info td').textContent.startsWith(common.info.zmin),
      partial: element.querySelector('.point-info td:nth-child(2)').textContent.startsWith(common.info.distanceP),
      pluginKeys: ['zmin', 'zmax', 'distanceT', 'distanceP', 'elevationGain', 'ytitle', 'xtitle']
        .filter((key) => IDEE.language.getTranslation(lang).vectorsmanagement[key] !== undefined),
    };
    return result;
  }));
  await page.evaluate(() => IDEE.language.setLang('es'));
  expect(texts).toEqual(['es', 'en', 'ca'].map((lang) => ({
    lang, close: true, download: true, move: true, zmin: true, partial: true, pluginKeys: [],
  })));
  expect(errors).toEqual([]);
});

test('Análisis en la fachada: medidas, GeoJSON con áreas, área de influencia y altitudes del servicio de procesos', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error));
  await page.goto('/src/plugins/vectorsmanagement/test/playwright/ol/vectorsmanagement-ol.html', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    window.mapjs = IDEE.map({ container: 'mapjs' });
    window.formas = new IDEE.layer.Vector({ name: 'formas' });
    window.mapjs.addLayers(window.formas);
    const feature = (id, type, coordinates, properties = {}) => new IDEE.Feature(id, {
      type: 'Feature', geometry: { type, coordinates }, properties,
    });
    window.formas.addFeatures([
      feature('linea', 'LineString', [[-400000, 4900000], [-390000, 4910000]]),
      feature('multilinea', 'MultiLineString', [
        [[-400000, 4900000], [-390000, 4910000]],
        [[-380000, 4900000], [-370000, 4910000]],
      ]),
      feature('poligono', 'Polygon', [[
        [-400000, 4900000], [-390000, 4900000], [-390000, 4910000],
        [-400000, 4910000], [-400000, 4900000],
      ]]),
      feature('punto', 'Point', [-411884, 4927603], { nombre: 'Madrid' }),
    ]);
    window.mp = new IDEE.plugin.VectorsManagement({ collapsed: false });
    window.mapjs.addPlugin(window.mp);
  });

  const result = await page.evaluate(async () => {
    const analysis = window.mp.controls[0].analysisControl;
    const feature = (id) => window.formas.getFeatureById(id);
    const polygon = feature('poligono');
    const before = JSON.stringify(polygon.getGeometry());
    const areaGeoJSON = analysis.getAreaGeoJSON([polygon])[0];
    const buffer = analysis.createFeatureBuffer(feature('punto'), 100, 'formas');
    const profile = await analysis.calculateProfile(feature('linea'));
    const point = await analysis.calculatePoint(feature('punto'));
    analysis.showProfile(profile, 'profile');
    return {
      length: analysis.getFeatureLength(feature('linea')),
      multiLength: analysis.getFeatureLength(feature('multilinea')),
      area: analysis.getFeatureArea(polygon),
      olArea: ol.sphere.getArea(new ol.geom.Polygon(polygon.getGeometry().coordinates), { projection: 'EPSG:3857' }),
      areaGeoJSON: areaGeoJSON.properties.area,
      areaGeometry: areaGeoJSON.geometry.coordinates,
      unchanged: JSON.stringify(polygon.getGeometry()) === before,
      buffer: {
        type: buffer.getGeometry().type,
        parent: buffer.getAttribute('parentID'),
        nombre: buffer.getAttribute('nombre'),
      },
      profile: profile.every((p) => p.length === 3 && p.every((v) => Number.isFinite(Number(v)))),
      profileSize: profile.length,
      length3D: analysis.get3DLength(profile),
      point: {
        projection: point.map.projection,
        map: point.map.coordinates,
        geographic: point.geographic.coordinates.map((v) => Math.round(v * 10) / 10),
        altitude: point.altitude,
      },
    };
  });
  const segment = segmentLength([-400000, 4900000], [-390000, 4910000]);
  expect(result.length).toBeCloseTo(segment, 3);
  const second = segmentLength([-380000, 4900000], [-370000, 4910000]);
  expect(result.multiLength).toBeCloseTo(segment + second, 3);
  expect(result.area).toBeCloseTo(result.olArea, 3);
  expect(result.areaGeoJSON.m2).toBeCloseTo(result.olArea, 3);
  expect(result.areaGeoJSON.km2).toBeCloseTo(result.olArea / 1e6, 6);
  expect(result.areaGeometry[0][1]).toEqual([-390000, 4900000]);
  expect(result.unchanged).toBe(true);
  expect(result.buffer).toEqual({ type: 'Polygon', parent: 'formas', nombre: 'Madrid' });
  expect(result.profile).toBe(true);
  expect(result.profileSize).toBeGreaterThan(2);
  expect(result.length3D).toBeGreaterThanOrEqual(result.length * 0.99);
  expect(result.point).toMatchObject({
    projection: 'EPSG:3857', map: [-411884, 4927603], geographic: [-3.7, 40.4],
  });
  expect(result.point.altitude).toBeGreaterThan(0);
  await expect(page.locator('.ol-profil')).toBeVisible();
  await page.evaluate(() => window.mp.controls[0].analysisControl.closeProfile());
  await expect(page.locator('.ol-profil')).toHaveCount(0);

  await Promise.all(ELEVATION_URLS.map((url) => page.route(url, (route) => route.abort())));
  const failed = await page.evaluate(async () => {
    const analysis = window.mp.controls[0].analysisControl;
    const profile = await analysis.calculateProfile(window.formas.getFeatureById('linea'));
    const toasts = document.querySelectorAll('.m-toast.error').length;
    const point = await analysis.calculatePoint(window.formas.getFeatureById('punto'));
    return {
      profile: profile === undefined,
      point: point === undefined,
      toasts,
      total: document.querySelectorAll('.m-toast.error').length,
    };
  });
  expect(failed).toEqual({
    profile: true, point: true, toasts: 1, total: 2,
  });
  await expect(page.locator('.m-toast.error .m-toast-message').first())
    .toHaveText('No se han podido consultar los datos de altitud para esta entidad.');
  await page.addStyleTag({ content: '.m-toast { display: none !important; }' });
  expect(errors).toEqual([]);
});
