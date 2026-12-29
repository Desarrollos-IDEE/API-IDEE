/**
 * @module IDEE/impl/control/OverviewMap
 */
import {
  Cartesian2,
  Cartesian3,
  Cartographic,
  CesiumWidget,
  Color,
  GeographicTilingScheme,
  ImageryLayer,
  Math as CesiumMath,
  PolylineCollection,
  Material,
  Matrix4,
  Rectangle,
  SceneMode,
  ScreenSpaceEventHandler,
  ScreenSpaceEventType,
  WebMapServiceImageryProvider,
  WebMapTileServiceImageryProvider,
  WebMercatorProjection,
  WebMercatorTilingScheme,
} from 'cesium';
import { compileSync as compileTemplate } from 'IDEE/util/Template';
import overviewmapTemplate from 'templates/overviewmapCesium';
import Control from './Control';
import ImplUtils from '../util/Utils';
import { isNullOrEmpty, isNumber } from '../../../../facade/js/util/Utils';

/**
 * Límites de la proporción que ocupa el recuadro en el minimapa, con el mismo
 * nombre y valor que en ol/control/OverviewMap.
 * @const
 * @type {Number}
 */
const MIN_RATIO = 0.1;
const MAX_RATIO = 0.75;

/**
 * Latitud máxima representable en Web Mercator.
 * @const
 * @type {Number}
 */
const MAX_MERCATOR_LAT = CesiumMath.toRadians(85.05);

/**
 * Resolución de Web Mercator a zoom 0 (metros por píxel en el ecuador, teselas
 * de 256 px), la misma que usa la vista de OL.
 * @const
 * @type {Number}
 */
const ZOOM_0_RESOLUTION = (2 * Math.PI * 6378137) / 256;

/**
 * Número de divisiones por eje de la malla de puntos de pantalla con la que se
 * calcula la zona visible del mapa principal ((n + 1)² puntos).
 * @const
 * @type {Number}
 */
const VISIBLE_GRID_SIZE = 8;

/**
 * Número de puntos del horizonte del mapa principal que se comprueban al
 * calcular la zona visible (cuando el horizonte se ve en pantalla).
 * @const
 * @type {Number}
 */
const HORIZON_SAMPLES = 72;

/**
 * Separación máxima (radianes) entre los puntos con los que se dibujan los
 * lados horizontales del recuadro. Cesium une los puntos por la geodésica,
 * que en el minimapa 2D se curva; con puntos cercanos el lado sale recto.
 * @const
 * @type {Number}
 */
const BOX_SEGMENT = CesiumMath.toRadians(2);

/**
 * Posiciones del recuadro: los lados norte y sur se recorren por su paralelo
 * con puntos intermedios (rectos en Web Mercator); los lados este y oeste son
 * meridianos y no los necesitan.
 *
 * @function
 * @param {Number} west Longitud oeste (radianes).
 * @param {Number} south Latitud sur (radianes).
 * @param {Number} east Longitud este (radianes), mayor que west.
 * @param {Number} north Latitud norte (radianes).
 * @returns {Array<Cartesian3>} Posiciones del recuadro (cerrado con loop).
 */
const boxPositions = (west, south, east, north) => {
  const steps = Math.max(1, Math.ceil((east - west) / BOX_SEGMENT));
  const coordinates = [];
  for (let i = 0; i <= steps; i += 1) {
    coordinates.push(west + (((east - west) * i) / steps), south);
  }
  for (let i = steps; i >= 0; i -= 1) {
    coordinates.push(west + (((east - west) * i) / steps), north);
  }
  return Cartesian3.fromRadiansArray(coordinates);
};

/**
 * Crea un proveedor WMTS.
 *
 * @function
 * @param {String} url URL del servicio.
 * @param {String} layer Nombre de la capa.
 * @param {String} matrixSet Matrix set.
 * @param {String} format Formato de imagen.
 * @returns {WebMapTileServiceImageryProvider} Proveedor.
 */
const createWMTSProvider = (url, layer, matrixSet, format) => {
  const tileMatrixSetID = isNullOrEmpty(matrixSet) ? 'GoogleMapsCompatible' : matrixSet;
  return new WebMapTileServiceImageryProvider({
    url,
    layer,
    style: 'default',
    format: isNullOrEmpty(format) ? 'image/png' : format,
    tileMatrixSetID,
    tilingScheme: tileMatrixSetID.includes('4326')
      ? new GeographicTilingScheme() : new WebMercatorTilingScheme(),
  });
};

/**
 * Crea un proveedor WMS.
 *
 * @function
 * @param {String} url URL del servicio.
 * @param {String} layers Nombre de las capas.
 * @returns {WebMapServiceImageryProvider} Proveedor.
 */
const createWMSProvider = (url, layers) => new WebMapServiceImageryProvider({
  url,
  layers,
  parameters: {
    TRANSPARENT: false,
    FORMAT: 'image/png',
  },
  enablePickFeatures: false,
});

/**
 * @typedef {Object} Options Opciones de configuración del control de implementación
 * @param {String} [tipLabel] Etiqueta del botón de la vista general.
 * @param {Boolean} [fixed] Si es verdadero el minimapa muestra un zoom fijo (zoom).
 * @param {Number} [zoom] Zoom del minimapa cuando es fijo. Sin ratio, también
 * determina el encuadre del minimapa (getRatioFromZoom), como en OL.
 * @param {Number} [maxZoom] Zoom máximo del minimapa.
 * @param {Number} [minZoom] Zoom mínimo del minimapa.
 * @param {Number} [ratio] Ratio del minimapa respecto al mapa principal (0-1).
 * Si no se indica se calcula a partir de zoom (getRatioFromZoom), como en OL.
 * @param {String|IDEE.layer.WMS|IDEE.layer.WMTS|IDEE.layer.LayerGroup} [baseLayer] Capa
 * base del minimapa, como instancia IDEE o en formato tipo*url*layer*matrixSet*format.
 * @param {Number} [toggleDelay=1000] Retardo en milisegundos, tras el primer renderizado
 * completo del mapa principal, antes de encuadrar el minimapa y empezar a seguir su vista.
 * @param {Object} [vendorOptions] Opciones para el CesiumWidget del minimapa.
 */

