/* eslint-disable max-len */
import { test, expect } from '@playwright/test';
import { CORS, PNG_1PX } from '../common/mocks';
import {
  GPX, ROUTE_INTERVALS, RANGE_INTERVALS, setRange, addTimeline, trackOf, clickAction,
  mockElevation, profilePanel, getState, watchFeatureHandler, timelineHelpers,
} from '../common/timeline';

/*
 * Control Timeline en Cesium: capas compatibles por modalidad, filtros temporales (GPX y
 * WMS con CQL_FILTER), pasos de absoluteSimple, recorrido en una fuente de datos propia,
 * selección en el mapa, perfil topográfico (altitudes en EPSG:3857), panel colapsado y
 * ciclo de vida. Los datos y las ayudas comunes con OpenLayers están en
 * ../common/timeline.js. La escena pinta bajo demanda y, salvo en la selección en el mapa,
 * sin globo: los tests leen las entidades, las capas y las peticiones, no los píxeles.
 */
const HOST = 'https://servicios.timeline.test';
const WAIT = { timeout: 20000 };

const BBOX = `<EX_GeographicBoundingBox>
  <westBoundLongitude>-10</westBoundLongitude><eastBoundLongitude>5</eastBoundLongitude>
  <southBoundLatitude>35</southBoundLatitude><northBoundLatitude>44</northBoundLatitude>
</EX_GeographicBoundingBox>`;
const WMS_CAPABILITIES = `<?xml version="1.0" encoding="UTF-8"?>
<WMS_Capabilities version="1.3.0" xmlns="http://www.opengis.net/wms" xmlns:xlink="http://www.w3.org/1999/xlink">
  <Service><Name>WMS</Name><Title>Servicio de prueba</Title></Service>
  <Capability>
    <Request>
      <GetCapabilities><Format>text/xml</Format><DCPType><HTTP><Get><OnlineResource xlink:href="${HOST}/wms?"/></Get></HTTP></DCPType></GetCapabilities>
      <GetMap><Format>image/png</Format><DCPType><HTTP><Get><OnlineResource xlink:href="${HOST}/wms?"/></Get></HTTP></DCPType></GetMap>
    </Request>
    <Exception><Format>XML</Format></Exception>
    <Layer><Title>Raíz</Title><CRS>EPSG:4326</CRS><CRS>EPSG:3857</CRS>${BBOX}
      <Layer queryable="1"><Name>eventos</Name><Title>Eventos</Title>${BBOX}</Layer>
    </Layer>
  </Capability>
</WMS_Capabilities>`;

const mockServices = (page) => page.route(`${HOST}/**`, (route) => (/request=getcapabilities/i.test(route.request().url())
  ? route.fulfill({
    status: 200, headers: CORS, contentType: 'text/xml', body: WMS_CAPABILITIES,
  })
  : route.fulfill({
    status: 200, headers: CORS, contentType: 'image/png', body: PNG_1PX,
  })));

const {
  openPage, createGetMap, createTrackMap, openRoutesMap,
} = timelineHelpers('cesium');

