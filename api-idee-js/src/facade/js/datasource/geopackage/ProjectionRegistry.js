/**
 * Registro, en el proj4 que usa @ngageoint/geopackage, de los sistemas de referencia de
 * un paquete que esa biblioteca no conoce y la API sí.
 *
 * @ngageoint/geopackage incluye su propia copia de proj4, que solo conoce EPSG:4326,
 * EPSG:3857 y las definiciones WKT o proj4 de gpkg_spatial_ref_sys. Algunos ficheros
 * guardan como definición el propio código (p. ej. 'EPSG:25830'); al crear la tabla
 * vectorial, o al transformar la extensión por rangos, esa copia lanza el código como
 * error. Aquí se le dan las definiciones de las proyecciones registradas en la API.
 *
 * @module IDEE/datasource/geopackage/ProjectionRegistry
 */
import { Projection } from '@ngageoint/geopackage';

/** Códigos que @ngageoint/geopackage resuelve sin definición. */
const BUILT_IN_CODES = ['EPSG:4326', 'EPSG:3857'];

/**
 * Indica si una definición es un código o URN en lugar de WKT o una cadena proj4.
 * @param {*} definition Definición de gpkg_spatial_ref_sys.
 * @returns {Boolean} Verdadero si es un código.
 */
const isCodeDefinition = (definition) => typeof definition === 'string'
  && definition.trim() !== '' && definition.trim() !== 'undefined'
  && !definition.includes('[') && !definition.trim().startsWith('+');

/**
 * Definición proj4 de un código en el registro de proyecciones de la API (el de la
 * implementación cargada, OpenLayers o Cesium).
 * @param {String} code Código, p. ej. 'EPSG:25830'.
 * @returns {String|null} Definición o null si la API no la conoce.
 */
export const resolveApiProjection = (code) => {
  const impl = typeof IDEE === 'undefined' ? undefined : IDEE.impl;
  const registry = impl?.ol?.js?.projections || impl?.cesium?.js?.projections;
  const projections = typeof registry?.getSupportedProjs === 'function'
    ? registry.getSupportedProjs() : [];
  const match = projections.find(({ codes }) => Array.isArray(codes) && codes.includes(code));
  return match && typeof match.def === 'string' ? match.def : null;
};

/**
 * Registra las proyecciones de un paquete que @ngageoint/geopackage no conoce: con su
 * código (ORGANIZACIÓN:ID, el que se usa al transformar extensiones) y, si la definición
 * es otro código o URN, también con ese nombre. Las que la API tampoco conoce se dejan
 * como están.
 * @param {Array<Object>} srsRows Filas de gpkg_spatial_ref_sys (organization,
 * organization_coordsys_id, definition).
 * @param {function(String): String|null} resolveDefinition Definición proj4 por código.
 * @param {Object} [projection] API de proyecciones de @ngageoint (hasProjection,
 * loadProjection); sustituible en pruebas.
 * @returns {Array<String>} Nombres registrados.
 */
export const registerPackageProjections = (srsRows, resolveDefinition, projection = Projection) => {
  const registered = [];
  (srsRows || []).forEach(({ organization, organization_coordsys_id: id, definition }) => {
    const org = String(organization || '').trim().toUpperCase();
    const code = `${org}:${id}`;
    if (org !== '' && org !== 'NONE' && !BUILT_IN_CODES.includes(code)) {
      const names = [code];
      if (isCodeDefinition(definition) && definition.trim() !== code) {
        names.push(definition.trim());
      }
      const missing = names.filter((name) => !projection.hasProjection(name));
      const proj4Definition = missing.length > 0 ? resolveDefinition(code) : null;
      if (proj4Definition) {
        missing.forEach((name) => {
          projection.loadProjection(name, proj4Definition);
          registered.push(name);
        });
      }
    }
  });
  return registered;
};
