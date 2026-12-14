/**
 * @module IDEE/impl/control/CompareMirrorpanel
 */
export default class CompareMirrorpanel extends IDEE.impl.Control {
  /**
     * This function adds the control to the specified map
     *
     * @public
     * @function
     * @param {IDEE.Map} map to add the plugin
     * @param {HTMLElement} html of the plugin
     * @api stable
     */
  addTo(map, html) {
    // obtengo la interacción por defecto del dblclick para manejarla
    const olMap = map.getMapImpl();
    olMap.getInteractions().forEach((interaction) => {
      if (interaction instanceof ol.interaction.DoubleClickZoom) {
        this.dblClickInteraction_ = interaction;
      }
    });

    super.addTo(map, html);
  }

  /**
   * Devuelve el elemento del mapa que se mueve a la rejilla del espejo.
   *
   * @public
   * @function
   * @param {IDEE.Map} map Mapa.
   * @returns {HTMLElement} Elemento destino del mapa de OpenLayers.
   * @api stable
   */
  getMapElement(map) {
    return map.getMapImpl().getTargetElement();
  }

  /**
   * Hace que el mapa secundario comparta la vista del principal.
   *
   * @public
   * @function
   * @param {IDEE.Map} mainMap Mapa principal.
   * @param {IDEE.Map} mirrorMap Mapa secundario.
   * @api stable
   */
  shareView(mainMap, mirrorMap) {
    mirrorMap.getMapImpl().setView(mainMap.getMapImpl().getView());
  }

  /**
   * Deja de compartir la vista con el mapa secundario.
   *
   * @public
   * @function
   * @param {IDEE.Map} mirrorMap Mapa secundario.
   * @api stable
   */
  unshareView(mirrorMap) {}

  /**
   * Destruye un mapa secundario del espejo.
   *
   * @public
   * @function
   * @param {IDEE.Map} mirrorMap Mapa secundario.
   * @api stable
   */
  releaseMap(mirrorMap) {
    mirrorMap.destroy();
  }

  /**
   * Ajusta el tamaño del mapa a su contenedor.
   *
   * @public
   * @function
   * @param {IDEE.Map} map Mapa.
   * @api stable
   */
  updateViewport(map) {
    const olMap = map.getMapImpl();
    olMap.updateSize();
    olMap.getView().setViewportSize(olMap.getSize());
  }
}
