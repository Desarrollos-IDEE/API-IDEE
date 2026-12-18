/**
 * @module IDEE/impl/layer/XYZ
 */
import {
  getValue,
} from 'IDEE/i18n/language';
import { extend, isNullOrEmpty } from 'IDEE/util/Utils';
import {
  Cartographic,
  GeographicTilingScheme,
  ImageryLayer,
  Rectangle,
  UrlTemplateImageryProvider,
} from 'cesium';
import Layer from './Layer';

/**
 * Zoom mínimo por defecto para consultar elevación Terrain-RGB.
 * @constant
 * @type {number}
 */
const ELEVATION_QUERY_MIN_ZOOM = 15;

/**
 * @classdesc
 * Las capas XYZ son servicios de información geográfica en forma de mosaicos.
 * Cada mosaico representa una combinación de tres parámetros.
 * Las capas XYZ tienen la siguiente estructura.
 *
 * https://www.ign.es/web/catalogo-cartoteca/resources/webmaps/data/cresques/{z}/{x}/{y}.jpg
 *
 * Donde {z} especifica el nivel de zoom, {x} el número de columna y {y} el número de fila.
 *
 * @property {String} url Url del servicio XYZ.
 * @property {Boolean} visibility Define si la capa es visible o no.
 * @property {Number} minZoom Limitar el zoom mínimo.
 * @property {Number} maxZoom Limitar el zoom máximo.
 * @property {Number} tileGridMaxZoom Zoom máximo de la tesela en forma de rejilla.
 * @property {Boolean} displayInLayerSwitcher Mostrar en el selector de capas.
 *
 * @api
 * @extends {IDEE.impl.layer.Vector}
 */
class XYZ extends Layer {
  /**
   * Constructor principal de la clase. Crea una capa XYZ
   * con parámetros especificados por el usuario.
   *
   * @constructor
   * @param {Mx.parameters.TMS} userParameters Parámetros para la construcción de la capa.
   * - attribution: Atribución de la capa.
   * - name: Nombre de la capa.
   * - isBase: Indica si la capa es base.
   * - transparent (deprecated): Falso si es una capa base, verdadero en caso contrario.
   * - maxExtent: La medida en que restringe la visualización a una región específica.
   * - legend: Nombre asociado en el árbol de contenidos, si usamos uno.
   * - visibility: Indica si la capa estará por defecto visible o no.
   * - displayInLayerSwitcher: Indica si la capa se muestra en el selector de capas.
   * - url: URL del servicio XYZ.
   * - type: Tipo de la capa.
   * - tileGridMaxZoom: Zoom máximo de cuadrícula de mosaico.
   * - tileSize: Tamaño de la tesela
   * @param {Mx.parameters.LayerOptions} options Parámetros opcionales para la capa.
   * - displayInLayerSwitcher: Indica si la capa se muestra en el selector de capas.
   * - opacity: Opacidad de capa, por defecto 1.
   * - minZoom: Zoom mínimo aplicable a la capa.
   * - maxZoom: Zoom máximo aplicable a la capa.
   * @param {Object} vendorOptions Opciones para la biblioteca base. Ejemplo vendorOptions:
   * <pre><code>
   * import { Rectangle } from 'cesium';
   * {
   *  alpha: 0.5,
   *  show: true,
   *  rectangle: Rectangle.fromDegrees(-8.31, -5.69, 5.35, 8.07),
   *  ...
   * }
   * </code></pre>
   * @api stable
   */
  constructor(userParameters, options = {}, vendorOptions = {}) {
    super(options, vendorOptions);

    /**
     * XYZ url.
     * La URL de origen de la capa xyz.
     */
    this.url = userParameters.url;

    /**
     * XYZ tileSize_.
     * Tamaño de la tesela, por defecto 256.
     */
    this.tileSize_ = typeof userParameters.tileSize === 'number' ? userParameters.tileSize : 256;

    /**
     * XYZ opacity_.
     * Opacidad de la capa.
     */
    this.opacity_ = typeof options.opacity === 'number' ? options.opacity : 1;

    /**
     * XYZ visibility.
     * Define si la capa es visible o no.
     */
    this.visibility = userParameters.visibility === false ? userParameters.visibility : true;

    /**
     * XYZ minZoom.
     * Zoom mínimo aplicable a la capa.
     */
    this.minZoom = options.minZoom || Number.NEGATIVE_INFINITY;

    /**
     * XYZ maxZoom.
     * Zoom máximo aplicable a la capa.
     */
    this.maxZoom = options.maxZoom || Number.POSITIVE_INFINITY;

    /**
     * XYZ tileGridMaxZoom.
     * Zoom máximo de la tesela en forma de rejilla.
     */
    this.tileGridMaxZoom = userParameters.tileGridMaxZoom;

    /**
     * XYZ displayInLayerSwitcher:
     * Mostrar en el selector de capas.
     */
    this.displayInLayerSwitcher = userParameters.displayInLayerSwitcher !== false;
  }

