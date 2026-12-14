/**
 * @module IDEE/impl/control/Panzoom
 */
import { SceneMode } from 'cesium';
import Control from './Control';

/**
 * @typedef {Object} Options Opciones específicas para la implementación.
 * @property {number} [delta=0.5] Fracción de la distancia de la cámara
 * al terreno que se recorre en cada pulsación (0-1).
 * @property {number} [duration=0.25] Duración de la animación en segundos.
 */

/**
 * @classdesc
 * Control de zoom (Panzoom) para Cesium. Proporciona botones para
 * acercar y alejar la cámara.
 * @api
 * @extends {IDEE.impl.Control}
 */
class Panzoom extends Control {
  /**
   * Constructor principal de la clase.
   *
   * @constructor
   * @param {Options} options Opciones del control.
   * @api stable
   */
  constructor(options = {}) {
    super();
    this.delta = options.delta ?? 0.5;
    this.duration = options.duration ?? 0.25;

    this.handleZoomIn = () => this.zoom(true);
    this.handleZoomOut = () => this.zoom(false);
  }

  /**
   * Este método añade el control al mapa.
   *
   * @public
   * @function
   * @param {IDEE.Map} map Mapa.
   * @param {HTMLElement} element Plantilla del control.
   * @api stable
   */
  addTo(map, element) {
    super.addTo(map, element);

    this.zoomInButton = element.querySelector('.m-panzoom-zoom-in');
    this.zoomOutButton = element.querySelector('.m-panzoom-zoom-out');
    this.zoomInButton.addEventListener('click', this.handleZoomIn);
    this.zoomOutButton.addEventListener('click', this.handleZoomOut);
  }

  /**
   * Acerca o aleja la cámara.
   *
   * @public
   * @function
   * @param {boolean} zoomIn Verdadero para acercar, falso para alejar.
   * @api
   */
  zoom(zoomIn) {
    const scene = this.facadeMap_.getMapImpl().scene;
    const camera = scene.camera;
    if (scene.mode === SceneMode.MORPHING) return;

    const controller = scene.screenSpaceCameraController;
    const height = scene.mode === SceneMode.SCENE2D
      ? camera.getMagnitude() : camera.positionCartographic.height;

    // Cancela animaciones de cámara en curso para no encadenar vuelos.
    camera.cancelFlight();

    let amount = height * this.delta;
    if (zoomIn) {
      const min = controller.minimumZoomDistance ?? 0;
      amount = Math.max(0, Math.min(amount, height - min));
      camera.zoomIn(amount);
    } else {
      const max = controller.maximumZoomDistance;
      if (Number.isFinite(max)) amount = Math.max(0, Math.min(amount, max - height));
      camera.zoomOut(amount);
    }
  }

  /**
   * Devuelve la vista de implementación
   *
   * @public
   * @function
   * @return {HTMLElement} vista de implementación
   * @api stable
   */
  getView() {
    return this.element;
  }

  /**
   * Retorna la plantilla del control.
   *
   * @public
   * @function
   * @returns {HTMLElement} Elementos del control.
   * @api stable
   * @export
   */
  getElement() {
    return this.element;
  }

  /**
   * Destruye el control, limpiando el HTML y los eventos.
   *
   * @public
   * @function
   * @api stable
   */
  destroy() {
    this.zoomInButton?.removeEventListener('click', this.handleZoomIn);
    this.zoomOutButton?.removeEventListener('click', this.handleZoomOut);
    this.zoomInButton = null;
    this.zoomOutButton = null;
    super.destroy();
  }
}

export default Panzoom;
