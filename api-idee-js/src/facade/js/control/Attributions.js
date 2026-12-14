/**
 * @module IDEE/control/Attributions
 */
import 'assets/css/controls/attributions';
import attributionsTemplate from 'templates/attributions';
import myhelp from 'templates/attributionshelp';
import * as EventType from 'IDEE/event/eventtype';
import AttributionsImpl from 'impl/control/Attributions';
import Control from './Control';
import { compileSync as compileTemplate } from '../util/Template';
import { getValue } from '../i18n/language';
import { INTERSECT } from '../filter/Module';
import {
  isUndefined, isNullOrEmpty, isObject, isBoolean, isString, isFunction, isArray,
} from '../util/Utils';
import Feature from '../feature/Feature';
import GeoJSON from '../layer/GeoJSON';
import KML from '../layer/KML';
import KMZ from '../layer/KMZ';
import Vector from '../layer/Vector';
import Exception from '../exception/exception';
import * as Position from '../ui/position';

/**
 * Patrón de las atribuciones de texto que contienen HTML.
 * @const
 * @type {RegExp}
 */
const HTML_PATTERN = /<[a-z][\s\S]*>/i;

/**
 * Evento de la implementación que avisa de cambios en las atribuciones nativas.
 * @const
 * @type {String}
 */
const NATIVE_ATTRIBUTIONS = 'nativeattributions';

/**
 * Identificador de las atribuciones nativas que no pertenecen a ninguna capa de fachada.
 * @const
 * @type {String}
 */
const NATIVE_ID = 'm-attributions-native';

/**
 * Capas de las reglas de atribución del IGN.
 * @const
 * @type {Array<String>}
 */
const IGN_RULE_LAYERS = ['OI.OrthoimageCoverage', 'EL.GridCoverageDSM', 'IGNBaseTodo', 'LC.LandCoverSurfaces'];

/**
 * Atribución del Sistema Cartográfico Nacional.
 * @const
 * @type {Object}
 */
const SCNE = { name: 'Sistema Cartográfico Nacional', url: 'http://www.scne.es/' };

/**
 * Clases de las capas de atribuciones por zona según el tipo de fichero.
 * @const
 * @type {Object}
 */
const ZONE_LAYER_TYPES = { geojson: GeoJSON, kml: KML, kmz: KMZ };

/**
 * Envuelve una función para que un error suyo no corte a quien la llama (el mapa al
 * añadir capas, una capa al cambiar su visibilidad, el pintado del motor): el error se
 * notifica aparte, como promesa rechazada.
 * @param {Function} callback Función.
 * @returns {Function} Función protegida.
 */
const isolated = (callback) => (...args) => {
  try {
    return callback(...args);
  } catch (error) {
    Promise.reject(error);
    return undefined;
  }
};

/**
 * Atribución del panel: normaliza cualquier origen (capa, collectionsAttributions o API)
 * a un objeto con identificador, sin modificar el original, y decide cómo se pinta.
 */
