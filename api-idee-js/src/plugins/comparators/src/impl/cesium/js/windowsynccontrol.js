/**
 * @module IDEE/impl/control/WindowSyncControl
 */
import { captureCamera, applyCamera, equalCameras } from './camerastate';

/**
 * Ejecuta una acción sobre el visor de una ventana si sigue abierta.
 *
 * @param {Object} entry Entrada de la lista de mapas ({ map, window }).
 * @param {Function} action Acción que recibe el visor de Cesium.
 * @param {*} fallback Valor si no se puede ejecutar.
 * @returns {*} Resultado de la acción o fallback.
 */
const withOpenViewer = (entry, action, fallback) => {
  let result = fallback;
  if (!entry.window || !entry.window.closed) {
    try {
      result = action(entry.map.getMapImpl());
    } catch (error) {
      result = fallback;
    }
  }
  return result;
};

/**
 * Ejecuta una función de otra ventana aunque se haya cerrado.
 *
 * @param {Function} fn Función.
 * @returns {Boolean} Verdadero si se ha ejecutado.
 */
const safeCall = (fn) => {
  let done = false;
  try {
    fn();
    done = true;
  } catch (error) {
    done = false;
  }
  return done;
};

/**
 * @classdesc
 * Implementación para Cesium del control WindowSync.
 *
 * @api
 */
export default class WindowSyncControl extends IDEE.impl.Control {
  constructor() {
    super();

    /**
     * Funciones para quitar los listeners de moveEnd.
     * @private
     * @type {Array<Function>}
     */
    this.listeners_ = [];

    /**
     * Mapas de las ventanas.
     * @public
     * @type {Array<Object>}
     */
    this.maps = [];
  }

  /**
   * No se añade al visor.
   *
   * @public
   * @function
   * @param {IDEE.Map} map Mapa.
   * @api stable
   */
  addTo(map) {}

  /**
   * Sincroniza la cámara de todos los mapas cuando cualquiera de ellos termina de moverse.
   *
   * @public
   * @function
   * @param {Array<Object>} maps Mapas de las ventanas ({ id, map, window }).
   * @api stable
   */
  handleMoveMap(maps) {
    this.maps = maps;
    maps.forEach((entry) => {
      const remove = withOpenViewer(
        entry,
        (viewer) => viewer.camera.moveEnd.addEventListener(() => this.propagate_(entry)),
        null,
      );
      if (remove !== null) {
        this.listeners_.push(remove);
      }
    });
  }

  /**
   * Retira la sincronización de los mapas.
   *
   * @public
   * @function
   * @param {Array<Object>} maps Mapas de las ventanas.
   * @api stable
   */
  removeEventListeners(maps) {
    this.listeners_.forEach((remove) => safeCall(remove));
    this.listeners_ = [];
  }

  /**
   * Copia la cámara del mapa de origen en el de destino.
   *
   * @public
   * @function
   * @param {IDEE.Map} sourceMap Mapa de origen.
   * @param {IDEE.Map} targetMap Mapa de destino.
   * @api stable
   */
  syncView(sourceMap, targetMap) {
    const state = withOpenViewer({ map: sourceMap }, (viewer) => captureCamera(viewer.scene), null);
    if (state !== null) {
      withOpenViewer({ map: targetMap }, (viewer) => this.applyState_(viewer, state), false);
    }
  }

  /**
   * Aplica un estado de cámara a un visor si es distinto del suyo.
   *
   * @private
   * @function
   * @param {Cesium.Viewer} viewer Visor.
   * @param {Object} state Estado de cámara.
   * @returns {Boolean} Verdadero si se ha aplicado.
   */
  applyState_(viewer, state) {
    let applied = false;
    if (!equalCameras(captureCamera(viewer.scene), state)) {
      applied = applyCamera(viewer.scene, state);
      viewer.scene.requestRender();
    }
    return applied;
  }

  /**
   * Copia la cámara de una ventana en las demás.
   *
   * @private
   * @function
   * @param {Object} source Entrada de origen.
   */
  propagate_(source) {
    const state = withOpenViewer(source, (viewer) => captureCamera(viewer.scene), null);
    if (state !== null) {
      this.maps
        .filter((entry) => entry !== source)
        .forEach((entry) => {
          withOpenViewer(entry, (viewer) => this.applyState_(viewer, state), false);
        });
    }
  }
}
