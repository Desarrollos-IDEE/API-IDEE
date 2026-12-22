/* eslint-disable no-underscore-dangle */
/**
 * @module IDEE/impl/layer/WMS
 */
import OLSourceImageWMS from 'ol/source/ImageWMS';
import {
  isNull,
  isArray,
  isObject,
  isNullOrEmpty,
  addParameters,
  getWMSGetCapabilitiesUrl,
  getZDirectionFunction,
  fillResolutions,
  getResolutionFromScale,
  generateResolutionsFromExtent,
  extend,
} from 'IDEE/util/Utils';
import FacadeLayerBase from 'IDEE/layer/Layer';
import * as LayerType from 'IDEE/layer/Type';
import { get as getRemote } from 'IDEE/util/Remote';
import FacadeWMS from 'IDEE/layer/WMS';
import * as EventType from 'IDEE/event/eventtype';
import OLLayerImage from 'ol/layer/Image';
import { get as getProj } from 'ol/proj';
import OLTileGrid from 'ol/tilegrid/TileGrid';
import { getBottomLeft } from 'ol/extent';
import ImplUtils from '../util/Utils';
import ImplMap from '../Map';
import LayerBase from './Layer';
import { createTileLayer } from '../webgl/WebGLLayerProvider';
import GetCapabilities from '../util/WMSCapabilities';
import FormatWMS from '../format/WMS';
import TileWMS from '../source/TileWMS';
import ImageWMS from '../source/ImageWMS';

/**
 * @classdesc
 * WMS devuelve un mapa en formato imagen de un conjunto capas ráster o vectoriales.
 * Permitiendo las personalización de las capas mediante estilos. Se trata de un mapa dínamico.
 *
 * @property {Object} options Opciones de la capa WMS.
 * @property {Array<IDEE.layer.WMS>} layers Intancia de WMS con metadatos.
 * @property {Function} tileLoadFunction Función de carga de tiles.
 * @property {Boolean} mergeLayers Verdadero si se añaden todas las capas del servicio
 * en una, falso en caso contrario. Por defecto, verdadero.
 *
 * @api
 * @extends {IDEE.impl.layer.Layer}
 */
