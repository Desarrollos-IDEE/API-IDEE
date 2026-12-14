/**
 * @module IDEE/impl/control/Attributions
 */
import { PrimitiveCollection } from 'cesium';
import { isFunction, isNullOrEmpty } from 'IDEE/util/Utils';
import Control from './Control';

/**
 * Eventos del mapa que puede pedir la fachada y su equivalente en Cesium.
 * @const
 * @type {Object}
 */
const CAMERA_EVENTS = {
  moveend: 'moveEnd',
};

/**
 * Evento propio que avisa de que han cambiado las atribuciones nativas.
 * @const
 * @type {String}
 */
const NATIVE_ATTRIBUTIONS = 'nativeattributions';

/**
 * Capas de fachada de una lista, con los hijos de los grupos.
 * @param {Array<IDEE.layer.Layer>} layers Capas.
 * @returns {Array<IDEE.layer.Layer>} Capas.
 */
const flattenLayers = (layers) => layers.flatMap((layer) => [layer,
  ...(layer.type === 'LayerGroup' && isFunction(layer.getLayers) ? flattenLayers(layer.getLayers()) : [])]);

/**
 * Ejecuta una función de la fachada fuera del bucle de pintado de Cesium, para que un error
 * en ella no detenga el pintado.
 * @param {Function} callback Función.
 * @param {...*} args Argumentos.
 */
const defer = (callback, ...args) => {
  Promise.resolve().then(() => callback(...args));
};

/**
 * Elementos de una colección de Cesium (imageryLayers, primitives o dataSources).
 * @param {Object} collection Colección.
 * @returns {Array<Object>} Elementos.
 */
const itemsOf = (collection) => {
  if (!collection || !isFunction(collection.get) || !Number.isInteger(collection.length)) return [];
  return Array.from({ length: collection.length }, (_, index) => collection.get(index));
};

/**
 * @classdesc
 * Implementación del control de atribuciones para Cesium. La fachada gestiona
 * el contenido; la implementación avisa cuando la cámara termina de moverse, reúne los
 * créditos de Cesium (imágenes, terreno, tilesets, fuentes de datos e ion) y oculta la
 * barra de créditos de Cesium mientras el control está en el mapa.
 *
 * @api
 * @extends {IDEE.impl.control.Control}
 */
class Attributions extends Control {
  /**
   * Constructor principal de la clase.
   *
   * @constructor
   * @param {Object} options Opciones del control.
   * @api
   */
  constructor(options = {}) {
    super(options);

    /**
     * Funciones para dar de baja los eventos registrados.
     * @private
     * @type {Array<Function>}
     */
    this.removeListeners_ = [];

    /**
     * Capa de fachada de cada objeto de Cesium.
     * @private
     * @type {WeakMap<Object, IDEE.layer.Layer>}
     */
    this.facadeLayers_ = new WeakMap();

    /**
     * Barra de créditos de Cesium oculta y su estilo anterior.
     * @private
     * @type {Object}
     */
    this.hiddenCredits_ = null;
  }

  /**
   * Este método agrega el control al mapa y oculta la barra de créditos de Cesium,
   * cuyos créditos pasan al panel.
   *
   * @public
   * @function
   * @param {IDEE.Map} map Mapa.
   * @param {HTMLElement} element Plantilla del control.
   * @api
   */
  addTo(map, element) {
    super.addTo(map, element);
    const container = map.getMapImpl().bottomContainer;
    if (container && !this.hiddenCredits_) {
      this.hiddenCredits_ = { container, display: container.style.display };
      container.style.display = 'none';
    }
  }

  /**
   * Registra un evento del mapa.
   *
   * @public
   * @function
   * @param {String} type Tipo de evento: 'moveend' o 'nativeattributions', que avisa con la
   * lista de getNativeAttributions cuando cambia.
   * @param {IDEE.Map} map Mapa.
   * @param {Function} callback Función que se ejecuta con el evento.
   * @returns {Function|undefined} Da de baja el evento.
   * @api
   */
  registerEvent(type, map, callback) {
    if (type === NATIVE_ATTRIBUTIONS) return this.registerNativeAttributions_(map, callback);
    const cameraEvent = CAMERA_EVENTS[type];
    if (!cameraEvent) return undefined;
    const { camera } = map.getMapImpl();
    return this.track_(camera[cameraEvent].addEventListener(() => defer(callback)));
  }

  /**
   * Avisa cuando cambian las atribuciones nativas, comprobándolas tras cada pintado.
   * @private
   * @function
   * @param {IDEE.Map} map Mapa.
   * @param {Function} callback Recibe la lista de getNativeAttributions.
   * @returns {Function} Da de baja el evento.
   */
  registerNativeAttributions_(map, callback) {
    let signature = null;
    const { scene } = map.getMapImpl();
    return this.track_(scene.postRender.addEventListener(() => {
      let natives;
      try {
        natives = this.getNativeAttributions(map);
      } catch (error) {
        Promise.reject(error);
        return;
      }
      const current = JSON.stringify(natives.map(({ html, layer }) => [layer?.idLayer, html]));
      if (current === signature) return;
      signature = current;
      defer(callback, natives);
    }));
  }

