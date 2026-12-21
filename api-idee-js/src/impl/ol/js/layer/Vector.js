/**
 * @module IDEE/impl/layer/Vector
 */
import ClusteredFeature from 'IDEE/feature/Clustered';
import { isNullOrEmpty, isFunction, includes } from 'IDEE/util/Utils';
import { compileSync as compileTemplate } from 'IDEE/util/Template';
import Popup from 'IDEE/Popup';
import geojsonPopupTemplate from 'templates/geojson_popup';
import * as EventType from 'IDEE/event/eventtype';
import Style from 'IDEE/style/Style';
import { get as getProj } from 'ol/proj';
import { unByKey } from 'ol/Observable';
import OLSourceVector from 'ol/source/Vector';
import OLSourceCluster from 'ol/source/Cluster';
import Layer from './Layer';
import { createVectorLayer } from '../webgl/WebGLLayerProvider';
import ImplUtils from '../util/Utils';
import Feature from '../feature/Feature';

/**
 * @classdesc
 * Esta clase es la base de todas las capas de tipo vectorial,
 * de esta clase heredan todas las capas vectoriales del API-IDEE.
 *
 * @api
 * @extends {IDEE.impl.layer.Layer}
 */
class Vector extends Layer {
  /**
   * Constructor principal de la clase. Crea una capa vectorial
   * con parámetros especificados por el usuario.
   *
   * @constructor
   * @implements {IDEE.impl.Layer}
   * @param {Mx.parameters.LayerOptions} options Parámetros opcionales para la capa.
   * - style. Define el estilo de la capa.
   * - minZoom. Zoom mínimo aplicable a la capa.
   * - maxZoom. Zoom máximo aplicable a la capa.
   * - minScale: Escala mínima.
   * - maxScale: Escala máxima.
   * - visibility. Define si la capa es visible o no. Verdadero por defecto.
   * - displayInLayerSwitcher. Indica si la capa se muestra en el selector de capas.
   * - opacity. Opacidad de capa, por defecto 1.
   * - maxExtent: La medida en que restringe la visualización a una región específica.
   * @param {Object} vendorOptions Opciones para la biblioteca base. Ejemplo vendorOptions:
   * <pre><code>
   * import OLSourceVector from 'ol/source/Vector';
   * {
   *  opacity: 0.1,
   *  source: new OLSourceVector({
   *    attributions: 'vector',
   *    ...
   *  })
   * }
   * </code></pre>
   * @api stable
   */
  constructor(options, vendorOptions) {
    super(options, vendorOptions);

    /**
     * Vector facadeVector_. Instancia de la fachada.
     */
    this.facadeVector_ = null;

    /**
     * Vector features_. Objetos geográficos de esta capa.
     */
    this.features_ = [];

    /**
     * Vector postComposeEvtKey_. "Key" tras el evento.
     */
    this.postComposeEvtKey_ = null;

    /**
     * Vector load_. Indica si la capa esta cargado o no.
     */
    this.load_ = false;

    /**
     * Vector loaded_. Indica si la capa esta cargado o no.
     */
    this.loaded_ = false;

    /**
     * Vector visibility. Define si la capa es visible o no.
     * Verdadero por defecto.
     */
    this.visibility = options.visibility !== false;

    this.maxExtent_ = options.maxExtent;

    /**
     * Vector featureStyleKeys_. "Keys" de los eventos que vigilan
     * objetos geográficos con estilo propio mientras la capa es WebGL.
     */
    this.featureStyleKeys_ = [];

    // [WARN]
    // applyOLLayerSetStyleHook();
  }

  /**
   * Este método añade la capa al mapa.
   *
   * @public
   * @function
   * @param {IDEE.impl.Map} map Implementación del mapa.
   * @api stable
   */
  addTo(map, addLayer = true) {
    this.map = map;
    this.projectionListener_ = this.projectionListener_ || this.setProjection_.bind(this);
    map.on(EventType.CHANGE_PROJ, this.projectionListener_, this);
    this.olLayer = createVectorLayer(this.vendorOptions_, this.renderer_);
    this.watchFeatureStyles_();
    this.updateSource_();
    if (!isNullOrEmpty(this.opacity_)) {
      this.setOpacity(this.opacity_);
    }
    this.setVisible(this.visibility);
    if (addLayer) {
      const olMap = this.map.getMapImpl();
      olMap.addLayer(this.olLayer);
    }

    this.olLayer.setMaxZoom(this.maxZoom);
    this.olLayer.setMinZoom(this.minZoom);
    this.olLayer.setExtent(this.maxExtent_);

    if (!isNullOrEmpty(this.options.minScale)) this.setMinScale(this.options.minScale);
    if (!isNullOrEmpty(this.options.maxScale)) this.setMaxScale(this.options.maxScale);

    this.fire(EventType.ADDED_TO_MAP);
    this.facadeVector_?.fire(EventType.ADDED_TO_MAP);
  }

