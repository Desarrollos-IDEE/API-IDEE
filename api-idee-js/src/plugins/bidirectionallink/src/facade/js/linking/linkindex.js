/**
 * Índice bidireccional de las vinculaciones entre artículos y entidades. Sin
 * dependencias de la API.
 */
import { geometryKey } from './identifiers';

/**
 * Relaciones N:M entre artículos y entidades (capa, geometría) del paquete activo.
 * Las filas repetidas se cuentan una sola vez: la relación la definen sus extremos,
 * no la columna id de visor_Vinculaciones.
 */
export default class LinkIndex {
  /**
   * @param {Array<{articleId: Number, layerId: Number, geometryId: Number}>} links
   * Vinculaciones ya normalizadas.
   */
  constructor(links) {
    /**
     * Artículos de cada entidad, por clave compuesta.
     * @private
     * @type {Map<String, Set<Number>>}
     */
    this.articlesByGeometry_ = new Map();

    /**
     * Entidades de cada artículo, por clave compuesta y sin repetir.
     * @private
     * @type {Map<Number, Map<String, {layerId: Number, geometryId: Number}>>}
     */
    this.geometriesByArticle_ = new Map();

    /**
     * Número de filas repetidas descartadas.
     * @private
     * @type {Number}
     */
    this.duplicates_ = 0;

    links.forEach(({ articleId, layerId, geometryId }) => {
      this.add_(articleId, layerId, geometryId);
    });
  }

  /**
   * Añade una relación si no existía.
   * @private
   * @param {Number} articleId Artículo.
   * @param {Number} layerId Capa.
   * @param {Number} geometryId Geometría.
   */
  add_(articleId, layerId, geometryId) {
    const key = geometryKey(layerId, geometryId);
    if (!this.articlesByGeometry_.has(key)) {
      this.articlesByGeometry_.set(key, new Set());
    }
    if (!this.geometriesByArticle_.has(articleId)) {
      this.geometriesByArticle_.set(articleId, new Map());
    }
    const articles = this.articlesByGeometry_.get(key);
    if (articles.has(articleId)) {
      this.duplicates_ += 1;
    } else {
      articles.add(articleId);
      this.geometriesByArticle_.get(articleId).set(key, { layerId, geometryId });
    }
  }

  /**
   * Artículos vinculados a una entidad.
   * @param {Number} layerId Capa.
   * @param {Number} geometryId Geometría.
   * @returns {Array<Number>} Identificadores de artículo en orden ascendente.
   */
  articlesOf(layerId, geometryId) {
    const articles = this.articlesByGeometry_.get(geometryKey(layerId, geometryId));
    return articles ? [...articles].sort((a, b) => a - b) : [];
  }

  /**
   * Entidades vinculadas a un artículo.
   * @param {Number} articleId Artículo.
   * @returns {Array<{layerId: Number, geometryId: Number}>} Entidades sin repetir.
   */
  geometriesOf(articleId) {
    const geometries = this.geometriesByArticle_.get(articleId);
    return geometries ? [...geometries.values()].map((item) => ({ ...item })) : [];
  }

  /**
   * Artículos que tienen al menos una vinculación.
   * @returns {Array<Number>} Identificadores de artículo en orden ascendente.
   */
  getLinkedArticles() {
    return [...this.geometriesByArticle_.keys()].sort((a, b) => a - b);
  }

  /**
   * Número de filas repetidas que no se han contado.
   * @returns {Number} Filas repetidas.
   */
  getDuplicateCount() {
    return this.duplicates_;
  }
}
