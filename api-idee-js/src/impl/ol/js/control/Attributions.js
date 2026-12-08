/**
 * @module IDEE/impl/control/Attributions
 */
import { unByKey } from 'ol/Observable';
import * as EventType from 'IDEE/event/eventtype';
import { isFunction } from 'IDEE/util/Utils';
import Control from './Control';

/**
 * Evento propio que avisa de que han cambiado las atribuciones nativas de las capas.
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
 * Ejecuta una función después del pintado en curso.
 * @param {Function} callback Función.
 * @param {...*} args Argumentos.
 */
const defer = (callback, ...args) => {
  Promise.resolve().then(() => callback(...args));
};

/**
 * @classdesc
 * Hereda de {@link module:IDEE/impl/control/Control|Control}.
 * Panel de atribuciones del mapa. Muestra las atribuciones y referencias de las capas
 * visibles en el mapa. Permite al usuario acceder a información adicional sobre
 * las fuentes de datos cartográficos.
 *
 * @api
 * @extends {module:IDEE/impl/control/Control}
 */
class Attributions extends Control {
  /**
   * Constructor principal de la clase.
   *
   * @constructor
   * @extends {ol.control.Control}
   * @api stable
   */
  constructor(options = {}) {
    super(options);

    /**
     * Claves de los eventos registrados en el mapa OpenLayers.
     * @private
     * @type {Array<ol.EventsKey>}
     */
    this.eventKeys_ = [];

    /**
     * Estado del último fotograma pintado, para leer las atribuciones de las fuentes.
     * @private
     * @type {Object}
     */
    this.frameState_ = null;

    /**
     * Capa de fachada de cada capa OpenLayers.
     * @private
     * @type {WeakMap<ol.layer.Base, IDEE.layer.Layer>}
     */
    this.facadeLayers_ = new WeakMap();
  }

  /**
   * Registra un evento del mapa OpenLayers.
   *
   * @public
   * @function
   * @param {String} type Tipo de evento: uno del mapa OpenLayers ('moveend') o
   * 'nativeattributions', que avisa con la lista de getNativeAttributions cuando cambia.
   * @param {IDEE.Map} map Mapa.
   * @param {Function} callback Función que se ejecuta con el evento.
   * @returns {Function} Da de baja el evento.
   * @api
   */
  registerEvent(type, map, callback) {
    if (type === NATIVE_ATTRIBUTIONS) return this.registerNativeAttributions_(map, callback);
    return this.trackKey_(map.getMapImpl().on(type, callback));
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
    const key = map.getMapImpl().on('postrender', ({ frameState }) => {
      this.frameState_ = frameState;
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
    });
    return this.trackKey_(key);
  }

  /**
   * Oculta una capa de atribuciones por zona en cuanto carga sus objetos: OpenLayers solo
   * los carga en las capas visibles, y una vez ocultas no se pintan ni responden a la
   * consulta de objetos.
   *
   * @public
   * @function
   * @param {IDEE.layer.Vector} layer Capa de atribuciones por zona.
   * @param {IDEE.Map} map Mapa.
   * @api
   */
  hideZoneLayer(layer, map) {
    const hide = () => {
      if (map.getLayers().includes(layer)) layer.setVisible(false);
    };
    const impl = layer.getImpl();
    if (impl && isFunction(impl.isLoaded) && impl.isLoaded()) {
      defer(hide);
      return;
    }
    layer.once(EventType.LOAD, () => defer(hide));
  }

  /**
   * Guarda la clave de un evento y devuelve cómo darlo de baja.
   * @private
   * @function
   * @param {ol.EventsKey} key Clave del evento.
   * @returns {Function} Da de baja el evento.
   */
  trackKey_(key) {
    this.eventKeys_.push(key);
    return () => {
      unByKey(key);
      this.eventKeys_ = this.eventKeys_.filter((item) => item !== key);
    };
  }

  /**
   * Devuelve las atribuciones que traen las fuentes OpenLayers de las capas visibles
   * en el último fotograma pintado, con su capa de fachada si la tiene.
   *
   * @public
   * @function
   * @param {IDEE.Map} map Mapa.
   * @returns {Array<Object>} Atribuciones {html, layer}.
   * @api
   */
  getNativeAttributions(map) {
    const frameState = this.frameState_;
    if (!frameState) return [];
    return map.getMapImpl().getAllLayers()
      .filter((olLayer) => isFunction(olLayer.getAttributions))
      .flatMap((olLayer) => {
        const html = olLayer.getAttributions(frameState).filter(Boolean);
        if (html.length === 0) return [];
        const layer = this.getFacadeLayer_(map, olLayer);
        return html.map((item) => ({ html: item, layer }));
      });
  }

  /**
   * Capa de fachada de una capa OpenLayers.
   * @private
   * @function
   * @param {IDEE.Map} map Mapa.
   * @param {ol.layer.Base} olLayer Capa OpenLayers.
   * @returns {IDEE.layer.Layer|null} Capa de fachada.
   */
  getFacadeLayer_(map, olLayer) {
    if (!this.facadeLayers_.has(olLayer)) {
      flattenLayers(map.getLayers()).forEach((layer) => {
        const layerImpl = isFunction(layer.getImpl) ? layer.getImpl() : null;
        const own = layerImpl && isFunction(layerImpl.getLayer) ? layerImpl.getLayer() : null;
        if (own) this.facadeLayers_.set(own, layer);
      });
      if (!this.facadeLayers_.has(olLayer)) this.facadeLayers_.set(olLayer, null);
    }
    return this.facadeLayers_.get(olLayer);
  }

  /**
   * Esta función destruye este control, limpiando el HTML y anula el registro de todos los eventos.
   *
   * @public
   * @function
   * @api stable
   */
  destroy() {
    unByKey(this.eventKeys_);
    this.eventKeys_ = [];
    this.frameState_ = null;
    super.destroy();
  }
}

export default Attributions;
