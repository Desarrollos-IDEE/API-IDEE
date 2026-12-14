/**
 * Normalización de los identificadores de las tablas visor_* y clave compuesta de las
 * entidades vinculadas. Sin dependencias de la API.
 */

/**
 * Convierte un valor en entero seguro. Admite números enteros y cadenas de dígitos,
 * que es como pueden llegar las columnas INT de SQLite según el lector.
 * @param {*} value Valor de la columna.
 * @returns {Number|null} Entero o null si el valor no es un entero válido.
 */
export const toInteger = (value) => {
  let result = null;
  if (typeof value === 'number' && Number.isSafeInteger(value)) {
    result = value;
  } else if (typeof value === 'string' && /^-?\d+$/.test(value.trim())) {
    const parsed = Number(value.trim());
    result = Number.isSafeInteger(parsed) ? parsed : null;
  }
  return result;
};

/**
 * Clave de una entidad vinculada. El identificador de geometría solo es único dentro
 * de su capa, así que la identidad es siempre el par (capa, geometría).
 * @param {Number} layerId Identificador de visor_Layers.
 * @param {Number} geometryId Valor de la columna id de la tabla vectorial.
 * @returns {String} Clave compuesta.
 */
export const geometryKey = (layerId, geometryId) => `${layerId}:${geometryId}`;
