/**
 * @module IDEE/Layer
 */
import Exception from '../exception/exception';
import * as parserParameter from '../parameter/parameter';
import Base from '../Base';
import {
  isUndefined, isBoolean, isArray, isNullOrEmpty, isFunction, isObject, isString, isNull,
  normalize, generateRandom, isPositiveNumber, serializeUrlParams,
} from '../util/Utils';
import { getValue } from '../i18n/language';
import * as EventType from '../event/eventtype';
import * as LayerType from './Type';

// No copia estado a diferencia de Base.clone()
const autoRefreshTimers = new WeakMap();

/**
 * @classdesc
 * De esta clase heredadan todas las capas base.
 *
 * @property {string} idLayer Identificador de la capa.
 * @property {string} type Tipo de la capa.
 * @property {string} url URL del servicio.
 * @property {string} name Nombre de la capa.
 * @property {Boolean} transparent (deprecated) Falso si es una capa base,
 * verdadero en caso contrario.
 * @property {Array<Number>} userMaxExtent MaxExtent proporcionado por el usuario, la medida en que
 * restringe la visualización a una región específica.
 * @property {string} legend Indica el nombre que queremos que aparezca en el árbol
 * de contenidos, si lo hay.
 * @property {Boolean} isBase Define si la capa es base.
 * @property {IDEE.layer.Section} section_ Indica si la capa pertenece a una sección.
 *
 * @api
 * @extends {IDEE.Base}
 */
class LayerBase extends Base {
  /**
   * Constructor principal de la clase. Crea una capa
   * con parámetros especificados por el usuario.
   * @constructor
   * @extends {IDEE.facade.Base}
   * @param {string|Mx.parameters.Layer} userParameters Parámetros proporcionados por el usuario.
   * - attribution: Atribución de la capa.
   * - name: Nombre de la capa.
   * - isBase: Indica si la capa es base.
   * - transparent (deprecated): Falso si es una capa base, verdadero en caso contrario.
   * - maxExtent: La medida en que restringe la visualización a una región específica.
   * - legend: Nombre asociado en el árbol de contenidos, si usamos uno.
   * - minZoom. Zoom mínimo aplicable a la capa.
   * - maxZoom. Zoom máximo aplicable a la capa.
   * - url: url del servicio.
   * - refreshInterval: Activa el autorefresco con un intervalo en milisegundos.
   *   Debe ser un entero positivo no superior a 2147483647; cero no fija intervalo propio.
   * @param {Object} impl Implementación.
   * @api
   */
  constructor(userParameters, impl) {
    // calls the super constructor
    super(impl);
    this.constructorParameters = { userParameters, impl };

    // This layer is of parameters.
    const parameter = parserParameter.layer(userParameters);

    /**
     * attribution: Atribución de la capa.
     * @private
     */
    this.attribution_ = LayerBase.normalizeAttribution(userParameters.attribution);

    /**
     * Layer type: Tipo de la capa.
     */
    this._type = parameter.type;

    /**
     * Layer url: URL del servicio.
     */
    this.url = parameter.url;

    /**
     * Layer name: Nombre de la capa.
     */
    this.name = parameter.name;

    /**
     * Layer transparent:
     * Falso si es una capa base, verdadero en caso contrario.
     */
    this.transparent = true;
    if (!isNullOrEmpty(parameter.transparent)) {
      this.transparent = parameter.transparent;
    } else if (!isNullOrEmpty(userParameters.isBase)) {
      this.transparent = !userParameters.isBase;
    }

    /**
     * Layer isBase:
     * Verdadero si es una capa base, falso en caso contrario.
     */
    this.isBase = !this.transparent;

    /**
     * Layer maxExtent_:
     * La medida en que restringe la visualización a una región específica.
     */
    this.maxExtent_ = null;

    /**
     * Layer zindex_: z-index de la capa.
     */
    this.zindex_ = null;

    /**
     * Layer map_: Mapa (IDEE.map).
     */
    this.map_ = null;

    /**
     * Layer userMaxExtent:
     * MaxExtent proporcionado por el usuario, la medida en que
     * restringe la visualización a una región específica.
     */
    this.userMaxExtent = parameter.maxExtent || userParameters.maxExtent;

    /**
     * Layer Legend:
     * Indica el nombre que queremos que aparezca en el árbol de contenidos, si lo hay.
     */
    this.legend = parameter.legend;

    /**
     * Zoom mínimo aplicable a la capa.
     */
    this.minZoom = parameter.minZoom || Number.NEGATIVE_INFINITY;

    /**
     * Zoom máximo aplicable a la capa.
     */
    this.maxZoom = parameter.maxZoom || Number.POSITIVE_INFINITY;

    this.idLayer = generateRandom(parameter.type, parameter.name).replace(/[^a-zA-Z0-9\-_]/g, '');

    /**
     * Indica si la extensión máxima se ha restablecido.
     * @private
     */
    this.isReset_ = false;

    /**
     * Sección de la capa.
     *
     * @private
     * @type {IDEE.layer.Section}
     * @api
     */
    this.section_ = null;

    /**
     * Contenedor que representa la capa en REST
     *
     * @private
     * @type {Object}
     */
    this.restContainer_ = null;

    // Único intervalo configurado; un mapa con intervalo válido puede sobrescribirlo.
    const interval = parameter.refreshInterval;
    this.refreshInterval_ = isPositiveNumber(interval) && interval % 1 === 0
      && interval <= 2147483647 ? interval : undefined;
  }

