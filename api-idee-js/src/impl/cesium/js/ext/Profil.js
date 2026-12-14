/**
 * @module IDEE/impl/cesium/js/ext/Profil
 */
import {
  Cartesian3,
  Color,
  CustomDataSource,
} from 'cesium';
import ProfileChart, { GRAPHS } from '../../../common/ProfileChart';

/**
 * Radio de la Tierra con el que se calculan las distancias del perfil, el mismo que usa
 * ol/sphere en la implementación de OpenLayers.
 * @const
 * @type {Number}
 */
const EARTH_RADIUS = 6371008.8;

const toRadians = (degrees) => (degrees * Math.PI) / 180;

/**
 * Distancia sobre la esfera entre dos coordenadas [lon, lat] en grados.
 * @param {Array<Number>} p1 Coordenada.
 * @param {Array<Number>} p2 Coordenada.
 * @returns {Number} Distancia en metros.
 */
const sphericalDistance = ([lon1, lat1], [lon2, lat2]) => {
  const dLat = toRadians(lat2 - lat1);
  const dLon = toRadians(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

/**
 * @classdesc
 * Perfil topográfico en Cesium: el mismo panel y gráfico que el control Profil de
 * OpenLayers (ProfileChart), añadido al contenedor del visor, con un marcador en el globo
 * en la posición del cursor del perfil.
 *
 * Lanza los eventos over, out y show (on/un).
 *
 * @api
 */
class Profil {
  /**
   * Constructor principal de la clase.
   *
   * @constructor
   * @param {Object} [options] Opciones del panel, las mismas que las del control Profil de
   * OpenLayers salvo pointLayer (el marcador se dibuja en una fuente de datos propia).
   * @api
   */
  constructor(options = {}) {
    this.listeners_ = {};
    this.chart_ = new ProfileChart({
      ...options,
      onClose: () => this.close(),
      emit: (event) => this.emit_(event),
    });
    this.element = this.chart_.element;
    this.info = this.chart_.info;
    this.markerColor_ = options.colors?.marker || '#ff0000';
    this.viewer_ = null;
    this.markers_ = null;
    this.marker_ = null;
    this.on('over', (event) => this.showMarker_(event.coord));
    this.on('out', () => this.showMarker_(null));
  }

  /**
   * Añade el panel al contenedor del mapa.
   * @public
   * @function
   * @param {IDEE.Map} map Mapa de fachada.
   * @api
   */
  addTo(map) {
    this.viewer_ = map.getMapImpl();
    this.viewer_.container.appendChild(this.element);
    this.markers_ = new CustomDataSource('profile-marker');
    this.viewer_.dataSources.add(this.markers_);
    this.chart_.attach();
  }

  /**
   * Registra una función para un evento del panel.
   * @public
   * @function
   * @param {String} type over, out o show.
   * @param {Function} listener Función.
   * @api
   */
  on(type, listener) {
    (this.listeners_[type] = this.listeners_[type] || []).push(listener);
  }

  /**
   * Quita una función de un evento del panel.
   * @public
   * @function
   * @param {String} type over, out o show.
   * @param {Function} listener Función.
   * @api
   */
  un(type, listener) {
    this.listeners_[type] = (this.listeners_[type] || []).filter((fn) => fn !== listener);
  }

  /**
   * @private
   * @function
   */
  emit_(event) {
    (this.listeners_[event.type] || []).forEach((listener) => listener(event));
  }

  /**
   * Marca en el globo el punto del perfil bajo el cursor.
   * @private
   * @function
   * @param {Array<Number>|null} coordinate Coordenada [lon, lat, altura].
   */
  showMarker_(coordinate) {
    if (this.markers_) {
      if (coordinate) {
        const position = Cartesian3.fromDegrees(coordinate[0], coordinate[1], coordinate[2] || 0);
        if (!this.marker_) {
          this.marker_ = this.markers_.entities.add({
            position,
            point: {
              pixelSize: 14,
              color: Color.fromCssColorString(this.markerColor_),
              disableDepthTestDistance: Number.POSITIVE_INFINITY,
            },
          });
        }
        this.marker_.position = position;
        this.marker_.show = true;
      } else if (this.marker_) {
        this.marker_.show = false;
      }
      this.viewer_?.scene.requestRender();
    }
  }

  /**
   * Dibuja el perfil de una geometría GeoJSON con altitudes (LineString o
   * MultiLineString en grados). Un MultiLineString se dibuja por partes.
   * @public
   * @function
   * @param {Object} geometry Geometría con coordenadas [lon, lat, altitud].
   * @param {Object} [options] Opciones de las escalas (zunit, unit, zmin, zmax,
   * graduation, amplitude).
   * @api
   */
  setGeometry(geometry, options = {}) {
    let parts = [];
    if (geometry?.type === 'LineString') parts = [geometry.coordinates];
    else if (geometry?.type === 'MultiLineString') {
      parts = geometry.coordinates.filter((part) => part.length > 0);
    }
    this.chart_.clear();
    if (parts.length > 0 && parts.every((part) => part.every((c) => c.length > 2))) {
      this.chart_.setParts(parts, options, sphericalDistance, false);
    }
  }

  /**
   * Coloca el cursor del perfil a una fracción de la longitud de una de sus partes.
   * @public
   * @function
   * @param {Number} part Índice de la parte.
   * @param {Number} fraction Fracción de la parte, de 0 a 1.
   * @api
   */
  setPositionAt(part, fraction) {
    this.chart_.setPositionAt(part, fraction);
  }

  /**
   * Muestra el panel.
   * @public
   * @function
   * @api
   */
  show() {
    this.chart_.show();
  }

  /**
   * Oculta el panel.
   * @public
   * @function
   * @api
   */
  hide() {
    this.chart_.hide();
  }

  /**
   * Indica si el panel está visible.
   * @public
   * @function
   * @returns {Boolean} Verdadero si está visible.
   * @api
   */
  isShown() {
    return this.chart_.isShown();
  }

  /**
   * Cierra el panel y quita el marcador del globo.
   * @public
   * @function
   * @api
   */
  close() {
    this.element.remove();
    if (this.viewer_ && !this.viewer_.isDestroyed()
      && this.viewer_.dataSources.contains(this.markers_)) {
      this.viewer_.dataSources.remove(this.markers_, true);
    }
    this.markers_ = null;
    this.marker_ = null;
    this.viewer_ = null;
  }

  /**
   * Obtiene la imagen del perfil.
   * @public
   * @function
   * @param {String} [type] Formato de imagen o 'canvas'.
   * @param {Number} [encoderOptions] Calidad de la imagen.
   * @returns {String|HTMLCanvasElement} Imagen.
   * @api
   */
  getImage(type, encoderOptions) {
    return this.chart_.getImage(type, encoderOptions);
  }
}

/**
 * Gráficas que puede representar el panel (opción graphs).
 * @const
 * @type {Object}
 * @api
 */
Profil.GRAPHS = GRAPHS;

export default Profil;