/**
 * @classdesc
 * Implementación Cesium del control de vista general (OverviewMap).
 * Muestra un minimapa 2D (CesiumWidget en modo SCENE2D) con un recuadro
 * que representa el área visible en el mapa principal. Al pulsar sobre
 * el minimapa se centra el mapa principal en el punto pulsado.
 *
 * @api
 * @extends {IDEE.impl.Control}
 */
class OverviewMap extends Control {
  /**
   * Constructor principal de la clase.
   *
   * @constructor
   * @param {Options} options Opciones del control.
   * @example
   * const control = new IDEE.impl.control.OverviewMap({
   *   zoom: 6,
   *   ratio: 0.25,
   * });
   * @api stable
   */
  constructor(options = {}) {
    super();

    /**
     * Retardo (ms) tras el primer renderizado completo del mapa principal
     * antes de encuadrar el minimapa, como en la implementación de OL.
     * @private
     * @type {Number}
     */
    this.toggleDelay_ = 1000;
    const toggleDelay = Number(options.toggleDelay);
    if (!isNullOrEmpty(options.toggleDelay) && Number.isFinite(toggleDelay) && toggleDelay >= 0) {
      this.toggleDelay_ = toggleDelay;
    }

    this.zoom_ = 15;
    if (isNumber(options.zoom) && options.zoom >= 0 && options.zoom <= 22) {
      this.zoom_ = options.zoom;
    }

    this.maxZoom_ = 22;
    if (isNumber(options.maxZoom) && options.maxZoom >= 0 && options.maxZoom <= 22) {
      this.maxZoom_ = options.maxZoom;
    }

    this.minZoom_ = 0;
    if (isNumber(options.minZoom) && options.minZoom >= 0 && options.minZoom <= 22) {
      this.minZoom_ = options.minZoom;
    }

    /**
     * Relación del encuadre del mapa principal respecto al del minimapa.
     * @private
     * @type {Number|null}
     */
    const ratio = Number(options.ratio);
    this.ratio_ = (!isNullOrEmpty(options.ratio) && Number.isFinite(ratio) && ratio > 0)
      ? Math.min(ratio, 1) : null;

    this.fixed_ = options.fixed === true || options.fixed === 'true';

    this.baseLayer_ = options.baseLayer || 'WMTS*https://www.ign.es/wmts/ign-base?*IGNBaseTodo*GoogleMapsCompatible*Mapa IGN*false*image/jpeg*false*false*true';

    this.order = options.order ? options.order : null;

    this.vendorOptions_ = options.vendorOptions ?? {};

    /**
     * Indica si ya ha pasado toggleDelay desde el primer renderizado completo
     * del mapa principal. Hasta entonces el minimapa no se encuadra.
     * @private
     * @type {Boolean}
     */
    this.ready_ = false;

    /**
     * Temporizador de toggleDelay.
     * @private
     * @type {Number|null}
     */
    this.toggleTimeout_ = null;

    /**
     * Minimapa (CesiumWidget). Se crea al hacerse visible el contenedor.
     * @private
     * @type {CesiumWidget|null}
     */
    this.ovmap_ = null;

    /**
     * Indica si el minimapa ya tiene capa base.
     * @private
     * @type {Boolean}
     */
    this.hasBaseLayer_ = false;

    /**
     * Estado de la cámara principal (matriz de vista y tamaño del canvas)
     * representado por última vez, para no recalcular si no ha cambiado.
     * @private
     * @type {Object|null}
     */
    this.lastView_ = null;

    /**
     * Extensión visible del mapa principal ({west, south, east, north} en
     * radianes) usada por resetExtent_. Mismo nombre que en OL.
     * @private
     * @type {Object|null}
     */
    this.viewExtent_ = null;

    /**
     * Indica que el próximo validateExtent_ debe reencuadrar el minimapa
     * aunque el recuadro ya quepa (minimapa recién creado o fin de toggleDelay).
     * @private
     * @type {Boolean}
     */
    this.resetPending_ = true;

    /**
     * Indica si se ha pulsado sobre el minimapa.
     * @private
     * @type {Boolean}
     */
    this.pressed_ = false;

    /**
     * Indica si se está arrastrando el recuadro.
     * @private
     * @type {Boolean}
     */
    this.moving_ = false;

    this.element = compileTemplate(overviewmapTemplate, {
      vars: {
        title: options.tipLabel,
      },
    });

    /**
     * Contenedor del CesiumWidget del minimapa.
     * @private
     * @type {HTMLElement}
     */
    this.mapContainer_ = this.element.querySelector('.m-cesium-overviewmap-map');

    this.bindedUpdateBox = this.updateBox_.bind(this);
  }

  /**
   * Establece el control de fachada.
   * @function
   * @param {IDEE/control/OverviewMap} c Control de fachada.
   * @api
   */
  set facadeControl(c) {
    this.facadeControl_ = c;
  }

  /**
   * Devuelve el control de fachada.
   * @function
   * @return {IDEE/control/OverviewMap} Control de fachada.
   * @api
   */
  get facadeControl() {
    return this.facadeControl_;
  }

