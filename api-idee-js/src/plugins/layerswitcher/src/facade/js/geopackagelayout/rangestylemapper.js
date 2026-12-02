/**
 * Conversión de las entradas del catálogo de estilos de los GeoPackages de visor a
 * opciones de IDEE.style.Generic. Sin dependencias de la API.
 *
 * Formato del catálogo (parámetros de las tramas de ol-ext, que son las de la API):
 * - stroke: { color, width, lineDash, angle }. angle no tiene efecto en un trazo.
 * - fill: { color } o, con trama, { pattern, color, angle, size, spacing }, donde color
 *   es el color de la trama. fill.text (letra repetida) se representa con su color.
 * - image: { name, radius, color } para los puntos.
 */

/**
 * Radio mínimo y por defecto de los puntos, en píxeles.
 * @const
 * @type {{min: Number, fallback: Number}}
 */
export const POINT_RADIUS = Object.freeze({ min: 4, fallback: 5 });

const RGBA = /^rgba\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*\)$/i;

/**
 * Número finito.
 * @param {*} value Valor.
 * @returns {Number|null} Número o null.
 */
const toNumber = (value) => {
  const number = typeof value === 'number' ? value : Number.NaN;
  return Number.isFinite(number) ? number : null;
};

/**
 * Número mayor que cero, o el valor por defecto.
 * @param {*} value Valor.
 * @param {Number} fallback Valor por defecto.
 * @returns {Number} Número.
 */
const positive = (value, fallback) => {
  const number = toNumber(value);
  return number !== null && number > 0 ? number : fallback;
};

/**
 * Separa un color en color y opacidad. IDEE.style.Generic aplica opacity sobre el
 * color y vale 1 por defecto, así que el alfa de rgba() se perdería si no se separa.
 * @param {*} value Color CSS.
 * @returns {{color: String, opacity: Number}|null} Color y opacidad, o null si no hay
 * color.
 */
export const parseColor = (value) => {
  const text = typeof value === 'string' ? value.trim() : '';
  const match = RGBA.exec(text);
  let result = null;
  if (match) {
    const alpha = Math.min(1, Math.max(0, Number(match[4])));
    result = { color: `rgb(${match[1]},${match[2]},${match[3]})`, opacity: alpha };
  } else if (text !== '') {
    result = { color: text, opacity: 1 };
  }
  return result;
};

/**
 * Trazo.
 * @param {Object} stroke Trazo del catálogo.
 * @returns {Object|null} Opciones de trazo o null si no hay color.
 */
const mapStroke = (stroke) => {
  const parsed = parseColor(stroke?.color);
  let result = null;
  if (parsed) {
    result = { ...parsed, width: positive(stroke.width, 1) };
    const dash = Array.isArray(stroke.lineDash)
      ? stroke.lineDash.map(toNumber).filter((value) => value !== null && value >= 0) : [];
    if (dash.length > 0) {
      result.linedash = dash;
    }
  }
  return result;
};

/**
 * Relleno: color o trama. El color de una trama es el de sus líneas o puntos; la
 * trama no lleva fondo, como en el catálogo.
 * @param {Object} fill Relleno del catálogo.
 * @returns {Object|null} Opciones de relleno o null si no hay color ni trama.
 */
const mapFill = (fill) => {
  const parsed = parseColor(fill?.color);
  const patternName = typeof fill?.pattern === 'string' && !fill.text ? fill.pattern.trim() : '';
  let result = null;
  if (patternName !== '') {
    const pattern = { name: patternName.toLowerCase() };
    if (parsed) {
      pattern.color = parsed.color;
      pattern.opacity = parsed.opacity;
    }
    if (toNumber(fill.angle) !== null && fill.angle !== 0) {
      pattern.rotation = fill.angle;
    }
    if (toNumber(fill.size) !== null && fill.size > 0) {
      pattern.size = fill.size;
    }
    if (toNumber(fill.spacing) !== null && fill.spacing > 0) {
      pattern.spacing = fill.spacing;
    }
    result = { pattern };
  } else if (parsed) {
    result = { ...parsed };
  }
  return result;
};

