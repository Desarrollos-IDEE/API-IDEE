/**
 * @module IDEE/impl/control/Analysiscontrol
 */

/**
 * Colour of the buffer features
 * @const
 * @type {String}
 */
const BUFFER_COLOR = 'rgba(113, 167, 211)';

export default class Analysiscontrol extends IDEE.impl.Control {
  /**
  * @classdesc
  * Main constructor of the measure conrol.
  *
  * @constructor
  * @extends {ol.control.Control}
  * @api stable
  */
  constructor(map) {
    super();
    /**
      * Facade of the map
      * @private
      * @type {IDEE.Map}
      */
    this.facadeMap_ = map;
    this.source_ = new ol.source.Vector({ wrapX: false });
    this.vector_ = new ol.layer.Vector({
      source: this.source_,
      style: this.style_,
      name: 'capatopo',
    });

    this.vector_.setZIndex(1000000);
    this.facadeMap_.getMapImpl().addLayer(this.vector_);

    this.distance_ = 30;

    /**
     * Topographic profile shown
     * @private
     * @type {IDEE.impl.ol.js.ext.Profil}
     */
    this.profil_ = null;
  }

  /**
   * This function adds the control to the specified map
   *
   * @public
   * @function
   * @param {IDEE.Map} map to add the plugin
   * @param {HTMLElement} html of the plugin
   * @api stable
   */
  addTo(map, html) {
    super.addTo(map, html);

    /**
     * Facade map
     * @private
     * @type {IDEE.map}
     */
    this.facadeMap_ = map;
  }

  /**
   * Gets the projection in which the map coordinates are sent to the elevation service
   * @public
   * @function
   * @api
   * @returns {String} projection code: the map projection
   */
  getElevationProjection() {
    return this.facadeMap_.getProjection().code;
  }

  /**
   * Show topographic profile window, replacing the shown one
   * @public
   * @function
   * @api
   * @param {Array} coord profile points [x, y, altitude] in map projection
   * @param {Object} options profile window options (graphs, title, size, chart...)
   */
  showProfile(coord, options) {
    this.closeProfile();
    const lineString = new ol.geom.LineString(coord);
    const feature = new ol.Feature({
      geometry: lineString,
      name: 'Line',
    });

    const profil = new IDEE.impl.ol.js.ext.Profil({
      ...options,
      pointLayer: this.source_,
    });

    this.facadeMap_.getMapImpl().addControl(profil);
    profil.setGeometry(feature);
    profil.show();
    this.profil_ = profil;
  }

  /**
   * Closes the topographic profile window, if any
   * @public
   * @function
   * @api
   */
  closeProfile() {
    if (this.profil_) {
      this.profil_.close();
      this.profil_ = null;
    }
  }

  /**
   * Creates a buffer feature with the buffer style.
   * @public
   * @function
   * @api
   * @param {Object} geometry GeoJSON buffer geometry in map projection
   * @param {Object} properties feature attributes
   * @returns {IDEE.Feature} buffer feature
   */
  createBufferFeature(geometry, properties) {
    const olFeature = new ol.Feature(properties);
    olFeature.setGeometry(new ol.format.GeoJSON().readGeometry(geometry));
    olFeature.setStyle(new ol.style.Style({
      fill: new ol.style.Fill({ color: BUFFER_COLOR.replace(')', ', 0.2)') }),
      stroke: new ol.style.Stroke({ color: BUFFER_COLOR, width: 3 }),
      image: new ol.style.Circle({
        radius: 7,
        fill: new ol.style.Fill({ color: BUFFER_COLOR }),
      }),
    }));
    return IDEE.impl.Feature.feature2Facade(olFeature);
  }

  /**
   * Gets the identifier of a layer
   * @public
   * @function
   * @api
   * @param {IDEE.layer.Vector} layer
   * @returns {*} layer identifier
   */
  getLayerId(layer) {
    return layer.getImpl().getLayer().ol_uid;
  }

  /**
   * Gets the description of a supported projection
   * @public
   * @function
   * @api
   * @param {String} code projection code
   * @returns {Object} projection description (codes, units, datum, proj)
   */
  getProjectionInfo(code) {
    return IDEE.impl.ol.js.projections.getSupportedProjs()
      .filter((p) => p.codes.includes(code))[0];
  }
}