class AttributionEntry {
  /**
   * Identificador para una atribución que no lo trae.
   * @returns {String} Identificador.
   */
  static generateId() {
    return window.crypto.randomUUID
      ? window.crypto.randomUUID() : `attribution_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  }

  /**
   * Atribución con identificador: una cadena se convierte en {attribuccion, id} y un objeto
   * sin identificador se copia con uno nuevo (o con su idLayer).
   * @param {String|Object} attribution Atribución.
   * @param {String} [id] Identificador que se aplica (el de la capa).
   * @returns {Object} Atribución.
   */
  static normalize(attribution, id) {
    if (isString(attribution)) {
      return { attribuccion: attribution, id: id ?? AttributionEntry.generateId() };
    }
    if (!isNullOrEmpty(id)) return { ...attribution, id };
    if (isNullOrEmpty(attribution.id)) {
      return { ...attribution, id: attribution.idLayer ?? AttributionEntry.generateId() };
    }
    return attribution;
  }

  /**
   * Atribución de una capa, con el identificador de la capa y, si es un objeto sin
   * nombre, el nombre de la capa.
   * @param {IDEE.layer.Layer} layer Capa.
   * @returns {Object|null} Atribución, o null si la capa no tiene.
   */
  static fromLayer(layer) {
    const { attribution } = layer;
    if (!attribution || layer.name === '__draw__') return null;
    const named = isString(attribution) ? attribution
      : { ...attribution, name: attribution.name ?? layer.name };
    return AttributionEntry.normalize(named, layer.idLayer);
  }

  /**
   * Cómo se pinta una atribución: 'html' (texto con HTML), 'collection' (lista de HTML)
   * o 'content' (texto o enlace con nombre, descripción y url).
   * @param {Object} entry Atribución normalizada.
   * @returns {String} Tipo.
   */
  static kind(entry) {
    if (isString(entry.attribuccion) && HTML_PATTERN.test(entry.attribuccion)) return 'html';
    if (isArray(entry.collectionsAttributions)) return 'collection';
    return 'content';
  }
}

/**
 * Atribuciones del panel sin repetir (por identificador), indicando cuáles proceden de
 * capas, y visibilidad de cada identificador.
 */
class AttributionRegistry {
  constructor() {
    this.entries_ = [];
    this.layerIds_ = new Set();
    this.visibility_ = new Map();
  }

  /**
   * Atribuciones guardadas, en orden.
   * @returns {Array<Object>} Atribuciones.
   */
  get entries() {
    return this.entries_;
  }

  /**
   * Guarda una atribución si no hay otra con su identificador.
   * @param {String|Object} attribution Atribución.
   * @param {Boolean} [fromLayer=false] Procede de una capa.
   * @returns {Object|null} Atribución guardada, o null si ya existía.
   */
  add(attribution, fromLayer = false) {
    const entry = AttributionEntry.normalize(attribution);
    if (this.entries_.some(({ id }) => id === entry.id)) return null;
    this.entries_.push(entry);
    if (fromLayer) this.layerIds_.add(entry.id);
    return entry;
  }

  /**
   * Quita las atribuciones con un identificador o un nombre.
   * @param {String} idOrName Identificador o nombre.
   * @returns {Array<Object>} Atribuciones quitadas.
   */
  remove(idOrName) {
    const removed = this.entries_.filter(({ id, name }) => id === idOrName || name === idOrName);
    this.entries_ = this.entries_.filter((entry) => !removed.includes(entry));
    removed.forEach(({ id }) => this.layerIds_.delete(id));
    return removed;
  }

  /**
   * Sustituye todas las atribuciones.
   * @param {Array<String|Object>} attributions Atribuciones.
   */
  replace(attributions) {
    this.entries_ = (attributions ?? []).map((item) => AttributionEntry.normalize(item));
    const ids = new Set(this.entries_.map(({ id }) => id));
    [...this.layerIds_].filter((id) => !ids.has(id)).forEach((id) => this.layerIds_.delete(id));
  }

  /**
   * Indica si la atribución con ese identificador procede de una capa.
   * @param {String} id Identificador.
   * @returns {Boolean} Verdadero si procede de una capa.
   */
  isLayerEntry(id) {
    return this.layerIds_.has(id);
  }

  /**
   * Atribuciones que no proceden de capas.
   * @returns {Array<Object>} Atribuciones.
   */
  manual() {
    return this.entries_.filter(({ id }) => !this.layerIds_.has(id));
  }

  /**
   * Guarda la visibilidad de un identificador.
   * @param {String} id Identificador.
   * @param {Boolean} visible Visibilidad.
   */
  setVisible(id, visible) {
    this.visibility_.set(id, visible !== false);
  }

  /**
   * Visibilidad de un identificador; visible si no se conoce.
   * @param {String} id Identificador.
   * @returns {Boolean} Visibilidad.
   */
  isVisible(id) {
    return this.visibility_.get(id) ?? true;
  }

  /**
   * Olvida la visibilidad de un identificador.
   * @param {String} id Identificador.
   */
  forgetVisibility(id) {
    this.visibility_.delete(id);
  }
}

/**
 * Decide qué atribuciones se muestran según el zoom, la escala y la extensión del mapa:
 * reglas del IGN, ficheros de atribuciones por zona, atribución por defecto y
 * atribuciones nativas de la implementación.
 */
class AttributionResolver {
  /**
   * @param {Object} settings Opciones del control (scale_, defaultAttribution_,
   * defaultURL_, attributionParam_, urlParam_).
   */
  constructor(settings) {
    this.settings_ = settings;
  }

  /**
   * Estado del mapa para pintar: zoom, si está por debajo de la escala y su extensión.
   * @param {IDEE.Map} map Mapa.
   * @returns {Object} Estado {map, zoom, below, bbox}.
   */
  context(map) {
    const { scale_: scale } = this.settings_;
    const below = map.getScale() <= scale;
    return {
      map, zoom: map.getZoom(), below, bbox: below ? this.bboxGeometry(map) : null,
    };
  }

  /**
   * Indica si una atribución o capa tiene regla del IGN (por su nombre).
   * @param {Object} layer Atribución o capa.
   * @returns {Boolean} Verdadero si la tiene.
   */
  hasIgnRule(layer) {
    return IGN_RULE_LAYERS.includes(layer?.name);
  }

  /**
   * Atribuciones de las reglas del IGN.
   * @param {Object} layer Atribución o capa.
   * @param {Number} zoom Zoom.
   * @param {IDEE.Map} map Mapa.
   * @returns {Array<Object>|Boolean} Atribuciones, o false si no hay regla.
   */
  ignRule(layer, zoom, map) {
    const isHybrid = map.getLayers().some((l) => l.type === 'WMTS' && !l.displayInLayerSwitcher
      && l.name === 'OI.OrthoimageCoverage');
    const name = layer?.name;
    const { defaultURL_: defaultURL } = this.settings_;
    if (name === 'OI.OrthoimageCoverage' || isHybrid) {
      return zoom < 14 ? [{ name: 'Copernicus Sentinel 2019', url: 'https://sentinel.esa.int/web/sentinel/home' }] : [{ ...SCNE }];
    }
    if (name === 'IGNBaseTodo' || name === 'EL.GridCoverageDSM') return [{ ...SCNE }];
    if (name === 'LC.LandCoverSurfaces') {
      return zoom < 14 ? [{ name: 'CORINE-Land Cover. Instituto Geográfico Nacional', url: defaultURL }] : [{ ...SCNE }];
    }
    return false;
  }

  /**
   * Geometría GeoJSON con la extensión del mapa, en su proyección.
   * @param {IDEE.Map} map Mapa.
   * @returns {Object} Geometría.
   */
  bboxGeometry(map) {
    const { x, y } = map.getBbox();
    return {
      type: 'Polygon',
      coordinates: [[
        [x.min, y.min], [x.min, y.max], [x.max, y.max], [x.max, y.min], [x.min, y.min],
      ]],
    };
  }

  /**
   * Objeto geográfico con la extensión del mapa.
   * @param {IDEE.Map} map Mapa.
   * @returns {IDEE.Feature} Objeto geográfico.
   */
  bboxFeature(map) {
    return new Feature('bbox_feature', {
      type: 'Feature', properties: {}, geometry: this.bboxGeometry(map),
    });
  }

  /**
   * Atribuciones de los objetos geográficos que cortan una extensión, sin repetir.
   * @param {Array<IDEE.Feature>} features Objetos geográficos.
   * @param {Object} bbox Extensión: geometría GeoJSON u objeto geográfico.
   * @returns {Array<Object>} Atribuciones {name, url}.
   */
  zoneAttributions(features, bbox) {
    const { attributionParam_, urlParam_, defaultURL_ } = this.settings_;
    return INTERSECT(bbox).execute(features).map((feature) => ({
      name: feature.getAttribute(attributionParam_) || '',
      url: feature.getAttribute(urlParam_) || defaultURL_,
    })).filter((element, index, array) => array.findIndex((other) => other.name === element.name
      && other.url === element.url) === index);
  }

  /**
   * Atribuciones que se pintan para una atribución de contenido: la regla del IGN o la
   * propia y, por debajo de la escala, las de las zonas de su capa de atribuciones.
   * @param {Object} entry Atribución.
   * @param {Object} context Estado del mapa (context).
   * @param {IDEE.layer.Vector} [zoneLayer] Capa de atribuciones por zona.
   * @returns {Array<Object>} Atribuciones.
   */
  entryAttributions(entry, context, zoneLayer) {
    const rule = this.hasIgnRule(entry) ? this.ignRule(entry, context.zoom, context.map) : false;
    const attributions = rule || [entry];
    if (!zoneLayer || !context.below) return attributions;
    return attributions.concat(this.zoneAttributions(zoneLayer.getFeatures(), context.bbox));
  }

  /**
   * Atribuciones del mapa: por debajo de la escala, las de las zonas visibles; si no hay
   * ninguna, la atribución por defecto.
   * @param {Object} context Estado del mapa (context).
   * @param {IDEE.layer.Vector} [zoneLayer] Capa de atribuciones por zona del mapa.
   * @returns {Array<Object>} Atribuciones {name, url}.
   */
  mapAttributions(context, zoneLayer) {
    const { defaultAttribution_, defaultURL_ } = this.settings_;
    const zones = zoneLayer && context.below
      ? this.zoneAttributions(zoneLayer.getFeatures(), context.bbox) : [];
    if (zones.length > 0 || !isString(defaultAttribution_) || isNullOrEmpty(defaultAttribution_)) {
      return zones;
    }
    return [{ name: defaultAttribution_, url: defaultURL_ }];
  }

  /**
   * Atribuciones nativas agrupadas por capa, sin repetir y sin las de las capas que
   * declaran su propia atribución.
   * @param {Array<Object>} natives Atribuciones {html, layer} de la implementación.
   * @returns {Array<Object>} Grupos {id, html}.
   */
  nativeAttributions(natives) {
    const shown = new Set();
    return (natives ?? []).reduce((groups, { html, layer }) => {
      if (isNullOrEmpty(html) || shown.has(html) || layer?.attribution) return groups;
      shown.add(html);
      const id = layer?.idLayer ?? NATIVE_ID;
      const group = groups.find((item) => item.id === id);
      if (group) {
        group.html.push(html);
        return groups;
      }
      return [...groups, { id, html: [html] }];
    }, []);
  }
}

/**
 * DOM del panel: texto escapado, enlaces, HTML de confianza (atribuciones con HTML y
 * nativas) y accesibilidad.
 */
class AttributionsView {
  /**
   * @param {HTMLElement} element Contenedor de las atribuciones.
   * @param {Object} settings Opciones del control (order, urlAttribute).
   */
  constructor(element, settings) {
    this.element_ = element;
    this.settings_ = settings;
  }

  /**
   * Texto con las entidades HTML resueltas, sin interpretar etiquetas.
   * @param {String} value Texto.
   * @returns {String} Texto.
   */
  static decode(value) {
    const textarea = document.createElement('textarea');
    textarea.innerHTML = String(value ?? '');
    return textarea.value;
  }

  /**
   * Enlace (o párrafo, sin url) con un texto.
   * @param {String} url URL.
   * @param {String} text Texto.
   * @returns {HTMLElement} Elemento.
   */
  createLink(url, text) {
    const link = document.createElement(url ? 'a' : 'p');
    if (url) {
      link.href = url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
    }
    link.setAttribute('tabindex', this.settings_.order);
    link.textContent = text;
    link.title = text;
    return link;
  }

  /**
   * Contenedor de una atribución.
   * @param {String} tag Etiqueta.
   * @param {String} id Identificador.
   * @param {Array<String>} [classNames=[]] Clases adicionales.
   * @returns {HTMLElement} Elemento.
   */
  createEntry(tag, id, classNames = []) {
    const element = document.createElement(tag);
    if (!isNullOrEmpty(id)) element.id = id;
    element.classList.add('attributionElements', ...classNames);
    return element;
  }

  /**
   * Quita todas las atribuciones.
   */
  clear() {
    this.element_.querySelectorAll('.attributionElements').forEach((child) => child.remove());
  }

  /**
   * Elementos con un identificador.
   * @param {String} id Identificador.
   * @returns {Array<HTMLElement>} Elementos.
   */
  find(id) {
    if (isNullOrEmpty(id)) return [];
    return [...this.element_.querySelectorAll(`[id="${window.CSS.escape(String(id))}"]`)];
  }

  /**
   * Muestra u oculta los elementos con un identificador.
   * @param {String} id Identificador.
   * @param {Boolean} visible Visibilidad.
   */
  setDisplay(id, visible) {
    this.find(id).forEach((element) => {
      // eslint-disable-next-line no-param-reassign
      element.style.display = visible ? '' : 'none';
    });
  }

  /**
   * Añade una atribución de contenido: el nombre de la primera en negrita y un enlace
   * por atribución con su descripción, o su nombre y urlAttribute, o su texto.
   * @param {Array<Object>} attributions Atribuciones.
   * @param {String} [id] Identificador del elemento; por defecto, el de la primera.
   * @returns {HTMLElement|null} Elemento.
   */
  addEntry(attributions, id = attributions?.[0]?.id) {
    if (isNullOrEmpty(attributions)) return null;
    const { urlAttribute } = this.settings_;
    const element = this.createEntry('div', id);
    attributions.forEach(({
      name, description, attribuccion, url,
    }, index) => {
      let text = attribuccion ?? '';
      if (description) {
        text = description;
      } else if (name) {
        text = isNullOrEmpty(urlAttribute) ? name : `${name}, ${urlAttribute}`;
      }
      const link = this.createLink(url, AttributionsView.decode(text));
      if (index === 0 && name) {
        const title = document.createElement('span');
        title.textContent = AttributionsView.decode(name);
        link.prepend(title, ' ');
      }
      element.append(link);
    });
    this.element_.append(element);
    return element;
  }

  /**
   * Añade una atribución con HTML de confianza.
   * @param {String} html HTML.
   * @param {String} id Identificador.
   * @returns {HTMLElement} Elemento.
   */
  addHTML(html, id) {
    const section = this.createEntry('section', id);
    section.innerHTML = html;
    this.element_.append(section);
    return section;
  }

  /**
   * Añade las atribuciones nativas, un elemento por capa.
   * @param {Array<Object>} groups Grupos {id, html}.
   */
  addNative(groups) {
    groups.forEach(({ id, html }) => {
      const section = this.createEntry('section', id, [NATIVE_ID]);
      html.forEach((item) => {
        const paragraph = document.createElement('p');
        paragraph.innerHTML = item;
        paragraph.querySelectorAll('a').forEach((link) => link.setAttribute('tabindex', this.settings_.order));
        section.append(paragraph);
      });
      this.element_.append(section);
    });
  }

  /**
   * Añade la atribución del mapa: los enlaces separados por comas y, al final,
   * urlAttribute.
   * @param {Array<Object>} attributions Atribuciones {name, url}.
   * @param {String} id Identificador.
   * @returns {HTMLElement|null} Elemento.
   */
  addMap(attributions, id) {
    if (attributions.length === 0) return null;
    const { urlAttribute } = this.settings_;
    const element = this.createEntry('div', id, ['m-attributions-map']);
    attributions.forEach(({ name, url }, index) => {
      element.append(this.createLink(url, AttributionsView.decode(name)));
      if (index < attributions.length - 1) {
        element.append(', ');
      } else if (!isNullOrEmpty(urlAttribute)) {
        element.append(`, ${urlAttribute}`);
      }
    });
    this.element_.append(element);
    return element;
  }

  /**
   * Muestra u oculta el contenedor.
   * @param {Boolean} visibility Visibilidad.
   */
  setVisible(visibility) {
    this.element_.style.display = visibility === false ? 'none' : '';
  }
}

/**
 * Capas de atribuciones por zona: las de cada atribución (contentAttributions) y la del
 * mapa (opciones layer, o url, type y layerName). Las que añade al mapa quedan fuera del
 * selector de capas y de la selección de objetos, y la implementación las oculta en
 * cuanto tienen sus datos, para que no se pinten ni respondan a otras herramientas. Una
 * capa del usuario que ya está en el mapa no se modifica. Avisa al cargarlas.
 */
class AttributionZones {
  /**
   * @param {Object} settings Opciones del control (layer_, url_, type_, layerName_).
   * @param {Function} onLoad Se llama al cargar una capa.
   * @param {Function} impl Devuelve la implementación del control.
   */
  constructor(settings, onLoad, impl) {
    this.settings_ = settings;
    this.onLoad_ = onLoad;
    this.impl_ = impl;
    this.map_ = null;
    this.created_ = [];
    this.added_ = new Set();
    this.listeners_ = new Map();
    this.mapLayer_ = null;
  }

  /**
   * Capa vectorial de atribuciones según el tipo de fichero.
   * @param {String} name Nombre de la capa.
   * @param {String} url URL del fichero.
   * @param {String} type Tipo de fichero: geojson, kml o kmz.
   * @returns {IDEE.layer.Vector|null} Capa, o null si el tipo no se admite.
   */
  static build(name, url, type) {
    const LayerClass = ZONE_LAYER_TYPES[String(type).toLowerCase()];
    return LayerClass ? new LayerClass({
      name, url, legend: name, extract: false,
    }, { displayInLayerSwitcher: false }) : null;
  }

  /**
   * Asigna el mapa.
   * @param {IDEE.Map} map Mapa.
   */
  setMap(map) {
    this.map_ = map;
  }

  /**
   * Añade una capa de atribuciones al mapa.
   * @param {IDEE.layer.Vector} zoneLayer Capa.
   */
  add(zoneLayer) {
    const layer = zoneLayer;
    if (this.listeners_.has(layer)) return;
    const onLoad = () => this.onLoad_();
    layer.on(EventType.LOAD, onLoad);
    this.listeners_.set(layer, onLoad);
    if (this.map_.getLayers().includes(layer)) return;
    layer.displayInLayerSwitcher = false;
    this.added_.add(layer);
    this.map_.addLayers(layer);
    layer.setOpacity(0);
    this.map_.getFeatureHandler().removeLayer(layer);
    const impl = this.impl_();
    if (impl && isFunction(impl.hideZoneLayer)) impl.hideZoneLayer(layer, this.map_);
  }

  /**
   * Crea, si no existe, la capa de atribuciones de una atribución.
   * @param {String} id Identificador de la atribución.
   * @param {String} url URL del fichero.
   * @param {String} type Tipo de fichero.
   */
  ensureEntryLayer(id, url, type) {
    const name = `${id}_attributions`;
    if (isNullOrEmpty(url) || this.map_.getLayers().some((layer) => layer.name === name)) return;
    const layer = AttributionZones.build(name, url, type);
    if (!layer) return;
    this.created_.push(layer);
    this.add(layer);
  }

  /**
   * Capa de atribuciones de una atribución.
   * @param {String} id Identificador de la atribución.
   * @returns {IDEE.layer.Vector|undefined} Capa.
   */
  entryLayer(id) {
    const name = `${id}_attributions`;
    return this.map_.getLayers().find((layer) => {
      if (layer.name) return layer.name.includes(name);
      return isString(layer.legend) && layer.legend.includes(name);
    });
  }

  /**
   * Capa de atribuciones del mapa; se crea la primera vez que se pide.
   * @returns {IDEE.layer.Vector|null} Capa, o null si no hay fichero.
   */
  mapLayer() {
    if (!this.mapLayer_) {
      const {
        layer_: layer, url_: url, type_: type, layerName_: layerName,
      } = this.settings_;
      if (layer instanceof Vector) {
        this.mapLayer_ = layer;
      } else if (isString(url) && !isNullOrEmpty(url)) {
        this.mapLayer_ = AttributionZones.build(layerName, url, type);
      }
      if (this.mapLayer_) this.add(this.mapLayer_);
    }
    return this.mapLayer_;
  }

  /**
   * Quita la capa de atribuciones creada para una atribución.
   * @param {String} id Identificador de la atribución.
   */
  removeEntryLayer(id) {
    const layer = this.created_.find((zoneLayer) => zoneLayer.name === `${id}_attributions`);
    if (!layer) return;
    this.unlisten_(layer);
    this.created_ = this.created_.filter((zoneLayer) => zoneLayer !== layer);
    this.added_.delete(layer);
    if (this.map_) this.map_.removeLayers(layer);
  }

  /**
   * Capas de atribuciones que gestiona el control: las creadas, la del mapa y la del usuario.
   * @returns {Array<IDEE.layer.Layer>} Capas.
   */
  layers() {
    const { layer_: userLayer } = this.settings_;
    return [...new Set([...this.created_, this.mapLayer_, userLayer])].filter(Boolean);
  }

  /**
   * Indica si una capa es una de las capas de atribuciones.
   * @param {IDEE.layer.Layer} layer Capa.
   * @returns {Boolean} Verdadero si lo es.
   */
  isZoneLayer(layer) {
    const { layer_: userLayer } = this.settings_;
    return layer === this.mapLayer_ || layer === userLayer || this.created_.includes(layer);
  }

  /**
   * Da de baja la carga de una capa.
   * @private
   * @param {IDEE.layer.Vector} layer Capa.
   */
  unlisten_(layer) {
    const listener = this.listeners_.get(layer);
    if (listener) layer.un(EventType.LOAD, listener);
    this.listeners_.delete(layer);
  }

  /**
   * Da de baja las capas y quita del mapa las que añadió (no la capa del usuario que ya
   * estaba en el mapa).
   */
  destroy() {
    [...this.listeners_.keys()].forEach((layer) => this.unlisten_(layer));
    const added = [...this.added_];
    if (this.map_ && added.length > 0) this.map_.removeLayers(added);
    this.added_.clear();
    this.created_ = [];
    this.mapLayer_ = null;
  }
}

/**
 * Sigue las capas del mapa (altas, bajas, visibilidad, grupos y cambios de atribución) y
 * los eventos de la implementación (moveend y atribuciones nativas).
 */
class LayerAttributionTracker {
  /**
   * @param {Object} handlers Funciones: impl() devuelve la implementación; ignore(layer)
   * indica las capas que no se siguen; onAdd(layer), onRemove(layer),
   * onVisibility(layer, visible) y onChange(layer) reciben los cambios.
   */
  constructor(handlers) {
    this.handlers_ = {
      ...handlers,
      onAdd: isolated(handlers.onAdd),
      onRemove: isolated(handlers.onRemove),
      onVisibility: isolated(handlers.onVisibility),
      onChange: isolated(handlers.onChange),
    };
    this.map_ = null;
    this.listeners_ = new Map();
    this.implListeners_ = new Map();
    this.onAdded_ = isolated((layers) => {
      LayerAttributionTracker.flatten(layers).forEach((layer) => this.watch(layer));
    });
    this.onRemoved_ = isolated((layers) => {
      LayerAttributionTracker.flatten(layers).forEach((layer) => this.unwatch(layer));
    });
  }

  /**
   * Capas de una lista, con los hijos de los grupos.
   * @param {Array<IDEE.layer.Layer>|IDEE.layer.Layer} layers Capas.
   * @returns {Array<IDEE.layer.Layer>} Capas.
   */
  static flatten(layers) {
    return [].concat(layers ?? []).filter(Boolean).flatMap((layer) => {
      const children = layer.type === 'LayerGroup' && isFunction(layer.getLayers)
        ? LayerAttributionTracker.flatten(layer.getLayers()) : [];
      return [layer, ...children];
    });
  }

  /**
   * Empieza a seguir el mapa y sus capas.
   * @param {IDEE.Map} map Mapa.
   */
  start(map) {
    this.map_ = map;
    map.on(EventType.ADDED_LAYER, this.onAdded_);
    map.on(EventType.REMOVED_LAYER, this.onRemoved_);
    LayerAttributionTracker.flatten(map.getLayers()).forEach((layer) => this.watch(layer));
  }

  /**
   * Sigue una capa.
   * @param {IDEE.layer.Layer} layer Capa.
   */
  watch(layer) {
    if (this.listeners_.has(layer) || !isFunction(layer.on) || this.handlers_.ignore(layer)) return;
    const listeners = {
      visibility: ({ visibility }) => this.handlers_.onVisibility(layer, visibility),
      attribution: () => this.handlers_.onChange(layer),
    };
    layer.on(EventType.LAYER_VISIBILITY_CHANGE, listeners.visibility);
    layer.on(EventType.CHANGE_ATTRIBUTION, listeners.attribution);
    this.listeners_.set(layer, listeners);
    if (isFunction(layer.isVisible)) this.handlers_.onVisibility(layer, layer.isVisible());
    this.handlers_.onAdd(layer);
  }

  /**
   * Deja de seguir una capa.
   * @param {IDEE.layer.Layer} layer Capa.
   */
  unwatch(layer) {
    const listeners = this.listeners_.get(layer);
    if (!listeners) return;
    layer.un(EventType.LAYER_VISIBILITY_CHANGE, listeners.visibility);
    layer.un(EventType.CHANGE_ATTRIBUTION, listeners.attribution);
    this.listeners_.delete(layer);
    this.handlers_.onRemove(layer);
  }

  /**
   * Escucha un evento de la implementación, sustituyendo el anterior del mismo tipo.
   * @param {String} type Tipo de evento.
   * @param {Function} callback Función.
   */
  listen(type, callback) {
    this.unlisten(type);
    const impl = this.handlers_.impl();
    const remove = impl && isFunction(impl.registerEvent)
      ? impl.registerEvent(type, this.map_, isolated(callback)) : undefined;
    if (isFunction(remove)) this.implListeners_.set(type, remove);
  }

  /**
   * Deja de escuchar un evento de la implementación.
   * @param {String} type Tipo de evento.
   */
  unlisten(type) {
    const remove = this.implListeners_.get(type);
    if (remove) remove();
    this.implListeners_.delete(type);
  }

  /**
   * Deja de seguir el mapa, las capas y la implementación.
   */
  stop() {
    this.listeners_.forEach((listeners, layer) => {
      layer.un(EventType.LAYER_VISIBILITY_CHANGE, listeners.visibility);
      layer.un(EventType.CHANGE_ATTRIBUTION, listeners.attribution);
    });
    this.listeners_.clear();
    [...this.implListeners_.keys()].forEach((type) => this.unlisten(type));
    if (this.map_) {
      this.map_.un(EventType.ADDED_LAYER, this.onAdded_);
      this.map_.un(EventType.REMOVED_LAYER, this.onRemoved_);
    }
    this.map_ = null;
  }
}

/**
 * @typedef {Object} module:IDEE/control/Attributions~Options
 * @api
 * @property {String} [position] Posición del control en el mapa.
 * @property {String} [tooltip] Texto del tooltip.
 * @property {String} [title] Título del control.
 * @property {Boolean} [collapsible] Indica si el control es colapsable.
 * (usada por ControlPanel)
 * @property {Boolean} [collapsed] Indica si el control está colapsado.
 * (usada por ControlPanel)
 * @property {Number} [order] Accesibilidad, tabIndex.
 * @property {String} [urlAttribute] Texto que se añade al final de la atribución del mapa.
 * @property {String|Boolean} [url] URL del fichero de atribuciones por zona del mapa. Se
 * carga al bajar de la escala indicada en scale. Con false no se carga ninguno.
 * @property {String} [type] Tipo de fichero de atribuciones, geojson, kml o kmz.
 * @property {String} [layerName] Nombre de la capa de atribuciones por zona.
 * @property {IDEE.layer.Vector} [layer] Capa de atribuciones por zona; sustituye a url, type
 * y layerName.
 * @property {Number} [scale] Escala por debajo de la cual se muestran las atribuciones
 * por zona.
 * @property {String} [attributionParam] Atributo de los objetos geográficos con el texto
 * de la atribución.
 * @property {String} [urlParam] Atributo de los objetos geográficos con la url.
 * @property {String|Boolean} [defaultAttribution] Atribución del mapa cuando no hay
 * ninguna por zona. Con false no se muestra.
 * @property {String} [defaultURL] URL de la atribución por defecto y de las zonas sin url.
 * @property {Array.<String|Object>} [collectionsAttributions] Colección de atribuciones:
 * texto, HTML u objetos con name, url, description, contentAttributions y contentType.
 * @property {Boolean} [inlineText] Indica si las atribuciones se muestran en una única línea.
 * @property {Boolean} [translucentPanel] Establece el panel de atribuciones translucido
 * para poder ver elementos que colisionen con el.
 * @property {Object} [vendorOptions] Opciones específicas para la implementación.
 */

/**
 * @classdesc
 * Panel de atribuciones del mapa. Muestra las atribuciones de las capas (texto, HTML u
 * objeto), las añadidas con collectionsAttributions o addAttributions, las nativas de la
 * implementación (fuentes de OpenLayers) y, al final, la atribución del mapa.
 * Los nombres, descripciones y valores de los ficheros por zona se muestran como texto;
 * las atribuciones de texto con etiquetas y las nativas, como HTML.
 * @property {String} [position='left'] Posición del control.
 * @property {String} [tooltip] Texto del tooltip. por defecto la traducción.
 * @property {String} [title] Texto del título.
 * @property {Boolean} [collapsible=true] Indica si el control es colapsable.
 * @property {Boolean} [collapsed=true] Indica si el control está colapsado; por defecto,
 * el valor de collapsible.
 * @property {Number} [order=0] Accesibilidad, z-index.
 * @property {String} [urlAttribute='Gobierno de España'] Texto que se añade al final de la
 * atribución del mapa.
 * @property {String} [url_] URL del fichero de atribuciones por zona; por defecto, el KML
 * del PNOA de los recursos estáticos.
 * @property {String} [type_='kml'] geojson, kml o kmz, dependiendo de la url.
 * @property {String} [layerName_='attributions'] Nombre de la capa de atribuciones por zona.
 * @property {IDEE.layer.Vector} [layer_] Capa de atribuciones por zona.
 * @property {Number} [scale_=10000] Escala por debajo de la cual se muestran las
 * atribuciones por zona.
 * @property {String} [urlParam_='url'] Atributo de los objetos geográficos con la url.
 * @property {String} [attributionParam_='atribucion'] Atributo de los objetos geográficos
 * con el texto de la atribución.
 * @property {String} [defaultAttribution_='Instituto Geográfico Nacional'] Atribución por defecto.
 * @property {String} [defaultURL_='https://www.ign.es/'] URL por defecto.
 * @property {Array.<Object>} [collectionsAttributions_=[]] Atribuciones del panel: las de
 * las capas, las de collectionsAttributions y las añadidas con addAttributions.
 * Los valores por defecto de url, type, layerName, scale, attributionParam, urlParam,
 * defaultAttribution, defaultURL y urlAttribute se pueden fijar con
 * IDEE.config('attributions', {...}).
 * @property {Boolean} [inlineText=false] Indica si las atribuciones se muestran
 * en una única línea.
 * @property {Boolean} [translucentPanel=false] Establece el panel de atribuciones translucido
 * para poder ver elementos que colisionen con el.
 *
 * @extends {IDEE.Control}
 * @api
 */
class Attributions extends Control {
  /**
   * Constructor principal de la clase.
   *
   * @constructor
   * @param {module:IDEE/control/Attributions~Options} options Opciones de configuración
   * del control.
   * @api
   *
   * @example
   * const control = new IDEE.control.Attributions({
   *   position: 'right',
   *   tooltip: 'Reconocimientos de la capa',
   *   order: 2,
   *   collapsible: false,
   * });
   */
  constructor(options = {}) {
    if (isUndefined(AttributionsImpl) || (isObject(AttributionsImpl)
      && isNullOrEmpty(Object.keys(AttributionsImpl)))) {
      Exception(getValue('exception').attributions_method);
    }
    const impl = new AttributionsImpl(options.vendorOptions ?? {});
    super(Attributions.NAME, impl, options);

    const config = IDEE.config.attributions ?? {};
    const option = (key, fallback) => {
      if (!isUndefined(options[key])) return options[key];
      return config[key] ?? fallback;
    };

    this.registry_ = new AttributionRegistry();

    this.position = options.position ?? Position.RIGHT;

    this.collapsible = isBoolean(options.collapsible) ? options.collapsible : true;

    this.collapsed = isBoolean(options.collapsed) ? options.collapsed : this.collapsible;

    this.urlAttribute = option('urlAttribute', 'Gobierno de España');

    this.url_ = option('url', `${IDEE.config.STATIC_RESOURCES_URL}/Datos/reconocimientos/WMTS_PNOA_20170220/atribucionPNOA_Url.kml`);

    this.type_ = option('type', 'kml');

    this.layerName_ = option('layerName', 'attributions');

    this.layer_ = options.layer;

    const scale = Number.parseInt(option('scale'), 10);
    this.scale_ = Number.isFinite(scale) ? scale : 10000;

    this.attributionParam_ = option('attributionParam', 'atribucion');

    this.urlParam_ = option('urlParam', 'url');

    this.defaultAttribution_ = option('defaultAttribution', 'Instituto Geogr&aacute;fico Nacional');

    this.defaultURL_ = option('defaultURL', 'https://www.ign.es/');

    this.tooltip = options.tooltip ?? this.translation.title;

    this.title = options.title ?? this.tooltip;

    this.collectionsAttributions_ = options.collectionsAttributions;

    this.inlineText = isBoolean(options.inlineText) ? options.inlineText : false;

    this.translucentPanel = isBoolean(options.translucentPanel) ? options.translucentPanel : false;

    this.resolver_ = new AttributionResolver(this);

    this.zones_ = new AttributionZones(
      this,
      isolated(() => this.changeAttributions()),
      () => this.getImpl(),
    );

    this.view_ = null;

    this.natives_ = [];

    this.nativeSignature_ = null;

    this.tracker_ = new LayerAttributionTracker({
      impl: () => this.getImpl(),
      ignore: (layer) => this.zones_.isZoneLayer(layer),
      onAdd: (layer) => {
        if (this.addLayerAttribution_(layer)) this.changeAttributions();
      },
      onRemove: (layer) => this.removeLayerAttribution_(layer),
      onVisibility: (layer, visible) => {
        this.changeVisibility(layer.idLayer, visible);
        if (this.view_ && this.refreshNatives_()) this.changeAttributions();
      },
      onChange: (layer) => this.refreshLayerAttribution_(layer),
    });

    this.rendering_ = false;

    this.renderPending_ = false;
  }

  /**
   * Atribuciones del panel (vista del registro de atribuciones).
   * @public
   * @function
   * @returns {Array<Object>} Atribuciones.
   */
  get collectionsAttributions_() {
    return this.registry_.entries;
  }

  /**
   * Sustituye las atribuciones del panel, sin repintarlo.
   * @public
   * @function
   * @param {Array<String|Object>} attributions Atribuciones.
   */
  set collectionsAttributions_(attributions) {
    this.registry_.replace(attributions);
  }

  transformString(attrString) {
    return AttributionEntry.normalize(attrString);
  }

  /**
   * Identificador para una atribución que no lo trae.
   * @public
   * @function
   * @returns {String} Identificador.
   */
  static generateId() {
    return AttributionEntry.generateId();
  }

  /**
   * Esta función crea la vista del mapa especificado.
   *
   * @public
   * @function
   * @param {IDEE.Map} map Mapa
   * @returns {Promise} Plantilla HTML.
   * @api
   */
  createView(map) {
    this.map_ = map;

    this.map_.controlAttributions = this;

    return new Promise((success) => {
      const html = compileTemplate(attributionsTemplate, {
        vars: {
          title: this.title,
        },
      });

      this.html_ = html;

      this.view_ = new AttributionsView(html, this);

      setTimeout(() => {
        const panel = this.getPanel();
        if (panel && panel.getButtonPanel()) {
          panel.getButtonPanel().setAttribute('title', this.tooltip);
        }
      }, 0);

      this.zones_.setMap(map);

      this.tracker_.start(map);

      this.initMode();

      this.onMoveEnd(() => this.changeAttributions());

      this.tracker_.listen(NATIVE_ATTRIBUTIONS, () => this.changeAttributions());

      this.changeAttributions();
      success(html);
    });
  }

  /**
   * Muestra u oculta las atribuciones con el identificador de una capa.
   * @public
   * @function
   * @param {String} idLayer Identificador de la capa.
   * @param {Boolean} isVisible Visibilidad.
   */
  changeVisibility(idLayer, isVisible) {
    this.registry_.setVisible(idLayer, isVisible);
    if (this.view_) this.view_.setDisplay(idLayer, isVisible);
  }

  /**
   * Añade la atribución de una capa y su capa de atribuciones por zona.
   * @private
   * @function
   * @param {IDEE.layer.Layer} layer Capa.
   * @returns {Boolean} Verdadero si se ha añadido.
   */
  addLayerAttribution_(layer) {
    const attribution = AttributionEntry.fromLayer(layer);
    const entry = attribution ? this.registry_.add(attribution, true) : null;
    if (!entry) return false;
    const { id, contentAttributions, contentType } = entry;
    if (contentAttributions) this.zones_.ensureEntryLayer(id, contentAttributions, contentType);
    return true;
  }

  /**
   * Quita la atribución de una capa que deja el mapa.
   * @private
   * @function
   * @param {IDEE.layer.Layer} layer Capa.
   */
  removeLayerAttribution_(layer) {
    this.registry_.forgetVisibility(layer.idLayer);
    if (this.registry_.isLayerEntry(layer.idLayer)) this.removeAttribution(layer.idLayer);
  }

  /**
   * Sustituye la atribución de una capa por la actual.
   * @private
   * @function
   * @param {IDEE.layer.Layer} layer Capa.
   */
  refreshLayerAttribution_(layer) {
    if (this.registry_.isLayerEntry(layer.idLayer)) {
      this.registry_.remove(layer.idLayer);
      this.zones_.removeEntryLayer(layer.idLayer);
    }
    this.addLayerAttribution_(layer);
    this.changeAttributions();
  }

  /**
   * Este método inicia el modo de funcionamiento del control.
   * @public
   * @function
   * @api
   */
  initMode() {
    this.registry_.entries.forEach(({ id, contentAttributions, contentType }) => {
      if (contentAttributions) this.zones_.ensureEntryLayer(id, contentAttributions, contentType);
    });
  }

  /**
   * Este método añade una nueva capa de atribuciones.
   * @public
   * @function
   * @param {String} id Nombre de la capa de atribuciones.
   * @param {String} url URL del fichero de atribuciones.
   * @param {String} type Tipo de fichero de atribuciones.
   * @api
   */
  createVectorLayer(id, url, type) {
    this.zones_.ensureEntryLayer(id, url, type);
  }

  /**
   * Este método muestra las atribuciones de la capa.
   *
   * @function
   * @public
   * @api
   */
  changeAttributions() {
    if (isNullOrEmpty(this.map_) || isNullOrEmpty(this.view_)) return;
    if (this.rendering_) {
      this.renderPending_ = true;
      return;
    }
    this.rendering_ = true;
    try {
      this.render_();
    } finally {
      this.rendering_ = false;
    }
    if (this.renderPending_) {
      this.renderPending_ = false;
      this.changeAttributions();
    }
  }

  /**
   * Pinta el panel: las atribuciones guardadas, las nativas y la del mapa.
   * @private
   * @function
   */
  render_() {
    const view = this.view_;
    view.clear();
    const context = this.resolver_.context(this.map_);
    this.registry_.entries.forEach((entry) => {
      const kind = AttributionEntry.kind(entry);
      if (kind === 'html') {
        view.addHTML(entry.attribuccion, entry.id);
      } else if (kind === 'collection') {
        entry.collectionsAttributions.forEach((html) => view.addHTML(html, entry.id));
      } else {
        if (context.below) this.setVisible(true);
        const zoneLayer = this.zones_.entryLayer(entry.id);
        view.addEntry(this.resolver_.entryAttributions(entry, context, zoneLayer), entry.id);
      }
      view.setDisplay(entry.id, this.registry_.isVisible(entry.id));
    });
    this.refreshNatives_();
    view.addNative(this.resolver_.nativeAttributions(this.natives_));
    const mapLayer = context.below ? this.zones_.mapLayer() : null;
    view.addMap(this.resolver_.mapAttributions(context, mapLayer), this.layerName_);
  }

  /**
   * Lee las atribuciones nativas de la implementación.
   * @private
   * @function
   * @returns {Boolean} Verdadero si han cambiado.
   */
  refreshNatives_() {
    const impl = this.getImpl();
    const natives = this.map_ && impl && isFunction(impl.getNativeAttributions)
      ? impl.getNativeAttributions(this.map_) ?? [] : [];
    const signature = JSON.stringify(natives.map(({ html, layer }) => [layer?.idLayer, html]));
    if (signature === this.nativeSignature_) return false;
    this.natives_ = natives;
    this.nativeSignature_ = signature;
    return true;
  }

  /**
   * Este método añade el contenido de las atribuciones.
   * @public
   * @function
   * @param {Object} layer Atribución o capa.
   * @param {Number} zoom Zoom.
   * @returns {Array<Object>|Boolean} Atribuciones de las reglas del IGN, o false.
   * @api
   */
  defaultAttribution(layer, zoom) {
    return this.resolver_.ignRule(layer, zoom, this.map_);
  }

  /**
   * Este método devuelve si la capa tiene atribuciones por defecto.
   * @public
   * @function
   * @param {Object} layer Capa.
   * @returns {Boolean} Verdadero si tiene regla del IGN.
   * @api
   */
  checkDefaultAttribution(layer) {
    return this.resolver_.hasIgnRule(layer);
  }

  /**
   * Este método añade el contenido de texto a la vista de atribuciones.
   *
   * @function
   * @public
   * @param {Array} attributions Atribuciones.
   */
  addContent(attributions) {
    if (this.view_) this.view_.addEntry(attributions);
  }

  /**
   * Este método añade el contenido de texto a la vista de atribuciones.
   * @public
   * @function
   * @param {String} html HTML.
   * @param {String} id Identificador.
   * @api
   */
  addHTMLContent(html, id) {
    if (this.view_) this.view_.addHTML(html, id);
  }

  /**
   * Este método elimina el contenido de texto de la vista de atribuciones.
   *
   * @function
   * @public
   */
  clearContent() {
    if (this.view_) this.view_.clear();
  }

  /**
   * Este método cambia la visibilidad de la vista de atribuciones.
   * @function
   * @public
   * @param {Boolean} visibility Visibilidad.
   * @api
   */
  setVisible(visibility) {
    if (this.view_) this.view_.setVisible(visibility);
  }

  /**
   * Este método devuelve la atribución de objetos que intersectan con el bbox.
   * @function
   * @public
   * @param {Array} featuresAttributions Atribuciones.
   * @returns {Array<Object>} Atribuciones {name, url}.
   * @api
   */
  getMapAttributions(featuresAttributions) {
    const bbox = this.resolver_.bboxGeometry(this.map_);
    return this.resolver_.zoneAttributions(featuresAttributions, bbox);
  }

  /**
   * Este método devuelve la vista de atribuciones.
   * @function
   * @public
   * @param {Array} attribuccionParams Atribuciones.
   * @api
   */
  addAttributions(attribuccionParams) {
    if (isNullOrEmpty(attribuccionParams)) return;
    const entry = this.registry_.add(attribuccionParams);
    if (!entry || isNullOrEmpty(this.map_)) return;
    const { id, contentAttributions, contentType } = entry;
    if (contentAttributions) this.zones_.ensureEntryLayer(id, contentAttributions, contentType);
    this.changeAttributions();
  }

  /**
   * Este método quita del panel las atribuciones con un identificador o un nombre, y
   * sus capas de atribuciones por zona.
   * @public
   * @function
   * @param {String} id Identificador o nombre de la atribución.
   * @api
   */
  removeAttribution(id) {
    if (isNullOrEmpty(id)) return;
    const removed = this.registry_.remove(id);
    if (removed.length === 0) return;
    if (this.map_) removed.forEach((entry) => this.zones_.removeEntryLayer(entry.id));
    this.changeAttributions();
  }

  /**
   * Este método devuelve las atribuciones que no proceden de las capas del mapa:
   * las de collectionsAttributions y las añadidas con addAttributions.
   * @public
   * @function
   * @returns {Array<Object>} Atribuciones.
   * @api
   */
  getManualAttributions() {
    return this.registry_.manual();
  }

  /**
   * Este método actualiza el bbox con sus features.
   * @function
   * @public
   */
  updateBBoxFeature() {
    this.bboxFeature_ = this.resolver_.bboxFeature(this.map_);
  }

  /**
   * Optione las attribuciones de las capas cargadas
   * @function
   * @public
   * @param {Array} layers Capas.
   * @returns {Array} Atribuciones.
   * @api
   */
  getAttributionsFromMap(layers) {
    return layers.map((layer) => (isFunction(layer.getAttribution)
      ? layer.getAttribution() : layer.attribution)).filter(Boolean);
  }

  /**
   * Ejecuta una función cada vez que el mapa termina de moverse.
   * @function
   * @public
   * @param {Function} callback Función.
   */
  onMoveEnd(callback) {
    this.tracker_.listen('moveend', (e) => callback(e));
  }

  /**
   * Obtiene la ayuda del control
   *
   * @function
   * @public
   * @api
  */
  getHelp() {
    const textHelp = this.translation.textHelp;
    return {
      title: Attributions.NAME,
      content: new Promise((success) => {
        const html = compileTemplate(myhelp, {
          vars: {
            urlImages: `${IDEE.config.STATIC_RESOURCES_URL}/imagenes/controles`,
            translations: {
              help1: textHelp.text1,
              help2: textHelp.text2,
            },
          },
        });
        success(html);
      }),
    };
  }

  /**
   * Esta función comprueba si un objeto es igual
   * a este control.
   *
   * @public
   * @function
   * @param {*} obj Objeto a comparar.
   * @returns {boolean} Iguales devuelve verdadero, falso si no son iguales.
   * @api
   */
  equals(obj) {
    const equals = (obj instanceof Attributions);
    return equals;
  }

  /**
   * Esta método devuelve las atribuciones.
   * @public
   * @function
   * @returns {Array} Atribuciones.
   * @api
   */
  getAttributions() {
    return this.registry_.entries;
  }

  /**
   * Esta método cambia las atribuciones.
   * @public
   * @function
   * @api
   * @param {Array} attr Atribuciones.
   */
  setAttributions(attr) {
    this.registry_.replace(attr);
    this.changeAttributions();
  }

  /**
   * Opciones para volver a crear el control al cambiar de implementación: las del usuario,
   * el estado del panel y las atribuciones que no proceden de las capas.
   * @public
   * @function
   * @returns {Object} Opciones.
   * @api
   */
  getImplementationOptions() {
    const panel = this.getPanel();
    return {
      ...this.options,
      collapsed: isFunction(panel?.isCollapsed) ? panel.isCollapsed() : this.collapsed,
      collectionsAttributions: this.registry_.manual(),
      layer: this.layer_,
    };
  }

  /**
   * Capas de atribuciones por zona del control, que no se guardan como capas del mapa al
   * cambiar de implementación.
   * @public
   * @function
   * @returns {Array<IDEE.layer.Layer>} Capas.
   * @api
   */
  getImplementationLayers() {
    return this.zones_.layers();
  }

  /**
   * Esta método destruye el control.
   * @public
   * @function
   * @api
   */
  destroy() {
    this.tracker_.stop();
    this.zones_.destroy();
    if (this.map_ && this.map_.controlAttributions === this) this.map_.controlAttributions = null;
    this.view_ = null;
    this.natives_ = [];
    this.nativeSignature_ = null;
    super.destroy();
  }

  /**
   * Esta método devuelve el panel.
   * @public
   * @function
   * @api
   */
  accessibilityTab(html) {
    html.querySelectorAll('[tabindex="0"]').forEach((el) => el.setAttribute('tabindex', this.order));
  }
}

/**
 * Nombre del control.
 * @const
 * @type {string}
 * @public
 * @api
 */
Attributions.NAME = 'attributions';

export default Attributions;
