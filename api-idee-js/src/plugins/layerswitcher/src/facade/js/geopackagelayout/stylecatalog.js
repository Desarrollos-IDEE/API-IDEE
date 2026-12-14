/**
 * Catálogo de estilos de los GeoPackages de visor: entradas con nombre
 * <estilo>_polygons, <estilo>_lines o <estilo>_points. Sin dependencias de la API.
 */

/**
 * Sufijo del nombre de una entrada por tipo de geometría.
 * @const
 * @type {Object<String, String>}
 */
export const GEOMETRY_SUFFIXES = Object.freeze({
  polygons: '_polygons',
  lines: '_lines',
  points: '_points',
});

/**
 * Índice de las entradas de un catálogo por nombre.
 */
export default class StyleCatalog {
  /**
   * @param {Array<Object>} entries Entradas del catálogo. Las que no tienen nombre se
   * ignoran y, si un nombre se repite, vale la primera.
   */
  constructor(entries) {
    /**
     * Entradas por nombre.
     * @private
     * @type {Map<String, Object>}
     */
    this.byName_ = new Map();
    (Array.isArray(entries) ? entries : []).forEach((entry) => {
      const name = entry && typeof entry.name === 'string' ? entry.name : null;
      if (name !== null && !this.byName_.has(name)) {
        this.byName_.set(name, entry);
      }
    });
  }

  /**
   * Número de entradas.
   * @returns {Number} Entradas indexadas.
   */
  get size() {
    return this.byName_.size;
  }

  /**
   * Variantes de un estilo por tipo de geometría.
   * @param {String} base Nombre del estilo sin sufijo (visor_Ranges.style).
   * @returns {{polygons: Object|null, lines: Object|null, points: Object|null}} Entradas
   * encontradas.
   */
  variantsOf(base) {
    const variants = {};
    Object.entries(GEOMETRY_SUFFIXES).forEach(([geometry, suffix]) => {
      variants[geometry] = this.byName_.get(`${base}${suffix}`) || null;
    });
    return variants;
  }
}
