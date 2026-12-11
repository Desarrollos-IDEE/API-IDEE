/**
 * @module IDEE/control/BidirectionalLinkControl
 */
import BidirectionalLinkImplControl from 'impl/bidirectionallinkcontrol';
import template from '../../templates/bidirectionallink';
import { getValue } from './i18n/language';
import { detectVisorSchema } from './package/visorschema';
import VisorPackageRegistry from './package/visorpackageregistry';
import LinkingSession from './linking/linkingsession';
import NormativeDocumentView from './normative/normativedocumentview';
import FeatureHighlightLayer from './map/featurehighlightlayer';

/**
 * Sustituye las variables {nombre} de un texto.
 * @param {String} text Texto.
 * @param {Object} [vars] Valores.
 * @returns {String} Texto con los valores.
 */
export const formatText = (text, vars = {}) => String(text)
  .replace(/\{(\w+)\}/g, (match, key) => (vars[key] === undefined ? match : String(vars[key])));

/**
 * @classdesc
 * Coordina el ciclo de vida de la vinculación: detecta los GeoPackages con tablas
 * visor_* que se añaden al mapa y mantiene una única sesión para el paquete activo. El
 * último paquete añadido pasa a ser el activo; si hay varios en el mapa, el usuario
 * elige en el panel qué normativa se muestra. La sesión termina cuando el paquete activo
 * se quita del mapa o se sustituye.
 *
 * @api
 * @extends {IDEE.Control}
 */
export default class BidirectionalLinkControl extends IDEE.Control {
  /**
   * @constructor
   * @param {Object} [options] Opciones del control.
   * @param {function(): void} [options.onPackageDetected] Se llama al activar un paquete
   * o al seleccionar entidades vinculables, para mostrar el panel.
   * @param {function(): void} [options.onSessionEnded] Se llama al quitarse del mapa el
   * paquete activo.
   * @api
   */
  constructor(options = {}) {
    if (IDEE.utils.isUndefined(BidirectionalLinkImplControl)
      || (IDEE.utils.isObject(BidirectionalLinkImplControl)
        && IDEE.utils.isNullOrEmpty(Object.keys(BidirectionalLinkImplControl)))) {
      IDEE.exception(getValue('exception.impl'));
    }
    const impl = new BidirectionalLinkImplControl();
    super('BidirectionalLink', impl);
    impl.facadeControl = this;

    this.onPackageDetected_ = options.onPackageDetected || (() => undefined);
    this.onSessionEnded_ = options.onSessionEnded || (() => undefined);

    /**
     * Sesión del paquete activo.
     * @private
     * @type {LinkingSession|null}
     */
    this.session_ = null;

    /**
     * Orden de llegada de los paquetes; el activo es el último detectado.
     * @private
     * @type {Number}
     */
    this.arrivals_ = 0;

    /**
     * Orden de llegada del paquete activo.
     * @private
     * @type {Number}
     */
    this.activeArrival_ = 0;

    /**
     * Paquetes ya inspeccionados.
     * @private
     * @type {WeakSet<IDEE.layer.GeoPackage>}
     */
    this.inspected_ = new WeakSet();

    /**
     * Paquetes de visor con capas en el mapa, entre los que se elige el activo.
     * @private
     * @type {VisorPackageRegistry}
     */
    this.registry_ = new VisorPackageRegistry();

    /**
     * Entrada del registro del paquete activo.
     * @private
     * @type {Object|null}
     */
    this.activeEntry_ = null;

    this.view_ = null;
    this.highlighter_ = null;
    this.map_ = null;
  }

  /**
   * Texto traducido con variables.
   * @param {String} key Clave.
   * @param {Object} [vars] Variables.
   * @returns {String} Texto.
   */
  translate(key, vars) {
    return formatText(getValue(key), vars);
  }

