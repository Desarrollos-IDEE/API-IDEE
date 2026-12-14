/* global CESIUM_BASE_URL */
const urlParams = new URLSearchParams(window.location.search);
const DEV_ENGINE = typeof CESIUM_BASE_URL === 'undefined' ? 'ol' : 'cesium';
const ENGINE = ['ol', 'cesium'].includes(urlParams.get('engine')) ? urlParams.get('engine') : DEV_ENGINE;
const PLUGINS = ['backimglayer', 'layerswitcher'];
const PREVIEWS = '/dist/plugins/backimglayer/images';
const OSM_NAME = 'OSM';
const ZONES_LAYER = 'zonas_cp009';
const MANUAL_ID = 'cp009-manual';
const IGN_WMS = 'https://www.ign.es/wms-inspire/unidades-administrativas?';

const byId = (id) => document.getElementById(id);
const selectPosition = byId('selectPosition');
const inputOrder = byId('inputOrder');
const selectCollapsed = byId('selectCollapsed');
const selectCollapsible = byId('selectCollapsible');
const inputTooltip = byId('inputTooltip');
const inputTitle = byId('inputTitle');
const selectTranslucentPanel = byId('selectTranslucentPanel');
const selectInlineText = byId('selectInlineText');
const inputUrlAttribute = byId('inputUrlAttribute');
const inputUrl = byId('inputUrl');
const selectType = byId('selectType');
const inputLayerName = byId('inputLayerName');
const selectLayer = byId('selectLayer');
const inputScale = byId('inputScale');
const inputAttributionParam = byId('inputAttributionParam');
const inputUrlParam = byId('inputUrlParam');
const inputDefaultAttribution = byId('inputDefaultAttribution');
const inputDefaultURL = byId('inputDefaultURL');
const selectCollections = byId('selectCollections');

let map;

const loadAsset = (tagName, attributes) => new Promise((resolve, reject) => {
  const element = document.createElement(tagName);
  Object.entries(attributes).forEach(([key, value]) => { element[key] = value; });
  element.onload = resolve;
  element.onerror = () => reject(new Error(attributes.src ?? attributes.href));
  document.head.appendChild(element);
});

const pluginFiles = (type) => PLUGINS.reduce((files, name) => ({
  ...files,
  [name]: {
    js: `/dist/plugins/${name}/${name}.${type}.min.js`,
    css: `/dist/plugins/${name}/${name}.${type}.min.css`,
  },
}), {});

const loadEngine = async () => {
  await loadAsset('link', { rel: 'stylesheet', href: `/dist/assets/css/apiidee.${ENGINE}.min.css` });
  await loadAsset('script', { src: `/dist/js/apiidee.${ENGINE}.min.js` });
  await loadAsset('script', { src: '/config.js' });
  const files = pluginFiles(ENGINE);
  await Promise.all(PLUGINS.flatMap((name) => [
    loadAsset('link', { rel: 'stylesheet', href: files[name].css }),
    loadAsset('script', { src: files[name].js }),
  ]));
};

const pnoaZones = () => `${IDEE.config.STATIC_RESOURCES_URL}/Datos/reconocimientos/WMTS_PNOA_20170220/atribucionPNOA_Url.kml`;

const polygon = (id, properties, [minX, minY, maxX, maxY]) => ({
  type: 'Feature',
  id,
  properties,
  geometry: {
    type: 'Polygon',
    coordinates: [[[minX, minY], [maxX, minY], [maxX, maxY], [minX, maxY], [minX, minY]]],
  },
});

const points = (coordinates) => ({
  type: 'FeatureCollection',
  features: coordinates.map((coordinate, index) => ({
    type: 'Feature',
    id: `p${index}`,
    properties: { nombre: `Punto ${index + 1}` },
    geometry: { type: 'Point', coordinates: coordinate },
  })),
});