  /**
   * Devuelve el tipo de layer.
   *
   * @function
   * @getter
   * @returns {String} Tipo.
   * @api
   */
  get type() {
    return this._type;
  }

  /**
   * Sobrescribe el tipo de capa.
   *
   * @function
   * @setter
   * @param {String} newType Nuevo tipo.
   * @api
   */
  set type(newType) {
    if (!isUndefined(newType)
      && !isNullOrEmpty(newType) && (newType !== this._type)) {
      Exception('El tipo de capa debe ser \''
        .concat(this._type)
        .concat('\' pero se ha especificado \'').concat(newType).concat('\''));
    }
  }

  /**
   * Devuelve la atribución de la capa.
   *
   * @function
   * @getter
   * @return {String|Object|undefined} Atribución de la capa.
   * @api
   */
  get attribution() {
    return this.attribution_;
  }

  /**
   * Sobrescribe la atribución de la capa y lanza el evento CHANGE_ATTRIBUTION.
   *
   * @function
   * @setter
   * @param {String|Object} newAttribution Nueva atribución.
   * @api
   */
  set attribution(newAttribution) {
    this.setAttribution(newAttribution);
  }

  /**
   * Devuelve la leyenda de la capa.
   * La Leyenda indica el nombre que queremos que aparezca en el árbol de contenidos, si lo hay.
   *
   * @function
   * @getter
   * @return {IDEE.layer.GeoTIFF.impl.legend} Leyenda de la capa.
   * @api
   */
  get legend() {
    return this.getImpl().legend;
  }

  /**
   * Sobrescribe la leyenda de la capa.
   * La Leyenda indica el nombre que queremos que aparezca en el árbol de contenidos, si lo hay.
   *
   * @function
   * @setter
   * @param {String} newLegend Nueva leyenda.
   * @api
   */
  set legend(newLegend) {
    if (isNullOrEmpty(newLegend)) {
      this.getImpl().legend = this.name;
    } else {
      this.getImpl().legend = newLegend;
    }
  }

  /**
   * Devuelve la leyenda de la capa.
   * Indica el nombre que queremos que aparezca en el árbol de contenidos, si lo hay.
   * @function
   * @public
   * @returns {IDEE.layer.impl.legend} Leyenda.
   * @api
   */
  getLegend() {
    return this.getImpl().legend;
  }

  /**
   * Sobrescribe la leyenda de la capa.
   * Indica el nombre que queremos que aparezca en el árbol de contenidos, si lo hay.
   * @function
   * @public
   * @param {String} newLegend Nueva leyenda.
   * @api
   */
  setLegend(newLegend) {
    this.legend = newLegend;
    this.getImpl().legend = newLegend;
  }

  /**
   * Devuelve la url del servicio.
   *
   * @function
   * @getter
   * @public
   * @returns {IDEE.layer.impl.url} URL del servicio.
   * @api
   */
  get url() {
    return this.getImpl().url;
  }

  /**
   * Modifica la url del servicio.
   * @function
   * @setter
   * @public
   * @param {String} newUrl Nueva URL.
   * @api
   */
  set url(newUrl) {
    this.getImpl().url = newUrl;
  }

  /**
   * Nombre de la capa.
   * @function
   * @getter
   * @public
   * @returns {IDEE.layer.impl.name}
   * @api
   */
  get name() {
    return this.getImpl().name;
  }

  /**
   * Sobrescribe el nombre de la capa.
   * @function
   * @setter
   * @public
   * @param {String} newName Nuevo nombre de la capa.
   * @api
   */
  set name(newName) {
    let newNamep = newName;
    if (isUndefined(newName)) {
      const randomNumber = Math.floor(Math.random() * 9000) + 1000;
      newNamep = `layer_${randomNumber}`;
    }
    this.getImpl().name = newNamep;
  }

  /**
   * Devuelve el valor de la propiedad "isBase" de la capa.
   * @function
   * @getter
   * @public
   * @returns {IDEE.layer.impl.transparent} Valor de la propiedad "isBase".
   * @api
   */
  get isBase() {
    return this.getImpl().isBase;
  }

  /**
   * Sobrescribe el valor de la propiedad "isBase".
   * @function
   * @setter
   * @public
   * @param {Boolean} newIsBase  Nuevo valor para la propiedad "isBase".
   * @api
   */
  set isBase(newIsBase) {
    if (!isNullOrEmpty(newIsBase)) {
      if (isString(newIsBase)) {
        this.getImpl().isBase = newIsBase === 'true';
        this.transparent = newIsBase !== 'true';
      } else {
        this.transparent = !newIsBase;
        this.getImpl().isBase = newIsBase;
      }
    } else {
      this.getImpl().isBase = false;
      this.transparent = true;
    }
  }

