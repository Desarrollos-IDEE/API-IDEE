/**
 * @module IDEE/impl/control/ZoomPanelControl
 */

export default class ZoomPanelControl extends IDEE.impl.Control {
  /**
   * Este método devuelve la distancia de la cámara al punto del globo en el centro de la
   * vista o, si no lo hay, la altura de la cámara.
   *
   * @private
   * @function
   * @returns {Number} Distancia en metros.
   */
  getDistance_() {
    const { camera, scene } = this.facadeMap_.getMapImpl();
    const { clientWidth, clientHeight } = scene.canvas;
    const center = new Cesium.Cartesian2(clientWidth / 2, clientHeight / 2);
    const ray = camera.getPickRay(center);
    let target = Cesium.defined(ray) ? scene.globe.pick(ray, scene) : undefined;
    if (!Cesium.defined(target)) {
      target = camera.pickEllipsoid(center, scene.globe.ellipsoid);
    }
    return Cesium.defined(target)
      ? Cesium.Cartesian3.distance(camera.position, target)
      : camera.positionCartographic.height;
  }

  /**
   * Este método acerca un nivel de zoom: la cámara queda a la mitad de distancia, sin
   * bajar de 1 m.
   *
   * @public
   * @function
   * @api
   */
  zoomIn() {
    const distance = this.getDistance_();
    const amount = Math.min(distance / 2, distance - 1);
    if (amount > 0) {
      this.facadeMap_.getMapImpl().camera.zoomIn(amount);
    }
  }

  /**
   * Este método aleja un nivel de zoom: la cámara queda al doble de distancia, sin pasar
   * de la del zoom 0 del mapa.
   *
   * @public
   * @function
   * @api
   */
  zoomOut() {
    const distance = this.getDistance_();
    const maxDistance = this.facadeMap_.zoom_meters[0];
    const amount = Math.min(distance, maxDistance - distance);
    if (amount > 0) {
      this.facadeMap_.getMapImpl().camera.zoomOut(amount);
    }
  }
}