const zonesLayer = () => new IDEE.layer.GeoJSON({
  name: ZONES_LAYER,
  legend: 'Zonas de ejemplo',
  source: {
    type: 'FeatureCollection',
    features: [
      polygon('norte', {
        atribucion: 'Zona norte (capa layer)',
        url: 'https://www.ign.es/',
        nombre: 'Zona norte (atributo nombre)',
        enlace: 'https://www.idee.es/',
      }, [-9.5, 40, 4.5, 44]),
      polygon('sur', {
        atribucion: 'Zona sur (capa layer)',
        url: 'https://www.idee.es/',
        nombre: 'Zona sur (atributo nombre)',
        enlace: 'https://www.ign.es/',
      }, [-18.5, 27.5, 4.5, 40]),
    ],
  },
});

const COLLECTIONS = {
  texto: () => ['Colección: atribución de texto'],
  html: () => ['<a href="https://www.idee.es/" target="_blank" rel="noopener noreferrer">Colección: atribución HTML (IDEE)</a>'],
  objeto: () => [{
    name: 'Colección: objeto',
    description: 'Atribución de objeto de la colección',
    url: 'https://www.idee.es/',
  }],
  zonas: () => [{
    name: 'Colección: zonas del PNOA',
    url: 'https://pnoa.ign.es/',
    contentAttributions: pnoaZones(),
    contentType: 'kml',
  }],
};
COLLECTIONS.todas = () => ['texto', 'html', 'objeto', 'zonas'].flatMap((key) => COLLECTIONS[key]());

const sampleLayers = () => [
  new IDEE.layer.WMS({
    url: IGN_WMS,
    name: 'AU.AdministrativeBoundary',
    legend: 'Límites (atribución de objeto)',
    tiled: false,
    attribution: {
      name: 'Límites administrativos',
      description: 'Límites administrativos © Instituto Geográfico Nacional',
      url: 'https://www.ign.es/',
    },
  }),
  new IDEE.layer.WMS({
    url: IGN_WMS,
    name: 'AU.AdministrativeUnit',
    legend: 'Unidades (atribución HTML)',
    tiled: false,
    attribution: '<a href="https://www.ign.es/" target="_blank" rel="noopener noreferrer">Unidades administrativas © IGN</a>',
  }),
  new IDEE.layer.WMS({
    url: 'https://www.ign.es/wms-inspire/pnoa-ma?',
    name: 'OI.OrthoimageCoverage',
    legend: 'PNOA (atribución por zonas)',
    visibility: false,
    attribution: {
      name: 'PNOA por zonas',
      url: 'https://pnoa.ign.es/',
      contentAttributions: pnoaZones(),
      contentType: 'kml',
    },
  }, { opacity: 0.6 }),
  new IDEE.layer.GeoJSON({
    name: 'puntos_texto',
    legend: 'Puntos (atribución de texto)',
    source: points([[-3.7, 40.4], [-0.38, 39.47], [2.17, 41.39]]),
    attribution: 'Puntos de ejemplo: atribución de texto',
  }),
  new IDEE.layer.LayerGroup({
    name: 'grupo_atribuciones',
    legend: 'Grupo (atribuciones de los hijos)',
    layers: [
      new IDEE.layer.GeoJSON({
        name: 'hijo_texto',
        legend: 'Hijo con texto',
        source: points([[-5.98, 37.39]]),
        attribution: 'Hijo del grupo: atribución de texto',
      }),
      new IDEE.layer.GeoJSON({
        name: 'hijo_objeto',
        legend: 'Hijo con objeto',
        source: points([[-8.54, 42.88]]),
        attribution: {
          name: 'Hijo del grupo',
          description: 'Atribución de objeto de un hijo del grupo',
          url: 'https://www.idee.es/',
        },
      }),
    ],
  }),
];

const SAMPLE_LEGENDS = [
  'Límites (atribución de objeto)',
  'Unidades (atribución HTML)',
  'PNOA (atribución por zonas)',
  'Puntos (atribución de texto)',
  'Grupo (atribuciones de los hijos)',
];

const wmts = (url, name, legend, attribution, isBase = true) => new IDEE.layer.WMTS({
  url,
  name,
  legend,
  matrixSet: 'GoogleMapsCompatible',
  isBase,
  displayInLayerSwitcher: false,
  queryable: false,
  visible: true,
  format: isBase ? 'image/jpeg' : 'image/png',
  attribution,
});