class WMS extends LayerBase {
  /**
   * Constructor principal de la clase. Crea una capa WMS
   * con parámetros especificados por el usuario.
   *
   * @constructor
   * @implements {IDEE.impl.Layer}
   * @param {Mx.parameters.LayerOptions} options Parámetros opcionales para la capa.
   * - opacity: Opacidad de capa, por defecto 1.
   * - singleTile: Indica si la tesela es única o no.
   * - animated: Define si la capa está animada,
   * el valor predeterminado es falso.
   * - format: Formato de la capa, por defecto image/png.
   * - styles: Estilos de la capa.
   * - sldBody: Parámetros "ol.source.ImageWMS"
   * - minZoom: Zoom mínimo aplicable a la capa.
   * - maxZoom: Zoom máximo aplicable a la capa.
   * - minScale: Escala mínima.
   * - maxScale: Escala máxima.
   * - minResolution: Resolución mínima.
   * - maxResolution: Resolución máxima.
   * - ratio: determina el tamaño de las solicitudes de las imágenes. 1 significa que tienen el
   * tamaño de la ventana, 2 significa que tienen el doble del tamaño de la ventana,
   * y así sucesivamente. Debe ser 1 o superior. Por defecto es 1.
   * crossOrigin: Atributo crossOrigin para las imágenes cargadas.
   * - isWMSfull: establece si la capa es WMS_FULL.
   * - mergeLayers: Verdadero si se añaden todas las capas del servicio
   * en una, falso en caso contrario. Por defecto, verdadero.
   * @param {Object} vendorOptions Opciones para la biblioteca base. Ejemplo vendorOptions:
   * <pre><code>
   * import OLSourceTileWMS from 'ol/source/TileWMS';
   * {
   *  opacity: 0.1,
   *  source: new OLSourceTileWMS({
   *    attributions: 'wms',
   *    ...
   *  })
   *  tileLoadFunction: <funcion>
   * }
   * </code></pre>
   * @api stable
   */
  constructor(options = {}, vendorOptions = {}) {
    // calls the super constructor
    super(options, vendorOptions);

    /**
     * WMS facadeLayer_. Instancia de la fachada.
     */
    this.facadeLayer_ = null;

    /**
     * WMS options. Opciones de la capa.
     */
    this.options = options;

    /**
     * WMS name layers. Capas.
     */
    this.layers = [];

    /**
     * WMS displayInLayerSwitcher. Mostrar en el selector de capas.
     */
    this.displayInLayerSwitcher_ = true;

    /**
     * WMS getCapabilitiesPromise. Metadatos, promesa.
     */
    this.getCapabilitiesPromise = null;

    /**
     * WMS tileLoadFunction. Función de carga de tiles.
     * @private
     * @type {Function}
     */
    this.tileLoadFunction = vendorOptions?.tileLoadFunction;

    /**
     * WMS zDirection. Función de dirección Z para la carga de teselas.
     * @private
     * @type {Function}
     */
    this.zDirection = vendorOptions?.zDirection || getZDirectionFunction();

    /**
     * WMS extentPromise. Extensión de la capa, promesa.
     */
    this.extentPromise = null;

    /**
     * WMS extent. Extensión de la capa que se obtuvo del servicio getCapabilities.
     */
    this.extent = null;

    /**
     * WMS resolutions_. Resoluciones de la capa.
     */
    this.resolutions_ = null;

    /**
     * WMS extentProj_. Proyección actual.
     */
    this.extentProj_ = null;

    /**
     * WMS visibility. Indica la visibilidad de la capa.
     */
    if (this.options.visibility === false) {
      this.visibility = false;
    }

    /**
     * WMS tiled. Indica si la tesela es única o no.
     */
    if (isNullOrEmpty(this.tiled)) {
      this.tiled = (this.options.singleTile !== true);
    }

    /**
     * WMS numZoomLevels. Número de niveles de zoom.
     */
    if (isNullOrEmpty(this.options.numZoomLevels)) {
      this.options.numZoomLevels = IDEE.config.MAX_ZOOM || 28; // by default
    }

    /**
     * WMS animated. Define si la capa está animada,
     * el valor predeterminado es falso.
     */
    if (isNullOrEmpty(this.options.animated)) {
      this.options.animated = false; // by default
    }

    /**
     * WMS format. Formato de la capa, por defecto image/png.
     */
    this.format = isNullOrEmpty(this.options.format) ? 'image/png' : this.options.format;

    /**
     * WMS styles. Estilos de la capa.
     */
    this.styles = this.options.styles || '';

    /**
     * Procesa los estilos para que coincidan con el número de nombres de capas.
     * Si hay más nombres de capas que estilos, duplica el último estilo.
     * Si hay más estilos que nombres de capas, trunca los estilos.
     *
     * @private
     * @function
     * @param {string|Array} styles Estilos a procesar
     * @param {string|Array} layerNames Nombres de las capas
     * @return {string} Estilos procesados
     */
    this.processStyles = function processStyles(styles, layerNames) {
      if (isNullOrEmpty(styles) || isNullOrEmpty(layerNames)) {
        return styles;
      }

      const layerNamesArray = isArray(layerNames) ? layerNames : layerNames.split(',');
      const stylesArray = isArray(styles) ? styles : styles.split(',');

      // Si hay más nombres de capas que estilos, duplicar el último estilo
      if (layerNamesArray.length > stylesArray.length) {
        const lastStyle = stylesArray[stylesArray.length - 1] || '';
        while (stylesArray.length < layerNamesArray.length) {
          stylesArray.push(lastStyle);
        }
        return stylesArray.join(',');
      }
      // Si hay más estilos que nombres de capas, truncar los estilos
      if (stylesArray.length > layerNamesArray.length) {
        return stylesArray.slice(0, layerNamesArray.length).join(',');
      }

      return styles;
    };

    /**
     * WMS sldVersion. Versión del SLD.
     */
    this.sldVersion = this.options.sldVersion || '1.0.0';

    /**
     * WMS sldBody. Parámetros "ol.source.ImageWMS"
     */
    this.sldBody = options.sldBody;

    /**
     * WMS zIndex_. Índice de la capa, (+40).
     */
    this.zIndex_ = ImplMap.Z_INDEX[LayerType.WMS];

    /**
     * WMS minZoom. Zoom mínimo aplicable a la capa.
     */
    this.minZoom = options.minZoom || Number.NEGATIVE_INFINITY;

    /**
     * WMS maxZoom. Zoom máximo aplicable a la capa.
     */
    this.maxZoom = options.maxZoom || Number.POSITIVE_INFINITY;

    /**
     * WMS useCapabilities. Indica si se usa el getCapabilities.
     */
    this.useCapabilities = options.useCapabilities !== false;

    /**
     * WMS ratio. Tamaño de las solicitudes de las imágenes.
     */
    this.ratio = options.ratio || 1;
    if (options.ratio < 1) {
      // eslint-disable-next-line no-console
      console.error('El ratio debe ser 1 o superior');
    }

    /**
     * CrossOrigin. Atributo crossOrigin para las imágenes cargadas.
     */
    this.crossOrigin = (options.crossOrigin === null || options.crossOrigin === false) ? undefined : 'anonymous';

    /**
     * isWMSfull. Determina si es WMS_FULL.
     */
    this.isWMSfull = options.isWMSfull;

    /**
     * mergeLayers. Indica si todas las capas de un servicio se añaden por separado o no.
     * Por defecto, verdadero.
     */
    this.mergeLayers = options.mergeLayers;
  }

