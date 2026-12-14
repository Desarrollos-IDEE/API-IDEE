/**
 * Estado de un mapa independiente de la implementación (OpenLayers, Cesium), para
 * recrearlo en otro núcleo sin perder sus capas, controles y plugins.
 *
 * Cada núcleo es un bundle con su propio `window.IDEE`: las instancias de uno no valen en
 * el otro. Por eso el estado solo guarda datos planos (más File, Blob y ArrayBuffer, que
 * son de la ventana) y lo reconstruye el código del núcleo de destino con sus clases.
 * Lo que el destino no admite se aparca en el registro y se recupera al volver.
 *
 * @module IDEE/util/ImplementationState
 */
import {
  getViewState,
  applyViewState,
  toMapBbox,
} from 'impl/control/ImplementationSwitcher';
import Style from '../style/Style';
import StyleFeature from '../style/Feature';
import Section from '../layer/Section';
import Layer from '../layer/Layer';
import { isObject, isString, reproject } from './Utils';

/** Clave con la que se guarda un estilo serializado dentro de los parámetros. */
const STYLE_KEY = '__ideeStyle';

/** Clave con la que se guarda una capa dentro de las opciones de un plugin. */
const LAYER_KEY = '__ideeLayer';

/** Capas internas del mapa o de sus controles: las vuelve a crear quien las usa. */
const INTERNAL_LAYERS = ['__draw__', 'selectLayer', '__timeline_empty_layer__'];

/** Capas vectoriales que se vuelven a cargar desde su fuente al recrearlas. */
const SOURCE_VECTORS = ['GeoJSON', 'KML', 'KMZ', 'GPX', 'WFS', 'OGCAPIFeatures'];

const DROP = Symbol('drop');
const MAX_DEPTH = 20;

/** Huella del contenido de cada capa tal como se cargó de su fuente. */
const baselines = new WeakMap();

/**
 * Registro compartido por los núcleos cargados en la página. Vive fuera de los bundles
 * (en `window`) para sobrevivir al cambio de `window.IDEE`.
 *
 * @function
 * @returns {Object} Registro: espacios de nombres por implementación, hojas de estilo y
 * scripts cargados, elementos aparcados y opciones de vista por implementación.
 * @public
 */
export const getRegistry = () => {
  if (!isObject(window.IDEE_IMPLEMENTATIONS)) {
    window.IDEE_IMPLEMENTATIONS = {
      namespaces: {},
      styles: {},
      scripts: [],
      parked: {
        layers: [], controls: [], plugins: [], sections: [], geopackages: [],
      },
      views: {},
    };
  }
  return window.IDEE_IMPLEMENTATIONS;
};

/**
 * Implementación de un espacio de nombres IDEE cargado (la declara el propio bundle).
 *
 * @function
 * @param {Object} namespace Espacio de nombres IDEE.
 * @returns {String|undefined} 'ol', 'cesium'...
 * @public
 */
export const getNamespaceImplementation = (namespace) => {
  const MapImpl = namespace && namespace.impl && namespace.impl.Map;
  return MapImpl && MapImpl.prototype.getImplementation
    ? MapImpl.prototype.getImplementation()
    : undefined;
};

const isPlainObject = (value) => {
  if (Object.prototype.toString.call(value) !== '[object Object]') return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
};

const isBinary = (value) => value instanceof Blob || value instanceof ArrayBuffer
  || ArrayBuffer.isView(value);

/**
 * Copia de datos planos: los estilos se serializan y se descartan las instancias de clases
 * (capas, objetos de OpenLayers o Cesium). Las funciones se conservan salvo en las opciones
 * del motor (`keepFunctions` falso), donde suelen depender de él. Con `keepLayers` las capas
 * se guardan con su captura para recrearlas en el núcleo de destino.
 */