/**
 * Quita las claves con valor null.
 * @param {Object} object Objeto.
 * @returns {Object|null} Objeto sin nulos, o null si queda vacío.
 */
const compact = (object) => {
  const entries = Object.entries(object).filter(([, value]) => value !== null);
  return entries.length > 0 ? Object.fromEntries(entries) : null;
};

/**
 * Opciones de polígono de una entrada _polygons.
 * @param {Object} entry Entrada.
 * @returns {Object|null} Opciones o null.
 */
export const mapPolygonEntry = (entry) => compact({
  fill: mapFill(entry?.fill),
  stroke: mapStroke(entry?.stroke),
});

/**
 * Opciones de línea de una entrada _lines.
 * @param {Object} entry Entrada.
 * @returns {Object|null} Opciones o null.
 */
export const mapLineEntry = (entry) => compact({ stroke: mapStroke(entry?.stroke) });

/**
 * Opciones de punto de una entrada _points: un círculo del color y radio del símbolo.
 * El nombre del símbolo (iconos de Maki) no se representa.
 * @param {Object} entry Entrada.
 * @returns {Object|null} Opciones o null.
 */
export const mapPointEntry = (entry) => {
  const parsed = parseColor(entry?.image?.color);
  return parsed ? {
    radius: Math.max(POINT_RADIUS.min, positive(entry.image.radius, POINT_RADIUS.fallback)),
    fill: { ...parsed },
    stroke: { color: parsed.color, opacity: 1, width: 1 },
  } : null;
};

/**
 * Color representativo de unas opciones: el del relleno, el de su trama o el del trazo.
 * @param {Object|null} options Opciones de polígono, línea o punto.
 * @returns {{color: String, opacity: Number}|null} Color o null.
 */
const representativeColor = (options) => {
  const fill = options?.fill;
  const source = [fill, fill?.pattern, options?.stroke]
    .find((candidate) => typeof candidate?.color === 'string');
  return source ? { color: source.color, opacity: source.opacity ?? 1 } : null;
};

/**
 * Convierte las variantes de un estilo en opciones de IDEE.style.Generic. Si falta la
 * variante de un tipo de geometría se deriva de las otras (trazo y color), para que
 * ninguna entidad de ese código quede con el estilo por defecto.
 * @param {{polygons: Object|null, lines: Object|null, points: Object|null}} variants
 * Variantes del catálogo.
 * @returns {{options: {polygon: Object, line: Object, point: Object},
 * primary: String}|null} Opciones, tipo de geometría de la variante principal
 * (polygons, lines o points) para la leyenda, o null si no hay ninguna variante
 * utilizable.
 */
export const mapStyleVariants = (variants) => {
  const mapped = {
    polygons: variants?.polygons ? mapPolygonEntry(variants.polygons) : null,
    lines: variants?.lines ? mapLineEntry(variants.lines) : null,
    points: variants?.points ? mapPointEntry(variants.points) : null,
  };
  const primary = ['polygons', 'lines', 'points'].find((geometry) => mapped[geometry] !== null);
  let result = null;
  if (primary !== undefined) {
    const baseStroke = mapped.polygons?.stroke || mapped.lines?.stroke
      || mapped.points?.stroke || null;
    const baseColor = representativeColor(mapped[primary]);
    const derivedStroke = baseStroke || { ...baseColor, width: 1 };
    const options = {
      polygon: mapped.polygons || { stroke: { ...derivedStroke } },
      line: mapped.lines || { stroke: { ...derivedStroke } },
      point: mapped.points || {
        radius: POINT_RADIUS.fallback,
        fill: { ...baseColor },
        stroke: { color: derivedStroke.color, opacity: derivedStroke.opacity, width: 1 },
      },
    };
    result = { options: JSON.parse(JSON.stringify(options)), primary };
  }
  return result;
};
