/* eslint-disable no-underscore-dangle */
/* eslint-disable new-cap */
/**
 * @module IDEE/impl/Layer
 */
import MObject from 'IDEE/Object';
import { isNullOrEmpty, isString } from 'IDEE/util/Utils';
import FacadeLayer from 'IDEE/layer/Layer';
import * as EventType from 'IDEE/event/eventtype';
import { ImageryLayer, Resource } from 'cesium';
import { isZoomInRange } from 'IDEE/scene/options';
import ImplUtils from '../util/Utils';
import ViewZoomRangePolicy from '../../../common/scene/ViewZoomRangePolicy';
import { createCameraView } from '../scene/adapters';

const autoRefreshProviders = new WeakMap();

/**
 * @classdesc
 * De esta clase heredarán todas las capas base.
 *
 * @api
 * @extends {IDEE.Object}
 */
class LayerBase extends MObject {
  /**
   * @classdesc
   * Constructor principal de la clase. Crea una capa
   * con parámetros especificados por el usuario.
   *
   *
   * @param {Object} options Parámetros opcionales para la capa.
   * - visibility: Define si la capa es visible o no. Verdadero por defecto.
   * - displayInLayerSwitcher: Indica si la capa se muestra en el selector de capas.
   * - opacity: Opacidad de capa, por defecto 1.
   * - minZoom: Zoom mínimo aplicable a la capa.
   * - maxZoom: Zoom máximo aplicable a la capa.
   * - maxExtent: La medida en que restringe la visualización a una región específica.
   * @param {Object} vendorOptions Pasa los "vendorOptions" heredados a la clase
   * MObject (IDEE/Object).
   *
   * @api stable
   */
  constructor(options = {}, vendorOptions = {}) {
    // calls the super constructor
    super(options);

    /**
     * Layer vendorOptions_. Opciones de proveedor para la biblioteca base.
     */
    this.vendorOptions_ = vendorOptions;

    /**
     * Layer map. La instancia del mapa.
     */
    this.map = null;

    /**
     * Layer cesiumlayer. La instancia de la capa cesium.
     */
    this.cesiumLayer = null;

    /**
     * Layer options. Opciones personalizadas para esta capa.
     */
    this.options = options;

    /**
     * Layer visibility. Indica la visibilidad de la capa.
     */
    this.visibility = this.options.visibility !== false;

    /**
     * Layer displayInLayerSwitcher. Indica si la capa se muestra en el selector de capas.
     */
    this.displayInLayerSwitcher = this.options.displayInLayerSwitcher !== false;

    /**
     * Layer zIndex. Índice z de la capa.
     */
    this.zIndex_ = null;

    /**
     * Layer opacity_. Opacidad de capa, por defecto 1.
     */
    this.opacity_ = this.options.opacity ?? 1;

    /**
      * Layer legendUrl_. Leyenda URL de esta capa.
      */
    this.legendUrl_ = FacadeLayer.LEGEND_DEFAULT;

    /**
      * Layer minZoom. Zoom mínimo aplicable a la capa.
      */
    this.minZoom = this.options.minZoom || Number.NEGATIVE_INFINITY;

    /**
     * Layer maxZoom. Zoom máximo aplicable a la capa.
     */
    this.maxZoom = this.options.maxZoom || Number.POSITIVE_INFINITY;

    this.userMaxExtent = options.maxExtent;
  }

