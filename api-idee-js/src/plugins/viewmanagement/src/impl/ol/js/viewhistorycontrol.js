/**
 * @module IDEE/impl/control/ViewHistoryControl
 */

export default class ViewHistoryControl extends IDEE.impl.Control {
  constructor() {
    super();

    /**
     * Manejador de moveend registrado por onViewChange.
     * @private
     * @type {function|null}
     */
    this.onMoveEnd_ = null;
  }

  /**
   * Este método devuelve la vista actual: centro y resolución.
   *
   * @public
   * @function
   * @returns {Object} Vista { center, resolution }.
   * @api
   */
  captureView() {
    const view = this.facadeMap_.getMapImpl().getView();
    const center = view.getCenter();
    return {
      center: Array.isArray(center) ? center.slice() : [],
      resolution: view.getResolution(),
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
    const olView = this.facadeMap_.getMapImpl().getView();
    olView.setCenter(view.center);
    olView.setResolution(view.resolution);
  }

  /**
   * Este método indica si dos vistas son iguales: mismo centro y misma resolución.
   *
   * @public
   * @function
   * @param {Object} view Vista.
   * @param {Object} other Otra vista.
   * @returns {Boolean} Verdadero si son iguales.
   * @api
   */
  isSameView(view, other) {
    return view.center[0] === other.center[0]
      && view.center[1] === other.center[1]
      && view.resolution === other.resolution;
  }

  /**
   * Este método se suscribe al fin de cada cambio de vista.
   *
   * @public
   * @function
   * @param {function} callback Función que se llama al cambiar la vista.
   * @api
   */
  onViewChange(callback) {
    this.offViewChange();
    this.onMoveEnd_ = callback;
    this.facadeMap_.getMapImpl().on('moveend', this.onMoveEnd_);
  }

  /**
   * Este método cancela la suscripción de onViewChange.
   *
   * @public
   * @function
   * @api
   */
  offViewChange() {
    if (this.onMoveEnd_ !== null) {
      this.facadeMap_.getMapImpl().un('moveend', this.onMoveEnd_);
      this.onMoveEnd_ = null;
    }
  }
}
