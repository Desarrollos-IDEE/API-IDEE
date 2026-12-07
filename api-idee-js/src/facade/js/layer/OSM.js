/**
 * @module IDEE/layer/OSM
 */
import OSMImpl from 'impl/layer/OSM';
import * as EventType from 'IDEE/event/eventtype';
import LayerBase from './Layer';
import {
  isUndefined, isNullOrEmpty, isObject, isString,
} from '../util/Utils';
import Exception from '../exception/exception';
import * as LayerType from './Type';
import * as parameter from '../parameter/parameter';
import { getValue } from '../i18n/language';
import Attributions from '../control/Attributions';

/**
 * @classdesc
 * La API-IDEE permite visualizar la capa de Open Street Map.
 *
 * @property {String} idLayer Identificador de la capa.
 * @property {String} name Nombre de la capa, OSM.
 * @property {String} legend Indica el nombre que queremos que aparezca en
 * el árbol de contenidos, si lo hay.
 * @property {Boolean} transparent (deprecated) Falso si es una capa base,
 * verdadero en caso contrario.
 * @property {Object} options Opciones OSM.
 * @property {Boolean} isBase Define si la capa es base.
 * @api
 * @extends {IDEE.Layer}
 */
class OSM extends LayerBase {
  /**
   * Constructor principal de la clase.
   *
   * @constructor
   * @param {string|Mx.parameters.OSM} userParameters Parámetros para la construcción de la capa.
   * - attribution: Atribución de la capa.
   * - isBase: Indica si la capa es base.
   * - transparent (deprecated): Falso si es una capa base, verdadero en caso contrario.
   * - visibility: Indica si la capa estará por defecto visible o no.
   * - displayInLayerSwitcher: Indica si la capa se muestra en el selector de capas.
   * - name: Nombre de la capa en la leyenda.
   * - legend: Indica el nombre que queremos que aparezca en el árbol de contenidos, si lo hay.
   * - type: Tipo de la capa.
   * - url: Url genera la OSM.
   * - minZoom: Zoom mínimo aplicable a la capa.
   * - maxZoom: Zoom máximo aplicable a la capa.
   * - maxExtent: La medida en que restringe la visualización a una región específica.
   * - opacity: Opacidad de capa, por defecto 1.
   * - renderer: Renderizado ('canvas' | 'webgl'). Por defecto IDEE.config.WEBGL.
   * @param {Mx.parameters.LayerOptions} options Estas opciones se mandarán
   * a la implementación de la capa.
   * - animated: Activa la animación para capas base o parámetros animados.
   * - minScale: Escala mínima.
   * - maxScale: Escala máxima.
   * @param {Object} vendorOptions Opciones para la biblioteca base. Ejemplo vendorOptions:
   * <pre><code>
   * import SourceOSM from 'ol/source/OSM';
   * {
   *  opacity: 0.1,
   *  source: new SourceOSM({
   *    attributions: 'osm',
   *    ...
   *  })
   * }
   * tileLoadFunction: <funcion>
   * </code></pre>
   * @api
   */
  constructor(userParametersVar, options = {}, vendorOptions = {}) {
    let userParameters = userParametersVar;

    // Checks if the implementation can create OSM.
    if (isUndefined(OSMImpl) || (isObject(OSMImpl) && isNullOrEmpty(Object.keys(OSMImpl)))) {
      Exception(getValue('exception').osm_method);
    }

    // Checks if the param is null or empty.
    if (isNullOrEmpty(userParameters)) {
      userParameters = 'OSM';
    }

    if (isString(userParameters) || !isUndefined(userParameters.transparent)) {
      // eslint-disable-next-line no-console
      console.warn(getValue('exception').transparent_deprecated);
    }

    // This layer is of parameters.
    const parameters = parameter.layer(userParameters, LayerType.OSM);
    const optionsVar = {
      ...parameters,
      ...options,
    };

    /**
     * Implementación.
     * @public
     * @implements {IDEE.layer.OSMImpl}
     * @type {IDEE.layer.OSMImpl}
     */
    const impl = new OSMImpl(parameters, optionsVar, vendorOptions);

    if (isNullOrEmpty(parameters.name)) {
      parameters.name = 'osm';
    }

    // Calls the super constructor.
    super(parameters, impl);
    this.constructorParameters = { userParametersVar, options, vendorOptions };

    /**
     * OSM name. Nombre de la capa, OSM.
     */
    this.name = parameters.name;

    /**
     * OSM legend. Indica el nombre que queremos que aparezca en el árbol de contenidos, si lo hay.
     */
    this.legend = parameters.legend;
    if (isNullOrEmpty(parameters.legend)) {
      this.legend = 'OpenStreetMap';
    }

    /**
     * OSM transparent.
     * Falso si es una capa base, verdadero en caso contrario.
     */
    this.transparent = parameters.transparent;

    /**
     * OSM options. Opciones OSM.
     */
    this.options = options;

    /**
     * OSM hasAttributtion. Verdadero cuando el control de attribuciones se carga
     */
    this.hasAttributtion = false;

    /**
     * OSM haveOSMLayer. Existe alguna capa que necesite el attributions.
     */
    this.haveOSMLayer = false;

    /**
     * OSM haveOSMLayer. Existe alguna capa que necesite el attributions.
     */
    this.haveOSMLayer = false;

    /**
     * OSM Attribution by dafault
     */
    if (typeof this.attribution !== 'string' || this.attribution.trim() === '') {
      const attribution = isObject(this.attribution) ? { ...this.attribution } : {};
      if (isUndefined(attribution.name)) attribution.name = 'OSM';
      if (isUndefined(attribution.description)) attribution.description = '© OpenStreetMap';
      if (isUndefined(attribution.url)) attribution.url = 'https://www.openstreetmap.org/copyright';
      this.attribution = attribution;
    }

    /** Cuando la capa es añadida al mapa, está necesita obligatoriamente los reconocimientos */
    this.on(EventType.ADDED_TO_MAP, () => {
      this.hasAttributtion = this.map_.hasControl(Attributions.NAME);
      if (!this.hasAttributtion) this.map_.addControls(Attributions.NAME);
    });
  }

  /**
   * Sobrescribe la función de carga de teselas.
   *
   * @function
   * @public
   * @param {Function} func Función de carga de teselas.
   * @api
   */
  setTileLoadFunction(func) {
    this.getImpl().setTileLoadFunction(func);
  }

  /**
   * Este método comprueba si un objeto es igual
   * a esta capa.
   *
   * @function
   * @param {Object} obj Objeto a comparar.
   * @returns {Boolean} Valor verdadero es igual, falso no lo es.
   * @api
   */
  equals(obj) {
    let equals = false;

    if (obj instanceof OSM) {
      equals = (this.url === obj.url);
      equals = equals && (this.name === obj.name);
      equals = equals && (this.idLayer === obj.idLayer);
    }
    return equals;
  }

  destroy() {
    // eslint-disable-next-line no-console
    console.log('si me destruyo');
  }

  /**
   * Este método devuelve la cadena de carga REST de la capa. La atribución de
   * OpenStreetMap la genera la propia capa, por lo que solo se comparte la del usuario.
   *
   * @function
   * @returns {String|null} Cadena REST de la capa.
   * @api
   */
  getRestLayer() {
    const { userParametersVar } = this.constructorParameters;
    return this.formatRestLayer_({
      attribution: isObject(userParametersVar) ? userParametersVar.attribution : undefined,
    });
  }
}

export default OSM;
