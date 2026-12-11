/* eslint-disable */
/**
 * Control que dibuja el perfil topográfico de una feature.
 * @module IDEE/impl/ol/js/ext/Profil
 * @example import Profil from 'IDEE/impl/ol/js/ext/Profil';
 */
import OLControl from 'ol/control/Control';
import OLFeature from 'ol/Feature';
import OLGeomPoint from 'ol/geom/Point';
import { transform } from 'ol/proj';
import { getDistance } from 'ol/sphere';
import OLStyle from 'ol/style/Style';
import OLStyleCircle from 'ol/style/Circle';
import OLStyleFill from 'ol/style/Fill';
import ProfileChart, { GRAPHS } from '../../../common/ProfileChart';

/**
 * @classdesc
 * Control que dibuja el perfil topográfico de una feature. El panel y el gráfico son los
 * de ProfileChart (comunes a OpenLayers y Cesium); este control lo añade al mapa, convierte
 * la geometría de OpenLayers en partes y marca en pointLayer la posición del cursor.
 *
 * @extends {ol.control.Control}
 * @fires over, out, show
 * @api
 */
class Profil extends OLControl {
  /**
   * Constructor principal de la clase.
   *
   * Los textos que no se indican se toman de la sección "profile" de las traducciones de
   * la API, en el idioma activo.
   *
   * @constructor
   * @param {Object} [options] Opciones del control.
   * - info: textos y unidades (zmin, zmax, altitude, distance, distanceP, time,
   *   elevationGain, xtitle, ytitle, altitudeUnits, distanceUnitsM, distanceUnitsKM).
   * - graphs: gráficas a representar, apiladas y con el mismo eje de distancias
   *   (Profil.GRAPHS): 'profile' (perfil) y 'elevationGain' (desnivel acumulado).
   *   Array o texto separado por comas. Por defecto ['profile'].
   * - title: título del panel.
   * - target: si se indica, el panel se crea sin título ni botones.
   * - className: clase del panel. Por defecto 'ol-profil'.
   * - controlClassName: clase de control del panel. Por defecto 'ol-control'.
   * - downloadClassName: clase del icono del botón de descarga. Por defecto 'icon-download'.
   * - draggable: añade el botón para arrastrar el panel. Por defecto false.
   * - centered: centra el panel en el mapa al mostrarlo con show(). Por defecto false.
   * - width, height: tamaño de cada gráfica en píxeles. Por defecto 300 x 150.
   * - chart: aspecto del gráfico ({ margin: { top, left, bottom, right },
   *   fontSize, titleFontSize, lineWidth }).
   * - colors: colores de la curva y del marcador del mapa ({ line, marker }).
   *   Por defecto '#368' y '#ff0000'.
   * - titles: títulos de los botones del panel ({ close, download, move }).
   * - pointLayer: origen de datos (ol.source.Vector) donde se marca la posición del
   *   cursor sobre el mapa. Se vacía al cerrar el panel.
   * - feature: geometría que se dibuja al crear el control. Un MultiLineString se dibuja
   *   por partes: la distancia no cuenta los huecos y la curva se corta entre partes.
   * @api
   */
  constructor(opt_options) {
    super({});
    var options = opt_options || {};
    var self = this;
    this.chart_ = new ProfileChart(Object.assign({}, options, {
      onClose: () => this.close(),
      emit: (event) => this.dispatchEvent(event),
    }));
    this.element = this.chart_.element;
    this.info = this.chart_.info;
    this.colors_ = this.chart_.colors_;
    this.pointLayer_ = options.pointLayer;

    // Posición del cursor sobre el mapa
    this.marker_ = null;
    if (options.pointLayer) {
      this.marker_ = new OLFeature(new OLGeomPoint([0, 0]));
      this.marker_.setStyle([]);
      options.pointLayer.addFeature(this.marker_);
    }
    this.on(['over', 'out'], function(e) { self.onHover_(e); });

    // Show feature
    if (options.feature) {
      this.setGeometry(options.feature);
    }
  }

  /**
   * Añade el control al mapa. Si el panel es arrastrable, activa el arrastre
   * en cuanto el panel está en el documento.
   * @param {ol.Map} map mapa
   * @api
   */
  setMap(map) {
    super.setMap(map);
    if (map) this.chart_.attach();
  }

