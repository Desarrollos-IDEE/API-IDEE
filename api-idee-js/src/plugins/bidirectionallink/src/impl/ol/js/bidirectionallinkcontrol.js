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
   * Copia independiente de una entidad para resaltarla, con un identificador propio y
   * sin el estilo de la original, que no se modifica.
   * @public
   * @function
   * @param {IDEE.Feature} feature Entidad.
   * @returns {IDEE.Feature} Copia.
   * @api
   */
  cloneFeature(feature) {
    const olFeature = feature.getImpl().getFeature().clone();
    olFeature.setStyle(null);
    olFeature.setId(IDEE.utils.generateRandom('bidirectionallink_'));
    return IDEE.impl.Feature.feature2Facade(olFeature);
  }
}
