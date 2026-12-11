/**
 * Esta clase contiene funciones de utilidad.
 * @module IDEE/utils
 * @example import utils from 'IDEE/utils';
 */
import { get as remoteGet } from 'IDEE/util/Remote';
import chroma from 'chroma-js';
import Draggabilly from 'draggabilly';
import { deflate, inflate } from 'pako';
import reproj from 'impl/util/reprojection';
import getImplWMTSCapabilities from 'impl/util/GetCapabilities';
import { getValue } from '../i18n/language';
import { DOTS_PER_INCH, INCHES_PER_UNIT } from '../units';
import * as WKT from '../geom/WKT';
import * as dialog from '../dialog';
import { readDesignTokenCssVariables } from '../theme/tokens';

/**
 * Este método obtiene las extensiones de los objetos geográficos especificados
 *
 * @function
 * @param {Array<ol.Feature>} features Objetos geográficos.
 * @param {String} projectionCode Código de proyección
 * @returns {Array<ol.Extent>} Extensiones de los objetos geográficos.
 * @api
 */
export const getFeaturesExtent = (features, projectionCode) => {
  return IDEE.impl.utils.getFeaturesExtent(features, projectionCode);
};

/**
 * Devuelve verdadero si es valor que se le pasa por
 * parámetros es indefinido.
 * @function
 * @param {*} obj Valor que se quiere comprobar.
 * @returns {Boolean} Verdadero si es indefinido.
 * @api
 */
export const isUndefined = (obj) => {
  return typeof obj === 'undefined';
};

/**
 * Devuelve verdadero si es valor que se le pasa por
 * parámetros es "boolean".
 * @function
 * @param {*} obj Valor que se quiere comprobar.
 * @returns {Boolean} Verdadero si es "boolean".
 * @api
 */
export const isBoolean = (obj) => {
  return typeof obj === 'boolean';
};

/**
 * Devuelve verdadero si es valor que se le pasa por
 * parámetros es nulo.
 * @function
 * @param {*} obj Valor que se quiere comprobar.
 * @returns {Boolean} Verdadero si es nulo.
 * @api
 */
export const isNull = (obj) => {
  return typeof obj !== 'boolean' && typeof obj !== 'number' && !obj;
};

const arrayToString = Object.prototype.toString.call([]);
/**
 * Devuelve verdadero si es valor que se le pasa por
 * parámetros es "Array".
 * @function
 * @param {*} obj Valor que se quiere comprobar.
 * @returns {Boolean} Verdadero si es "Array".
 * @api
 */
export const isArray = (obj) => {
  return !isNull(obj) && Object.prototype.toString.call(obj) === arrayToString;
};

/**
 * Devuelve verdadero si es valor que se le pasa por
 * parámetros es nulo o esta vacío.
 * @function
 * @param {*} obj Valor que se quiere comprobar.
 * @returns {Boolean} Verdadero si es nulo o vacío.
 * @api
 */
export const isNullOrEmpty = (obj) => {
  let nullOrEmpty = false;

  if (isNull(obj)) {
    nullOrEmpty = true;
  } else if (Object.getPrototypeOf(obj) === Object.prototype) {
    nullOrEmpty = Object.keys(obj).length === 0;
  } else if (isArray(obj)) {
    nullOrEmpty = (!(obj.length > 0) || !obj.some((objElem) => !isNullOrEmpty(objElem)));
  } else {
    nullOrEmpty = typeof obj === 'string' && obj.trim().length === 0;
  }

  return nullOrEmpty;
};

/**
 * Devuelve verdadero si es valor que se le pasa por
 * parámetros es una función.
 * @function
 * @param {*} obj Valor que se quiere comprobar.
 * @returns {Boolean} Verdadero si es una función.
 * @api
 */
export const isFunction = (obj) => {
  return typeof obj === 'function' && typeof obj.call !== 'undefined';
};

/**
 * Devuelve verdadero si es valor que se le pasa por
 * parámetros es un objeto.
 * @function
 * @param {*} obj Valor que se quiere comprobar.
 * @returns {Boolean} Verdadero si es un objeto.
 * @api
 */
export const isObject = (obj) => {
  return typeof obj === 'object' && !isNull(obj) && typeof obj.toString !== 'undefined';
};

/**
 * Devuelve verdadero si es valor que se le pasa por
 * parámetros es una cadena.
 * @function
 * @param {*} obj Valor que se quiere comprobar.
 * @returns {Boolean} Verdadero si es una cadena.
 * @api
 */
export const isString = (obj) => {
  return typeof obj === 'string' && obj.length !== 0;
};

/**
 * Devuelve verdadero si es valor que se le pasa por
 * parámetros es una URL.
 * @function
 * @param {*} obj Valor que se quiere comprobar.
 * @returns {Boolean} Verdadero si es una URL.
 * @api
 */
export const isUrl = (obj) => {
  return isString(obj) && /(https?:\/\/[^*]+)/.test(obj);
};

/**
 * Devuelve verdadero si es valor que se le pasa por
 * parámetros es un numero.
 * @function
 * @param {number} number Valor que se quiere comprobar.
 * @returns {Boolean} Verdadero si es un numero.
 * @api
 */
export const isNumber = (number) => {
  return typeof number === 'number';
};

/**
 * Devuelve verdadero si es valor que se le pasa por
 * parámetros es un numero positivo.
 * @function
 * @param {number} number Valor que se quiere comprobar.
 * @returns {Boolean} Verdadero si es un numero positivo.
 * @api
 */
export const isPositiveNumber = (number) => {
  return isNumber(number) && number > 0;
};

/**
 * Devuelve un texto normalizado (sin espacios y en mayúsculas o minúsculas).
 * @function
 * @param {String} stringToNormalize Valor que se quiere normalizar.
 * @param {Boolean} upperCase Verdadero mayúsculas, falso minúsculas.
 * @returns {String} Texto normalizado.
 * @api
 */
export const normalize = (stringToNormalize, upperCase) => {
  let normalizedString = stringToNormalize;
  if (!isNullOrEmpty(normalizedString) && isString(normalizedString)) {
    normalizedString = normalizedString.trim();
    normalizedString = upperCase
      ? normalizedString.toUpperCase()
      : normalizedString.toLowerCase();
  }
  return normalizedString;
};

/**
 * Devuelve los parámetros de una URL.
 * @function
 * @param {String} paramName Nombre del parámetro.
 * @param {String} url URL.
 * @returns {String} Valor del parametro de la URL.
 * @api
 */
export const getParameterValue = (paramName, url) => {
  let parameterValue = null;

  const paramNameVar = paramName
    .replace(/[[]/, '\\[')
    .replace(/[\]]/, '\\]');

  let parameters = url;
  const idxQuery = parameters.indexOf('?');
  if (idxQuery !== -1) {
    parameters = parameters.substring(idxQuery);
    const regex = new RegExp(`[\\?&]${paramNameVar}=([^&#]*)`);
    parameterValue = regex.exec(parameters);
    if (parameterValue !== null) {
      parameterValue = decodeURIComponent(parameterValue[1].replace(/\+/g, ' '));
    }
  }

  return parameterValue;
};

/**
 * Añade parámetros a una URL.
 * @function
 * @param {String} url URL.
 * @param {String|Object} params Parámetros.
 * @returns {String} URL con parámetros.
 * @api
 */
export const addParameters = (url, params) => {
  let requestUrl = url;
  if (requestUrl.indexOf('?') === -1) {
    requestUrl += '?';
  } else if (requestUrl.charAt(requestUrl.length - 1) !== '?') {
    requestUrl += '&';
  }

  let requestParams = '';
  if (isObject(params)) {
    const keys = Object.keys(params);
    keys.forEach((key) => {
      if (requestUrl.toLowerCase().indexOf(`$${key.toLowerCase()}=`) === -1) {
        const value = params[key];
        requestParams += `${key}=${encodeURIComponent(value)}&`;
      }
    });
    // removes the last '&'
    if (requestParams.charAt(requestParams.length - 1) === '&') {
      requestParams = requestParams.substring(0, requestParams.length - 1);
    }
  } else if (isString(params)) {
    requestParams = params;
  }
  requestUrl += requestParams;

  return requestUrl;
};

/**
 * Genera un valor aleatorio.
 * @function
 * @param {String} prefix Prefijo.
 * @param {String} sufix Sufijo.
 * @returns {String} Valor aleatorio.
 * @api
 */
export const generateRandom = (prefix, sufix) => {
  let random = '';

  // adds prefix
  if (!isNullOrEmpty(prefix)) {
    random = prefix;
  }

  // generates random
  random = random
    .concat(Math.random())
    .replace(/0\./, '');

  // adds sufix
  if (!isNullOrEmpty(sufix)) {
    random = random.concat(sufix);
  }

  return random;
};

/**
 * Devuelve los metadatos de una URL, capa WMS.
 * @function
 * @param {String} serverUrl URL.
 * @param {String} version Versión.
 * @param {String} ticket Ticket.
 * @returns {String} Devuelve los metadatos.
 * @api
 */