  /**
   * Mientras la capa sea WebGL, vigila los objetos geográficos de su fuente:
   * WebGL ignora el estilo propio de cada objeto geográfico, por lo que si
   * alguno lo tiene la capa pasa a renderizarse con Canvas.
   * - ⚠️ Advertencia: Este método no debe ser llamado por el usuario.
   * @public
   * @function
   * @api
   */
  watchFeatureStyles_() {
    this.unwatchFeatureStyles_();
    if (!this.isWebGL()) {
      return;
    }
    const olLayer = this.olLayer;
    const check = (olFeatures) => {
      if (this.olLayer === olLayer && olFeatures.some((f) => !isNullOrEmpty(f?.getStyle()))) {
        this.useCanvasRenderer('webgl_fallback_feature_style');
      }
    };
    const watchSource = () => {
      unByKey(this.featureStyleKeys_.splice(1));
      const source = olLayer.getSource();
      if (isNullOrEmpty(source)) {
        return;
      }
      this.featureStyleKeys_.push(...source.on(['addfeature', 'changefeature'], (evt) => check([evt.feature])));
      check(source.getFeatures());
    };
    this.featureStyleKeys_.push(olLayer.on('change:source', watchSource));
    watchSource();
  }

  /**
   * Cambia la capa a Canvas y deja de vigilar los estilos
   * - ⚠️ Advertencia: Este método no debe ser llamado por el usuario.
   * @public
   * @function
   * @param {string} reason Clave i18n (exception) del motivo del cambio.
   * @returns {Boolean} Verdadero si se ha cambiado la capa.
   * @api
   */
  useCanvasRenderer(reason) {
    const canvasStyle = this.isWebGL() ? this.getCanvasStyle() : undefined;
    const changed = super.useCanvasRenderer(reason);
    if (changed) {
      this.unwatchFeatureStyles_();
      if (!isNullOrEmpty(canvasStyle)) {
        this.olLayer.setStyle(canvasStyle);
      }
    }
    return changed;
  }

  /**
   * Elimina la vigilancia de estilos propios de los objetos geográficos.
   * - ⚠️ Advertencia: Este método no debe ser llamado por el usuario.
   * @public
   * @function
   * @api
   */
  unwatchFeatureStyles_() {
    unByKey(this.featureStyleKeys_);
    this.featureStyleKeys_ = [];
  }

  /**
   * Devuelve la función de estilo Canvas de la capa,
   * también cuando la capa se renderiza con WebGL.
   *
   * @public
   * @function
   * @returns {Function|ol.style.Style|Array<ol.style.Style>|undefined} Estilo Canvas.
   * @api
   */
  getCanvasStyle() {
    if (!this.isWebGL()) {
      return this.olLayer?.getStyle();
    }
    return this.facadeVector_?.getStyle()?.getImpl()?.olStyleFn;
  }

  /**
   * Devuelve la capa para un mapa secundario.
   *
   * @public
   * @function
   * @returns {ol.layer.Base} Capa de OpenLayers para el mapa secundario.
   * @api
   */
  getSecondaryMapLayer() {
    const olLayer = super.getSecondaryMapLayer();
    if (olLayer !== this.olLayer && !isNullOrEmpty(this.getCanvasStyle())) {
      olLayer.setStyle(this.getCanvasStyle());
    }
    return olLayer;
  }

  /**
   * Este método actualiza la fuente de la capa.
   * - ⚠️ Advertencia: Este método no debe ser llamado por el usuario.
   * @public
   * @function
   * @api stable
   */
  updateSource_() {
    if (isNullOrEmpty(this.vendorOptions_.source)) {
      if (isNullOrEmpty(this.olLayer.getSource())) {
        this.olLayer.setSource(new OLSourceVector());
      }
      this.redraw();
      this.loaded_ = true;
      this.fire(EventType.LOAD, [this.features_]);
    }
  }

