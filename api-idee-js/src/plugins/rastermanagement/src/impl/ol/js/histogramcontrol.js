/**
 * @module IDEE/impl/control/HistogramControl
 */

/**
 * Implementación OpenLayers del muestreo y dibujo de histogramas.
 */
export default class HistogramControl {
  constructor() {
    /**
     * Interacción de dibujo activa.
     * @private
     * @type {ol.interaction.Draw|null}
     */
    this.drawInteraction_ = null;
  }

  /**
   * Indica si el dibujo está disponible en este mapa.
   *
   * @public
   * @function
   * @returns {boolean}
   * @api
   */
  isDrawAvailable() {
    return typeof ol !== 'undefined'
      && !!ol.interaction
      && !!ol.interaction.Draw;
  }

  /**
   * Inicia el dibujo de una geometría.
   *
   * @public
   * @function
   * @param {IDEE.Map} map Mapa.
   * @param {IDEE.layer.Vector} vectorLayer Capa de dibujo.
   * @param {string} type Polygon | LineString | Point
   * @param {Function} onDrawEnd Callback con el feature de fachada.
   * @api
   */
  startDraw(map, vectorLayer, type, onDrawEnd) {
    if (!this.isDrawAvailable() || !map || !vectorLayer) {
      return;
    }

    this.stopDraw(map);

    const olMap = map.getMapImpl();
    const olLayer = vectorLayer.getImpl().getLayer();
    const source = olLayer.getSource();

    this.drawInteraction_ = new ol.interaction.Draw({
      source,
      type,
    });

    this.drawInteraction_.on('drawend', (evt) => {
      window.setTimeout(() => {
        const facadeFeature = IDEE.impl.Feature.olFeature2Facade(evt.feature);
        onDrawEnd(facadeFeature);
      }, 0);
    });

    olMap.addInteraction(this.drawInteraction_);
  }

  /**
   * Detiene la interacción de dibujo activa.
   *
   * @public
   * @function
   * @param {IDEE.Map} map Mapa.
   * @api
   */
  stopDraw(map) {
    if (!this.drawInteraction_) {
      return;
    }
    if (map && typeof map.getMapImpl === 'function') {
      map.getMapImpl().removeInteraction(this.drawInteraction_);
    }
    this.drawInteraction_ = null;
  }

  /**
   * Obtiene los valores de banda del ráster en una coordenada del mapa.
   *
   * @public
   * @function
   * @param {IDEE.Map} map Mapa.
   * @param {IDEE.layer.GeoTIFF} layer Capa ráster.
   * @param {Array<number>} coordinates Coordenada del mapa.
   * @returns {TypedArray|Array<number>|null}
   * @api
   */
  getRasterDataAtCoordinate(map, layer, coordinates) {
    if (!map || !layer || typeof layer.getData !== 'function') {
      return null;
    }
    const olMap = map.getMapImpl();
    if (!olMap || typeof olMap.getPixelFromCoordinate !== 'function') {
      return null;
    }
    const pixel = olMap.getPixelFromCoordinate(coordinates);
    return layer.getData(pixel);
  }

