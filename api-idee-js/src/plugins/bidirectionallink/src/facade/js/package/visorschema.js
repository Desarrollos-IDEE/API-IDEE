/**
 * Contrato de las tablas de publicación de visor (visor_*) de un GeoPackage y detección
 * a partir de sus metadatos estructurados (IDEE.layer.GeoPackage#getMetadata), sin leer
 * filas. Sin dependencias de la API.
 */

/**
 * Tabla que identifica un paquete con tablas de visor.
 * @const
 * @type {String}
 */
export const MARKER_TABLE = 'visor_Layers';

/**
 * Tablas del contrato y columnas que se usan de cada una.
 * - layers: capas vectoriales publicadas (id → nombre de la tabla vectorial).
 * - normative: normativa completa en HTML.
 * - links: vinculaciones artículo ↔ (capa, geometría). La columna id no se usa.
 * - images: imágenes referenciadas en el HTML (opcional).
 * @const
 * @type {Object<String, {name: String, columns: Array<String>, required: Boolean}>}
 */
export const VISOR_TABLES = Object.freeze({
  layers: Object.freeze({ name: 'visor_Layers', columns: ['id', 'name'], required: true }),
  normative: Object.freeze({ name: 'visor_Normative', columns: ['fullContent'], required: true }),
  links: Object.freeze({
    name: 'visor_Vinculaciones',
    columns: ['article_id', 'layer_id', 'geometry_id'],
    required: true,
  }),
  images: Object.freeze({ name: 'images', columns: ['name', 'image'], required: false }),
});

/**
 * Códigos de los problemas del esquema.
 * @const
 * @type {Object<String, String>}
 */
export const PROBLEMS = Object.freeze({
  MISSING_TABLE: 'missing_table',
  NOT_ATTRIBUTES: 'not_attributes',
  MISSING_COLUMNS: 'missing_columns',
});

/**
 * Resuelve las columnas esperadas sobre las declaradas. SQLite compara los nombres de
 * columna sin distinguir mayúsculas, y las filas llegan con el nombre declarado.
 * @param {Array<String>} expected Columnas del contrato.
 * @param {Array<Object>} declared Columnas declaradas ({ name }).
 * @returns {{columns: Object<String, String>, missing: Array<String>}} Nombres reales por
 * columna del contrato y columnas que faltan.
 */
const resolveColumns = (expected, declared) => {
  const byLowerName = new Map(declared.map(({ name }) => [String(name).toLowerCase(), name]));
  const columns = {};
  const missing = [];
  expected.forEach((column) => {
    const actual = byLowerName.get(column.toLowerCase());
    if (actual === undefined) {
      missing.push(column);
    } else {
      columns[column] = actual;
    }
  });
  return { columns, missing };
};

/**
 * Comprueba una tabla del contrato.
 * @param {Object} metadata Metadatos del paquete.
 * @param {Object} spec Tabla del contrato.
 * @returns {{columns: Object<String, String>|null, problem: Object|null}} Columnas reales
 * si la tabla es válida, o el problema encontrado.
 */
const checkTable = (metadata, spec) => {
  const attributeTables = metadata.attributeTables || [];
  const table = metadata.tables?.[spec.name];
  let result;
  if (attributeTables.includes(spec.name)) {
    const { columns, missing } = resolveColumns(spec.columns, table?.columns || []);
    result = missing.length === 0
      ? { columns, problem: null }
      : {
        columns: null,
        problem: {
          table: spec.name,
          code: PROBLEMS.MISSING_COLUMNS,
          columns: missing,
          required: spec.required,
        },
      };
  } else {
    result = {
      columns: null,
      problem: {
        table: spec.name,
        code: table ? PROBLEMS.NOT_ATTRIBUTES : PROBLEMS.MISSING_TABLE,
        columns: [],
        required: spec.required,
      },
    };
  }
  return result;
};

/**
 * Detecta si un paquete publica tablas de visor y qué partes son utilizables.
 * Un paquete sin visor_Layers en gpkg_contents no es un paquete de visor y no tiene
 * problemas. La tabla opcional images solo informa de un problema si existe con otro
 * esquema.
 * @param {Object} metadata Metadatos estructurados del GeoPackage.
 * @returns {{
 *   isVisorPackage: Boolean,
 *   problems: Array<{table: String, code: String, columns: Array<String>, required: Boolean}>,
 *   capabilities: {normative: Boolean, links: Boolean, images: Boolean},
 *   columns: Object<String, Object<String, String>>
 * }} Resultado de la detección.
 */
export const detectVisorSchema = (metadata) => {
  const safeMetadata = metadata || {};
  const isVisorPackage = Object.prototype.hasOwnProperty
    .call(safeMetadata.tables || {}, MARKER_TABLE)
    || (safeMetadata.attributeTables || []).includes(MARKER_TABLE);
  const problems = [];
  const columns = {};
  if (isVisorPackage) {
    Object.entries(VISOR_TABLES).forEach(([key, spec]) => {
      const checked = checkTable(safeMetadata, spec);
      const optionalAbsent = !spec.required
        && checked.problem?.code === PROBLEMS.MISSING_TABLE;
      if (checked.problem && !optionalAbsent) {
        problems.push(checked.problem);
      }
      columns[key] = checked.columns;
    });
  }
  return {
    isVisorPackage,
    problems,
    capabilities: {
      normative: isVisorPackage && columns.normative !== null,
      links: isVisorPackage && columns.layers !== null && columns.links !== null,
      images: isVisorPackage && columns.images !== null,
    },
    columns,
  };
};