  /**
   * Este método establece la visibilidad de esta capa.
   *
   * @function
   * @param {Boolean} visibility Verdadero es visible, falso si no.
   * @api stable
   */
  setVisible(visibility) {
    this.visibility = visibility;
    // if this layer is base then it hides all base layers
    if ((visibility === true) && (this.isBase !== false) && !this.isVisible()) {
      // hides all base layers
      this.map.getBaseLayers()
        .filter((layer) => !layer.equals(this.facadeLayer_) && layer.isVisible())
        .forEach((layer) => layer.setVisible(false));

      // set this layer visible
      if (!isNullOrEmpty(this.olLayer)) {
        this.olLayer.setVisible(visibility);
      }

      // updates resolutions and keep the zoom
      const oldZoom = this.map.getZoom();
      // this.map.getImpl().updateResolutionsFromBaseLayer();
      if (!isNullOrEmpty(oldZoom)) {
        this.map.setZoom(oldZoom);
      }
    } else if (!isNullOrEmpty(this.olLayer)) {
      this.olLayer.setVisible(visibility);
    }
  }

  /**
   * Este método indica si la capa es consultable.
   *
   * @function
   * @returns {Boolean} Verdadero es consultable, falso si no.
   * @deprecated Obsoleto, usar "isExtractable" de la fachada (IDEE.Layer).
   * @api stable
   * @expose
   */
  isQueryable() {
    return this.extract !== false;
  }

  /**
   * Este método agrega la capa al mapa.
   *
   * @public
   * @function
   * @param {IDEE.impl.Map} map Mapa de la implementación.
   * @api stable
   */
  addTo(map, addLayer = true) {
    this.addLayerToMap_ = addLayer;
    this.map = map;

    // calculates the resolutions from scales
    if (!isNull(this.options)
      && !isNull(this.options.minScale) && !isNull(this.options.maxScale)) {
      const units = this.map.getProjection().units;
      this.options.minResolution = getResolutionFromScale(this.options.minScale, units);
      this.options.maxResolution = getResolutionFromScale(this.options.maxScale, units);
    }

    if (this.tiled === true) {
      this.olLayer = createTileLayer(this.paramsOLLayers(), this.renderer_);
    } else {
      // WebGL no admite fuentes de imagen única (ImageWMS).
      this.olLayer = new OLLayerImage(this.paramsOLLayers());
    }

    if (!isNullOrEmpty(this.options.minScale)) this.setMinScale(this.options.minScale);
    if (!isNullOrEmpty(this.options.maxScale)) this.setMaxScale(this.options.maxScale);

    if (!this.mergeLayers) {
      this.addAllLayers_();
    } else if (this.useCapabilities || this.isWMSfull) {
      // just one WMS layer and useCapabilities
      this.getCapabilities().then((capabilities) => {
        // La capa se ha retirado del mapa antes de recibir las capacidades.
        if (isNullOrEmpty(this.map)) return;
        this.addSingleLayer_(capabilities);
      });
    } else {
      // just one WMS layer
      this.addSingleLayer_(null);
    }

    if (!this.isWMSfull && this.legendUrl_ === FacadeLayerBase.LEGEND_DEFAULT) {
      this.legendUrl_ = addParameters(this.url, {
        SERVICE: 'WMS',
        VERSION: this.version,
        REQUEST: 'GetLegendGraphic',
        LAYER: this.name,
        FORMAT: 'image/png',
        STYLE: this.styles,
        SLD_VERSION: this.sldVersion,
        // EXCEPTIONS: 'image/png',
      });
    }
  }

  paramsOLLayers() {
    return extend({
      visible: this.visibility && (this.options.visibility !== false),
      minResolution: this.options.minResolution,
      maxResolution: this.options.maxResolution,
      opacity: this.opacity_,
      zIndex: this.zIndex_,
    }, this.vendorOptions_, true);
  }

  /**
   * Este método establece las resoluciones para esta capa.
   *
   * @public
   * @function
   * @param {Array<Number>} resolutions Nuevas resoluciones a aplicar.
   * @api stable
   */
  setResolutions(resolutions) {
    this.resolutions_ = resolutions;
    this.facadeLayer_.calculateMaxExtent().then((extent) => {
      if (!isNullOrEmpty(this.olLayer)) {
        const minResolution = this.options.minResolution;
        const maxResolution = this.options.maxResolution;
        const source = this.createOLSource_(resolutions, minResolution, maxResolution, extent);
        this.olLayer.setSource(source);
        this.olLayer.setExtent(extent);
      }
    });
  }

