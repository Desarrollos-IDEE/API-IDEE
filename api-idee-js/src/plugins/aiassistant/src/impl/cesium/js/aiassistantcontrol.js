/**
 * @module IDEE/impl/control/AIAssistantControl
 */

// Duración (s) del vuelo de la cámara hasta los resultados
const FLY_DURATION = 1.5;

// Margen añadido alrededor de la extensión, en proporción a su tamaño
const EXTENT_MARGIN = 0.1;

// Tamaño mínimo (grados) del encuadre: evita acercarse a ras de suelo con un punto
const MIN_EXTENT_SIZE = 0.01;

/**
 * Amplía una extensión [minLon, minLat, maxLon, maxLat] con un margen y un
 * tamaño mínimo, sin salirse del rango de coordenadas geográficas.
 *
 * @param {Array<number>} extent Extensión en grados.
 * @returns {Array<number>} Extensión ampliada.
 */
const padExtent = ([minX, minY, maxX, maxY]) => {
  const halfWidth = Math.max((maxX - minX) * (1 + 2 * EXTENT_MARGIN), MIN_EXTENT_SIZE) / 2;
  const halfHeight = Math.max((maxY - minY) * (1 + 2 * EXTENT_MARGIN), MIN_EXTENT_SIZE) / 2;
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;
  return [
    Math.max(centerX - halfWidth, -180),
    Math.max(centerY - halfHeight, -90),
    Math.min(centerX + halfWidth, 180),
    Math.min(centerY + halfHeight, 90),
  ];
};

export default class AIAssistantControl extends IDEE.impl.Control {
  /**
   * Añade el control al mapa
   *
   * @public
   * @function
   * @param {IDEE.Map} map mapa al que se añade el control
   * @param {HTMLElement} html vista del control
   * @api stable
   */
  addTo(map, html) {
    this.facadeMap_ = map;
    this.element = html;
    super.addTo(map, html);
  }

  /**
   * Lleva la cámara hasta la extensión de una capa vectorial con un vuelo animado.
   *
   * En Cesium los objetos geográficos se cargan de forma asíncrona y la extensión
   * pedida antes de terminar la carga no llega a resolverse, así que se espera al
   * evento LOAD de la capa.
   *
   * @public
   * @function
   * @param {IDEE.layer.Vector} layer capa a encuadrar
   * @api stable
   */
  zoomToLayer(layer) {
    const loaded = layer.getImpl().isLoaded()
      ? Promise.resolve()
      : new Promise((resolve) => { layer.once(IDEE.evt.LOAD, resolve); });

    loaded
      .then(() => layer.calculateMaxExtent())
      .then((extent) => {
        if (!this.facadeMap_ || IDEE.utils.isNullOrEmpty(extent)) {
          return;
        }
        this.facadeMap_.flyTo(padExtent(extent), { duration: FLY_DURATION });
      })
      .catch((error) => {
        // eslint-disable-next-line no-console
        console.warn('[AIAssistant] No se pudo encuadrar la capa', error);
      });
  }

  /**
   * Elimina el control
   *
   * @public
   * @function
   * @api stable
   */
  destroy() {
    this.facadeMap_ = null;
  }
}