  /**
   * Este método establece la visibilidad de esta capa.
   *
   * @public
   * @function
   * @param {Boolean} visibility Verdadero es visible, falso si no.
   * @api
   */
  setVisible(visibility) {
    this.visibility = visibility;
    // if this layer is base then it hides all base layers
    if ((visibility === true) && (this.isBase !== false)) {
      // set this layer visible
      if (!isNullOrEmpty(this.cesiumLayer)) {
        this.cesiumLayer.show = visibility;
      }
    } else if (!isNullOrEmpty(this.cesiumLayer)) {
      this.cesiumLayer.show = visibility;
    }
  }

  /**
   * Este método añade la capa al mapa de la implementación.
   *
   * @public
   * @function
   * @param {IDEE.impl.Map} map Mapa de la implementación.
   * @api
   */
  addTo(map) {
    this.map = map;
    const extent = this.userMaxExtent || [-180, -90, 180, 90];

    this.url = this.url.replace('{-z}', '{reverseZ}');
    this.url = this.url.replace('{-x}', '{reverseX}');
    this.url = this.url.replace('{-y}', '{reverseY}');

    const optCesiumLayer = extend({
      rectangle: Rectangle.fromDegrees(extent[0], extent[1], extent[2], extent[3]),
      alpha: this.opacity_,
      show: this.visibility,
    }, this.vendorOptions_, true);

    this.cesiumLayer = new ImageryLayer(
      this.addProvider_(),
      optCesiumLayer,
    );

    const zIndex = this.facadeLayer_.isBase ? 0 : null;
    this.map.getMapImpl().imageryLayers.add(this.cesiumLayer, zIndex);
    this.fireAddedToMap_();
  }

  /**
   * Este método obtiene el proveedor de Cesium para añadir la capa.
   *- ⚠️ Advertencia: Este método no debe ser llamado por el usuario.
   * @public
   * @function
   * @returns {cesium.UrlTemplateImageryProvider} Proveedor de la capa.
   * @api
   */
  addProvider_() {
    const url = this.url;
    return this.createAutoRefreshProvider(UrlTemplateImageryProvider, {
      url,
      tileWidth: this.getTileSize(),
      tileHeight: this.getTileSize(),
      maximumLevel: this.tileGridMaxZoom,
    });
  }

  /**
   * Este método modifica la url de la tesela.
   * No disponible para Cesium.
   *
   * @public
   * @function
   * @param {String} tileUrlFunction Nueva URL tesela.
   * @api
   */
  setTileUrlFunction(tileUrlFunction) {
    // eslint-disable-next-line no-console
    console.warn(getValue('exception').no_settileurlfunction);
  }

  /**
   * Este método devuelve la url de la tesela actual.
   *
   * @public
   * @function
   * @returns {undefined} URL tesela.
   * @api
   */
  getTileUrlFunction() {
    return undefined;
  }

  /**
   * Este método devuelve el tamaño de la tesela de la capa.
   *
   * @public
   * @function
   * @return {IDEE.layer.XYZ.impl.tileSize_}  Tamaño de la tesela.
   * @api
   */
  getTileSize() {
    return this.tileSize_;
  }

  /**
   * Índice de tesela como en la petición HTTP ({y} o {-y} en la plantilla URL).
   * Cesium numera las filas desde arriba (como {y}); con {-y} se invierte.
   *
   * @private
   * @function
   * @param {number} tileRow Fila de la tesela en Cesium.
   * @param {number} z Nivel de zoom de la tesela.
   * @returns {number} Valor y sustituido en la URL.
   */
  getTileYForUrlTemplate_(tileRow, z) {
    // addTo sustituye {-y} por {reverseY}
    if (!isNullOrEmpty(this.url) && /\{(-y|reverseY)\}/.test(this.url)) {
      if (tileRow < 0) {
        return (-tileRow) - 1;
      }
      // Hay que invertir la fila respecto al zoom
      return ((1 << z) - 1) - tileRow;
    }
    return tileRow;
  }