  /**
   * Este método agrega todas las capas por separado definidas en el servidor.
   * - ⚠️ Advertencia: Este método no debe ser llamado por el usuario.
   * @public
   * @function
   * @api stable
   */
  addAllLayers_() {
    this.getCapabilities().then((getCapabilities) => {
      if (this.useCapabilities) {
        const capabilitiesInfo = this.map.collectionCapabilities.find((cap) => {
          return cap.url === this.url;
        }) || { capabilities: false };

        capabilitiesInfo.capabilites = getCapabilities;
      }

      getCapabilities.getLayers().forEach((layer) => {
        const wmsLayer = new FacadeWMS({
          url: this.url,
          name: layer.name,
          version: layer.version,
          tiled: this.tiled,
          useCapabilities: this.useCapabilities,
          refreshInterval: this.facadeLayer_.getAutoRefreshInterval(),
        }, this.vendorOptions_);
        this.layers.push(wmsLayer);
      });

      this.layers.forEach((layer, i) => {
        const layers = this.layers;
        layer.on(EventType.ADDED_TO_MAP, () => {
          if (i === this.layers.length - 1) {
            this.layers = [];
            this.map.removeLayers(this.facadeLayer_);
            this.facadeLayer_.getImpl().layers = layers;
            this.facadeLayer_?.fire(EventType.ADDED_TO_MAP, [this.facadeLayer_, layers]);
          }
        });
      });

      this.map.addWMS(this.layers);

      this.layers.forEach((layer) => {
        layer.setZIndex(layer.getZIndex() - 1);
      });
    });
  }

  /**
   * Este método agrega esta capa como capa única.
   * - ⚠️ Advertencia: Este método no debe ser llamado por el usuario.
   *
   * @public
   * @function
   * @api stable
   */
  addSingleLayer_(capabilities) {
    const selff = this;
    let extent = null;
    if (!isNullOrEmpty(this.facadeLayer_.userMaxExtent)) {
      extent = this.facadeLayer_.userMaxExtent;
    } else if (!isNullOrEmpty(this.options.wmcMaxExtent)) {
      extent = this.options.wmcMaxExtent;
    } else {
      extent = this.options.wmcGlobalMaxExtent;
    }
    this.maxExtent_ = extent;
    if (!isNullOrEmpty(extent)) this.setMaxExtent(extent);

    if (capabilities) {
      const capabilitiesLayer = capabilities.capabilities.Capability.Layer.Layer;
      if (isArray(capabilitiesLayer)) {
        if (this.isWMSfull) {
          capabilitiesLayer.forEach(({ Name }) => {
            this.layers.push(Name);
          });
        }
        const formatCapabilities = this.formatCapabilities_(capabilitiesLayer, selff);
        this.addCapabilitiesMetadata(formatCapabilities);
      }
      this.addCapabilitiesMetadata(capabilitiesLayer);

      if (isNullOrEmpty(extent)) {
        extent = this.facadeLayer_.calculateMaxExtentWithCapabilities(capabilities);
        this.facadeLayer_.maxExtent_ = extent;
      }
    }

    if (isNullOrEmpty(extent)) {
      if (!isNullOrEmpty(this.map.userMaxExtent)) {
        extent = this.map.userMaxExtent;
      } else {
        const userBbox = this.map.getImpl().userBbox_;
        if (!isNullOrEmpty(userBbox)) {
          if (isArray(userBbox)) {
            extent = userBbox;
          } else if (isObject(userBbox)) {
            extent = [
              userBbox.x.min,
              userBbox.y.min,
              userBbox.x.max,
              userBbox.y.max,
            ];
          }
        }
      }
      if (!isNullOrEmpty(extent)) {
        this.maxExtent_ = extent;
        this.setMaxExtent(extent);
      }
    }

    const minResolution = this.options.minResolution;
    const maxResolution = this.options.maxResolution;
    const zIndex = this.zIndex_;
    let resolutions = this.map.getResolutions();
    if (isNullOrEmpty(resolutions) && !isNullOrEmpty(this.resolutions_)) {
      resolutions = this.resolutions_;
    } else if (isNullOrEmpty(resolutions)) {
      // generates the resolution
      const zoomLevels = this.getNumZoomLevels();
      const size = this.map.getMapImpl().getSize();
      const units = this.map.getProjection().units;
      if (!isNullOrEmpty(minResolution) && !isNullOrEmpty(maxResolution)) {
        resolutions = fillResolutions(minResolution, maxResolution, zoomLevels);
      } else {
        resolutions = generateResolutionsFromExtent(extent, size, zoomLevels, units);
      }
    }

    const source = this.createOLSource_(resolutions, minResolution, maxResolution, extent);
    this.olLayer.setSource(source);

    if (this.addLayerToMap_) {
      this.map.getMapImpl().addLayer(this.olLayer);
      this.facadeLayer_?.fire(EventType.ADDED_TO_MAP);
    }

    this.setVisible(this.visibility);

    // sets its z-index
    if (zIndex !== null) {
      this.setZIndex(zIndex);
    }
    // sets the resolutions
    if (this.resolutions_ !== null) {
      this.setResolutions(this.resolutions_);
    }
    // activates animation for base layers or animated parameters
    const animated = ((this.isBase === true) || (this.options.animated === true));
    this.olLayer.set('animated', animated);
    this.olLayer.setMaxZoom(this.maxZoom);
    this.olLayer.setMinZoom(this.minZoom);
  }

