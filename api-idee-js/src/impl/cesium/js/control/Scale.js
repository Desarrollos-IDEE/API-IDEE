/**
 * @module IDEE/impl/control/Scale
 */
import { Cartesian3, Math as CesiumMath } from 'cesium';
import { isNullOrEmpty, isBoolean } from 'IDEE/util/Utils';
import { getValue } from 'IDEE/i18n/language';
import * as Dialog from 'IDEE/dialog';
import Exception from 'IDEE/exception/exception';
import { FOCAL } from 'IDEE/units';
import Control from './Control';

/**
 * @typedef {Object} module:IDEE/impl/control/Scale~Options
 * @api
 * @property {Boolean} [exactScale] Indica si se debe mostrar la escala exacta.
 */

/**
 * Formatea un número pasado por parámetro.
 * - ⚠️ Advertencia: Este método no debe ser llamado por el usuario.
 * @public
 * @function
 * @param {Number} num Número.
 * @returns {String} Cadena con separador de miles.
 * @api stable
 */
export const formatLongNumber = (num) => {
  return num.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
};

/**
 * Duración (segundos) de la animación de la cámara al editar escala o zoom.
 * @const
 * @type {Number}
 */
const ANIMATION_DURATION = 0.5;

/**
 * @classdesc
 * Control de escala numérica. Hereda de {@link module:IDEE/impl/control/Control|Control}.
 * Muestra la escala numérica y el nivel de zoom del mapa (calculados a partir
 * de la altura de la cámara) y permite editarlos.
 *
 * @property {Boolean} [exactScale=false] Indica si se debe mostrar la escala exacta del mapa.
 * @property {HTMLElement} [scaleContainer_] Contenedor HTML del valor de escala.
 * @property {HTMLElement} [zoomLevelContainer_] Contenedor HTML del nivel de zoom.
 *
 * @api
 * @extends {module:IDEE/impl/control/Control}
 */
class Scale extends Control {
  /**
   * Constructor principal de la clase.
   *
   * @constructor
   * @param {module:IDEE/impl/control/Scale~Options} options Opciones del control.
   * @api stable
   */
  constructor(options = {}) {
    super();
    this.exactScale = isBoolean(options.exactScale) ? options.exactScale : false;

    this.scaleContainer_ = null;
    this.zoomLevelContainer_ = null;
    this.lastHeight_ = null;
    this.removePostRender_ = null;

    this.renderCB = this.renderCB.bind(this);
    this.onZoomKeyDown_ = this.onZoomKeyDown_.bind(this);
    this.onScaleKeyDown_ = this.onScaleKeyDown_.bind(this);
  }

  /**
   * Este método agrega el control al mapa.
   *
   * @public
   * @function
   * @param {IDEE.Map} map Mapa.
   * @param {HTMLElement} element Plantilla del control.
   * @api stable
   */
  addTo(map, element) {
    super.addTo(map, element);
    this.scaleContainer_ = element.querySelector('#m-scale-span');
    this.zoomLevelContainer_ = element.querySelector('#m-level-number');

    this.addZoomLevelListeners();
    this.addScaleListeners();

    // postRender se dispara en cada frame; solo se actualiza el DOM si cambia la altura
    this.removePostRender_ = map.getMapImpl().scene.postRender
      .addEventListener(this.renderCB);
    this.updateElement_();
  }

  /**
   * Agrega los listeners al nivel de zoom.
   * - ⚠️ Advertencia: Este método no debe ser llamado por el usuario.
   * @public
   * @function
   * @api stable
   */
  addZoomLevelListeners() {
    if (this.zoomLevelContainer_ !== null) {
      this.zoomLevelContainer_.addEventListener('keydown', this.onZoomKeyDown_);
    }
  }

  /**
   * Agrega los listeners a la escala.
   * - ⚠️ Advertencia: Este método no debe ser llamado por el usuario.
   * @public
   * @function
   * @api stable
   */
  addScaleListeners() {
    if (this.scaleContainer_ !== null) {
      this.scaleContainer_.addEventListener('keydown', this.onScaleKeyDown_);
    }
  }

  /**
   * Actualiza la escala y el nivel de zoom si la altura de la cámara ha cambiado.
   * Se ejecuta en cada "postRender" de la escena de Cesium.
   * - ⚠️ Advertencia: Este método no debe ser llamado por el usuario.
   * @public
   * @function
   * @api
   */
  renderCB() {
    const cesiumMap = this.facadeMap_?.getMapImpl();
    if (isNullOrEmpty(cesiumMap)) return;
    const height = cesiumMap.camera.positionCartographic.height;
    if (height !== this.lastHeight_) {
      this.lastHeight_ = height;
      this.updateElement_();
    }
  }