  /**
   * Proveedor de imágenes de la capa y su esquema de teselas.
   *
   * @private
   * @function
   * @returns {Cesium.ImageryProvider|null} Proveedor, o null si la capa no está en el mapa.
   */
  getProvider_() {
    return this.cesiumLayer?.imageryProvider ?? null;
  }

  /**
   * Nivel de tesela del mapa: el zoom del mapa limitado al zoom mínimo y máximo de la
   * rejilla (el equivalente de `tileGrid.getZForResolution` con la resolución de la vista en OL).
   *
   * @private
   * @function
   * @returns {number|null} Nivel de zoom de tesela.
   */
  getMapTileLevel_() {
    const provider = this.getProvider_();
    if (isNullOrEmpty(provider) || isNullOrEmpty(this.map)) return null;
    // Como OL (getZForResolution de la vista): el zoom del mapa, limitado al zoom
    // mínimo y máximo de la rejilla
    const level = Math.round(this.map.getZoom());
    const maxLevel = typeof provider.maximumLevel === 'number' ? provider.maximumLevel : level;
    return Math.min(maxLevel, Math.max(provider.minimumLevel || 0, level));
  }

  /**
   * Obtiene z/x/y de tesela como en la URL ({y} o {-y} según la plantilla).
   *
   * @public
   * @function
   * @param {Array<number>} coordinate Coordenada [lon, lat] en grados.
   * @param {number} [zoom] Nivel de zoom de tesela; si se omite, el del mapa.
   * @returns {{z: number, x: number, y: number}|null} Índice z/x/y o null.
   * @api
   */
  getTileIndexAtCoordinate(coordinate, zoom) {
    const provider = this.getProvider_();
    if (isNullOrEmpty(provider)) return null;
    const z = isNullOrEmpty(zoom) ? this.getMapTileLevel_() : zoom;
    if (isNullOrEmpty(z)) return null;
    const tile = provider.tilingScheme.positionToTileXY(
      Cartographic.fromDegrees(coordinate[0], coordinate[1]),
      z,
    );
    if (isNullOrEmpty(tile)) return null;
    return { z, x: tile.x, y: this.getTileYForUrlTemplate_(tile.y, z) };
  }

  /**
   * Obtiene los componentes de color del píxel de la capa bajo un píxel de pantalla.
   * Cesium no permite leer lo renderizado de una capa, así que se lee la tesela
   * que se está pintando en ese punto, igual que `ol.layer.Tile#getData`: la posición
   * dentro de la tesela se calcula con el tamaño de tesela de la capa (`tileSize`).
   *
   * @public
   * @function
   * @param {Cesium.Cartesian2|Array<number>} pixel Píxel del visor.
   * @returns {Promise<Uint8ClampedArray|null>} Datos RGBA del píxel.
   * @api
   */
  async getData(pixel) {
    const [x, y] = Array.isArray(pixel) ? pixel : [pixel?.x, pixel?.y];
    // eslint-disable-next-line no-underscore-dangle
    const coordinate = this.map?.getImpl().pickCoordinate_({ x, y });
    if (isNullOrEmpty(coordinate)) return null;
    const level = this.getMapTileLevel_();
    if (isNullOrEmpty(level)) return null;
    return (await this.sampleTilePixelAtCoordinate_(coordinate, level, true))?.data ?? null;
  }

  /**
   * Índice de tesela y color de píxel para GetFeatureInfo con elevación.
   * Si el zoom del mapa es menor que el mínimo de consulta, lee la tesela
   * a ese zoom (p. ej. 15); si no, usa el píxel de la tesela que se pinta (como OL).
   *
   * @public
   * @function
   * @param {Array<number>} coordinate Coordenada [lon, lat] del clic.
   * @param {Cesium.Cartesian2|Array<number>} pixel Píxel del visor.
   * @param {number} [minQueryZoom] Zoom mínimo de tesela para la consulta.
   * @returns {Promise<{tileIndex: Object|null, data: Uint8ClampedArray|null}|null>}
   * @api
   */
  async getFeatureInfoPixelData(coordinate, pixel, minQueryZoom) {
    const provider = this.getProvider_();
    const mapLevel = this.getMapTileLevel_();
    if (isNullOrEmpty(provider) || isNullOrEmpty(mapLevel)) return null;
    let minZoom = ELEVATION_QUERY_MIN_ZOOM;
    if (typeof minQueryZoom === 'number' && !Number.isNaN(minQueryZoom)) minZoom = minQueryZoom;
    let queryLevel = Math.max(mapLevel, minZoom);
    if (typeof provider.maximumLevel === 'number') {
      queryLevel = Math.min(queryLevel, provider.maximumLevel);
    }
    // Como en OL: al zoom del mapa se usa getData; a otro zoom se lee la tesela entera
    return this.sampleTilePixelAtCoordinate_(coordinate, queryLevel, queryLevel === mapLevel);
  }