  /**
   * Refresca la leyenda de la capa.
   * - ⚠️ Advertencia: Este método no debe ser llamado por el usuario.
   *
   * @public
   * @function
   * @param {Array<Number>} capabilites Capabilities a usar
   * @api stable
   */
  refreshLegendUrlByCapabilities_(capabilites) {
    if (isNullOrEmpty(capabilites)) return;
    const styles = isArray(this.styles) ? this.styles : [this.styles];
    let style;
    if (isNullOrEmpty(this.styles)) {
      style = (capabilites.Style || capabilites.style || [])[0];
    } else {
      style = (capabilites.Style || capabilites.style || [])
        .find((s) => s.Name === styles[0]);
    }
    if (style && style.LegendURL && style.LegendURL[0]
      && style.LegendURL[0].OnlineResource) {
      this.legendUrl_ = style.LegendURL[0].OnlineResource;
    }
  }

  // Devuelve un capabilities formateado en el caso
  // de que sea un array
  formatCapabilities_(capabilites, selff) {
    let capabilitiesLayer = capabilites;
    const selffName = selff.facadeLayer_.name.split(',')[0];
    for (let i = 0, ilen = capabilitiesLayer.length; i < ilen; i += 1) {
      if (capabilitiesLayer[i] !== undefined && capabilitiesLayer[i].Name !== undefined
        && (capabilitiesLayer[i].Name.toUpperCase() === selffName.toUpperCase()
          || (capabilitiesLayer[i].Identifier !== undefined
            && capabilitiesLayer[i].Identifier.includes(selffName)))) {
        capabilitiesLayer = capabilitiesLayer[i];

        try {
          this.refreshLegendUrlByCapabilities_(capabilitiesLayer);
        } catch (err) { /* Continue */ }
      } else if (capabilitiesLayer[i] !== undefined && capabilitiesLayer[i].Layer !== undefined) {
        if (capabilitiesLayer[i].Layer.some((l) => l.Name === selffName)) {
          capabilitiesLayer = capabilitiesLayer[i].Layer
            .find((l) => l.Name === selffName);
          try {
            this.refreshLegendUrlByCapabilities_(capabilitiesLayer);
          } catch (err) { /* Continue */ }
        }
      }
    }

    return capabilitiesLayer;
  }

  /**
   * Este método agrega metadatos.
   * - ⚠️ Advertencia: Este método no debe ser llamado por el usuario.
   *
   * @public
   * @function
   * @param {Object} capabilitiesLayer Metadatos de la capa.
   * @api stable
   */
  addCapabilitiesMetadata(capabilitiesLayer) {
    const abstract = !isNullOrEmpty(capabilitiesLayer.Abstract) ? capabilitiesLayer.Abstract : '';
    const attribution = !isNullOrEmpty(capabilitiesLayer.Attribution) ? capabilitiesLayer.Attribution : '';
    const metadataURL = !isNullOrEmpty(capabilitiesLayer.MetadataURL) ? capabilitiesLayer.MetadataURL : '';
    const style = !isNullOrEmpty(capabilitiesLayer.Style) ? capabilitiesLayer.Style : '';

    const capabilitiesMetadata = {
      abstract,
      attribution,
      metadataURL,
      style,
    };
    if (this.facadeLayer_.capabilitiesMetadata === undefined) {
      this.facadeLayer_.capabilitiesMetadata = capabilitiesMetadata;
    }
  }