  /**
   * Construye el proveedor habitual y conserva su fábrica para autorefresco.
   * @param {Function} Provider Constructor del proveedor de imágenes.
   * @param {Object} options Opciones del proveedor.
   * @param {Object} [initialProvider] Proveedor inicial, si ya está construido.
   * - ⚠️ Advertencia: Este método no debe ser llamado por el usuario.
   * @public
   * @function
   */
  createAutoRefreshProvider(Provider, options, initialProvider) {
    const provider = initialProvider || new Provider(options);
    if (this.isAutoRefreshRemoteURL(options.url?.url || options.url)) {
      const state = { pending: 0 };
      const track = (source) => {
        const trackedSource = source;
        if (state.release) state.release();
        const requestImage = trackedSource.requestImage;
        const wrapper = (...args) => {
          const request = requestImage.apply(trackedSource, args);
          if (!request || typeof request.then !== 'function') return request;
          state.pending += 1;
          return Promise.resolve(request).finally(() => { state.pending -= 1; });
        };
        trackedSource.requestImage = wrapper;
        state.release = () => {
          if (trackedSource.requestImage === wrapper) trackedSource.requestImage = requestImage;
        };
        return source;
      };
      state.create = () => {
        const url = Resource.createIfNeeded(options.url);
        url.setQueryParameters({ _ideeRefresh: Date.now() });
        const next = new Provider({ ...options, url });
        if (typeof this.activatePickFeatures === 'function') this.activatePickFeatures(next);
        return track(next);
      };
      // El mapa asigna el intervalo después de addTo; permite también activarlo más tarde.
      if (this.facadeLayer_.isAutoRefreshValid()) track(provider);
      this.disposeAutoRefresh();
      autoRefreshProviders.set(this, state);
    }
    return provider;
  }

  /**
   * Comprueba el origen remoto sin depender de la referencia a una fachada concreta.
   * @param {String} url URL del origen.
   * @returns {Boolean} Verdadero para HTTP o HTTPS.
   * @public
   * @function
   */
  isAutoRefreshRemoteURL(url) {
    return FacadeLayer.isAutoRefreshRemoteURL(url);
  }

  /**
   * Renueva el proveedor y su caché de imágenes conservando orden y apariencia.
   * Solo lo invoca la fachada con autorefresco habilitado.
   * - ⚠️ Advertencia: Este método no debe ser llamado por el usuario.
   * @public
   * @function
   */
  refreshSource() {
    const state = autoRefreshProviders.get(this);
    const previous = this.cesiumLayer;
    if (!state || state.pending > 0 || !previous || !this.map) return;
    // Otras capas esperan a que el globo termine de cargar antes de añadir sus entidades.
    if (!this.map.getMapImpl().scene.globe.tilesLoaded) return;
    this.replaceAutoRefreshProvider(state.create());
  }

  /**
   * Recarga la fuente manteniendo la capa y sus opciones de representación.
   * - ⚠️ Advertencia: Este método no debe ser llamado por el usuario.
   * @public
   * @function
   */
  replaceAutoRefreshProvider(provider) {
    const previous = this.cesiumLayer;
    const viewer = this.map.getMapImpl();
    const layers = viewer.imageryLayers;
    const index = layers.indexOf(previous);
    if (index < 0) return;

    const options = {
      ...this.vendorOptions_,
      rectangle: previous.rectangle,
    };
    ['alpha', 'dayAlpha', 'nightAlpha', 'brightness', 'contrast', 'hue', 'saturation',
      'gamma', 'splitDirection', 'minificationFilter', 'magnificationFilter', 'show',
      'cutoutRectangle', 'colorToAlpha', 'colorToAlphaThreshold'].forEach((key) => {
      options[key] = previous[key];
    });
    const next = new ImageryLayer(provider, options);
    layers.remove(previous, false);
    layers.add(next, index);
    this.cesiumLayer = next;
    const oldProvider = previous.imageryProvider;
    previous.destroy();
    if (provider !== oldProvider && oldProvider.dispose) oldProvider.dispose();
    viewer.scene.requestRender();
  }

  /**
   * Libera el estado
   * - ⚠️ Advertencia: Este método no debe ser llamado por el usuario.
   * @public
   * @function
   */
  disposeAutoRefresh() {
    const state = autoRefreshProviders.get(this);
    if (state?.release) state.release();
    autoRefreshProviders.delete(this);
  }

  /**
   * Este método indica si la capa es visible.
   *
   * @function
   * @returns {Boolean} Verdadero es visible, falso si no.
   * @api stable
   * @expose
 */
  isVisible() {
    let visible = false;
    if (!isNullOrEmpty(this.cesiumLayer)) {
      visible = this.cesiumLayer.show;
    } else {
      visible = this.visibility;
    }
    return visible;
  }

  /**
   * Este método indica si la capa es consultable.
   *
   * @function
   * @returns {Boolean} Devuelve falso.
   * @deprecated Obsoleto, usar "isExtractable" de la fachada (IDEE.Layer).
   * @api stable
   * @expose
   *
   */
  isQueryable() {
    return false;
  }