  /**
   * Devuelve el valor de la propiedad "transparent" de la capa.
   * @function
   * @getter
   * @public
   * @returns {IDEE.layer.impl.transparent} Valor de la propiedad "transparent".
   * @api
   * @deprecated
   */
  get transparent() {
    return this.getImpl().transparent;
  }

  /**
   * Sobrescribe el valor de la propiedad "transparent".
   * @function
   * @setter
   * @public
   * @param {Boolean} newTransparent  Nuevo valor para la propiedad "transparent".
   * @api
   * @deprecated
   */
  set transparent(newTransparent) {
    if (!isNullOrEmpty(newTransparent)) {
      if (isString(newTransparent)) {
        this.getImpl().transparent = (normalize(newTransparent) === 'true');
      } else {
        this.getImpl().transparent = newTransparent;
      }
    } else {
      this.getImpl().transparent = true;
    }
  }

  /**
   * Devuelve verdadero si la capa estará en el "DisplayInLayerSwitcher".
   * @function
   * @getter
   * @public
   * @returns {IDEE.layer.impl.displayInLayerSwitcher} Verdadero si esta en el
   * "DisplayInLayerSwitcher", falso si no.
   * @api
   */
  get displayInLayerSwitcher() {
    return this.getImpl().displayInLayerSwitcher;
  }

  /**
   * Sobrescribe la propiedad "displayInLayerSwitcher" de la capa.
   * @function
   * @setter
   * @public
   * @param {Boolean} newDisplayInLayerSwitcher Verdadero si esta en el
   * "DisplayInLayerSwitcher", falso si no.
   * @api
   */
  set displayInLayerSwitcher(newDisplayInLayerSwitcher) {
    if (!isNullOrEmpty(newDisplayInLayerSwitcher)) {
      if (isString(newDisplayInLayerSwitcher)) {
        this.getImpl().displayInLayerSwitcher = (normalize(newDisplayInLayerSwitcher) === 'true');
      } else {
        this.getImpl().displayInLayerSwitcher = newDisplayInLayerSwitcher;
      }
    } else {
      this.getImpl().displayInLayerSwitcher = true;
    }
  }

  /**
   * Este método devuelve el identificador de la capa.
   *
   * @function
   * @returns {String} Devuelve el identificador de la capa.
   * @api
   */
  getId() {
    return this.idLayer;
  }

  /**
   * Este método establece el identificador de la capa.
   *
   * @function
   * @param {String} newID Nuevo identificador para la capa.
   * @api
   */
  setId(newID) {
    if (!isNullOrEmpty(this.map_)) {
      const findId = this.map_.getLayers().find((layer) => {
        let result = null;
        if (layer.constructor.name === 'WMC') {
          result = layer.layers.find((layerwmc) => {
            return layerwmc.idLayer === newID;
          });
        } else {
          result = layer.idLayer === newID;
        }
        return result;
      });
      if (isUndefined(findId)) {
        this.map_.getFeatureHandler().changeNamePrevs(this.idLayer, newID);
        this.idLayer = newID;
      } else {
        Exception(getValue('exception').id_exists);
      }
    }
  }

  /**
   * Este método calcula la extensión máxima de esta capa.
   *
   * @function
   * @returns {IDEE.layer.maxExtent} Devuelve la extensión máxima de esta capa.
   * @api
   */
  getMaxExtent() {
    let maxExtent = this.userMaxExtent; // 1
    if (isNullOrEmpty(maxExtent)) {
      maxExtent = this.map_.userMaxExtent; // 2
      if (isNullOrEmpty(maxExtent)) {
        maxExtent = this.map_.getProjection().getExtent(); // 3
      }
    }
    return maxExtent;
  }

  /**
   * Este método calcula la extensión máxima de esta capa.
   *
   * @function
   * @returns {IDEE.layer.maxExtent} Devuelve una promesa, con la extensión máxima de esta capa.
   * @api
   */
  calculateMaxExtent() {
    return new Promise((resolve) => { resolve(this.getMaxExtent()); });
  }

  /**
   * Este método cambia la extensión máxima de la capa.
   *
   * @function
   * @param {String} maxExtent Nuevo valor para el "MaxExtent".
   * @api
   * @export
   */
  setMaxExtent(maxExtent) {
    this.userMaxExtent = maxExtent;
    if (!isArray(maxExtent) && isObject(maxExtent)) {
      this.userMaxExtent = [
        maxExtent.x.min,
        maxExtent.y.min,
        maxExtent.x.max,
        maxExtent.y.max,
      ];
    }
    if (isFunction(this.getImpl().setMaxExtent)) {
      if (isNullOrEmpty(maxExtent)) {
        this.resetMaxExtent();
      } else {
        this.getImpl().setMaxExtent(maxExtent);
      }
    }
  }

