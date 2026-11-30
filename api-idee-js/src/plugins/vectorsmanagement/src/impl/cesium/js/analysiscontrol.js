/**
 * @module IDEE/impl/control/Analysiscontrol
 */
import { getValue } from '../../../facade/js/i18n/language';
import { createFeature, transformGeometry, transformCoordinate } from './cesiumutils';

const { measurements } = require('../../../../../../geoprocesses');

/**
 * Proyección de los objetos geográficos del mapa en Cesium.
 * @const
 * @type {String}
 */
const MAP_PROJECTION = 'EPSG:4979';

const WGS84 = 'EPSG:4326';

/**
 * Proyección con la que se consultan las altitudes al servicio de procesos (métrica, sin
 * ambigüedad en el orden de los ejes) y en la que se devuelve el GeoJSON con áreas, como
 * en OpenLayers.
 * @const
 * @type {String}
 */
const MERCATOR = 'EPSG:3857';

const ELEVATION_PROCESS_URL = 'https://api-processes.idee.es/processes/getElevation/execution';
const ELEVATION_PROFILE_DISTANCE = 1000;
const NO_DATA_VALUE = -9999;

/**
 * Longitud elipsoidal de una línea [lon, lat, ...] en metros.
 * @param {Array<Array<Number>>} coordinates Vértices.
 * @returns {Number} Longitud.
 */
const lineLength = (coordinates) => coordinates.slice(1).reduce((length, b, i) => {
  const a = coordinates[i];
  let total = length;
  if (a[0] !== b[0] || a[1] !== b[1]) {
    total += measurements.calculateDistance(a[1], a[0], b[1], b[0]);
  }
  return total;
}, 0);