  /**
   * Este método añade el control al mapa.
   *
   * @public
   * @function
   * @param {IDEE.Map} map Mapa de fachada.
   * @param {HTMLElement} html Elemento del control.
   * @api stable
   */
  addTo(map, html) {
    this.facadeMap_ = map;
    this.cesiumMap = map.getMapImpl();

    this.removePostRender_ = this.cesiumMap.scene.postRender
      .addEventListener(this.bindedUpdateBox);
    this.registerRenderCompleteListener();

    // El minimapa se crea cuando su contenedor tiene tamaño (panel abierto),
    // así no se reserva un contexto WebGL mientras el control está plegado.
    if (typeof window.ResizeObserver !== 'undefined') {
      this.resizeObserver_ = new window.ResizeObserver(() => this.onResize_());
      this.resizeObserver_.observe(this.mapContainer_);
    } else {
      this.createOverviewMap_();
    }
  }

  /**
   * Espera al primer renderizado completo del mapa principal (todas las
   * teselas cargadas, equivalente a 'rendercomplete' de OL) y, pasado
   * toggleDelay, encuadra el minimapa y empieza a seguir la vista.
   * @public
   * @function
   */
  registerRenderCompleteListener() {
    this.removeRenderCompleteListener();
    this.ready_ = false;
    const { scene } = this.cesiumMap;
    this.removeRenderComplete_ = scene.postRender.addEventListener(() => {
      if (scene.globe && !scene.globe.tilesLoaded) {
        return;
      }
      this.removeRenderCompleteListener();
      this.toggleTimeout_ = setTimeout(() => {
        this.toggleTimeout_ = null;
        this.ready_ = true;
        this.lastView_ = null;
        this.resetPending_ = true;
        this.updateBox_();
      }, this.toggleDelay_);
    });
  }

  /**
   * Elimina la espera del primer renderizado completo y el temporizador.
   * @public
   * @function
   */
  removeRenderCompleteListener() {
    if (this.removeRenderComplete_) {
      this.removeRenderComplete_();
      this.removeRenderComplete_ = null;
    }
    if (this.toggleTimeout_ !== null) {
      clearTimeout(this.toggleTimeout_);
      this.toggleTimeout_ = null;
    }
  }

  /**
   * Gestiona el cambio de tamaño del contenedor del minimapa.
   * @private
   * @function
   */
  onResize_() {
    const { clientWidth, clientHeight } = this.mapContainer_;
    if (clientWidth > 0 && clientHeight > 0) {
      if (isNullOrEmpty(this.ovmap_)) {
        this.createOverviewMap_();
      } else {
        this.ovmap_.resize();
        this.lastView_ = null;
        this.updateBox_();
      }
    }
  }

  /**
   * Calcula el ratio (0-1) a partir del zoom si no se ha indicado, igual que
   * la implementación de OL: zoom / (zoom + zoom máximo del minimapa), donde
   * el zoom máximo es zoom si fixed es verdadero (en OL la vista del minimapa
   * se limita a ese zoom) y maxZoom en otro caso.
   *
   * @function
   * @returns {Number} Ratio.
   */
  getRatioFromZoom() {
    let ratio = this.ratio_;
    if (isNullOrEmpty(this.ratio_)) {
      const maxZoom = this.fixed_ ? this.zoom_ : this.maxZoom_;
      ratio = this.zoom_ / (this.zoom_ + maxZoom);
    }
    return ratio;
  }

  /**
   * Proporción mínima del recuadro para resetExtent_ (mismo cálculo que OL).
   * Con un ratio nulo (zoom 0) se usa el límite de ol/control/OverviewMap.
   *
   * @function
   * @returns {Number} Proporción mínima.
   */
  get minRatio() {
    const ratio = this.getRatioFromZoom();
    return ratio > 0 ? 0.1 / (ratio ** 0.5) : MIN_RATIO;
  }

  /**
   * Proporción máxima del recuadro para resetExtent_ (mismo cálculo que OL).
   * Con un ratio nulo (zoom 0) se usa el límite de ol/control/OverviewMap.
   *
   * @function
   * @returns {Number} Proporción máxima.
   */
  get maxRatio() {
    const ratio = this.getRatioFromZoom();
    return ratio > 0 ? 0.75 * (1 / ratio) : MAX_RATIO;
  }

  /**
   * Crea el minimapa.
   * @private
   * @function
   */
  createOverviewMap_() {
    if (!isNullOrEmpty(this.ovmap_) || isNullOrEmpty(this.facadeMap_)) {
      return;
    }

    this.creditContainer_ = document.createElement('div');
    this.creditContainer_.style.display = 'none';

    this.ovmap_ = new CesiumWidget(this.mapContainer_, {
      sceneMode: SceneMode.SCENE2D,
      mapProjection: new WebMercatorProjection(),
      baseLayer: false,
      skyBox: false,
      skyAtmosphere: false,
      requestRenderMode: true,
      maximumRenderTimeChange: Infinity,
      creditContainer: this.creditContainer_,
      targetFrameRate: 15,
      ...this.vendorOptions_,
    });

    // Renderiza a la resolución real de la pantalla (evita imagen borrosa en HiDPI)
    this.ovmap_.useBrowserRecommendedResolution = false;

    const scene = this.ovmap_.scene;
    scene.globe.showGroundAtmosphere = false;
    scene.globe.enableLighting = false;
    scene.fog.enabled = false;
    scene.backgroundColor = Color.WHITE;
    if (scene.sun) scene.sun.show = false;
    if (scene.moon) scene.moon.show = false;

    // El minimapa no se navega directamente
    scene.screenSpaceCameraController.enableInputs = false;

    this.box_ = new PolylineCollection();
    this.boxLine_ = this.box_.add({
      positions: [],
      width: 1,
      loop: true,
      material: Material.fromType('Color', {
        color: Color.fromCssColorString('rgba(212, 25, 25, 0.76)'),
      }),
    });
    scene.primitives.add(this.box_);

    // Como en OL: pulsar sobre el recuadro permite arrastrarlo y, al soltar,
    // el mapa principal se centra donde se suelta (o donde se ha pulsado).
    this.clickHandler_ = new ScreenSpaceEventHandler(scene.canvas);
    this.clickHandler_.setInputAction(
      (evt) => this.startMoving_(evt.position),
      ScreenSpaceEventType.LEFT_DOWN,
    );
    this.clickHandler_.setInputAction(
      (evt) => this.move_(evt.endPosition),
      ScreenSpaceEventType.MOUSE_MOVE,
    );
    this.clickHandler_.setInputAction(
      (evt) => this.endMoving_(evt.position),
      ScreenSpaceEventType.LEFT_UP,
    );

    this.addLayers();
    this.lastView_ = null;
    this.resetPending_ = true;
    this.updateBox_();
  }