  /**
   * Este método restablece la extensión máxima de la capa.
   * @function
   * @api
   */
  resetMaxExtent() {
    this.userMaxExtent = null;
    this.isReset_ = true;
    this.calculateMaxExtent().then((maxExtent) => {
      if (isFunction(this.getImpl().setMaxExtent)) {
        this.getImpl().setMaxExtent(maxExtent);
      }
      this.isReset_ = false;
    });
  }

  /**
   * La instancia del mapa de la fachada.
   *
   * @function
   * @public
   * @param {IDEE.map} map Instancia del mapa creado con la fachada.
   * @api
   * @export
   */
  setMap(map) {
    this.map_ = map;
  }

  /**
   * Inicia el autorefresco tras incorporar la capa. Prima el intervalo válido del mapa;
   * si no existe, se utiliza el último intervalo configurado en la capa.
   * - ⚠️ Advertencia: Este método no debe ser llamado por el usuario.
   * @param {Number|undefined} interval Intervalo del mapa en milisegundos.
   * @public
   */
  startAutoRefresh(interval = this.getAutoRefreshInterval()) {
    const impl = this.getImpl();
    if (!impl.getMap()) return;
    let state = autoRefreshTimers.get(this);
    if (state && (state.timer !== undefined || state.map !== impl.getMap())) return;
    this.refreshInterval_ = isPositiveNumber(interval) && interval % 1 === 0
      && interval <= 2147483647 ? interval : this.getAutoRefreshInterval();
    if (!state) {
      // Una capa incorporada sin intervalo también puede activarse mediante update.
      state = { pending: false, map: impl.getMap(), revision: 0 };
      autoRefreshTimers.set(this, state);
    }
    if (!this.refreshInterval_ || impl.isAutoRefreshContainer?.()) return;
    const revision = state.revision;
    state.timer = setInterval(() => {
      if (impl.getMap() !== state.map) {
        this.stopAutoRefresh();
      } else if (!state.pending) {
        state.pending = true;
        const isCurrent = () => autoRefreshTimers.get(this) === state
          && state.revision === revision && impl.getMap() === state.map;
        Promise.resolve().then(() => {
          if (isCurrent()) return impl.refreshSource(isCurrent);
          return undefined;
        }).catch((error) => {
          // eslint-disable-next-line no-console
          console.warn(getValue('exception').auto_refresh_failed, this.name, error);
        }).finally(() => { state.pending = false; });
      }
    }, this.refreshInterval_);
  }

  /**
   * Sustituye el intervalo y reinicia la programación de una capa incorporada.
   * Un valor inválido, cero o undefined desactiva el refresco.
   * @param {Number|undefined} interval Nuevo intervalo en milisegundos.
   * @public
   * @function
   * @api
   */
  updateRefreshInterval(interval) {
    this.stopAutoRefresh({ releaseResources: false });
    this.startAutoRefresh(interval);
  }

  /**
   * Comprueba si una URL permite consultar datos remotos, incluyendo rutas relativas.
   * @param {String} url URL del origen.
   * @returns {Boolean} Verdadero para HTTP o HTTPS.
   * @public
   * @function
   */
  static isAutoRefreshRemoteURL(url) {
    if (!isString(url) || !url.trim()) return false;
    try {
      return /^https?:$/.test(new URL(url, window.location.href).protocol);
    } catch (error) {
      return false;
    }
  }

  /**
   * Obtiene el último intervalo configurado, que se conserva al retirar la capa.
   * - ⚠️ Advertencia: Este método no debe ser llamado por el usuario.
   * @returns {Number|undefined} Intervalo en milisegundos; undefined si no está configurado.
   * @public
   * @function
   */
  getAutoRefreshInterval() {
    return this.refreshInterval_;
  }

  /**
   * Indica si la configuración permite autorefrescar esta capa.
   * @returns {Boolean} Configuración completa y válida.
   * - ⚠️ Advertencia: Este método no debe ser llamado por el usuario.
   * @public
   * @function
   */
  isAutoRefreshValid() {
    return this.getAutoRefreshInterval() > 0;
  }

  /**
   * Detiene el autorefresco al retirar o destruir la capa.
   * Al reprogramar conserva los recursos y la recarga pendiente.
   * @param {Object} options Opciones internas de parada.
   * @param {Boolean} options.releaseResources Libera los recursos al retirar la capa.
   * - ⚠️ Advertencia: Este método no debe ser llamado por el usuario.
   * @public
   * @function
   */
  stopAutoRefresh({ releaseResources = true } = {}) {
    const impl = this.getImpl();
    const state = autoRefreshTimers.get(this);
    if (state !== undefined) {
      clearInterval(state.timer);
      state.timer = undefined;
      state.revision += 1;
      if (releaseResources) {
        autoRefreshTimers.delete(this);
        impl?.disposeAutoRefresh();
      }
    }
    if (releaseResources && impl?.isAutoRefreshContainer?.()) {
      impl.getLayers().forEach((layer) => layer.stopAutoRefresh());
    }
  }

  /**
   * Este método devuelve la sección de esta capa, si la tiene.
   *
   * @public
   * @function
   * @returns {IDEE.layer.Section} Sección de la capa.
   * @api
   */
  getSection() {
    return this.section_;
  }

