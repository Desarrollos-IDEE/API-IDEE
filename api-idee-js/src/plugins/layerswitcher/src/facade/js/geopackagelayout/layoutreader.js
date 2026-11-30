/**
 * Lectura y normalización de las filas de las tablas de organización de un GeoPackage
 * de visor. El acceso a los datos se inyecta (IDEE.layer.GeoPackage#getAttributeRows),
 * así que el módulo no depende de la API.
 */
import { LAYOUT_TABLES } from './layoutschema';
import { toInteger, toJSONObject, toText } from './values';

/**
 * Columnas de rangetypes con un estilo por tipo de geometría.
 * @const
 * @type {Object<String, String>}
 */
const RANGE_TYPE_STYLES = Object.freeze({
  points: 'pointstyle',
  lines: 'linestyle',
  polygons: 'polygonstyle',
});

/**
 * Convierte una promesa en un resultado que no rechaza.
 * @param {Promise} promise Promesa.
 * @returns {Promise<{value: *, error: *}>} Valor o error.
 */
const settle = (promise) => promise.then(
  (value) => ({ value, error: null }),
  (error) => ({ value: null, error }),
);

/**
 * Valor de una columna opcional.
 * @param {Object} row Fila.
 * @param {String|undefined} column Nombre real de la columna.
 * @returns {*} Valor o undefined si la columna no existe.
 */
const cell = (row, column) => (column === undefined ? undefined : row[column]);

/**
 * Lector de las tablas de organización de un paquete ya detectado.
 */
export default class LayoutReader {
  /**
   * @param {function(String): Promise<Array<Object>>} readRows Lectura de las filas de
   * una tabla de atributos.
   * @param {Object} schema Resultado de detectLayoutSchema.
   */
  constructor(readRows, schema) {
    this.readRows_ = readRows;
    this.schema_ = schema;
  }

  /**
   * Lee las filas de una tabla del contrato.
   * @private
   * @param {String} key Clave de LAYOUT_TABLES.
   * @returns {Promise<Array<Object>>} Filas.
   */
  rows_(key) {
    return Promise.resolve().then(() => this.readRows_(LAYOUT_TABLES[key].name));
  }

  /**
   * Capas publicadas. El título por defecto es el nombre de la tabla.
   * @returns {Promise<{rows: Array<{id: Number, name: String, title: String,
   * groupId: Number|null, order: Number|null}>, invalid: Number}>} Capas válidas y número
   * de filas descartadas.
   */
  readLayers() {
    const columns = this.schema_.columns.layers;
    return this.rows_('layers').then((rows) => {
      const valid = rows.map((row) => {
        const name = toText(row[columns.name]);
        return {
          id: toInteger(row[columns.id]),
          name,
          title: toText(cell(row, columns.title)) || name,
          groupId: toInteger(cell(row, columns.layergroup_id)),
          order: toInteger(cell(row, columns.order)),
        };
      }).filter(({ id, name }) => id !== null && name !== null);
      return { rows: valid, invalid: rows.length - valid.length };
    });
  }

  /**
   * Grupos de capas.
   * @returns {Promise<{rows: Array<{id: Number, title: String, order: Number|null}>,
   * invalid: Number}>} Grupos válidos y número de filas descartadas.
   */
  readGroups() {
    const columns = this.schema_.columns.groups;
    return this.rows_('groups').then((rows) => {
      const valid = rows.map((row) => ({
        id: toInteger(row[columns.id]),
        title: toText(row[columns.title]),
        order: toInteger(cell(row, columns.order)),
      })).filter(({ id, title }) => id !== null && title !== null);
      return { rows: valid, invalid: rows.length - valid.length };
    });
  }

  /**
   * Códigos con su estilo. El título por defecto es el código.
   * @returns {Promise<{rows: Array<{code: String, style: String, layerId: Number|null,
   * title: String, order: Number|null}>, invalid: Number}>} Códigos válidos y número de
   * filas descartadas.
   */
  readRanges() {
    const columns = this.schema_.columns.ranges;
    return this.rows_('ranges').then((rows) => {
      const valid = rows.map((row) => {
        const code = toText(row[columns.code]);
        return {
          code,
          style: toText(row[columns.style]),
          layerId: toInteger(cell(row, columns.layer_id)),
          title: toText(cell(row, columns.title)) || code,
          order: toInteger(cell(row, columns.order)),
        };
      }).filter(({ code, style }) => code !== null && style !== null);
      return { rows: valid, invalid: rows.length - valid.length };
    });
  }

  /**
   * URL del catálogo de estilos: la primera fila de visor_Metadata que la indique.
   * @returns {Promise<String|null>} URL o null si ninguna fila la indica.
   */
  readStyleURL() {
    const columns = this.schema_.columns.metadata;
    return this.rows_('metadata').then((rows) => rows
      .map((row) => toText(row[columns.styleURL]))
      .find((url) => url !== null) || null);
  }

  /**
   * Estilos incluidos en el paquete: un objeto por tipo de geometría.
   * @returns {Promise<{rows: Array<{code: String, points: Object|null,
   * lines: Object|null, polygons: Object|null}>, invalid: Number}>} Estilos válidos y
   * número de filas descartadas (sin código o sin ningún estilo legible).
   */
  readRangeTypes() {
    const columns = this.schema_.columns.rangeTypes;
    return this.rows_('rangeTypes').then((rows) => {
      const valid = rows.map((row) => {
        const entry = { code: toText(row[columns.code]) };
        Object.entries(RANGE_TYPE_STYLES).forEach(([geometry, column]) => {
          entry[geometry] = toJSONObject(cell(row, columns[column]));
        });
        return entry;
      }).filter((entry) => entry.code !== null
        && Object.keys(RANGE_TYPE_STYLES).some((geometry) => entry[geometry] !== null));
      return { rows: valid, invalid: rows.length - valid.length };
    });
  }

  /**
   * Lee las partes utilizables según la detección. Cada parte informa de su error sin
   * impedir la lectura de las demás.
   * @returns {Promise<Object<String, {value: *, error: *}|null>>} layers, groups, ranges,
   * styleURL y rangeTypes; null en las partes que el paquete no permite leer.
   */
  read() {
    const { capabilities } = this.schema_;
    const optional = (enabled, read) => (enabled ? settle(read()) : Promise.resolve(null));
    return Promise.all([
      optional(capabilities.layers, () => this.readLayers()),
      optional(capabilities.folders, () => this.readGroups()),
      optional(capabilities.styles, () => this.readRanges()),
      optional(capabilities.styles && capabilities.remoteStyles, () => this.readStyleURL()),
      optional(capabilities.styles && capabilities.localStyles, () => this.readRangeTypes()),
    ]).then(([layers, groups, ranges, styleURL, rangeTypes]) => ({
      layers, groups, ranges, styleURL, rangeTypes,
    }));
  }
}