const baseOptions = () => [
  {
    id: 'mapa',
    title: 'Mapa IGN (regla del IGN)',
    preview: `${PREVIEWS}/svqmapa.png`,
    layers: [wmts('https://www.ign.es/wmts/ign-base?', 'IGNBaseTodo', 'Mapa IGN', { url: 'https://www.scne.es/' })],
  },
  {
    id: 'imagen',
    title: 'Imagen (regla por zoom)',
    preview: `${PREVIEWS}/svqimagen.png`,
    layers: [wmts('https://www.ign.es/wmts/pnoa-ma?', 'OI.OrthoimageCoverage', 'Imagen', { url: 'https://pnoa.ign.es/' })],
  },
  {
    id: 'hibrido',
    title: 'Híbrido (dos capas)',
    preview: `${PREVIEWS}/svqhibrid.png`,
    layers: [
      wmts('https://www.ign.es/wmts/pnoa-ma?', 'OI.OrthoimageCoverage', 'Imagen', { url: 'https://pnoa.ign.es/' }),
      wmts('https://www.ign.es/wmts/ign-base?', 'IGNBaseOrto', 'Toponimia', 'Toponimia © Instituto Geográfico Nacional', false),
    ],
  },
  {
    id: 'raster',
    title: 'Mapa ráster (texto)',
    preview: 'https://www.ign.es/wmts/mapa-raster?layer=MTN&style=default&tilematrixset=GoogleMapsCompatible&Service=WMTS&Request=GetTile&Version=1.0.0&Format=image/jpeg&TileMatrix=6&TileCol=31&TileRow=24',
    layers: [wmts('https://www.ign.es/wmts/mapa-raster?', 'MTN', 'Mapa ráster', 'Mapa Topográfico Nacional © Instituto Geográfico Nacional')],
  },
  {
    id: 'pnoa_tms',
    title: 'PNOA TMS (HTML)',
    preview: 'https://tms-pnoa-ma.idee.es/1.0.0/pnoa-ma/14/7896/10319.jpeg',
    layers: [new IDEE.layer.XYZ({
      url: 'https://tms-pnoa-ma.idee.es/1.0.0/pnoa-ma/{z}/{x}/{-y}.jpeg',
      name: 'PNOA-MA',
      legend: 'PNOA TMS',
      projection: 'EPSG:3857',
      isBase: true,
      displayInLayerSwitcher: false,
      queryable: false,
      visible: true,
      maxZoom: 19,
      attribution: '<a href="https://pnoa.ign.es/" target="_blank" rel="noopener noreferrer">PNOA © IGN</a>',
    })],
  },
  {
    id: 'osm',
    title: 'OpenStreetMap (objeto)',
    preview: `${PREVIEWS}/view.png`,
    layers: [new IDEE.layer.OSM({
      name: 'osm_fondo', legend: 'OpenStreetMap', isBase: true, displayInLayerSwitcher: false,
    })],
  },
];

const selected = (select) => select.options[select.selectedIndex].value;
const bool = (select) => (selected(select) === '' ? undefined : selected(select) === 'true');
const text = (input) => (input.value.trim() === '' ? undefined : input.value.trim());
const textOrFalse = (input) => (text(input) === 'false' ? false : text(input));
const number = (input) => (input.value === '' ? undefined : Number(input.value));

const readOptions = () => {
  const options = {
    position: selected(selectPosition) || undefined,
    order: number(inputOrder),
    collapsed: bool(selectCollapsed),
    collapsible: bool(selectCollapsible),
    tooltip: text(inputTooltip),
    title: text(inputTitle),
    translucentPanel: bool(selectTranslucentPanel),
    inlineText: bool(selectInlineText),
    urlAttribute: text(inputUrlAttribute),
    url: textOrFalse(inputUrl),
    type: selected(selectType) || undefined,
    layerName: text(inputLayerName),
    layer: selected(selectLayer) === 'zonas' ? zonesLayer() : undefined,
    scale: number(inputScale),
    attributionParam: text(inputAttributionParam),
    urlParam: text(inputUrlParam),
    defaultAttribution: textOrFalse(inputDefaultAttribution),
    defaultURL: text(inputDefaultURL),
    collectionsAttributions: COLLECTIONS[selected(selectCollections)]?.(),
  };
  return Object.fromEntries(Object.entries(options).filter(([, value]) => value !== undefined));
};

