/**
 * Lectura y normalización de las filas de las tablas visor_* de un paquete. El acceso a
 * los datos se inyecta (IDEE.layer.GeoPackage#getAttributeRows), así que el módulo no
 * depende de la API.
 */
import { toInteger } from '../linking/identifiers';
import { VISOR_TABLES } from './visorschema';

/**
 * Firmas de los formatos de imagen admitidos.
 * @const
 * @type {Array<{mimeType: String, bytes: Array<Number>}>}
 */
const IMAGE_SIGNATURES = [
  { mimeType: 'image/jpeg', bytes: [0xFF, 0xD8, 0xFF] },
  { mimeType: 'image/png', bytes: [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A] },
  { mimeType: 'image/gif', bytes: [0x47, 0x49, 0x46, 0x38] },
];

/**
 * Tipo de imagen según los primeros bytes; el nombre del fichero no se usa.
 * @param {Uint8Array} bytes Contenido.
 * @returns {String|null} Tipo MIME o null si no es JPEG, PNG ni GIF.
 */
export const detectImageType = (bytes) => {
  let mimeType = null;
  if (bytes instanceof Uint8Array) {
    const match = IMAGE_SIGNATURES.find((signature) => signature.bytes
      .every((byte, index) => bytes[index] === byte));
    mimeType = match ? match.mimeType : null;
  }
  return mimeType;
};

/**
 * Texto de una celda TEXT o BLOB (UTF-8).
 * @param {*} value Valor de la celda.
 * @returns {String|null} Texto o null.
 */
const decodeText = (value) => {
  let text = null;
  if (typeof value === 'string') {
    text = value;
  } else if (value instanceof Uint8Array) {
    text = new TextDecoder('utf-8').decode(value);
  }
  return text;
};

/**
 * Nombre no vacío.
 * @param {*} value Valor de la celda.
 * @returns {String|null} Nombre o null.
 */
const toName = (value) => (typeof value === 'string' && value.trim() !== '' ? value : null);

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
 * Lector de las tablas visor_* de un paquete ya detectado.
 */
export default class VisorTablesReader {
  /**
   * @param {function(String): Promise<Array<Object>>} readRows Lectura de las filas de
   * una tabla de atributos.
   * @param {Object} schema Resultado de detectVisorSchema.
   */
  constructor(readRows, schema) {
    this.readRows_ = readRows;
    this.schema_ = schema;
  }

  /**
   * Lee las filas de una tabla del contrato.
   * @private
   * @param {String} key Clave de VISOR_TABLES.
   * @returns {Promise<Array<Object>>} Filas.
   */
  rows_(key) {
    return Promise.resolve().then(() => this.readRows_(VISOR_TABLES[key].name));
  }

  /**
   * Normativa: la primera fila con contenido de visor_Normative.
   * @returns {Promise<String|null>} HTML o null si no hay contenido.
   */
  readNormative() {
    const { fullContent } = this.schema_.columns.normative;
    return this.rows_('normative').then((rows) => rows
      .map((row) => decodeText(row[fullContent]))
      .find((html) => html !== null && html.trim() !== '') || null);
  }

  /**
   * Capas publicadas.
   * @returns {Promise<{rows: Array<{id: Number, name: String}>, invalid: Number}>} Capas
   * válidas y número de filas descartadas.
   */
  readLayers() {
    const columns = this.schema_.columns.layers;
    return this.rows_('layers').then((rows) => {
      const valid = rows
        .map((row) => ({ id: toInteger(row[columns.id]), name: toName(row[columns.name]) }))
        .filter(({ id, name }) => id !== null && name !== null);
      return { rows: valid, invalid: rows.length - valid.length };
    });
  }

  /**
   * Vinculaciones.
   * @returns {Promise<{rows: Array<Object>, invalid: Number}>} Vinculaciones válidas
   * ({ articleId, layerId, geometryId }) y número de filas descartadas.
   */
  readLinks() {
    const columns = this.schema_.columns.links;
    return this.rows_('links').then((rows) => {
      const valid = rows.map((row) => ({
        articleId: toInteger(row[columns.article_id]),
        layerId: toInteger(row[columns.layer_id]),
        geometryId: toInteger(row[columns.geometry_id]),
      })).filter(({ articleId, layerId, geometryId }) => articleId !== null
        && layerId !== null && geometryId !== null);
      return { rows: valid, invalid: rows.length - valid.length };
    });
  }

  /**
   * Imágenes JPEG, PNG o GIF por nombre.
   * @returns {Promise<{entries: Map<String, {bytes: Uint8Array, mimeType: String}>,
   * invalid: Number}>} Imágenes válidas y número de filas descartadas.
   */
  readImages() {
    const columns = this.schema_.columns.images;
    return this.rows_('images').then((rows) => {
      const entries = new Map();
      rows.forEach((row) => {
        const name = toName(row[columns.name]);
        const bytes = row[columns.image];
        const mimeType = detectImageType(bytes);
        if (name !== null && mimeType !== null && !entries.has(name)) {
          entries.set(name, { bytes, mimeType });
        }
      });
      return { entries, invalid: rows.length - entries.size };
    });
  }

  /**
   * Lee las partes utilizables según la detección. Cada parte informa de su error sin
   * impedir la lectura de las demás.
   * @returns {Promise<Object<String, {value: *, error: *}|null>>} normative, layers,
   * links e images; null en las partes que el paquete no permite leer.
   */
  read() {
    const { capabilities } = this.schema_;
    const optional = (enabled, read) => (enabled ? settle(read()) : Promise.resolve(null));
    return Promise.all([
      optional(capabilities.normative, () => this.readNormative()),
      optional(capabilities.links, () => this.readLayers()),
      optional(capabilities.links, () => this.readLinks()),
      optional(capabilities.images, () => this.readImages()),
    ]).then(([normative, layers, links, images]) => ({
      normative, layers, links, images,
    }));
  }
}
