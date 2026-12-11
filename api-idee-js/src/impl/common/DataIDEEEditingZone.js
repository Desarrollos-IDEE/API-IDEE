/**
 * Carga de la zona de una sesión de edición de DataIDEE, común a las implementaciones
 * OpenLayers y Cesium: lee las páginas del servicio dentro de una extensión siguiendo los
 * enlaces next validados, respeta el intervalo entre lecturas y comprueba los límites de
 * la sesión (objetos, coordenadas, bytes, tipos de geometría e identificadores).
 *
 * @module IDEE/impl/common/DataIDEEEditingZone
 */
import exceptionMessage from './exceptionMessage';
import { CONTEXT_TOKEN_PARAMETER } from './DataIDEEContextToken';

/**
 * Carga los objetos GeoJSON de una zona de edición.
 *
 * El límite de la capa acota la zona, que entonces puede quedar incompleta. Sin límite, o
 * con uno mayor que el presupuesto de la sesión, se carga la zona entera y se rechaza una
 * zona mayor que el presupuesto.
 *
 * @param {Object} options Opciones.
 * @param {function(Number): String} options.createItemsUrl URL de los objetos de la
 * colección para un tamaño de página.
 * @param {Array<Number>} options.bbox Extensión de la zona en EPSG:4326.
 * @param {Number|String} [options.layerLimit] Límite de objetos de la capa.
 * @param {Object} options.limits Límites de la sesión (pageSize, maxFeatures,
 * maxCoordinates, maxBytes).
 * @param {Number} options.readThrottleMs Intervalo mínimo entre lecturas (ms).
 * @param {function(String): Promise<String>} options.decorateUrl Añade el token de contexto.
 * @param {function(): String|undefined} options.getToken Token de autenticación.
 * @returns {Promise<{documents: Array<Object>, complete: Boolean}>} Objetos GeoJSON y si la
 * zona está completa.
 */
export default async function loadEditingZone({
  createItemsUrl, bbox, layerLimit, limits, readThrottleMs, decorateUrl, getToken,
}) {
  const limit = Number(layerLimit);
  const loadLimit = Number.isInteger(limit) && limit > 0
    && limit <= limits.maxFeatures ? limit : null;
  const pageSize = loadLimit ? Math.min(limits.pageSize, loadLimit) : limits.pageSize;
  let complete = true;
  const collectionUrl = createItemsUrl(pageSize);
  const seen = new Set();
  let nextUrl = new URL(collectionUrl, window.location?.href || 'http://localhost/');
  nextUrl.searchParams.set('bbox', bbox.join(','));
  nextUrl.searchParams.set('limit', String(pageSize));
  const documents = [];
  let bytes = 0;
  let coordinates = 0;
  let lastPageStarted = 0;
  // Each validated next link determines the following page, so requests stay sequential.
  // eslint-disable-next-line no-await-in-loop
  while (nextUrl) {
    if (seen.has(nextUrl.href)) throw new Error(exceptionMessage('dataidee_pagination_repeated'));
    seen.add(nextUrl.href);
    const expectedCollection = new URL(collectionUrl);
    const normalizedPath = (pathname) => pathname.split('/').map((part) => {
      try { return decodeURIComponent(part); } catch (error) { return part; }
    }).join('/').replace(/\/$/, '');
    const expectedPath = normalizedPath(expectedCollection.pathname);
    const nextPath = normalizedPath(nextUrl.pathname);
    const validPath = nextPath === expectedPath || nextPath.startsWith(`${expectedPath}/`);
    if (nextUrl.origin !== expectedCollection.origin || !validPath) {
      throw new Error(exceptionMessage('dataidee_pagination_escaped'));
    }
    const pageUrl = new URL(nextUrl.href);
    const ticket = window.IDEE?.config?.TICKET;
    if (ticket) pageUrl.searchParams.set('ticket', ticket);
    const waitMs = Math.max(0, readThrottleMs - (Date.now() - lastPageStarted));
    if (waitMs > 0) {
      // Honor the configured read interval while following pages sequentially.
      // eslint-disable-next-line no-await-in-loop
      await new Promise((resolve) => {
        window.setTimeout(resolve, waitMs);
      });
    }
    lastPageStarted = Date.now();
    // eslint-disable-next-line no-await-in-loop
    const response = await window.fetch(await decorateUrl(pageUrl.href), {
      cache: 'no-store',
      headers: {
        Accept: 'application/geo+json, application/json',
        ...(getToken() ? { Authorization: `Bearer ${getToken()}` } : {}),
      },
    });
    if (!response.ok) throw new Error(exceptionMessage('dataidee_edit_preparation_failed', { status: response.status }));
    // eslint-disable-next-line no-await-in-loop
    const text = await response.text();
    bytes += new Blob([text]).size;
    if (bytes > limits.maxBytes) {
      throw new Error(exceptionMessage('dataidee_edit_size_limit'));
    }
    const page = JSON.parse(text);
    if (page.type !== 'FeatureCollection' || !Array.isArray(page.features)) {
      throw new Error(exceptionMessage('dataidee_incomplete_page'));
    }
    const next = page.links?.find((link) => link.rel === 'next')?.href;
    const pageFeatures = loadLimit
      ? page.features.slice(0, loadLimit - documents.length) : page.features;
    const reachedLimit = loadLimit !== null
      && documents.length + pageFeatures.length >= loadLimit;
    if (reachedLimit && (pageFeatures.length < page.features.length || next)) {
      complete = false;
    }
    documents.push(...pageFeatures);
    if (documents.length > limits.maxFeatures) {
      throw new Error(exceptionMessage('dataidee_edit_feature_limit'));
    }
    const count = (value) => {
      if (!Array.isArray(value)) return 0;
      if (typeof value[0] === 'number') return 1;
      return value.reduce((sum, part) => sum + count(part), 0);
    };
    const supportedGeometry = new Set([
      'Point', 'MultiPoint', 'LineString', 'MultiLineString', 'Polygon', 'MultiPolygon',
    ]);
    if (pageFeatures.some((feature) => !supportedGeometry.has(feature.geometry?.type))) {
      throw new Error(exceptionMessage('dataidee_edit_geometry_type'));
    }
    const oversizedFeature = pageFeatures.find((feature) => (
      count(feature.geometry?.coordinates) > limits.maxCoordinates
      || new Blob([JSON.stringify(feature)]).size > limits.maxBytes
    ));
    if (oversizedFeature) {
      throw new Error(exceptionMessage('dataidee_edit_feature_budget'));
    }
    coordinates += pageFeatures.reduce((sum, feature) => (
      sum + count(feature.geometry?.coordinates)
    ), 0);
    if (coordinates > limits.maxCoordinates) {
      throw new Error(exceptionMessage('dataidee_edit_coordinate_limit'));
    }
    if (next && !reachedLimit) {
      nextUrl = new URL(next, nextUrl);
      nextUrl.searchParams.delete(CONTEXT_TOKEN_PARAMETER);
      const initialUrl = new URL(collectionUrl);
      const pageTarget = nextUrl;
      initialUrl.searchParams.forEach((value, key) => {
        if (!['offset', 'page'].includes(key)) pageTarget.searchParams.set(key, value);
      });
    } else nextUrl = null;
  }
  return { documents, complete };
}
