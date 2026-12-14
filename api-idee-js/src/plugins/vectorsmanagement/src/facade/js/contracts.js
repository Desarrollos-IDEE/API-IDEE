/**
 * Contratos entre las fachadas de VectorsManagement y las implementaciones de
 * cada plataforma.
 *
 * Cada fachada importa su implementación con el alias `impl/<control>`, que
 * webpack resuelve a `src/impl/ol/js` o `src/impl/cesium/js`, y declara los
 * contratos que necesita. Una plataforma ofrece una capacidad cuando su clase
 * implementa todos los métodos del contrato; si no los implementa, la
 * capacidad no está disponible.
 */
import { getValue } from './i18n/language';

const contract = (...methods) => Object.freeze(methods);

/**
 * Realce de los objetos seleccionados (opcional, implementación del control principal).
 * - getApiIdeeFeatureClone(feature: IDEE.Feature): IDEE.Feature. Devuelve una copia.
 * - getExtentFeature(feature: IDEE.Feature): IDEE.Feature. Devuelve su extensión.
 * @const
 * @type {Array<String>}
 */
export const FEATURE_EMPHASIS = contract('getApiIdeeFeatureClone', 'getExtentFeature');

/**
 * Ajuste opcional de la interacción activa.
 * - updateSnap(options: Object): void. Actualiza el ajuste.
 * @const
 * @type {Array<String>}
 */
export const SNAPPING = contract('updateSnap');

/**
 * Selección de objetos de la capa gestionada.
 * - activateSelection(): void. Selecciona y notifica `onSelect({ features })`.
 * - removeSelectInteraction(): void.
 * - getNativeFeatures(features: Array<IDEE.Feature>): Array. Objetos nativos del motor.
 * @const
 * @type {Array<String>}
 */
export const SELECT_INTERACTION = contract(
  'activateSelection',
  'removeSelectInteraction',
  'getNativeFeatures',
);

/**
 * Dibujo de objetos en la capa gestionada.
 * - setLayer(layer: IDEE.layer.Vector): void. Define la capa de dibujo.
 * - addFeatureToVectorSource(feature: IDEE.Feature): void. Añade el objeto a la capa de dibujo.
 * - clearLayer(layer: IDEE.layer.Vector): void. Vacía una capa, incluidos los objetos
 * dibujados que todavía no tiene la fachada.
 * - addDrawInteraction(geometry: String, snapOptions: Object): void. Inicia el dibujo.
 * - removeDrawInteraction(): void.
 * - addFigureInteraction(snapOptions: Object, figure: {sides: Number, irregular: Boolean}):
 * void. Inicia el dibujo de figuras.
 * - removeFigureDrawInteraction(): void.
 * - changeFigure(figure: {sides: Number, irregular: Boolean}): void. Cambia la figura.
 * - hasFeature(feature: IDEE.Feature): Boolean. Indica si la capa de dibujo ha
 * incorporado el objeto.
 * - createMultiGeometryFeature(type: String, coordinates: Array): IDEE.Feature.
 * - createPointFeature(coordinates: Array, srs: String): IDEE.Feature. Crea un punto.
 * @const
 * @type {Array<String>}
 */
export const DRAWING = contract(
  'setLayer',
  'addFeatureToVectorSource',
  'clearLayer',
  'addDrawInteraction',
  'removeDrawInteraction',
  'addFigureInteraction',
  'removeFigureDrawInteraction',
  'changeFigure',
  'hasFeature',
  'createMultiGeometryFeature',
  'createPointFeature',
);

/**
 * Selección y edición de vértices.
 * - activateSelection(snapOptions: Object): void. Selecciona y habilita la edición.
 * - removeSelectInteraction(): void.
 * - removeEditInteraction(): void.
 * @const
 * @type {Array<String>}
 */
export const MODIFY_INTERACTION = contract('activateSelection', 'removeSelectInteraction', 'removeEditInteraction');

/**
 * Dibujo de agujeros en polígonos.
 * - addHoleDrawInteraction(snapOptions: Object): void. Inicia el dibujo.
 * - removeDrawHoleInteraction(): void.
 * @const
 * @type {Array<String>}
 */
export const HOLE_INTERACTION = contract('addHoleDrawInteraction', 'removeDrawHoleInteraction');

/**
 * Rotación, desplazamiento y escalado de objetos.
 * @const
 * @type {Array<String>}
 */
export const TRANSFORM_INTERACTIONS = contract(
  'addRotateInteraction',
  'refreshRotateSelection',
  'removeRotateInteraction',
  'addMoveInteraction',
  'refreshMoveSelection',
  'removeMoveInteraction',
  'addScaleInteraction',
  'refreshScaleSelection',
  'removeScaleInteraction',
);

