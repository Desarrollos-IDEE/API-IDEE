/**
 * @module IDEE/impl/control/PredefinedZoomControl
 */

export default class PredefinedZoomControl extends IDEE.impl.Control {
  /**
   * Este método encuadra una extensión.
   *
   * @public
   * @function
   * @param {Array<Number>} bbox [minX, minY, maxX, maxY].
   * @param {String} srs Sistema de referencia de la extensión.
   * @api
   */
  fitExtent(bbox, srs) {
    const code = this.facadeMap_.getProjection().code;
    const minXmaxY = ol.proj.transform([bbox[0], bbox[3]], srs, code);
    const maxXminY = ol.proj.transform([bbox[2], bbox[1]], srs, code);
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
    const [x, y] = ol.proj.transform([center[0], center[1]], srs, code);
    this.facadeMap_.setCenter([x, y]);
    this.facadeMap_.setZoom(zoom);
  }
}
