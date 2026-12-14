/**
 * Estilos por código de las capas de un GeoPackage de visor: cada entidad se pinta
 * según el código de su atributo Layer (visor_Ranges.code) con el estilo del catálogo
 * (visor_Ranges.style). Los estilos se crean con una fábrica inyectada, así que el
 * módulo no depende de la API.
 */
import { mapStyleVariants } from './rangestylemapper';

/**
 * Atributo de las entidades con el código de su rango.
 * @const
 * @type {String}
 */
export const RANGE_ATTRIBUTE = 'Layer';

/**
 * Compara dos rangos por su orden y, si empatan o no tienen orden, por su título.
 * @param {Object} a Primer rango.
 * @param {Object} b Segundo rango.
 * @returns {Number} Resultado de la comparación.
 */
const byRangeOrder = (a, b) => {
  const orderA = a.order === null ? Number.POSITIVE_INFINITY : a.order;
  const orderB = b.order === null ? Number.POSITIVE_INFINITY : b.order;
  return orderA === orderB ? a.title.localeCompare(b.title) : orderA - orderB;
};

/**
 * Construye el estilo y la leyenda de cada capa.
 */
export default class RangeStyleBuilder {
  /**
   * @param {Object} options Opciones.
   * @param {Array<{code: String, style: String, layerId: Number|null, title: String,
   * order: Number|null}>} options.ranges Rangos del paquete.
   * @param {{variantsOf: function(String): Object}} options.catalog Catálogo de estilos.
   * @param {function(Object): Object} options.createGeneric Crea un IDEE.style.Generic.
   */
  constructor({ ranges, catalog, createGeneric }) {
    /**
     * Rangos por código. Los códigos deberían ser únicos; si se repiten, se prefiere el
     * de la capa y, si no, el primero por orden.
     * @private
     * @type {Map<String, Array<Object>>}
     */
    this.rangesByCode_ = new Map();
    [...ranges].sort(byRangeOrder).forEach((range) => {
      this.rangesByCode_.set(range.code, [...(this.rangesByCode_.get(range.code) || []), range]);
    });
    this.catalog_ = catalog;
    this.createGeneric_ = createGeneric;

    /**
     * Estilo creado para cada rango. Todas las entidades de un rango comparten el mismo
     * estilo, como en IDEE.style.Category.
     * @private
     * @type {Map<Object, Object|null>}
     */
    this.styleByRange_ = new Map();

    /**
     * Estilos ya convertidos por nombre.
     * @private
     * @type {Map<String, Object|null>}
     */
    this.mappedByStyle_ = new Map();
  }

  /**
   * Opciones de un estilo del catálogo.
   * @private
   * @param {String} styleName Nombre sin sufijo.
   * @returns {{options: Object, primary: String}|null} Opciones o null si el catálogo no
   * lo tiene.
   */
  mapped_(styleName) {
    if (!this.mappedByStyle_.has(styleName)) {
      this.mappedByStyle_.set(styleName, mapStyleVariants(this.catalog_.variantsOf(styleName)));
    }
    return this.mappedByStyle_.get(styleName);
  }

  /**
   * Códigos distintos de unas entidades.
   * @param {Array<Object>} features Entidades (IDEE.Feature).
   * @returns {Array<String>} Códigos no vacíos sin repetir.
   */
  static codesOf(features) {
    return [...new Set(features.map((feature) => feature.getAttribute(RANGE_ATTRIBUTE))
      .filter((code) => code !== undefined && code !== null && code !== '')
      .map(String))];
  }

  /**
   * Rango de un código para una capa. Se busca en todo el paquete, porque el mismo
   * código puede aparecer en entidades de una capa distinta de la que lo registra.
   * @param {String} code Código.
   * @param {Number} layerId Capa (visor_Layers.id).
   * @returns {Object|null} Rango o null.
   */
  resolve(code, layerId) {
    const candidates = this.rangesByCode_.get(code) || [];
    return candidates.find((range) => range.layerId === layerId) || candidates[0] || null;
  }

  /**
   * Estilo de las entidades de un código en una capa.
   * @param {*} code Valor del atributo Layer de la entidad.
   * @param {Number} layerId Capa (visor_Layers.id).
   * @returns {Object|null} IDEE.style.Generic o null si el código no tiene rango o su
   * estilo no está en el catálogo.
   */
  styleFor(code, layerId) {
    const range = code === undefined || code === null ? null : this.resolve(String(code), layerId);
    if (range !== null && !this.styleByRange_.has(range)) {
      const mapped = this.mapped_(range.style);
      this.styleByRange_.set(range, mapped === null ? null
        : this.createGeneric_(JSON.parse(JSON.stringify(mapped.options))));
    }
    return range === null ? null : this.styleByRange_.get(range);
  }

  /**
   * Entradas de la leyenda de una capa: los rangos que registra la capa y los de los
   * códigos presentes en sus entidades, en el orden de visor_Ranges.
   * @param {Number} layerId Capa (visor_Layers.id).
   * @param {Array<String>} [presentCodes=[]] Códigos de las entidades cargadas.
   * @returns {Array<{code: String, title: String, options: Object, primary: String}>}
   * Entradas con estilo.
   */
  buildLegend(layerId, presentCodes = []) {
    const registered = [];
    this.rangesByCode_.forEach((candidates) => {
      registered.push(...candidates.filter((range) => range.layerId === layerId));
    });
    const present = presentCodes.map((code) => this.resolve(code, layerId))
      .filter((range) => range !== null);
    const seen = new Set();
    return registered.concat(present).sort(byRangeOrder).filter((range) => {
      const isNew = !seen.has(range.code);
      seen.add(range.code);
      return isNew;
    }).map((range) => ({ range, mapped: this.mapped_(range.style) }))
      .filter(({ mapped }) => mapped !== null)
      .map(({ range, mapped }) => ({
        code: range.code,
        title: range.title,
        options: mapped.options,
        primary: mapped.primary,
      }));
  }

  /**
   * Códigos presentes sin rango o sin estilo en el catálogo.
   * @param {Number} layerId Capa (visor_Layers.id).
   * @param {Array<String>} presentCodes Códigos de las entidades cargadas.
   * @returns {Array<String>} Códigos que conservan el estilo por defecto.
   */
  unstyledCodes(layerId, presentCodes) {
    return presentCodes.filter((code) => {
      const range = this.resolve(code, layerId);
      return range === null || this.mapped_(range.style) === null;
    });
  }
}
