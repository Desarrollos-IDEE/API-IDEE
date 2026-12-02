/**
 * Radio medio de la Tierra en metros, el mismo que usa ol/sphere.
 * @const
 * @type {Number}
 */
const EARTH_RADIUS = 6371008.8;

const toRadians = (degrees) => (degrees * Math.PI) / 180;

/**
 * Área con signo de un anillo [lon, lat] en grados sobre la esfera, con la fórmula de
 * ol/sphere (Chamberlain y Duquette).
 *
 * @param {Array<Array<Number>>} ring Coordenadas del anillo en EPSG:4326.
 * @returns {Number} Área en metros cuadrados (con signo según el sentido del anillo).
 */
function ringArea(ring) {
  let area = 0;
  if (Array.isArray(ring) && ring.length >= 3) {
    let [x1, y1] = ring[ring.length - 1];
    ring.forEach(([x2, y2]) => {
      area += toRadians(x2 - x1) * (2 + Math.sin(toRadians(y1)) + Math.sin(toRadians(y2)));
      x1 = x2;
      y1 = y2;
    });
  }
  return (area * EARTH_RADIUS * EARTH_RADIUS) / 2;
}

/**
 * Área esférica de un polígono con agujeros: la del anillo exterior menos la de los
 * agujeros.
 *
 * @param {Array<Array<Array<Number>>>} rings Anillos del polígono en EPSG:4326.
 * @returns {Number} Área en metros cuadrados.
 */
function polygonArea(rings) {
  let area = 0;
  if (Array.isArray(rings) && rings.length > 0) {
    const [outer, ...holes] = rings;
    area = holes.reduce(
      (total, hole) => total - Math.abs(ringArea(hole)),
      Math.abs(ringArea(outer)),
    );
  }
  return area;
}

/**
 * Área esférica de una geometría GeoJSON en EPSG:4326, con el mismo resultado que
 * ol/sphere.getArea. Las geometrías que no son superficies tienen área 0.
 *
 * @param {Object} geometry Geometría GeoJSON (Polygon o MultiPolygon).
 * @returns {Number} Área en metros cuadrados.
 */
function calculateArea(geometry) {
  let area = 0;
  if (geometry && geometry.type === 'Polygon') {
    area = polygonArea(geometry.coordinates);
  } else if (geometry && geometry.type === 'MultiPolygon') {
    area = geometry.coordinates.reduce((total, polygon) => total + polygonArea(polygon), 0);
  }
  return area;
}

module.exports = calculateArea;