const toPlain = (value, keepFunctions = true, depth = 0, keepLayers = false) => {
  if (value === null || value === undefined) return value;
  if (depth > MAX_DEPTH) return DROP;
  if (typeof value === 'function') return keepFunctions ? value : DROP;
  if (typeof value !== 'object') return value;
  if (value instanceof Style) {
    try {
      return { [STYLE_KEY]: value.serialize() };
    } catch (error) {
      return DROP;
    }
  }
  if (isBinary(value)) return value;
  if (keepLayers && value instanceof Layer) {
    // eslint-disable-next-line no-use-before-define
    const entry = attempt(() => captureLayer(value), DROP);
    return entry === DROP ? DROP : { [LAYER_KEY]: entry };
  }
  if (Array.isArray(value)) {
    return value.map((item) => toPlain(item, keepFunctions, depth + 1, keepLayers))
      .filter((item) => item !== DROP);
  }
  if (!isPlainObject(value)) return DROP;
  return Object.entries(value).reduce((plain, [key, item]) => {
    const copy = toPlain(item, keepFunctions, depth + 1, keepLayers);
    // eslint-disable-next-line no-param-reassign
    if (copy !== DROP) plain[key] = copy;
    return plain;
  }, {});
};

/**
 * Indica si un valor es una capa guardada con `toPlain(..., keepLayers)` que no se ha recreado.
 *
 * @function
 * @param {*} value Valor.
 * @returns {Boolean} Verdadero si es una capa guardada.
 * @public
 */
export const isLayerReference = (value) => isPlainObject(value) && isPlainObject(value[LAYER_KEY]);

/**
 * Inversa de toPlain: los estilos serializados vuelven a ser estilos del núcleo actual y, con
 * `reviveLayer`, las capas guardadas vuelven a ser capas.
 */
const fromPlain = (value, reviveLayer) => {
  if (Array.isArray(value)) return value.map((item) => fromPlain(item, reviveLayer));
  if (isPlainObject(value)) {
    if (isString(value[STYLE_KEY])) return Style.deserialize(value[STYLE_KEY]);
    if (typeof reviveLayer === 'function' && isLayerReference(value)) return reviveLayer(value);
    return Object.entries(value).reduce((copy, [key, item]) => {
      // eslint-disable-next-line no-param-reassign
      copy[key] = fromPlain(item, reviveLayer);
      return copy;
    }, {});
  }
  return value;
};

const attempt = (fn, fallback) => {
  try {
    return fn();
  } catch (error) {
    return fallback;
  }
};

/** Clave con la que está registrada la clase de una instancia en un espacio de nombres. */
const getClassKey = (namespace, instance) => Object.keys(namespace || {})
  .find((key) => namespace[key] === instance.constructor);

const isInternalLayer = (layer) => INTERNAL_LAYERS.includes(layer.name)
  || (isString(layer.name) && layer.name.endsWith('_attributions'))
  || (layer.displayInLayerSwitcher === false && layer.isBase !== true);

const captureStyleList = (styles) => {
  if (!Array.isArray(styles)) return undefined;
  const plain = attempt(() => toPlain(styles));
  return Array.isArray(plain) && plain.length === styles.length ? plain : undefined;
};

const captureFeatureStyles = (layer) => {
  if (typeof layer.getFeatures !== 'function') return undefined;
  const styles = attempt(() => layer.getFeatures().reduce((captured, feature) => {
    const style = attempt(() => feature.getStyle());
    const id = attempt(() => feature.getId());
    if (style instanceof StyleFeature && id !== undefined && id !== null) {
      const plain = toPlain(style);
      if (plain !== DROP) captured.push({ id, style: plain });
    }
    return captured;
  }, []), []);
  return styles.length > 0 ? styles : undefined;
};

const applyFeatureStyles = (layer, featureStyles) => {
  if (!Array.isArray(featureStyles) || typeof layer.getFeatureById !== 'function') return;
  let pending = featureStyles;
  const apply = () => {
    pending = pending.filter(({ id, style }) => {
      const feature = attempt(() => layer.getFeatureById(id));
      if (!feature) return true;
      attempt(() => feature.setStyle(fromPlain(style)));
      return false;
    });
  };
  apply();
  if (pending.length > 0) attempt(() => layer.once(IDEE.evt.LOAD, apply));
};