export const getWMSGetCapabilitiesUrl = (serverUrl, version, ticket) => {
  let wmsGetCapabilitiesUrl = serverUrl;

  // request
  wmsGetCapabilitiesUrl = addParameters(wmsGetCapabilitiesUrl, 'request=GetCapabilities');
  // service
  wmsGetCapabilitiesUrl = addParameters(wmsGetCapabilitiesUrl, 'service=WMS');

  // ticket
  if (isString(ticket)) {
    wmsGetCapabilitiesUrl = addParameters(wmsGetCapabilitiesUrl, { ticket });
  }

  // PATCH: En api-idee 3 no se manda luego aquí tampoco. Hay servicios que dan error....
  //       version
  if (!isNullOrEmpty(version)) {
    wmsGetCapabilitiesUrl = addParameters(wmsGetCapabilitiesUrl, `version=${version}`);
  }

  return wmsGetCapabilitiesUrl;
};

/**
 * Devuelve los metadatos de una URL, capa WMTS.
 * @function
 * @param {String} serverUrl URL.
 * @param {String} version Versión.
 * @returns {String} Devuelve los metadatos.
 * @api
 */
export const getWMTSGetCapabilitiesUrl = (serverUrl, version) => {
  let wmtsGetCapabilitiesUrl = serverUrl;

  // request
  wmtsGetCapabilitiesUrl = addParameters(wmtsGetCapabilitiesUrl, 'request=GetCapabilities');
  // service
  wmtsGetCapabilitiesUrl = addParameters(wmtsGetCapabilitiesUrl, 'service=WMTS');
  // version
  if (!isNullOrEmpty(version)) {
    wmtsGetCapabilitiesUrl = addParameters(wmtsGetCapabilitiesUrl, {
      version,
    });
  }

  return wmtsGetCapabilitiesUrl;
};

/**
 * Esta función devuelve una función para el parámetro zDirection de los servicios teselados.
 * @returns {Function} Función para el parámetro zDirection de los servicios teselados.
 */
export const getZDirectionFunction = () => {
  return ((value, high, low) => {
    const midpoint = low * Math.sqrt(high / low);
    const diff = value - midpoint;
    const epsilon = 1e-6;

    if (Math.abs(diff) < epsilon) {
      return 0;
    }
    return diff;
  });
};

/**
 * Esta función genera una resolución máxima y mínima.
 *
 * @function
 * @param {Number} minResolution Resolución mínima.
 * @param {Number} maxResolution Resolución máxima.
 * @param {Number} numZoomLevels Número de niveles de zoom.
 * @returns {Array<Number>} Resolución.
 * @api
 */
export const fillResolutions = (minResolutionParam, maxResolutionParam, numZoomLevels) => {
  let minResolution = minResolutionParam;
  let maxResolution = maxResolutionParam;
  const resolutions = new Array(numZoomLevels);

  minResolution = Number.parseFloat(minResolution);
  maxResolution = Number.parseFloat(maxResolution);

  // if maxResolution and minResolution are set, we calculate
  // the base for exponential scaling that starts at
  // maxResolution and ends at minResolution in numZoomLevels
  // steps.
  let base = 2;
  if (!Number.isNaN(minResolution)) {
    base = ((maxResolution / minResolution) ** (1 / (numZoomLevels - 1)));
  }
  for (let i = 0; i < numZoomLevels; i += 1) {
    resolutions[i] = maxResolution / (base ** i);
  }
  // sort resolutions array descendingly
  resolutions.sort((a, b) => {
    return (b - a);
  });
  return resolutions;
};

/**
 * Esta función calcula la resolución de una escala.
 *
 * @function
 * @param {Number} scale Escala.
 * @param {String} unitsParam Unidades.
 * @returns {Number} La resolución para la escala especificada.
 * @api
 */
export const getResolutionFromScale = (scale, unitsParam) => {
  let units = unitsParam;
  let resolution;
  if (!isNullOrEmpty(scale)) {
    if (isNull(units)) {
      units = 'degrees';
    }
    // normalize scale
    const normScale = (scale > 1.0)
      ? (1.0 / scale)
      : scale;
    resolution = 1 / (normScale * INCHES_PER_UNIT[units] * DOTS_PER_INCH);
  }
  return resolution;
};

/**
 *  Esta función genera la resolución máxima y mínima para una escala.
 *
 * @function
 * @param {Number} maxScale Escala máxima.
 * @param {Number} minScale Escala mínima.
 * @param {Number} zoomLevels Niveles de zoom.
 * @param {String} units Unidades.
 * @returns {Array<Number>} Resolución.
 * @api
 */
export const generateResolutionsFromScales = (maxScale, minScale, zoomLevels, units) => {
  const minResolution = getResolutionFromScale(maxScale, units);
  const maxResolution = getResolutionFromScale(minScale, units);

  return fillResolutions(minResolution, maxResolution, zoomLevels);
};

/**
 * Esta función genera la resolución máxima y mínima para una
 * extensión.
 *
 * @function
 * @param {Number} extentParam Extensión.
 * @param {Number} size Tamaño.
 * @param {Number} zoomLevels Niveles de zoom.
 * @returns {Array<Number>} Resolución.
 * @api
 */
export const generateResolutionsFromExtent = (extentParam, size, zoomLevels) => {
  let extent = extentParam;
  let [wExtent, hExtent] = [null, null];
  if (isArray(extent)) {
    wExtent = (extent[2] - extent[0]);
    hExtent = (extent[3] - extent[1]);
  } else if (isObject(extent)) {
    wExtent = (extent.x.max - extent.x.min);
    hExtent = (extent.y.max - extent.y.min);
  } else if (isString(extent)) {
    extent = extent.split(',');
    wExtent = (extent[2] - extent[0]);
    hExtent = (extent[3] - extent[1]);
  }
  const wResolution = wExtent / size[0];
  const hResolution = hExtent / size[1];

  const maxResolution = Math.max(wResolution, hResolution);

  const resolutions = fillResolutions(null, maxResolution, zoomLevels);

  return resolutions;
};

/**
 * Esta función calcula la escala partiendo de una resolución.
 *
 * @function
 * @param {Number} resolution Resolución.
 * @param {String} unitsParam Unidades.
 * @param {Number} decimals Numero de decimales a redondear.
 * @returns {Number} La escala para la resolución especificada.
 * @api
 */
export const getScaleFromResolution = (resolution, unitsParam, decimals = -1) => {
  let units = unitsParam;
  if (isNullOrEmpty(units)) {
    units = 'degrees';
  }

  const scale = resolution * INCHES_PER_UNIT[units] * DOTS_PER_INCH;

  if (decimals > -1) {
    return Number.parseFloat(scale.toFixed(decimals));
  }

  return scale;
};

/**
 * Esta función transforma una cadena de texto a
 * código HTML.
 * @function
 * @param {String} htmlTxt Cadena.
 * @returns {HTMLElement} Elemento HTML.
 * @api
 */
export const stringToHtml = (htmlTxt) => {
  let html;

  if (!isNullOrEmpty(htmlTxt)) {
    const div = document.createElement('div');
    div.innerHTML = htmlTxt;
    html = div.children[0];
  }

  return html;
};

/**
 * Esta función transforma código HTML a
 * cadena de texto.
 * @function
 * @param {HTMLElement} html Contenido HTML.
 * @returns {String} Cadena de texto.
 * @api
 */
export const htmlToString = (html) => {
  let text;

  if (!isNullOrEmpty(html)) {
    const div = document.createElement('div');
    div.appendChild(html);
    text = div.innerHTML;
  }

  return text;
};

/**
 * Esta función formatea la cadena de texto.
 *
 * @function
 * @param {String} text Texto para dar formato a la cadena.
 * @returns {String} Texto formateado.
 * @api
 */
export const beautifyString = (text) => {
  let beautifyStringParam;

  // 1 to lower case
  beautifyStringParam = text.toLowerCase();

  // 2 trim
  beautifyStringParam = beautifyStringParam.trim(beautifyStringParam);

  // 3 first char to upper case
  beautifyStringParam = beautifyStringParam
    .charAt(0)
    .toUpperCase() + beautifyStringParam.slice(1);

  // 4 replaces '_' by spaces
  beautifyStringParam = beautifyStringParam.replace(/_/g, ' ');

  // 5 simplifies spaces
  beautifyStringParam = beautifyStringParam.replace(/\s+/, ' ');

  // 6 to camel case
  beautifyStringParam = beautifyStringParam.replace(/(\s\w)+/g, (match) => {
    return match.toUpperCase();
  });

  // 7 common words to lower case
  beautifyStringParam = beautifyStringParam.replace(/\s+(de|del|las?|el|los?|un|unas?|unos?|y|a|al|en)\s+/ig, (match) => {
    return match.toLowerCase();
  });

  return beautifyStringParam;
};

/**
 * Esta función formatea los atributos.
 *
 *
 * @function
 * @param {attributeName} String Valor:Atributo.
 * @returns {String} Atributo formateado.
 * @api
 */
export const beautifyAttribute = (attributeName) => {
  let beautifyStringParam = attributeName;

  if (beautifyStringParam) {
    // OpenLayers.String.trim
    beautifyStringParam = beautifyStringParam.trim();
    if (beautifyStringParam.length > 0) {
      let idxPoints = beautifyStringParam.indexOf(':');
      if (idxPoints !== -1) {
        idxPoints += 1;
        beautifyStringParam = beautifyStringParam.substring(idxPoints, beautifyStringParam.length);
      }
    }
  }
  return beautifyStringParam;
};

/**
 * Esta función formatea el nombre de los atributos.
 *
 * @function
 * @param {String} rawAttributeName Nombre del atributo.
 * @returns {String} Texto formateado.
 * @api
 */
