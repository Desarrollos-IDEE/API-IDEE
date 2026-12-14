/**
 * Partes de las geometrías multiparte en Cesium.
 *
 * Una entidad de Cesium solo tiene una geometría de cada tipo, así que un objeto
 * geográfico MultiPoint, MultiLineString o MultiPolygon se representa con una entidad
 * principal (la primera parte, que identifica al objeto) y una entidad por cada parte
 * restante. Este registro relaciona la entidad principal con el tipo multiparte y con
 * sus partes, y cada parte con su entidad principal, sin modificar las entidades.
 *
 * @module IDEE/impl/cesium/feature/parts
 */

/**
 * Tipo de cada parte según el tipo multiparte.
 * @const
 * @type {Object<String, String>}
 */
export const MULTI_TYPES = Object.freeze({
  MultiPoint: 'Point',
  MultiLineString: 'LineString',
  MultiPolygon: 'Polygon',
});

const multiparts = new WeakMap();
const owners = new WeakMap();
const dataGeometries = new WeakMap();

/**
 * Indica si un tipo de geometría GeoJSON es multiparte.
 * @param {String} type Tipo de geometría.
 * @returns {Boolean} Verdadero si es MultiPoint, MultiLineString o MultiPolygon.
 */
export const isMultiType = (type) => Object.hasOwn(MULTI_TYPES, type);

/**
 * Registra una entidad principal como objeto multiparte con las partes indicadas.
 * @param {Cesium.Entity} main Entidad principal (primera parte).
 * @param {String} type Tipo multiparte.
 * @param {Array<Cesium.Entity>} children Resto de partes.
 */
export const setParts = (main, type, children = []) => {
  (multiparts.get(main)?.children || []).forEach((child) => owners.delete(child));
  multiparts.set(main, { type, children: children.slice() });
  children.forEach((child) => owners.set(child, main));
};

/**
 * Deja de considerar multiparte una entidad principal.
 * @param {Cesium.Entity} main Entidad principal.
 */
export const clearParts = (main) => {
  (multiparts.get(main)?.children || []).forEach((child) => owners.delete(child));
  multiparts.delete(main);
};

/**
 * Entidades de un objeto geográfico: la principal y, si es multiparte, el resto de partes.
 * @param {Cesium.Entity} main Entidad principal.
 * @returns {Array<Cesium.Entity>} Entidades en el orden de las partes.
 */
export const getParts = (main) => {
  let parts = [];
  if (main) {
    parts = [main, ...(multiparts.get(main)?.children || [])];
  }
  return parts;
};

/**
 * Tipo multiparte de una entidad principal.
 * @param {Cesium.Entity} main Entidad principal.
 * @returns {String|null} MultiPoint, MultiLineString, MultiPolygon o null.
 */
export const getMultiType = (main) => (main ? multiparts.get(main)?.type || null : null);

/**
 * Entidad principal del objeto al que pertenece una entidad.
 * @param {Cesium.Entity} entity Entidad (principal o parte).
 * @returns {Cesium.Entity} Entidad principal; la propia entidad si no es una parte.
 */
export const getOwner = (entity) => owners.get(entity) || entity;

/**
 * Guarda la geometría de datos (GeoJSON en grados) de un objeto geográfico: la que se
 * leyó o la última que se fijó con setGeometry. Se escribe tal cual en el GeoJSON del
 * objeto, sin la altura de colocación ni el redondeo de pasar por coordenadas de Cesium,
 * y conserva si los datos tienen Z.
 * @param {Cesium.Entity} main Entidad principal.
 * @param {Object|null} geometry Geometría GeoJSON.
 */
export const setDataGeometry = (main, geometry) => {
  if (main) {
    if (geometry && geometry.type && Array.isArray(geometry.coordinates)) {
      dataGeometries.set(main, JSON.parse(JSON.stringify(geometry)));
    } else {
      dataGeometries.delete(main);
    }
  }
};

/**
 * Geometría de datos de un objeto geográfico.
 * @param {Cesium.Entity} main Entidad principal.
 * @returns {Object|undefined} Copia de la geometría GeoJSON.
 */
export const getDataGeometry = (main) => {
  const geometry = main ? dataGeometries.get(main) : undefined;
  return geometry ? JSON.parse(JSON.stringify(geometry)) : undefined;
};