/**
 * @classdesc
 * Implementación Cesium de la herramienta de análisis: medidas (MEASUREMENT), altitudes y
 * perfil topográfico (ELEVATION), áreas de influencia (BUFFER) e información de las
 * proyecciones (PROJECTION_INFO). Las medidas usan las mismas fórmulas que OpenLayers.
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
   * Coordenadas de un objeto en la proyección del mapa.
   * @public
   * @function
   * @param {IDEE.Feature} feature Objeto geográfico.
   * @returns {Array} Coordenadas [lon, lat, altura].
   * @api
   */
  getFeatureCoordinates(feature) {
    return feature.getGeometry().coordinates;
  }

  /**
   * Longitud elipsoidal de una línea (o de las partes de una multilínea).
   * @public
   * @function
   * @param {IDEE.Feature} feature Objeto geográfico.
   * @returns {Number} Longitud en metros.
   * @api
   */
  calculateFeatureLengthEllipsoidal(feature) {
    const { type, coordinates } = feature.getGeometry();
    let length = 0;
    if (type === 'MultiLineString') {
      length = coordinates.reduce((total, line) => total + lineLength(line), 0);
    } else if (type === 'LineString') {
      length = lineLength(coordinates);
    }
    return length;
  }

  /**
   * Área de un polígono (o multipolígono) sobre la esfera, como ol/sphere.getArea.
   * @public
   * @function
   * @param {IDEE.Feature} feature Objeto geográfico.
   * @returns {Number} Área en metros cuadrados.
   * @api
   */
  getFeatureArea(feature) {
    return measurements.calculateArea(feature.getGeometry());
  }

  /**
   * GeoJSON de los objetos con su área, en EPSG:3857 como en OpenLayers.
   * @public
   * @function
   * @param {Array<IDEE.Feature>} features Objetos geográficos.
   * @returns {Array<Object>} Objetos GeoJSON con la propiedad area ({ km2, m2 }).
   * @api
   */
  getAreaGeoJSON(features) {
    return features.map((feature) => {
      const geojson = feature.getGeoJSON();
      const area = measurements.calculateArea(geojson.geometry);
      return {
        type: 'Feature',
        ...(geojson.id !== undefined ? { id: geojson.id } : {}),
        geometry: transformGeometry(geojson.geometry, WGS84, MERCATOR),
        properties: {
          area: {
            km2: area / (10 ** 6),
            m2: area,
          },
        },
      };
    });
  }

  /**
   * Perfil topográfico de una línea o de los contornos de un polígono.
   * @public
   * @function
   * @param {IDEE.Feature} feature Objeto geográfico.
   * @returns {Promise<Array|undefined>} Puntos [lon, lat, altitud].
   * @api
   */
  calculateProfile(feature) {
    const { type, coordinates: geometry } = feature.getGeometry();
    let coordinates;
    if (type === 'MultiLineString') {
      coordinates = [].concat(...geometry);
    } else if (type === 'Polygon') {
      coordinates = geometry[0].slice(0, -1);
    } else if (type === 'MultiPolygon') {
      coordinates = [].concat(...geometry.map((polygon) => polygon[0]));
    } else {
      coordinates = geometry.slice();
    }
    const projected = coordinates.map((c) => transformCoordinate([c[0], c[1]], WGS84, MERCATOR));
    return IDEE.elevation.getProfile(projected, MERCATOR.split(':')[1], {
      distance: ELEVATION_PROFILE_DISTANCE,
    })
      .catch(() => {
        IDEE.toast.error(getValue('exception.query_profile'), 6000);
        return undefined;
      })
      .then((response) => {
        let profile;
        if (response) {
          profile = response.map((point) => {
            const [lon, lat] = transformCoordinate([point[0], point[1]], MERCATOR, WGS84);
            return [lon, lat, Number(parseFloat(point[2]).toFixed(2))];
          });
        }
        return profile;
      });
  }

  /**
   * Altitud de un punto.
   * @public
   * @function
   * @param {IDEE.Feature} feature Punto.
   * @returns {Promise<Object|undefined>} Coordenadas en la proyección del mapa y en
   * geográficas, con la altitud en metros.
   * @api
   */
  calculatePoint(feature) {
    const [lon, lat] = feature.getGeometry().coordinates;
    const pointXYZ = {
      map: { coordinates: [lon, lat], projection: MAP_PROJECTION },
      geographic: { coordinates: [lon, lat], projection: WGS84 },
    };
    return this.readAltitude_(transformCoordinate([lon, lat], WGS84, MERCATOR))
      .then((altitude) => {
        let point;
        if (altitude !== undefined && altitude !== NO_DATA_VALUE) {
          pointXYZ.altitude = parseFloat(altitude);
          point = pointXYZ;
        }
        return point;
      });
  }

  /**
   * Consulta la altitud de un punto en EPSG:3857 al servicio de procesos.
   * @private
   * @function
   * @param {Array<Number>} coordinates Punto.
   * @returns {Promise<Number|undefined>} Altitud.
   */
  readAltitude_(coordinates) {
    const fail = () => {
      IDEE.toast.error(getValue('exception.query_profile'), 6000);
      return undefined;
    };
    return window.fetch(ELEVATION_PROCESS_URL, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        inputs: {
          crs: parseInt(MERCATOR.split(':')[1], 10),
          geom: JSON.stringify({
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [coordinates[0], coordinates[1]] },
          }),
        },
      }),
    })
      .then((response) => (response.ok ? response.json() : fail()))
      .then((response) => (response ? response.values[0] : undefined))
      .catch(fail);
  }

  /**
   * Muestra el perfil topográfico, sustituyendo al anterior.
   * @public
   * @function
   * @param {Array<Array<Number>>} coord Puntos [lon, lat, altitud].
   * @param {Array<String>|String} graphs Gráficas ('profile' y/o 'elevationGain').
   * @api
   */
  showProfile(coord, graphs) {
    this.closeProfile();
    const profil = new IDEE.impl.cesium.js.ext.Profil({
      graphs,
      title: getValue('analysisProfile'),
      width: 400,
      height: 200,
      controlClassName: 'ol-control-vector',
      downloadClassName: 'vectorsmanagement-icon-descargar',
      draggable: true,
      centered: true,
      chart: {
        margin: {
          top: 25, left: 55, bottom: 45, right: 25,
        },
        fontSize: 12,
        titleFontSize: 14,
        lineWidth: 5,
      },
    });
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
   * Longitud 3D de un perfil topográfico.
   * @public
   * @function
   * @param {Array<Array<Number>>} points Puntos [lon, lat, altitud].
   * @returns {Number} Longitud en metros.
   * @api
   */
  get3DLength(points) {
    return points.slice(1).reduce((length, b, i) => {
      const a = points[i];
      let total = length;
      if (a.toString() !== b.toString()) {
        const distance = measurements.calculateDistance(a[1], a[0], b[1], b[0]);
        const elevation = Math.abs(a[2] - b[2]);
        total += Math.sqrt((distance * distance) + (elevation * elevation));
      }
      return total;
    }, 0);
  }

  /**
   * Área de influencia de un objeto.
   * @public
   * @function
   * @param {IDEE.Feature} feature Objeto geográfico.
   * @param {Number} distance Distancia en metros.
   * @param {*} parentId Identificador de la capa del objeto.
   * @returns {IDEE.Feature} Área de influencia.
   * @api
   */
  createBufferFeature(feature, distance, parentId) {
    const { geometry } = feature.getGeoJSON();
    const buffered = turf.buffer(
      { type: 'Feature', geometry, properties: {} },
      parseInt(distance, 10),
      { units: 'meters' },
    );
    return createFeature(buffered.geometry, { parentID: parentId });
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
   * Identificador de la capa de la que procede un área de influencia.
   * @public
   * @function
   * @param {IDEE.Feature} feature Área de influencia.
   * @returns {*} Identificador de la capa.
   * @api
   */
  getParentId(feature) {
    return feature.getAttribute('parentID');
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