  /**
   * Crea la vista y empieza a escuchar los paquetes del mapa, incluidos los que ya
   * estaban añadidos.
   * @public
   * @function
   * @param {IDEE.Map} map Mapa.
   * @returns {HTMLElement} Vista del control.
   * @api
   */
  createView(map) {
    this.map_ = map;
    const html = IDEE.template.compileSync(template, {
      vars: { translations: { title: getValue('title'), selector: getValue('selector.label') } },
    });
    this.view_ = new NormativeDocumentView(html, {
      onActivateArticle: (articleId) => this.session_?.activateArticle(articleId),
      onClear: () => this.session_?.clear(),
      onCenter: () => this.session_?.center(),
      onSelectPackage: (arrival) => this.selectEntry_(this.registry_.getByArrival(arrival)),
    }, (key, vars) => this.translate(key, vars));
    this.view_.showEmpty();
    this.highlighter_ = new FeatureHighlightLayer(
      map,
      (feature) => this.getImpl().cloneFeature(feature),
    );
    map.on(IDEE.evt.ADDED_GEOPACKAGE, this.onAddedGeoPackages_, this);
    map.on(IDEE.evt.REMOVED_LAYER, this.onRemovedLayers_, this);
    this.onAddedGeoPackages_(map.geopackages || []);
    return html;
  }

  /**
   * Sesión del paquete activo.
   * @public
   * @function
   * @returns {LinkingSession|null} Sesión o null si no hay paquete activo.
   * @api
   */
  getSession() {
    return this.session_;
  }

  /**
   * Paquetes de visor con capas en el mapa, en orden de llegada.
   * @public
   * @function
   * @returns {Array<IDEE.layer.GeoPackage>} Paquetes que se pueden mostrar en el panel.
   * @api
   */
  getPackages() {
    return this.registry_.list().map(({ geopackage }) => geopackage);
  }

  /**
   * Muestra en el panel la normativa de un paquete de visor del mapa.
   * @public
   * @function
   * @param {IDEE.layer.GeoPackage} geopackage Paquete (uno de getPackages()).
   * @returns {Boolean} Verdadero si el paquete está disponible.
   * @api
   */
  selectPackage(geopackage) {
    const entry = this.registry_.get(geopackage);
    this.selectEntry_(entry);
    return entry !== null;
  }

  /**
   * Activa un paquete del registro si no es ya el activo.
   * @private
   * @param {Object|null} entry Entrada del registro.
   */
  selectEntry_(entry) {
    if (entry !== null && entry !== this.activeEntry_) {
      this.startSession_(entry);
    }
  }

  /**
   * Inspecciona los paquetes que aún no se han visto.
   * @private
   * @param {Array<IDEE.layer.GeoPackage>} geopackages Paquetes del mapa.
   */
  onAddedGeoPackages_(geopackages) {
    (Array.isArray(geopackages) ? geopackages : [geopackages])
      .filter((geopackage) => geopackage && !this.inspected_.has(geopackage))
      .forEach((geopackage) => {
        this.inspected_.add(geopackage);
        this.arrivals_ += 1;
        this.inspect_(geopackage, this.arrivals_);
      });
  }

  /**
   * Espera al paquete y lo activa si publica tablas de visor. Los paquetes que no se
   * pueden leer ya los notifica la API al añadirse al mapa.
   * @private
   * @param {IDEE.layer.GeoPackage} geopackage Paquete.
   * @param {Number} arrival Orden de llegada.
   * @returns {Promise<void>} Fin de la inspección.
   */
  inspect_(geopackage, arrival) {
    return geopackage.whenReady()
      .then(() => {
        const schema = detectVisorSchema(geopackage.getMetadata());
        if (schema.isVisorPackage && this.map_) {
          this.activate_(geopackage, schema, arrival);
        }
      })
      .catch((error) => {
        window.console.warn(`BidirectionalLink: ${geopackage.name}`, error);
      });
  }

  /**
   * Indica si una capa está en el mapa.
   * @private
   * @param {Object} layer Capa.
   * @returns {Boolean} Verdadero si está.
   */
  isOnMap_(layer) {
    return this.map_ !== null && this.map_.getLayers().includes(layer);
  }

  /**
   * Indica si alguna capa de un paquete está en el mapa.
   * @private
   * @param {IDEE.layer.GeoPackage} geopackage Paquete.
   * @returns {Boolean} Verdadero si alguna está.
   */
  hasLayersOnMap_(geopackage) {
    return geopackage.getLayers().some((layer) => this.isOnMap_(layer));
  }

