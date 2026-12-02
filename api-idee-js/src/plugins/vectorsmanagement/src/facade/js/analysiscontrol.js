/**
 * @module IDEE/control/AnalysisControl
 */
import AnalysisImplControl from 'impl/analysiscontrol';
import template from '../../templates/analysis';
import infoanalysis from '../../templates/infoanalysis';
import pointProfileTemplate from '../../templates/pointprofile';
import { getValue } from './i18n/language';
import { WGS84, reprojectCoordinate, reprojectGeometry } from './geometryutils';
import { styleForGeometry } from './featurestyle';
import {
  BUFFER,
  ELEVATION,
  PROJECTION_INFO,
  createImplementation,
  supportsContracts,
} from './contracts';

const { measurements } = require('../../../../../geoprocesses');

const warnElevationError = () => {
  console.warn('Error reading elevation profile'); // eslint-disable-line no-console
};

/**
 * Contracts required from the platform implementation of the analysis control.
 * @const
 * @type {Array<Array<String>>}
 */
const CONTRACTS = [ELEVATION, BUFFER, PROJECTION_INFO];

/**
 * URL del proceso que calcula la altitud de un punto.
 * @const
 * @type {String}
 */
const ELEVATION_PROCESS_URL = 'https://api-processes.idee.es/processes/getElevation/execution';

/**
 * Distancia entre los puntos del perfil topográfico.
 * @const
 * @type {Number}
 */
const ELEVATION_PROFILE_DISTANCE = 1000;

/**
 * Valor que devuelve el servicio de altitudes cuando no tiene datos.
 * @const
 * @type {Number}
 */
const NO_DATA_VALUE = -9999;

/**
 * Tiempo en milisegundos que se muestra el aviso de error de las altitudes.
 * @const
 * @type {Number}
 */
const ELEVATION_ERROR_TIME = 6000;

/**
 * Proyección del GeoJSON con áreas.
 * @const
 * @type {String}
 */
const AREA_GEOJSON_PROJECTION = 'EPSG:3857';

/**
 * Opciones de la ventana del perfil topográfico.
 * @function
 * @param {Array<String>|String} graphs Gráficas ('profile' y/o 'elevationGain').
 * @returns {Object} Opciones.
 */
