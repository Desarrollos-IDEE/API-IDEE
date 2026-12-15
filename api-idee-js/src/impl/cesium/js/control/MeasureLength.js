/**
 * @module IDEE/impl/control/MeasureLength
 */
import FacadeMeasure from 'IDEE/control/Measure';
import FacadeMeasureArea from 'IDEE/control/MeasureArea';
import { HELP_KEEP_MESSAGE } from 'IDEE/control/MeasureLength';
import Measure from './Measure';

const { measurements } = require('../../../../geoprocesses');

/**
 * @classdesc
 * Hereda de {@link module:IDEE/impl/control/Measure|Measure}.
 * Control especializado para medir distancias sobre el globo en Cesium 3D.
 * La distancia se calcula sobre el elipsoide WGS84 (fórmula de Vincenty),
 * igual que en la implementación de OpenLayers.
 *
 * @property {string} helpMsg_ Mensaje de ayuda para comenzar a medir.
 * @property {string} helpMsgContinue_ Mensaje de ayuda para continuar dibujando.
 *
 * @api stable
 * @extends {module:IDEE/impl/control/Measure}
 */
class MeasureLength extends Measure {
  constructor() {
    super('LineString');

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
   * Devuelve el texto con la longitud de la línea.
   *
   * @public
   * @param {Array<Array<number>>} coordinates Coordenadas [lon, lat] en grados.
   * @return {string} Longitud en m o km.
   * @api stable
   */
  formatGeometry(coordinates) {
    let length = 0;
    for (let i = 0; i < coordinates.length - 1; i += 1) {
      const a = coordinates[i];
      const b = coordinates[i + 1];
      if (a[0] !== b[0] || a[1] !== b[1]) {
        length += measurements.calculateDistance(a[1], a[0], b[1], b[0]);
      }
    }

    if (length > 1000) {
      return `${((length / 1000).toFixed(2)).replace('.', ',')} km`;
    }
    return `${(length.toFixed(2)).replace('.', ',')} m`;
  }

  /**
   * Devuelve la coordenada donde anclar el tooltip (el último vértice).
   *
   * @public
   * @param {Array<Array<number>>} coordinates Coordenadas [lon, lat] en grados.
   * @return {Array<number>} Coordenada [lon, lat].
   * @api stable
   */
  getTooltipCoordinate(coordinates) {
    return coordinates[coordinates.length - 1];
  }

  /**
   * @inheritdoc
   * @public
   * @api stable
   */
  activate() {
    const measureArea = this.facadeMap_.getControls().find((control) => {
      return (control instanceof FacadeMeasureArea);
    });
    if (measureArea) {
      measureArea.deactivate();
    }
    super.activate();
    this.element.classList.add('activated');
  }
}

export default MeasureLength;