  /**
   * Este método devuelve si la capa es válida.
   *
   * @public
   * @function
   * @returns {Boolean} Verdadero si es válida, falso si no.
   * @api stable
   */
  isValidSource() {
    if (isNullOrEmpty(this.olLayer)) {
      return false;
    }
    if (isNullOrEmpty(this.olLayer.getSource())) {
      return false;
    }
    return true;
  }

  /**
   * Este método indica si la capa tiene rango.
   *
   * @function
   * @returns {Boolean} Verdadero.
   * @api stable
   * @expose
   */
  inRange() {
    // vectors are always in range
    return true;
  }

  /**
   * Pasa los objetos geográficos a la plantilla.
   * - ⚠️ Advertencia: Este método no debe ser llamado por el usuario.
   *
   * @public
   * @function
   * @param {ol.Feature} feature Objetos geográficos de Openlayers.
   * @returns {Object} "FeaturesTemplate.features".
   * @api stable
   */
  parseFeaturesForTemplate_(features) {
    const featuresTemplate = {
      features: [],
    };

    features.forEach((feature) => {
      const featureTemplate = {
        id: feature.getId(),
        attributes: this.recursiveExtract_(feature.getAttributes()),
      };
      featuresTemplate.features.push(featureTemplate);
    });
    return featuresTemplate;
  }

  recursiveExtract_(properties, parentKey = '') {
    const attributes = [];

    const propertyKeys = Object.keys(properties);

    propertyKeys.forEach((key) => {
      let addAttribute = true;
      // adds the attribute just if it is not in
      // hiddenAttributes_ or it is in showAttributes_
      if (!isNullOrEmpty(this.showAttributes_)) {
        addAttribute = includes(this.showAttributes_, key);
      } else if (!isNullOrEmpty(this.hiddenAttributes_)) {
        addAttribute = !includes(this.hiddenAttributes_, key);
      }

      if ((typeof properties[key] === 'object' && properties[key]) && !Array.isArray(properties[key])) {
        const values = this.recursiveExtract_(properties[key], (parentKey) ? `${parentKey} | ${key}` : key);
        attributes.push(...values);
      } else if (addAttribute) { // No se añade si es null o undefined
        const fullKey = parentKey ? `${parentKey} | ${key}` : key;
        const filter = fullKey.split(' | ');
        attributes.push({
          key: (parentKey) ? `${filter[filter.length - 2]} | ${filter[filter.length - 1]}` : key,
          value: properties[key],
        });
      }
    });

    return attributes;
  }

  /**
   * Este método añade los objetos geográficos a la capa.
   *
   * @function
   * @public
   * @param {Array<IDEE.feature>} features Objetos geográficos.
   * @param {Boolean} update Actualiza la capa.
   * @api stable
   */
  addFeatures(features, update) {
    this.features_.push(...features);

    if (update) {
      this.updateLayer_();
    }
    this.redraw();
    this.facadeVector_.initializeAutoRefresh();
  }

  /**
   * Este método añade los objetos geográficos a la capa y modifica su estilo.
   * - ⚠️ Advertencia: Este método no debe ser llamado por el usuario.
   * @function
   * @public
   * @api stable
   */
  updateLayer_() {
    const style = this.facadeVector_.getStyle();
    if (!isNullOrEmpty(style)) {
      if (style instanceof Style) {
        this.facadeVector_.setStyle(style);
      } else {
        style.apply(this.facadeVector_);
      }
    }
  }

  /**
   * Este método devuelve todos los objetos geográficos, se le puede pasar un filtro.
   *
   * @function
   * @public
   * @param {boolean} skipFilter Indica el filtro.
   * @param {IDEE.Filter} filter Filtro que se ejecuta.
   * @return {Array<IDEE.Feature>} Devuelve todos los objetos geográficos que coincidan.
   * @api stable
   */
  getFeatures(skipFilter, filter) {
    let features = this.features_;
    if (!skipFilter) features = filter.execute(features);
    return features;
  }

  /**
   * Este método devuelve un objeto geográfico por su id.
   *
   * @function
   * @public
   * @param {string|number} id Identificador del objeto geográfico..
   * @return {null|IDEE.feature} Objeto Geográfico - Devuelve el objeto geográfico con
   * ese id si se encuentra, en caso de que no se encuentre o no indique el id devuelve nulo.
   * @api stable
   */
  getFeatureById(id) {
    return this.features_.find((feature) => feature.getId() === id);
  }