  /**
   * Oculta una capa de atribuciones por zona: Cesium carga sus objetos aunque esté oculta,
   * y así no se pinta ni se puede seleccionar.
   *
   * @public
   * @function
   * @param {IDEE.layer.Vector} layer Capa de atribuciones por zona.
   * @api
   */
  hideZoneLayer(layer) {
    layer.setVisible(false);
  }

  /**
   * Guarda la función de baja de un evento y devuelve cómo darlo de baja.
   * @private
   * @function
   * @param {Function} remove Da de baja el evento en Cesium.
   * @returns {Function} Da de baja el evento.
   */
  track_(remove) {
    this.removeListeners_.push(remove);
    return () => {
      remove();
      this.removeListeners_ = this.removeListeners_.filter((item) => item !== remove);
    };
  }

  /**
   * Devuelve los créditos de Cesium con su capa de fachada si la tiene: los de las capas
   * de imagen, el terreno, los tilesets y las fuentes de datos visibles y, sin capa, los
   * créditos del último fotograma que no son de ninguna de ellas (también los de ion).
   *
   * @public
   * @function
   * @param {IDEE.Map} map Mapa.
   * @returns {Array<Object>} Atribuciones {html, layer}.
   * @api
   */
  getNativeAttributions(map) {
    const viewer = map.getMapImpl();
    if (!viewer || (isFunction(viewer.isDestroyed) && viewer.isDestroyed())) return [];
    const { scene } = viewer;
    const sources = itemsOf(scene.imageryLayers).map((layer) => ({
      credits: layer.imageryProvider?.credit,
      object: layer,
      visible: layer.show && layer.alpha > 0,
    }));
    const terrain = scene.terrainProvider;
    if (terrain) sources.push({ credits: terrain.credit, object: terrain, visible: true });
    const visit = (collection, visible) => itemsOf(collection).filter(Boolean).forEach((item) => {
      const shown = visible && item.show !== false;
      if (item instanceof PrimitiveCollection) {
        visit(item, shown);
      } else if (item.resource) {
        sources.push({ credits: item.resource.credits, object: item, visible: shown });
      }
    });
    visit(scene.primitives, true);
    itemsOf(viewer.dataSources).forEach((dataSource) => sources.push({
      credits: dataSource.credit, object: dataSource, visible: dataSource.show,
    }));
    const known = new Set();
    const natives = [];
    sources.forEach(({ credits, object, visible }) => {
      [].concat(credits ?? []).map((credit) => credit?.html).filter((html) => !isNullOrEmpty(html))
        .forEach((html) => {
          known.add(html);
          if (visible) natives.push({ html, layer: this.getFacadeLayer_(map, object) });
        });
    });
    this.getFrameCredits_(viewer).filter((html) => !known.has(html)).forEach((html) => {
      known.add(html);
      natives.push({ html, layer: null });
    });
    return natives;
  }

  /**
   * HTML de los créditos que Cesium ha reunido en el último fotograma (en pantalla, en la
   * ventana de créditos y el logotipo de ion cuando se usan recursos de ion).
   * @private
   * @function
   * @param {cesium.Viewer} viewer Visor.
   * @returns {Array<String>} HTML de los créditos.
   */
  getFrameCredits_(viewer) {
    const {
      _currentFrameCredits: frame, _currentCesiumCredit: ion, _cesiumCredit: cesium,
    } = viewer.creditDisplay ?? {};
    const credits = [frame?.screenCredits, frame?.lightboxCredits]
      .flatMap((collection) => collection?.values ?? [])
      .map((element) => element?.credit);
    if (ion && ion !== cesium) credits.push(ion);
    return credits.map((credit) => credit?.html).filter((html) => !isNullOrEmpty(html));
  }

  /**
   * Capa de fachada de un objeto de Cesium.
   * @private
   * @function
   * @param {IDEE.Map} map Mapa.
   * @param {Object} object Objeto de Cesium (capa de imagen, terreno, tileset o fuente).
   * @returns {IDEE.layer.Layer|null} Capa de fachada.
   */
  getFacadeLayer_(map, object) {
    if (!object) return null;
    if (!this.facadeLayers_.has(object)) {
      flattenLayers(map.getLayers()).forEach((layer) => {
        const layerImpl = isFunction(layer.getImpl) ? layer.getImpl() : null;
        const own = layerImpl && isFunction(layerImpl.getLayer) ? layerImpl.getLayer() : null;
        if (own) this.facadeLayers_.set(own, layer);
      });
      if (!this.facadeLayers_.has(object)) this.facadeLayers_.set(object, null);
    }
    return this.facadeLayers_.get(object);
  }

  /**
   * Destruye el control, da de baja sus eventos y vuelve a mostrar la barra de créditos
   * de Cesium.
   *
   * @public
   * @function
   * @api
   */
  destroy() {
    this.removeListeners_.forEach((remove) => remove());
    this.removeListeners_ = [];
    if (this.hiddenCredits_) {
      this.hiddenCredits_.container.style.display = this.hiddenCredits_.display;
      this.hiddenCredits_ = null;
    }
    super.destroy();
  }
}

export default Attributions;
