/**
 * @module IDEE/impl/control/Turfcontrol
 */
import { createFeature, transformGeometry } from './cesiumutils';

/**
 * Proyección en la que trabaja Turf.js.
 * @const
 * @type {String}
 */
const TURF_PROJECTION = 'EPSG:4326';

/**
 * Proyección de los objetos geográficos del mapa en Cesium.
 * @const
 * @type {String}
 */
const MAP_PROJECTION = 'EPSG:4979';

/**
 * @classdesc
 * Implementación Cesium de la herramienta de geoprocesos con Turf.js: conversión entre
 * los objetos geográficos del mapa y GeoJSON en EPSG:4326 (GEOJSON_CONVERSION).
 *
 * @extends {IDEE.impl.Control}
 */
export default class Turfcontrol extends IDEE.impl.Control {
  /**
   * @constructor
   * @param {IDEE.Map} map Mapa de fachada.
   * @api
   */
  constructor(map) {
    super();
    this.facadeMap_ = map;
  }

  /**
   * Convierte los objetos geográficos en un FeatureCollection GeoJSON en EPSG:4326, en el
   * mismo orden. Los que no se pueden representar en GeoJSON quedan con geometría null.
   *
   * @public
   * @function
   * @param {Array<IDEE.Feature>} features Objetos geográficos.
   * @returns {Object} FeatureCollection GeoJSON.
   * @api
   */
  toGeoJSON(features) {
    return {
      type: 'FeatureCollection',
      features: features.map((feature) => {
        try {
          const { geometry, properties } = feature.getGeoJSON();
          if (!geometry?.type) throw new Error('geometry');
          return { type: 'Feature', geometry, properties: properties || {} };
        } catch (e) {
          return { type: 'Feature', geometry: null, properties: {} };
        }
      }),
    };
  }

  /**
   * Convierte un GeoJSON en objetos geográficos del mapa.
   *
   * @public
   * @function
   * @param {Object} geojson Feature o FeatureCollection GeoJSON.
   * @param {String} [dataProjection='EPSG:4326'] Proyección del GeoJSON.
   * @returns {Array<IDEE.Feature>} Objetos geográficos.
   * @api
   */
  fromGeoJSON(geojson, dataProjection = TURF_PROJECTION) {
    const features = geojson.type === 'FeatureCollection' ? geojson.features : [geojson];
    return features.filter((feature) => feature?.geometry).map((feature) => createFeature(
      transformGeometry(feature.geometry, dataProjection, MAP_PROJECTION),
      feature.properties || {},
      feature.id,
    ));
  }
}