  /**
   * Muestrea el RGBA del píxel de una tesela concreta en una coordenada.
   * Reproduce los dos modos de OL:
   * - `useTileSize` (getData de OL): la columna y la fila se calculan con el tamaño de
   *   tesela de la capa y se leen en la imagen tal cual; si caen fuera, devuelve 0,0,0,0.
   * - Si no (tesela leída a otro zoom en OL): se usa el tamaño real de la imagen.
   *
   * @private
   * @function
   * @param {Array<number>} coordinate Coordenada [lon, lat] en grados.
   * @param {number} level Nivel de tesela a consultar.
   * @param {boolean} [useTileSize=false] Calcular la posición con el tamaño de tesela.
   * @returns {Promise<{tileIndex: Object|null, data: Uint8ClampedArray|null}>}
   */
  async sampleTilePixelAtCoordinate_(coordinate, level, useTileSize = false) {
    const provider = this.getProvider_();
    const tileIndex = this.getTileIndexAtCoordinate(coordinate, level);
    const result = { tileIndex, data: null };
    if (isNullOrEmpty(tileIndex)) return result;
    const { tilingScheme } = provider;
    const position = Cartographic.fromDegrees(coordinate[0], coordinate[1]);
    const tile = tilingScheme.positionToTileXY(position, level);
    let image;
    try {
      image = await provider.requestImage(tile.x, tile.y, level);
    } catch (e) {
      return result;
    }
    const width = image?.naturalWidth || image?.width;
    const height = image?.naturalHeight || image?.height;
    if (!(width > 0) || !(height > 0)) return result;

    // Posición del punto dentro de la tesela, en el sistema nativo del esquema de teselas
    const rectangle = tilingScheme.tileXYToNativeRectangle(tile.x, tile.y, level);
    const projected = tilingScheme instanceof GeographicTilingScheme
      ? { x: coordinate[0], y: coordinate[1] }
      : tilingScheme.projection.project(position);
    const fx = (projected.x - rectangle.west) / rectangle.width;
    const fy = (rectangle.north - projected.y) / rectangle.height;
    let px;
    let py;
    if (useTileSize) {
      px = Math.floor(fx * provider.tileWidth);
      py = Math.floor(fy * provider.tileHeight);
      if (px < 0 || py < 0 || px >= width || py >= height) {
        // OL lee fuera de la imagen y obtiene un píxel transparente
        result.data = new Uint8ClampedArray(4);
        return result;
      }
    } else {
      px = Math.min(width - 1, Math.max(0, Math.floor(fx * width)));
      py = Math.min(height - 1, Math.max(0, Math.floor(fy * height)));
    }
    // Cesium carga las teselas como ImageBitmap con flipY (convención de textura WebGL):
    // la imagen llega volteada en vertical, así que se lee la fila opuesta.
    if (typeof window.ImageBitmap !== 'undefined' && image instanceof window.ImageBitmap) {
      py = height - 1 - py;
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (isNullOrEmpty(ctx)) return result;
    ctx.drawImage(image, 0, 0);
    result.data = ctx.getImageData(px, py, 1, 1).data;
    return result;
  }

  /**
   * Este método destruye esta capa, limpiando el HTML
   * y anulando el registro de todos los eventos.
   *
   * @public
   * @function
   * @api
   */
  destroy() {
    this.facadeLayer_?.stopAutoRefresh();
    const cesiumMap = this.map.getMapImpl();
    if (!isNullOrEmpty(this.cesiumLayer)) {
      cesiumMap.imageryLayers.remove(this.cesiumLayer);
      this.cesiumLayer = null;
    }
    this.map = null;
  }

  /**
   * Este método establece la clase de fachada XYZ.
   * La fachada se refiere a
   * un patrón estructural como una capa de abstracción con un patrón de diseño.
   *
   * @function
   * @param {object} obj XYZ de la fachada.
   * @api stable
   */
  setFacadeObj(obj) {
    this.facadeLayer_ = obj;
  }

  /**
   * Este método comprueba si un objeto es igual
   * a esta capa.
   *
   * @function
   * @param {Object} obj Objeto a comparar.
   * @returns {Boolean} Verdadero es igual, falso si no.
   * @api
   */
  equals(obj) {
    let equals = false;
    if (obj instanceof XYZ) {
      equals = (this.name === obj.name);
    }
    return equals;
  }
}
export default XYZ;