export const beautifyAttributeName = (rawAttributeName) => {
  let attributeName = normalize(rawAttributeName);
  attributeName = attributeName.replace(/_(\w)/g, (match, group) => {
    return ' '.concat(group.toUpperCase());
  });
  attributeName = attributeName.replace(/^\w/, (match) => {
    return match.toUpperCase();
  });
  return attributeName;
};

/**
 * Esta función concatena una ruta.
 * @function
 * @param {Array<String>} paths Array con url más rutas a concatenar.
 * @returns {String} Ruta concatenada.
 * @api
 */
export const concatUrlPaths = (paths) => {
  let finalUrl = null;
  if (!isNullOrEmpty(paths)) {
    finalUrl = paths[0];
    if (finalUrl) {
      finalUrl = finalUrl.replace(/\/+\s*$/, '');
      for (let i = 1, ilen = paths.length; i < ilen; i += 1) {
        const path = paths[i];
        if (path.indexOf('/') !== 0) {
          finalUrl = finalUrl.concat('/');
        }
        finalUrl = finalUrl.concat(path);
      }
    }
  }
  return finalUrl;
};

/**
 * Esta función comprueba que en un matriz contenga un determinado elemento.
 * @function
 * @param {Array} array Matriz.
 * @param {*} searchElement Elemento que se quiere buscar.
 * @param {Number} fromIndex Indice a partir del que se quiere buscar.
 * @returns {Boolean} Elemento encontrado.
 * @api
 */
export const includes = (array, searchElement, fromIndex) => {
  const O = Object(array);
  const len = parseInt(O.length, 10) || 0;
  if (len === 0) {
    return false;
  }
  const n = parseInt(fromIndex, 10) || 0;
  let k;
  if (n >= 0) {
    k = n;
  } else {
    k = len + n;
    if (k < 0) {
      k = 0;
    }
  }
  let currentElement;
  while (k < len) {
    currentElement = O[k];
    if (searchElement === currentElement || Object.equals(searchElement, currentElement)) {
      return true;
    }
    k += 1;
  }
  return false;
};

/**
 * Esta función extiende los prototipos de un objeto.
 * @function
 * @param {Object} targetParam Objeto.
 * @param {Object} source Atributos para extender el objeto.
 * @param {Boolean} override Sobreescribir el prototipo (verdadero o falso).
 * @returns {Object} Objeto extendido.
 * @api
 */
export const extend = (targetParam, source, override) => {
  const target = targetParam;
  Object.keys(source).forEach((key) => {
    if (isUndefined(target[key])) {
      target[key] = source[key];
    } else if (Object.getPrototypeOf(target[key]) === Object.prototype) {
      extend(target[key], source[key], override);
    } else if ((override === true)) {
      target[key] = source[key];
    }
  });

  return target;
};

/**
 * Esta función remplaza los caracteres de tipo XSS.
 *
 * @function
 * @param {String} xssValue Valor XSS.
 * @returns {String} Valor remplazado.
 * @api
 */
