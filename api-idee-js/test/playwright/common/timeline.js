/* eslint-disable max-len */
import { routePng } from './mocks';

/*
 * Datos y ayudas comunes de los tests del control Timeline en OpenLayers (PLAY-50) y en
 * Cesium (PLAY-11). Las ayudas que crean el mapa se obtienen con timelineHelpers(motor):
 * cambian la página de prueba y el centro (EPSG:3857 en OpenLayers, grados en Cesium) y,
 * en Cesium, pintan bajo demanda y ocultan el globo salvo que el test lo necesite.
 *
 * El GPX es el fixture local de CP-035: wpt-0 y rte-2 tienen time en 2020 y wpt-1 y
 * trk-3 en 2021.
 */
export const GPX = '/test/development/CP-0002-layers/fixtures/CP-035.gpx';

export const ROUTES = {
  guadarrama: '/test/development/CP-0003-controls/fixtures/ruta-guadarrama.gpx',
  penalara: '/test/development/CP-0003-controls/fixtures/ruta-penalara.gpx',
};

export const ROUTE_INTERVALS = [
  {
    id: 'guadarrama', init: '2021-06-05T08:00:00Z', end: '2021-06-05T13:20:00Z', layer: 'ruta_guadarrama', attributeParam: 'time',
  },
  {
    id: 'penalara', init: '2021-07-10T09:00:00Z', end: '2021-07-10T12:00:00Z', layer: 'ruta_penalara', attributeParam: 'time',
  },
];

export const encodeIntervals = (intervals) => Buffer.from(JSON.stringify(intervals), 'utf-8').toString('base64');

export const RANGE_INTERVALS = [
  {
    id: 'por-nombre',
    init: '2020-01-01T00:00:00Z',
    end: '2021-12-31T23:59:59Z',
    layer: 'gpx_nombre',
    attributeParam: 'time',
  },
  {
    id: 'por-definicion',
    init: '2020-01-01T00:00:00Z',
    end: '2020-12-31T23:59:59Z',
    layer: `GPX*gpx_definicion*${GPX}*true*true`,
    attributeParam: 'time',
  },
  {
    id: 'creada',
    init: '2021-01-01T00:00:00Z',
    end: '2021-12-31T23:59:59Z',
    layer: `GPX*gpx_creada*${GPX}*true*true`,
    attributeParam: 'time',
  },
];

// Lo que api-idee-rest pasa a IDEE.map para ?layers=...&controls=...
export const getParameters = (timelineType, intervals, extra = '') => ({
  layers: [`GPX*gpx_nombre*${GPX}*true*true`, `GPX*gpx_definicion*${GPX}*true*true`],
  controls: [`timeline*timelineType=${timelineType};collapsible=false;collapsed=false${extra};intervals=base64~${encodeIntervals(intervals)}`],
});

export const ROUTE_LAYERS = [`GPX*ruta_guadarrama*${ROUTES.guadarrama}*true*true`, `GPX*ruta_penalara*${ROUTES.penalara}*true*true`];

const CENTERS = {
  ol: { gpx: [-412305, 4926696], routes: [-445835, 4982151] },
  cesium: { gpx: [-3.7038, 40.4168], routes: [-4.005, 40.795] },
};

export const watchFeatureHandler = (page) => page.evaluate(() => {
  const handler = window.map.getFeatureHandler();
  let active = true;
  handler.on(IDEE.evt.ACTIVATED, () => { active = true; });
  handler.on(IDEE.evt.DEACTIVATED, () => { active = false; });
  handler.isActive = () => active;
});

export const setRange = (page, init, end) => page.evaluate(([from, to]) => {
  const element = window.timeline.getElement();
  [['.m-timeline-date-init', from], ['.m-timeline-date-end', to]].forEach(([selector, value]) => {
    const input = element.querySelector(selector);
    input.value = value;
    input.dispatchEvent(new Event('focusout'));
  });
}, [init, end]);

export const addTimeline = (page, options) => page.evaluate(async (config) => {
  window.map.addControls(new IDEE.control.Timeline({ collapsible: false, collapsed: false, ...config }));
  window.timeline = await window.whenTimeline(window.map);
}, options);

export const trackOf = (page) => page.evaluate(() => {
  const track = window.timeline.getTrack();
  return track ? { ...track, layer: track.layer.name } : null;
});