  /**
   * Añade la capa base al minimapa.
   *
   * @public
   * @function
   * @api
   */
  addLayers() {
    if (isNullOrEmpty(this.ovmap_) || this.hasBaseLayer_) {
      return;
    }

    let providers = this.createProviders_(this.baseLayer_);
    if (providers.length === 0) {
      providers = this.getMainMapProviders_();
    }

    providers.forEach(({ provider, alpha }) => {
      this.ovmap_.imageryLayers.add(new ImageryLayer(provider, { alpha }));
    });
    this.hasBaseLayer_ = providers.length > 0;
    this.ovmap_.scene.requestRender();
  }

  /**
   * Crea los proveedores de imágenes a partir de la capa base indicada.
   * De un grupo de capas se usan sus capas WMS y WMTS visibles, con su
   * opacidad, esté o no añadido el grupo al mapa principal (como OL, que
   * trabaja sobre una copia del grupo).
   *
   * @private
   * @function
   * @param {String|IDEE.layer.WMS|IDEE.layer.WMTS|IDEE.layer.LayerGroup} baseLayer Capa base.
   * @param {Number} [alpha=1] Opacidad heredada del grupo.
   * @returns {Array<{provider: cesium.ImageryProvider, alpha: Number}>} Proveedores.
   */
  createProviders_(baseLayer, alpha = 1) {
    if (isNullOrEmpty(baseLayer)) {
      return [];
    }

    if (typeof baseLayer === 'string') {
      const params = baseLayer.split('*');
      if (params[0] === 'WMTS' && params.length > 3) {
        return [{
          provider: createWMTSProvider(params[1], params[2], params[3], params[6]),
          alpha,
        }];
      }
      if (params[0] === 'WMS' && params.length > 3) {
        return [{ provider: createWMSProvider(params[2], params[3]), alpha }];
      }
      if (params[0] === 'LayerGroup' && !isNullOrEmpty(this.facadeMap_)) {
        const layer = this.facadeMap_.getLayerByString?.(baseLayer);
        return layer ? this.createProviders_(layer, alpha) : [];
      }
      return [];
    }

    if (baseLayer.isVisible?.() === false) {
      return [];
    }
    const opacity = Number(baseLayer.getOpacity?.());
    const layerAlpha = alpha * (Number.isFinite(opacity) ? opacity : 1);

    switch (baseLayer.type) {
      case 'WMTS':
        return [{
          provider: createWMTSProvider(
            baseLayer.url,
            baseLayer.name,
            baseLayer.matrixSet,
            baseLayer.options?.format,
          ),
          alpha: layerAlpha,
        }];
      case 'WMS':
        return [{ provider: createWMSProvider(baseLayer.url, baseLayer.name), alpha: layerAlpha }];
      case 'LayerGroup':
        return this.getGroupLayers_(baseLayer)
          .flatMap((layer) => this.createProviders_(layer, layerAlpha));
      default:
        return [];
    }
  }

  /**
   * Devuelve las capas de un grupo. Si el grupo no está añadido al mapa
   * principal, su implementación aún no las ha creado: se toman de los
   * parámetros con los que se construyó, ya interpretados si el grupo vino
   * como texto (equivalente a createBaseLayerCopy_ en OL).
   *
   * @private
   * @function
   * @param {IDEE.layer.LayerGroup} group Grupo de capas.
   * @returns {Array<IDEE.Layer>} Capas del grupo, de abajo arriba.
   */
  getGroupLayers_(group) {
    const layers = group.getLayers?.() ?? [];
    if (layers.length > 0) {
      return layers;
    }
    // eslint-disable-next-line no-underscore-dangle
    const layersParams = group.getImpl?.()?.layersParams_
      ?? group.constructorParameters?.userParameters?.layers ?? [];
    return layersParams
      .map((child) => (typeof child === 'string'
        ? this.facadeMap_?.getLayerByString(child) : child))
      .filter((child) => !isNullOrEmpty(child));
  }

  /**
   * Obtiene los proveedores de las capas base visibles del mapa principal.
   *
   * @private
   * @function
   * @returns {Array<{provider: cesium.ImageryProvider, alpha: Number}>} Proveedores.
   */
  getMainMapProviders_() {
    return this.facadeMap_.getLayers()
      .filter((layer) => layer.isBase === true && layer.isVisible())
      .map((layer) => layer.getImpl().getLayer?.())
      .filter((cesiumLayer) => cesiumLayer instanceof ImageryLayer)
      .filter((cesiumLayer) => !isNullOrEmpty(cesiumLayer.imageryProvider))
      .map((cesiumLayer) => ({ provider: cesiumLayer.imageryProvider, alpha: cesiumLayer.alpha }))
      .slice(0, 1);
  }

