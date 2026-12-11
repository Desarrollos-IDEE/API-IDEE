/**
 * @module IDEE/impl/control/AIAssistantControl
 */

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
   * Encuadra la vista a la extensión de una capa vectorial
   *
   * @public
   * @function
   * @param {IDEE.layer.Vector} layer capa a encuadrar
   * @api stable
   */
  zoomToLayer(layer) {
    layer.calculateMaxExtent().then((extent) => {
      if (this.facadeMap_ && !IDEE.utils.isNullOrEmpty(extent)) {
        this.facadeMap_.setBbox(extent);
      }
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
