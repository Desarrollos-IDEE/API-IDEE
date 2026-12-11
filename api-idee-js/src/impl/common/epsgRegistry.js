import { getValue } from 'IDEE/i18n/language';
import Exception from 'IDEE/exception/exception';
import { parseCRSWKTtoJSON } from 'IDEE/util/Utils';

/**
 * Esta función refactoriza las unidades de una proyección devuelta
 * por la API EPSG.io en formato WKT2 para que sea compatible
 * con las unidades proj4 de las implementaciones.
 * @param {String} units Unidades de la proyección en formato WKT2.
 * @return {String} Unidades refactorizadas.
 * @function
 * @public
 */
export const refactorUnits = (units) => {
  switch (units) {
    case 'metre':
    case 'meters':
      return 'm';
    case 'd':
    case 'degree':
    case 'deg':
      return 'degrees';
    case 'foot':
      return 'ft';
    default:
      return units;
  }
};

/**
 * Esta función normaliza un código EPSG añadiéndole el prefijo "EPSG:".
 * @param {String} projection Código con o sin prefijo.
 * @returns {String} Código con el prefijo "EPSG:".
 * @function
 * @public
 */
export const normalizeEPSGCode = (projection) => {
  return projection.startsWith('EPSG:') ? projection : `EPSG:${projection}`;
};

/**
 * Esta función extrae el código de una proyección
 * @param {String} projection Proyección de la que extraer el código
 * @returns {String} Código de la proyección
 * @function
 * @public
 */
export const getCode = (projection) => {
  return projection.split(':')[1];
};

/**
 * Esta función obtiene la definición de una proyección EPSG
 * @param {String} code Código de la proyección EPSG
 * @returns {Promise<String>} Definición de la proyección EPSG
 * @function
 * @public
 */
export const getDefProjection = async (code) => {
  const response = await fetch(`https://epsg.io/${code}.proj4`);
  if (!response.ok) {
    Exception(`${getValue('exception').no_valid_projection}: ${code}`);
  }
  return response.text();
};

/**
 * Esta función descarga de EPSG.io la definición proj4 y la descripción WKT2 de una
 * proyección y construye su entrada del catálogo de proyecciones de la API.
 * @param {String} projection Código de la proyección, con o sin el prefijo "EPSG:".
 * @returns {Promise<Object>} Entrada del catálogo: def, extent, codes, units, datum,
 * proj y coordRefSys. Se rechaza si la proyección no existe.
 * @function
 * @public
 */
export const fetchEPSGProjection = async (projection) => {
  const code = getCode(normalizeEPSGCode(projection));
  const defProjectionRaw = await getDefProjection(code);
  const defProjection = defProjectionRaw.replace(/\+nadgrids=[^\s]+/, '').trim();
  const url = `https://epsg.io/${code}.wkt2`;

  const response = await fetch(url);
  if (!response.ok) {
    Exception(`${getValue('exception').no_valid_projection}: ${code}`);
  }

  const wktResponse = await response.text();
  const jsonResponse = parseCRSWKTtoJSON(wktResponse).PROJCRS;
  return {
    def: defProjection,
    extent: jsonResponse.USAGE.BBOX,
    codes: [`${Object.keys(jsonResponse.ID)[0]}:${jsonResponse.ID[Object.keys(jsonResponse.ID)[0]]}`],
    units: refactorUnits(Object.keys(jsonResponse.AXIS[0].LENGTHUNIT)[0]),
    datum: jsonResponse.BASEGEOGCRS.name,
    proj: jsonResponse.name,
    coordRefSys: `http://www.opengis.net/def/crs/EPSG/0/${code}`,
  };
};