  /**
   * Devuelve la altura de la cámara del minimapa para un nivel de zoom.
   * En el minimapa 2D la altura es el ancho visible en metros proyectados, así
   * que se calcula como en OL: ancho del minimapa en píxeles por la resolución
   * de Web Mercator para ese zoom. No se usa la tabla zoom_meters del mapa,
   * que corresponde a un mapa a pantalla completa.
   *
   * @private
   * @function
   * @param {Number} zoom Nivel de zoom.
   * @returns {Number} Altura en metros.
   */
  zoomToHeight_(zoom) {
    const width = this.mapContainer_.clientWidth || this.ovmap_?.scene.canvas.clientWidth || 0;
    return (width * ZOOM_0_RESOLUTION) / (2 ** zoom);
  }

  /**
   * Actualiza el recuadro del minimapa a partir de la vista del mapa
   * principal y comprueba si hay que reencuadrar o recentrar el minimapa
   * (validateExtent_).
   *
   * @private
   * @function
   */
  updateBox_() {
    if (isNullOrEmpty(this.ovmap_) || isNullOrEmpty(this.cesiumMap)) {
      return;
    }

    if (!this.hasBaseLayer_) {
      this.addLayers();
    }

    // Hasta que pasa toggleDelay no se encuadra. Plegado tampoco se
    // recalcula: onResize_ lo actualiza al desplegarse
    if (!this.ready_ || this.mapContainer_.clientWidth === 0 || !this.hasViewChanged_()) {
      return;
    }

    const extent = this.computeVisibleExtent_();
    if (extent === undefined) {
      return;
    }

    const south = Math.max(extent.south, -MAX_MERCATOR_LAT);
    const north = Math.min(extent.north, MAX_MERCATOR_LAT);
    const { west, east } = extent;

    this.viewExtent_ = {
      west, south, east, north,
    };

    this.boxLine_.positions = boxPositions(west, south, east, north);

    this.validateExtent_();
    this.ovmap_.scene.requestRender();
  }

  /**
   * Comprueba el recuadro como ol/control/OverviewMap: si ocupa menos de
   * MIN_RATIO o más de MAX_RATIO del minimapa, lo reencuadra
   * (resetExtent_); si no cabe entero, solo lo recentra (recenter_).
   * Las medidas se hacen en Web Mercator, la proyección del minimapa.
   *
   * @private
   * @function
   */
  validateExtent_() {
    if (this.resetPending_) {
      this.resetPending_ = false;
      this.resetExtent_();
      return;
    }

    const { camera, mapProjection } = this.ovmap_.scene;
    const { frustum } = camera;
    const ovWidth = frustum.right - frustum.left;
    const ovHeight = frustum.top - frustum.bottom;
    if (!(ovWidth > 0) || !(ovHeight > 0)) {
      this.resetExtent_();
      return;
    }

    const {
      west, south, east, north,
    } = this.viewExtent_;
    const southWest = mapProjection.project(new Cartographic(west, south));
    const northEast = mapProjection.project(new Cartographic(east, north));
    const boxWidth = northEast.x - southWest.x;
    const boxHeight = northEast.y - southWest.y;

    if (boxWidth < ovWidth * MIN_RATIO
      || boxHeight < ovHeight * MIN_RATIO
      || boxWidth > ovWidth * MAX_RATIO
      || boxHeight > ovHeight * MAX_RATIO) {
      this.resetExtent_();
      return;
    }

    // ¿Cabe entero el recuadro en el minimapa? (en x, módulo una vuelta al mundo)
    const ovCenter = mapProjection.project(camera.positionCartographic);
    const worldWidth = CesiumMath.TWO_PI * mapProjection.ellipsoid.maximumRadius;
    let dx = ((southWest.x + northEast.x) / 2) - ovCenter.x;
    dx -= worldWidth * Math.round(dx / worldWidth);
    const dy = ((southWest.y + northEast.y) / 2) - ovCenter.y;
    if (Math.abs(dx) + (boxWidth / 2) > ovWidth / 2
      || Math.abs(dy) + (boxHeight / 2) > ovHeight / 2) {
      this.recenter_();
    }
  }

  /**
   * Centro de la vista del mapa principal en el minimapa: punto medio del
   * recuadro en Web Mercator.
   *
   * @private
   * @function
   * @returns {Cartographic} Centro (longitud en -π..π).
   */
  getViewCenter_() {
    const {
      west, south, east, north,
    } = this.viewExtent_;
    const { mapProjection } = this.ovmap_.scene;
    const southWest = mapProjection.project(new Cartographic(west, south));
    const northEast = mapProjection.project(new Cartographic(east, north));
    const center = mapProjection.unproject(new Cartesian3(
      (southWest.x + northEast.x) / 2,
      (southWest.y + northEast.y) / 2,
    ));
    center.longitude = CesiumMath.negativePiToPi(center.longitude);
    return center;
  }

  /**
   * Centra el minimapa en la vista del mapa principal sin cambiar su zoom.
   *
   * @private
   * @function
   */
  recenter_() {
    const { longitude, latitude } = this.getViewCenter_();
    const camera = this.ovmap_.camera;
    camera.setView({
      destination: Cartesian3.fromRadians(
        longitude,
        latitude,
        camera.positionCartographic.height,
      ),
    });
  }

