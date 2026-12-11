/**
 * Resaltado temporal de entidades en una capa auxiliar. Las entidades originales y su
 * simbología no se modifican: se dibujan copias encima.
 */

/**
 * Nombre de la capa auxiliar.
 * @const
 * @type {String}
 */
export const HIGHLIGHT_LAYER_NAME = '__bidirectionallink_highlight__';

/**
 * Z-index de la capa auxiliar, por encima de las capas vectoriales del paquete.
 * @const
 * @type {Number}
 */
const HIGHLIGHT_Z_INDEX = 1046;

/**
 * Estilo del resaltado para puntos, líneas y polígonos.
 * @returns {IDEE.style.Generic} Estilo.
 */
const createHighlightStyle = () => new IDEE.style.Generic({
  point: {
    radius: 9,
    fill: { color: '#ffd400', opacity: 0.6 },
    stroke: { color: '#1f1f1f', width: 2 },
  },
  line: {
    stroke: { color: '#ffd400', width: 6 },
  },
  polygon: {
    fill: { color: '#ffd400', opacity: 0.25 },
    stroke: { color: '#ffd400', width: 4 },
  },
});

/**
 * Capa de resaltado del plugin.
 */
export default class FeatureHighlightLayer {
  /**
   * @param {IDEE.Map} map Mapa.
   * @param {function(IDEE.Feature): IDEE.Feature} cloneFeature Copia independiente de
   * una entidad, sin estilo propio (depende del motor del mapa).
   */
  constructor(map, cloneFeature) {
    this.map_ = map;
    this.cloneFeature_ = cloneFeature;

    /**
     * Capa auxiliar; se crea al resaltar por primera vez.
     * @private
     * @type {IDEE.layer.Vector|null}
     */
    this.layer_ = null;
  }

  /**
   * Devuelve la capa auxiliar y la añade al mapa si no está.
   * @private
   * @returns {IDEE.layer.Vector} Capa.
   */
  getLayer_() {
    if (!this.layer_) {
      this.layer_ = new IDEE.layer.Vector({
        name: HIGHLIGHT_LAYER_NAME,
        extract: false,
      }, { displayInLayerSwitcher: false, style: createHighlightStyle() });
    }
    if (!this.map_.getLayers().includes(this.layer_)) {
      this.map_.addLayers(this.layer_);
      this.layer_.setZIndex(HIGHLIGHT_Z_INDEX);
    }
    return this.layer_;
  }

  /**
   * Sustituye el resaltado.
   * @param {Array<IDEE.Feature>} features Entidades que se resaltan.
   */
  show(features) {
    this.clear();
    if (features.length > 0) {
      this.getLayer_().addFeatures(features.map((feature) => this.cloneFeature_(feature)));
    }
  }

  /**
   * Quita el resaltado.
   */
  clear() {
    if (this.layer_) {
      this.layer_.removeFeatures(this.layer_.getFeatures(true));
    }
  }

  /**
   * Extensión de lo resaltado, en la proyección del mapa.
   * @returns {Array<Number>|null} [minX, minY, maxX, maxY] o null si no hay nada.
   */
  getExtent() {
    let extent = null;
    if (this.layer_ && this.layer_.getFeatures(true).length > 0) {
      extent = this.layer_.getFeaturesExtent(true);
    }
    return extent;
  }

  /**
   * Número de entidades resaltadas.
   * @returns {Number} Entidades.
   */
  getCount() {
    return this.layer_ ? this.layer_.getFeatures(true).length : 0;
  }

  /**
   * Quita la capa auxiliar del mapa.
   */
  destroy() {
    if (this.layer_) {
      this.clear();
      this.map_.removeLayers(this.layer_);
      this.layer_ = null;
    }
  }
}
