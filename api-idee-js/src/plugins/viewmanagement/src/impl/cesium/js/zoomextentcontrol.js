/**
 * @module IDEE/impl/control/ZoomExtentControl
 */

export default class ZoomExtentControl extends IDEE.impl.Control {
  constructor() {
    super();

    /**
     * Manejador de los eventos del ratón mientras el control está activo.
     * @private
     * @type {Cesium.ScreenSpaceEventHandler|null}
     */
    this.handler_ = null;

    /**
     * Recuadro que se dibuja sobre el visor.
     * @private
     * @type {HTMLElement|null}
     */
    this.box_ = null;

    /**
     * Píxel donde empieza el recuadro.
     * @private
     * @type {Cesium.Cartesian2|null}
     */
    this.start_ = null;

    /**
     * Estado previo de rotar y desplazar la cámara, que se restaura al desactivar.
     * @private
     * @type {Object|null}
     */
    this.cameraInputs_ = null;
  }

  /**
   * Este método prepara el control para el mapa.
   *
   * @public
   * @function
   * @param {IDEE.Map} map Mapa.
   * @api
   */
  createInteraction(map) {
    this.facadeMap_ = map;
  }

  /**
   * Este método activa el dibujo del recuadro.
   *
   * @public
   * @function
   * @api
   */
  activateClick() {
    if (this.handler_ === null) {
      const { scene } = this.facadeMap_.getMapImpl();
      const controller = scene.screenSpaceCameraController;
      this.cameraInputs_ = {
        enableRotate: controller.enableRotate,
        enableTranslate: controller.enableTranslate,
      };
      controller.enableRotate = false;
      controller.enableTranslate = false;

      this.handler_ = new Cesium.ScreenSpaceEventHandler(scene.canvas);
      this.handler_.setInputAction(
        (evt) => this.startBox_(evt.position),
        Cesium.ScreenSpaceEventType.LEFT_DOWN,
      );
      this.handler_.setInputAction(
        (evt) => this.updateBox_(evt.endPosition),
        Cesium.ScreenSpaceEventType.MOUSE_MOVE,
      );
      this.handler_.setInputAction(
        (evt) => this.endBox_(evt.position),
        Cesium.ScreenSpaceEventType.LEFT_UP,
      );
    }
  }

  /**
   * Este método empieza el recuadro en un píxel.
   *
   * @private
   * @function
   * @param {Cesium.Cartesian2} pixel Píxel del lienzo.
   */
  startBox_(pixel) {
    this.removeBox_();
    const { canvas } = this.facadeMap_.getMapImpl().scene;
    this.start_ = Cesium.Cartesian2.clone(pixel);
    this.box_ = document.createElement('div');
    this.box_.className = 'm-viewmanagement-dragbox';
    canvas.parentElement.appendChild(this.box_);
    this.updateBox_(pixel);
  }

  /**
   * Este método redibuja el recuadro hasta un píxel.
   *
   * @private
   * @function
   * @param {Cesium.Cartesian2} pixel Píxel del lienzo.
   */
  updateBox_(pixel) {
    if (this.start_ !== null) {
      const { canvas } = this.facadeMap_.getMapImpl().scene;
      this.box_.style.left = `${canvas.offsetLeft + Math.min(this.start_.x, pixel.x)}px`;
      this.box_.style.top = `${canvas.offsetTop + Math.min(this.start_.y, pixel.y)}px`;
      this.box_.style.width = `${Math.abs(pixel.x - this.start_.x)}px`;
      this.box_.style.height = `${Math.abs(pixel.y - this.start_.y)}px`;
    }
  }

  /**
   * Este método termina el recuadro y hace zoom a su extensión si es válida.
   *
   * @private
   * @function
   * @param {Cesium.Cartesian2} pixel Píxel del lienzo.
   */
  endBox_(pixel) {
    if (this.start_ !== null) {
      const start = this.start_;
      this.removeBox_();
      const minX = Math.min(start.x, pixel.x);
      const maxX = Math.max(start.x, pixel.x);
      const minY = Math.min(start.y, pixel.y);
      const maxY = Math.max(start.y, pixel.y);
      if ((maxX - minX) ** 2 + (maxY - minY) ** 2 >= 64) {
        const corners = [[minX, minY], [maxX, minY], [minX, maxY], [maxX, maxY]]
          .map(([x, y]) => this.pickCartographic_(new Cesium.Cartesian2(x, y)));
        if (corners.some((corner) => corner === undefined)) {
          this.facadeControl.notifyNoSurface();
        } else {
          const lons = corners.map((corner) => Cesium.Math.toDegrees(corner.longitude));
          const lats = corners.map((corner) => Cesium.Math.toDegrees(corner.latitude));
          this.facadeMap_.flyTo([
            Math.min(...lons),
            Math.min(...lats),
            Math.max(...lons),
            Math.max(...lats),
          ]);
        }
      }
    }
  }

  /**
   * Este método obtiene el punto del globo bajo un píxel sobre el terreno dibujado
   * Si todavía no hay teselas en ese punto, sobre el elipsoide.
   *
   * @private
   * @function
   * @param {Cesium.Cartesian2} pixel Píxel del lienzo.
   * @returns {Cesium.Cartographic|undefined} Punto o undefined si no está sobre el globo.
   */
  pickCartographic_(pixel) {
    const { camera, scene } = this.facadeMap_.getMapImpl();
    const ray = camera.getPickRay(pixel);
    let position = Cesium.defined(ray) ? scene.globe.pick(ray, scene) : undefined;
    if (!Cesium.defined(position)) {
      position = camera.pickEllipsoid(pixel, scene.globe.ellipsoid);
    }
    let cartographic;
    if (Cesium.defined(position)) {
      cartographic = Cesium.Cartographic.fromCartesian(position, scene.globe.ellipsoid);
    }
    return cartographic;
  }

  /**
   * Este método quita el recuadro dibujado.
   *
   * @private
   * @function
   */
  removeBox_() {
    if (this.box_ !== null) {
      this.box_.remove();
      this.box_ = null;
    }
    this.start_ = null;
  }

  /**
   * Este método desactiva el dibujo del recuadro y devuelve a la cámara sus movimientos.
   *
   * @public
   * @function
   * @api
   */
  deactivateClick() {
    if (this.handler_ !== null) {
      this.handler_.destroy();
      this.handler_ = null;
      const controller = this.facadeMap_.getMapImpl().scene.screenSpaceCameraController;
      controller.enableRotate = this.cameraInputs_.enableRotate;
      controller.enableTranslate = this.cameraInputs_.enableTranslate;
      this.cameraInputs_ = null;
    }
    this.removeBox_();
  }

  /**
   * Este método elimina la interacción del control.
   *
   * @public
   * @function
   * @api
   */
  removeInteraction() {
    this.deactivateClick();
  }
}
