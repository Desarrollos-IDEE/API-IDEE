/**
 * @module IDEE/impl/control/cameraState
 */

/**
 * Tolerancia, en metros, de las posiciones y desplazamientos.
 * @const
 * @type {Number}
 */
const LENGTH_TOLERANCE = 1e-3;

/**
 * Tolerancia de los vectores unitarios y de los ángulos.
 * @const
 * @type {Number}
 */
const UNIT_TOLERANCE = 1e-9;

/**
 * Propiedades del frustum que se copian.
 * @const
 * @type {Array<String>}
 */
const FRUSTUM_KEYS = ['fov', 'width', 'left', 'right'];

const toArray = (cartesian) => [cartesian.x, cartesian.y, cartesian.z];

const setCartesian = (cartesian, values) => {
  const target = cartesian;
  [target.x, target.y, target.z] = values;
};

const near = (a, b, tolerance) => Math.abs(a - b) <= tolerance;

const nearArrays = (a, b, tolerance) => a.length === b.length
  && a.every((value, index) => near(value, b[index], tolerance));

const captureFrustum = (frustum) => FRUSTUM_KEYS
  .filter((key) => typeof frustum[key] === 'number')
  .reduce((values, key) => ({ ...values, [key]: frustum[key] }), {});

/**
 * Copia el frustum.
 *
 * @param {Object} frustum Frustum de destino.
 * @param {Object} values Valores capturados.
 * @param {HTMLCanvasElement} canvas Lienzo de destino.
 */
const applyFrustum = (frustum, values, canvas) => {
  const target = frustum;
  Object.keys(values).forEach((key) => {
    if (typeof target[key] === 'number') {
      target[key] = values[key];
    }
  });
  if (typeof values.left === 'number' && typeof target.top === 'number' && canvas.clientWidth > 0) {
    const ratio = canvas.clientHeight / canvas.clientWidth;
    target.top = target.right * ratio;
    target.bottom = -target.top;
  }
};

/**
 * Captura la cámara de una escena.
 *
 * @function
 * @param {Cesium.Scene} scene Escena.
 * @returns {Object} Estado plano de la cámara.
 */
export const captureCamera = (scene) => {
  const { camera } = scene;
  return {
    mode: scene.mode,
    transform: Array.from({ length: 16 }, (value, index) => camera.transform[index]),
    position: toArray(camera.position),
    direction: toArray(camera.direction),
    up: toArray(camera.up),
    right: toArray(camera.right),
    frustum: captureFrustum(camera.frustum),
  };
};

/**
 * Indica si el estado se puede aplicar a la escena.
 *
 * @function
 * @param {Cesium.Scene} scene Escena de destino.
 * @param {Object} state Estado capturado.
 * @returns {Boolean} Verdadero si se puede aplicar.
 */
export const canApplyCamera = (scene, state) => state !== null
  && state !== undefined
  && state.mode !== Cesium.SceneMode.MORPHING
  && scene.mode === state.mode;

/**
 * Aplica un estado capturado a la cámara de una escena.
 *
 * @function
 * @param {Cesium.Scene} scene Escena de destino.
 * @param {Object} state Estado capturado.
 * @returns {Boolean} Verdadero si se ha aplicado.
 */
export const applyCamera = (scene, state) => {
  let applied = false;
  if (canApplyCamera(scene, state)) {
    const { camera } = scene;
    camera.lookAtTransform(Cesium.Matrix4.fromArray(state.transform));
    setCartesian(camera.position, state.position);
    setCartesian(camera.direction, state.direction);
    setCartesian(camera.up, state.up);
    setCartesian(camera.right, state.right);
    applyFrustum(camera.frustum, state.frustum, scene.canvas);
    applied = true;
  }
  return applied;
};

/**
 * Compara dos estados de cámara con tolerancia.
 *
 * @function
 * @param {Object} a Estado.
 * @param {Object} b Estado.
 * @returns {Boolean} Verdadero si son iguales.
 */
export const equalCameras = (a, b) => {
  let equal = false;
  if (a && b && a.mode === b.mode) {
    const frustumKeys = Object.keys(a.frustum);
    equal = nearArrays(a.position, b.position, LENGTH_TOLERANCE)
      && nearArrays(a.direction, b.direction, UNIT_TOLERANCE)
      && nearArrays(a.up, b.up, UNIT_TOLERANCE)
      && nearArrays(a.right, b.right, UNIT_TOLERANCE)
      && nearArrays(a.transform, b.transform, LENGTH_TOLERANCE)
      && frustumKeys.length === Object.keys(b.frustum).length
      && frustumKeys.every((key) => near(
        a.frustum[key],
        b.frustum[key],
        key === 'fov' ? UNIT_TOLERANCE : LENGTH_TOLERANCE,
      ));
  }
  return equal;
};

export default {
  captureCamera,
  canApplyCamera,
  applyCamera,
  equalCameras,
};
