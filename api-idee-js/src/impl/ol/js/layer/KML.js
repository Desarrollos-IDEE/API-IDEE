/**
 * @module IDEE/impl/layer/KML
 */
import ClusteredFeature from 'IDEE/feature/Clustered';
import { compileSync as compileTemplate } from 'IDEE/util/Template';
import { get as getProj } from 'ol/proj';
import popupKMLTemplate from 'templates/kml_popup';
import Popup from 'IDEE/Popup';
import { isNullOrEmpty, extend } from 'IDEE/util/Utils';
import * as EventType from 'IDEE/event/eventtype';
import OLSourceVector from 'ol/source/Vector';
import Vector from './Vector';
import { createVectorLayer } from '../webgl/WebGLLayerProvider';
import LoaderKML from '../loader/KML';
import FormatKML from '../format/KML';
import ImplUtils from '../util/Utils';

/**
 * @classdesc
 * KML (Keyhole Markup Language). Las capas KML pueden ser estáticas o dinámicas.
 *
 * @api
 * @extends {IDEE.impl.layer.Vector}
 */
class KML extends Vector {
  /**
   * @classdesc
   * Constructor principal de la clase. Crea una capa KML
   * con parámetros especificados por el usuario.
   *
   * @constructor
   * @implements {IDEE.impl.layer.Vector}
   * @param {Mx.parameters.LayerOptions} options Opciones personalizadas para esta capa.
   * - label: Define si se muestra la etiqueta o no. Por defecto mostrará la etiqueta.
   * - visibility: Define si la capa es visible o no.
   * - style: Define el estilo de la capa.
   * - minZoom. Zoom mínimo aplicable a la capa.
   * - maxZoom. Zoom máximo aplicable a la capa.
   * - minScale: Escala mínima.
   * - maxScale: Escala máxima.
   * - displayInLayerSwitcher. Indica si la capa se muestra en el selector de capas.
   * - opacity. Opacidad de capa, por defecto 1.
   * - scaleLabel. Escala de la etiqueta.
   * - layers. Permite filtrar el fichero KML por nombre de carpetas.
   * - removeFolderChildren: Permite no mostrar las
   * carpetas descendientes de las carpetas filtradas. Por defecto: true.
   * - maxExtent: La medida en que restringe la visualización a una región específica.
   * @param {Object} vendorOptions Opciones para la biblioteca base. Ejemplo vendorOptions:
   * <pre><code>
   * import OLSourceVector from 'ol/source/Vector';
   * {
   *  opacity: 0.1,
   *  source: new OLSourceVector({
   *    attributions: 'kml',
   *    ...
   *  })
   * }
   * </code></pre>
   * @api stable
   */
  constructor(options, vendorOptions) {
    // calls the super constructor
    super(options, vendorOptions);

    /**
     * KML popup_. Muestra el popup.
     */
    this.popup_ = null;

    /**
     * KML tabPopup_. Ventana del popup.
     */
    this.tabPopup_ = null;

    /**
     * KML loadFeaturesPromise_. Carga los objetos geográficos de forma asincrona.
     */
    this.loadFeaturesPromise_ = null;

    /**
     * KML screenOverlayImg_. Etiqueta de imagen para la superposición de pantalla.
     */
    this.screenOverlayImg_ = null;

    /**
     * KML label_. Determina si muestra la etiqueta o no.
     */
    this.label_ = options.label;

    /**
     * KML extractStyles_. Extraer estilos del KML. Por defecto es verdadero.
     */
    this.extractStyles_ = options.extractStyles;

    /**
     * KML Visibility. Define si la capa es visible o no. Verdadero por defecto.
     */
    this.visibility = options.visibility == null ? true : options.visibility;

    /**
     * KML scaleLabel. Define la escala de la etiqueta.
     */
    this.scaleLabel = options.scaleLabel;

    /**
     * KML layers. Permite filtrar el fichero KML por nombre de carpetas.
     */
    this.layers = options.layers;

    /**
     * KML removeFolderChildren. Permite no mostrar las
     * carpetas descendientes de las carpetas filtradas.
     */
    this.removeFolderChildren = options.removeFolderChildren;
  }

  /**
   * Este método sobrescribe la visilibidad de la capa.
   *
   * @function
   * @param {Boolean} visibility Define si la capa es visible o no.
   * Verdadero por defecto.
   * @api stable
   */
  setVisible(visibility) {
    this.visibility = visibility;

    // layer
    if (!isNullOrEmpty(this.olLayer)) {
      this.olLayer.setVisible(visibility);
    }

    // screen overlay
    if (!isNullOrEmpty(this.screenOverlayImg_)) {
      let display = 'none';
      if (visibility === true) {
        display = 'inherit';
      }
      this.screenOverlayImg_.style.display = display;
    }
  }

