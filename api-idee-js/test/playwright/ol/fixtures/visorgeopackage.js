import initSqlJs from 'sql.js';
import { readFileSync } from 'fs';

/** PNG de 1 × 1 píxel para la tabla images. */
export const PNG_1PX = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aV1kAAAAASUVORK5CYII=', 'base64');

/** HTML que intenta ejecutar código. */
export const MALICIOUS_HTML = [
  '<script>window.xssProbe = "script";</script>',
  '<img src="x" onerror="window.xssProbe = \'onerror\'">',
  '<a id="xss-js" href="javascript:window.xssProbe=\'href\'">js</a>',
  '<svg onload="window.xssProbe=\'svg\'"></svg>',
].join('');

/** URL del catálogo de estilos de los paquetes de prueba (se sirve con page.route). */
export const STYLE_CATALOG_URL = 'https://styles.visor.test/estilos.json';

/**
 * Catálogo de estilos de prueba: relleno rgba con trazo discontinuo, trama hatch y
 * variantes de polígono y punto.
 * @returns {Array<Object>} Entradas del catálogo.
 */
export const createStyleCatalog = () => [
  {
    name: 'S_residencial_polygons',
    stroke: { color: 'rgb(64,64,64)', width: 2, lineDash: [4, 2] },
    fill: { color: 'rgba(220,78,67,0.3)' },
  },
  {
    name: 'S_industrial_polygons',
    fill: {
      pattern: 'hatch', color: 'rgb(175,12,12)', angle: 45, size: 1,
    },
  },
  { name: 'S_ordenanza_polygons', fill: { color: 'rgb(118,146,60)' } },
  { name: 'S_ordenanza_points', image: { name: 'circle', radius: 6, color: 'rgb(214,94,0)' } },
];

/**
 * Normativa con índice (#articleN) y artículos con H6 ID="articleN".
 * @param {String} title Título.
 * @param {String} extra HTML añadido al final.
 * @returns {String} HTML.
 */
const createNormativeHtml = (title, extra) => `<html><body>
<ul class="index"><li><A HREF="#article1">Artículo 1</A></li></ul>
<H1>${title}</H1>
<div class="articulo"><H6 ID="article1">ARTÍCULO 1</H6><p>Texto 1.</p></div>
<div class="articulo"><H6 ID="article2">ARTÍCULO 2</H6><p>Texto 2.</p><div><img>plano.png</img></div></div>
<div class="apartado"><H6 ID="article3">ARTÍCULO 3</H6><p>Texto 3.</p></div>
<div class="articulo"><H6 ID="article4">ARTÍCULO 4</H6><p>Sin geometrías.</p></div>
${extra}
</body></html>`;

/**
 * Vinculaciones [article_id, layer_id, geometry_id]: el artículo 1 tiene dos geometrías,
 * la geometría (1,10) tiene dos artículos y el geometry_id 10 se repite en la capa 2.
 */
const DEFAULT_LINKS = [[1, 1, 10], [1, 1, 11], [2, 1, 10], [3, 2, 10]];

/**
 * Tablas vectoriales [id, x, y, código Layer]: zonas (layer_id 1), ordenanzas (2) y
 * auxiliar (no publicada). ORD_X está registrado en la capa 2 y aparece también en la 1;
 * ORD_SIN no tiene rango.
 */
const FEATURE_TABLES = {
  zonas: [[10, -3.70, 40.40, 'ZON_RES'], [11, -3.69, 40.41, 'ZON_IND'], [12, -3.68, 40.42, 'ORD_X']],
  ordenanzas: [[10, -3.60, 40.30, 'ORD_X'], [20, -3.61, 40.31, 'ORD_SIN']],
  auxiliar: [[10, -3.50, 40.20, 'A_10']],
};

/**
 * Punto en el formato de geometría de GeoPackage (cabecera GP, EPSG:4326, WKB LE).
 * @param {Number} x Longitud.
 * @param {Number} y Latitud.
 * @returns {Buffer} Geometría.
 */
const encodePoint = (x, y) => {
  const geometry = Buffer.alloc(29);
  Buffer.from('47500001E6100000', 'hex').copy(geometry);
  geometry.writeUInt8(1, 8);
  geometry.writeUInt32LE(1, 9);
  geometry.writeDoubleLE(x, 13);
  geometry.writeDoubleLE(y, 21);
  return geometry;
};

const quote = (name) => `"${name.replace(/"/g, '""')}"`;

/**
 * Crea un GeoPackage de visor con el esquema publicado: tablas vectoriales con
 * "id" INT NOT NULL sin clave primaria y tablas de atributos visor_*, images y rangetypes.
 * @param {Object} [options] Opciones.
 * @param {String} [options.title='Normativa A'] Título de la normativa.
 * @param {String} [options.html] HTML completo de visor_Normative.
 * @param {String} [options.extraHtml=''] HTML añadido a la normativa por defecto.
 * @param {Array<Array<Number>>} [options.links] Vinculaciones.
 * @param {String|null} [options.styleURL=STYLE_CATALOG_URL] Catálogo de estilos.
 * @returns {Promise<Buffer>} Bytes del GeoPackage.
 */
