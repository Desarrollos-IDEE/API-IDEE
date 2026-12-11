/**
 * @module IDEE/impl/control/ComparatorsControl
 */

/**
 * @classdesc
 * Implementación para Cesium del control principal del plugin Comparators.
 *
 * @api
 */
export default class ComparatorsControl extends IDEE.impl.Control {
  /**
   * Añade el control al mapa.
   *
   * @public
   * @function
   * @param {IDEE.Map} map Mapa.
   * @param {HTMLElement} html Elemento del control.
   * @api stable
   */
  addTo(map, html) {
    super.addTo(map, html);
    this.facadeMap_ = map;
  }

  /**
   * Transforma unas coordenadas a la proyección del mapa (EPSG:4979).
   *
   * @public
   * @function
   * @param {Array<Number>} coordinates Coordenadas.
   * @param {String} srs Sistema de referencia de las coordenadas.
   * @returns {Array<Number>} Coordenadas transformadas.
   * @api
   */
  transformCenter(coordinates, srs) {
    const mapsrs = this.facadeMap_.getProjection().code;
    return proj4(srs, mapsrs, [coordinates[0], coordinates[1]]);
  }
}