  /**
   * Crea el cargador específico de esta capa con el mapa y formato actuales.
   * @private
   * @returns {LoaderKML} Cargador KML.
   */
  getLoader() {
    return new LoaderKML(this.map, this.url, this.formater_);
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
    this.changeProjectionHandler_ = this.setProjection_.bind(this);
    map.on(EventType.CHANGE_PROJ, this.changeProjectionHandler_, this);
    this.formater_ = new FormatKML({
      label: this.label_,
      extractStyles: this.extractStyles_,
    });
    this.loader_ = this.getLoader();
    this.olLayer = createVectorLayer(extend({
      extent: this.maxExtent_,
      opacity: this.opacity_,
    }, this.vendorOptions_, true), this.renderer_);
    this.watchFeatureStyles_();
    this.updateSource_();
    // sets its visibility if it is in range
    // if (this.options.visibility !== false) {
    this.setVisible(this.visibility);
    // }
    // sets its z-index
    if (this.zIndex_ !== null) {
      this.setZIndex(this.zIndex_);
    }
    const olMap = this.map.getMapImpl();
    this.olLayer.setMaxZoom(this.maxZoom);
    this.olLayer.setMinZoom(this.minZoom);

    if (!isNullOrEmpty(this.options.minScale)) this.setMinScale(this.options.minScale);
    if (!isNullOrEmpty(this.options.maxScale)) this.setMaxScale(this.options.maxScale);

    if (addLayer) {
      olMap.addLayer(this.olLayer);
      this.facadeVector_?.fire(EventType.ADDED_TO_MAP);
    }
  }

  /**
   * Este método selecciona un objeto geográfico.
   * @public
   * @function
   * @param {ol.Feature} feature Objeto geográfico de Openlayers.
   * @api stable
   */
  selectFeatures(features, coord, evt) {
    const feature = features[0];
    if (!(feature instanceof ClusteredFeature) && this.extract === true
      && this.isGetFeatureInfoActive()) {
      // TODO: manage multiples features
      if (!isNullOrEmpty(feature)) {
        const featureName = feature.getAttribute('name');
        const featureDesc = feature.getAttribute('description');
        const featureCoord = feature.getImpl().getFeature().getGeometry().getFirstCoordinate();
        const popupTemplate = !isNullOrEmpty(this.template)
          ? this.template : popupKMLTemplate;
        let htmlAsText = compileTemplate(popupTemplate, {
          vars: {
            name: featureName,
            desc: featureDesc,
          },
          parseToHtml: false,
        });
        if (this.legend) {
          const layerLegendHTML = `<div class="m-legend">${this.legend}</div>`;
          htmlAsText = layerLegendHTML + htmlAsText;
        }
        this.tabPopup_ = {
          icon: 'g-cartografia-comentarios',
          title: featureName,
          content: htmlAsText,
        };

        const popup = this.map.getPopup();

        if (isNullOrEmpty(popup)) {
          this.popup_ = new Popup();
          this.popup_.addTab(this.tabPopup_);
          this.map.addPopup(this.popup_, featureCoord);
        } else {
          popup.addTab(this.tabPopup_);
        }
      }
    }
  }

  /**
   * Evento que se produce cuando se deja de hacer clic sobre
   * un objeto geográfico.
   *
   * @public
   * @function
   * @api stable
   */
  unselectFeatures() {
    if (!isNullOrEmpty(this.popup_)) {
      this.popup_.hide();
      this.popup_ = null;
    }
  }

  /**
   * Este método sobrescribe la fuente de la capa.
   * - ⚠️ Advertencia: Este método no debe ser llamado por el usuario.
   *
   * @public
   * @function
   * @param {boolean} force Indica si se debe forzar la solicitud
   * de objetos geográficos.
   * @api stable
   */
  updateSource_(force) {
    if (isNullOrEmpty(this.vendorOptions_.source)) {
      const loading = this.requestFeatures_(force);
      loading.then((response) => {
        this.olLayer.setSource(new OLSourceVector({
          loader: () => {
            const screenOverlay = response.screenOverlay;
            // removes previous features
            this.facadeVector_.clear();
            this.loaded_ = true;
            this.facadeVector_.addFeatures(response.features);
            this.fire(EventType.LOAD, [response.features]);
            if (!isNullOrEmpty(screenOverlay)) {
              const screenOverLayImg = ImplUtils.addOverlayImage(screenOverlay, this.map);
              this.setScreenOverlayImg(screenOverLayImg);
            }
          },
        }));
      }).catch((error) => {
        if (this.map && loading === this.loadFeaturesPromise_) {
          this.loadFeaturesPromise_ = null;
          this.facadeVector_.fire(EventType.LOAD_ERROR, [error]);
        }
      });
    }
  }