const cesiumTrack = (page) => page.evaluate(() => {
  const { dataSources } = window.map.getMapImpl();
  let index = -1;
  for (let i = 0; i < dataSources.length; i += 1) {
    if (dataSources.get(i).name === '__timeline_track__') index = i;
  }
  if (index === -1) return null;
  const now = Cesium.JulianDate.now();
  const toDegrees = (cartesian) => {
    const { longitude, latitude } = Cesium.Cartographic.fromCartesian(cartesian);
    return [Cesium.Math.toDegrees(longitude), Cesium.Math.toDegrees(latitude)]
      .map((value) => Number(value.toFixed(4)));
  };
  const { values } = dataSources.get(index).entities;
  const isDashed = (entity) => entity.polyline.material instanceof Cesium.PolylineDashMaterialProperty;
  const lines = values.filter((entity) => entity.polyline);
  const marker = values.find((entity) => entity.billboard);
  const heightOf = (cartesian) => Math.round(Cesium.Cartographic.fromCartesian(cartesian).height);
  const full = lines.filter(isDashed);
  return {
    top: index === dataSources.length - 1,
    full: full.map((entity) => entity.polyline.positions.getValue(now).map(toDegrees)),
    clamped: lines.every((entity) => entity.polyline.clampToGround.getValue(now) === true),
    depthFail: lines.every((entity) => !!entity.polyline.depthFailMaterial),
    height: full.length > 0 ? heightOf(full[0].polyline.positions.getValue(now)[0]) : null,
    ends: values.filter((entity) => entity.point && !entity.billboard).length,
    travelled: lines.filter((entity) => !isDashed(entity) && entity.show)
      .map((entity) => entity.polyline.positions.getValue(now).length),
    marker: marker.show ? {
      position: toDegrees(marker.position.getValue(now)),
      height: heightOf(marker.position.getValue(now)),
      reference: marker.billboard.heightReference.getValue(now),
      oriented: marker.billboard.show.getValue(now),
      rotation: Number.isFinite(marker.billboard.rotation?.getValue(now)),
    } : null,
  };
});

const clickPosition = async (page, lonLat) => {
  const [x, y] = await page.evaluate(async ([lon, lat]) => {
    const { scene, canvas } = window.map.getMapImpl();
    await window.settleScene(window.map);
    const pixel = Cesium.SceneTransforms.worldToWindowCoordinates(scene, Cesium.Cartesian3.fromDegrees(lon, lat));
    const rect = canvas.getBoundingClientRect();
    return [pixel.x + rect.left, pixel.y + rect.top];
  }, lonLat);
  await page.mouse.click(x, y);
};

const round = (coordinate) => coordinate.map((value) => Number(value.toFixed(4)));

const HEIGHT_REFERENCE_NONE = 0;

test.describe.configure({ timeout: 60000 });