export const trackDom = (page) => page.evaluate(() => {
  const tools = window.timeline.getElement().querySelector('.m-timeline-track-tools');
  if (!tools) return null;
  const query = (selector) => tools.querySelector(selector);
  const progress = query('.m-timeline-track-progress');
  const warning = query('.m-timeline-track-warning');
  const expanded = query('.m-timeline-track-message');
  return {
    hidden: tools.hidden,
    layers: [...query('.m-timeline-track-layer').options].map((option) => option.textContent),
    layer: query('.m-timeline-track-layer').selectedOptions[0]?.textContent ?? null,
    features: [...query('.m-timeline-track-feature').options]
      .map((option) => `${option.parentElement.label}: ${option.textContent}`),
    featuresHidden: query('.m-timeline-track-feature').hidden,
    feature: query('.m-timeline-track-feature').value,
    pick: query('.m-timeline-track-pick').getAttribute('aria-pressed'),
    profile: query('.m-timeline-profile-button').hidden ? null : query('.m-timeline-profile-button').getAttribute('aria-pressed'),
    progress: query('.m-timeline-track-progress-row').hidden ? null : {
      max: Number(progress.max), value: Number(progress.value), disabled: progress.disabled,
    },
    status: query('.m-timeline-track-status').textContent,
    message: warning.hidden ? '' : warning.title,
    warning: {
      icon: warning.classList.contains('g-cartografia-warning'),
      label: warning.getAttribute('aria-label'),
      expanded: warning.getAttribute('aria-expanded'),
      text: expanded.checkVisibility() ? expanded.textContent : null,
    },
  };
});

export const routeSegments = (page, name) => page.evaluate((featureName) => {
  const feature = window.map.getGPX().flatMap((layer) => layer.getFeatures(true))
    .find((f) => f.getAttribute('name') === featureName);
  const { type, coordinates } = feature.getGeometry();
  const parts = type === 'MultiLineString' ? coordinates : [coordinates];
  return parts.map((part) => part.map(([x, y]) => [x, y]));
}, name);

export const chooseValue = (page, selector, value) => page.evaluate(([css, option]) => {
  const element = window.timeline.getElement().querySelector(css);
  element.value = option;
  element.dispatchEvent(new Event(element.tagName === 'INPUT' ? 'input' : 'change'));
}, [selector, value]);

export const clickAction = (page, name, times = 1) => page.evaluate(([button, count]) => {
  for (let i = 0; i < count; i += 1) {
    window.timeline.getElement().querySelector(`[data-timeline-action="${button}"]`).click();
  }
}, [name, times]);

export const mockElevation = async (page, { status = 200, noData = false, hold = null } = {}) => {
  const requests = [];
  await page.route('**/processes/elevationProfile/execution', async (route) => {
    const headers = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'content-type',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
    };
    if (route.request().method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers });
      return;
    }
    const body = JSON.parse(route.request().postData());
    requests.push(body.inputs);
    if (hold) await hold(requests.length);
    const values = noData ? null : JSON.parse(body.inputs.geom).features
      .map(({ geometry }, index) => [...geometry.coordinates, 600 + index * 10]);
    await route.fulfill({
      status, headers, contentType: 'application/json', body: JSON.stringify({ values }),
    }).catch(() => {});
  });
  return requests;
};

export const profilePanel = (page) => page.evaluate(() => {
  const element = document.querySelector('.ol-profil.m-timeline-profile-panel');
  return element ? {
    title: element.querySelector('p').textContent,
    bar: parseFloat(element.querySelector('.ol-profilbar').style.left),
    distance: element.querySelector('.point-info .dist').textContent,
  } : null;
});

export const getState = (page) => page.evaluate(() => ({
  selected: window.timeline.getSelectedLayer()?.name ?? null,
  selectable: window.timeline.getSelectableLayers()
    .map((entry) => ({ id: entry.id, name: entry.name, position: entry.position })),
  gpx: window.map.getGPX().map((layer) => ({
    name: layer.name,
    visible: layer.isVisible(),
    total: layer.getFeatures(true).length,
    shown: layer.getFeatures().map((feature) => feature.getId()).sort(),
  })),
}));

