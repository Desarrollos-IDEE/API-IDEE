/**
 * Estilos de VectorsManagement según el tipo de geometría, con IDEE.style.Generic (las
 * opciones de cada geometría van en `point`, `line` o `polygon`). La lectura admite también
 * los estilos simples (IDEE.style.Point, Line y Polygon), con las opciones sin anidar, de
 * los objetos que ya los tengan.
 */

/**
 * Clave de las opciones de IDEE.style.Generic de cada tipo de geometría.
 * @const
 * @type {Object<String, String>}
 */
const STYLE_KEYS = Object.freeze({
  Point: 'point',
  MultiPoint: 'point',
  LineString: 'line',
  MultiLineString: 'line',
  Polygon: 'polygon',
  MultiPolygon: 'polygon',
});

const GENERIC_KEYS = [...new Set(Object.values(STYLE_KEYS))];

/**
 * Indica si unas opciones de estilo van agrupadas por geometría (IDEE.style.Generic).
 *
 * @function
 * @param {Object} options Opciones del estilo.
 * @returns {Boolean} Verdadero si tienen `point`, `line` o `polygon`.
 */
const byGeometry = (options) => GENERIC_KEYS.some((key) => options && options[key]);

/**
 * Clave de las opciones de IDEE.style.Generic de un tipo de geometría.
 *
 * @function
 * @param {String} geometryType Tipo de geometría GeoJSON.
 * @returns {String|undefined} `point`, `line`, `polygon` o undefined si no tiene estilo.
 */
export const styleKey = (geometryType) => STYLE_KEYS[geometryType];

/**
 * Estilo para los objetos de un tipo de geometría.
 *
 * @function
 * @param {String} geometryType Tipo de geometría GeoJSON.
 * @param {Object} options Opciones de la geometría (fill, stroke, radius, label...).
 * @returns {IDEE.style.Generic} Estilo.
 */
export const styleForGeometry = (geometryType, options) => new IDEE.style.Generic({
  [styleKey(geometryType)]: options,
});

/**
 * Opciones del estilo propio de un objeto geográfico para su geometría.
 *
 * @function
 * @param {IDEE.Feature} feature Objeto geográfico.
 * @returns {Object|undefined} Opciones; undefined si no tiene estilo propio para ella.
 */
export const featureStyleOptions = (feature) => {
  const options = feature?.getStyle()?.getOptions();
  if (!options) return undefined;
  return byGeometry(options) ? options[styleKey(feature.getGeometry()?.type)] : options;
};

/**
 * Valor de una opción del estilo propio de un objeto geográfico (p. ej. `label.text`).
 *
 * @function
 * @param {IDEE.Feature} feature Objeto geográfico.
 * @param {String} path Ruta de la opción, separada por puntos.
 * @returns {*} Valor; undefined si no lo tiene.
 */
export const featureStyleValue = (feature, path) => {
  const valueOf = (value, key) => (value === null || value === undefined ? undefined : value[key]);
  return path.split('.').reduce(valueOf, featureStyleOptions(feature));
};

/**
 * Cambia una opción del estilo propio de un objeto geográfico (p. ej. `fill.opacity`).
 *
 * @function
 * @param {IDEE.Feature} feature Objeto geográfico.
 * @param {String} path Ruta de la opción, separada por puntos.
 * @param {*} value Valor.
 */
export const setFeatureStyleValue = (feature, path, value) => {
  const style = feature?.getStyle();
  const options = style?.getOptions();
  if (!options) return;
  style.set(byGeometry(options) ? `${styleKey(feature.getGeometry()?.type)}.${path}` : path, value);
};
