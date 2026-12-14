/**
 * @module IDEE/impl/control/ZoomPanelControl
 */

export default class ZoomPanelControl extends IDEE.impl.Control {
  /**
   * Este método acerca un nivel de zoom.
   *
   * @public
   * @function
   * @api
   */
  zoomIn() {
    this.facadeMap_.setZoom(this.facadeMap_.getZoom() + 1);
  }

  /**
   * Este método aleja un nivel de zoom.
   *
   * @public
   * @function
   * @api
   */
  zoomOut() {
    this.facadeMap_.setZoom(this.facadeMap_.getZoom() - 1);
  }
}