  /**
   * Este método añade la capa dentro de una sección. Una capa solo puede
   * estar dentro de una sección a la vez.
   * - ⚠️ Advertencia: Este método no debe ser llamado por el usuario.
   *
   * @function
   * @param {IDEE.layer.Section} section Sección a la que se añadirá la capa.
   * @api
   */
  setSection_(section) {
    this.section_ = section;
  }

  /**
   * Este método asigna el contenedor que representa la capa en REST
   * - ⚠️ Advertencia: Este método no debe ser llamado por el usuario.
   *
   * @function
   * @param {Object} container Contenedor con el método getRestLayer(keys).
   * @param {String} key Identificador de la capa dentro del contenedor.
   * @public
   */
  setRestContainer_(container, key) {
    this.restContainer_ = { container, key };
  }

  /**
   * Este método devuelve la cadena REST del contenedor de la capa, si este puede
   * reconstruirla mediante REST.
   * - ⚠️ Advertencia: Este método no debe ser llamado por el usuario.
   *
   * @function
   * @returns {String|null} Cadena REST del contenedor; null si no tiene o no es representable.
   * @public
   */
  getContainerRestLayer_() {
    if (isNull(this.restContainer_)) {
      return null;
    }
    const { container, key } = this.restContainer_;
    const restLayer = container.getRestLayer([key]);
    return isNullOrEmpty(restLayer) ? null : restLayer;
  }

  /**
   * Este método indica si la capa es visible.
   *
   * @function
   * @return {Boolean} Devuelve si la capa es visible o no.
   * @api
   * @export
   */
  isVisible() {
    // checks if the implementation can manage this method
    if (isUndefined(this.getImpl().isVisible)) {
      Exception(getValue('exception').isvisible_method);
    }

    return this.getImpl().isVisible();
  }

  /**
   * Tipos de capa que no soportan "extract".
   *
   * @function
   * @return {Array<String>} Tipos de capa sin soporte de "extract".
   * @api
   */
  static get EXTRACT_UNSUPPORTED_TYPES() {
    return [
      LayerType.OSM,
      LayerType.MBTiles,
      LayerType.GeoPackageTile,
      LayerType.WMC,
      LayerType.LayerGroup,
      LayerType.Terrain,
    ];
  }

  /**
   * Resuelve el valor de "extract" a partir de varios candidatos (el primero
   * definido gana). Sirve para admitir "queryable" como alias de "extract".
   * Los candidatos se pasan por parejas (extract, queryable, extract, queryable...):
   * si el valor resuelto ocupa una posición de "queryable" se avisa por consola
   * de que ese parámetro está obsoleto.
   *
   * @function
   * @param {...(Boolean|String|undefined)} candidates Candidatos por orden de prioridad.
   * @return {Boolean|String|undefined} Primer valor definido.
   * @api
   */
  static resolveExtract(...candidates) {
    const index = candidates.findIndex((value) => !isUndefined(value) && value !== null);
    if (index % 2 === 1) {
      // eslint-disable-next-line no-console
      console.warn(getValue('exception').queryable_deprecated);
    }
    return candidates[index];
  }

  /**
   * Devuelve el valor de la propiedad "extract", que indica si la capa es
   * consultable. Las capas que no soportan "extract" devuelven siempre falso.
   *
   * @function
   * @getter
   * @return {Boolean|String} Valor de la propiedad "extract".
   * @api
   */
  get extract() {
    if (LayerBase.EXTRACT_UNSUPPORTED_TYPES.includes(this.type)) {
      return false;
    }
    const { extract } = this.getImpl();
    return isUndefined(extract) || extract === null ? false : extract;
  }

  /**
   * Sobrescribe el valor de la propiedad "extract". Las cadenas "true"
   * y "false" se convierten a booleano; cualquier otro valor se conserva
   * (p. ej. las opciones de visualización de XYZ/TMS).
   *
   * Las capas que no soportan "extract" (OSM, MBTiles, GeoPackageTile, WMC,
   * LayerGroup y Terrain) ignoran la asignación y siguen devolviendo falso.
   *
   * @function
   * @setter
   * @param {Boolean|String} newExtract Nuevo valor.
   * @api
   */
  set extract(newExtract) {
    if (LayerBase.EXTRACT_UNSUPPORTED_TYPES.includes(this.type)) {
      return;
    }
    let value = newExtract;
    if (isNullOrEmpty(value)) {
      value = true;
    } else if (isString(value)) {
      const norm = normalize(value);
      if (norm === 'true' || norm === 'false') {
        value = (norm === 'true');
      }
    }
    this.getImpl().extract = value;
    // Retrocompatibilidad: "options.queryable" se mantiene sincronizado con "extract".
    if (isObject(this.options) && !isUndefined(this.options.queryable)) {
      this.options.queryable = value;
    }
  }

  /**
   * Este método indica si la capa es consultable.
   *
   * @function
   * @deprecated Este método ha quedado obsoleto, se recomienda usar "isExtractable".
   * @return {Boolean} Igual que "isExtractable".
   * @api
   * @export
   */
  isQueryable() {
    // eslint-disable-next-line no-console
    console.warn(getValue('exception').isQueryable_deprecated);
    return this.isExtractable();
  }