  /**
   * Registra el paquete y lo activa si es el último que ha llegado.
   * ADDED_GEOPACKAGE incluye todos los paquetes de map.geopackages, también aquellos
   * cuyas capas se quitaron (siguen en la lista mientras no se use removeGeoPackage). Un
   * paquete sin capas en el mapa no se registra ni se activa, y se olvida para
   * inspeccionarlo de nuevo si sus capas se vuelven a añadir.
   * @private
   * @param {IDEE.layer.GeoPackage} geopackage Paquete.
   * @param {Object} schema Detección del esquema.
   * @param {Number} arrival Orden de llegada.
   */
  activate_(geopackage, schema, arrival) {
    if (this.hasLayersOnMap_(geopackage)) {
      const entry = this.registry_.add({ geopackage, schema, arrival });
      if (arrival > this.activeArrival_) {
        this.activeArrival_ = arrival;
        this.selectEntry_(entry);
      }
    } else {
      this.inspected_.delete(geopackage);
    }
    this.renderSelector_();
  }

  /**
   * Sustituye la sesión activa por la de un paquete del registro.
   * @private
   * @param {{geopackage: IDEE.layer.GeoPackage, schema: Object}} entry Entrada.
   */
  startSession_(entry) {
    const { geopackage, schema } = entry;
    this.endSession_();
    this.activeEntry_ = entry;
    this.onPackageDetected_();
    if (typeof geopackage.getAttributeRows === 'function') {
      this.session_ = new LinkingSession({
        geopackage,
        schema,
        view: this.view_,
        highlighter: this.highlighter_,
        isOnMap: (layer) => this.isOnMap_(layer),
        clearMapSelection: () => this.map_.getFeatureHandler().clearSelectedFeatures(),
        fitExtent: (extent) => this.map_.setBbox(extent),
        onMapSelection: () => this.onPackageDetected_(),
        translate: (key, vars) => this.translate(key, vars),
      });
      this.session_.start();
    } else {
      this.view_.showError(geopackage.legend || geopackage.name, getValue('errors.unsupported_core'));
    }
    this.renderSelector_();
  }

  /**
   * Termina la sesión activa.
   * @private
   */
  endSession_() {
    if (this.session_) {
      this.session_.dispose();
      this.session_ = null;
    }
    this.activeEntry_ = null;
  }

  /**
   * Actualiza el selector del panel: se muestra si hay varios paquetes de visor o si,
   * sin paquete activo, queda alguno que elegir.
   * @private
   */
  renderSelector_() {
    if (this.view_) {
      const visible = this.registry_.size > 1
        || (this.registry_.size === 1 && this.activeEntry_ === null);
      this.view_.setPackages(
        visible ? this.registry_.options((geopackage) => geopackage.legend || geopackage.name) : [],
        this.activeEntry_ ? this.activeEntry_.arrival : null,
      );
    }
  }

  /**
   * Termina la sesión si su paquete ya no tiene capas en el mapa y quita del selector
   * los paquetes sin capas en el mapa. Esos paquetes se podrán volver a activar si sus
   * capas se añaden de nuevo.
   * @private
   * @param {Array<Object>|Object} removed Capas quitadas.
   */
  onRemovedLayers_(removed) {
    if (this.session_ && !this.session_.handleRemovedLayers(removed)) {
      this.endSession_();
      this.onSessionEnded_();
    }
    const pruned = this.registry_.prune((geopackage) => this.hasLayersOnMap_(geopackage));
    pruned.forEach(({ geopackage }) => this.inspected_.delete(geopackage));
    if (pruned.includes(this.activeEntry_)) {
      this.endSession_();
    }
    this.renderSelector_();
  }

  /**
   * Deja de escuchar el mapa y libera la sesión, el resaltado y la vista.
   * @public
   * @function
   * @api
   */
  destroy() {
    if (this.map_) {
      this.map_.un(IDEE.evt.ADDED_GEOPACKAGE, this.onAddedGeoPackages_, this);
      this.map_.un(IDEE.evt.REMOVED_LAYER, this.onRemovedLayers_, this);
    }
    this.endSession_();
    if (this.highlighter_) {
      this.highlighter_.destroy();
    }
    if (this.view_) {
      this.view_.destroy();
    }
    this.highlighter_ = null;
    this.view_ = null;
    this.map_ = null;
    this.getImpl().destroy();
  }
}
