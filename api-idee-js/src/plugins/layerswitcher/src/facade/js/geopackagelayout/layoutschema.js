/**
 * Contrato de las tablas con las que un GeoPackage de visor describe la organización y
 * los estilos de sus capas, y detección a partir de sus metadatos estructurados
 * (IDEE.layer.GeoPackage#getMetadata), sin leer filas. Sin dependencias de la API.
 */

/**
 * Tabla que identifica un paquete de visor.
 * @const
 * @type {String}
 */
export const MARKER_TABLE = 'visor_Layers';

/**
 * Tablas del contrato. columns son las columnas imprescindibles y optional las que se
 * usan si existen.
 * - layers: capas vectoriales publicadas (nombre de la tabla, título, grupo y orden).
 * - groups: grupos de capas de la tabla de contenidos.
 * - ranges: códigos del atributo Layer de las entidades, con su título y estilo.
 * - metadata: URL del catálogo de estilos.
 * - rangeTypes: estilos incluidos en el propio paquete (modelo anterior), que se usan
 *   si el catálogo no está disponible.
 * @const
 * @type {Object<String, {name: String, columns: Array<String>, optional: Array<String>}>}
 */
export const LAYOUT_TABLES = Object.freeze({
  layers: Object.freeze({
    name: 'visor_Layers', columns: ['id', 'name'], optional: ['title', 'layergroup_id', 'order'],
  }),
  groups: Object.freeze({ name: 'visor_Layergroups', columns: ['id', 'title'], optional: ['order'] }),
  ranges: Object.freeze({
    name: 'visor_Ranges', columns: ['code', 'style'], optional: ['layer_id', 'title', 'order'],
  }),
  metadata: Object.freeze({ name: 'visor_Metadata', columns: ['styleURL'], optional: [] }),
  rangeTypes: Object.freeze({
    name: 'rangetypes', columns: ['code'], optional: ['pointstyle', 'linestyle', 'polygonstyle'],
  }),
});

/**
 * Códigos de los problemas del esquema.
 * @const
 * @type {Object<String, String>}
 */
export const PROBLEMS = Object.freeze({
  NOT_ATTRIBUTES: 'not_attributes',
  MISSING_COLUMNS: 'missing_columns',
});

/**
 * Resuelve las columnas del contrato sobre las declaradas. SQLite compara los nombres
 * de columna sin distinguir mayúsculas, y las filas llegan con el nombre declarado.
 * @param {Object} spec Tabla del contrato.
 * @param {Array<Object>} declared Columnas declaradas ({ name }).
 * @returns {{columns: Object<String, String>, missing: Array<String>}} Nombres reales por
 * columna del contrato (las opcionales que faltan no aparecen) y columnas
 * imprescindibles que faltan.
 */
const resolveColumns = (spec, declared) => {
  const byLowerName = new Map(declared.map(({ name }) => [String(name).toLowerCase(), name]));
  const columns = {};
  const missing = [];
  spec.columns.concat(spec.optional).forEach((column) => {
    const actual = byLowerName.get(column.toLowerCase());
    if (actual !== undefined) {
      columns[column] = actual;
    } else if (spec.columns.includes(column)) {
      missing.push(column);
    }
  });
  return { columns, missing };
};

/**
 * Comprueba una tabla del contrato. Una tabla que no existe no es un problema: solo
 * desactiva lo que depende de ella.
 * @param {Object} metadata Metadatos del paquete.
 * @param {Object} spec Tabla del contrato.
 * @returns {{columns: Object<String, String>|null, problem: Object|null}} Columnas reales
 * si la tabla es utilizable, o el problema encontrado.
 */
const checkTable = (metadata, spec) => {
  const attributeTables = metadata.attributeTables || [];
  const table = metadata.tables?.[spec.name];
  let result = { columns: null, problem: null };
  if (attributeTables.includes(spec.name)) {
    const { columns, missing } = resolveColumns(spec, table?.columns || []);
    result = missing.length === 0
      ? { columns, problem: null }
      : {
        columns: null,
        problem: { table: spec.name, code: PROBLEMS.MISSING_COLUMNS, columns: missing },
      };
  } else if (table) {
    result = {
      columns: null,
      problem: { table: spec.name, code: PROBLEMS.NOT_ATTRIBUTES, columns: [] },
    };
  }
  return result;
};

/**
 * Detecta si un paquete describe la organización de sus capas y qué partes son
 * utilizables. Un paquete sin visor_Layers no es un paquete de visor y no tiene
 * problemas.
 * - folders: carpetas por grupo (visor_Layers con layergroup_id y visor_Layergroups).
 * - styles: estilos por código (visor_Ranges y al menos una fuente de estilos).
 * - remoteStyles: catálogo de estilos indicado en visor_Metadata.
 * - localStyles: estilos incluidos en rangetypes.
 * @param {Object} metadata Metadatos estructurados del GeoPackage.
 * @returns {{
 *   isLayoutPackage: Boolean,
 *   problems: Array<{table: String, code: String, columns: Array<String>}>,
 *   capabilities: {layers: Boolean, folders: Boolean, styles: Boolean,
 *     remoteStyles: Boolean, localStyles: Boolean},
 *   columns: Object<String, Object<String, String>|null>
 * }} Resultado de la detección.
 */
export const detectLayoutSchema = (metadata) => {
  const safeMetadata = metadata || {};
  const isLayoutPackage = Object.prototype.hasOwnProperty
    .call(safeMetadata.tables || {}, MARKER_TABLE)
    || (safeMetadata.attributeTables || []).includes(MARKER_TABLE);
  const problems = [];
  const columns = {};
  Object.entries(LAYOUT_TABLES).forEach(([key, spec]) => {
    const checked = isLayoutPackage ? checkTable(safeMetadata, spec) : { columns: null };
    if (checked.problem) {
      problems.push(checked.problem);
    }
    columns[key] = checked.columns;
  });
  const layers = columns.layers !== null;
  const remoteStyles = layers && columns.metadata !== null;
  const rangeTypeColumns = columns.rangeTypes || {};
  const localStyles = layers && ['pointstyle', 'linestyle', 'polygonstyle']
    .some((column) => rangeTypeColumns[column] !== undefined);
  return {
    isLayoutPackage,
    problems,
    capabilities: {
      layers,
      folders: layers && columns.layers.layergroup_id !== undefined && columns.groups !== null,
      styles: layers && columns.ranges !== null && (remoteStyles || localStyles),
      remoteStyles,
      localStyles,
    },
    columns,
  };
};