  /**
   * Este método crea la fuente ol para esta instancia.
   * - ⚠️ Advertencia: Este método no debe ser llamado por el usuario.
   * @public
   * @function
   * @param {Array<Number>} resolutions Resolución
   * @param {Number} minResolution Resolución máxima.
   * @param {Number} maxResolution Resolución mínima.
   * @param {Array} extent Extensión.
   * @return {ol.source} Fuente de Openlayers.
   * @api
   */
  createOLSource_(resolutions, minResolution, maxResolution, extent) {
    let olSource = this.vendorOptions_.source;
    if (isNullOrEmpty(this.vendorOptions_.source)) {
      // Obtener los nombres de capas
      const layerNames = isNullOrEmpty(this.layers) ? this.name : this.layers;

      // Procesar los estilos para que coincidan con el número de nombres de capas
      const processedStyles = this.processStyles(this.styles, layerNames);

      const layerParams = {
        LAYERS: layerNames,
        VERSION: this.version,
        TRANSPARENT: !this.isBase,
        FORMAT: this.format,
        STYLES: processedStyles,
        CQL_FILTER: this.cql_,
        TILED: this.tiled,
      };

      if (!isNullOrEmpty(this.sldBody)) {
        layerParams.SLD_BODY = this.sldBody;
      }

      if (!isNullOrEmpty(this.options.params)) {
        Object.keys(this.options.params).forEach((key) => {
          layerParams[key.toUpperCase()] = this.options.params[key];
        });
      }

      const opacity = this.opacity_;
      const zIndex = this.zIndex_;
      const tileLoadFunction = this.tileLoadFunction;
      const zDirection = this.zDirection;
      if (this.tiled === true) {
        const tileGrid = (this.useCapabilities)
          ? new OLTileGrid({ resolutions, extent, origin: getBottomLeft(extent) })
          : false;
        olSource = new TileWMS({
          crossOrigin: this.crossOrigin, // crossOrigin inicial
          url: this.url,
          params: layerParams,
          tileGrid,
          extent,
          minResolution,
          maxResolution,
          opacity,
          zIndex,
          tileLoadFunction,
          zDirection,
        });
      } else {
        olSource = new ImageWMS({
          crossOrigin: this.crossOrigin, // crossOrigin inicial
          url: this.url,
          params: layerParams,
          // resolutions,
          extent,
          minResolution,
          maxResolution,
          opacity,
          zIndex,
          ratio: this.ratio,
        });
      }
    }
    return olSource;
  }

  /**
   * Este método obtiene la extensión.
   *
   * @public
   * @function
   * @returns {Array<Number>} Extensión, asincrono.
   * @api stable
   */
  getExtent() {
    const olProjection = getProj(this.map.getProjection().code);

    // creates the promise
    this.extentPromise = new Promise((success, fail) => {
      if (!isNullOrEmpty(this.extent_)) {
        this.extent_ = ImplUtils.transformExtent(this.extent_, this.extentProj_, olProjection);
        this.extentProj_ = olProjection;
        success(this.extent_);
      } else {
        this.getCapabilities().then((getCapabilities) => {
          this.extent_ = getCapabilities.getLayerExtent(this.name);
          this.extentProj_ = olProjection;
          success(this.extent_);
        });
      }
    });
    return this.extentPromise;
  }

  /**
   * Este método obtiene la resolución mínima.
   *
   * @public
   * @function
   * @return {Number} Resolución mínima.
   * @api stable
   */
  getMinResolution() {
    return this.options.minResolution;
  }

  /**
   * Este método obtiene la resolución máxima para
   * este WMS.
   *
   *
   * @public
   * @function
   * @return {Number} Resolución Máxima.
   * @api stable
   */
  getMaxResolution() {
    return this.options.maxResolution;
  }

  /**
   * Actualiza la resolución mínima y máxima de la capa.
   *
   * @public
   * @function
   * @param {ol.Projection} projection Proyección del mapa.
   * @api stable
   */
  updateMinMaxResolution(projection) {
    if (!isNullOrEmpty(this.options.minResolution)) {
      this.options.minResolution = getResolutionFromScale(this.options.minScale, projection.units);
      this.olLayer.setMinResolution(this.options.minResolution);
    }

    if (!isNullOrEmpty(this.options.maxResolution)) {
      this.options.maxResolution = getResolutionFromScale(this.options.maxScale, projection.units);
      this.olLayer.setMaxResolution(this.options.maxResolution);
    }
  }

  /**
   * Sobrescribe la extensión máxima de la capa.
   *
   * @public
   * @function
   * @param {maxExtent} maxExtent Extensión máxima.
   * @api stable
   */
  setMaxExtent(maxExtent) {
    // maxExtentPromise.then((maxExtent) => {
    const minResolution = this.options.minResolution;
    const maxResolution = this.options.maxResolution;
    const layer = this.getLayer();
    if (!isNullOrEmpty(layer)) {
      layer.setExtent(maxExtent);
      if (this.tiled === true) {
        let resolutions = this.map.getResolutions();
        if (isNullOrEmpty(resolutions) && !isNullOrEmpty(this.resolutions_)) {
          resolutions = this.resolutions_;
        }
        // gets the tileGrid
        if (!isNullOrEmpty(resolutions)) {
          const source = this.createOLSource_(resolutions, minResolution, maxResolution, maxExtent);
          this.olLayer.setSource(source);
        }
      }
    }
    // });
  }

  /**
   * Establece la función de carga de tiles.
   *
   * @function
   * @public
   * @param {Function} fn Nueva función de carga de tiles.
   * @api
   */
  setTileLoadFunction(fn) {
    this.getLayer().getSource().setTileLoadFunction(fn);
  }

  /**
   * Este método obtiene el número de niveles de zoom
   * disponibles para la capa WMS.
   *
   * @public
   * @function
   * @returns {Number} Número de niveles de zoom.
   * @api stable
   */
  getNumZoomLevels() {
    return this.options.numZoomLevels;
  }