  /**
   * Este método indica si la capa está dentro del rango.
   *
   * @function
   * @returns {Boolean} Verdadero está dentro del rango, falso si no.
   * @api stable
   * @expose
   */
  inRange() {
    if (isNullOrEmpty(this.map) || typeof this.map.getZoom !== 'function') return true;
    const zoom = this.map.getZoom();
    if (isNullOrEmpty(zoom)) return true;
    return isZoomInRange(Number(zoom), this.minZoom, this.maxZoom);
  }

  /**
   * Crea, actualiza o retira la política que muestra la capa solo dentro de su rango de
   * zoom. Solo existe si la capa tiene minZoom o maxZoom.
   * - ⚠️ Advertencia: Este método no debe ser llamado por el usuario.
   * @function
   * @public
   */
  syncZoomRange_() {
    const limited = Number.isFinite(Number(this.minZoom)) || Number.isFinite(Number(this.maxZoom));
    if (!limited) {
      if (this.zoomRange_) this.disposeZoomRange_();
      return;
    }
    if (!this.zoomRange_) {
      if (isNullOrEmpty(this.map) || typeof this.map.getMapImpl !== 'function') return;
      const viewer = this.map.getMapImpl();
      if (isNullOrEmpty(viewer?.scene)) return;
      this.inZoomRange_ = true;
      const view = createCameraView(viewer, this.map.zoom_meters, () => this.enforceZoomRange_());
      this.zoomRange_ = new ViewZoomRangePolicy(view, (inRange) => {
        this.inZoomRange_ = inRange;
        this.applyShow_();
      });
    }
    this.zoomRange_.setRange(this.minZoom, this.maxZoom);
  }

  /**
   * Mantiene oculta una capa fuera de su rango de zoom aunque otro código la muestre, y
   * retira la política cuando la capa ya no está en el mapa.
   * - ⚠️ Advertencia: Este método no debe ser llamado por el usuario.
   * @function
   * @public
   */
  enforceZoomRange_() {
    if (isNullOrEmpty(this.map)) {
      this.disposeZoomRange_();
      return;
    }
    const target = this.cesiumLayer;
    if (this.inZoomRange_ === false && !isNullOrEmpty(target) && target.show === true) {
      target.show = false;
    }
  }

  /**
   * Retira la política de rango de zoom y vuelve a mostrar la capa si es visible.
   * - ⚠️ Advertencia: Este método no debe ser llamado por el usuario.
   * @function
   * @public
   */
  disposeZoomRange_() {
    if (this.zoomRange_) this.zoomRange_.dispose();
    this.zoomRange_ = null;
    this.inZoomRange_ = true;
    this.applyShow_();
  }

  /**
   * Muestra la capa si es visible y está dentro de su rango de zoom.
   * - ⚠️ Advertencia: Este método no debe ser llamado por el usuario.
   * @function
   * @public
   */
  applyShow_() {
    const target = this.cesiumLayer;
    if (isNullOrEmpty(target) || !('show' in target)) return;
    target.show = this.visibility !== false && this.inZoomRange_ !== false;
  }

  /**
   * Notifica que la capa se ha añadido al mapa a la implementación y a la
   * fachada (en OL el evento se emite sobre la fachada).
   * - ⚠️ Advertencia: Este método no debe ser llamado por el usuario.
   *
   * @function
   * @param {Array} args Argumentos del evento.
   * @api stable
   */
  fireAddedToMap_(args = []) {
    this.syncZoomRange_();
    this.fire(EventType.ADDED_TO_MAP, args);
    const facadeLayer = this.facadeLayer_ || this.facadeVector_;
    if (!isNullOrEmpty(facadeLayer) && facadeLayer !== this) {
      facadeLayer.fire(EventType.ADDED_TO_MAP, args);
    }
  }

  /**
   * Este método establece la visibilidad de esta capa.
   *
   * @function
   * @param {Boolean} visibility Verdadero es visibilidad, falso si no.
   * @api stable
   * @expose
   */
  setVisible(visibility) {
    this.visibility = visibility;
    this.applyShow_();
  }