const stableStringify = (value) => {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (isPlainObject(value)) {
    return `{${Object.keys(value).sort().filter((key) => value[key] !== undefined)
      .map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`)
      .join(',')}}`;
  }
  if (typeof value === 'number') return String(Math.round(value * 1e7) / 1e7);
  return JSON.stringify(value) ?? 'null';
};

const geometryKey = (geometry) => stableStringify(geometry
  ? { type: geometry.type, coordinates: geometry.coordinates }
  : null);

const propertiesKey = (properties) => stableStringify(properties || {});

const hash = (text) => {
  let value = 5381;
  for (let i = 0; i < text.length; i += 1) {
    // eslint-disable-next-line no-bitwise
    value = ((value * 33) ^ text.charCodeAt(i)) >>> 0;
  }
  return `${text.length}:${value}`;
};

const geoJSONFeatures = (layer) => attempt(() => layer.toGeoJSON().features, []) || [];

const fingerprint = (features) => hash(features
  .map((feature) => `${feature.id}|${geometryKey(feature.geometry)}|${propertiesKey(feature.properties)}`)
  .sort()
  .join('\n'));

const isEdited = (layer) => baselines.has(layer)
  && baselines.get(layer) !== fingerprint(geoJSONFeatures(layer));

const whenLoaded = (layer, fn) => {
  if (attempt(() => layer.getImpl().isLoaded(), false) === true) {
    fn();
  } else {
    attempt(() => layer.once(window.IDEE.evt.LOAD, fn));
  }
};

const isGeoPackageTable = (map, layer) => (map.geopackages || [])
  .some((geopackage) => attempt(() => geopackage.getLayers(), []).includes(layer));

/**
 * Empieza a seguir las capas vectoriales del mapa que se cargan desde una fuente (GeoJSON,
 * KML, GPX, WFS, OGC API y tablas de GeoPackage) para saber, al cambiar de implementación,
 * si se han editado. Solo las editadas llevan sus objetos al mapa nuevo; el resto se vuelve
 * a cargar de su fuente.
 *
 * @function
 * @param {IDEE.Map} map Mapa.
 * @public
 */
export const trackLayers = (map) => {
  const track = (layer) => {
    if (!layer || baselines.has(layer)) return;
    const key = getClassKey(window.IDEE.layer, layer);
    if (key === 'LayerGroup') {
      attempt(() => layer.getLayers().forEach(track));
      return;
    }
    if (!SOURCE_VECTORS.includes(key) && !isGeoPackageTable(map, layer)) return;
    whenLoaded(layer, () => {
      if (!baselines.has(layer)) baselines.set(layer, fingerprint(geoJSONFeatures(layer)));
    });
  };
  attempt(() => map.getLayers().forEach(track));
  attempt(() => map.on(window.IDEE.evt.ADDED_LAYER, (layers) => [].concat(layers).forEach(track)));
};

const DEGREE_CODES = ['EPSG:4326', 'EPSG:4979'];

/** Pasa los objetos guardados en EPSG:4326 a la proyección del mapa nuevo. */
const reprojectGeometry = (coordinates, code) => {
  if (!Array.isArray(coordinates)) return coordinates;
  if (typeof coordinates[0] === 'number') {
    return [...reproject(coordinates.slice(0, 2), 'EPSG:4326', code), ...coordinates.slice(2)];
  }
  return coordinates.map((item) => reprojectGeometry(item, code));
};

const toMapGeometry = (geometry, mapCode) => (geometry && !DEGREE_CODES.includes(mapCode)
  ? { ...geometry, coordinates: reprojectGeometry(geometry.coordinates, mapCode) }
  : geometry);

const hasId = (feature) => feature?.id !== undefined && feature?.id !== null;

/**
 * Objetos geográficos de una capa y sus estilos propios como datos planos (GeoJSON en
 * EPSG:4326 con el estilo serializado en `style`), para llevarlos de una implementación a
 * otra. El estilo viaja con su objeto: no depende de que el identificador sobreviva a la
 * recarga de la capa, que en los objetos sin identificador propio cambia en cada carga.
 */
class FeatureSnapshot {
  /**
   * Estilo propio serializado de un objeto geográfico.
   *
   * @param {IDEE.Feature} feature Objeto geográfico.
   * @returns {Object|undefined} Estilo serializado; undefined si no tiene estilo propio.
   */
  static styleOf(feature) {
    const style = attempt(() => feature.getStyle());
    if (!(style instanceof StyleFeature)) return undefined;
    const plain = attempt(() => toPlain(style), DROP);
    return plain === DROP ? undefined : plain;
  }

  /**
   * Indica si algún objeto de la capa tiene estilo propio.
   *
   * @param {IDEE.layer.Vector} layer Capa.
   * @returns {Boolean} Verdadero si alguno lo tiene.
   */
  static hasOwnStyles(layer) {
    return attempt(() => layer.getFeatures()
      .some((feature) => attempt(() => feature.getStyle()) instanceof StyleFeature), false);
  }

  /**
   * Captura los objetos geográficos de una capa con sus estilos propios.
   *
   * @param {IDEE.layer.Vector} layer Capa.
   * @returns {Array<Object>} Objetos capturados.
   */
  static capture(layer) {
    const facades = attempt(() => layer.getFeatures(), []);
    return geoJSONFeatures(layer).map((feature, index) => {
      const style = FeatureSnapshot.styleOf(facades[index]);
      return style ? { ...feature, style } : feature;
    });
  }

  /**
   * Crea con el núcleo actual el objeto geográfico de un objeto capturado, ya con su estilo
   * propio, para que la capa no le aplique el suyo al añadirlo.
   *
   * @param {Object} item Objeto capturado.
   * @param {String} mapCode Proyección del mapa.
   * @returns {IDEE.Feature} Objeto geográfico.
   */
  static toFeature(item, mapCode) {
    const { style, ...feature } = item;
    const facade = new window.IDEE.Feature(
      feature.id,
      { ...feature, geometry: toMapGeometry(feature.geometry, mapCode) },
    );
    if (style) attempt(() => facade.setStyle(fromPlain(style)));
    return facade;
  }

  /**
   * Añade los objetos capturados a una capa que no tiene fuente propia.
   *
   * @param {IDEE.layer.Vector} layer Capa.
   * @param {Array<Object>} items Objetos capturados.
   * @param {String} mapCode Proyección del mapa.
   */
  static addTo(layer, items, mapCode) {
    if (!Array.isArray(items) || items.length === 0) return;
    attempt(() => layer.addFeatures(items.map((item) => FeatureSnapshot.toFeature(item, mapCode))));
  }

  /**
   * Lleva los objetos capturados a una capa que vuelve a cargar su fuente: en cuanto carga,
   * empareja sus objetos con los capturados, cambia en su sitio la geometría, los atributos
   * y el estilo de los emparejados (así conservan sus estilos de origen, como los del KML),
   * quita los que ya no estaban y añade los nuevos.
   *
   * @param {IDEE.layer.Vector} layer Capa.
   * @param {Array<Object>} items Objetos capturados.
   * @param {String} mapCode Proyección del mapa.
   */
  static mergeInto(layer, items, mapCode) {
    if (!Array.isArray(items)) return;
    whenLoaded(layer, () => {
      const facades = attempt(() => layer.getFeatures(), []);
      const geojson = geoJSONFeatures(layer);
      baselines.set(layer, fingerprint(geojson));
      const loaded = facades.map((facade, index) => ({
        facade, id: attempt(() => facade.getId()), feature: geojson[index] || {},
      }));
      const { pairs, free } = FeatureSnapshot.match(loaded, items);
      const removed = [];
      loaded.forEach(({ facade, feature }, index) => {
        if (pairs.has(index)) {
          FeatureSnapshot.update(facade, feature, items[pairs.get(index)], mapCode);
        } else {
          removed.push(facade);
        }
      });
      if (removed.length > 0) attempt(() => layer.removeFeatures(removed));
      FeatureSnapshot.addTo(layer, [...free].map((index) => items[index]), mapCode);
    });
  }

  /**
   * Empareja los objetos cargados con los capturados: primero por identificador, después
   * por geometría y atributos y, por último, solo por geometría (los atributos que añade
   * cada implementación al leer un KML no coinciden).
   *
   * @param {Array<Object>} loaded Objetos cargados ({ id, feature }).
   * @param {Array<Object>} items Objetos capturados.
   * @returns {{pairs: Map<Number, Number>, free: Set<Number>}} Índice capturado de cada
   * índice cargado e índices capturados sin pareja.
   */
  static match(loaded, items) {
    const pairs = new Map();
    const free = new Set(items.keys());
    const byId = new Map(items
      .flatMap((item, index) => (hasId(item) ? [[String(item.id), index]] : [])));
    loaded.forEach(({ id }, index) => {
      const target = hasId({ id }) ? byId.get(String(id)) : undefined;
      if (target !== undefined && free.has(target)) {
        pairs.set(index, target);
        free.delete(target);
      }
    });
    const pairBy = (keyOf) => {
      const candidates = new Map();
      free.forEach((target) => {
        const key = keyOf(items[target]);
        candidates.set(key, [...(candidates.get(key) || []), target]);
      });
      loaded.forEach(({ feature }, index) => {
        if (pairs.has(index)) return;
        const target = (candidates.get(keyOf(feature)) || []).find((item) => free.has(item));
        if (target !== undefined) {
          pairs.set(index, target);
          free.delete(target);
        }
      });
    };
    pairBy((feature) => `${geometryKey(feature.geometry)}|${propertiesKey(feature.properties)}`);
    pairBy((feature) => geometryKey(feature.geometry));
    return { pairs, free };
  }

  /**
   * Cambia en su sitio un objeto cargado para que quede como el capturado.
   *
   * @param {IDEE.Feature} facade Objeto cargado.
   * @param {Object} current Su GeoJSON en EPSG:4326.
   * @param {Object} item Objeto capturado.
   * @param {String} mapCode Proyección del mapa.
   */
  static update(facade, current, item, mapCode) {
    if (geometryKey(current.geometry) !== geometryKey(item.geometry)) {
      attempt(() => facade.setGeometry(toMapGeometry(item.geometry, mapCode)));
    }
    if (propertiesKey(current.properties) !== propertiesKey(item.properties)) {
      const cleared = Object.keys(current.properties || {})
        .reduce((attributes, key) => ({ ...attributes, [key]: undefined }), {});
      attempt(() => facade.setAttributes({ ...cleared, ...item.properties }));
    }
    if (item.style) attempt(() => facade.setStyle(fromPlain(item.style)));
  }
}

/**
 * Objetos de una capa cargada desde una fuente que hay que llevar al mapa nuevo: todos si
 * se ha editado o si alguno tiene estilo propio; ninguno si está como se cargó.
 */
const captureSourceFeatures = (layer) => (isEdited(layer) || FeatureSnapshot.hasOwnStyles(layer)
  ? FeatureSnapshot.capture(layer)
  : undefined);

const captureLayerState = (layer) => {
  const state = {
    visible: attempt(() => layer.isVisible(), true),
    opacity: attempt(() => layer.getOpacity()),
    zIndex: attempt(() => layer.getZIndex()),
    legend: layer.legend,
    isBase: layer.isBase,
    displayInLayerSwitcher: layer.displayInLayerSwitcher,
  };
  if (typeof layer.getStyles === 'function') {
    state.styles = attempt(() => toPlain(layer.getStyles()));
  }
  // Los KML y KMZ traen sus propios estilos: no se pisan con el que tengan aplicado
  if (typeof layer.getStyle === 'function' && !['KML', 'KMZ'].includes(layer.type)) {
    const style = attempt(() => layer.getStyle());
    if (style instanceof Style) state.style = toPlain(style);
    const predefinedStyles = captureStyleList(layer.predefinedStyles);
    if (predefinedStyles) state.predefinedStyles = predefinedStyles;
  }
  return state;
};

const applyLayerState = (target, layerState, withZIndex) => {
  const layer = target;
  attempt(() => {
    if (layerState.legend !== undefined) layer.legend = layerState.legend;
  });
  attempt(() => {
    if (layerState.displayInLayerSwitcher !== undefined) {
      layer.displayInLayerSwitcher = layerState.displayInLayerSwitcher;
    }
  });
  if (withZIndex && !layerState.isBase && typeof layerState.zIndex === 'number') {
    attempt(() => layer.setZIndex(layerState.zIndex));
  }
  // La opacidad se aplica después de crear: Cesium toma `opacity: 0` como 1
  if (typeof layerState.opacity === 'number') attempt(() => layer.setOpacity(layerState.opacity));
  if (layerState.styles && typeof layer.setStyles === 'function') {
    attempt(() => layer.setStyles(fromPlain(layerState.styles)));
  }
  if (layerState.style && typeof layer.setStyle === 'function') {
    attempt(() => layer.setStyle(fromPlain(layerState.style)));
  }
  if (Array.isArray(layerState.predefinedStyles) && Array.isArray(layer.predefinedStyles)) {
    attempt(() => {
      layer.predefinedStyles = fromPlain(layerState.predefinedStyles);
    });
  }
};

const captureLayer = (layer) => {
  const key = getClassKey(window.IDEE.layer, layer) || layer.type;
  const parameters = Object.values(layer.constructorParameters || {}).slice(0, 3);
  const args = parameters.map((arg, index) => {
    const plain = toPlain(arg, index < 2);
    return plain === DROP ? undefined : plain;
  });
  const contextToken = parameters[2]?.contextToken;
  if (key === 'DataIDEE' && typeof contextToken === 'function') {
    args[2] = { ...args[2], contextToken };
  }
  const entry = {
    key,
    params: args,
    state: captureLayerState(layer),
  };
  if (key === 'Vector') {
    entry.features = FeatureSnapshot.capture(layer);
  } else if (SOURCE_VECTORS.includes(key)) {
    const features = captureSourceFeatures(layer);
    if (features) entry.features = features;
  } else {
    const featureStyles = captureFeatureStyles(layer);
    if (featureStyles) entry.state.featureStyles = featureStyles;
  }
  if (key === 'LayerGroup') {
    entry.children = layer.getLayers().map(captureLayer);
  }
  return entry;
};

const captureGeoPackage = (geopackage) => {
  const json = toPlain(geopackage.toJSON());
  const tables = Object.keys(json.properties?.tables || {}).reduce((states, tableName) => {
    const layer = attempt(() => geopackage.getLayer(tableName), null);
    if (layer) {
      const features = captureSourceFeatures(layer);
      // eslint-disable-next-line no-param-reassign
      states[tableName] = features
        ? { ...captureLayerState(layer), features }
        : captureLayerState(layer);
    }
    return states;
  }, {});
  return { json, tables };
};

const captureSection = (section) => ({
  section: {
    idSection: section.idSection,
    title: section.title,
    collapsed: section.collapsed,
    order: section.order,
    zIndex: attempt(() => section.getZIndex()),
  },
  children: section.getChildren().map((child) => (child instanceof Section
    ? captureSection(child)
    : captureLayer(child))),
});

/**
 * Captura el estado del mapa con el código de su propio núcleo. Hay que hacerlo antes de
 * destruirlo (destroy quita las capas y revoca las URL locales de los KMZ).
 *
 * @function
 * @param {IDEE.Map} map Mapa actual.
 * @returns {Object} Estado independiente de la implementación.
 * @public
 */
export const captureState = (map) => {
  const registry = getRegistry();
  const implementation = map.getImplementation();
  const projection = map.getProjection();
  registry.views[implementation] = {
    projection: `${projection.code}*${projection.units}`,
    minZoom: attempt(() => map.getMinZoom()),
    maxZoom: attempt(() => map.getMaxZoom()),
  };

  const geopackages = map.geopackages || [];
  const geopackageLayers = geopackages
    .flatMap((geopackage) => attempt(() => geopackage.getLayers(), []));
  const ownerLayers = [...map.getPlugins(), ...map.getControls()]
    .filter((owner) => typeof owner.getImplementationLayers === 'function')
    .flatMap((owner) => attempt(() => owner.getImplementationLayers(), []) || []);
  const layers = map.getLayers()
    .filter((layer) => !isInternalLayer(layer)
      && !ownerLayers.includes(layer)
      && !geopackageLayers.includes(layer)
      && !attempt(() => layer.getSection(), null)
      && !(typeof layer.getWMCParent === 'function' && attempt(() => layer.getWMCParent(), null)))
    .map(captureLayer);

  // Controles del núcleo: los de los plugins los vuelve a crear su plugin
  const coreControls = Object.values(window.IDEE.control || {})
    .filter((value) => typeof value === 'function' && value.NAME)
    .map((value) => value.NAME);
  const pluginControls = map.getPlugins().flatMap((plugin) => plugin.controls || []);
  const captureOptions = (owner) => {
    const ownOptions = typeof owner.getImplementationOptions === 'function';
    const options = ownOptions
      ? attempt(() => owner.getImplementationOptions(), owner.options)
      : owner.options;
    return toPlain(options || {}, true, 0, ownOptions);
  };
  const controls = map.getControls()
    .filter((control) => !control.parentPlugin && !pluginControls.includes(control)
      && coreControls.includes(control.name))
    .map((control) => ({ name: control.name, options: captureOptions(control) }));
  const plugins = map.getPlugins().map((plugin) => ({
    key: getClassKey(window.IDEE.plugin, plugin)
      || getClassKey(window.M && window.M.plugin, plugin),
    name: plugin.name,
    options: captureOptions(plugin),
  }));

  // Lo aparcado en cambios anteriores se suma, sin repetir lo que ya está en el mapa
  const layerId = (entry) => {
    const [userParameters] = entry.params;
    return [entry.key, userParameters && userParameters.name, entry.state.legend].join('|');
  };
  const layerIds = layers.map(layerId);
  const parkedLayers = registry.parked.layers.filter((entry) => !layerIds.includes(layerId(entry)));
  const sections = map.getSections().map(captureSection);
  const packages = geopackages.map(captureGeoPackage);
  return {
    implementation,
    view: getViewState(map),
    bgColorContainer: attempt(() => map.getBGColorContainer()),
    layers: [...layers, ...parkedLayers]
      .sort((a, b) => (a.state.zIndex || 0) - (b.state.zIndex || 0)),
    projection: projection.code,
    sections: [
      ...sections,
      ...(registry.parked.sections || [])
        .filter((entry) => !sections
          .some((section) => section.section.title === entry.section.title)),
    ],
    geopackages: [
      ...packages,
      ...(registry.parked.geopackages || [])
        .filter((entry) => !packages
          .some((geopackage) => geopackage.json.name === entry.json.name)),
    ],
    controls: [
      ...controls,
      ...registry.parked.controls
        .filter((entry) => !controls.some((control) => control.name === entry.name)),
    ],
    plugins: [
      ...plugins,
      ...registry.parked.plugins
        .filter((entry) => !plugins.some((plugin) => plugin.name === entry.name)),
    ],
  };
};

const sameUnits = (from, to) => from === to
  || (DEGREE_CODES.includes(from) && DEGREE_CODES.includes(to));

/** Pasa una extensión [minX, minY, maxX, maxY] de una proyección a otra. */
const reprojectExtent = (extent, from, to) => {
  const [minX, minY] = reproject([extent[0], extent[1]], from, to);
  const [maxX, maxY] = reproject([extent[2], extent[3]], from, to);
  return [minX, minY, maxX, maxY];
};

/**
 * Copia de unos parámetros de capa con su maxExtent en las unidades del mapa nuevo
 * (OpenLayers suele trabajar en metros y Cesium en grados).
 */
const withMapExtent = (params, from, to) => {
  if (!isObject(params) || !from || sameUnits(from, to)) return params;
  const { maxExtent } = params;
  if (!Array.isArray(maxExtent) || maxExtent.length !== 4
    || !maxExtent.every((value) => Number.isFinite(Number(value)))) {
    return params;
  }
  const source = DEGREE_CODES.includes(from) ? 'EPSG:4326' : from;
  const target = DEGREE_CODES.includes(to) ? 'EPSG:4326' : to;
  return { ...params, maxExtent: reprojectExtent(maxExtent.map(Number), source, target) };
};

/**
 * Reconstruye el mapa con el código del núcleo actual (el de destino). Lo que no se puede
 * crear o añadir aquí se aparca en el registro para el próximo cambio.
 *
 * @function
 * @param {Object} state Estado capturado con captureState.
 * @param {HTMLElement} container Contenedor del mapa.
 * @returns {IDEE.Map} Mapa nuevo.
 * @public
 */
export const restoreState = (state, container) => {
  const { IDEE } = window;
  const registry = getRegistry();
  const implementation = getNamespaceImplementation(IDEE);
  const own = registry.views[implementation] || {};
  const parked = {
    layers: [], controls: [], plugins: [], sections: [], geopackages: [],
  };
  const created = [];

  const params = { container: container.id, layers: [], controls: [] };
  if (implementation !== 'cesium') {
    params.projection = own.projection || IDEE.config.DEFAULT_PROJ;
    if (own.minZoom !== undefined) params.minZoom = own.minZoom;
    if (own.maxZoom !== undefined) params.maxZoom = own.maxZoom;
  }
  const code = isString(params.projection) ? params.projection.split('*')[0] : 'EPSG:4326';
  const bbox = toMapBbox(state.view, code);
  if (bbox) params.bbox = bbox;
  if (state.bgColorContainer) params.bgColorContainer = state.bgColorContainer;

  const map = IDEE.map(params);
  applyViewState(map, state.view);
  const mapCode = map.getProjection().code;

  const buildLayer = (entry) => {
    const LayerClass = IDEE.layer[entry.key];
    if (typeof LayerClass !== 'function') throw new Error(`${entry.key} no disponible`);
    const [userParameters, options, vendorOptions] = fromPlain(entry.params)
      .map((values) => withMapExtent(values, state.projection, mapCode));
    let layer;
    if (entry.key === 'LayerGroup' && !isString(userParameters)) {
      const layers = (entry.children || []).map((child) => {
        try {
          return buildLayer(child);
        } catch (error) {
          parked.layers.push(child);
          return null;
        }
      }).filter((child) => child !== null);
      layer = new LayerClass({ ...(userParameters || {}), layers }, options, vendorOptions);
    } else {
      layer = new LayerClass(userParameters, options, vendorOptions);
    }
    created.push([layer, entry]);
    return layer;
  };

  const buildSection = (entry) => new Section({
    ...entry.section,
    children: entry.children.map((child) => {
      if (child.section) return buildSection(child);
      try {
        return buildLayer(child);
      } catch (error) {
        parked.layers.push(child);
        return null;
      }
    }).filter((child) => child !== null),
  });

  state.layers.forEach((entry) => {
    try {
      const layer = buildLayer(entry);
      map.addLayers(layer);
      if (!map.getLayers().includes(layer) && !map.getLayerGroup().includes(layer)) {
        throw new Error(`${entry.key} no se pudo añadir`);
      }
    } catch (error) {
      parked.layers.push(entry);
    }
  });
  state.sections.forEach((entry) => {
    try {
      map.addSections(buildSection(entry));
    } catch (error) {
      parked.sections.push(entry);
    }
  });
  (state.geopackages || []).forEach((entry) => {
    try {
      const geopackage = new IDEE.layer.GeoPackage(fromPlain(entry.json));
      geopackage.once(IDEE.evt.LOAD_LAYERS, () => {
        Object.entries(entry.tables || {}).forEach(([tableName, tableState]) => {
          const layer = geopackage.getLayer(tableName);
          if (!layer) return;
          applyLayerState(layer, tableState, true);
          FeatureSnapshot.mergeInto(layer, tableState.features, mapCode);
          attempt(() => layer.setVisible(tableState.visible !== false));
        });
      });
      map.addLayers(geopackage);
    } catch (error) {
      parked.geopackages.push(entry);
    }
  });

  created.forEach(([layer, entry]) => {
    const layerState = entry.state || {};
    applyLayerState(layer, layerState, state.layers.includes(entry));
    if (entry.key === 'Vector') {
      FeatureSnapshot.addTo(layer, entry.features, mapCode);
    } else {
      FeatureSnapshot.mergeInto(layer, entry.features, mapCode);
    }
    applyFeatureStyles(layer, layerState.featureStyles);
    attempt(() => layer.setVisible(layerState.visible !== false));
  });

  const reviveLayer = (reference) => attempt(() => {
    const entry = reference[LAYER_KEY];
    const layer = buildLayer(entry);
    applyLayerState(layer, entry.state || {}, false);
    return layer;
  }, reference);

  state.controls.forEach((entry) => {
    const ControlClass = Object.values(IDEE.control || {})
      .find((value) => typeof value === 'function' && value.NAME === entry.name);
    if (!ControlClass) {
      parked.controls.push(entry);
      return;
    }
    try {
      const control = new ControlClass(fromPlain(entry.options, reviveLayer));
      const existing = map.getControls(entry.name);
      if (existing.length > 0) map.removeControls(existing);
      map.addControls(control);
    } catch (error) {
      parked.controls.push(entry);
    }
  });

  state.plugins.forEach((entry) => {
    const PluginClass = entry.key ? IDEE.plugin[entry.key] : undefined;
    if (typeof PluginClass !== 'function') {
      parked.plugins.push(entry);
      return;
    }
    let plugin;
    try {
      plugin = new PluginClass(fromPlain(entry.options, reviveLayer));
      map.addPlugin(plugin);
    } catch (error) {
      // eslint-disable-next-line no-console
      console.warn(error);
    }
    if (!plugin || !map.getPlugins().includes(plugin)) {
      parked.plugins.push(entry);
      attempt(() => plugin && plugin.destroy());
    }
  });

  registry.parked = parked;
  return map;
};