const profileOptions = (graphs) => ({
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

/**
 * Vértices de los que se calcula el perfil topográfico: los de la línea, los de todas las
 * partes de una multilínea o los contornos exteriores de los polígonos.
 * @function
 * @param {Object} geometry Geometría GeoJSON.
 * @returns {Array<Array<Number>>} Vértices.
 */
const profileVertices = ({ type, coordinates }) => {
  let vertices;
  if (type === 'MultiLineString') {
    vertices = [].concat(...coordinates);
  } else if (type === 'Polygon') {
    vertices = coordinates[0].slice(0, -1);
  } else if (type === 'MultiPolygon') {
    vertices = [].concat(...coordinates.map((polygon) => polygon[0]));
  } else {
    vertices = coordinates.slice();
  }
  return vertices;
};

/**
 * Longitud elipsoidal de una línea en grados.
 * @function
 * @param {Array<Array<Number>>} coordinates Vértices [lon, lat].
 * @returns {Number} Longitud en metros.
 */
const ellipsoidalLength = (coordinates) => coordinates.slice(1).reduce((length, b, i) => {
  const a = coordinates[i];
  let total = length;
  if (a[0] !== b[0] || a[1] !== b[1]) {
    total += measurements.calculateDistance(a[1], a[0], b[1], b[0]);
  }
  return total;
}, 0);

export default class AnalysisControl extends IDEE.Control {
  /**
   * Indicates whether the platform of the build provides the implementation of this control.
   *
   * @public
   * @function
   * @returns {Boolean} true if the implementation fulfils the contracts of this control
   * @api
   */
  static isSupported() {
    return supportsContracts(AnalysisImplControl, CONTRACTS);
  }

  /**
  * @classdesc
  * Main constructor of the class. Creates a PluginControl
  * control
  *
  * @constructor
  * @extends {IDEE.Control}
  * @param {IDEE.Map} map
  * @param {VectorsManagementControl} managementControl
  * @api stable
  */
  constructor(map, managementControl) {
    // 1. checks if the implementation fulfils the contracts of this control
    const impl = createImplementation(
      AnalysisImplControl,
      CONTRACTS,
      'exception.impl_analysiscontrol',
      map,
    );

    // 2. implementation of this control
    super('Analysis', impl);

    impl.facadeControl = this;

    this.map_ = map;

    /**
     * vectorsmanagementcontrol to comunicate with others controls
     */
    this.managementControl_ = managementControl;

    /**
    * Template
    * @public
    * @type { HTMLElement }
    */
    this.template = null;

    /**
     * Selected layer
     */
    this.layer_ = null;

    /**
     * Layer for buffers
     */
    this.bufferLayer = null;

    /**
     * Style for buffer layer
     */
    this.bufferLayerStyle = styleForGeometry('Polygon', {
      stroke: { color: '#71a7d3' },
      fill: { color: '#71a7d3', opacity: 0.6 },
    });

    this.destroyLayerBufferFN = this.destroyLayerBuffer.bind(this);

    this.map_.on(IDEE.evt.REMOVED_LAYER, this.destroyLayerBufferFN);
  }

  /**
   * Esta función destruye la capa buffer
   *
   * @public
   * @function
   * @api
   */
  destroyLayerBuffer(layers) {
    let layersParam = layers;
    if (!IDEE.utils.isArray(layers)) {
      layersParam = [layers];
    }
    const bufferLayer = layersParam.filter((l) => { return l.name === 'bufferLayer'; });
    if (bufferLayer.length > 0) {
      this.bufferLayer = null;
    }
  }

  /**
   * This functions active control
   *
   * @public
   * @function
   * @param {Node} html
   * @api
   */
  active(html) {
    this.template = IDEE.template.compileSync(template, {
      vars: {
        translations: {
          analysisProfile: getValue('analysisProfile'),
          analysisBuffer: getValue('analysisBuffer'),
          calculate: getValue('calculate'),
          getGeoJSON: getValue('getGeoJSON'),
          extension: getValue('extension'),
        },
      },
    });

    html.querySelector('#m-vectorsmanagement-controls').appendChild(this.template);
    this.addEvents();
    this.managementControl_.accessibilityTab(this.template);

    const feature = this.managementControl_.getSelectedFeatures()[0];
    if (feature) {
      this.showFeatureInfo(feature);
    }
  }

  /**
   * This function creates a new layer for each analysis operation which returns a geometry.
   * @public
   * @function
   * @param {String} operationName - name of the analysis operation
   * @param {Boolean} displayInLayerSwitcher - whether the layer is shown in the layer switcher
   * @param {IDEE.source.Vector} source - source of the layer
   * @param {IDEE.style.Style} style - style of the layer
   * @returns {IDEE.layer.Vector} - created analysis layer
   * @api stable
   */
  createAnalysisLayer(operationName, displayInLayerSwitcher, source, style) {
    const layerNameCode = IDEE.utils.generateRandom(operationName.concat('_'));
    return new IDEE.layer.Vector({
      source,
      extract: false,
      name: layerNameCode,
      style,
    }, { displayInLayerSwitcher });
  }

  /**
   * Add event listener to analysis buttons
   * @public
   * @function
   * @api
   */
  addEvents() {
    this.template.querySelector('#topographic-profile-btn').addEventListener('click', (evt) => this.analysisBtnClick(evt.target.id));
    this.template.querySelector('#buffer-btn').addEventListener('click', (evt) => this.analysisBtnClick(evt.target.id));
    this.template.querySelector('#vectorsmanagement-btnCoord').addEventListener('click', (evt) => {
      this.analysisBtnClick(evt.target.id);
      if (evt.target.classList.contains('activated')) {
        document.querySelector('#vectorsmanagement-analysis-btn-container').classList.add('closed');
        document.querySelector('.m-vectorsmanagement-analysis-featureInfo').style.display = 'block';
      }
    });
    this.template.querySelector('#vectorsmanagement-analysis-btn').addEventListener('click', this.calculateAnalysis.bind(this));
    this.template.querySelector('#vectorsmanagement-btnToGeojson').addEventListener('click', () => {
      const selectFeatures = this.managementControl_.getSelection() === 'layer'
        ? this.layer_.getFeatures() : this.managementControl_.getSelectedFeatures();
      const featuresArea = this.getAreaGeoJSON(selectFeatures);
      const pre = JSON.stringify(featuresArea.length === 1
        ? featuresArea[0] : featuresArea, null, 2);
      IDEE.dialog.info(`<pre class="vectorsmanagement-dialogCode"><code>${pre}</code></pre>`, 'GeoJSON');
    });
  }

  /**
   * De/activates analysis option.
   * @public
   * @function
   * @api
   * @param {String} btnClick - tool button id
   */
  analysisBtnClick(btnClick) {
    const active = this.getControlActive();
    if (active && active.id !== btnClick) {
      this.template.querySelector(`#${active.id}`).classList.remove('activated');
    }
    this.template.querySelector(`#${btnClick}`).classList.add('activated');
    this.template.querySelector('#vectorsmanagement-analysis-btn-container').classList.remove('closed');

    document.querySelector('.m-vectorsmanagement-analysis-featureInfo').style.display = 'none';
  }

  /**
   * This function returns node button of active control.
   * @public
   * @function
   * @api stable
   */
  getControlActive() {
    return this.template.querySelectorAll('.m-vectorsmanagement-analysis>#analysisBtns .activated').length === 0 ? false : this.template
      .querySelectorAll('.m-vectorsmanagement-analysis>#analysisBtns .activated')[0];
  }

  /**
   * This function the layer selected in the layer selector.
   * @public
   * @function
   * @param {IDEE.layer.Vector} layer
   * @api
   */
  setLayer(layer) {
    this.layer_ = layer;
  }

  /**
   * This function set the selected feature after selection interaction
   * @public
   * @function
   * @param {{features: Array<IDEE.Feature|undefined>}} e selection event of the implementation
   * @api
   */
  onSelect(e) {
    this.feature = e.features[0];
    this.calculateAnalysis();
  }

  /**
   * This function calls profile or buffer creation.
   * @public
   * @function
   * @api
   */
  calculateAnalysis() {
    const active = this.getControlActive();
    document.querySelector('#vectorsmanagement-analysis-btn-container').classList.add('closed');
    document.querySelector('#vectorsmanagement-analysis-div').innerHTML = getValue('readingAltitude');
    document.querySelector('#vectorsmanagement-analysis-div').style.height = '51px';
    if (active.id === 'topographic-profile-btn') {
      this.getProfile();
    } else if (active.id === 'buffer-btn') {
      this.drawBuffer();
    }
  }

  /**
   * This function calculate topographic profile of feature.
   * @public
   * @function
   * @api
   */
  getProfile() {
    const selectedFeatures = this.managementControl_.getSelectedFeatures();
    if (selectedFeatures.length > 0) {
      if (selectedFeatures.length > 1) {
        IDEE.dialog.info(getValue('exception.topographic_one_element'));
      } else {
        this.feature = selectedFeatures[0];
        if (this.feature.getGeometry().type === 'Point') {
          this.calculatePoint(this.feature).then((pointXYZ) => {
            document.querySelector('#vectorsmanagement-analysis-btn-container').classList.remove('closed');
            this.clearAnalysisResult_();
            if (pointXYZ) {
              this.showPointProfile({
                ...pointXYZ,
                altitude: pointXYZ.altitude.toFixed(2).replace('.', ','),
              });
            }
          }).catch(warnElevationError);
        } else {
          this.requestProfile_(this.feature).then((profile) => {
            if (profile) {
              this.showProfile(profile);
            }
          }).catch(warnElevationError);
        }
      }
    } else {
      IDEE.dialog.info(getValue('exception.featuresel'));
    }
  }

  /**
   * Requests the topographic profile of a feature
   * and clears the analysis result area.
   * @private
   * @function
   * @param {IDEE.Feature} feature
   * @returns {Promise<Array|undefined>} profile coordinates [x, y, altitude]
   */
  requestProfile_(feature) {
    return this.calculateProfile(feature).then((profile) => {
      document.querySelector('#vectorsmanagement-analysis-btn-container').classList.add('closed');
      this.clearAnalysisResult_();
      return profile;
    });
  }

  /**
   * Clears the analysis result area.
   * @private
   * @function
   */
  clearAnalysisResult_() {
    document.querySelector('#vectorsmanagement-analysis-div').innerHTML = '';
    document.querySelector('#vectorsmanagement-analysis-div').style.height = '0';
  }

  /**
   * This function show modal to ask for buffer distance
   * @public
   * @function
   * @api
   */
  drawBuffer() {
    const selection = this.managementControl_.getSelection();
    if (typeof turf === 'undefined') {
      IDEE.dialog.error(getValue('turf.exception.notLoaded'));
    } else if (selection === 'feature' && this.managementControl_.getSelectedFeatures().length === 0) { // buffer de los features seleccionados
      IDEE.dialog.info(getValue('exception.featuresel'));
    } else if (selection === 'layer' && this.layer_.getFeatures().length === 0) { // buffer de toda la capa
      IDEE.dialog.info(getValue('exception.emptylayer'));
    } else {
      IDEE.dialog.info(
        `<div id="chooseBuffer">
          <input type="number" id="metreBuffer" value="50" style="width: 10rem; margin:0;">
          <div style="padding: 1rem 0 .5rem 0; display:flex; flex-direction:column; justify-content:space-between; row-gap:.5rem;">
            <div style="display:flex; flex-direction:row; align-items:flex-end; column-gap:.25rem;">
              <input type="radio" name="unit" id="metro" value="m" checked="checked"/>
              <label for="metro">${getValue('unit_m')}</label>
            </div>
            <div style="display:flex; flex-direction:row; align-items:flex-end; column-gap:.25rem;">
              <input type="radio" name="unit" id="kilometro" value="km"/>
              <label for="kilometro">${getValue('unit_km')}</label>
            </div>
          </div>
        </div>`,
        getValue('title_popup_buffer'),
      );
      const color = '#71a7d3';
      const dialog = document.querySelector('.m-dialog > div.m-modal > div.m-content');
      dialog.style.minWidth = 'auto';
      const btn = document.querySelector('.m-button button');
      const inputBuffer = document.querySelector('div.m-modal input#metreBuffer');
      let distance = 50;
      inputBuffer.addEventListener('keyup', () => {
        distance = inputBuffer.value;
        btn.style.pointerEvents = document.querySelector('div.m-modal input#metreBuffer:invalid') === null ? 'initial' : 'none';
      });
      inputBuffer.addEventListener('keydown', () => {
        btn.style.pointerEvents = document.querySelector('div.m-modal input#metreBuffer:invalid') === null ? 'initial' : 'none';
      });
      let unit = 1;
      const unitBufferM = document.querySelector('div.m-modal input#metro');
      const unitBufferKm = document.querySelector('div.m-modal input#kilometro');
      unitBufferM.addEventListener('change', () => { unit = 1; });
      unitBufferKm.addEventListener('change', () => { unit = 1000; });
      btn.style.backgroundColor = color;
      const btn2 = document.createElement('button');
      btn2.innerHTML = getValue('accept');
      btn.innerHTML = getValue('close');
      btn2.style.width = '75px';
      btn2.style.marginRight = '8px';
      btn2.style.backgroundColor = color;
      btn.parentElement.insertBefore(btn2, btn);
      // btn es cerrar btn2 es aceptar
      btn2.addEventListener('click', (ev) => {
        this.bufferLayer = this.createAnalysisLayer('analysisBufferLayer', true, null, this.bufferLayerStyle);
        this.map_.addLayers(this.bufferLayer);
        this.addBuffer_((distance * unit));
        btn.click();
      });
    }
  }

  /**
   * Get feature and create buffer
   * @public
   * @function
   * @param {Integer} distance
   * @api stable
   */
  addBuffer_(distance) {
    const selection = this.managementControl_.getSelection();
    const bufferFeatures = [];
    let features = [];
    const layerID = this.getImpl().getLayerId(this.layer_);
    if (selection === 'feature') { // buffer de los features seleccionados
      features = this.managementControl_.getSelectedFeatures();
    } else { // buffer de toda la capa
      features = this.layer_.getFeatures();
    }
    features.forEach((f) => {
      const MFeature = this.createFeatureBuffer(f, distance, layerID);
      bufferFeatures.push(MFeature);
    });
    this.bufferLayer.addFeatures(bufferFeatures);
  }

  /**
   * This function create a buffer feature from feature and distance.
   * @public
   * @function
   * @param {IDEE.Feature} feature
   * @param {Integer} distance
   * @param {*} layerID identifier of the layer of the feature
   * @api
   */
  createFeatureBuffer(feature, distance, layerID) {
    const projection = this.map_.getProjection().code;
    const geometry = reprojectGeometry(feature.getGeometry(), projection, WGS84);
    const buffered = turf.buffer(
      { type: 'Feature', geometry, properties: {} },
      parseInt(distance, 10),
      { units: 'meters' },
    );
    return this.getImpl().createBufferFeature(
      reprojectGeometry(buffered.geometry, WGS84, projection),
      { ...feature.getAttributes(), parentID: layerID },
    );
  }

  /**
   * Este método calcula la altitud de un punto.
   *
   * @public
   * @function
   * @param {IDEE.Feature} feature Punto.
   * @returns {Promise<Object|undefined>} Coordenadas en la proyección del mapa y en
   * geográficas, con la altitud en metros; undefined si no hay datos o falla la consulta.
   */
  calculatePoint(feature) {
    const { code } = this.map_.getProjection();
    const [x, y] = feature.getGeometry().coordinates;
    const pointXYZ = {
      map: { coordinates: [x, y], projection: code },
      geographic: { coordinates: reprojectCoordinate([x, y], code, WGS84), projection: WGS84 },
    };
    const srs = this.getImpl().getElevationProjection();
    return this.requestAltitude_(reprojectCoordinate([x, y], code, srs), srs)
      .then((altitude) => {
        let point;
        if (altitude !== undefined && altitude !== NO_DATA_VALUE) {
          pointXYZ.altitude = parseFloat(altitude);
          point = pointXYZ;
        }
        return point;
      })
      .catch(() => {
        this.notifyElevationError_();
        return undefined;
      });
  }

  /**
   * Este método calcula el perfil topográfico de una línea o de los contornos de un
   * polígono.
   *
   * @public
   * @function
   * @param {IDEE.Feature} feature Objeto geográfico.
   * @returns {Promise<Array|undefined>} Puntos [x, y, altitud] en la proyección del mapa;
   * undefined si no hay datos o falla la consulta.
   */
  calculateProfile(feature) {
    const { code } = this.map_.getProjection();
    const srs = this.getImpl().getElevationProjection();
    const vertices = profileVertices(feature.getGeometry())
      .map(([x, y]) => reprojectCoordinate([x, y], code, srs));
    return IDEE.elevation.getProfile(vertices, srs.split(':')[1], {
      distance: ELEVATION_PROFILE_DISTANCE,
    })
      .catch(() => {
        this.notifyElevationError_();
        return undefined;
      })
      .then((response) => {
        let profile;
        if (response) {
          profile = response.map((point) => [
            ...reprojectCoordinate([point[0], point[1]], srs, code),
            Number(parseFloat(point[2]).toFixed(2)),
          ]);
        }
        return profile;
      });
  }

  /**
   * Consulta la altitud de un punto al servicio de procesos.
   * @private
   * @function
   * @param {Array<Number>} coordinate Punto.
   * @param {String} srs Proyección del punto.
   * @returns {Promise<Number|undefined>} Altitud. Se rechaza si la consulta falla.
   */
  requestAltitude_(coordinate, srs) {
    return fetch(ELEVATION_PROCESS_URL, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        inputs: {
          crs: parseInt(srs.split(':')[1], 10),
          geom: JSON.stringify({
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [coordinate[0], coordinate[1]] },
          }),
        },
      }),
    })
      .then((response) => {
        if (!response.ok) {
          throw new Error(`Elevation request failed: ${response.status}`);
        }
        return response.json();
      })
      .then((response) => (response ? response.values[0] : undefined));
  }

  /**
   * Avisa de que no se han podido consultar las altitudes.
   * @private
   * @function
   */
  notifyElevationError_() {
    IDEE.toast.error(getValue('exception.query_profile'), null, ELEVATION_ERROR_TIME);
  }

  /**
   * Este método muestra el perfil topográfico, sustituyendo al anterior.
   *
   * @public
   * @function
   * @param {Array<Array<Number>>} profile Puntos [x, y, altitud] en la proyección del mapa.
   * @param {Array<String>|String} [graphs] Gráficas ('profile' y/o 'elevationGain'). Por
   * defecto, las del parámetro profileGraphs del plugin.
   */
  showProfile(profile, graphs = this.managementControl_.profileGraphs) {
    this.getImpl().showProfile(profile, profileOptions(graphs));
  }

  /**
   * Este método cierra el perfil topográfico, si lo hay.
   *
   * @public
   * @function
   */
  closeProfile() {
    this.getImpl().closeProfile();
  }

  /**
   * Este método calcula la longitud elipsoidal de una línea o multilínea.
   *
   * @public
   * @function
   * @param {IDEE.Feature} feature Objeto geográfico.
   * @returns {Number} Longitud en metros (0 si no es una línea).
   */
  getFeatureLength(feature) {
    const projection = this.map_.getProjection().code;
    const { type, coordinates } = reprojectGeometry(feature.getGeometry(), projection, WGS84);
    let length = 0;
    if (type === 'MultiLineString') {
      length = coordinates.reduce((total, line) => total + ellipsoidalLength(line), 0);
    } else if (type === 'LineString') {
      length = ellipsoidalLength(coordinates);
    }
    return length;
  }

  /**
   * Este método calcula el área de un polígono o multipolígono sobre la esfera.
   *
   * @public
   * @function
   * @param {IDEE.Feature} feature Objeto geográfico.
   * @returns {Number} Área en metros cuadrados (0 si no es un polígono).
   */
  getFeatureArea(feature) {
    const projection = this.map_.getProjection().code;
    return measurements.calculateArea(reprojectGeometry(feature.getGeometry(), projection, WGS84));
  }

  /**
   * Este método devuelve el GeoJSON de unos objetos geográficos con su área, en EPSG:3857.
   *
   * @public
   * @function
   * @param {Array<IDEE.Feature>} features Objetos geográficos.
   * @returns {Array<Object>} Objetos GeoJSON con la propiedad area ({ km2, m2 }).
   */
  getAreaGeoJSON(features) {
    const projection = this.map_.getProjection().code;
    return features.map((feature) => {
      const geojson = feature.getGeoJSON();
      const geographic = reprojectGeometry(geojson.geometry, projection, WGS84);
      const area = measurements.calculateArea(geographic);
      return {
        ...geojson,
        geometry: reprojectGeometry(geojson.geometry, projection, AREA_GEOJSON_PROJECTION),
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
   * Este método calcula la longitud 3D de un perfil topográfico.
   *
   * @public
   * @function
   * @param {Array<Array<Number>>} profile Puntos [x, y, altitud] en la proyección del mapa.
   * @returns {Number} Longitud en metros.
   */
  get3DLength(profile) {
    const projection = this.map_.getProjection().code;
    return profile.slice(1).reduce((length, b, i) => {
      const a = profile[i];
      let total = length;
      if (a.toString() !== b.toString()) {
        const [lonA, latA] = reprojectCoordinate(a, projection, WGS84);
        const [lonB, latB] = reprojectCoordinate(b, projection, WGS84);
        const distance = measurements.calculateDistance(latA, lonA, latB, lonB);
        const elevation = Math.abs(a[2] - b[2]);
        total += Math.sqrt((distance * distance) + (elevation * elevation));
      }
      return total;
    }, 0);
  }

  /**
   * This function show modal with point data profile.
   * @public
   * @function
   * @param {Array} pointXYZ array con coordenadas y altura de un punto
   * @api
   */
  showPointProfile(pointXYZ) {
    this.closePointProfile();
    const mapProj = this.getImpl().getProjectionInfo(pointXYZ.map.projection);
    const mapUnit = mapProj.units === 'm' ? 'm' : '°';
    const mapLabels = mapProj.units === 'm' ? ['X', 'Y'] : [getValue('creationLongitude'), getValue('creationLatitude')];
    const geographicProj = this.getImpl().getProjectionInfo(pointXYZ.geographic.projection);
    const dist = mapProj.codes[0] !== geographicProj.codes[0];
    this.pointTemplate = IDEE.template.compileSync(pointProfileTemplate, {
      vars: {
        translations: {
          longitude: getValue('creationLongitude'),
          latitude: getValue('creationLatitude'),
          altitude: getValue('altitude'),
          title_point_profile: getValue('title_point_profile'),
          point_profile_map_coordinates: getValue('point_profile_map_coordinates'),
          point_profile_geographic_coordinates: getValue('point_profile_geographic_coordinates'),
        },
        mapCoordX: `${mapLabels[0]}: ${pointXYZ.map.coordinates[0]}${mapUnit}`,
        mapCoordY: `${mapLabels[1]}: ${pointXYZ.map.coordinates[1]}${mapUnit}`,
        mapProj: `${mapProj.datum} - ${mapProj.proj.toUpperCase()} (${mapProj.codes[0]})`,
        geographicCoordX: `${pointXYZ.geographic.coordinates[0]}°`,
        geographicCoordY: `${pointXYZ.geographic.coordinates[1]}°`,
        geographicProj: `${geographicProj.datum} - ${geographicProj.proj.toUpperCase()} (${geographicProj.codes[0]})`,
        altitude: pointXYZ.altitude,
        dist,
      },
    });
    document.body.appendChild(this.pointTemplate);
    this.managementControl_.accessibilityTab(this.pointTemplate);

    this.pointTemplate.querySelector('.m-panel-btn').addEventListener('click', () => this.closePointProfile());
    // this.addModalEvents();
  }

  /**
   * This function closes the modal with point data profile.
   * @public
   * @function
   * @api
   */
  closePointProfile() {
    if (this.pointTemplate) {
      this.removeModalEvents();
      this.pointTemplate.remove();
      this.pointTemplate = null;
    }
  }

  /**
   * Mouseup event function
   * @public
   * @function
   * @api
   */
  mouseupFunction() {
    this.isDragging = false;
  }

  /**
   * mousemove event function for move modal window
   * @public
   * @function
   * @param {Event} evt
   * @api
   */
  mousemoveFunction(evt) {
    if (this.isDragging) {
      this.pointTemplate.style.top = `${(evt.clientY - this.offsetY) + (this.pointTemplate.clientHeight / 2)}px`;
      this.pointTemplate.style.left = `${(evt.clientX - this.offsetX) + (this.pointTemplate.clientWidth / 2)}px`;
    }
  }

  /**
   * This function adds events to modal to move the window.
   * @public
   * @function
   * @api
   */
  addModalEvents() {
    this.pointTemplate.addEventListener('mousedown', (evt) => {
      this.isDragging = true;
      this.offsetX = evt.offsetX;
      this.offsetY = evt.offsetY;
    });

    this.mouseupFunctionEvent = this.mouseupFunction.bind(this);
    this.mousemoveFunctionEvent = this.mousemoveFunction.bind(this);
    document.addEventListener('mouseup', this.mouseupFunctionEvent);
    document.addEventListener('mousemove', this.mousemoveFunctionEvent);

    // IDEE.utils.draggabillyPlugin(this.pointTemplate, '#point-profile-title');
  }

  /**
   * This function removes modal events.
   * @public
   * @function
   * @api
   */
  removeModalEvents() {
    document.removeEventListener('mouseup', this.mouseupFunctionEvent);
    document.removeEventListener('mousemove', this.mousemoveFunctionEvent);
  }

  /**
   * On select, shows feature info.
   * @public
   * @function
   * @api
   */
  showFeatureInfo(feature) {
    const infoContainer = document.querySelector('#analysisBtns #featureInfo');

    if (infoContainer !== null) {
      infoContainer.classList.remove('closed');
      infoContainer.innerHTML = '';
    }

    let point = false;
    let line = false;
    let polygon = false;

    switch (feature.getGeometry().type) {
      case 'Point':
      case 'MultiPoint':
        const [x, y] = feature.getGeometry().coordinates;
        if (infoContainer !== null) {
          const factor = ['d', 'degrees'].includes(this.map_.getProjection().units) ? 1e6 : 1e3;
          point = {};
          point.x = Math.round(x * factor) / factor;
          point.y = Math.round(y * factor) / factor;
        }
        break;
      case 'LineString':
      case 'MultiLineString':
        let lineLength = this.getFeatureLength(feature);
        let units = 'km';
        if (lineLength > 1000) {
          lineLength = ((lineLength / 1000).toFixed(2)).replace('.', ',');
        } else {
          lineLength = (lineLength.toFixed(2)).replace('.', ',');
          units = 'm';
        }
        if (infoContainer !== null) {
          line = {};
          line.length = lineLength;
          line.units = units;
        }
        break;
      case 'Polygon':
      case 'MultiPolygon':
        let area = this.getFeatureArea(feature);
        let areaUnits = 'km';
        if (area > 10000) {
          area = Math.round((area / 1000000) * 100) / 100;
        } else {
          area = Math.round(area * 100) / 100;
          areaUnits = 'm';
        }
        if (infoContainer !== null) {
          polygon = {};
          polygon.area = area;
          polygon.areaUnits = areaUnits;
        }
        break;
      default:
        if (document.querySelector('#edition-container #featureInfo') !== null) {
          document.querySelector('#edition-container #featureInfo').classList.add('closed');
        }
        break;
    }

    this.infoanalysisTemplate = IDEE.template.compileSync(infoanalysis, {
      vars: {
        point,
        line,
        polygon,
        translations: {
          coordinates: getValue('infoanalysis.coordinates'),
          distance: getValue('infoanalysis.distance'),
          calculating: getValue('infoanalysis.calculating'),
          area: getValue('infoanalysis.area'),
          surface: getValue('infoanalysis.surface'),
        },
      },
    });

    this.template.querySelector('#analysisBtns #featureInfo').appendChild(this.infoanalysisTemplate);
    this.managementControl_.accessibilityTab(this.infoanalysisTemplate);

    const infoLine3D = document.querySelector('#ellipsoidal3DLength');
    if (infoLine3D) {
      this.requestProfile_(feature).then((profile) => {
        if (profile) {
          const length3D = this.get3DLength(profile);
          infoLine3D.innerHTML = length3D < 1000
            ? `${((length3D).toFixed(2)).replace('.', ',')} m`
            : `${((length3D / 1000).toFixed(2)).replace('.', ',')} km`;
        }
      }).catch(warnElevationError);
    }
  }

  /**
   * This function destroys this control
   *
   * @public
   * @function
   * @api stable
   */
  destroy() {
    this.map_.un(IDEE.evt.REMOVED_LAYER, this.destroyLayerBufferFN);
    this.closePointProfile();
    this.closeProfile();
  }

  /**
   * This function is called on the control activation
   *
   * @public
   * @function
   * @api stable
   */
  activate() {
    super.activate();
  }

  removeBufferFeatures() {
    if (this.bufferLayer === null) {
      return;
    }

    const layerID = this.getImpl().getLayerId(this.layer_);
    const features = this.bufferLayer.getFeatures()
      .filter((f) => f.getAttribute('parentID') === layerID);
    this.bufferLayer.removeFeatures(features);
  }

  /**
   * This function is called on the control deactivation
   *
   * @public
   * @function
   * @api stable
   */
  deactivate() {
    this.template.remove();
    this.removeModalEvents();
  }

  /**
   * This function compares controls
   *
   * @public
   * @function
   * @param {IDEE.Control} control to compare
   * @api stable
   */
  equals(control) {
    // eslint-disable-next-line no-undef
    return control instanceof AnalysisControl;
  }
}
