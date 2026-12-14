/**
 * Lectura de las filas de las tablas de atributos (data_type 'attributes') de un
 * GeoPackage, común a la descarga completa y a la lectura por rangos.
 *
 * @module IDEE/datasource/geopackage/AttributeReader
 */
import Exception from '../../exception/exception';
import { getValue } from '../../i18n/language';

/**
 * Escribe un identificador SQLite entre comillas dobles, duplicando las internas.
 * @param {String} name Identificador.
 * @returns {String} Identificador entrecomillado.
 */
export const quoteIdentifier = (name) => `"${String(name).replace(/"/g, '""')}"`;

/**
 * Comprueba que la tabla esté registrada como tabla de atributos en gpkg_contents.
 * Las tablas vectoriales, de teselas o inexistentes no se leen con este mecanismo.
 * @param {Object} metadata Metadatos estructurados del paquete.
 * @param {String} tableName Nombre de la tabla.
 * @throws {String} Mensaje i18n geopackage_attribute_table con el nombre de la tabla.
 */
export const assertAttributeTable = (metadata, tableName) => {
  const tables = metadata?.attributeTables || [];
  if (!tables.includes(tableName)) {
    Exception(`${getValue('exception').geopackage_attribute_table} (${tableName})`);
  }
};

/**
 * Lee todas las filas de una tabla de atributos de un paquete abierto en memoria.
 * Los BLOB se devuelven como Uint8Array. Si el paquete ya se ha cerrado, lanza el
 * mensaje i18n geopackage_not_ready.
 * @param {Object|null} pack GeoPackage abierto con su conexión.
 * @param {String} tableName Nombre de la tabla.
 * @returns {Array<Object>} Filas por nombre de columna.
 */
export const readAttributeRows = (pack, tableName) => {
  let rows;
  if (pack) {
    rows = pack.connection.all(`SELECT * FROM ${quoteIdentifier(tableName)}`);
  } else {
    Exception(getValue('exception').geopackage_not_ready);
  }
  return rows;
};
