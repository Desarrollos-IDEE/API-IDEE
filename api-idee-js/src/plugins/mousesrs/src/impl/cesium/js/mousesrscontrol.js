/**
 * @module IDEE/impl/control/MouseSRSControl
 */
import Mouse from './extendedMouse';

/**
 * Indica si un código corresponde a un sistema de referencia geocéntrico (X, Y, Z
 * cartesianas), que no se ofrece en 3D: sus X e Y no tienen sentido junto a la altura.
 * @param {String} code Código registrado en proj4.
 * @returns {Boolean} Verdadero si es geocéntrico.
 */
const isGeocentric = (code) => {
  const definition = proj4.defs(code);
  return definition !== undefined && definition.projName === 'geocent';
};

/**
 * Normaliza un código EPSG añadiéndole el prefijo "EPSG:".
 * @param {String} code Código con o sin prefijo.
 * @returns {String} Código con prefijo.
 */
const normalizeCode = (code) => (code.startsWith('EPSG:') ? code : `EPSG:${code}`);

/**
 * @classdesc
 * Implementación para Cesium del control MouseSRS.
 *
 * @api
 */
export default class MouseSRSControl extends IDEE.impl.Control {
  constructor() {
    super();

    /**
     * Indicador de la posición del ratón.
     * @private
     * @type {Mouse|null}
     */
    this.mouse_ = null;
  }

  /**
   * Este método añade el control al mapa y crea el indicador.
   *
   * @public
   * @function
   * @param {IDEE.Map} map Mapa.
   * @param {HTMLElement} html Vista del control.
   * @api
   */
  addTo(map, html) {
    super.addTo(map, html);
    this.renderPlugin();
  }

  /**
   * Este método crea el indicador con el sistema de referencia de la fachada.
   *
   * @public
   * @function
   * @api
   */
  async renderPlugin() {
    const readout = await this.facadeControl.getReadoutOptions();
    if (this.facadeMap_) {
      this.releaseMouse_();
      this.mouse_ = new Mouse({
        viewer: this.facadeMap_.getMapImpl(),
        target: this.getElement(),
        srs: readout.srs,
        formatPosition: (coordinate, elevation) => {
          return this.facadeControl.formatPosition(coordinate, elevation, readout);
        },
      });
      this.facadeControl.bindReadout(this.mouse_.getElement());
    }
  }

  /**
   * Este método vuelve a crear el indicador con el sistema de referencia actual de la
   * fachada.
   *
   * @public
   * @function
   * @api
   */
  refresh() {
    this.renderPlugin();
  }

  /**
   * Este método destruye el indicador.
   *
   * @private
   * @function
   */
  releaseMouse_() {
    if (this.mouse_ !== null) {
      this.mouse_.destroy();
      this.mouse_ = null;
    }
  }

  /**
   * Este método devuelve las proyecciones que se pueden elegir: las del núcleo Cesium
   * salvo las geocéntricas.
   *
   * @public
   * @function
   * @returns {Array<Object>} Proyecciones soportadas.
   * @api
   */
  getSupportedProjections() {
    return IDEE.impl.cesium.js.projections.getSupportedProjs()
      .filter((projection) => !isGeocentric(projection.codes[0]));
  }

  /**
   * Este método comprueba que una proyección está registrada y, si no, la registra.
   * Las geocéntricas se rechazan.
   *
   * @public
   * @function
   * @param {String} code Código EPSG.
   * @returns {Promise<Boolean>} Verdadero si la proyección se puede usar.
   * @api
   */
  async ensureProjection(code) {
    const normalizedCode = normalizeCode(code);
    const available = await IDEE.impl.cesium.js.projections.ensureProjection(normalizedCode);
    return available && !isGeocentric(normalizedCode);
  }

  /**
   * Este método devuelve las unidades de una proyección registrada en proj4.
   *
   * @public
   * @function
   * @param {String} code Código EPSG.
   * @returns {String|undefined} 'degrees' para las geográficas y, si no, sus unidades.
   * @api
   */
  getProjectionUnits(code) {
    const definition = proj4.defs(code);
    let units;
    if (definition !== undefined) {
      units = definition.projName === 'longlat' ? 'degrees' : definition.units || 'm';
    }
    return units;
  }

  /**
   * Este método destruye el control: el indicador, sus eventos y su vista.
   *
   * @public
   * @function
   * @api
   */
  destroy() {
    this.releaseMouse_();
    super.destroy();
  }
}
