/**
 * @module IDEE/impl/control/CompareMirrorpanel
 */
import { captureCamera, applyCamera, equalCameras } from './camerastate';
import { releaseContext } from './syncedoverlay';

/**
 * @classdesc
 * Implementación para Cesium del control Mirrorpanel.
 *
 * @api
 */
export default class CompareMirrorpanel extends IDEE.impl.Control {
  constructor() {
    super();

    /**
     * Visores del grupo: { viewer, remove }.
     * @private
     * @type {Array<Object>}
     */
    this.group_ = [];

    /**
     * Visor del mapa principal.
     * @private
     * @type {Cesium.Viewer}
     */
    this.mainViewer_ = null;

    /**
     * Último estado de cámara propagado.
     * @private
     * @type {Object}
     */
    this.state_ = null;
  }

  /**
   * Devuelve el elemento del mapa que se mueve a la rejilla del espejo.
   *
   * @public
   * @function
   * @param {IDEE.Map} map Mapa.
   * @returns {HTMLElement} Contenedor del visor.
   * @api stable
   */
  getMapElement(map) {
    return map.getMapImpl().container;
  }

  /**
   * Añade un visor al grupo.
   *
   * @private
   * @function
   * @param {Cesium.Viewer} viewer Visor.
   */
  join_(viewer) {
    if (!this.group_.some((member) => member.viewer === viewer)) {
      const remove = viewer.scene.postRender.addEventListener(() => this.propagate_(viewer));
      this.group_.push({ viewer, remove });
    }
  }

  /**
   * Retira un visor del grupo.
   *
   * @private
   * @function
   * @param {Cesium.Viewer} viewer Visor.
   */
  leave_(viewer) {
    const member = this.group_.find((item) => item.viewer === viewer);
    if (member) {
      member.remove();
      this.group_ = this.group_.filter((item) => item !== member);
    }
  }

  /**
   * Copia la cámara de un visor en los demás si ha cambiado desde la última propagación.
   *
   * @private
   * @function
   * @param {Cesium.Viewer} viewer Visor de origen.
   */
  propagate_(viewer) {
    const state = captureCamera(viewer.scene);
    if (!equalCameras(state, this.state_)) {
      this.state_ = state;
      this.group_
        .filter((member) => member.viewer !== viewer && !member.viewer.isDestroyed())
        .forEach((member) => {
          if (applyCamera(member.viewer.scene, state)) {
            member.viewer.scene.requestRender();
          }
        });
    }
  }

  /**
   * Sincroniza la cámara del mapa secundario con la del principal.
   *
   * @public
   * @function
   * @param {IDEE.Map} mainMap Mapa principal.
   * @param {IDEE.Map} mirrorMap Mapa secundario.
   * @api stable
   */
  shareView(mainMap, mirrorMap) {
    const mainViewer = mainMap.getMapImpl();
    const viewer = mirrorMap.getMapImpl();
    if (this.mainViewer_ !== mainViewer) {
      this.leave_(this.mainViewer_);
      this.mainViewer_ = mainViewer;
    }
    this.join_(mainViewer);
    this.state_ = captureCamera(mainViewer.scene);
    applyCamera(viewer.scene, this.state_);
    viewer.scene.requestRender();
    this.join_(viewer);
  }

  /**
   * Deja de sincronizar un mapa secundario.
   *
   * @public
   * @function
   * @param {IDEE.Map} mirrorMap Mapa secundario.
   * @api stable
   */
  unshareView(mirrorMap) {
    const viewer = mirrorMap.getMapImpl();
    this.leave_(viewer);
    if (this.group_.every((member) => member.viewer === this.mainViewer_)) {
      this.leave_(this.mainViewer_);
      this.mainViewer_ = null;
      this.state_ = null;
    }
  }

  /**
   * Destruye un mapa secundario y libera su contexto WebGL.
   *
   * @public
   * @function
   * @param {IDEE.Map} mirrorMap Mapa secundario.
   * @api stable
   */
  releaseMap(mirrorMap) {
    const viewer = mirrorMap.getMapImpl();
    const canvas = viewer && !viewer.isDestroyed() ? viewer.scene.canvas : null;
    mirrorMap.destroy();
    releaseContext(canvas);
  }

  /**
   * Ajusta el visor a su contenedor.
   *
   * @public
   * @function
   * @param {IDEE.Map} map Mapa.
   * @api stable
   */
  updateViewport(map) {
    const viewer = map.getMapImpl();
    viewer.resize();
    viewer.scene.requestRender();
  }

  /**
   * Sale del grupo de cámaras.
   *
   * @public
   * @function
   * @api stable
   */
  destroy() {
    this.group_.forEach((member) => member.remove());
    this.group_ = [];
    this.mainViewer_ = null;
    this.state_ = null;
    super.destroy();
  }
}