  /**
   * Este método indica si la capa es consultable (su propiedad "extract" no es
   * falsa). Las capas que no soportan "extract" devuelven falso. Sustituye al
   * método obsoleto "isQueryable".
   *
   * @function
   * @return {Boolean} Verdadero si la capa es consultable.
   * @api
   * @export
   */
  isExtractable() {
    return this.extract !== false;
  }

  /**
   * Este método Sobrescribe la propiedad "visibility" de la capa.
   *
   * @function
   * @param {Boolean} visibilityParam Verdadero visible, falso no visible.
   * @api
   * @export
   */
  setVisible(visibilityParam) {
    let visibility = visibilityParam;
    // checks if the param is null or empty
    if (isNullOrEmpty(visibility)) {
      Exception(getValue('exception').visibility_param);
    }

    // checks if the param is boolean or string
    if (!isString(visibility) && !isBoolean(visibility)) {
      Exception(getValue('exception').visibility_param);
    }

    // checks if the implementation can manage this method
    if (isUndefined(this.getImpl().setVisible)) {
      Exception(getValue('exception').setvisible_method);
    }

    visibility = /^1|(true)$/i.test(visibility);

    this.getImpl().setVisible(visibility);

    this.fire(EventType.LAYER_VISIBILITY_CHANGE, [{ visibility, layer: this }, this]);
  }

  /**
   * Este método indica si la capa está dentro del rango.
   *
   * @function
   * @returns {IDEE.layer.impl.inRange} Devuelve si la capa está dentro del rango.
   * @api
   * @export
   */
  inRange() {
    // checks if the implementation can manage this method
    if (isUndefined(this.getImpl().inRange)) {
      Exception(getValue('exception').inrage_method);
    }

    return this.getImpl().inRange();
  }

  /**
   * Devuelve la URL de la leyenda.
   *
   * @function
   * @returns {IDEE.layer.impl.getLegendURL} URL de la leyenda.
   * @api
   */
  getLegendURL() {
    return this.getImpl().getLegendURL();
  }

  /**
   * Sobrescribe la url de la leyenda.
   *
   * @function
   * @param {String} legendUrlParam Nueva URL.
   * @api
   */
  setLegendURL(legendUrlParam) {
    let legendUrl = legendUrlParam;
    if (isNullOrEmpty(legendUrl)) {
      legendUrl = LayerBase.LEGEND_DEFAULT;
    }
    this.getImpl().setLegendURL(legendUrl);
  }

  /**
   * Este método obtiene el índice z de esta capa.
   *
   * @function
   * @returns {Number} Devuelve el z-index.
   * @api
   */
  getZIndex() {
    return this.zindex_;
  }

  /**
   * Este método establece el z-index para esta capa.
   *
   * @function
   * @param {Number} zIndex Nuevo z-index.
   * @api
   */
  setZIndex(zIndex) {
    let newZIndex = zIndex;
    const rootGroup = this.getImpl().rootGroup;
    if (rootGroup) {
      // Si pertenece a un grupo se comprueba que no se salga de
      // los límites superior e inferior de zindex
      if (zIndex >= rootGroup.getZIndex()) {
        newZIndex = rootGroup.getZIndex() - 1;
      } else if (zIndex <= rootGroup.getZIndex() - rootGroup.getTotalLayers()) {
        newZIndex = rootGroup.getZIndex() - rootGroup.getTotalLayers() + 1;
      }
    }
    this.zindex_ = newZIndex;
    this.getImpl().setZIndex(newZIndex);
  }

  /**
   * Esta función devuelve el valor de la escala mínima para esta capa.
   *
   * @function
   * @returns {Number} Devuelve el valor de la escala mínima.
   * @api
   */
  getMinScale() {
    return this.getImpl().getMinScale();
  }

  /**
   * Esta función establece el valor de la escala mínima para esta capa.
   *
   * @function
   * @param {Number} minScale Nueva escala mínima.
   * @api
   */
  setMinScale(minScale) {
    this.getImpl().setMinScale(minScale);
  }

  /**
   * Esta función devuelve el valor de la escala máxima para esta capa.
   *
   * @function
   * @returns {Number} Devuelve el valor de la escala máxima.
   * @api
   */
  getMaxScale() {
    return this.getImpl().getMaxScale();
  }

  /**
   * Esta función establece el valor de la escala máxima para esta capa.
   *
   * @function
   * @param {Number} maxScale Nueva escala máxima.
   * @api
   */
  setMaxScale(maxScale) {
    this.getImpl().setMaxScale(maxScale);
  }

  /**
   * Este método devuelve el mínimo zoom aplicable a la capa.
   *
   * @function
   * @returns {Number} Zoom mínimo.
   * @api
   */
  getMinZoom() {
    return this.minZoom;
  }

  /**
   * Este método Sobrescribe el mínimo zoom aplicable a la capa.
   *
   * @function
   * @param {Number} zoom Nuevo zoom mínimo.
   * @api
   */
  setMinZoom(zoom) {
    this.minZoom = zoom;
    this.getImpl().setMinZoom(zoom);
  }