  /**
   * Devuelve las capas WMS.
   *
   * @public
   * @function
   * @return {IDEE.layer.WMS.impl} Capa WMS.
   * @api stable
   */
  getLayers() {
    return this.layers;
  }

  /**
   * Devuelve los metadatos, asincrono.
   *
   * @public
   * @function
   * @returns {capabilities} Metadatos.
   * @api stable
   */
  getCapabilities() {
    const vendorSource = this.vendorOptions_.source;
    let url = this.url;
    if (vendorSource) {
      url = vendorSource instanceof OLSourceImageWMS
        ? vendorSource.getUrl() : vendorSource.getUrls()[0];
    }
    const capabilitiesInfo = this.map.collectionCapabilities.find((cap) => {
      return cap.url === url;
    }) || { capabilities: false };

    if (capabilitiesInfo.capabilities) {
      this.getCapabilitiesPromise = capabilitiesInfo.capabilities;
    } else if (isNullOrEmpty(this.getCapabilitiesPromise)) {
      const layerUrl = url;
      const layerVersion = this.version;
      const projection = this.map.getProjection();
      this.getCapabilitiesPromise = new Promise((success, fail) => {
        // gest the capabilities URL
        const wmsGetCapabilitiesUrl = getWMSGetCapabilitiesUrl(
          layerUrl,
          layerVersion,
          IDEE.config.TICKET,
        );
        // gets the getCapabilities response
        getRemote(wmsGetCapabilitiesUrl).then((response) => {
          if ('xml' in response) {
            const contentType = response.headers?.['content-type'] || '';
            const isWmsXml = contentType.includes('application/vnd.ogc.wms_xml');

            if (!isNullOrEmpty(response.xml) || isWmsXml) {
              const getCapabilitiesDocument = !isNullOrEmpty(response.xml) ? response.xml : (new DOMParser()).parseFromString(response.text, 'text/xml');
              const getCapabilitiesParser = new FormatWMS();
              const getCapabilities = getCapabilitiesParser.customRead(getCapabilitiesDocument);
              const getCapabilitiesUtils = new GetCapabilities(
                getCapabilities,
                layerUrl,
                projection,
              );
              success(getCapabilitiesUtils);
            }
          } else {
            getRemote(wmsGetCapabilitiesUrl, '', { ticket: false }).then((response2) => {
              const contentType = response2.headers?.['content-type'] || '';
              const isWmsXml = contentType.includes('application/vnd.ogc.wms_xml');

              if (!isNullOrEmpty(response2.xml) || isWmsXml) {
                const getCapabilitiesDocument = !isNullOrEmpty(response2.xml) ? response2.xml : (new DOMParser()).parseFromString(response2.text, 'text/xml');
                const getCapabilitiesParser = new FormatWMS();
                const getCapabilities = getCapabilitiesParser.customRead(getCapabilitiesDocument);
                const capabilities = new GetCapabilities(getCapabilities, layerUrl, projection);
                success(capabilities);
              }
            });
          }
        });
      });
      capabilitiesInfo.capabilities = this.getCapabilitiesPromise;
    }

    return this.getCapabilitiesPromise;
  }

  /**
   * Devuelve la URL de la leyenda.
   *
   * @public
   * @function
   * @returns {String} URL de la leyenda.
   * @api stable
   */
  getLegendURL() {
    return this.legendUrl_;
  }

  /**
   * Sobrescribe la leyenda.
   *
   * @public
   * @function
   * @param {String} legendUrl URL de la leyenda.
   * @api stable
   */
  setLegendURL(legendUrl) {
    this.legendUrl_ = legendUrl;
  }

  /**
   * Devuelve el valor de la propiedad "cql".
   *
   * @function
   * @getter
   * @return {IDEE.layer.WMS.impl.cql} Valor de la cql.
   * @api
   */
  get cql() {
    return this.cql_;
  }

  /**
   * Sobrescribe el valor de la propiedad "cql".
   *
   * @function
   * @setter
   * @param {IDEE.WMS.cql} newCql Nueva cql.
   * @api
   */
  set cql(newCql) {
    this.cql_ = newCql;
    const olSource = this.getLayer()?.getSource();
    if (!isNullOrEmpty(olSource)) {
      olSource.updateParams({ CQL_FILTER: newCql });
    }
  }

  /**
   * Devuelve el estilo de la capa.
   *
   * @public
   * @function
   * @returns {string | Array} Estilo de la capa.
   * @api stable
   */
  getStyles() {
    return this.styles;
  }

