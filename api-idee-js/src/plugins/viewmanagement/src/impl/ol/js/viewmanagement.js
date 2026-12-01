/**
 * @module IDEE/impl/control/ViewManagementControl
 */
export default class ViewManagementControl extends IDEE.impl.Control {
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
    super.addTo(map, html);

    this.facadeMap_ = map;
  }
}