  /**
   * Este método devuelve el zoom máximo aplicable a la capa.
   *
   * @function
   * @return {Number} Nuevo zoom.
   * @api
   */
  getMaxZoom() {
    return this.maxZoom;
  }

  /**
   * Este método Sobrescribe el zoom máximo aplicable a la capa.
   *
   * @function
   * @param {Number} zoom Nuevo zoom.
   * @api
   */
  setMaxZoom(zoom) {
    this.maxZoom = zoom;
    this.getImpl().setMaxZoom(zoom);
  }

  /**
   * Este método obtiene la opacidad de esta capa.
   *
   * @function
   * @returns {Number} Opacidad de la capa.
   * @api
   */
  getOpacity() {
    return this.getImpl().getOpacity();
  }

  /**
   * Sobrescribe la opacidad de la capa.
   *
   * @function
   * @param {Number} opacity Opacidad de la capa.
   * @api
   */
  setOpacity(opacity) {
    this.getImpl().setOpacity(opacity);
  }

  /**
   * Este método obtiene el renderer efectivo de la capa.
   *
   * @function
   * @returns {string|undefined} Renderer de la capa ('canvas' | 'webgl')
   * @api
   */
  getRenderer() {
    return isUndefined(this.getImpl().getRenderer) ? undefined : this.getImpl().getRenderer();
  }

  /**
   * Este método devuelve la atribución de la capa.
   *
   * @function
   * @public
   * @returns {String|Object|undefined} Atribución de la capa: texto, HTML u objeto
   * con name, url, description, contentAttributions, contentType o
   * collectionsAttributions.
   * @api
   */
  getAttribution() {
    return this.attribution_;
  }

  /**
   * Este método cambia la atribución de la capa y lanza el evento CHANGE_ATTRIBUTION
   * con la atribución nueva, la anterior y la capa.
   *
   * @function
   * @public
   * @param {String|Object} attribution Atribución de la capa: texto, HTML u objeto
   * con name, url, description, contentAttributions, contentType o
   * collectionsAttributions. Vacía quita la atribución.
   * @api
   */
  setAttribution(attribution) {
    const previous = this.attribution_;
    this.attribution_ = LayerBase.normalizeAttribution(attribution);
    if (previous !== this.attribution_) {
      this.fire(EventType.CHANGE_ATTRIBUTION, [this.attribution_, previous, this]);
    }
  }

  /**
   * Este método normaliza una atribución de capa: conserva el texto, copia el objeto
   * para no modificar el del usuario y devuelve undefined si está vacía.
   *
   * @function
   * @public
   * @param {String|Object} attribution Atribución.
   * @returns {String|Object|undefined} Atribución normalizada.
   * @api
   */
  static normalizeAttribution(attribution) {
    if (isString(attribution)) return attribution.trim() === '' ? undefined : attribution;
    if (isObject(attribution) && !isArray(attribution) && Object.keys(attribution).length > 0) {
      return { ...attribution };
    }
    return undefined;
  }

  /**
   * Este método devuelve la cadena de carga de la capa mediante la API REST,
   * con el formato de parámetros nombrados documentado en OpenAPI.
   *
   * @function
   * @returns {String|null} Cadena REST de la capa; null si la capa no puede
   * reconstruirse mediante REST.
   * @api
   */
  getRestLayer() {
    return this.formatRestLayer_();
  }

  /**
   * Este método devuelve los parámetros REST comunes a todas las capas
   * a partir de su estado actual. Se omiten los valores por defecto.
   * - ⚠️ Advertencia: Este método no debe ser llamado por el usuario.
   *
   * @function
   * @returns {Object} Parámetros comunes de la capa.
   * @public
   */
  getRestParameters_() {
    const read = (getter) => {
      try {
        return getter();
      } catch (error) {
        return undefined;
      }
    };
    const impl = this.getImpl();
    const visibility = isFunction(impl.isVisible) ? read(() => this.isVisible()) : undefined;
    const opacity = isFunction(impl.getOpacity) ? read(() => this.getOpacity()) : undefined;
    const refreshInterval = this.getAutoRefreshInterval();
    return {
      name: this.name,
      legend: this.legend !== this.name ? this.legend : undefined,
      url: this.url,
      isBase: this.isBase === true ? true : undefined,
      visibility: visibility === false ? false : undefined,
      displayInLayerSwitcher: this.displayInLayerSwitcher === false ? false : undefined,
      opacity: Number.isFinite(opacity) && opacity >= 0 && opacity < 1 ? opacity : undefined,
      minZoom: Number.isFinite(this.minZoom) ? this.minZoom : undefined,
      maxZoom: Number.isFinite(this.maxZoom) ? this.maxZoom : undefined,
      maxExtent: this.userMaxExtent || undefined,
      attribution: this.attribution,
      refreshInterval: isPositiveNumber(refreshInterval) ? refreshInterval : undefined,
    };
  }

