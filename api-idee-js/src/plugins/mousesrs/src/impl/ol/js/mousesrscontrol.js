/**
 * @module IDEE/impl/control/MouseSRSControl
 */
import ExtendedMouse from './extendedMouse';

export default class MouseSRSControl extends IDEE.impl.Control {
  constructor(options = {}) {
    super(options);

    /**
     * Tooltip
     * @private
     * @type {string}
     */
    this.tooltip = options.tooltip;

    /**
     * Activate viewing z value
     * @private
     * @type {boolean}
     */
    this.activeZ = options.activeZ;

    /**
     * Service to use for Z value
     * Values: wcs, ogcapicoverage
     * @private
     * @type {string}
     */
    this.mode = options.mode;

    /**
     * Object of coverage services with their min and max zooms
     * @private
     * @type {Object}
     */
    this.coveragePrecissions = options.coveragePrecissions;

    /**
     * Order of the plugin
     * @private
     * @type {Number}
     */
    this.order = options.order;

    /**
     * Control de OpenLayers que muestra la posición del ratón.
     * @private
     * @type {ExtendedMouse|null}
     */
    this.mousePositionControl = null;
  }

  /**
   * This function adds the control to the specified map
   *
   * @public
   * @function
   * @param {IDEE.Map} map to add the plugin
   * @param {HTMLElement} html of the plugin
   * @api
   */
  addTo(map, html) {
    super.addTo(map, html);
    this.facadeMap_ = map;
    this.html_ = html;
    this.renderPlugin();
  }

  /**
   * Este método es el que busca Map.js para insertar el control en el DOM
   */
  getView() {
    return this.html_;
  }

  /**
   * Este método crea el control de posición del ratón con el sistema de referencia
   * de la fachada.
   *
   * @public
   * @function
   * @api
   */
  async renderPlugin() {
    const readout = await this.facadeControl.getReadoutOptions();
    if (this.facadeMap_) {
      const map = this.facadeMap_;
      this.releaseMousePosition_();
      this.mousePositionControl = new ExtendedMouse({
        projection: readout.srs,
        placeholder: '',
        undefinedHTML: '',
        className: 'm-mouse-srs',
        target: this.html_,
        tooltip: this.tooltip,
        activeZ: this.activeZ,
        order: this.order,
        mode: this.mode,
        coveragePrecissions: this.coveragePrecissions,
        formatPosition: (coordinate, elevation) => {
          return this.facadeControl.formatPosition(coordinate, elevation, readout);
        },
      });

      map.getMapImpl().addControl(this.mousePositionControl);
      this.mousePositionControl.initLoaderManager(map);
      this.facadeControl.bindReadout(this.mousePositionControl.getElement());
    }
  }

  /**
   * Este método vuelve a crear el control de posición con el sistema de referencia
   * actual de la fachada.
   *
   * @public
   * @function
   * @api
   */
  refresh() {
    this.renderPlugin();
  }

  /**
   * Este método destruye el control de posición del ratón y sus eventos.
   *
   * @private
   * @function
   */
  releaseMousePosition_() {
    if (this.mousePositionControl !== null) {
      this.mousePositionControl.destroy();
      this.mousePositionControl = null;
    }
  }

  /**
   * Este método devuelve las proyecciones que se pueden elegir.
   *
   * @public
   * @function
   * @returns {Array<Object>} Proyecciones soportadas.
   * @api
   */
  getSupportedProjections() {
    return IDEE.impl.ol.js.projections.getSupportedProjs();
  }

  /**
   * Este método comprueba que una proyección está registrada y, si no, la registra.
   *
   * @public
   * @function
   * @param {String} code Código EPSG.
   * @returns {Promise<Boolean>} Verdadero si la proyección está disponible.
   * @api
   */
  ensureProjection(code) {
    return IDEE.impl.ol.js.projections.ensureProjection(code);
  }

  /**
   * Este método devuelve las unidades de una proyección registrada.
   *
   * @public
   * @function
   * @param {String} code Código EPSG.
   * @returns {String} Unidades.
   * @api
   */
  getProjectionUnits(code) {
    return ol.proj.get(code).getUnits();
  }

  /**
   * This function destroys this control, cleaning the HTML
   * and unregistering all events
   *
   * @public
   * @function
   * @api
   * @export
   */
  destroy() {
    this.releaseMousePosition_();
    if (this.facadeMap_) {
      this.facadeMap_.getMapImpl().removeControl(this);
    }
    this.facadeMap_ = null;
  }
}