const remove = () => {
  const controls = map.getControls(IDEE.control.Attributions.NAME);
  if (controls.length > 0) map.removeControls(controls);
  const zones = map.getLayers().filter((layer) => layer.name === ZONES_LAYER);
  if (zones.length > 0) map.removeLayers(zones);
};

const recreate = () => {
  remove();
  map.addControls(new IDEE.control.Attributions(readOptions()));
};

const addSamples = () => {
  const present = map.getLayers().map((layer) => layer.legend);
  map.addLayers(sampleLayers().filter((layer) => !present.includes(layer.legend)));
};

const removeSamples = () => {
  const samples = map.getLayers().filter((layer) => SAMPLE_LEGENDS.includes(layer.legend));
  if (samples.length > 0) map.removeLayers(samples);
};

const addOSM = () => {
  if (!map.getLayers().some((layer) => layer.name === OSM_NAME)) {
    map.addLayers(new IDEE.layer.OSM({ name: OSM_NAME, legend: 'OSM (atribución de objeto por defecto)' }));
  }
};

const removeOSM = () => {
  const layers = map.getLayers().filter((layer) => layer.name === OSM_NAME);
  if (layers.length > 0) map.removeLayers(layers);
};

const showError = (error) => {
  const message = document.createElement('p');
  message.setAttribute('role', 'alert');
  message.textContent = `No se ha podido cargar ${error.message}. Construye los bundles de dist del núcleo y de los plugins backimglayer y layerswitcher.`;
  document.querySelector('.m-test-buttons').after(message);
};

const start = async () => {
  try {
    await loadEngine();
  } catch (error) {
    showError(error);
    return;
  }
  IDEE.config('implementationswitcher', IDEE.config.implementationswitcher
    .map((entry) => ({ ...entry, plugins: pluginFiles(entry.type) })));
  IDEE.config.baseLayer = [];
  IDEE.language.setLang(urlParams.get('language') || 'es');

  map = IDEE.map({
    container: 'map',
    controls: ENGINE === 'cesium' ? ['implementationswitcher'] : ['scale', 'implementationswitcher'],
    layers: [],
    center: ENGINE === 'cesium' ? [-3.7, 40.2] : [-411884, 4895000],
    zoom: 6,
  });
  window.map = map;
  window.addEventListener(IDEE.evt.IMPLEMENTATION_CHANGE, ({ detail }) => {
    map = detail.map;
    window.map = map;
  });

  [
    selectPosition, inputOrder, selectCollapsed, selectCollapsible, inputTooltip, inputTitle,
    selectTranslucentPanel, selectInlineText, inputUrlAttribute, inputUrl, selectType,
    inputLayerName, selectLayer, inputScale, inputAttributionParam, inputUrlParam,
    inputDefaultAttribution, inputDefaultURL, selectCollections,
  ].forEach((field) => field.addEventListener('change', recreate));

  byId('removeButton').addEventListener('click', remove);
  byId('addSamples').addEventListener('click', addSamples);
  byId('removeSamples').addEventListener('click', removeSamples);
  byId('addLayerOSM').addEventListener('click', addOSM);
  byId('removeLayerOSM').addEventListener('click', removeOSM);
  byId('addManual').addEventListener('click', () => map.addAttribution({
    id: MANUAL_ID,
    name: 'Atribución manual',
    description: 'Añadida con map.addAttribution',
    url: 'https://www.idee.es/',
  }));
  byId('removeManual').addEventListener('click', () => map.removeAttribution(MANUAL_ID));

  recreate();
  addSamples();
  map.addPlugin(new IDEE.plugin.BackImgLayer({
    position: 'TR',
    collapsed: false,
    columnsNumber: 3,
    layerId: 0,
    empty: true,
    layerOpts: baseOptions(),
  }));
  map.addPlugin(new IDEE.plugin.Layerswitcher({
    position: 'TL',
    collapsed: false,
    isMoveLayers: true,
  }));
};

start();
