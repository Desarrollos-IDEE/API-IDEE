/**
 * Utilidades de geometrías GeoJSON de VectorsManagement independientes del motor
 * cartográfico. Las reproyecciones usan la utilidad de fachada IDEE.utils.reproject.
 */

/**
 * Sistema de referencia geográfico WGS84.
 * @const
 * @type {String}
 */
export const WGS84 = 'EPSG:4326';

/**
 * Proyecciones en grados sobre WGS84/ETRS89 que no necesitan transformarse entre sí.
 * @const
 * @type {Array<String>}
 */
const GEOGRAPHIC_CODES = ['EPSG:4326', 'EPSG:4979', 'CRS:84', 'EPSG:4258'];

/**
 * Proyección con la que se reproyecta: las geográficas equivalentes se tratan como WGS84.
 *
 * @function
 * @param {String} code Código de la proyección.
 * @returns {String} Código con el que se reproyecta.
 */
const normalize = (code) => (GEOGRAPHIC_CODES.includes(String(code).toUpperCase()) ? WGS84 : code);

/**
 * Aplica una función a cada coordenada de una geometría GeoJSON.
 *
 * @function
 * @param {Array} coordinates Coordenadas de la geometría (de cualquier nivel).
 * @param {function(Array<Number>): Array<Number>} fn Función.
 * @returns {Array} Coordenadas con la misma estructura.
 */
const mapCoordinates = (coordinates, fn) => (typeof coordinates[0] === 'number'
  ? fn(coordinates) : coordinates.map((child) => mapCoordinates(child, fn)));

/**
 * Reproyecta una coordenada conservando la altura y el resto de dimensiones.
 *
 * @function
 * @param {Array<Number>} coordinate Coordenada.
 * @param {String} source Proyección de origen.
 * @param {String} target Proyección de destino.
 * @returns {Array<Number>} Coordenada reproyectada (copia).
 */
export const reprojectCoordinate = (coordinate, source, target) => {
  const from = normalize(source);
  const to = normalize(target);
  let reprojected = coordinate.slice();
  if (from !== to) {
    const [x, y] = IDEE.utils.reproject([coordinate[0], coordinate[1]], from, to);
    reprojected = [x, y, ...coordinate.slice(2)];
  }
  return reprojected;
};

/**
 * Reproyecta una geometría GeoJSON, incluidas las colecciones de geometrías.
 *
 * @function
 * @param {Object|null} geometry Geometría.
 * @param {String} source Proyección de origen.
 * @param {String} target Proyección de destino.
 * @returns {Object|null} Geometría reproyectada (copia).
 */
export const reprojectGeometry = (geometry, source, target) => {
  let reprojected = geometry;
  if (geometry && geometry.type === 'GeometryCollection') {
    reprojected = {
      type: geometry.type,
      geometries: geometry.geometries.map((part) => reprojectGeometry(part, source, target)),
    };
  } else if (geometry && Array.isArray(geometry.coordinates)) {
    reprojected = {
      type: geometry.type,
      coordinates: mapCoordinates(
        geometry.coordinates,
        (coordinate) => reprojectCoordinate(coordinate, source, target),
      ),
    };
  }
  return reprojected;
};

/**
 * Reproyecta la geometría de unos objetos GeoJSON y conserva el resto de sus miembros.
 *
 * @function
 * @param {Array<Object>} features Objetos GeoJSON.
 * @param {String} source Proyección de origen.
 * @param {String} target Proyección de destino.
 * @returns {Array<Object>} Objetos GeoJSON reproyectados (copias).
 */
export const reprojectFeatures = (features, source, target) => features.map((feature) => ({
  ...feature,
  geometry: reprojectGeometry(feature.geometry, source, target),
}));