  /**
   * Obtiene los valores reales (sin normalizar) del ráster en una coordenada.
   * Añade una capa GeoTIFF temporal sin normalizar, transparente y por debajo
   * de la capa original, espera a que se renderice, lee el valor y la elimina.
   * La capa sólo se añade al mapa de OpenLayers para que no aparezca en el
   * árbol de contenidos ni en el selector de capas del plugin.
   *
   * @public
   * @function
   * @param {IDEE.Map} map Mapa.
   * @param {IDEE.layer.GeoTIFF} layer Capa ráster original.
   * @param {Array<number>} coordinates Coordenada del mapa.
   * @param {number} [timeout=20000] Tiempo máximo de espera en ms.
   * @returns {Promise<TypedArray|Array<number>|null>}
   * @api
   */
  getRawRasterDataAtCoordinate(map, layer, coordinates, timeout = 20000) {
    if (!map || !layer || typeof map.getMapImpl !== 'function') {
      return Promise.resolve(null);
    }
    const olMap = map.getMapImpl();
    const rawLayer = this.createRawLayer_(layer);
    if (!olMap || !rawLayer) {
      return Promise.resolve(null);
    }

    return new Promise((resolve) => {
      let finished = false;
      let timer = null;

      const readData = () => {
        const pixel = olMap.getPixelFromCoordinate(coordinates);
        if (!pixel) {
          return null;
        }
        const data = rawLayer.getData(pixel);
        return data && data.length > 0 ? data : null;
      };

      const finish = (data) => {
        if (finished) {
          return;
        }
        finished = true;
        window.clearTimeout(timer);
        olMap.un('rendercomplete', onRenderComplete); // eslint-disable-line no-use-before-define
        this.removeRawLayer_(rawLayer);
        resolve(data);
      };

      const onRenderComplete = () => {
        const data = readData();
        if (data) {
          finish(data);
        }
      };

      olMap.on('rendercomplete', onRenderComplete);
      timer = window.setTimeout(() => finish(readData()), timeout);

      try {
        rawLayer.getImpl().addTo(map);
      } catch (err) {
        // eslint-disable-next-line no-console
        console.error(err);
        finish(null);
        return;
      }
      olMap.render();
    });
  }

  /**
   * Crea una capa GeoTIFF sin normalizar a partir de la capa original.
   *
   * @private
   * @function
   * @param {IDEE.layer.GeoTIFF} layer Capa original.
   * @returns {IDEE.layer.GeoTIFF|null}
   */
  createRawLayer_(layer) {
    const layerOptions = layer.options || {};
    const sourceOptions = (layer.constructorParameters
      && layer.constructorParameters.options) || {};
    const url = layer.url;
    const blob = layerOptions.blob;
    if (!url && !blob) {
      return null;
    }

    const userParameters = {
      name: `${layer.name || 'geotiff'}_histogram_raw`,
      legend: 'Histogram raw values',
      isBase: false,
      visibility: true,
      displayInLayerSwitcher: false,
      extract: false,
      normalize: false,
    };
    if (blob) {
      userParameters.blob = blob;
    } else {
      userParameters.url = url;
    }
    if (layerOptions.projection) {
      userParameters.projection = layerOptions.projection;
    }

    const options = {
      normalize: false,
    };
    ['bands', 'nodata', 'convertToRGB', 'cacheSize', 'blockSize'].forEach((key) => {
      if (sourceOptions[key] !== undefined) {
        options[key] = sourceOptions[key];
      }
    });

    const rawLayer = new IDEE.layer.GeoTIFF(userParameters, options);
    // La impl hace "options.opacity || 1", por lo que el 0 se fija explícitamente.
    // Con opacidad 0 la capa se renderiza (necesario para getData) pero no se ve.
    rawLayer.getImpl().setOpacity(0);
    // Por debajo de la capa original por si tuviera que pintarse.
    const zIndex = typeof layer.getZIndex === 'function' ? layer.getZIndex() : null;
    if (typeof zIndex === 'number' && !Number.isNaN(zIndex)) {
      rawLayer.getImpl().setZIndex(zIndex - 1);
    }
    return rawLayer;
  }

  /**
   * Elimina del mapa la capa temporal sin normalizar.
   *
   * @private
   * @function
   * @param {IDEE.layer.GeoTIFF} rawLayer Capa temporal.
   */
  removeRawLayer_(rawLayer) {
    try {
      const impl = rawLayer.getImpl();
      // Evita que una fuente blob resuelta más tarde vuelva a añadirla al mapa.
      impl.addLayerToMap_ = false; // eslint-disable-line no-underscore-dangle
      if (impl.map) {
        impl.destroy();
      }
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error(err);
    }
  }
}