/**
 * Operaciones sobre datos de objetos.
 * - getFeatureExtent(feature: IDEE.Feature): Array<Number>. Obtiene la extensión.
 * - unsetAttribute(feature: IDEE.Feature, name: String): void. Elimina un atributo.
 * @const
 * @type {Array<String>}
 */
export const FEATURE_DATA = contract('getFeatureExtent', 'unsetAttribute');

/**
 * Perfiles topográficos. La fachada consulta las altitudes y calcula las medidas.
 * - getElevationProjection(): String. Proyección en la que se envían las coordenadas del
 * mapa al servicio de altitudes.
 * - showProfile(profile: Array, options: Object): void. Muestra el perfil (puntos
 * [x, y, altitud] en la proyección del mapa) con las opciones de la ventana (gráficas,
 * título, tamaño...), sustituyendo al anterior.
 * - closeProfile(): void. Cierra el perfil mostrado, si lo hay.
 * @const
 * @type {Array<String>}
 */
export const ELEVATION = contract('getElevationProjection', 'showProfile', 'closeProfile');

/**
 * Áreas de influencia (buffer). La fachada calcula la geometría del área.
 * - createBufferFeature(geometry: Object, properties: Object): IDEE.Feature. Crea el objeto
 * del área a partir de su geometría GeoJSON en la proyección del mapa.
 * - getLayerId(layer: IDEE.layer.Vector): Identificador de capa.
 * @const
 * @type {Array<String>}
 */
export const BUFFER = contract('createBufferFeature', 'getLayerId');

/**
 * Información de proyecciones.
 * - getProjectionInfo(code: String): Object. Devuelve códigos, unidades, datum y proyección.
 * @const
 * @type {Array<String>}
 */
export const PROJECTION_INFO = contract('getProjectionInfo');

/**
 * Conversión GeoJSON para Turf.js.
 * - toGeoJSON(features: Array<IDEE.Feature>): Object. Convierte a EPSG:4326.
 * - fromGeoJSON(geojson: Object, dataProjection: String): Array<IDEE.Feature>.
 * Convierte a features.
 * @const
 * @type {Array<String>}
 */
export const GEOJSON_CONVERSION = contract('toGeoJSON', 'fromGeoJSON');

/**
 * Zona de edición fija por sesión (opcional, implementación del control principal).
 * - getViewExtent(): Array<Number>. Obtiene la extensión en EPSG:4326.
 * - addEditingBoundary(bbox: Array<Number>): void. Muestra el contorno.
 * - removeEditingBoundary(): void.
 * @const
 * @type {Array<String>}
 */
export const EDITING_AREA = contract('getViewExtent', 'addEditingBoundary', 'removeEditingBoundary');

/**
 * Comprueba si una implementación cumple los contratos.
 *
 * @public
 * @function
 * @param {Object} impl Implementación.
 * @param {...Array<String>} contracts Contratos requeridos.
 * @return {Boolean} Indica si cumple los contratos.
 * @api
 */
export const implementsContracts = (impl, ...contracts) => Boolean(impl)
  && contracts.every((methods) => methods.every((method) => typeof impl[method] === 'function'));

/**
 * Comprueba, sin instanciarla, si una clase de implementación cumple los contratos.
 * Un módulo de implementación sin exportaciones llega como objeto vacío y no los cumple.
 *
 * @public
 * @function
 * @param {Function|Object} ImplClass Clase de implementación resuelta por el alias `impl`.
 * @param {Array<Array<String>>} contracts Contratos requeridos.
 * @return {Boolean} Indica si la plataforma ofrece la capacidad.
 * @api
 */
export const supportsContracts = (ImplClass, contracts) => typeof ImplClass === 'function'
  && implementsContracts(ImplClass.prototype, ...contracts);

/**
 * Crea la implementación de un control. Si la plataforma no la ofrece, lanza la
 * excepción de la API.
 *
 * @public
 * @function
 * @param {Function|Object} ImplClass Clase de implementación resuelta por el alias `impl`.
 * @param {Array<Array<String>>} contracts Contratos requeridos.
 * @param {String} errorKey Clave i18n del error.
 * @param {...*} args Argumentos del constructor de la implementación.
 * @return {IDEE.impl.Control} Implementación.
 * @throws {String} Si la plataforma no ofrece la implementación.
 * @api
 */
export const createImplementation = (ImplClass, contracts, errorKey, ...args) => {
  if (!supportsContracts(ImplClass, contracts)) {
    IDEE.exception(getValue(errorKey));
  }
  return new ImplClass(...args);
};