export const createVisorGeoPackage = async ({
  title = 'Normativa A', html, extraHtml = '', links = DEFAULT_LINKS, styleURL = STYLE_CATALOG_URL,
} = {}) => {
  const SQL = await initSqlJs({ wasmBinary: readFileSync(require.resolve('sql.js/dist/sql-wasm.wasm')) });
  const db = new SQL.Database();
  db.run(`
    PRAGMA application_id = 1196444487;
    PRAGMA user_version = 10300;
    CREATE TABLE gpkg_spatial_ref_sys (srs_name TEXT NOT NULL, srs_id INTEGER PRIMARY KEY,
      organization TEXT NOT NULL, organization_coordsys_id INTEGER NOT NULL,
      definition TEXT NOT NULL, description TEXT);
    INSERT INTO gpkg_spatial_ref_sys VALUES ('Undefined Cartesian', -1, 'NONE', -1, 'undefined', '');
    INSERT INTO gpkg_spatial_ref_sys VALUES ('Undefined Geographic', 0, 'NONE', 0, 'undefined', '');
    INSERT INTO gpkg_spatial_ref_sys VALUES ('WGS 84', 4326, 'EPSG', 4326, 'EPSG:4326', '');
    CREATE TABLE gpkg_contents (table_name TEXT PRIMARY KEY, data_type TEXT NOT NULL,
      identifier TEXT UNIQUE, description TEXT DEFAULT '', last_change DATETIME NOT NULL,
      min_x DOUBLE, min_y DOUBLE, max_x DOUBLE, max_y DOUBLE, srs_id INTEGER);
    CREATE TABLE gpkg_geometry_columns (table_name TEXT PRIMARY KEY, column_name TEXT NOT NULL,
      geometry_type_name TEXT NOT NULL, srs_id INTEGER NOT NULL, z TINYINT NOT NULL, m TINYINT NOT NULL);
  `);
  Object.entries(FEATURE_TABLES).forEach(([table, rows]) => {
    db.run(`CREATE TABLE ${quote(table)} ("id" INT NOT NULL, "geometry" GEOMETRY, "Layer" TEXT)`);
    db.run('INSERT INTO gpkg_contents VALUES (?, \'features\', ?, \'\', \'2026-01-01\', -4, 40, -3, 41, 4326)', [table, table]);
    db.run('INSERT INTO gpkg_geometry_columns VALUES (?, \'geometry\', \'GEOMETRY\', 4326, 0, 0)', [table]);
    rows.forEach(([id, x, y, code]) => db.run(`INSERT INTO ${quote(table)} VALUES (?, ?, ?)`, [id, encodePoint(x, y), code]));
  });
  const styles = Object.fromEntries(createStyleCatalog().map((entry) => [entry.name, JSON.stringify(entry)]));
  const tables = {
    visor_Layers: [['id INT', 'name TEXT', 'title TEXT', 'layergroup_id INT', 'order INT'],
      [1, 'zonas', 'Zonas', 1, 1], [2, 'ordenanzas', 'Ordenanzas', 2, 0]],
    visor_Layergroups: [['id INT', 'name TEXT', 'title TEXT', 'order INT'], [1, 'ordenacion', 'Ordenación', 0], [2, 'detalle', 'Detalle', 1]],
    visor_Normative: [['id INT', 'fullContent TEXT'], [1, html === undefined ? createNormativeHtml(title, extraHtml) : html]],
    visor_Vinculaciones: [['id INT', 'article_id INTEGER', 'layer_id INTEGER', 'geometry_id INTEGER'],
      ...links.map(([article, layer, geometry]) => [article, article, layer, geometry])],
    images: [['name TEXT', 'image BLOB'], ['plano.png', PNG_1PX]],
    visor_Ranges: [['id INT', 'code TEXT', 'layer_id INT', 'title TEXT', 'style TEXT', 'order INT'],
      [1, 'ZON_RES', 1, 'Residencial', 'S_residencial', 0], [2, 'ZON_IND', 1, 'Industrial', 'S_industrial', 1],
      [3, 'ORD_X', 2, 'Ordenanza X', 'S_ordenanza', 2]],
    visor_Metadata: [['id INT', 'styleURL TEXT'], [1, styleURL]],
    rangetypes: [['id INT', 'code TEXT', 'pointstyle TEXT', 'polygonstyle TEXT'],
      [1, 'ZON_RES', null, styles.S_residencial_polygons], [2, 'ZON_IND', null, styles.S_industrial_polygons],
      [3, 'ORD_X', styles.S_ordenanza_points, styles.S_ordenanza_polygons]],
  };
  Object.entries(tables).forEach(([table, [columns, ...rows]]) => {
    const definitions = columns.map((column) => {
      const [name, type] = column.split(' ');
      return `${quote(name)} ${type}`;
    });
    db.run(`CREATE TABLE ${quote(table)} (${definitions.join(', ')})`);
    db.run('INSERT INTO gpkg_contents VALUES (?, \'attributes\', ?, \'\', \'2026-01-01\', NULL, NULL, NULL, NULL, NULL)', [table, table]);
    rows.forEach((row) => db.run(`INSERT INTO ${quote(table)} VALUES (${columns.map(() => '?').join(', ')})`, row));
  });
  const bytes = Buffer.from(db.export());
  db.close();
  return bytes;
};

/**
 * Paquetes de prueba por nombre de fichero (fixtures/visor/<nombre>.gpkg).
 * @const
 * @type {Object<String, Object>}
 */
export const VISOR_KINDS = {
  valid: {},
  second: { title: 'Normativa B', links: [[4, 1, 12]] },
  malicious: { extraHtml: MALICIOUS_HTML },
};
