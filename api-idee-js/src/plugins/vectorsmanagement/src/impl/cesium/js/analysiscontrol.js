/**
 * @module IDEE/impl/control/Analysiscontrol
 */
import { createFeature } from './cesiumutils';

/**
 * Proyección en la que se envían las coordenadas al servicio de altitudes: métrica y sin
 * ambigüedad en el orden de los ejes, a diferencia de la del mapa (EPSG:4979).
 * @const
 * @type {String}
 */
const ELEVATION_PROJECTION = 'EPSG:3857';

/**
 * @classdesc
 * Implementación Cesium de la herramienta de análisis: perfil topográfico (ELEVATION),
 * áreas de influencia (BUFFER) e información de las proyecciones (PROJECTION_INFO).
 *
 * @extends {IDEE.impl.Control}
 */
export default class Analysiscontrol extends IDEE.impl.Control {
  /**
   * @constructor
   * @param {IDEE.Map} map Mapa de fachada.
   * @api
   */
  constructor(map) {
    super();
    this.facadeMap_ = map;
    this.profil_ = null;
  }

  /**
   * Proyección en la que se envían las coordenadas al servicio de altitudes.
   * @public
   * @function
   * @returns {String} Código de la proyección.
   * @api
   */
  getElevationProjection() {
    return ELEVATION_PROJECTION;
  }

  /**
   * Muestra el perfil topográfico, sustituyendo al anterior.
   * @public
   * @function
   * @param {Array<Array<Number>>} coord Puntos [lon, lat, altitud].
   * @param {Object} options Opciones de la ventana (gráficas, título, tamaño, gráfico...).
   * @api
   */
  showProfile(coord, options) {
    this.closeProfile();
    const profil = new IDEE.impl.cesium.js.ext.Profil(options);
    profil.addTo(this.facadeMap_);
    profil.setGeometry({ type: 'LineString', coordinates: coord });
    profil.show();
    this.profil_ = profil;
  }

  /**
   * Cierra el perfil topográfico, si lo hay.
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
   * Crea un área de influencia.
   * @public
   * @function
   * @param {Object} geometry Geometría GeoJSON del área en la proyección del mapa.
   * @param {Object} properties Atributos del objeto.
   * @returns {IDEE.Feature} Área de influencia.
   * @api
   */
  createBufferFeature(geometry, properties) {
    return createFeature(geometry, properties);
  }

  /**
   * Identificador de una capa.
   * @public
   * @function
   * @param {IDEE.layer.Vector} layer Capa.
   * @returns {*} Identificador.
   * @api
   */
  getLayerId(layer) {
    return layer?.idLayer;
  }

  /**
   * Descripción de una proyección.
   * @public
   * @function
   * @param {String} code Código de la proyección.
   * @returns {Object} Proyección (codes, units, datum, proj).
   * @api
   */
  getProjectionInfo(code) {
    return IDEE.impl.cesium.js.projections.getSupportedProjs()
      .find((projection) => projection.codes.includes(code));
  }
}