  /**
   * Este método compone la cadena REST con los parámetros comunes y los propios
   * de cada tipo de capa. Si la capa pertenece a un contenedor representable
   * devuelve la cadena de este.
   * - ⚠️ Advertencia: Este método no debe ser llamado por el usuario.
   *
   * @function
   * @param {Object} parameters Parámetros propios del tipo; sustituyen a los comunes.
   * @param {String} type Tipo con el que se reconstruirá la capa.
   * @returns {String|null} Cadena REST; null si la URL no es accesible desde otra sesión.
   * @public
   */
  formatRestLayer_(parameters = {}, type = this.type) {
    const containerRestLayer = this.getContainerRestLayer_();
    if (!isNull(containerRestLayer)) {
      return containerRestLayer;
    }
    const values = { ...this.getRestParameters_(), ...parameters };
    if (isObject(values.attribution) && !isArray(values.attribution)) {
      values.attribution = { ...values.attribution };
      delete values.attribution.id;
    }
    if (!isNullOrEmpty(values.url)) {
      values.url = LayerBase.toRestURL(values.url);
      if (isNull(values.url)) {
        return null;
      }
    }
    return `${type}*${serializeUrlParams(values)}`;
  }

  /**
   * Devuelve la URL absoluta de un recurso remoto para compartirla mediante REST.
   *
   * @function
   * @param {String} url URL del recurso, absoluta o relativa.
   * @returns {String|null} URL absoluta; null si el recurso es local
   * @public
   */
  static toRestURL(url) {
    if (!LayerBase.isAutoRefreshRemoteURL(url)) {
      return null;
    }
    if (/^https?:\/\//i.test(url)) {
      return url;
    }
    return new URL(url, window.location.href).href.replace(/%7B/gi, '{').replace(/%7D/gi, '}');
  }

  /**
   * Este método devuelve las cadenas REST de un conjunto de capas. Las capas de un mismo
   * contenedor (p. ej. las tablas de un IDEE.layer.GeoPackage) se representan con una única
   * cadena del contenedor que las incluye a todas; si el contenedor no es representable,
   * cada capa aporta la suya.
   *
   * @function
   * @param {Array<IDEE.Layer|String>} layers Capas o cadenas REST.
   * @returns {Array<{layers: Array<IDEE.Layer|String>, rest: (String|null)}>} Cadena de cada
   * grupo de capas, en el orden de su primera capa; null si no es representable.
   * @public
   * @api
   */
  static getRestLayers(layers = []) {
    const own = (layer) => {
      let rest = null;
      if (isString(layer)) {
        rest = layer;
      } else if (isFunction(layer?.getRestLayer)) {
        rest = layer.getRestLayer();
      }
      return { layers: [layer], rest: isNullOrEmpty(rest) ? null : rest };
    };
    const entries = [];
    const groups = new Map();
    /* eslint-disable no-underscore-dangle */
    layers.forEach((layer) => {
      const container = layer?.restContainer_?.container;
      if (!container) {
        entries.push({ layer });
        return;
      }
      if (!groups.has(container)) {
        const group = { container, layers: [], keys: [] };
        groups.set(container, group);
        entries.push({ group });
      }
      groups.get(container).layers.push(layer);
      groups.get(container).keys.push(layer.restContainer_.key);
    });
    /* eslint-enable no-underscore-dangle */
    return entries.flatMap(({ layer, group }) => {
      if (!group) return [own(layer)];
      const { container, keys } = group;
      const complete = isFunction(container.getLayers)
        && container.getLayers().every((child) => group.layers.includes(child));
      const rest = complete ? container.getRestLayer() : container.getRestLayer(keys);
      return isNullOrEmpty(rest)
        ? group.layers.map(own) : [{ layers: group.layers, rest }];
    });
  }

  /**
   * Este método actualiza el estado de este capa.
   *
   * @function
   * @api
   * @export
   */
  refresh() {
    // checks if the implementation can manage this method
    if (!isUndefined(this.getImpl().refresh) && isFunction(this.getImpl().refresh)) {
      this.getImpl().refresh();
    }
  }

  /**
   * Este método genera automáticamente un nombre para esta capa.
   * - ⚠️ Advertencia: Este método no debe ser llamado por el usuario.
   * @public
   * @function
   * @export
   * @api
   */
  generateName_() {
    this.name = generateRandom('layer_', '_'.concat(this.type));
  }
}

/**
 * Imagen PNG para la leyenda predeterminada.
 * @const
 * @type {String}
 * @public
 * @api
 */
Object.defineProperty(LayerBase, 'LEGEND_DEFAULT', {
  get() {
    return `${IDEE.config.STATIC_RESOURCES_URL}/imagenes/leyenda/legend-default.png`;
  },
});

/**
 * Imagen de error PNG para la leyenda predeterminada.
 * @const
 * @type {String}
 * @public
 * @api
 */
Object.defineProperty(LayerBase, 'LEGEND_ERROR', {
  get() {
    return `${IDEE.config.STATIC_RESOURCES_URL}/imagenes/leyenda/legend-error.png`;
  },
});

export default LayerBase;