test.describe('IDEE.control.Timeline (Cesium)', () => {
  test('contrato y relative: tipos por modalidad, altitudes en EPSG:3857 y GPX filtrado por rango y por selección', async ({ page }) => {
    const { errors } = await openPage(page);
    await createGetMap(page, 'relative', RANGE_INTERVALS, ';layerPosition=2');
    expect(await page.evaluate(() => {
      const impl = window.timeline.getImpl();
      const types = ['WMS', 'GPX', 'KML', 'Vector', 'WMTS', 'XYZ', 'GeoTIFF', 'Tiles3D', 'MapLibre'];
      return {
        supported: impl.isSupported(),
        simple: types.filter((type) => impl.supportsLayer({ type }, 'absoluteSimple')),
        relative: types.filter((type) => impl.supportsLayer({ type }, 'relative')),
        track: types.filter((type) => impl.supportsLayer({ type }, 'track')),
        elevation: impl.getElevationProjection(),
        notice: window.timeline.getElement().querySelector('.m-timeline-notice')?.checkVisibility() ?? false,
      };
    })).toEqual({
      supported: true,
      simple: ['WMS', 'GPX', 'KML', 'Vector', 'WMTS', 'XYZ', 'GeoTIFF', 'Tiles3D'],
      relative: ['WMS', 'GPX', 'KML', 'Vector'],
      track: ['GPX', 'KML', 'Vector'],
      elevation: 'EPSG:3857',
      notice: false,
    });

    const shown = () => page.evaluate(() => window.timeline.getSelectedLayer()
      .getFeatures().map((feature) => feature.getId()).sort());
    const entities = (name) => page.evaluate((layerName) => window.map.getGPX()
      .find((layer) => layer.name === layerName).getImpl().getLayer().entities.values.length, name);
    expect(await shown()).toEqual(['rte-2', 'trk-3', 'wpt-0', 'wpt-1']);
    const all = await entities('gpx_nombre');
    expect(all).toBeGreaterThan(0);

    await setRange(page, '2020-06-01T00:00:00Z', '2021-12-31T23:59:59Z');
    expect(await shown()).toEqual(['trk-3', 'wpt-1']);
    const some = await entities('gpx_nombre');
    expect(some).toBeGreaterThan(0);
    expect(some).toBeLessThan(all);
    await setRange(page, '2020-06-01T00:00:00Z', '2020-12-31T00:00:00Z');
    expect(await shown()).toEqual([]);
    expect(await entities('gpx_nombre')).toBe(0);

    expect(await page.evaluate(() => window.timeline.selectLayer('por-definicion'))).toBe(true);
    expect(await getState(page)).toEqual(expect.objectContaining({
      selected: 'gpx_definicion',
      gpx: [
        {
          name: 'gpx_nombre', visible: false, total: 4, shown: ['rte-2', 'trk-3', 'wpt-0', 'wpt-1'],
        },
        {
          name: 'gpx_definicion', visible: true, total: 4, shown: ['rte-2', 'wpt-0'],
        },
      ],
    }));
    expect(await entities('gpx_nombre')).toBe(all);
    expect(errors).toEqual([]);
  });

  test('relative: WMS por definición filtra con CQL_FILTER en el visor; WMTS se descarta con aviso', async ({ page }) => {
    const { errors, warnings } = await openPage(page);
    await mockServices(page);
    await page.evaluate(async (host) => {
      window.map = IDEE.map({
        container: 'map', controls: [], center: [-3.7, 40.4], zoom: 6,
      });
      window.prepareScene(window.map);
      window.timeline = new IDEE.control.Timeline({
        timelineType: 'relative',
        collapsible: false,
        collapsed: false,
        intervals: [
          {
            id: 'eventos', init: '2000-01-01T00:00:00Z', end: '2001-12-31T23:59:59Z', layer: `WMS*Eventos*${host}/wms?*eventos`, attributeParam: 'date',
          },
          {
            id: 'ortofoto', init: '2000-01-01T00:00:00Z', end: '2001-12-31T23:59:59Z', layer: `WMTS*${host}/wmts?*orto*GoogleMapsCompatible*Orto`, attributeParam: 'date',
          },
        ],
      });
      window.map.addControls(window.timeline);
      await window.whenTimeline(window.map);
    }, HOST);
    const native = () => page.evaluate(() => {
      const layer = window.timeline.getSelectedLayer();
      const imagery = layer.getImpl().getLayer();
      window.natives = window.natives ?? [];
      if (imagery && !window.natives.includes(imagery)) window.natives.push(imagery);
      return {
        type: layer.type,
        cql: layer.cql,
        inViewer: !!imagery && window.map.getMapImpl().imageryLayers.contains(imagery),
        replaced: window.natives.length,
      };
    });
    await expect.poll(() => native().then(({ inViewer }) => inViewer), WAIT).toBe(true);
    expect(await native()).toEqual({
      type: 'WMS', cql: 'date DURING 2000-01-01T00:00:00.000Z/2001-12-31T23:59:59.000Z', inViewer: true, replaced: 1,
    });
    expect(await page.evaluate(() => window.timeline.getSelectableLayers().map((entry) => entry.id))).toEqual(['eventos']);
    expect(warnings.some((text) => text.includes('WMTS') && text.includes('relative'))).toBe(true);

    await setRange(page, '2001-01-01T00:00:00Z', '2001-12-31T23:59:59Z');
    expect(await native()).toEqual({
      type: 'WMS', cql: 'date DURING 2001-01-01T00:00:00.000Z/2001-12-31T23:59:59.000Z', inViewer: true, replaced: 2,
    });
    await page.evaluate(() => window.map.removeControls(window.timeline));
    expect(await page.evaluate(() => ({
      wms: window.map.getWMS().length,
      inViewer: window.natives.some((imagery) => window.map.getMapImpl().imageryLayers.contains(imagery)),
    }))).toEqual({ wms: 0, inViewer: false });
    expect(errors).toEqual([]);
  });

  test('absoluteSimple: avance, retroceso y play recorren GPX y una XYZ del visualizador; cada paso muestra solo su capa', async ({ page }) => {
    const { errors } = await openPage(page);
    await mockServices(page);
    await page.evaluate(async ({ host, gpx }) => {
      window.map = IDEE.map({
        container: 'map', controls: [], center: [-3.7038, 40.4168], zoom: 13, layers: [`GPX*gpx_nombre*${gpx}*true*true`],
      });
      window.prepareScene(window.map);
      window.map.addLayers(new IDEE.layer.XYZ({
        url: `${host}/xyz/{z}/{x}/{y}.png`, name: 'xyz', legend: 'XYZ', transparent: true,
      }));
      await window.whenGPXLoaded(window.map);
    }, { host: HOST, gpx: GPX });
    await addTimeline(page, {
      timelineType: 'absoluteSimple',
      speed: 0.05,
      intervals: [
        ['GPX por nombre', '2020', 'gpx_nombre'],
        ['GPX por definición', '2021', `GPX*gpx_definicion*${GPX}*true*true`],
        ['XYZ del visualizador', '2022', 'xyz'],
      ],
    });
    const visible = () => page.evaluate(() => {
      const xyz = window.map.getLayers().find((layer) => layer.name === 'xyz');
      return [
        Number(window.timeline.getElement().querySelector('.m-timeline-slider-input').value),
        [...window.map.getGPX(), xyz].filter((layer) => layer.isVisible()).map((layer) => layer.name),
        xyz.getImpl().getLayer().show,
      ];
    });
    await expect.poll(visible, WAIT).toEqual([0, ['gpx_nombre'], false]);
    await clickAction(page, 'forward');
    expect(await visible()).toEqual([1, ['gpx_definicion'], false]);
    await clickAction(page, 'forward');
    expect(await visible()).toEqual([2, ['xyz'], true]);
    await clickAction(page, 'back');
    expect(await visible()).toEqual([1, ['gpx_definicion'], false]);

    await clickAction(page, 'forward');
    await page.evaluate(() => window.timeline.getPlayTimeButton().click());
    await page.waitForFunction(() => window.timeline.running === false);
    expect(await visible()).toEqual([2, ['xyz'], true]);
    await page.evaluate(() => window.map.removeControls(window.timeline));
    expect(await page.evaluate(() => window.map.getLayers().filter((layer) => layer.name !== '__draw__')
      .map((layer) => [layer.name, layer.isVisible()]).sort(([a], [b]) => a.localeCompare(b))))
      .toEqual([['gpx_nombre', true], ['xyz', true]]);
    expect(errors).toEqual([]);
  });

  test('track: fuente de datos propia con el recorrido, el tramo realizado y el marcador, siempre encima; se retira al destruir', async ({ page }) => {
    const { errors } = await openPage(page);
    await createTrackMap(page);
    expect(await trackOf(page)).toEqual(expect.objectContaining({
      layer: 'ruta_guadarrama', key: 'line:trk-4', timed: true,
    }));
    await expect.poll(() => cesiumTrack(page).then((track) => track?.full.map((part) => part.length)), WAIT)
      .toEqual([6, 8, 6]);
    const start = await cesiumTrack(page);
    const sourceHeight = await page.evaluate(() => {
      const feature = window.map.getGPX().find((layer) => layer.name === 'ruta_guadarrama')
        .getFeatureById('trk-4');
      const entity = feature.getImpl().getFeature();
      const first = entity.polyline.positions.getValue(Cesium.JulianDate.now())[0];
      return {
        height: Math.round(Cesium.Cartographic.fromCartesian(first).height),
        clamped: entity.polyline.clampToGround.getValue(Cesium.JulianDate.now()),
      };
    });
    expect(sourceHeight).toEqual({ height: 1188, clamped: false });
    expect(start).toEqual(expect.objectContaining({
      top: true, clamped: false, depthFail: true, height: sourceHeight.height, ends: 6, travelled: [],
    }));
    expect(start.marker).toEqual(expect.objectContaining({
      oriented: true, rotation: true, height: sourceHeight.height, reference: HEIGHT_REFERENCE_NONE,
    }));

    await clickAction(page, 'forward', 5);
    const moved = await cesiumTrack(page);
    const { coordinate } = await trackOf(page);
    expect(moved.marker.position).toEqual(round(coordinate));
    expect(moved.travelled.length).toBeGreaterThan(0);
    expect(moved.travelled.every((length) => length > 1)).toBe(true);

    await page.evaluate(() => {
      const layer = new IDEE.layer.Vector({ name: 'encima', legend: 'Encima' });
      window.map.addLayers(layer);
      layer.addFeatures([new IDEE.Feature('e1', {
        type: 'Feature', geometry: { type: 'Point', coordinates: [-4.0, 40.79] }, properties: {},
      })]);
    });
    await expect.poll(() => cesiumTrack(page).then((track) => track.top), WAIT).toBe(true);

    expect(await page.evaluate(() => window.timeline.selectTrack({ layer: 'ruta_penalara' }))).toBe(true);
    await expect.poll(() => trackOf(page).then((track) => track.layer)).toBe('ruta_penalara');
    await expect.poll(() => cesiumTrack(page).then((track) => track.full.length), WAIT).toBe(1);

    await page.evaluate(() => window.map.removeControls(window.timeline));
    expect(await cesiumTrack(page)).toBeNull();
    expect(errors).toEqual([]);
  });

  test('elegir en el mapa: clics sobre puntos y sobre la línea de una capa vectorial', async ({ page }) => {
    const { errors } = await openPage(page);
    const points = {
      q1: [-4.006, 40.785], q2: [-4.0, 40.787], q3: [-3.994, 40.784],
    };
    const line = [[-4.008, 40.775], [-4.0, 40.777], [-3.992, 40.774]];
    await page.evaluate(async ({ coords, lineCoords }) => {
      window.map = IDEE.map({
        container: 'map', controls: [], center: [-4.0, 40.78], zoom: 14,
      });
      window.prepareScene(window.map, true);
      const layer = new IDEE.layer.Vector({ name: 'sin_tiempo' });
      window.map.addLayers(layer);
      layer.addFeatures([
        ...Object.entries(coords).map(([id, coordinates]) => new IDEE.Feature(id, {
          type: 'Feature', geometry: { type: 'Point', coordinates }, properties: { name: id.toUpperCase() },
        })),
        new IDEE.Feature('l1', { type: 'Feature', geometry: { type: 'LineString', coordinates: lineCoords }, properties: {} }),
      ]);
      window.map.addControls(new IDEE.control.Timeline({
        timelineType: 'track', collapsible: false, collapsed: false, position: 'right', track: { layer: 'sin_tiempo' },
      }));
      window.timeline = await window.whenTimeline(window.map);
    }, { coords: points, lineCoords: line });
    await expect.poll(() => trackOf(page).then((track) => track?.key ?? null), WAIT).toBe('line:l1');

    await watchFeatureHandler(page);
    await page.evaluate(() => window.timeline.getElement().querySelector('.m-timeline-track-pick').click());
    expect(await page.evaluate(() => ({
      pressed: window.timeline.getElement().querySelector('.m-timeline-track-pick').getAttribute('aria-pressed'),
      picking: window.map.getContainer().classList.contains('m-timeline-picking'),
      handler: window.map.getFeatureHandler().isActive(),
    }))).toEqual({ pressed: 'true', picking: true, handler: false });
    await clickPosition(page, points.q3);
    await expect.poll(() => trackOf(page).then((track) => track.key), WAIT).toBe('picked');
    await clickPosition(page, points.q1);
    await expect.poll(() => cesiumTrack(page).then((track) => track?.full), WAIT)
      .toEqual([[round(points.q1), round(points.q3)]]);
    expect(await cesiumTrack(page)).toEqual(expect.objectContaining({ clamped: true, depthFail: false }));

    await clickPosition(page, line[1]);
    await expect.poll(() => trackOf(page).then((track) => track.key), WAIT).toBe('line:l1');
    expect(await page.evaluate(() => ({
      handler: window.map.getFeatureHandler().isActive(),
      picking: window.map.getContainer().classList.contains('m-timeline-picking'),
      pressed: window.timeline.getElement().querySelector('.m-timeline-track-pick').getAttribute('aria-pressed'),
    }))).toEqual({ handler: true, picking: false, pressed: 'false' });
    expect(errors).toEqual([]);
  });

  test('perfil: altitudes pedidas en EPSG:3857 por segmento, cursor sincronizado y cierre', async ({ page }) => {
    const { errors } = await openPage(page);
    const requests = await mockElevation(page);
    await createTrackMap(page);
    await page.evaluate(() => window.timeline.getElement().querySelector('.m-timeline-profile-button').click());
    await page.waitForSelector('.ol-profil.m-timeline-profile-panel', WAIT);
    expect(requests.map(({ crs, geom }) => [crs, JSON.parse(geom).features.length])).toEqual([[3857, 6], [3857, 8], [3857, 6]]);
    const xs = requests.flatMap(({ geom }) => JSON.parse(geom).features.map(({ geometry }) => geometry.coordinates[0]));
    expect(xs.every((x) => x < -420000 && x > -470000)).toBe(true);
    expect(await page.evaluate(() => {
      // eslint-disable-next-line no-underscore-dangle
      const { tab_: points } = window.timeline.getImpl().profile_.chart_;
      return [...new Set(points.map((point) => point[5]))];
    })).toEqual([0, 1, 2]);
    const start = await profilePanel(page);
    expect(start.title).toBe('Perfil topográfico: Ruta Cercedilla - Bola del Mundo');

    await clickAction(page, 'forward', 7);
    const forward = await profilePanel(page);
    expect(forward.bar).toBeGreaterThan(start.bar);
    await clickAction(page, 'back', 4);
    expect((await profilePanel(page)).bar).toBeLessThan(forward.bar);

    await page.evaluate(() => document.querySelector('.ol-profil.m-timeline-profile-panel .profile-close-button').click());
    expect(await profilePanel(page)).toBeNull();
    expect(await page.evaluate(() => {
      const { dataSources } = window.map.getMapImpl();
      return [...Array(dataSources.length).keys()].map((i) => dataSources.get(i).name).includes('profile-marker');
    })).toBe(false);
    expect(errors).toEqual([]);
  });

  test('hideLayersOnCollapsed y destrucción: oculta y restaura la capa y el recorrido; al destruir las capas quedan como estaban', async ({ page }) => {
    const { errors } = await openPage(page);
    await openRoutesMap(page);
    await addTimeline(page, {
      timelineType: 'relative',
      collapsible: true,
      collapsed: false,
      layerPosition: 2,
      paramsDate: 'min',
      stepValue: 30,
      intervals: ROUTE_INTERVALS,
      track: { layer: 'ruta_guadarrama', feature: 'trk-4' },
    });
    const panelButton = page.locator('.m-control-timeline button.m-control-panel-btn');
    const routes = () => page.evaluate(() => window.map.getGPX()
      .map((layer) => [layer.name, layer.isVisible(), layer.getFeatures().length]));
    await setRange(page, '2021-06-05T09:30:00Z', '2021-06-05T10:00:00Z');
    await expect.poll(() => cesiumTrack(page), WAIT).not.toBeNull();
    const before = { routes: await routes(), track: await cesiumTrack(page) };
    expect(before.routes.map(([name, isVisible]) => [name, isVisible]))
      .toEqual([['ruta_guadarrama', true], ['ruta_penalara', false]]);

    await panelButton.click();
    expect(await routes()).toEqual(before.routes.map(([name, , shown]) => [name, false, shown]));
    expect(await cesiumTrack(page)).toBeNull();
    await panelButton.click();
    expect(await routes()).toEqual(before.routes);
    await expect.poll(() => cesiumTrack(page), WAIT).toEqual(before.track);

    await page.evaluate(() => window.map.removeControls(window.timeline));
    expect(await page.evaluate(() => window.map.getGPX().map((layer) => [
      layer.name, layer.isVisible(), layer.getFeatures().length === layer.getFeatures(true).length,
      layer.getImpl().getLayer().entities.values.length > 0,
    ]))).toEqual([['ruta_guadarrama', true, true, true], ['ruta_penalara', true, true, true]]);
    expect(await cesiumTrack(page)).toBeNull();
    expect(errors).toEqual([]);
  });
});