export const escapeXSS = (xssValue) => {
  let validValue;

  // & --> &amp;
  validValue = xssValue.replace(/&/g, '&amp;');

  // < --> &lt;
  validValue = validValue.replace(/</g, '&lt;');

  // > --> &gt;
  validValue = validValue.replace(/>/g, '&gt;');

  // ' --> &quot;
  validValue = validValue.replace(/'/g, '&quot;');

  // ' --> &#x27;
  validValue = validValue.replace(/'/g, '&#x27;');

  // / --> &#x2F;
  validValue = validValue.replace(/\//g, '&#x2F;');

  return validValue;
};

/**
 * Esta función elimina el código de JavaScript.
 *
 * @function
 * @param {String} jsCode Código de JavaScript.
 * @returns {String} Valor remplazado.
 * @api
 */
export const escapeJSCode = (jsCode) => {
  let validValue;

  validValue = jsCode.replace(/(<\s*script[^>]*>)+[^<]*(<\s*\/\s*script[^>]*>)+/ig, '');
  validValue = validValue.replace(/(('|')\s*\+\s*)?\s*eval\s*\(.*\)\s*(\+\s*('|'))?/ig, '');

  return validValue;
};

/**
 * Esta función permite el desplazamiento con el modo táctil.
 *
 * @function
 * @param {HTMLElement} elem Elemento HTML.
 * @api
 */
export const enableTouchScroll = (elem) => {
  const elemParam = elem;
  if ('ontouchstart' in document) {
    let scrollStartPos = 0;

    elemParam.addEventListener('touchstart', (evt) => {
      scrollStartPos = elemParam.scrollTop + evt.touches[0].pageY;
    });

    elemParam.addEventListener('touchmove', (evt) => {
      elemParam.scrollTop = scrollStartPos - evt.touches[0].pageY;
    });
  }
};

/**
 * Esta función transforma el color RGB a hexadecimal.
 *
 * @function
 * @param {String} rgbColor Color RGB.
 * @returns {String} Color Hexadecimal.
 * @api
 */
export const rgbToHex = (rgbColor) => {
  let hexColor;
  // eslint-disable-next-line no-useless-catch
  try {
    hexColor = chroma(rgbColor).hex();
  } catch (err) {
    throw err;
  }
  return hexColor;
};

/**
 * Esta función transforma el color RGBA a hexadecimal.
 *
 * @function
 * @param {String} rgbaColor Color RGBA.
 * @returns {String} Color Hexadecimal.
 * @api
 */
export const rgbaToHex = (rgbaColor) => {
  let hexColor;
  // eslint-disable-next-line no-useless-catch
  try {
    hexColor = chroma(rgbaColor).hex();
  } catch (err) {
    throw err;
  }
  return hexColor;
};

/**
 * Esta función devuelve la opacidad de un color rbga.
 *
 * @function
 * @param {String} rgbaColor Color RGBA.
 * @returns {Number} Opacidad.
 * @api
 */
export const getOpacityFromRgba = (rgbaColor) => {
  let opacity;

  const rgbaRegExp = /^rgba\s*\((\s*\d+\s*,){3}\s*([\d.]+)\s*\)$/;
  if (rgbaRegExp.test(rgbaColor)) {
    opacity = rgbaColor.replace(rgbaRegExp, '$2');
    opacity = parseFloat(opacity);
  }

  return opacity;
};

/**
 * Esta función comprueba que dos URL son iguales.
 *
 * @function
 * @param {String} url1 URL.
 * @param {String} url2 URL.
 * @returns {Boolean} Verdadero si son iguales.
 * @api
 */
export const sameUrl = (url1, url2) => {
  const url1Var = url1
    .replace(/^(.+)\/$/, '$1')
    .replace(/^(.+)\?$/, '$1');
  const url2Var = url2
    .replace(/^(.+)\/$/, '$1')
    .replace(/^(.+)\?$/, '$1');

  return url1Var.toLowerCase() === url2Var.toLowerCase();
};

const geometricTypes = [
  WKT.GEOMETRY.toLowerCase(),
  'GeometryPropertyType'.toLowerCase(),
  WKT.POINT.toLowerCase(),
  WKT.LINE_STRING.toLowerCase(),
  WKT.LINEAR_RING.toLowerCase(),
  WKT.POLYGON.toLowerCase(),
  WKT.MULTI_POINT.toLowerCase(),
  WKT.MULTI_LINE_STRING.toLowerCase(),
  WKT.MULTI_POLYGON.toLowerCase(),
  WKT.GEOMETRY_COLLECTION.toLowerCase(),
  WKT.CIRCLE.toLowerCase(),
  'pointpropertytype',
  'polygonpropertytype',
  'linestringpropertytype',
  'geometrypropertytype',
  'multisurfacepropertytype',
  'multilinestringpropertytype',
  'multicurvepropertytype',
  'surfacepropertytype',
  'geometrypropertytype',
  'geometryarraypropertytype',
  'multigeometrypropertytype',
  'multipolygonpropertytype',
  'multipointpropertytype',
  'abstractgeometricaggregatetype',
  'pointarraypropertytype',
  'curvearraypropertytype',
  'solidpropertytype',
  'solidarraypropertytype',
];

/**
 * Esta función devuelve verdadero
 * si existe el tipo de geometría.
 *
 * @function
 * @param {String} type Tipo de geometría.
 * @returns {Boolean} Verdadero si existe.
 * @api
 */
export const isGeometryType = (type) => {
  const typeVar = type.toLowerCase();
  return (geometricTypes.indexOf(typeVar) !== -1);
};

/**
 * Esta función decodifica el HTML y devuelve su contenido.
 *
 * @function
 * @param {String} encodedHtml Texto codificado con entidades HTML.
 * @returns {String} Texto decodificado.
 * @api
 */
export const decodeHtml = (encodedHtml) => {
  const txtarea = document.createElement('textarea');
  txtarea.innerHTML = encodedHtml;
  return txtarea.value;
};

/**
 * Esta función devuelve el
 * contenido de un texto extraído del HTML.
 *
 * @function
 * @param {HTMLElement | String} html Cadena o elemento con etiquetas HTML.
 * @returns {String} Texto contenido por las etiquetas HTML.
 * @api
 */
export const getTextFromHtml = (html) => {
  let htmlText = html;
  if (!isString(html) && html.outerHTML) {
    htmlText = html.outerHTML;
  }
  const divElement = document.createElement('DIV');
  divElement.innerHTML = htmlText;
  return divElement.textContent || divElement.innerText || '';
};

/**
 * Esta función obtiene el inverso de un color. El inverso de un color
 * es la diferencia entre el valor hexadecimal de blanco (0xFFFFFF)
 * y el valor hexadecimal del color.
 * @function
 * @public
 * @param {String} color Color.
 * @return {String} Color inverso en formato hexadecimal.
 * @api
 */
export const inverseColor = (color) => {
  let inverseColorParam;
  if (isString(color)) {
    const hexColor = chroma(color).hex().replace(/^#/, '0x');
    inverseColorParam = chroma(0xFFFFFF - hexColor).hex();
  }

  return inverseColorParam;
};

/**
 * Esta función devuelve el color RGBA.
 * @function
 * @public
 * @param {String} color Color.
 * @param {Number} opacity Opacidad.
 * @return {String} Color RGBA.
 * @api
 */
export const getRgba = (color, opacity) => {
  return chroma(color)
    .alpha(opacity)
    .css();
};

/**
 * Esta función devuelve si dos arrays son iguales independientemente del orden de los elementos.
 * @function
 * @public
 * @param {Array} array Primer array a comparar.
 * @param {Array} array2 Segundo array a comparar.
 * @return {Boolean} Resultado de la comparación.
 * @api
 */
export const setEquals = (array, array2) => {
  let equals = false;
  if (array.length === array2.length) {
    equals = array.every((e) => array2.some((e2) => (typeof e2.equals === 'function' ? e2.equals(e) : e2 === e)));
  }
  return equals;
};

/**
 * Esta función extiende un objeto.
 *
 * @public
 * @function
 * @param {Object} destParam Objeto para extender.
 * @param {Object} src Objeto atributos a extender.
 * @returns {Object} Objeto extendido.
 * @api
 */
export const extendsObj = (destParam = {}, src = {}) => {
  const dest = destParam;
  if (!isNullOrEmpty(src)) {
    Object.keys(src).forEach((key) => {
      let value = src[key];
      if (isArray(value)) {
        value = [...value];
      } else if (isObject(value)) {
        value = extendsObj({}, value);
      }
      if (isNullOrEmpty(dest[key])) {
        dest[key] = value;
      } else if (isObject(dest[key])) {
        extendsObj(dest[key], value);
      }
    });
  }
  return dest;
};

/**
 * Esta función devuelve una matriz con valores intermedios
 * entre el principio y el final de dicha matriz.
 * @function
 * @public
 * @param {Array} array Matriz.
 * @param {Number} breaks Numero de elementos.
 * @return {Array} Intervalo.
 * @api
 */
export const generateIntervals = (array, breaks) => {
  if (array.length >= breaks) {
    return [...array];
  }
  const min = array[0];
  const max = array[1];
  const step = (max - min) / (breaks - 1);
  const intervals = [];
  for (let i = 0; i < breaks; i += 1) {
    intervals.push(min + (step * i));
  }
  return intervals;
};

/**
 * Esta función devuelve la diferencia en la propiedad order de los estilos.
 * @function
 * @public
 * @param {IDEE.Style} style Estilo.
 * @param {IDEE.Style} style2 Estilo.
 * @return {Number} Diferencia, 0 si tienen el mismo.
 * @api
 */
export const styleComparator = (style, style2) => {
  return style.ORDER - style2.ORDER;
};

/**
 * Esta función devuelve una imagen para comparar su tamaño.
 * @function
 * @public
 * @param {String} url URL de la imagen.
 * @return {Promise} Promesa con el HTML de la imagen.
 * @api
 */
export const getImageSize = (url) => {
  const image = new Image();
  return new Promise((resolve, reject) => {
    image.onload = () => resolve(image);
    image.src = url;
  });
};

/**
 * Esta función convierte funciones en cadenas de texto.
 * @function
 * @public
 * @param {Function} objParam Función.
 * @return {String} Devuelve la función como cadena de texto.
 * @api
 */
export const stringifyFunctions = (objParam) => {
  let obj;
  if (isArray(objParam)) {
    obj = [...objParam];
    obj = obj.map(stringifyFunctions);
  } else if (isObject(objParam)) {
    obj = extendsObj({}, objParam);
    Object.keys(obj).forEach((key) => {
      const val = obj[key];
      if (isFunction(val)) {
        obj[key] = `{{f}}${val.toString()}`;
      } else if (isObject(val)) {
        obj[key] = stringifyFunctions(val);
      }
    });
  } else if (isFunction(objParam)) {
    obj = `{{f}}${objParam.toString()}`;
  } else {
    obj = objParam;
  }
  return obj;
};

/**
 * Esta función genera una función a partir de una cadena de texto.
 * @function
 * @public
 * @param {String} objParam Cadena con la función.
 * @return {Function} Función.
 * @api
 */
export const defineFunctionFromString = (objParam) => {
  let obj = objParam;
  if (/^\{\{f\}\}/.test(objParam)) {
    const functionStr = objParam.replace(/^\{\{f\}\}(.+)/, '$1');
    /* eslint-disable */
    obj = new Function('f', `return ${functionStr}`)();
  } else {
    Object.keys(obj).forEach((key) => {
      const val = obj[key];
      if (/^\{\{f\}\}/.test(val)) {
        const functionStr = val.replace(/^\{\{f\}\}(.+)/, '$1');
        /* eslint-disable */
        obj[key] = new Function('f', `return ${functionStr}`)();
        /* eslint-enable */
      } else if (isObject(val)) {
        defineFunctionFromString(val);
      }
    });
  }
  return obj;
};

/**
 * Esta función elimina el elemento html de un elemento padre.
 * @public
 * @param {HTMLElement} element Elemento html a eliminar
 * @function
 * @api
 */
export const removeHTML = (element) => {
  if (element) {
    const parent = element.parentElement;
    if (parent) {
      parent.removeChild(element);
    }
  }
};

/**
 * Esta función añade o elimina una clase a un elemento html
 * @function
 * @public
 * @param {HTMLElement} htmlElement Elemento html para añadir/eliminar la clase
 * @param {String} className Clase a añadir/eliminar
 * @api
 */
export const classToggle = (htmlElement, className) => {
  const classList = htmlElement.classList;
  if (classList.contains(className)) {
    classList.remove(className);
  } else {
    classList.add(className);
  }
};

/**
 * Esta función reemplaza un nodo HTML por otro
 * @function
 * @param {Node} newNode Nuevo nodo HTML
 * @param {Node} oldNode Antiguo nodo HTML
 * @api
 */
export const replaceNode = (newNode, oldNode) => {
  const parent = oldNode.parentNode;
  if (parent) {
    parent.replaceChild(newNode, oldNode);
  }
};

/**
 * Esta función devuelve verdadero si algún valor de objeto es función o "{{*}}".
 * @function
 * @public
 * @param {Object} obj Objeto con los valores.
 * @param {Array<String>} namesToSkip Nombres de atributos omitir.
 * @return {Boolean} Verdadero si algún valor de objeto es función o "{{*}}".
 * @api
 */
export const isDynamic = (obj, namesToSkip = []) => {
  let flag = false;
  if (typeof obj === 'object' && !Array.isArray(obj) && !isNullOrEmpty(obj)) {
    flag = Object.entries(obj).some(([key, val]) => {
      if (namesToSkip.includes(key)) return false;
      return isDynamic(val, namesToSkip);
    });
  } else if (typeof obj === 'function' || (typeof obj === 'string' && /\{\{.*\}\}/.test(obj))) {
    flag = true;
  }
  return flag;
};

/**
 * Este parámetro representa la imagen src de la leyenda dinámica.
 * @const
 * @type {String}
 */
let dynamicLegend = null;

/**
 * Esta función establece la leyenda dinámica constante.
 * @function
 * @public
 * @param {String} legend URL.
 * @api
 */
export const setDynamicLegend = (legend) => {
  dynamicLegend = legend;
};

/**
 * Esta función devuelve la leyenda dinamica establecida.
 * @function
 * @public
 * @return {URL} Devuelve el valor de "dynamicLegend".
 * @api
 */
export const drawDynamicStyle = () => {
  if (isNullOrEmpty(dynamicLegend)) dynamicLegend = `${IDEE.config.STATIC_RESOURCES_URL}/imagenes/leyenda/dynamic_legend.png`;
  return dynamicLegend;
};

/**
 * Esta función calcula la extensión envolvente
 * de los alcances proporcionados por el usuario.
 * @function
 * @public
 * @param {Array<Array<Number>>} extents Array de arrays de extensiones.
 * @return {Array<Number>} Alcance.
 * @api
 */
export const getEnvolvedExtent = (extents) => {
  let envolvedExtent = null;

  if (!isNullOrEmpty(extents)) {
    envolvedExtent = [
      Number.MAX_SAFE_INTEGER,
      Number.MAX_SAFE_INTEGER,
      Number.MIN_SAFE_INTEGER,
      Number.MIN_SAFE_INTEGER,
    ];
    extents.forEach((extent) => {
      if (!isNullOrEmpty(extent)) {
        envolvedExtent[0] = Math.min(envolvedExtent[0], extent[0]);
        envolvedExtent[1] = Math.min(envolvedExtent[1], extent[1]);
        envolvedExtent[2] = Math.max(envolvedExtent[2], extent[2]);
        envolvedExtent[3] = Math.max(envolvedExtent[3], extent[3]);
      }
    });
  }

  return envolvedExtent;
};

/**
 * Esta función transforma "bytes" a Base64.
 * @public
 * @function
 * @param {Array} bytes Matriz con "bytes".
 * @param {String} format Formato de salida, por defecto image/png.
 * @return {String} Base64.
 * @api
 */
export const bytesToBase64 = (bytes, format = 'image/png') => {
  const base64abc = [
    'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M',
    'N', 'O', 'P', 'Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z',
    'a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l', 'm',
    'n', 'o', 'p', 'q', 'r', 's', 't', 'u', 'v', 'w', 'x', 'y', 'z',
    '0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '+', '/',
  ];
  let result = '';
  let i;
  const l = bytes.length;
  for (i = 2; i < l; i += 3) {
    result += base64abc[bytes[i - 2] >> 2];
    result += base64abc[((bytes[i - 2] & 0x03) << 4) | (bytes[i - 1] >> 4)];
    result += base64abc[((bytes[i - 1] & 0x0F) << 2) | (bytes[i] >> 6)];
    result += base64abc[bytes[i] & 0x3F];
  }
  if (i === l + 1) {
    result += base64abc[bytes[i - 2] >> 2];
    result += base64abc[(bytes[i - 2] & 0x03) << 4];
    result += '==';
  }
  if (i === l) {
    result += base64abc[bytes[i - 2] >> 2];
    result += base64abc[((bytes[i - 2] & 0x03) << 4) | (bytes[i - 1] >> 4)];
    result += base64abc[(bytes[i - 1] & 0x0F) << 2];
    result += '=';
  }
  return `data:${format};base64,${result}`;
};

/**
 * Esta función transforma datos a "unit8" .
 * @function
 * @param {File|ArrayBuffer|Response|Uint8Array} data Datos que se quieren transformar.
 * @return {Uint8Array} Matriz con datos "unit8".
 */
export const getUint8ArrayFromData = (data) => {
  return new Promise((resolve, reject) => {
    let uint8Array = new Uint8Array();
    if (data instanceof ArrayBuffer) {
      uint8Array = new Uint8Array(data);
      resolve(uint8Array);
    } else if (data instanceof File) {
      data.arrayBuffer().then((buffer) => {
        uint8Array = new Uint8Array(buffer);
        resolve(uint8Array);
      });
    } else if (data instanceof Response) {
      resolve(data.arrayBuffer().then(getUint8ArrayFromData));
    } else if (data instanceof Uint8Array) {
      resolve(data);
    } else {
      resolve(uint8Array);
    }
  });
};

/**
 * Esta función lee un fichero JSON.
 * @param {File} file Fichero JSON.
 * @return {Promise<Object>} Devuelve una promesa con el JSON leído.
 */
export const readJSON = (file) => {
  return new Promise((resolve, reject) => {
    const reader = new window.FileReader();
    reader.onload = () => {
      const json = JSON.parse(reader.result);
      resolve(json);
    };
    try {
      reader.readAsText(file);
    } catch (e) {
      resolve(null);
    }
  });
};

/**
 * Esta función obtiene un array de escala de colores en formato hexadecimal.
 * @function
 * @public
 * @param {Array<String>} colors Colores.
 * @param {Number} numberClasses Número de colores.
 * @return {Array<string>} Escala de colores en formato hexadecimal.
 * @api
 */
export const generateColorScale = (colors, numberClasses) => {
  return chroma.scale(colors).colors(numberClasses);
};

/**
 * Esta función modifica el archivo SVG de colores.
 * @function
 * @public
 * @param {String} url URL.
 * @param {Object} options Opciones.
 * @return {String} SVG base64.
 * @api
 */
export const modifySVG = (url, options) => {
  return remoteGet(url).then((response) => {
    let result = '';
    try {
      const opIcon = options.icon;
      const xml = response.xml;
      const tags = opIcon.tag
        ? opIcon.tag
        : ['path', 'circle', 'ellipse', 'line', 'polygon', 'polyline', 'rect', 'foreignObject'];

      const svg = xml.getElementsByTagName('svg')[0];
      const strokeMiddle = opIcon.stroke && opIcon.stroke.width
        ? opIcon.stroke.width
        : 1;
      let width = svg.getAttribute('width') ? svg.getAttribute('width').replace(/[^0-9.]/g, '') : null;
      let height = svg.getAttribute('height') ? svg.getAttribute('height').replace(/[^0-9.]/g, '') : null;
      if (svg.getAttribute('viewBox')) {
        const viewSplit = svg.getAttribute('viewBox').split(' ');
        if (!width) {
          svg.setAttribute('width', viewSplit[2]);
          width = viewSplit[2];
        }
        if (!height) {
          svg.setAttribute('height', viewSplit[3]);
          height = viewSplit[3];
        }
        if (opIcon.stroke && width && height) {
          svg.setAttribute('viewBox', `${-strokeMiddle} ${-strokeMiddle} ${Math.ceil(Number(viewSplit[2])) + (2 * strokeMiddle)} ${Number(viewSplit[3]) + (2 * strokeMiddle)}`);
        }
      } else if (opIcon.stroke && width && height) {
        svg.setAttribute('viewBox', `${-strokeMiddle} ${-strokeMiddle} ${Math.ceil(Number(width)) + (2 * strokeMiddle)} ${Number(height) + (2 * strokeMiddle)}`);
      }

      if (opIcon.stroke) {
        Array.prototype.forEach.call(xml.getElementsByTagName('g'), (element) => {
          element.removeAttribute('clip-path');
        });
      }

      tags.forEach((tag) => {
        Array.prototype.forEach.call(xml.getElementsByTagName(tag), (element) => {
          element.removeAttribute('class');
          if (opIcon.fill) {
            if (opIcon.fill.color) element.setAttribute('fill', opIcon.fill.color);
            if (opIcon.fill.opacity) element.setAttribute('fill-opacity', opIcon.fill.opacity);
          }
          if (opIcon.stroke) {
            if (opIcon.stroke.color) element.setAttribute('stroke', opIcon.stroke.color);
            element.setAttribute('stroke-width', strokeMiddle);
          }
        });
      });

      result = 'data:image/svg+xml,'.concat(encodeURIComponent(new XMLSerializer().serializeToString(xml, 'text/xml')));
    } catch (err) { /* Continue */ }
    return result;
  });
};

/**
 * Esta función proporciona movimiento a un contendor HTML.
 * @function
 * @param {String} elmntID Identificador del elemento que se quiere mover.
 * @param {Object} buttonID Identificador del botón.
 * @api
 */
export const dragElement = (elmntID, buttonID) => {
  document.getElementById(buttonID).onmousedown = (eventMouseDown) => {
    let pos1 = 0;
    let pos2 = 0;
    let pos3 = 0;
    let pos4 = 0;

    const elmnt = document.getElementById(elmntID);
    const evtMouseDown = eventMouseDown || window.event;
    evtMouseDown.preventDefault();
    // get the mouse cursor position at startup:
    pos3 = evtMouseDown.clientX;
    pos4 = evtMouseDown.clientY;
    document.onmouseup = () => {
      document.onmouseup = null;
      document.onmousemove = null;
    };
    // call a function whenever the cursor moves:
    document.onmousemove = (eventMouseMove) => {
      const evtMouseMove = eventMouseMove || window.event;
      evtMouseMove.preventDefault();
      // calculate the new cursor position:
      pos1 = pos3 - evtMouseMove.clientX;
      pos2 = pos4 - evtMouseMove.clientY;
      pos3 = evtMouseMove.clientX;
      pos4 = evtMouseMove.clientY;

      // set the element's new position:
      if (!(elmnt.offsetTop - pos2 >= elmnt.parentElement.clientHeight - elmnt.clientHeight)) { elmnt.style.top = `${Math.abs(elmnt.offsetTop - pos2)}px`; }
      if (!(elmnt.offsetLeft - pos1 >= elmnt.parentElement.clientWidth - elmnt.clientWidth)) elmnt.style.left = `${Math.abs(elmnt.offsetLeft - pos1)}px`;
    };
  };
};

/**
 * Esta función codifica un objeto JSON en base64.
 * @function
 * @param {Object} JSON JSON.
 * @returns {String}
 * @api
 */
export const encodeBase64 = (json) => {
  const jsonStr = JSON.stringify(json);
  const jsonB64 = window.btoa(unescape(encodeURIComponent(jsonStr)));
  return jsonB64;
};

/**
 * Esta función decodifica un objeto en base64 a un
 * objeto JSON.
 * @function
 * @param {String} base64 base64.
 * @returns {Object}
 * @api
 */
export const decodeBase64 = (base64) => {
  const json = JSON.parse(decodeURIComponent(escape(window.atob(base64.replace(' ', '+')))));
  return json;
};

/**
 * Esta función proporciona movimiento a un plugin.
 *
 * @function
 * @param {IDEE.ui.panels.Panel} panel Panel del "plugin".
 * @param {String} handleEl Elemento o selector en el que
 * comienza la interacción del arrastre.
 * @api
 */
export const draggabillyPlugin = (panel, handleEl) => {
  const htmlPanel = panel.getTemplatePanel();
  let draggable = null;
  setTimeout(() => {
    draggable = new Draggabilly(htmlPanel, {
      containment: '.m-api-idee-container',
      handle: handleEl,
    });

    if (!IDEE.utils.isNull(draggable) && !panel.isCollapsed()) {
      draggable.enable();
    }

    const closeButton = htmlPanel.querySelector('.m-panel-btn');
    if (closeButton) {
      closeButton.addEventListener('click', () => {
        if (panel.isCollapsed()) {
          htmlPanel.style.removeProperty('left');
          htmlPanel.style.removeProperty('top');
          htmlPanel.style.position = 'relative';
          draggable.disable();
        } else {
          draggable.enable();
        }
      });
    }
  }, 1000);
};

/**
 * Esta función proporciona movimiento a un dialog.
 *
 * @function
 * @param {String} element Selector del elemento a mover.
 * @param {String} handleEl Selemento del elemento iniciador del movimiento.
 * @param {String} containmentEl Selector del elemento contenedor.
 * @api
 */
export const draggabillyElement = (elem, handleEl, containmentEl = 'body') => {
  setTimeout(() => {
    const element = document.querySelector(elem);
    const containerElement = document.querySelector(containmentEl);
    if (element !== null) {
      const draggable = new Draggabilly(element, {
        containment: containerElement,
        handle: handleEl,
      });

      draggable.enable();
    }
  }, 50);
};

/**
 * Esta función devuelve las coordenadas de un elemento HTML
 * que se encuentra en el mapa (ol-overlay-container).
 *
 * @function
 * @param {String} className Clase del elemento HTML.
 * @param {Map} map Elemento mapa donde buscar el elemento.
 * @returns {Array<Number>} Posición del elemento HTML.
 * @api
 */
export const returnPositionHtmlElement = (className, map) => {
  const element = document.querySelector(`.${className}`);
  const bounding = element.getBoundingClientRect();
  // const position = [bounding.left + (bounding.width / 2), bounding.top + (bounding.height / 2)];
  // return map.getMapImpl().getCoordinateFromPixel(position);
  // ---
  const container = map.getMapImpl().getViewport().getBoundingClientRect();
  // eslint-disable-next-line no-mixed-operators
  const pixelX = bounding.left - container.left + bounding.width / 2;
  // eslint-disable-next-line no-mixed-operators
  const pixelY = bounding.top - container.top + bounding.height / 2;

  const position = map.getMapImpl().getCoordinateFromPixel([pixelX, pixelY]);

  return position;
};

/**
 * Esta funcion fusiona todos los canvas del mapa en uno solo.
 * @param {IDEE.map} map Objeto mapa.
 * @param {String} imageType Formato de imagen resultante.
 * @returns {HTMLCanvasElement} Canvas resultante.
 */
export const joinCanvas = (map, imageType = 'image/jpeg') => {
  const canvasList = map.getMapImpl().getViewport().querySelectorAll('.ol-layer canvas, canvas.ol-layer');
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const mapImpl = map.getMapImpl();
  const size = mapImpl.getSize();

  canvas.width = size[0];
  canvas.height = size[1];

  if (/jp.*g$/.test(imageType)) {
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  canvasList.forEach((c) => {
    if (c.width) {
      ctx.save();
      // opacity
      if (c.parentNode.style.opacity === '0') {
        return;
      }
      ctx.globalAlpha = parseFloat(c.parentNode.style.opacity) || 1;
      // Blend mode & filter
      ctx.globalCompositeOperation = c.parentNode.style.mixBlendMode;
      ctx.filter = c.parentNode.style.filter;
      // transform
      let tr = c.style.transform || c.style.webkitTransform;
      if (/^matrix/.test(tr)) {
        tr = tr.replace(/^matrix\(|\)$/g, '').split(',');
        tr.forEach((t, i) => {
          tr[i] = parseFloat(t);
        });
        ctx.transform(tr[0], tr[1], tr[2], tr[3], tr[4], tr[5]);
        ctx.drawImage(c, 0, 0);
      } else {
        ctx.drawImage(c, 0, 0, c.width, c.height);
      }
      ctx.restore();
    }
  });
  return canvas;
};

/**
 * Esta función devuelve una captura de pantalla del mapa en una promesa.
 * @function
 * @param {IDEE.Map} map Mapa del que se obtiene el canvas.
 * @param {String} type Formato de la imagen resultante.
 * @api
 * @returns {String} Imagen en base64 o Promesa con esta.
 */
const getImageMapReplacementWithJoin = (map, type = 'image/jpeg') => { // getImageMap and joinCanvas combined
  return new Promise((resolve) => {
    const canvasList = map.getMapImpl().getViewport().querySelectorAll('.ol-layer canvas, canvas.ol-layer, canvas.maplibregl-canvas');
    const resultFunc = (canvasResult) => {
      if (canvasResult) {
        resolve(canvasResult.toDataURL(type));
      } else {
        throw new Error('No obtenido canvas para el generado de Print');
      }
    };
    if (canvasList.length === 1) {
      resultFunc(canvasList[0]);
    } else {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      [canvas.width, canvas.height] = map.getMapImpl().getSize();
      if (/jp.*g$/.test(type)) {
        ctx.fillStyle = 'white';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      const canvasCombine = (c, opacity) => {
        if (c.width) {
          ctx.save();
          if (opacity === '0') return; // opacity

          ctx.globalAlpha = parseFloat(opacity) || 1;
          // Blend mode & filter (OPENLAYERS format, not suitable for MAPLIBRE)
          const auxParNodSty = c.parentNode.style;
          ctx.globalCompositeOperation = auxParNodSty.mixBlendMode;
          ctx.filter = auxParNodSty.filter;
          // transform (OPENLAYERS format, not suitable for MAPLIBRE)
          let tr = c.style.transform || c.style.webkitTransform;
          if (/^matrix/.test(tr)) {
            tr = tr.replace(/^matrix\(|\)$/g, '').split(',');
            tr.forEach((t, i) => {
              tr[i] = parseFloat(t);
            });
            ctx.transform(tr[0], tr[1], tr[2], tr[3], tr[4], tr[5]);
            ctx.drawImage(c, 0, 0);
          } else {
            ctx.drawImage(c, 0, 0, c.width, c.height);
          }
          ctx.restore();
        }
      };

      let checkIfKeepGoing;
      let i = 0;
      const ii = canvasList.length;
      const allMapLibre = map.getMapLibre();
      const maplibreForFunc = (ind) => {
        const auxCanvas = canvasList[ind];
        if (auxCanvas.className === 'maplibregl-canvas') { // MapLibre
          let auxMapLibre = allMapLibre.find((l) => l.type === 'MapLibre' && l.getImpl()
            .getLayer().mapLibreMap.getCanvas() === auxCanvas);
          if (auxMapLibre) {
            auxMapLibre = auxMapLibre.getImpl().getLayer().mapLibreMap;
            auxMapLibre.once('render', () => { // MapLibre render
              canvasCombine(auxCanvas, auxCanvas.style.opacity); // MapLibre opacity
              checkIfKeepGoing(1);
            });
            auxMapLibre.triggerRepaint(); // Trigger render
          } else {
            checkIfKeepGoing(1); // In case Maplibre canvas not found
          }
        } else {
          canvasCombine(auxCanvas, auxCanvas.parentNode.style.opacity); // OpenLayers opacity
          checkIfKeepGoing(1);
        }
      };
      checkIfKeepGoing = (add) => {
        i += add;
        if (i < ii) {
          maplibreForFunc(i);
        } else {
          resultFunc(canvas);
        }
      };
      checkIfKeepGoing(0); // Start with "In case canvasList.length is 0"
    }
  });
};

/**
 * Esta función devuelve una captura de pantalla del mapa.
 * @function
 * @param {IDEE.Map} map Mapa del que se obtiene el canvas.
 * @param {String} type Formato de la imagen resultante.
 * @param {HTMLCanvasElement} canva Elemento canvas.
 * @param {Boolean} isPromise Si tiene que devolver una promesa (MapLibre).
 * @api
 * @returns {String} Imagen en base64 o Promesa con la imagen en base64.
 */
export const getImageMap = (map, type = 'image/jpeg', canva = undefined, isPromise = false) => {
  if (isPromise) return getImageMapReplacementWithJoin(map, type); // Promise

  const canvas = canva || joinCanvas(map, type);
  let img = null;
  if (canvas) {
    img = canvas.toDataURL(type);
  }
  return img;
};

/**
 * Esta función copia una imagen en el portapapeles.
 * @function
 * @param {IDEE.Map} map Mapa del que se obtiene el canvas.
 * @param {HTMLCanvasElement} canva Elemento canvas.
 * @api
 */
export const copyImageClipBoard = (map, canva) => {
  const canvas = canva || joinCanvas(map, 'image/png');
  if (canvas) {
    canvas.toBlob((blob) => {
      if (blob) {
        const item = new window.ClipboardItem({ 'image/png': blob });
        window.navigator.clipboard.write([item]).then(() => {
          // eslint-disable-next-line no-console
          console.log('Image copied to clipboard');
        }).catch((err) => {
          // eslint-disable-next-line no-console
          console.error('Error copying image to clipboard:', err);
        });
      }
    });
  }
};

/**
 * Esta función detecta los enlaces en un texto.
 * @param {String} text Texto donde se detectará los enlaces.
 * @returns {Array<String>} Matriz de enlaces.
 * @function
 * @api
 */
export const findUrls = (text) => {
  const regex = /https?:\/\/[^\s"'<>]+/g;
  const matches = String(text).match(regex) || [];
  const uniqueMatches = [...new Set(matches)];

  // Regex para encontrar URLs dentro de los atributos href o src (preservando el atributo completo)
  const regexHtmlAttrs = /(?:href|src)\s*=\s*(?:"|'|)(https?:\/\/[^\s"'>]+)(?:"|'|)/g;
  const matchesHTML = String(text).match(regexHtmlAttrs) || [];
  const uniquematchesHTML = [...new Set(matchesHTML)];

  if (!uniqueMatches) return [];

  // Extraemos las URLs de array2
  const urlsArray2 = uniquematchesHTML.map((item) => item.split('=').slice(1).join('=').trim());

  // Filtramos array1, eliminando las URLs que están en array2
  const filteredArray = uniqueMatches.filter((url) => !urlsArray2.includes(url));

  // Filtrar las URLs que están dentro de etiquetas HTML
  const outsideURLs = filteredArray.concat(uniquematchesHTML).filter((url) => {
    const startIndex = text.indexOf(url);
    const beforeChar = text[startIndex - 1];
    const afterChar = text[startIndex + url.length];

    return beforeChar !== '"' && beforeChar !== "'" && afterChar !== '"' && afterChar !== "'";
  });
  return outsideURLs;
};

/**
 * Esta función transforma los enlaces a etiquetas HTML.
 * @param {String} text Texto para realizar la transformación.
 * @param {Object} pSizes Objeto con los tamaños definidos para cada tipo de contenido.
 * @function
 * @returns {String} Resultado de la transformación
 * @api
 */
export const transfomContent = (text, pSizes = {}) => {
  let content = text;
  const urls = findUrls(content);
  urls.forEach((url) => {
    const lastCharacter = url.slice(-1);
    const validCharacters = /^[a-zA-Z0-9]+$/;
    let aux = '';
    // eslint-disable-next-line no-param-reassign
    url = url.trim();
    if (!validCharacters.test(lastCharacter)) {
      aux = lastCharacter;
      // eslint-disable-next-line no-param-reassign
      url = url.slice(0, -1);
    }

    const sizes = {
      images: pSizes.images || ['120px', '75px'],
      videos: pSizes.videos || ['500px', '300px'],
      documents: pSizes.documents || ['500px', '300px'],
      audios: pSizes.audios || ['250px', '40px'],
    };

    const regexImg = /\.(jpg||jpeg|png|gif|svg)$/i;
    const regexDocument = /\.(pdf||txt|json|geojson)$/i;
    const regexVideo = /\.(mp4|mov|3gp)$/i;
    const regexAudio = /\.(mp3|ogg|ogv|wav)$/i;
    const regexHrefOrSrc = /(?:href|src)\s*=\s*['"]?(https?:\/\/[^\s"'<>]+)['"]?/i;
    if (regexHrefOrSrc.test(url)) {
      if (/href\s*=\s*/i.test(url)) {
        content = content.replaceAll(`${url}${aux}`, ` target='_blank' ${url}${aux}`);
      }
    } else if (regexImg.test(url)) {
      content = content.replaceAll(`${url}${aux}`, `</br><img src='${url}' style='max-width: ${sizes.images[0]}; max-height: ${sizes.images[1]};'/></br>${aux}`);
    } else if (regexDocument.test(url)) {
      content = content.replaceAll(`${url}${aux}`, `</br><iframe src='${url}' width='${sizes.documents[0]}' height='${sizes.documents[1]}'></iframe></br>${aux}`);
    } else if (regexVideo.test(url)) {
      content = content.replaceAll(`${url}${aux}`, `</br><video style='max-width: ${sizes.videos[0]}; max-height: ${sizes.videos[1]}' controls><source src='${url}'>
        <p>${getValue('exception').browser_video}</p></video></br>${aux}`);
    } else if (regexAudio.test(url)) {
      content = content.replaceAll(`${url}${aux}`, `</br><audio style='max-width: ${sizes.audios[0]}; max-height: ${sizes.audios[1]}'controls><source src='${url}'>${getValue('exception').browser_audio}</audio></br>${aux}`);
    } else {
      content = content.replaceAll(`${url}${aux}`, `<a target='blank' href=${url}>${url}</a>${aux}`);
    }
  });
  return content;
};

/**
 * Esta función ordena el bbox dependiendo del sistema de referencia.
 * @param {Object} bbox Bbox.
 * @param {String} epsg EPSG del bbox.
 * @function
 * @returns {Array} Bbox.
 * @api
 */
export const ObjectToArrayExtent = (bbox, epsg) => {
  const { def } = IDEE.impl.ol.js.projections.getSupportedProjs()
    .find((proj) => proj.codes.includes(epsg));

  const typeCoordinates = def.includes('+proj=longlat');

  if (typeCoordinates) {
    return [bbox.y.min, bbox.x.min, bbox.y.max, bbox.x.max];
  }
  return [bbox.x.min, bbox.y.min, bbox.x.max, bbox.y.max];
};

/**
 * Este método determina el sistema operativo móvil.
 *
 * @function
 * @public
 * @returns {String} El sistema operativo móvil detectado ('iOS', 'Android',
 * 'Windows Phone', or 'unknown').
 * @api
 */
export const getSystem = () => {
  const userAgent = window.navigator.userAgent || window.navigator.vendor || window.opera;
  let env = 'unknown';
  if (/android/i.test(userAgent)) {
    env = 'android';
  }

  if (/iPad|iPhone|iPod/.test(userAgent) && !window.MSStream) {
    env = 'ios';
  }

  return env;
};

/**
 * Este método recupera la información descriptiva del servicio WMTS.
 *
 * @function
 * @public
 * @param {String} url URL del servicio WMTS (debe incluir el parámetro service=WMTS y
 *  request=GetCapabilities).
 * @returns {Promise<Object>} Promesa que se resuelve con un objeto que contiene
 *  las capacidades del servicio WMTS.
 * @api
 */
export const getWMTSCapabilities = (url) => {
  return getImplWMTSCapabilities(url);
};

/**
 * Este método reproyecta unas coordenadas de un sistema de referencia a otro.
 *
 * @ublic
 * @function
 * @param {Array<number>} coordinates Coordenadas a reproyectar.
 * @param {String} sourceProj EPSG del sistema de referencia de origen.
 * @param {String} destProj EPSG del sistema de referencia de destino.
 * @returns {Array<number>} Coordenadas reproyectadas.
 * @api
 */
export const reproject = (coordinates, sourceProj, destProj) => {
  return reproj(coordinates, sourceProj, destProj);
};

/**
 * Este método convierte una cadena WKT (Well-Known Text) de un sistema de
 * referencia de coordenadas (CRS) en un objeto JSON estructurado,
 * interpretando correctamente jerarquías, claves repetidas y valores anidados.
 *
 * - Si una clave aparece varias veces (como MEMBER), se agrupa en un array.
 * - Si un valor no tiene clave explícita, se asigna a "name".
 * - Si hay dos valores simples, se convierten en un objeto { clave: valor }.
 * - Si hay un solo valor, se devuelve directamente.
 *
 * @public
 * @function
 * @param {String} wkt Cadena WKT que representa un sistema de referencia de coordenadas.
 * @returns {Object} Objeto JSON estructurado equivalente al WKT.
 * @api
 */
export const parseCRSWKTtoJSON = (wkt) => {
  const tokens = wkt.match(/"[^"]*"|[[\],]|[^\s[\],]+/g);
  let index = 0;

  const parseValue = (token) => {
    if (token.startsWith('"') && token.endsWith('"')) {
      return token.slice(1, -1);
    }

    if (!Number.isNaN(Number(token))) {
      return Number(token);
    }

    return token;
  };

  const parseArrayOrObject = (parentKey) => {
    const values = [];
    let hasNested = false;

    while (index < tokens.length) {
      const token = tokens[index];

      if (token === ']') {
        index += 1;
        break;
      }

      if (token === ',') {
        index += 1;
      }

      if (tokens[index + 1] === '[') {
        const key = tokens[index];
        index += 2; // skip key and '['
        const value = parseArrayOrObject(key);
        values.push({ [key]: value });
        hasNested = true;
      } else {
        const value = parseValue(tokens[index]);
        index += 1;
        values.push(value);
      }
    }

    if (!hasNested) {
      if (values.length === 1) return values[0];
      if (values.length === 2 && typeof values[0] !== 'object') {
        return { [values[0]]: values[1] };
      }
      return values;
    }

    const obj = {};

    if (values.length > 0 && typeof values[0] !== 'object') {
      obj.name = values.shift();
    }

    values.forEach((item) => {
      if (typeof item === 'object' && !Array.isArray(item)) {
        const [key] = Object.keys(item);
        const value = item[key];

        if (Object.prototype.hasOwnProperty.call(obj, key)) {
          if (!Array.isArray(obj[key])) {
            obj[key] = [obj[key]];
          }
          obj[key].push(value);
        } else {
          obj[key] = value;
        }
      }
    });

    return obj;
  };

  const parseRoot = () => {
    const key = tokens[index];
    index += 2; // skip key and '['
    const value = parseArrayOrObject(key);
    return { [key]: value };
  };

  return parseRoot();
};

/**
 * Esta función filtra una lista html en base al valor del input.
 *
 * @param {String} inputId ID del input que contiene el filtro.
 * @param {String} listId ID de la lista que se va a filtrar.
 * @function
 * @api
 */
export const filterList = (inputId, listId) => {
  const input = document.getElementById(inputId);
  const filter = input.value.toUpperCase();
  const ul = document.getElementById(listId);
  const li = ul.getElementsByTagName('li');

  for (let i = 0; i < li.length; i += 1) {
    const a = li[i].getElementsByTagName('a')[0];
    if (!a.hasAttribute('disabled')) {
      const txtValue = a.textContent || a.innerText;
      if (txtValue.toUpperCase().indexOf(filter) > -1) {
        li[i].style.display = '';
      } else {
        li[i].style.display = 'none';
      }
    }
  }
};

/**
 * Esta función carga un SVG desde la URL de un plugin
 *
 * @public
 * @param {String} iconName Nombre del icono
 * @param {HTMLElement} domElement Elemento DOM donde se cargará el SVG
 * @function
 * @api
 */
export const loadSvgByUrl = (iconName, domElement) => {
  const existingSvgs = domElement.querySelectorAll('svg');
  existingSvgs.forEach((svg) => svg.remove());
  const url = `https://componentes.idee.es/estaticos/Simbologia/svg/icons_cota/${iconName}.svg`;
  fetch(url)
    .then((response) => response.text())
    .then((svgContent) => {
      // eslint-disable-next-line no-param-reassign
      domElement.innerHTML += svgContent;
    });
};

/**
 * Convierte una cadena base64 a un Uint8Array.
 * @param {*} base64 cadena base64 a convertir.
 * @returns {Uint8Array} El Uint8Array resultante de la conversión.
 * @function
 * @api
 */
export function decodeBase64Utf8(base64) {
  try {
    const binary = atob(base64);
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    const decoded = new TextDecoder('utf-8').decode(bytes);
    return decoded;
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error('Error al decodificar base64:', error);
    throw error;
  }
}

/**
 * Intelligently parses a value based on its content.
 * Supports: boolean, number, JSON (object/array), base64-encoded values, and strings.
 * If a value starts with 'base64~', it will be decoded and recursively parsed.
 * Values starting with 'deflate~' are base64 of a deflate-compressed UTF-8 text.
 * @private
 * @function
 * @param {string} rawValue The raw value to parse.
 * @param {string} paramKey The parameter key for error messages.
 * @param {string} objectName The name of the object that contains de param for error messages.
 * @returns {*} Parsed value with detected type.
 */
const parseValueByType = (rawValue, paramKey, objectName) => {
  if (!rawValue) return rawValue;
  const value = rawValue.trim();
  if (value.startsWith('base64~') || value.startsWith('deflate~')) {
    try {
      const compressed = value.startsWith('deflate~');
      const encoded = value.substring(compressed ? 8 : 7).replace(/ /g, '+');
      const decoded = compressed
        ? inflate(Uint8Array.from(window.atob(encoded), (char) => char.charCodeAt(0)), { to: 'string' })
        : decodeBase64Utf8(encoded);
      return parseValueByType(decoded, paramKey, objectName);
    } catch (e) {
      dialog.error(getValue('exception').parseParamError
        .replace('{param}', paramKey)
        .replace('{name}', objectName)
        .replace('{error}', getValue('exception').invalidBase64Encoding));
      return null;
    }
  }

  const trimmed = value.trim();
  if (trimmed.startsWith("'") && trimmed.endsWith("'")) {
    return value.substring(1, value.length - 1);
  }

  if (value === 'true') {
    return true;
  }

  if (value === 'false') {
    return false;
  }

  if (value !== '') {
    const numValue = Number(value);
    if (!Number.isNaN(numValue)) {
      return numValue;
    }
  }

  if ((trimmed.startsWith('[') && trimmed.endsWith(']')) || (trimmed.startsWith('{') && trimmed.endsWith('}'))) {
    try {
      return JSON.parse(trimmed);
    } catch (e) {
      dialog.error(getValue('exception').parseParamError
        .replace('{param}', paramKey)
        .replace('{name}', objectName)
        .replace('{error}', getValue('exception').invalidJsonFormat));
      return value;
    }
  }

  return value;
};

/**
 * Parses parameters from a string with automatic type detection.
 * No longer requires allowedAttributes - intelligently detects types from values.
 * Supports: boolean (true/false), numbers, JSON (objects/arrays),
 * base64-encoded values, and strings.
 * Base64 encoding is indicated by 'base64~' prefix.
 *
 * Default separators: semicolon (;) for fields, equals (=) for key-value pairs.
 * These separators are chosen to minimize conflicts with JSON syntax.
 *
 * @function
 * @param {string} stringToParse The string to parse (e.g., "collapsed=false;position=right").
 * @param {string} objectName The name of the object for error messages.
 * @param {string} fieldSeparator Separator for fields (default ';').
 * @param {string} keyValueSeparator Separator for key-value pairs (default '=').
 * @returns {Object} Parsed options object.
 */
export const parseUrlParams = (stringToParse, objectName, fieldSeparator = ';', keyValueSeparator = '=') => {
  const result = {};
  if (!stringToParse) return result;

  const fields = stringToParse.split(fieldSeparator);
  fields.forEach((field) => {
    const index = field.indexOf(keyValueSeparator);
    if (index !== -1) {
      const key = field.substring(0, index);
      const rawValue = field.substring(index + keyValueSeparator.length);
      if (key && rawValue) {
        result[key] = parseValueByType(rawValue, key, objectName);
      }
    }
  });
  return result;
};

/**
 * Codifica un valor para que parseValueByType lo recupere con su mismo tipo.
 *
 * @function
 * @param {*} value Valor que se quiere codificar.
 * @returns {String|undefined} Valor codificado; undefined si no es serializable.
 */
const serializeValueByType = (value) => {
  const toBase64 = (text) => {
    const encoded = `base64~${window.btoa(unescape(encodeURIComponent(text)))}`;
    if (text.length < 512) {
      return encoded;
    }
    let binary = '';
    deflate(text).forEach((byte) => {
      binary += String.fromCharCode(byte);
    });
    const compressed = `deflate~${window.btoa(binary)}`;
    return compressed.length < encoded.length ? compressed : encoded;
  };
  let serialized;
  if (isBoolean(value) || (isNumber(value) && Number.isFinite(value))) {
    serialized = String(value);
  } else if (isString(value)) {
    const isPlain = value === value.trim() && !/[;,*!]/.test(value)
      && !/^(\[|\{|'|base64~|deflate~)/.test(value);
    const isAmbiguous = value === 'true' || value === 'false' || !Number.isNaN(Number(value));
    if (!isPlain) {
      serialized = toBase64(`'${value}'`);
    } else {
      serialized = isAmbiguous ? `'${value}'` : value;
    }
  } else if (isArray(value)
    || (isObject(value) && Object.getPrototypeOf(value) === Object.prototype)) {
    try {
      serialized = toBase64(JSON.stringify(value, (key, nested) => {
        const prototype = isObject(nested) && !isArray(nested) && Object.getPrototypeOf(nested);
        if (prototype && prototype !== Object.prototype) {
          throw new TypeError(`${key} is not serializable`);
        }
        return nested;
      }));
    } catch (e) {
      serialized = undefined;
    }
  }
  return serialized;
};

/**
 * Genera una cadena de parámetros nombrados.
 * Se omiten los valores vacíos o no serializables.
 *
 * @function
 * @param {Object} params Parámetros.
 * @param {string} fieldSeparator Separador de campos.
 * @param {string} keyValueSeparator Separador entre clave y valor.
 * @returns {String} Cadena de parámetros.
 * @api
 */
export const serializeUrlParams = (params, fieldSeparator = ';', keyValueSeparator = '=') => {
  return Object.keys(params || {})
    .filter((key) => !isNullOrEmpty(params[key]))
    .map((key) => [key, serializeValueByType(params[key])])
    .filter(([, value]) => !isUndefined(value))
    .map(([key, value]) => `${key}${keyValueSeparator}${value}`)
    .join(fieldSeparator);
};

/**
 * Devuelve una clave que identifica los recursos de un conjunto de cadenas REST de capas
 *
 * @function
 * @param {Array<String>} restLayers Cadenas REST de las capas.
 * @returns {String} Clave de los recursos.
 * @api
 */
export const getRestLayerResourceKey = (restLayers) => {
  const presentation = ['legend', 'visibility', 'opacity', 'displayInLayerSwitcher', 'isBase', 'transparent', 'format'];
  const isRestLayer = (value) => isString(value) && /^\w+\*/.test(value);
  const sortKeys = (value) => {
    if (isArray(value)) return value.map(sortKeys);
    if (isObject(value)) {
      return Object.keys(value).sort()
        .reduce((sorted, key) => ({ ...sorted, [key]: sortKeys(value[key]) }), {});
    }
    return value;
  };
  const resources = (values) => values.flatMap((restLayer) => {
    if (!isRestLayer(restLayer)) return [restLayer];
    const index = restLayer.indexOf('*');
    const type = restLayer.substring(0, index);
    const params = restLayer.substring(index + 1);
    if (!/^\w+=/.test(params)) return [{ type, params }];
    const parsed = parseUrlParams(params, type);
    if (isArray(parsed.layers) && parsed.layers.length > 0 && parsed.layers.every(isRestLayer)) {
      return resources(parsed.layers);
    }
    presentation.forEach((key) => delete parsed[key]);
    return [sortKeys({ type, ...parsed })];
  });
  return JSON.stringify(resources(restLayers));
};

/**
 * Copia las variables CSS de los tokens de diseño (--idee-*) del documento actual
 * en otro documento, por ejemplo una ventana abierta con window.open.
 *
 * @function
 * @param {Document} targetDocument Documento de destino.
 * @api
 */
export const copyDesignTokenCssVariables = (targetDocument) => {
  const variables = readDesignTokenCssVariables(document);
  Object.keys(variables).forEach((name) => {
    targetDocument.documentElement.style.setProperty(name, variables[name]);
  });
};

/**
 * Este comentario no se verá, es necesario incluir
 * una exportación por defecto para que el compilador
 * muestre las funciones.
 *
 * Esto se produce por al archivo normaliza-exports.js
 * @api stable
 */
export default {};
