/**
 * Apertura de un GeoPackage completo en memoria con sql.js y @ngageoint/geopackage.
 *
 * @module IDEE/datasource/geopackage/Database
 */
import sqljs from 'sql.js';
import {
  GeoPackageConnection, GeoPackage, setSqljsWasmLocateFile,
} from '@ngageoint/geopackage';
import { PackageDatabase } from '../contracts';
import { registerPackageProjections, resolveApiProjection } from './ProjectionRegistry';

/**
 * Lee las filas de gpkg_spatial_ref_sys de una base de datos sql.js.
 * @param {Object} db Base de datos sql.js.
 * @returns {Array<Object>} Filas (organization, organization_coordsys_id, definition);
 * vacío si la tabla no existe.
 */
const readSrsRows = (db) => {
  const exists = db.exec(
    'SELECT 1 FROM sqlite_master WHERE type = \'table\' AND name = \'gpkg_spatial_ref_sys\'',
  ).length > 0;
  let rows = [];
  if (exists) {
    const [result] = db.exec(
      'SELECT organization, organization_coordsys_id, definition FROM gpkg_spatial_ref_sys',
    );
    rows = result ? result.values.map(([organization, id, definition]) => ({
      organization, organization_coordsys_id: id, definition,
    })) : [];
  }
  return rows;
};

/**
 * Base de datos SQLite de un GeoPackage descargado por completo.
 */
class GeoPackageDatabase extends PackageDatabase {
  /**
   * @param {Object} [dependencies] Dependencias.
   * @param {function(): String} [dependencies.getWasmURL] Carpeta de sql-wasm.wasm.
   * @param {function(String): String|null} [dependencies.resolveProjection] Definición
   * proj4 de un código que @ngageoint/geopackage no conoce (por defecto, la de la API).
   */
  constructor({
    getWasmURL = () => IDEE.config.SQL_WASM_URL,
    resolveProjection = resolveApiProjection,
  } = {}) {
    super();
    this.resolveProjection_ = resolveProjection;
    this.locateFile_ = (file) => `${getWasmURL()}${file}`;
    setSqljsWasmLocateFile(this.locateFile_);
  }

  /**
   * Abre el paquete, con las proyecciones de la API que necesite y @ngageoint/geopackage
   * no conozca. Si la conexión falla, la base de datos se cierra.
   * @param {Uint8Array} bytes Contenido completo del paquete.
   * @returns {Promise<GeoPackage>} Paquete abierto.
   */
  async open(bytes) {
    const SQL = await sqljs({ locateFile: this.locateFile_ });
    const db = new SQL.Database(bytes);
    try {
      registerPackageProjections(readSrsRows(db), this.resolveProjection_);
      const connection = await GeoPackageConnection.connectWithDatabase(db);
      return new GeoPackage('', '', connection);
    } catch (error) {
      db.close();
      throw error;
    }
  }

  /**
   * Cierra el paquete abierto.
   * @param {GeoPackage} pack Paquete abierto.
   */
  close(pack) {
    pack?.close();
  }
}

export default GeoPackageDatabase;
