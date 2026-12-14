/**
 * @module IDEE/impl/control/SelectionZoomControl
 */
export default class SelectionZoomControl extends IDEE.impl.Control {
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
    const olMap = map.getMapImpl();
    olMap.getInteractions().forEach((interaction) => {
      if (interaction instanceof ol.interaction.DoubleClickZoom) {
        this.dblClickInteraction_ = interaction;
      }
    });

    super.addTo(map, html);
  }

  /**
   * Este método desactiva el doble clic del mapa para que no interfiera con la selección
   * de un área.
   *
   * @public
   * @function
   * @param {IDEE.Map} map to add the plugin
   * @api stable
   */
  activateClick(map) {
    this.dblClickInteraction_.setActive(false);

    const olMap = map.getMapImpl();
    olMap.on('dblclick', (evt) => {
      const customEvt = new CustomEvent('mapclicked', {
        detail: evt.coordinate,
        bubbles: true,
      });
      map.getContainer().dispatchEvent(customEvt);
    });
  }

  /**
   * Este método desactiva el evento de click en el mapa y reactiva la interacción de zoom
   * por doble click.
   *
   * @public
   * @function
   * @param {IDEE.Map} map to add the plugin
   * @api stable
   */
  deactivateClick(map) {
    this.dblClickInteraction_.setActive(true);

    map.getMapImpl().removeEventListener('dblclick');
  }

  /**
   * Este método transforma un bounding box de un sistema de referencia a otro.
   *
   * @public
   * @function
   * @param {Array<Number>} box [minX, minY, maxX, maxY].
   * @param {String} code Sistema de referencia del bounding box.
   * @param {String} currProj Proyección actual del mapa.
   * @returns {Array<Number>} Bounding box transformado.
   * @api stable
   */
  transform(box, code, currProj) {
    return ol.proj.transform(box, code, currProj);
  }

  /**
   * Este método encuadra una extensión: transforma sus esquinas a la proyección del mapa
   * y la aplica con setBbox.
   *
   * @public
   * @function
   * @param {Array<Number>} bbox [minX, minY, maxX, maxY].
   * @param {String} srs Sistema de referencia de la extensión.
   * @api
   */
  fitExtent(bbox, srs) {
    const code = this.facadeMap_.getProjection().code;
    const minXmaxY = this.transform([bbox[0], bbox[3]], srs, code);
    const maxXminY = this.transform([bbox[2], bbox[1]], srs, code);
    this.facadeMap_.setBbox({
      x: { min: minXmaxY[0], max: maxXminY[0] },
      y: { min: maxXminY[1], max: minXmaxY[1] },
    });
  }

  /**
   * Este método centra el mapa en un punto con un zoom. La Z del punto se ignora en 2D.
   *
   * @public
   * @function
   * @param {Array<Number>} center [x, y] o [x, y, z].
   * @param {Number} zoom Nivel de zoom.
   * @param {String} srs Sistema de referencia del punto.
   * @api
   */
  centerOn(center, zoom, srs) {
    const code = this.facadeMap_.getProjection().code;
    const [x, y] = this.transform([center[0], center[1]], srs, code);
    this.facadeMap_.setZoom(zoom);
    this.facadeMap_.setCenter([x, y]);
  }

  /**
   * Este método devuelve la vista actual: extensión y zoom.
   *
   * @public
   * @function
   * @returns {Object} Vista.
   * @api
   */
  captureView() {
    const bbox = this.facadeMap_.getBbox();
    return {
      bbox: [bbox.x.min, bbox.x.max, bbox.y.min, bbox.y.max],
      zoom: this.facadeMap_.getZoom(),
    };
  }

  /**
   * Este método restaura una vista devuelta por captureView.
   *
   * @public
   * @function
   * @param {Object} view Vista.
   * @api
   */
  restoreView(view) {
    this.facadeMap_.setBbox({
      x: { min: view.bbox[0], max: view.bbox[1] },
      y: { min: view.bbox[2], max: view.bbox[3] },
    });
    this.facadeMap_.setZoom(view.zoom);
  }
}