  /**
   * Encuadra el minimapa en la extensión del mapa principal ampliada según
   * minRatio y maxRatio (mismo cálculo que ol/control/OverviewMap), o con el
   * zoom fijo si fixed es verdadero.
   *
   * @private
   * @function
   */
  resetExtent_() {
    if (isNullOrEmpty(this.viewExtent_)) {
      return;
    }
    const {
      west, south, east, north,
    } = this.viewExtent_;
    const { longitude: centerLon, latitude: centerLat } = this.getViewCenter_();
    const camera = this.ovmap_.camera;

    if (this.fixed_) {
      camera.setView({
        destination: Cartesian3.fromRadians(
          centerLon,
          centerLat,
          this.zoomToHeight_(this.zoom_),
        ),
      });
    } else {
      const steps = Math.log(this.maxRatio / this.minRatio) / Math.LN2;
      const scale = 1 / ((2 ** (steps / 2)) * this.minRatio);
      const halfWidth = Math.min(((east - west) * scale) / 2, Math.PI);
      const halfHeight = Math.min(((north - south) * scale) / 2, MAX_MERCATOR_LAT);
      const ovRectangle = new Rectangle(
        -halfWidth,
        Math.max(centerLat - halfHeight, -MAX_MERCATOR_LAT),
        halfWidth,
        Math.min(centerLat + halfHeight, MAX_MERCATOR_LAT),
      );
      // Se usa el rectángulo ampliado solo para calcular la altura (centrado en
      // el meridiano 0 para no cruzar el antimeridiano): en Web Mercator su
      // centro no coincide con el de la vista, así que después se recentra.
      camera.setView({ destination: ovRectangle });

      // Restricción por zoom mínimo y máximo del minimapa
      const height = CesiumMath.clamp(
        camera.positionCartographic.height,
        this.zoomToHeight_(this.maxZoom_),
        this.zoomToHeight_(this.minZoom_),
      );
      camera.setView({
        destination: Cartesian3.fromRadians(centerLon, centerLat, height),
      });
    }

    this.ovmap_.scene.requestRender();
  }

  /**
   * Indica si la cámara o el tamaño del mapa principal han cambiado desde la
   * última actualización del minimapa, y guarda el estado actual.
   *
   * @private
   * @function
   * @returns {Boolean} Verdadero si hay que actualizar el minimapa.
   */
  hasViewChanged_() {
    const { scene } = this.cesiumMap;
    const { viewMatrix, frustum } = scene.camera;
    // En 2D el zoom modifica el frustum ortográfico, no la matriz de vista
    const frustumKey = [frustum.fov, frustum.width, frustum.left, frustum.right,
      frustum.top, frustum.bottom].join('|');
    const width = scene.canvas.clientWidth;
    const height = scene.canvas.clientHeight;
    const last = this.lastView_;
    if (last && last.width === width && last.height === height
      && last.frustumKey === frustumKey
      && Matrix4.equalsEpsilon(viewMatrix, last.viewMatrix, CesiumMath.EPSILON12)) {
      return false;
    }
    this.lastView_ = {
      viewMatrix: Matrix4.clone(viewMatrix, last?.viewMatrix),
      frustumKey,
      width,
      height,
    };
    return true;
  }

  /**
   * Calcula la zona del mapa principal que se ve en pantalla: el encuadre de
   * los puntos de una malla sobre el canvas que tocan el elipsoide. Si ninguno
   * lo toca se usa camera.computeViewRectangle().
   *
   * @private
   * @function
   * @returns {Object|undefined} Encuadre con west, south, east y north en
   * radianes, con east > west (east puede pasar de PI si cruza el antimeridiano).
   */
  computeVisibleExtent_() {
    const { scene } = this.cesiumMap;
    const { camera } = scene;
    const { ellipsoid } = scene.globe;
    const width = scene.canvas.clientWidth;
    const height = scene.canvas.clientHeight;

    const pick = (x, y) => {
      const cartesian = camera.pickEllipsoid(new Cartesian2(x, y), ellipsoid);
      return cartesian ? ellipsoid.cartesianToCartographic(cartesian) : undefined;
    };

    if (width > 0 && height > 0) {
      // Malla de puntos sobre la pantalla; con la cámara inclinada los que caen
      // en el cielo no tocan el elipsoide y se descartan.
      const samples = [];
      for (let i = 0; i <= VISIBLE_GRID_SIZE; i += 1) {
        for (let j = 0; j <= VISIBLE_GRID_SIZE; j += 1) {
          const sample = pick(
            ((width - 1) * i) / VISIBLE_GRID_SIZE,
            ((height - 1) * j) / VISIBLE_GRID_SIZE,
          );
          if (sample !== undefined) {
            samples.push(sample);
          }
        }
      }
      samples.push(...this.getVisibleHorizon_(width, height));
      if (samples.length > 0) {
        // Longitudes relativas a un punto de referencia (el centro si se ve),
        // para no romper el encuadre en el antimeridiano
        const reference = pick(width / 2, height / 2) ?? samples[0];
        const lons = samples
          .map((s) => CesiumMath.negativePiToPi(s.longitude - reference.longitude));
        const lats = samples.map((s) => s.latitude);
        const extent = {
          west: reference.longitude + Math.min(...lons),
          east: reference.longitude + Math.max(...lons),
          south: Math.min(...lats),
          north: Math.max(...lats),
        };
        // Si se ve un polo, se ven todas las longitudes
        const northPole = this.isPoleVisible_(1, width, height);
        const southPole = this.isPoleVisible_(-1, width, height);
        if (northPole || southPole) {
          extent.west = reference.longitude - Math.PI;
          extent.east = reference.longitude + Math.PI;
          if (northPole) extent.north = CesiumMath.PI_OVER_TWO;
          if (southPole) extent.south = -CesiumMath.PI_OVER_TWO;
        }
        return extent;
      }
    }

    const rectangle = camera.computeViewRectangle(ellipsoid);
    if (rectangle === undefined) {
      return undefined;
    }
    const { west, south, north } = rectangle;
    let { east } = rectangle;
    if (east < west) {
      east += CesiumMath.TWO_PI;
    }
    return {
      west, south, east, north,
    };
  }