  /**
   * Esta función aplica estilos a la capa
   *
   * @public
   * @function
   * @param { string | Array } newStyles Nuevo estilo a aplicar.
   * @api stable
   */
  setStyles(newStyles) {
    this.styles = newStyles;

    // Procesar los estilos para que coincidan con el número de nombres de capas
    const layerNames = isNullOrEmpty(this.layers) ? this.name : this.layers;
    const processedStyles = this.processStyles(newStyles, layerNames);

    const ol3Layer = this.getLayer();
    if (!isNullOrEmpty(ol3Layer)) {
      ol3Layer.getSource().updateParams({ STYLES: processedStyles });
      this.refreshLegendUrlByCapabilities_(this.facadeLayer_.capabilitiesMetadata);
    }
  }

  /**
   * Devuelve la versión del SLD.
   *
   * @public
   * @function
   * @returns {string | Array} Versión del SLD.
   * @api stable
   */
  getSldVersion() {
    return this.sldVersion;
  }

  /**
   * Esta función aplica la versión del SLD a la capa
   *
   * @public
   * @function
   * @param { string | Array } newSldVersion Nueva versión del SLD a aplicar.
   * @api stable
   */
  setSldVersion(newSldVersion) {
    this.sldVersion = newSldVersion;
    const ol3Layer = this.getLayer();
    if (!isNullOrEmpty(ol3Layer)) {
      ol3Layer.getSource().updateParams({ SLD_VERSION: newSldVersion });
    }
  }

  /**
   * Este método actualiza el estado de este
   * capa.
   *
   * @public
   * @function
   * @api stable
   * @export
   */
  refresh() {
    const olLayer = this.getLayer();
    if (!isNullOrEmpty(olLayer) && !isNullOrEmpty(olLayer.getSource())) {
      olLayer.getSource().changed();
    }
  }

  /**
   * Devuelve la extensión de los metadatos.
   *
   * @public
   * @function
   * @param {capabilities} capabilities Metadatos WMS.
   * @returns {Array<Number>} WMS Extensión.
   * @api stable
   */
  getExtentFromCapabilities(capabilities) {
    const name = this.facadeLayer_.name;
    const projection = this.map.getProjection().code;
    const extent = capabilities.getLayerExtent(name, projection);
    return extent || [];
  }

  /**
   * Este método establece la clase de fachada WMS.
   * La fachada se refiere a
   * un patrón estructural como una capa de abstracción con un patrón de diseño.
   *
   * @function
   * @param {object} obj WMS de la fachada.
   * @api stable
   */
  setFacadeObj(obj) {
    this.facadeLayer_ = obj;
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
    this.facadeLayer_?.stopAutoRefresh();
    const olMap = this.map.getMapImpl();
    if (!isNullOrEmpty(this.olLayer)) {
      this.disposeWebGLLayer_();
      olMap.removeLayer(this.olLayer);
      this.olLayer = null;
    }
    if (!isNullOrEmpty(this.layers)) {
      this.layers.map(this.map.removeLayers, this.map);
      this.layers.length = 0;
    }
    this.map = null;
  }

  /**
   * Este método elimina y crea la capa de Openlayers.
   *
   * @function
   * @public
   * @api
   */
  recreateLayer() {
    const olMap = this.map.getMapImpl();
    if (!isNullOrEmpty(this.olLayer)) {
      olMap.removeLayer(this.olLayer);
      this.layers = [];
      this.getCapabilitiesPromise = null;
    }

    if (this.useCapabilities || this.isWMSfull) {
      this.getCapabilities().then((capabilities) => {
        // La capa se ha retirado del mapa antes de recibir las capacidades.
        if (isNullOrEmpty(this.map)) return;
        this.addSingleLayer_(capabilities);
      });
    } else {
      this.addSingleLayer_(null);
    }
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
    this.styles = '';
    this.recreateLayer();
  }

  /**
   * Sobreescribe el nombre de la capa.
   *
   * @function
   * @param {String} newName Nuevo nombre de la capa.
   * @param {Boolean} isWMSFull Verdadero, si la capa es WMS_FULL,
   * falso si no.
   * @public
   * @api
   */
  setName(newName, isWMSFull) {
    this.name = isArray(newName)
      ? newName.join(',')
      : newName;
    this.isWMSfull = isWMSFull;
    this.styles = '';
    this.recreateLayer();
  }

  /**
   * Este método comprueba si un objeto es igual
   * a esta capa.
   *
   * @function
   * @param {Object} obj Objeto a comparar.
   * @returns {Boolean} Verdadero es igual, falso si no.
   * @api stable
   */
  equals(obj) {
    let equals = false;
    if (obj instanceof WMS) {
      equals = (this.url === obj.url);
      equals = equals && (this.name === obj.name);
      equals = equals && (this.version === obj.version);
      equals = equals && (this.cql_ === obj.cql_);
    }

    return equals;
  }
}

/**
 * WMS LEGEND_IMAGE.
 *
 * Imagen de la leyenda por defecto.
 *
 * @public
 * @const
 * @type {string | null}
 * @api stable
 */
WMS.LEGEND_IMAGE = null;

export default WMS;
