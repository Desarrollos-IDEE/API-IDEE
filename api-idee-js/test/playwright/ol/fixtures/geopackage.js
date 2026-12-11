import initSqlJs from 'sql.js';
import path from 'path';
import os from 'os';
import {
  readFileSync, writeFileSync, mkdtempSync, rmSync,
} from 'fs';

let gdal;

/**
 * Genera con GDAL (gdal3.js en Node) un GeoPackage real, con índice espacial RTree,
 * a partir de entidades GeoJSON. No se guarda ningún fichero en el repositorio.
 * @param {Array<Object>} features Entidades GeoJSON en EPSG:4326.
 * @param {Object} [options] Opciones.
 * @param {String} [options.layer='places'] Nombre de la tabla.
 * @param {Array<String>} [options.args=[]] Argumentos adicionales de ogr2ogr.
 * @returns {Promise<Buffer>} Bytes del GeoPackage.
 */
export const createGdalGeoPackage = async (features, { layer = 'places', args = [] } = {}) => {
  if (!gdal) {
    // eslint-disable-next-line global-require
    const initGdalJs = require('gdal3.js/node.js');
    gdal = initGdalJs({ useWorker: false });
  }
  const Gdal = await gdal;
  const directory = mkdtempSync(path.join(os.tmpdir(), 'idee-gpkg-'));
  try {
    const input = path.join(directory, `${layer}.geojson`);
    writeFileSync(input, JSON.stringify({ type: 'FeatureCollection', features }));
    const opened = await Gdal.open(input);
    const output = await Gdal.ogr2ogr(opened.datasets[0], ['-f', 'GPKG', '-nln', layer, ...args], layer);
    const bytes = await Gdal.getFileBytes(output);
    await Gdal.close(opened);
    return Buffer.from(bytes);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
};

/**
 * Cambia la tabla places a un sistema de referencia cuya definición en
 * gpkg_spatial_ref_sys es el propio código (p. ej. 'EPSG:25830'), como hacen algunos
 * generadores, con un punto en esas coordenadas.
 * @param {Object} db Base de datos sql.js con la tabla places.
 * @param {Number} srsId Código EPSG.
 * @param {Array<Number>} coordinates [x, y] en ese sistema.
 */
const useCodeSrs = (db, srsId, [x, y]) => {
  const geometry = Buffer.alloc(8 + 1 + 4 + 16);
  Buffer.from('47500001', 'hex').copy(geometry);
  geometry.writeInt32LE(srsId, 4);
  geometry.writeUInt8(1, 8);
  geometry.writeUInt32LE(1, 9);
  geometry.writeDoubleLE(x, 13);
  geometry.writeDoubleLE(y, 21);
  db.run('INSERT INTO gpkg_spatial_ref_sys VALUES (?, ?, \'EPSG\', ?, ?, NULL)', [`EPSG:${srsId}`, srsId, srsId, `EPSG:${srsId}`]);
  db.run('UPDATE gpkg_contents SET srs_id = ?, min_x = ?, min_y = ?, max_x = ?, max_y = ? WHERE table_name = \'places\'', [srsId, x, y, x, y]);
  db.run('UPDATE gpkg_geometry_columns SET srs_id = ? WHERE table_name = \'places\'', [srsId]);
  db.run('UPDATE places SET geom = ? WHERE id = 1', [geometry]);
};

/** Crea ficheros pequeños y deterministas sin depender de servicios externos. */
export const createGeoPackage = async (kind = 'mixed') => {
  const SQL = await initSqlJs({
    wasmBinary: readFileSync(require.resolve('sql.js/dist/sql-wasm.wasm')),
  });
  const db = new SQL.Database();
  db.run(`
    PRAGMA application_id = 1196444487;
    PRAGMA user_version = 10300;
    CREATE TABLE gpkg_spatial_ref_sys (
      srs_name TEXT NOT NULL, srs_id INTEGER PRIMARY KEY, organization TEXT NOT NULL,
      organization_coordsys_id INTEGER NOT NULL, definition TEXT NOT NULL, description TEXT
    );
    INSERT INTO gpkg_spatial_ref_sys VALUES ('Undefined Cartesian', -1, 'NONE', -1, 'undefined', '');
    INSERT INTO gpkg_spatial_ref_sys VALUES ('Undefined Geographic', 0, 'NONE', 0, 'undefined', '');
    INSERT INTO gpkg_spatial_ref_sys VALUES ('WGS 84', 4326, 'EPSG', 4326, 'EPSG:4326', '');
    INSERT INTO gpkg_spatial_ref_sys VALUES ('Web Mercator', 3857, 'EPSG', 3857, 'EPSG:3857', '');
    CREATE TABLE gpkg_contents (
      table_name TEXT PRIMARY KEY, data_type TEXT NOT NULL, identifier TEXT UNIQUE,
      description TEXT DEFAULT '', last_change DATETIME NOT NULL,
      min_x DOUBLE, min_y DOUBLE, max_x DOUBLE, max_y DOUBLE, srs_id INTEGER
    );
    CREATE TABLE gpkg_geometry_columns (
      table_name TEXT PRIMARY KEY, column_name TEXT NOT NULL, geometry_type_name TEXT NOT NULL,
      srs_id INTEGER NOT NULL, z TINYINT NOT NULL, m TINYINT NOT NULL
    );
    CREATE TABLE gpkg_tile_matrix_set (
      table_name TEXT PRIMARY KEY, srs_id INTEGER NOT NULL,
      min_x DOUBLE NOT NULL, min_y DOUBLE NOT NULL, max_x DOUBLE NOT NULL, max_y DOUBLE NOT NULL
    );
    CREATE TABLE gpkg_tile_matrix (
      table_name TEXT NOT NULL, zoom_level INTEGER NOT NULL,
      matrix_width INTEGER NOT NULL, matrix_height INTEGER NOT NULL,
      tile_width INTEGER NOT NULL, tile_height INTEGER NOT NULL,
      pixel_x_size DOUBLE NOT NULL, pixel_y_size DOUBLE NOT NULL,
      PRIMARY KEY (table_name, zoom_level)
    );
  `);
  const withPlaces = ['mixed', 'vector', 'curves', 'metadata', 'bbox', 'multivector', 'multibbox', 'srscode'];
  if (withPlaces.includes(kind)) {
    db.run(`
      CREATE TABLE places (id INTEGER PRIMARY KEY, geom BLOB, title TEXT);
      INSERT INTO gpkg_contents VALUES
        ('places', 'features', 'places', '', '2020-01-01T00:00:00.000Z', 0, 0, 0, 0, 4326);
      INSERT INTO gpkg_geometry_columns VALUES ('places', 'geom', 'POINT', 4326, 0, 0);
      INSERT INTO places VALUES
        (1, X'47500001E6100000010100000000000000000000000000000000000000', 'Origen');
    `);
  }
  if (['bbox', 'multibbox'].includes(kind)) {
    const createPoint = (x, y) => {
      const geometry = Buffer.alloc(8 + 1 + 4 + 16);
      Buffer.from('47500001E6100000', 'hex').copy(geometry);
      geometry.writeUInt8(1, 8);
      geometry.writeUInt32LE(1, 9);
      geometry.writeDoubleLE(x, 13);
      geometry.writeDoubleLE(y, 21);
      return geometry;
    };
    db.run(`UPDATE gpkg_contents
      SET min_x = -100, min_y = 0, max_x = 100, max_y = 0
      WHERE table_name = 'places'`);
    db.run('INSERT INTO places VALUES (2, ?, ?)', [createPoint(100, 0), 'Este']);
    db.run('INSERT INTO places VALUES (3, ?, ?)', [createPoint(-100, 0), 'Oeste']);
  }
  if (['multivector', 'multibbox'].includes(kind)) {
    const line = Buffer.alloc(8 + 1 + 4 + 4 + 2 * 16);
    Buffer.from('47500001E6100000', 'hex').copy(line);
    line.writeUInt8(1, 8);
    line.writeUInt32LE(2, 9);
    line.writeUInt32LE(2, 13);
    [[0, 0], [1, 1]].forEach(([x, y], index) => {
      line.writeDoubleLE(x, 17 + index * 16);
      line.writeDoubleLE(y, 25 + index * 16);
    });
    db.run(`
      CREATE TABLE routes (id INTEGER PRIMARY KEY, geom BLOB, title TEXT);
      INSERT INTO gpkg_contents VALUES
        ('routes', 'features', 'routes', '', '2020-01-01T00:00:00.000Z', 0, 0, 1, 1, 4326);
      INSERT INTO gpkg_geometry_columns VALUES ('routes', 'geom', 'LINESTRING', 4326, 0, 0);
    `);
    db.run('INSERT INTO routes VALUES (1, ?, ?)', [line, 'Ruta']);
  }
  if (['mixed', 'raster', 'curves', 'metadata'].includes(kind)) {
    db.run(`
      CREATE TABLE imagery (
        id INTEGER PRIMARY KEY, zoom_level INTEGER NOT NULL, tile_column INTEGER NOT NULL,
        tile_row INTEGER NOT NULL, tile_data BLOB NOT NULL,
        UNIQUE (zoom_level, tile_column, tile_row)
      );
      INSERT INTO gpkg_contents VALUES
        ('imagery', 'tiles', 'imagery', '', '2020-01-01T00:00:00.000Z',
        -20037508.342789244, -20037508.342789244, 20037508.342789244, 20037508.342789244, 3857);
      INSERT INTO gpkg_tile_matrix_set VALUES
        ('imagery', 3857, -20037508.342789244, -20037508.342789244,
        20037508.342789244, 20037508.342789244);
      INSERT INTO gpkg_tile_matrix VALUES
        ('imagery', 0, 1, 1, 1, 1, 40075016.68557849, 40075016.68557849);
    `);
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aV1kAAAAASUVORK5CYII=', 'base64');
    db.run('INSERT INTO imagery VALUES (1, 0, 0, 0, ?)', [png]);
  }
  if (kind === 'curves') {
    const header = Buffer.from('47500001E6100000', 'hex');
    const arc = Buffer.alloc(9 + 3 * 16);
    arc.writeUInt8(1, 0);
    arc.writeUInt32LE(8, 1);
    arc.writeUInt32LE(3, 5);
    [[1, 0], [0, 1], [-1, 0]].forEach(([x, y], index) => {
      arc.writeDoubleLE(x, 9 + index * 16);
      arc.writeDoubleLE(y, 17 + index * 16);
    });
    const compound = Buffer.from('010900000001000000', 'hex');
    db.run(`
      CREATE TABLE gpkg_extensions (
        table_name TEXT, column_name TEXT, extension_name TEXT,
        definition TEXT, scope TEXT
      );
      CREATE TABLE "curve labels" (feature_id INTEGER PRIMARY KEY, shape COMPOUNDCURVE, title TEXT);
      CREATE TABLE arcs (feature_id INTEGER PRIMARY KEY, shape CIRCULARSTRING, title TEXT);
    `);
    [['curve labels', 'COMPOUNDCURVE', Buffer.concat([header, compound, arc])],
      ['arcs', 'CIRCULARSTRING', Buffer.concat([header, arc])]].forEach(([table, type, geom]) => {
      db.run(`INSERT INTO gpkg_contents VALUES
        (?, 'features', ?, '', '2020-01-01T00:00:00.000Z', -1, 0, 1, 1, 4326)`, [table, table]);
      db.run('INSERT INTO gpkg_geometry_columns VALUES (?, ?, ?, 4326, 0, 0)', [table, 'shape', type]);
      db.run(
        'INSERT INTO gpkg_extensions VALUES (?, ?, ?, ?, ?)',
        [table, 'shape', `gpkg_geom_${type}`, 'http://www.geopackage.org/spec/#extension_geometry_types', 'read-write'],
      );
      const quoted = table.replace(/"/g, '""');
      db.run(`INSERT INTO "${quoted}" VALUES (7, ?, ?)`, [geom, 'Arco de prueba']);
    });
  }
  if (kind === 'metadata') {
    db.run(`
      CREATE TABLE details (id INTEGER PRIMARY KEY, value TEXT NOT NULL);
      INSERT INTO details VALUES (1, 'Información auxiliar');
      INSERT INTO gpkg_contents VALUES
        ('details', 'attributes', 'Details', 'Tabla auxiliar',
        '2020-01-02T00:00:00.000Z', NULL, NULL, NULL, NULL, NULL);
      CREATE TABLE gpkg_extensions (
        table_name TEXT, column_name TEXT, extension_name TEXT,
        definition TEXT, scope TEXT
      );
      INSERT INTO gpkg_extensions VALUES
        ('places', 'geom', 'example_geometry', 'https://example.test/geometry', 'read-write');
      CREATE TABLE gpkg_metadata (
        id INTEGER PRIMARY KEY, md_scope TEXT NOT NULL, md_standard_uri TEXT NOT NULL,
        mime_type TEXT NOT NULL, metadata TEXT NOT NULL
      );
      INSERT INTO gpkg_metadata VALUES
        (1, 'dataset', 'https://example.test/standard', 'application/json', '{"title":"Demo"}');
      CREATE TABLE gpkg_metadata_reference (
        reference_scope TEXT NOT NULL, table_name TEXT, column_name TEXT,
        row_id_value INTEGER, timestamp DATETIME NOT NULL,
        md_file_id INTEGER NOT NULL, md_parent_id INTEGER
      );
      INSERT INTO gpkg_metadata_reference VALUES
        ('table', 'places', NULL, NULL, '2020-01-03T00:00:00.000Z', 1, NULL);
    `);
  }
  if (kind === 'srscode') {
    useCodeSrs(db, 25830, [440000, 4474000]);
  }
  const bytes = Buffer.from(db.export());
  db.close();
  return bytes;
};

/** Usa el bundle de verificación, si se indica, sin modificar dist. */
export const prepareGeoPackagePage = async (page, { engine = 'ol' } = {}) => {
  if (process.env.API_IDEE_TEST_BUILD) {
    await page.route(`**/dist/js/apiidee.${engine}.min.js`, (route) => route.fulfill({
      path: path.join(process.env.API_IDEE_TEST_BUILD, `js/apiidee.${engine}.min.js`),
      contentType: 'application/javascript',
    }));
  }
  await page.route('**/sql-wasm.wasm', (route) => route.fulfill({
    path: require.resolve('sql.js/dist/sql-wasm.wasm'),
    contentType: 'application/wasm',
  }));
  await page.route('**/fixtures/geopackage/*.gpkg', async (route) => {
    const kind = path.basename(new URL(route.request().url()).pathname, '.gpkg');
    await route.fulfill({ body: await createGeoPackage(kind), contentType: 'application/geopackage+sqlite3' });
  });
  await page.goto(`/test/playwright/${engine}/basic-${engine}.html`);
  if (engine === 'cesium') {
    await page.evaluate(() => {
      IDEE.config.baseLayer = [];
      IDEE.config.terrain.default = [];
    });
  }
};
