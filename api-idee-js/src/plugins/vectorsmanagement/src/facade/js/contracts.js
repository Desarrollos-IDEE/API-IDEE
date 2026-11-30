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
 * @const
 * @type {Array<String>}
 */
export const SELECT_INTERACTION = contract('activateSelection', 'removeSelectInteraction');

/**
 * Dibujo de objetos en la capa gestionada.
 * - setLayer(layer: IDEE.layer.Vector): void. Define la capa de dibujo.
 * - addFeatureToVectorSource(feature: IDEE.Feature): void. Añade el objeto a la capa de dibujo.
 * - clearLayer(layer: IDEE.layer.Vector): void. Vacía una capa, incluidos los objetos
 * dibujados que todavía no tiene la fachada.
 * - addDrawInteraction(geometry: String, snapOptions: Object): void. Inicia el dibujo.
 * - removeDrawInteraction(): void.
 * - addFigureInteraction(snapOptions: Object): void. Inicia el dibujo de figuras.
 * - removeFigureDrawInteraction(): void.
 * - changeFigure(evt: Event): void. Actualiza la figura seleccionada.
 * - clearVectorSource(): void. Vacía el origen de dibujo.
 * - hasFeature(feature: IDEE.Feature): Boolean. Indica si la capa de dibujo ha
 * incorporado el objeto.
 * - getFeatureCoordinates(feature: IDEE.Feature): Array. Obtiene coordenadas del mapa.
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
  'clearVectorSource',
  'hasFeature',
  'getFeatureCoordinates',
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
 * Medición de objetos geográficos.
 * - getFeatureCoordinates(feature: IDEE.Feature): Array. Obtiene coordenadas.
 * - calculateFeatureLengthEllipsoidal(feature: IDEE.Feature): Number. Longitud en metros.
 * - getFeatureArea(feature: IDEE.Feature): Number. Área en metros cuadrados.
 * - getAreaGeoJSON(features: Array<IDEE.Feature>): Array<Object>. GeoJSON con áreas.
 * @const
 * @type {Array<String>}
 */
export const MEASUREMENT = contract(
  'getFeatureCoordinates',
  'calculateFeatureLengthEllipsoidal',
  'getFeatureArea',
  'getAreaGeoJSON',
);

/**
 * Cálculo de altitudes y perfiles.
 * - calculatePoint(feature: IDEE.Feature): Promise<Object|undefined>.
 * Devuelve coordenadas y altitud.
 * - calculateProfile(feature: IDEE.Feature): Promise<Array|undefined>.
 * Devuelve puntos [x, y, altitud].
 * - showProfile(profile: Array, graphs: Array<String>|String): void. Muestra el perfil
 * con las gráficas indicadas ('profile' y/o 'elevationGain'), sustituyendo al anterior.
 * - closeProfile(): void. Cierra el perfil mostrado, si lo hay.
 * - get3DLength(profile: Array): Number. Devuelve la longitud 3D en metros.
 * @const
 * @type {Array<String>}
 */
export const ELEVATION = contract('calculatePoint', 'calculateProfile', 'showProfile', 'closeProfile', 'get3DLength');

/**
 * Áreas de influencia (buffer).
 * - createBufferFeature(feature: IDEE.Feature, distance: Number, parentId): IDEE.Feature.
 * Crea un buffer en metros.
 * - getLayerId(layer: IDEE.layer.Vector): Identificador de capa.
 * - getParentId(feature: IDEE.Feature): Identificador de la capa de origen.
 * @const
 * @type {Array<String>}
 */
export const BUFFER = contract('createBufferFeature', 'getLayerId', 'getParentId');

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