  /**
   * Este método elimina y crea la capa de OpenLayers.
   *
   * @function
   * @public
   * @api
   */
  recreateLayer() {
    const olMap = this.map.getMapImpl();
    if (!isNullOrEmpty(this.olLayer)) {
      this.disposeWebGLLayer_();
      olMap.removeLayer(this.olLayer);
      this.olLayer = null;
    }

    this.formater_ = new FormatKML({
      label: this.label_,
      extractStyles: this.extractStyles_,
    });
    this.loader_ = this.getLoader();
    this.olLayer = createVectorLayer(extend({
      extent: this.maxExtent_,
      opacity: this.opacity_,
    }, this.vendorOptions_, true), this.renderer_);
    this.watchFeatureStyles_();
    this.updateSource_(true);
    this.setVisible(this.visibility);
    // sets its z-index
    if (this.zIndex_ !== null) {
      this.setZIndex(this.zIndex_);
    }

    olMap.addLayer(this.olLayer);
  }

  /**
   * Sobreescribe la URL de la capa.
   *
   * @function
   * @param {String} newURL Nueva URL de la capa.
   * @public
   * @api
   */
  setURL(newURL) {
    this.url = newURL;
    this.recreateLayer();
  }

  /**
   * Establece la imagen de superposición de pantalla para este archivo KML.
   *
   * @public
   * @function
   * @param {HTMLElement} screenOverlayImg Imagen de superposición de pantalla.
   * @api stable
   */
  setScreenOverlayImg(screenOverlayImg) {
    this.screenOverlayImg_ = screenOverlayImg;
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
    const olMap = this.map.getMapImpl();

    if (!isNullOrEmpty(this.olLayer)) {
      this.disposeWebGLLayer_();
      olMap.removeLayer(this.olLayer);
      this.olLayer = null;
    }

    this.removePopup();
    // Conserva las opciones de construcción para permitir retirar y reinsertar la capa.
    this.map = null;
  }

  /**
   * Este método destruye el KML del popup.
   *
   * @public
   * @function
   * @api stable
   */
  removePopup() {
    if (!isNullOrEmpty(this.popup_)) {
      if (this.popup_.getTabs().length > 1) {
        this.popup_.removeTab(this.tabPopup_);
      } else {
        this.map.removePopup();
      }
    }
  }

  /**
   * Este método devuelve la extensión de todos los objetos geográficos, se le puede
   * pasar un filtro. Este método es asincrono.
   *
   * @function
   * @param {boolean} skipFilter Indica si se utilizará el filtro de tipo "skip".
   * @param {IDEE.Filter} filter Filtro que se ejecutará.
   * @return {Array<number>} Extensión de los objetos geográficos.
   * @api stable
   */
  getFeaturesExtentPromise(skipFilter, filter) {
    return new Promise((resolve, reject) => {
      const codeProj = this.map.getProjection().code;
      if (this.isLoaded() === true) {
        const features = this.getFeatures(skipFilter, filter);
        const extent = ImplUtils.getFeaturesExtent(features, codeProj);
        resolve(extent);
      } else {
        this.requestFeatures_().then((response) => {
          const extent = ImplUtils.getFeaturesExtent(response.features, codeProj);
          resolve(extent);
        }, reject);
      }
    });
  }

  /**
   * Petición de objetos geográficos.
   * - ⚠️ Advertencia: Este método no debe ser llamado por el usuario.
   *
   * @public
   * @function
   * @param {boolean} force Indica si se debe forzar la solicitud
   * de objetos geográficos.
   * @returns {IDEE.layer.GeoJSON.impl.loadFeaturesPromise_} Devuelve los objetos geográficos
   * tras realizar la petición, asincrono. Se rechaza si la respuesta es un error HTTP,
   * no es un XML válido o está vacía.
   * @api stable
   */
  requestFeatures_(force) {
    if (force || isNullOrEmpty(this.loadFeaturesPromise_)) {
      this.loadFeaturesPromise_ = this.loader_.loadStrict(
        getProj(this.map.getProjection().code),
        this.scaleLabel,
        this.layers,
        this.removeFolderChildren,
      );
    }
    return this.loadFeaturesPromise_;
  }

  /**
   * Esta función comprueba si un objeto es igual
   * a esta capa.
   *
   * @function
   * @param {Object} obj Objeto a comparar.
   * @returns {Boolean} Verdadero es igual, falso si no.
   * @api stable
   */
  equals(obj) {
    let equals = false;

    if (obj instanceof KML) {
      equals = (this.url === obj.url);
      equals = equals && (this.name === obj.name);
      equals = equals && (this.extract === obj.extract);
      equals = equals && (this.template === obj.template);
    }
    return equals;
  }
}

export default KML;
