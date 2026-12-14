/**
 * Composición del gestor de organización de GeoPackages de visor con las dependencias
 * reales de la API (IDEE, fetch, document, avisos e i18n del plugin).
 */
import GeoPackageLayoutManager from './geopackagelayoutmanager';
import RangeLegendRenderer from './rangelegend';
import { getValue } from '../i18n/language';

/**
 * Duración de los avisos, en milisegundos.
 * @const
 * @type {Number}
 */
const NOTICE_TIME = 6000;

/**
 * Descarga un JSON directamente (el servidor del catálogo debe admitir CORS), sin el
 * proxy de la API.
 * @param {String} url URL.
 * @returns {Promise<*>} JSON; rechaza si la respuesta no es correcta.
 */
const getJSON = (url) => window.fetch(url).then((response) => {
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}: ${url}`);
  }
  return response.json();
});

/**
 * Sustituye las variables {{nombre}} de un texto.
 * @param {String} text Texto.
 * @param {Object<String, *>} [vars={}] Variables.
 * @returns {String} Texto con las variables sustituidas.
 */
const interpolate = (text, vars = {}) => Object.entries(vars)
  .reduce((result, [key, value]) => result.split(`{{${key}}}`).join(String(value)), String(text || ''));

/**
 * Crea el gestor de organización de GeoPackages de visor de un mapa.
 * @param {IDEE.Map} map Mapa.
 * @param {Object} options Opciones.
 * @param {function(): void} options.onChange Repinta la tabla de contenidos.
 * @param {Number} [options.order] Orden de los avisos (accesibilidad).
 * @returns {GeoPackageLayoutManager} Gestor sin iniciar.
 */
const createLayoutManager = (map, { onChange, order }) => {
  const legendRenderer = new RangeLegendRenderer(document);
  return new GeoPackageLayoutManager({
    map,
    events: {
      ADDED_GEOPACKAGE: IDEE.evt.ADDED_GEOPACKAGE,
      REMOVED_LAYER: IDEE.evt.REMOVED_LAYER,
      LOAD: IDEE.evt.LOAD,
    },
    createSection: (sectionOptions) => new IDEE.layer.Section(sectionOptions),
    createGeneric: (styleOptions) => new IDEE.style.Generic(styleOptions),
    getJSON,
    renderLegend: (entries) => legendRenderer.render(entries),
    notify: (message) => IDEE.toast.warning(message, order, NOTICE_TIME),
    report: (message, detail) => window.console.warn(message, detail),
    translate: (key, vars) => interpolate(getValue(`geopackage_layout.${key}`), vars),
    onChange,
  });
};

export default createLayoutManager;