  /**
   * Puntos del horizonte del mapa principal (borde del globo visto desde la
   * cámara) que caen dentro de la pantalla. Con el globo entero a la vista o
   * con la cámara inclinada, la malla de pantalla no llega al borde de la zona
   * visible y estos puntos la completan.
   *
   * @private
   * @function
   * @param {Number} width Ancho del canvas.
   * @param {Number} height Alto del canvas.
   * @returns {Array<Cartographic>} Puntos del horizonte visibles.
   */
  getVisibleHorizon_(width, height) {
    const { scene } = this.cesiumMap;
    const { ellipsoid } = scene.globe;
    // En el espacio escalado del elipsoide (esfera unidad) el horizonte es la
    // circunferencia de centro C/|C|² y radio sqrt(1 - 1/|C|²)
    const scaled = ellipsoid.transformPositionToScaledSpace(
      scene.camera.positionWC,
      new Cartesian3(),
    );
    const distance2 = Cartesian3.magnitudeSquared(scaled);
    if (distance2 <= 1) {
      return [];
    }
    const center = Cartesian3.divideByScalar(scaled, distance2, new Cartesian3());
    const radius = Math.sqrt(1 - (1 / distance2));
    const axis = Cartesian3.normalize(scaled, new Cartesian3());
    const helper = Math.abs(axis.z) < 0.9 ? Cartesian3.UNIT_Z : Cartesian3.UNIT_X;
    const u = Cartesian3.normalize(
      Cartesian3.cross(axis, helper, new Cartesian3()),
      new Cartesian3(),
    );
    const v = Cartesian3.cross(axis, u, new Cartesian3());

    const points = [];
    for (let i = 0; i < HORIZON_SAMPLES; i += 1) {
      const angle = (CesiumMath.TWO_PI * i) / HORIZON_SAMPLES;
      const point = Cartesian3.add(
        center,
        Cartesian3.add(
          Cartesian3.multiplyByScalar(u, radius * Math.cos(angle), new Cartesian3()),
          Cartesian3.multiplyByScalar(v, radius * Math.sin(angle), new Cartesian3()),
          new Cartesian3(),
        ),
        new Cartesian3(),
      );
      const world = ellipsoid.transformPositionFromScaledSpace(point, new Cartesian3());
      const screen = scene.cartesianToCanvasCoordinates(world);
      if (screen && screen.x >= 0 && screen.x <= width && screen.y >= 0 && screen.y <= height) {
        points.push(ellipsoid.cartesianToCartographic(world));
      }
    }
    return points;
  }

  /**
   * Indica si un polo del mapa principal se ve en pantalla (por delante del
   * globo y dentro del canvas).
   *
   * @private
   * @function
   * @param {Number} sign 1 para el polo norte, -1 para el polo sur.
   * @param {Number} width Ancho del canvas.
   * @param {Number} height Alto del canvas.
   * @returns {Boolean} Verdadero si el polo se ve.
   */
  isPoleVisible_(sign, width, height) {
    const { scene } = this.cesiumMap;
    const { ellipsoid } = scene.globe;
    const pole = new Cartesian3(0, 0, sign * ellipsoid.radii.z);
    // Visible si la cámara está por fuera del plano tangente en el polo
    if (sign * scene.camera.positionWC.z <= ellipsoid.radii.z) {
      return false;
    }
    const screen = scene.cartesianToCanvasCoordinates(pole);
    return !!screen && screen.x >= 0 && screen.x <= width && screen.y >= 0 && screen.y <= height;
  }

  /**
   * Centra el mapa principal en el punto pulsado del minimapa
   * manteniendo la orientación y altura de la cámara.
   *
   * @private
   * @function
   * @param {Cartesian2} position Posición en pantalla del minimapa.
   */
  centerMainMap_(position) {
    if (isNullOrEmpty(this.ovmap_) || !(position instanceof Cartesian2)) {
      return;
    }
    const ovScene = this.ovmap_.scene;
    const picked = this.ovmap_.camera.pickEllipsoid(position, ovScene.globe.ellipsoid);
    if (picked === undefined) {
      return;
    }
    const target = Cartographic.fromCartesian(picked);

    const camera = this.cesiumMap.camera;
    const cameraCarto = Cartographic.clone(camera.positionCartographic);
    const focus = ImplUtils.getCameraFocus(this.cesiumMap, true);
    const focusCarto = focus ? Cartographic.fromCartesian(focus) : cameraCarto;

    const destination = Cartesian3.fromRadians(
      cameraCarto.longitude + (target.longitude - focusCarto.longitude),
      CesiumMath.clamp(
        cameraCarto.latitude + (target.latitude - focusCarto.latitude),
        -CesiumMath.PI_OVER_TWO,
        CesiumMath.PI_OVER_TWO,
      ),
      cameraCarto.height,
    );

    camera.flyTo({
      destination,
      orientation: {
        heading: camera.heading,
        pitch: camera.pitch,
        roll: camera.roll,
      },
      duration: 0.5,
    });
  }