  /**
   * Muestra u oculta la capa y, si es una capa base que se muestra, oculta las demás
   * capas base, como hacen en OpenLayers WMS, WMTS, MBTiles y GeoTIFF.
   * - ⚠️ Advertencia: Este método no debe ser llamado por el usuario.
   *
   * @function
   * @public
   * @param {Boolean} visibility Verdadero es visible, falso si no.
   */
  setBaseLayerVisible_(visibility) {
    this.visibility = visibility;
    if (visibility === true && this.isBase === true && !isNullOrEmpty(this.map)) {
      this.map.getBaseLayers()
        .filter((layer) => layer.getImpl() !== this && layer.isVisible())
        .forEach((layer) => layer.setVisible(false));
    }
    this.applyShow_();
  }

  /**
   * Este método devuelve el zoom mínimo de esta capa.
   *
   * @function
   * @returns {Number} Devuelve el zoom mínimo aplicable a la capa.
   * @api stable
   * @expose
   */
  getMinZoom() {
    return this.minZoom;
  }

  /**
   * Este método establece el zoom mínimo de esta capa.
   *
   * @function
   * @param {Number} zoom Zoom mínimo aplicable a la capa.
   * @api stable
   * @expose
   */
  setMinZoom(zoom) {
    this.minZoom = zoom;
    this.syncZoomRange_();
  }

  /**
   * Este método devuelve el zoom máximo de esta capa.
   *
   * @function
   * @returns {Number} Zoom máximo aplicable a la capa.
   * @api stable
   * @expose
   */
  getMaxZoom() {
    return this.maxZoom;
  }

  /**
   * Este método establece el zoom máximo de esta capa.
   *
   *
   * @function
   * @param {Number} zoom Zoom máximo aplicable a la capa.
   * @api stable
   * @expose
   */
  setMaxZoom(zoom) {
    this.maxZoom = zoom;
    this.syncZoomRange_();
  }

  /**
   * Este método devuelve el índice z de esta capa.
   *
   * @function
   * @return {Number} Índice de la capa.
   * @api stable
   * @expose
   */
  getZIndex() {
    return this.zIndex_;
  }

  /**
   * Este método establece el índice z de esta capa. El índice es la clave de
   * orden de la capa en su colección del visor (imágenes, fuentes de datos...),
   * no su posición: el mapa reordena la colección.
   *
   * @function
   * @param {Number} zIndex Índice de la capa.
   * @api stable
   * @expose
   */
  setZIndex(zIndex) {
    this.zIndex_ = zIndex;
    if (!isNullOrEmpty(this.map) && !isNullOrEmpty(this.getLayer())) {
      this.map.getImpl().sortLayers_();
    }
  }

  /**
    * Este método devuelve la opacidad de esta capa.
    *
    * @function
    * @returns {Number} Opacidad (0, 1). Predeterminado 1.
    * @api stable
    * @expose
    */
  getOpacity() {
    if (!isNullOrEmpty(this.getLayer())) {
      this.opacity_ = this.getLayer().alpha;
    }
    return this.opacity_;
  }

  /**
   * Este método establece la opacidad de esta capa.
   *
   * @function
   * @param {Number} opacity Opacidad (0, 1). Predeterminado 1.
   * @api stable
   * @expose
   */
  setOpacity(opacity) {
    let opacityParsed = opacity;
    if (!isNullOrEmpty(opacity) && isString(opacity)) {
      opacityParsed = Number(opacity);
    }
    this.opacity_ = opacityParsed;
    if (!isNullOrEmpty(this.getLayer())) {
      this.getLayer().alpha = opacityParsed;
    }
  }

  /**
   * Este método obtiene la capa Cesium creada.
   *
   * @function
   * @return {ImageryLayer} Devuelve la capa Cesium.
   * @api stable
   * @expose
   */
  getLayer() {
    return this.cesiumLayer;
  }

  /**
   * Este método establece la capa Cesium.
   *
   * @function
   * @param {ImageryLayer} layer Capa de Cesium.
   * @api stable
   * @expose
   */
  setLayer(layer) {
    const cesiumMap = this.map.getMapImpl();
    if (this.cesiumLayer !== layer) {
      const zIndex = this.cesiumLayer?._layerIndex;
      cesiumMap.imageryLayers.remove(this.cesiumLayer);
      this.cesiumLayer = layer;
      cesiumMap.imageryLayers.add(layer, zIndex);
    }
    return this;
  }

