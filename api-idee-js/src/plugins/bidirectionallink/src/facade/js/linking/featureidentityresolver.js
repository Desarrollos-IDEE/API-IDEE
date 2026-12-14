/**
 * Correspondencia entre los identificadores de las vinculaciones (layer_id, geometry_id)
 * y las capas y entidades de la API. Las capas se obtienen con una función inyectada
 * (IDEE.layer.GeoPackage#getLayer), así que el módulo no depende de la API.
 */
import { toInteger } from './identifiers';

/**
 * Atributo de la entidad que contiene geometry_id: la columna id de la tabla vectorial,
 * que no tiene por qué ser su clave primaria ni el identificador de la entidad en el mapa.
 * @const
 * @type {String}
 */
export const GEOMETRY_ID_ATTRIBUTE = 'id';

/**
 * Motivos por los que una entidad vinculada no se encuentra.
 * @const
 * @type {Object<String, String>}
 */
export const UNRESOLVED = Object.freeze({
  LAYER_NOT_DECLARED: 'layer_not_declared',
  LAYER_NOT_LOADED: 'layer_not_loaded',
  FEATURE_NOT_FOUND: 'feature_not_found',
});

/**
 * Resuelve entidades a partir de las vinculaciones y vinculaciones a partir de entidades.
 */
export default class FeatureIdentityResolver {
  /**
   * @param {Array<{id: Number, name: String}>} layers Capas de visor_Layers.
   * @param {function(String): Object|null} getLayer Capa hija por nombre de tabla.
   * @param {function(Object): Boolean} isLayerAvailable Indica si la capa sigue en el mapa.
   */
  constructor(layers, getLayer, isLayerAvailable) {
    /**
     * Nombre de la tabla vectorial de cada capa publicada. Si un id se repite, vale el
     * primero.
     * @private
     * @type {Map<Number, String>}
     */
    this.tableById_ = new Map();
    layers.forEach(({ id, name }) => {
      if (!this.tableById_.has(id)) {
        this.tableById_.set(id, name);
      }
    });
    this.getLayer_ = getLayer;
    this.isLayerAvailable_ = isLayerAvailable;
  }

  /**
   * Capas publicadas que existen en el paquete.
   * @returns {Array<{layerId: Number, layer: Object}>} Capas con su identificador.
   */
  getLinkedLayers() {
    return [...this.tableById_.entries()]
      .map(([layerId, name]) => ({ layerId, layer: this.getLayer_(name) }))
      .filter(({ layer }) => !!layer);
  }

  /**
   * Identificador de visor_Layers de una capa hija.
   * @private
   * @param {Object} layer Capa.
   * @returns {Number|null} Identificador o null si la capa no está publicada.
   */
  layerIdOf_(layer) {
    const match = this.getLinkedLayers().find((item) => item.layer === layer);
    return match ? match.layerId : null;
  }

  /**
   * Identidad compuesta de una entidad de una capa publicada.
   * @param {Object} layer Capa hija.
   * @param {Object} feature Entidad (IDEE.Feature).
   * @returns {{layerId: Number, geometryId: Number}|null} Identidad o null si no se puede
   * vincular.
   */
  identify(layer, feature) {
    const layerId = this.layerIdOf_(layer);
    const geometryId = toInteger(feature?.getAttribute(GEOMETRY_ID_ATTRIBUTE));
    return layerId !== null && geometryId !== null ? { layerId, geometryId } : null;
  }

  /**
   * Busca las entidades de unas vinculaciones. Cada capa se recorre una vez, sin caché,
   * de modo que una recarga de la capa no deja referencias antiguas.
   * @param {Array<{layerId: Number, geometryId: Number}>} geometries Entidades vinculadas.
   * @returns {{
   *   matches: Array<{layerId: Number, geometryId: Number, feature: Object, layer: Object,
   *     visible: Boolean}>,
   *   unresolved: Array<{layerId: Number, geometryId: Number, reason: String}>
   * }} Entidades encontradas y vinculaciones sin correspondencia.
   */
  resolve(geometries) {
    const byLayer = new Map();
    geometries.forEach(({ layerId, geometryId }) => {
      if (!byLayer.has(layerId)) {
        byLayer.set(layerId, []);
      }
      byLayer.get(layerId).push(geometryId);
    });
    const matches = [];
    const unresolved = [];
    byLayer.forEach((geometryIds, layerId) => {
      const name = this.tableById_.get(layerId);
      const layer = name === undefined ? null : this.getLayer_(name);
      const fail = (reason) => geometryIds
        .forEach((geometryId) => unresolved.push({ layerId, geometryId, reason }));
      if (name === undefined) {
        fail(UNRESOLVED.LAYER_NOT_DECLARED);
      } else if (!layer || !this.isLayerAvailable_(layer)) {
        fail(UNRESOLVED.LAYER_NOT_LOADED);
      } else {
        const featuresById = new Map();
        layer.getFeatures(true).forEach((feature) => {
          const id = toInteger(feature.getAttribute(GEOMETRY_ID_ATTRIBUTE));
          if (id !== null) {
            featuresById.set(id, [...(featuresById.get(id) || []), feature]);
          }
        });
        const visible = layer.isVisible();
        geometryIds.forEach((geometryId) => {
          const found = featuresById.get(geometryId) || [];
          if (found.length > 0) {
            found.forEach((feature) => matches.push({
              layerId, geometryId, feature, layer, visible,
            }));
          } else {
            unresolved.push({ layerId, geometryId, reason: UNRESOLVED.FEATURE_NOT_FOUND });
          }
        });
      }
    });
    return { matches, unresolved };
  }
}
