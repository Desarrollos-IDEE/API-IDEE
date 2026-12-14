/**
 * Normalización de los valores de las celdas de las tablas de organización de un
 * GeoPackage de visor. Sin dependencias de la API.
 */

/**
 * Convierte un valor en entero seguro. Admite números enteros y cadenas de dígitos,
 * que es como pueden llegar las columnas INT de SQLite según el lector.
 * @param {*} value Valor de la celda.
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
 * Texto de una celda TEXT o BLOB (UTF-8), sin espacios en los extremos.
 * @param {*} value Valor de la celda.
 * @returns {String|null} Texto no vacío o null.
 */
export const toText = (value) => {
  let text = null;
  if (typeof value === 'string') {
    text = value.trim();
  } else if (value instanceof Uint8Array) {
    text = new TextDecoder('utf-8').decode(value).trim();
  }
  return text === null || text === '' ? null : text;
};

/**
 * Objeto JSON de una celda de texto.
 * @param {*} value Valor de la celda.
 * @returns {Object|null} Objeto o null si la celda no contiene un objeto JSON.
 */
export const toJSONObject = (value) => {
  const text = toText(value);
  let result = null;
  if (text !== null) {
    try {
      const parsed = JSON.parse(text);
      result = parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)
        ? parsed : null;
    } catch (error) {
      result = null;
    }
  }
  return result;
};

/**
 * Compara dos elementos por su orden y, si empatan o no tienen orden, por su
 * identificador. Los elementos sin orden van al final.
 * @param {{order: Number|null, id: Number}} a Primer elemento.
 * @param {{order: Number|null, id: Number}} b Segundo elemento.
 * @returns {Number} Resultado de la comparación.
 */
export const byOrderThenId = (a, b) => {
  const orderA = a.order === null ? Number.POSITIVE_INFINITY : a.order;
  const orderB = b.order === null ? Number.POSITIVE_INFINITY : b.order;
  return orderA === orderB ? a.id - b.id : orderA - orderB;
};