  /**
   * Este método obtiene la implementación del mapa.
   *
   * @function
   * @returns {IDEE.impl.Map} Es la implementación del mapa.
   * @api stable
   * @expose
   */
  getMap() {
    return this.map;
  }

  /**
   * Si la capa eliminada era la capa base, hace visible la primera capa base
   * que quede en el mapa (como en la implementación de OL).
   *
   * @function
   * @param {IDEE.Layer} layer Capa eliminada.
   * @param {IDEE.Map} facadeMap Mapa.
   * @api stable
   * @expose
   */
  activateBaseLayer(layer, facadeMap) {
    if (layer.isBase === true) {
      const baseLayers = facadeMap.getBaseLayers();
      if (baseLayers.length > 0) {
        baseLayers[0].setVisible(true);
      }
    }
  }

  /**
   * Guarda la fachada para limpiar el autorefresco al destruir la implementación.
   * @param {IDEE.layer.Layer} obj Fachada de la capa.
   * @public
   */
  setFacadeObj(obj) {
    this.facadeLayer_ = obj;
  }

  /**
   * Este método obtiene la URL de la leyenda.
   *
   * @function
   * @returns {String} URL de la leyenda.
   * @api stable
   * @expose
   */
  getLegendURL() {
    return this.legendUrl_;
  }

  /**
   * Este método establece la máxima extensión de la capa.
   *
   * @function
   * @param {Mx.Extent} maxExtent Máxima extensión.
   * @public
   * @api
   */
  setMaxExtent(maxExtent) {
    const rectangle = ImplUtils.convertExtentToRectangle(maxExtent);
    if (!isNullOrEmpty(this.cesiumLayer) && this.cesiumLayer.rectangle) {
      this.cesiumLayer._rectangle = rectangle;

      const index = this.map.getMapImpl().imageryLayers.indexOf(this.getLayer());
      this.map.getMapImpl().imageryLayers.remove(this.getLayer(), false);
      this.map.getMapImpl().imageryLayers.add(this.getLayer(), index);
    }
  }

  /**
   * Este método devuelve la máxima extensión de la capa.
   *
   * @function
   * @param {Mx.Extent} maxExtent Máxima extensión.
   * @public
   * @api
   */
  getMaxExtent() {
    return this.cesiumLayer.getImageryRectangle();
  }

  /**
   * Este método establece la url de la leyenda.
   *
   * @function
   * @param {String} legendUrl URL de la leyenda.
   * @api stable
   * @expose
   */
  setLegendURL(legendUrl) {
    this.legendUrl_ = legendUrl;
  }

  /**
   * Este método obtiene los niveles de zoom numéricos.
   *
   * @public
   * @returns {Number} Devuelve la resolución máxima (20).
   * @function
   * @api stable
   */
  getNumZoomLevels() {}

  /**
   * Este método ejecuta una deselección del objetos geográficos.
   *
   * @param {EntityCollection} features Cesium objetos geográficos.
   * @param {Array} coord Coordenadas.
   * @param {Object} evt Eventos.
   * @public
   * @function
   * @api stable
   * @expose
   */
  unselectFeatures(features, coord, evt) {}

  /**
   * Este método ejecuta la selección de un objetos geográficos.
   *
   * @function
   * @param {EntityCollection} features Cesium objetos geográficos.
   * @param {Array} coord Coordenadas.
   * @param {Object} evt Eventos.
   * @api stable
   * @expose
   */
  selectFeatures(features, coord, evt) {}

  /**
   * Este método indica si el mapa tiene añadido y activado el control
   * GetFeatureInfo. La consulta de información de las capas ("extract")
   * solo se realiza a través de este control.
   * - ⚠️ Advertencia: Este método no debe ser llamado por el usuario.
   *
   * @function
   * @returns {Boolean} Verdadero si el control GetFeatureInfo está activado.
   * @api stable
   */
  isGetFeatureInfoActive() {
    if (isNullOrEmpty(this.map)) {
      return false;
    }
    return this.map.getControls('getfeatureinfo')
      .some((control) => control.getImpl().activated === true);
  }
}

export default LayerBase;