  /**
   * Este método elimina todos los objetos geográficos indicado.
   *
   * @function
   * @public
   * @param {Array<IDEE.feature>} features Objetos geográficos que se eliminarán.
   * @api stable
   */
  removeFeatures(features) {
    this.features_ = this.features_.filter((f) => !(features.includes(f)));
    this.redraw();
  }

  /**
   * Este método vuelve a dibujar la capa.
   *
   * @function
   * @public
   * @api stable
   */
  redraw() {
    const olLayer = this.getLayer();
    if (!isNullOrEmpty(olLayer)) {
      let olSource = olLayer.getSource();
      if (olSource instanceof OLSourceCluster) {
        olSource = olSource.getSource();
      }
      // remove all features from ol vector
      const olFeatures = olSource.getFeatures();
      if (olFeatures.length > 0) {
        olSource.clear();
      }

      const features = this.facadeVector_.getFeatures();
      olSource.addFeatures(features.map(Feature.facade2Feature));
    }
  }

  /**
   * Este método devuelve la extensión de todos los objetos geográficos
   * filtrados por un filtro determinado.
   *
   * @function
   * @param {boolean} skipFilter Indica si se filtrará por "skip".
   * @param {IDEE.Filter} filter Filtro que se ejecutará.
   * @return {Array<number>} Devuelve los objetos geográficos.
   * @api stable
   */
  getFeaturesExtent(skipFilter, filter) {
    const features = this.getFeatures(skipFilter, filter);
    let extent = ImplUtils.getFeaturesExtent(features, this.map.getProjection().code);
    if (extent === null) {
      extent = this.map.getProjection().getExtent();
    }
    return extent;
  }

  /**
   * Este método ejecuta un objeto geográfico seleccionado.
   *
   * @function
   * @param {ol.features} features Objeto geográfico de Openlayers.
   * @param {Array} coord Coordenadas.
   * @param {Object} evt Eventos.
   * @api stable
   * @expose
   */
  selectFeatures(features, coord, evt) {
    const feature = features[0];
    if (!(feature instanceof ClusteredFeature) && (this.extract === true)) {
      if (!isNullOrEmpty(feature)) {
        const clickFn = feature.getAttribute('vendor.api_idee.click');
        if (isFunction(clickFn)) {
          clickFn(evt, feature);
        } else if (this.isGetFeatureInfoActive()) {
          const popupTemplate = !isNullOrEmpty(this.template)
            ? this.template : geojsonPopupTemplate;
          let htmlAsText = compileTemplate(popupTemplate, {
            vars: this.parseFeaturesForTemplate_(features),
            parseToHtml: false,
          });
          if (this.legend) {
            const layerLegendHTML = `<div class="m-legend">${this.legend}</div>`;
            htmlAsText = layerLegendHTML + htmlAsText;
          }
          const featureTabOpts = {
            icon: 'g-cartografia-pin',
            title: this.name,
            content: htmlAsText,
          };
          let popup = this.map.getPopup();
          if (isNullOrEmpty(popup)) {
            popup = new Popup();
            popup.addTab(featureTabOpts);
            this.map.addPopup(popup, coord);
          } else {
            popup.addTab(featureTabOpts);
          }
        }
      }
    }
  }

  /**
   * Maneja funciones de deselección de eventos.
   * - ⚠️ Advertencia: Este método no debe ser llamado por el usuario.
   * @public
   * @function
   * @api stable
   */
  unselectFeatures() {
    // this.map.removePopup();
  }

  /**
   * Este método establece la clase de la fachada.
   * La fachada se refiere a
   * un patrón estructural como una capa de abstracción con un patrón de diseño.
   *
   * @function
   * @param {object} obj Patrón diseño para capas Vector.
   * @api stable
   */
  setFacadeObj(obj) {
    this.facadeVector_ = obj;
  }

