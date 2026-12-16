/**
 * @module IDEE/impl/control/MeasureArea
 */
import FacadeMeasure from 'IDEE/control/Measure';
import FacadeMeasureLength from 'IDEE/control/MeasureLength';
import { HELP_KEEP_MESSAGE } from 'IDEE/control/MeasureArea';
import Measure from './Measure';

// radio medio de la esfera usado por ol/sphere (mismo resultado que en OpenLayers)
const EARTH_RADIUS = 6371008.8;
const toRadians = (degrees) => (degrees * Math.PI) / 180;

/**
 * @classdesc
 * Hereda de {@link module:IDEE/impl/control/Measure|Measure}.
 * Control especializado para medir áreas sobre el globo en Cesium 3D.
 * El área se calcula sobre la esfera de radio medio terrestre, igual que
 * `ol/sphere` en la implementación de OpenLayers.
 *
 * @property {string} helpMsg_ Mensaje de ayuda para comenzar a medir.
 * @property {string} helpMsgContinue_ Mensaje de ayuda para continuar dibujando.
 *
 * @api stable
 * @extends {module:IDEE/impl/control/Measure}
 */
class MeasureArea extends Measure {
  constructor() {
    super('Polygon');

    /**
     * Mensaje de ayuda.
     * @private
     * @type {string}
     */
    this.helpMsg_ = FacadeMeasure.HELP_MESSAGE;

    /**
     * Mensaje de ayuda al continuar dibujando.
     * @private
     * @type {string}
     */
    this.helpMsgContinue_ = HELP_KEEP_MESSAGE;
  }

  /**
   * Calcula el área (m²) de un polígono.
   *
   * @public
   * @param {Array<Array<number>>} coordinates Coordenadas [lon, lat] en grados.
   * @return {number} Área en metros cuadrados.
   */
  calculateArea(coordinates) {
    if (coordinates.length < 3) return 0;
    let sum = 0;
    for (let i = 0; i < coordinates.length; i += 1) {
      const p1 = coordinates[i];
      const p2 = coordinates[(i + 1) % coordinates.length];
      sum += toRadians(p2[0] - p1[0])
        * (2 + Math.sin(toRadians(p1[1])) + Math.sin(toRadians(p2[1])));
    }
    return Math.abs((sum * EARTH_RADIUS * EARTH_RADIUS) / 2);
  }

  /**
   * Devuelve el texto con el área del polígono.
   *
   * @public
   * @param {Array<Array<number>>} coordinates Coordenadas [lon, lat] en grados.
   * @return {string} Área en m², ha o km².
   * @api stable
   */
  formatGeometry(coordinates) {
    const area = this.calculateArea(coordinates);
    if (area <= 10000) {
      return `${this.formatNumber(Math.round(area * 100) / 100)} m<sup>2</sup>`;
    }
    if (area <= 1000000) {
      return `${this.formatNumber(Math.round((area / 10000) * 10000) / 10000)} ha`;
    }
    return `${this.formatNumber(Math.round((area / 1000000) * 10000) / 10000)} km<sup>2</sup>`;
  }

  /**
   * This function returns coordinates to tooltip: punto interior del polígono
   * (mismo criterio que `getInteriorPoint` de OL: punto medio del tramo más ancho
   * de la línea horizontal que pasa por el centro de la extensión).
   * @public
   * @param {Array<Array<number>>} coordinates Coordenadas [lon, lat] en grados.
   * @return {Array<number>} Coordenada [lon, lat] donde anclar el tooltip.
   * @api stable
   */
  getTooltipCoordinate(coordinates) {
    const ys = coordinates.map((c) => c[1]);
    const y = (Math.min(...ys) + Math.max(...ys)) / 2;

    const xs = [];
    for (let i = 0; i < coordinates.length; i += 1) {
      const a = coordinates[i];
      const b = coordinates[(i + 1) % coordinates.length];
      if ((a[1] <= y && b[1] > y) || (b[1] <= y && a[1] > y)) {
        xs.push(a[0] + (((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1])));
      }
    }
    xs.sort((m, n) => m - n);

    let best = null;
    for (let i = 0; i + 1 < xs.length; i += 2) {
      if (best === null || xs[i + 1] - xs[i] > best[1] - best[0]) {
        best = [xs[i], xs[i + 1]];
      }
    }
    if (best === null) {
      return [coordinates[0][0], y];
    }
    return [(best[0] + best[1]) / 2, y];
  }

  /**
   * @inheritdoc
   * @public
   * @api stable
   */
  activate() {
    const measureLength = this.facadeMap_.getControls().find((control) => {
      return (control instanceof FacadeMeasureLength);
    });

    if (measureLength) {
      measureLength.deactivate();
    }

    super.activate();
    this.element.classList.add('activated');
  }

  /**
   * Formatea un número con "." de millares y "," decimal.
   *
   * @public
   * @param {number} number Número.
   * @return {string} Número formateado.
   */
  formatNumber(number) {
    /* eslint-disable newline-per-chained-call */
    return `${number}`.replace(/\d(?=(\d{3})+\.)/g, '$&*').split('.').join(',').split('*').join('.');
  }
}

export default MeasureArea;