/**
 * Ayudas que dependen del motor: página de prueba, centro del mapa y preparación de la
 * escena Cesium (pintado bajo demanda y globo oculto salvo con { globe: true }). En
 * Cesium, window.settleScene(mapa) pide fotogramas hasta que el globo y las entidades
 * están listos, para los tests que hacen clic sobre ellos.
 *
 * @param {String} engine 'ol' o 'cesium'.
 * @returns {Object} Ayudas.
 */
export const timelineHelpers = (engine) => {
  const center = CENTERS[engine];

  const openPage = async (page) => {
    const errors = [];
    const warnings = [];
    page.on('pageerror', (error) => errors.push(error));
    page.on('console', (message) => {
      if (message.type() === 'warning') warnings.push(message.text());
    });
    // Solo las imágenes de los servicios del IGN; las capacidades se descargan reales.
    await routePng(page, (url) => /ign\.es/.test(url.hostname)
      && /request=(getmap|gettile)/i.test(url.search));
    await page.goto(`/test/playwright/${engine}/basic-${engine}.html`);
    await page.evaluate((cesium) => {
      if (cesium) {
        IDEE.config.baseLayer = [];
        IDEE.config.terrain.default = [];
      }
      window.prepareScene = (map, globe = false) => {
        const { scene } = map.getMapImpl();
        if (!scene) return;
        scene.requestRenderMode = true;
        scene.maximumRenderTimeChange = Infinity;
        scene.globe.show = globe;
        scene.requestRender();
      };
      window.settleScene = async (map) => {
        const viewer = map.getMapImpl();
        for (let frame = 0; frame < 300; frame += 1) {
          viewer.scene.requestRender();
          // eslint-disable-next-line no-await-in-loop
          await new Promise((resolve) => {
            const remove = viewer.scene.postRender.addEventListener(() => {
              remove();
              resolve();
            });
          });
          if (viewer.scene.globe.tilesLoaded && viewer.dataSourceDisplay.ready) return true;
        }
        return false;
      };
      window.whenTimeline = (map) => new Promise((resolve) => {
        const check = () => {
          const timeline = map.getControls('timeline')[0];
          if (timeline && timeline.getElement()?.isConnected) resolve(timeline);
          else setTimeout(check, 50);
        };
        check();
      });
      window.whenGPXLoaded = (map) => new Promise((resolve) => {
        const check = () => {
          if (map.getGPX().every((layer) => layer.getFeatures(true).length > 0)) resolve();
          else setTimeout(check, 50);
        };
        check();
      });
    }, engine === 'cesium');
    return { errors, warnings };
  };

  const createGetMap = async (page, timelineType, intervals, extra, { globe = false } = {}) => page.evaluate(async ({ params, mapCenter, showGlobe }) => {
    window.map = IDEE.map({
      container: 'map', center: mapCenter, zoom: 13, ...params,
    });
    window.prepareScene(window.map, showGlobe);
    window.timeline = await window.whenTimeline(window.map);
    await window.whenGPXLoaded(window.map);
    return window.map.getGPX().length;
  }, { params: getParameters(timelineType, intervals, extra), mapCenter: center.gpx, showGlobe: globe });

  const createTrackMap = (page, controls = 'timeline*timelineType=track;collapsible=false;collapsed=false;layerPosition=2', { globe = false } = {}) => page.evaluate(async ({ params, mapCenter, showGlobe }) => {
    window.map = IDEE.map({
      container: 'map', center: mapCenter, zoom: 12, ...params,
    });
    window.prepareScene(window.map, showGlobe);
    window.timeline = await window.whenTimeline(window.map);
    await window.whenGPXLoaded(window.map);
    await new Promise((resolve) => {
      const check = () => (window.timeline.getTrack() ? resolve() : setTimeout(check, 50));
      check();
    });
  }, { params: { layers: ROUTE_LAYERS, controls: [controls] }, mapCenter: center.routes, showGlobe: globe });

  const openRoutesMap = (page, { globe = false } = {}) => page.evaluate(async ({ layers, mapCenter, showGlobe }) => {
    window.map = IDEE.map({
      container: 'map', center: mapCenter, zoom: 12, layers,
    });
    window.prepareScene(window.map, showGlobe);
    await window.whenGPXLoaded(window.map);
  }, { layers: ROUTE_LAYERS, mapCenter: center.routes, showGlobe: globe });

  return {
    openPage, createGetMap, createTrackMap, openRoutesMap,
  };
};