  /**
   * Actualiza los valores de escala y nivel de zoom, salvo el que se esté editando.
   * - ⚠️ Advertencia: Este método no debe ser llamado por el usuario.
   * @public
   * @function
   * @api stable
   */
  updateElement_() {
    const editing = document.activeElement;
    if (this.scaleContainer_ !== null && editing !== this.scaleContainer_) {
      let scale = this.exactScale
        ? this.facadeMap_.getExactScale()
        : this.facadeMap_.getScale();
      if (!isNullOrEmpty(scale)) {
        scale = Math.round(scale);
        this.scaleContainer_.innerHTML = formatLongNumber(scale);
      }
    }
    if (this.zoomLevelContainer_ !== null && editing !== this.zoomLevelContainer_) {
      const zoom = Number(this.facadeMap_.getZoom());
      if (!Number.isNaN(zoom)) {
        this.zoomLevelContainer_.innerHTML = zoom.toFixed(2);
      }
    }
  }

  /**
   * Mueve la cámara a la altura indicada manteniendo su longitud y latitud.
   * - ⚠️ Advertencia: Este método no debe ser llamado por el usuario.
   * @public
   * @function
   * @param {Number} height Altura en metros.
   * @api stable
   */
  flyToHeight_(height) {
    const camera = this.facadeMap_.getMapImpl().camera;
    const position = camera.positionCartographic;
    camera.flyTo({
      destination: Cartesian3.fromDegrees(
        CesiumMath.toDegrees(position.longitude),
        CesiumMath.toDegrees(position.latitude),
        height,
      ),
      orientation: {
        heading: camera.heading,
        pitch: camera.pitch,
        roll: camera.roll,
      },
      duration: ANIMATION_DURATION,
    });
  }

  /**
   * Gestiona la edición del nivel de zoom (Enter).
   * - ⚠️ Advertencia: Este método no debe ser llamado por el usuario.
   * @public
   * @function
   * @param {KeyboardEvent} event Evento de teclado.
   * @api stable
   */
  onZoomKeyDown_(event) {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    const zoomText = this.zoomLevelContainer_.textContent.trim();
    try {
      if (!/^-?\d+(\.\d+)?$/.test(zoomText)) {
        Exception(getValue('exception').invalid_zoom);
      }
    } catch (err) {
      this.zoomLevelContainer_.blur();
      this.updateElement_();
      Dialog.error(err.toString());
      return;
    }

    // Cesium trabaja con niveles enteros (tabla zoom_meters de la fachada)
    const { zoom_meters: zoomMeters } = this.facadeMap_;
    const levels = Object.keys(zoomMeters).map(Number);
    const requested = Math.round(parseFloat(zoomText));
    const level = Math.min(Math.max(requested, levels[0]), levels[levels.length - 1]);
    this.zoomLevelContainer_.blur();
    this.flyToHeight_(zoomMeters[level]);
  }

  /**
   * Gestiona la edición de la escala (Enter).
   * - ⚠️ Advertencia: Este método no debe ser llamado por el usuario.
   * @public
   * @function
   * @param {KeyboardEvent} event Evento de teclado.
   * @api stable
   */
  onScaleKeyDown_(event) {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    const scaleText = this.scaleContainer_.textContent.trim();
    const unformatScaleText = scaleText.replace(/\./g, '');
    try {
      if (!/^\d+$/.test(unformatScaleText) || Number(unformatScaleText) === 0) {
        Exception(getValue('exception').invalid_scale);
      }
      this.scaleContainer_.blur();
      // escala = altura / FOCAL (ver IDEE.impl.Map#getScale)
      this.flyToHeight_(Number(unformatScaleText) * FOCAL);
    } catch (err) {
      // restaura el valor actual del mapa
      this.scaleContainer_.blur();
      this.updateElement_();
      Dialog.error(err.toString());
    }
  }

  /**
   * Esta función destruye este control, limpiando el HTML y anula el registro de todos los eventos.
   *
   * @public
   * @function
   * @api stable
   */
  destroy() {
    if (this.removePostRender_) {
      this.removePostRender_();
      this.removePostRender_ = null;
    }
    if (this.zoomLevelContainer_ !== null) {
      this.zoomLevelContainer_.removeEventListener('keydown', this.onZoomKeyDown_);
    }
    if (this.scaleContainer_ !== null) {
      this.scaleContainer_.removeEventListener('keydown', this.onScaleKeyDown_);
    }
    this.scaleContainer_ = null;
    this.zoomLevelContainer_ = null;
    super.destroy();
  }
}

export default Scale;
