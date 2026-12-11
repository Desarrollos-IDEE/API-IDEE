/**
 * @module IDEE/impl/control/ViewHistoryControl
 */

/**
 * Indica si dos ángulos son el mismo, teniendo en cuenta el salto de 2π.
 * @param {Number} angle Ángulo en radianes.
 * @param {Number} other Otro ángulo en radianes.
 * @returns {Boolean} Verdadero si son el mismo.
 */
const sameAngle = (angle, other) => {
  const difference = Math.abs(Cesium.Math.negativePiToPi(angle - other));
  return difference < 1e-6;
};

export default class ViewHistoryControl extends IDEE.impl.Control {
  constructor() {
    super();

    /**
     * Función que elimina el manejador de camera.moveEnd registrado por onViewChange.
     * @private
     * @type {function|null}
     */
    this.removeMoveEnd_ = null;
  }

  /**
   * Este método devuelve la vista actual: posición y orientación de la cámara.
   *
   * @public
   * @function
   * @returns {Object} Vista { position, heading, pitch, roll }.
   * @api
   */
  captureView() {
    const { camera } = this.facadeMap_.getMapImpl();
    return {
      position: Cesium.Cartesian3.clone(camera.position),
      heading: camera.heading,
      pitch: camera.pitch,
      roll: camera.roll,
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
    this.facadeMap_.getMapImpl().camera.setView({
      destination: view.position,
      orientation: {
        heading: view.heading,
        pitch: view.pitch,
        roll: view.roll,
      },
    });
  }

  /**
   * Este método indica si dos vistas son la misma: posiciones a menos de 1 cm y la misma
   * orientación.
   *
   * @public
   * @function
   * @param {Object} view Vista.
   * @param {Object} other Otra vista.
   * @returns {Boolean} Verdadero si son la misma.
   * @api
   */
  isSameView(view, other) {
    return Cesium.Cartesian3.distance(view.position, other.position) < 0.01
      && sameAngle(view.heading, other.heading)
      && sameAngle(view.pitch, other.pitch)
      && sameAngle(view.roll, other.roll);
  }

  /**
   * Este método se suscribe al fin de cada movimiento de la cámara.
   *
   * @public
   * @function
   * @param {function} callback Función que se llama al cambiar la vista.
   * @api
   */
  onViewChange(callback) {
    this.offViewChange();
    this.removeMoveEnd_ = this.facadeMap_.getMapImpl().camera.moveEnd.addEventListener(callback);
  }

  /**
   * Este método cancela la suscripción de onViewChange.
   *
   * @public
   * @function
   * @api
   */
  offViewChange() {
    if (this.removeMoveEnd_ !== null) {
      this.removeMoveEnd_();
      this.removeMoveEnd_ = null;
    }
  }
}