  /**
   * Convierte una posición de pantalla del minimapa a coordenadas proyectadas
   * (Web Mercator).
   *
   * @private
   * @function
   * @param {Cartesian2} position Posición en pantalla del minimapa.
   * @returns {Cartesian3|undefined} Coordenadas proyectadas.
   */
  getProjectedPosition_(position) {
    if (isNullOrEmpty(this.ovmap_) || !(position instanceof Cartesian2)) {
      return undefined;
    }
    const { scene, camera } = this.ovmap_;
    const picked = camera.pickEllipsoid(position, scene.globe.ellipsoid);
    if (picked === undefined) {
      return undefined;
    }
    return scene.mapProjection.project(Cartographic.fromCartesian(picked));
  }

  /**
   * Indica si una posición de pantalla del minimapa cae dentro del recuadro.
   *
   * @private
   * @function
   * @param {Cartesian2} position Posición en pantalla del minimapa.
   * @returns {Boolean} Verdadero si está dentro del recuadro.
   */
  isInBox_(position) {
    const point = this.getProjectedPosition_(position);
    if (point === undefined || isNullOrEmpty(this.viewExtent_)) {
      return false;
    }
    const {
      west, south, east, north,
    } = this.viewExtent_;
    const { mapProjection } = this.ovmap_.scene;
    const southWest = mapProjection.project(new Cartographic(west, south));
    const northEast = mapProjection.project(new Cartographic(east, north));
    const worldWidth = CesiumMath.TWO_PI * mapProjection.ellipsoid.maximumRadius;
    let dx = point.x - ((southWest.x + northEast.x) / 2);
    dx -= worldWidth * Math.round(dx / worldWidth);
    return Math.abs(dx) <= (northEast.x - southWest.x) / 2
      && point.y >= southWest.y && point.y <= northEast.y;
  }

  /**
   * Inicio de la pulsación sobre el minimapa: si es sobre el recuadro,
   * empieza a arrastrarlo.
   *
   * @private
   * @function
   * @param {Cartesian2} position Posición en pantalla del minimapa.
   */
  startMoving_(position) {
    this.pressed_ = true;
    this.moving_ = this.isInBox_(position);
  }

  /**
   * Movimiento del puntero: arrastra el recuadro (centrado en el puntero, como
   * en OL) o, sin arrastrar, indica con el cursor si está sobre el recuadro.
   *
   * @private
   * @function
   * @param {Cartesian2} position Posición en pantalla del minimapa.
   */
  move_(position) {
    if (!this.moving_) {
      if (!this.pressed_) {
        this.mapContainer_.classList.toggle('m-cesium-overviewmap-box-hover', this.isInBox_(position));
      }
      return;
    }

    const point = this.getProjectedPosition_(position);
    if (point === undefined) {
      return;
    }
    const {
      west, south, east, north,
    } = this.viewExtent_;
    const { mapProjection } = this.ovmap_.scene;
    const southWest = mapProjection.project(new Cartographic(west, south));
    const northEast = mapProjection.project(new Cartographic(east, north));
    const halfWidth = (northEast.x - southWest.x) / 2;
    const halfHeight = (northEast.y - southWest.y) / 2;
    const newSouthWest = mapProjection.unproject(
      new Cartesian3(point.x - halfWidth, point.y - halfHeight),
    );
    const newNorthEast = mapProjection.unproject(
      new Cartesian3(point.x + halfWidth, point.y + halfHeight),
    );
    const newSouth = Math.max(newSouthWest.latitude, -MAX_MERCATOR_LAT);
    const newNorth = Math.min(newNorthEast.latitude, MAX_MERCATOR_LAT);

    this.boxLine_.positions = boxPositions(
      newSouthWest.longitude,
      newSouth,
      newNorthEast.longitude,
      newNorth,
    );
    this.ovmap_.scene.requestRender();
  }

  /**
   * Fin de la pulsación: centra el mapa principal en el punto donde se suelta,
   * se haya arrastrado el recuadro o no (como endMoving en OL).
   *
   * @private
   * @function
   * @param {Cartesian2} position Posición en pantalla del minimapa.
   */
  endMoving_(position) {
    if (!this.pressed_) {
      return;
    }
    this.pressed_ = false;
    this.moving_ = false;
    this.centerMainMap_(position);
  }

  /**
   * Devuelve el minimapa (CesiumWidget).
   *
   * @public
   * @function
   * @returns {CesiumWidget|null} Minimapa.
   * @api
   */
  getOverviewMap() {
    return this.ovmap_;
  }

  /**
   * Devuelve la vista del control.
   *
   * @public
   * @function
   * @returns {HTMLElement} Elemento del control.
   * @api stable
   */
  getView() {
    return this.element;
  }

  /**
   * Devuelve el elemento del control.
   *
   * @public
   * @function
   * @returns {HTMLElement} Elemento del control.
   * @api stable
   */
  getElement() {
    return this.element;
  }

  /**
   * Destruye el control, liberando el minimapa y los eventos.
   *
   * @public
   * @function
   * @api stable
   */
  destroy() {
    if (this.removePostRender_) {
      this.removePostRender_();
      this.removePostRender_ = null;
    }
    this.removeRenderCompleteListener();
    this.ready_ = false;
    if (this.resizeObserver_) {
      this.resizeObserver_.disconnect();
      this.resizeObserver_ = null;
    }
    if (this.clickHandler_) {
      this.clickHandler_.destroy();
      this.clickHandler_ = null;
    }
    if (this.ovmap_ && !this.ovmap_.isDestroyed()) {
      this.ovmap_.destroy();
    }
    this.ovmap_ = null;
    this.box_ = null;
    this.boxLine_ = null;
    this.hasBaseLayer_ = false;
    this.lastView_ = null;
    this.viewExtent_ = null;
    this.cesiumMap = null;
    super.destroy();
  }
}

export default OverviewMap;
