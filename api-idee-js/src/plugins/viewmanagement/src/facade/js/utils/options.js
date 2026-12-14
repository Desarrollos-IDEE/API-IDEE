/**
 * Utilidades para evaluar el parámetro predefinedZoom de ViewManagement.
 */

/**
 * Sistema de referencia de "bbox" y "center" en las vistas.
 * @const
 * @type {String}
 */
export const SOURCE_SRS = 'EPSG:3857';

/**
 * Indica si un objeto tiene declarada una propiedad, sea cual sea su valor.
 * @param {Object} object Objeto.
 * @param {String} key Propiedad.
 * @returns {Boolean} Verdadero si está declarada.
 */
const has = (object, key) => Object.prototype.hasOwnProperty.call(object, key);

/**
 * Indica si un valor se considera ausente: undefined, null o cadena vacía.
 * @param {*} value Valor.
 * @returns {Boolean} Verdadero si está ausente.
 */
const isBlank = (value) => value === undefined || value === null
  || (typeof value === 'string' && value.trim() === '');

/**
 * Indica si un valor es un objeto.
 * @param {*} value Valor.
 * @returns {Boolean} Verdadero si es un objeto.
 */
const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

/**
 * Convierte un número o una cadena numérica en número.
 * @param {*} value Valor.
 * @returns {Number} Número o NaN.
 */
const toNumber = (value) => {
  let number = Number.NaN;
  if (typeof value === 'number') {
    number = value;
  } else if (typeof value === 'string' && value.trim() !== '') {
    number = Number(value.trim());
  }
  return number;
};

/**
 * Esta función lee una lista de coordenadas: un array de números o de cadenas numéricas,
 * o una cadena con los valores separados por comas o espacios.
 *
 * @function
 * @param {Array<Number|String>|String} value Coordenadas.
 * @param {Array<Number>} sizes Número de coordenadas admitido.
 * @returns {Array<Number>|null} Coordenadas o null si no son válidas.
 */
export const parseCoordinates = (value, sizes) => {
  let parts = null;
  if (Array.isArray(value)) {
    parts = value;
  } else if (typeof value === 'string') {
    parts = value.trim() === '' ? [] : value.trim().split(/[\s,]+/);
  }
  let coordinates = null;
  if (parts !== null && sizes.includes(parts.length)) {
    const numbers = parts.map(toNumber);
    if (numbers.every(Number.isFinite)) {
      coordinates = numbers;
    }
  }
  return coordinates;
};

/**
 * Esta función evalúa "bbox": cuatro coordenadas [minX, minY, maxX, maxY] con los
 * mínimos menores que los máximos.
 *
 * @function
 * @param {Array<Number|String>|String} value Extensión.
 * @returns {Array<Number>|null} Extensión o null si no es válida.
 */
export const parseBbox = (value) => {
  const bbox = parseCoordinates(value, [4]);
  return bbox !== null && bbox[0] < bbox[2] && bbox[1] < bbox[3] ? bbox : null;
};

/**
 * Esta función evalúa "center": dos o tres coordenadas [x, y] o [x, y, z].
 *
 * @function
 * @param {Array<Number|String>|String} value Punto.
 * @returns {Array<Number>|null} Punto o null si no es válido.
 */
export const parseCenter = (value) => parseCoordinates(value, [2, 3]);

/**
 * Esta función evalúa "zoom": número o cadena numérica, finito y no negativo.
 *
 * @function
 * @param {Number|String} value Zoom.
 * @returns {Number|null} Zoom o null si no es válido.
 */
export const parseZoom = (value) => {
  const zoom = toNumber(value);
  return Number.isFinite(zoom) && zoom >= 0 ? zoom : null;
};

/**
 * Esta función evalúa un texto opcional ("name").
 *
 * @function
 * @param {*} value Texto.
 * @returns {Object} { value } si es una cadena no vacía, { invalid: true } si tiene un
 * tipo no admitido y {} si falta.
 */
export const parseText = (value) => {
  let result = {};
  if (typeof value === 'string' && value.trim() !== '') {
    result = { value };
  } else if (!isBlank(value)) {
    result = { invalid: true };
  }
  return result;
};

/**
 * Esta función evalúa la configuración espacial de una vista. Admite dos modalidades
 * excluyentes, "bbox" o "center" + "zoom", según la presencia de las propiedades.
 *
 * @function
 * @param {Object} view Vista.
 * @returns {Object} { spatial } con { bbox } o { center, zoom }, o { code } con el error.
 */
export const parseSpatial = (view) => {
  const hasBbox = has(view, 'bbox');
  const hasCenter = has(view, 'center');
  const hasZoom = has(view, 'zoom');
  let result;
  if (hasBbox && (hasCenter || hasZoom)) {
    result = { code: 'mixed_modes' };
  } else if (hasBbox) {
    const bbox = parseBbox(view.bbox);
    result = bbox === null ? { code: 'invalid_bbox' } : { spatial: { bbox } };
  } else if (hasCenter && !hasZoom) {
    result = { code: 'center_without_zoom' };
  } else if (hasZoom && !hasCenter) {
    result = { code: 'zoom_without_center' };
  } else if (hasCenter) {
    const center = parseCenter(view.center);
    const zoom = parseZoom(view.zoom);
    if (center === null) {
      result = { code: 'invalid_center' };
    } else if (zoom === null) {
      result = { code: 'invalid_zoom' };
    } else {
      result = { spatial: { center, zoom } };
    }
  } else {
    result = { code: 'no_spatial' };
  }
  return result;
};

/**
 * Esta función normaliza y valida una lista de vistas predefinidas.
 *
 * @function
 * @param {Array<Object>|String} raw Vistas (objetos o su JSON).
 * @returns {Object} { views, errors, warnings }.
 */
export const normalizeViews = (raw) => {
  const result = { views: [], errors: [], warnings: [] };
  let list = raw;
  if (typeof raw === 'string') {
    try {
      list = JSON.parse(raw);
    } catch (error) {
      list = null;
    }
  }

  if (Array.isArray(list)) {
    list.forEach((view, index) => {
      if (!isPlainObject(view)) {
        result.errors.push({ index, label: null, code: 'invalid_option' });
      } else {
        const name = parseText(view.name);
        const label = name.value === undefined ? null : name.value;
        const { spatial, code } = parseSpatial(view);
        if (code !== undefined) {
          result.errors.push({ index, label, code });
        } else {
          if (name.invalid) {
            result.warnings.push({ index, label, code: 'invalid_name' });
          }
          result.views.push({ index, label, ...spatial });
        }
      }
    });
  } else {
    result.errors.push({ index: null, label: null, code: 'invalid_options' });
  }
  return result;
};

/**
 * Esta función resuelve el valor de predefinedZoom que recibe el control.
 * Sin vistas válidas el control se desactiva.
 *
 * @function
 * @param {Boolean|Array<Object>|String} value Valor de predefinedZoom.
 * @returns {Object} { views, errors, warnings }.
 */
export const resolvePredefinedZoom = (value) => {
  let result = { views: [], errors: [], warnings: [] };
  if (Array.isArray(value) || typeof value === 'string') {
    result = normalizeViews(value);
    const invalidList = result.errors.some(({ code }) => code === 'invalid_options');
    if (result.views.length === 0 && !invalidList) {
      result.errors.push({ index: null, label: null, code: 'no_views' });
    }
  } else if (value !== false && value !== true && value !== undefined) {
    result.errors.push({ index: null, label: null, code: 'invalid_options' });
  }
  return result;
};
