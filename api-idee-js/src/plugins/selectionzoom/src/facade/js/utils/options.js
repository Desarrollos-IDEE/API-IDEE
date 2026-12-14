/**
 * Utilidades para evaluar las opciones de SelectionZoom.
 */

/**
 * Sistema de referencia de "bbox" y "center" en las opciones.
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
 * Convierte un número o una cadena numérica en número. Cualquier otro valor da NaN.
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
 * Esta función evalúa "id": una cadena no vacía o un número finito.
 *
 * @function
 * @param {*} value Identificador.
 * @returns {Object} { id } si es válido, { missing: true } si falta o { invalid: true }.
 */
export const parseId = (value) => {
  let result;
  if (isBlank(value)) {
    result = { missing: true };
  } else if (typeof value === 'string') {
    result = { id: value };
  } else if (typeof value === 'number' && Number.isFinite(value)) {
    result = { id: String(value) };
  } else {
    result = { invalid: true };
  }
  return result;
};

/**
 * Esta función evalúa un texto opcional de presentación ("title" o "preview").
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
 * Esta función evalúa la configuración espacial de una opción. Admite dos modalidades
 * excluyentes: "bbox" o "center" + "zoom".
 *
 * @function
 * @param {Object} option Opción.
 * @returns {Object} { spatial } con { bbox } o { center, zoom }, o { code } con el error.
 */
export const parseSpatial = (option) => {
  const hasBbox = has(option, 'bbox');
  const hasCenter = has(option, 'center');
  const hasZoom = has(option, 'zoom');
  let result;
  if (hasBbox && (hasCenter || hasZoom)) {
    result = { code: 'mixed_modes' };
  } else if (hasBbox) {
    const bbox = parseBbox(option.bbox);
    result = bbox === null ? { code: 'invalid_bbox' } : { spatial: { bbox } };
  } else if (hasCenter && !hasZoom) {
    result = { code: 'center_without_zoom' };
  } else if (hasZoom && !hasCenter) {
    result = { code: 'zoom_without_center' };
  } else if (hasCenter) {
    const center = parseCenter(option.center);
    const zoom = parseZoom(option.zoom);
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
 * Genera un identificador interno estable que no coincide con los ya usados.
 * @param {Number} index Posición de la opción.
 * @param {Set<String>} used Identificadores usados.
 * @returns {String} Identificador.
 */
const generateId = (index, used) => {
  const base = `selectionzoom-${index + 1}`;
  let id = base;
  let suffix = 1;
  while (used.has(id)) {
    suffix += 1;
    id = `${base}-${suffix}`;
  }
  return id;
};

/**
 * Esta función normaliza y valida las opciones del plugin.
 * Las opciones con errores se excluyen y el resto se devuelve normalizado.
 *
 * @function
 * @param {Array<Object>|String} raw Opciones del plugin.
 * @returns {Object} { options, errors, warnings }. Cada opción normalizada tiene
 * { index, id, label, preview } y { bbox } o { center, zoom }. Errores y avisos tienen
 * { index, id, code }; index es null si el problema es de la lista completa.
 */
export const normalizeOptions = (raw) => {
  const result = { options: [], errors: [], warnings: [] };
  let list = raw;
  if (typeof raw === 'string') {
    try {
      list = JSON.parse(raw);
    } catch (error) {
      list = null;
    }
  }

  if (Array.isArray(list)) {
    const declared = list.map((option) => (isPlainObject(option) ? parseId(option.id) : {}));
    const used = new Set();
    const ids = declared.map((entry) => {
      let id;
      if (entry.id !== undefined && !used.has(entry.id)) {
        used.add(entry.id);
        id = entry.id;
      }
      return id;
    });

    list.forEach((option, index) => {
      if (!isPlainObject(option)) {
        result.errors.push({ index, id: null, code: 'invalid_option' });
      } else {
        const entry = declared[index];
        let id = ids[index];
        const problems = [];
        if (entry.invalid) {
          problems.push('invalid_id');
        } else if (entry.id !== undefined && id === undefined) {
          id = entry.id;
          problems.push('duplicated_id');
        } else if (entry.missing) {
          id = generateId(index, used);
          used.add(id);
        }

        const { spatial, code } = parseSpatial(option);
        if (code !== undefined) {
          problems.push(code);
        }

        problems.forEach((problem) => {
          result.errors.push({ index, id: id === undefined ? null : id, code: problem });
        });

        if (problems.length === 0) {
          const title = parseText(option.title);
          const preview = parseText(option.preview);
          if (title.invalid) {
            result.warnings.push({ index, id, code: 'invalid_title' });
          }
          if (preview.invalid) {
            result.warnings.push({ index, id, code: 'invalid_preview' });
          }
          result.options.push({
            index,
            id,
            label: title.value === undefined ? id : title.value,
            preview: preview.value === undefined ? null : preview.value,
            ...spatial,
          });
        }
      }
    });
  } else {
    result.errors.push({ index: null, id: null, code: 'invalid_options' });
  }
  return result;
};
