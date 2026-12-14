/**
 * @module IDEE/impl/control/BidirectionalLinkControl
 */
export default class BidirectionalLinkControl extends IDEE.impl.Control {
  /**
   * Añade el control al mapa.
   * @public
   * @function
   * @param {IDEE.Map} map Mapa de fachada.
   * @param {HTMLElement} html Vista del control.
   * @api
   */
  addTo(map, html) {
    this.facadeMap_ = map;
    super.addTo(map, html);
  }

  /**
   * Copia independiente de una entidad para resaltarla: solo su geometría, con un
   * identificador propio y sin estilo.
   * @public
   * @function
   * @param {IDEE.Feature} feature Entidad.
   * @returns {IDEE.Feature} Copia.
   * @api
   */
  cloneFeature(feature) {
    return new IDEE.Feature(IDEE.utils.generateRandom('bidirectionallink_'), {
      type: 'Feature',
      geometry: feature.getGeometry(),
      properties: {},
    });
  }
}