  /**
   * Este método estable la proyección de la capa.
   * - ⚠️ Advertencia: Este método no debe ser llamado por el usuario.
   * @public
   * @function
   * @param {Array<Number>} oldProj Proyecciones de Openlayers.
   * @param {Array<Number>} newProj Nueva proyección a aplicar.
   * @api stable
   */
  setProjection_(oldProj, newProj) {
    if (oldProj.code !== newProj.code) {
      const srcProj = getProj(oldProj.code);
      const dstProj = getProj(newProj.code);
      this.facadeVector_.getFeatures().forEach((feature) => feature.getImpl()
        .getFeature().getGeometry().transform(srcProj, dstProj));
    }
  }

  /**
   * Este método comprueba si un objeto es igual
   * a esta capa.
   *
   * @function
   * @param {object} obj Objeto a comparar.
   * @returns {Boolean} Verdadero es igual, falso si no.
   * @api stable
   */
  equals(obj) {
    let equals = false;
    if (obj instanceof Vector && this.constructor === obj.constructor) {
      equals = true;
    }
    return equals;
  }

  /**
   * Este método devuelve la extensión de todos los objetos geográficos, se
   * le puede pasar un filtro. Asíncrono.
   *
   * @function
   * @param {boolean} skipFilter Indica si se filtra por el filtro "skip".
   * @param {IDEE.Filter} filter Filtro.
   * @return {Array<number>} Extensión de los objetos geográficos.
   * @api stable
   */
  getFeaturesExtentPromise(skipFilter, filter) {
    return new Promise((resolve) => {
      const codeProj = this.map.getProjection().code;
      if (this.isLoaded() === true) {
        const features = this.getFeatures(skipFilter, filter);
        const extent = ImplUtils.getFeaturesExtent(features, codeProj);
        resolve(extent);
      } else {
        this.requestFeatures_().then((features) => {
        //  const featuresArr = features.features
        //    && !Array.isArray(features)
        //    && Array.isArray(features.features)
        //    ? features.features
        //    : features;
          const extent = ImplUtils.getFeaturesExtent(features, codeProj);
          resolve(extent);
        });
      }
    });
  }

  /**
   * Recarga los datos con el cargador de cada formato, conservando las ediciones locales.
   * - ⚠️ Advertencia: Este método no debe ser llamado por el usuario.
   * @public
   * @function
   */
  async refreshSource(isCurrent = () => true) {
    const layer = this.olLayer;
    const facade = this.facadeVector_;
    if (!layer || !this.loaded_ || !facade || this.source || this.vendorOptions_.source
      || !this.loader_?.loadForRefresh || !this.isAutoRefreshRemoteURL(this.url)) return;
    if (facade.isAutoRefreshPaused()) return;
    const projection = getProj(this.map.getProjection().code);
    const response = await this.loader_.loadForRefresh(
      projection,
      this.scaleLabel,
      this.layers,
      this.removeFolderChildren,
      this.label_,
      this.clampToGround,
    );
    if (!isCurrent() || this.olLayer !== layer || facade.isAutoRefreshPaused()) return;
    // Mantiene el filtro y estilo de la fachada; la sustitución solo ocurre tras cargar bien.
    facade.removeFeatures(facade.getFeatures(true));
    this.addFeatures(response.features);
    facade.resumeAutoRefresh();
    this.fire(EventType.LOAD, [response.features]);
    if (response.screenOverlay) {
      const overlay = ImplUtils.addOverlayImage(response.screenOverlay, this.map);
      this.setScreenOverlayImg(overlay);
    }
  }

  /**
   * Este método actualiza la capa.
   * @function
   * @api stable
   */
  refresh() {
    this.getLayer().getSource().clear();
  }

  /**
   * Devuelve si la capa esta cargada o no.
   *
   * @function
   * @returns {Boolean} Verdadero cargada, falso si no.
   * @api stable
   */
  isLoaded() {
    return this.loaded_;
  }

  /**
   * Este método destruye esta capa, limpiando el HTML
   * y anulando el registro de todos los eventos.
   *
   * @public
   * @function
   * @api stable
   */
  destroy() {
    this.facadeVector_?.stopAutoRefresh();
    this.unwatchFeatureStyles_();
    if (this.projectionListener_) {
      this.map.un(EventType.CHANGE_PROJ, this.projectionListener_, this);
    }
    const olMap = this.map.getMapImpl();
    if (!isNullOrEmpty(this.olLayer)) {
      this.disposeWebGLLayer_();
      olMap.removeLayer(this.olLayer);
      this.olLayer = null;
    }
    this.map = null;
  }
}

export default Vector;