  /**
   * Marca sobre el mapa el punto del perfil bajo el cursor.
   * @param {Object} e evento over u out
   * @private
   */
  onHover_(e) {
    if (this.marker_) {
      if (e.type === 'over') {
        this.marker_.setGeometry(new OLGeomPoint(e.coord));
        this.marker_.setStyle([new OLStyle({
          image: new OLStyleCircle({
            radius: 7,
            fill: new OLStyleFill({
              color: this.colors_.marker,
            }),
          }),
        })]);
      } else {
        this.marker_.setStyle([]);
      }
    }
  }

  /**
   * Muestra información en el popup
   * @param {string} info Información a mostrar en el popup
   * @api
   */
  popup(info) {
    this.chart_.popup(info);
  }

  /**
   * Muestra la posición del cursor sobre el perfil y la altitud en el popup.
   * @param {MouseEvent} e evento click o mousemove
   * @api
   */
  onMove(e) {
    this.chart_.onMove(e);
  }

  /**
   * Coloca el cursor del perfil a una fracción de la longitud de una de sus partes.
   * @param {Number} part índice de la parte
   * @param {Number} fraction fracción de la parte, de 0 a 1
   * @api
   */
  setPositionAt(part, fraction) {
    this.chart_.setPositionAt(part, fraction);
  }

  /**
   * Muestra el panel
   * @api
   */
  show() {
    this.chart_.show();
  }

  /**
   * Oculta el panel
   * @api
   */
  hide() {
    this.chart_.hide();
  }

  /**
   * Activa o desactiva el panel
   * @api
   */
  toggle() {
    this.chart_.toggle();
  }

  /**
   * Devuelve true si el panel está visible
   * @api
   * @returns {boolean} true si el panel está visible
   */
  isShown() {
    return this.chart_.isShown();
  }

  /**
   * Cierra el panel: lo quita del mapa y vacía pointLayer.
   * @api
   */
  close() {
    var map = this.getMap();
    if (map) {
      map.removeControl(this);
    } else {
      this.element.remove();
    }
    if (this.pointLayer_) {
      this.pointLayer_.clear();
    }
  }

  /**
   * Define la geometría para dibujar el perfil.
   * @param {ol.Feature|ol.geom} g geometría.
   * @param {Object} options 
   * - projection {ol.ProjectionLike} proyección de la geometría, por defecto la del mapa
   * - zunit {m|km} unidades de altitud, por defecto m
   * - unit {m|km} unidades de distancia, por defecto km
   * - zmin {Number|undefined} altitud mínima, por defecto 0
   * - zmax {Number|undefined} altitud máxima, por defecto la máxima de la geometría
   * - graduation {Number|undefined} graduación de altitud, por defecto 100
   * - amplitude {integer|undefined} amplitud de altitud, por defecto zmax-zmin
   * @api
   */
  setGeometry(g, options) {
    if (!options) options = {};
    if (g instanceof OLFeature) g = g.getGeometry();
    this.chart_.clear();

    // Solo se dibujan geometrías con Z
    if (/Z/.test(g.getLayout())) {
      var parts;
      switch (g.getType()) {
        case 'LineString':
          parts = [g.getCoordinates()];
          break;
        case 'MultiLineString':
          parts = g.getCoordinates().filter(function(part) { return part.length > 0; });
          break;
        default:
          return;
      }
      if (!parts.length) return;

      // Distance beetween 2 coords
      var proj = options.projection || this.getMap().getView().getProjection();

      function dist2d(p1, p2) {
        return getDistance(
          transform(p1, proj, 'EPSG:4326'),
          transform(p2, proj, 'EPSG:4326'))
      }

      this.chart_.setParts(parts, options, dist2d, /IDEE/.test(g.getLayout()));
    }
  }

  /**
   * Obtiene la imagen del perfil
   * @param {string|undefined} type formato de imagen o 'canvas' para obtener la imagen del canvas, por defecto image/png.
   * @param {Number|undefined} encoderOptions entre 0 y 1 indicando la calidad de la imagen image/jpeg o image/webp, por defecto 0.92.
   * @returns {string} data uri de la imagen solicitada
   */
  getImage(type, encoderOptions) {
    return this.chart_.getImage(type, encoderOptions);
  }
}

/**
 * Gráficas que puede representar el control (opción graphs).
 * @const
 * @type {Object}
 * @api
 */
Profil.GRAPHS = GRAPHS;

export default Profil;
