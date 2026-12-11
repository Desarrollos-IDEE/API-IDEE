/**
 * @module IDEE/impl/control/InfocoordinatesControl
 */
import {
  createAnnotationElement,
  createCrosshairStyles,
  createLinesTable,
} from '../../../facade/js/utils';

export default class InfocoordinatesControl extends IDEE.impl.Control {
  constructor() {
    super();

    /**
     * Capa con los puntos.
     * @private
     * @type {IDEE.layer.Vector|null}
     */
    this.layer_ = null;

    /**
     * Estilos de la cruceta del punto elegido y del resto.
     * @private
     * @type {{selected: IDEE.style.Point, unselected: IDEE.style.Point}|null}
     */
    this.styles_ = null;

    /**
     * Ventanas con el número de cada punto.
     * @private
     * @type {Array<ol.Overlay>}
     */
    this.numberOverlays_ = [];

    /**
     * Ventanas con las coordenadas de cada punto.
     * @private
     * @type {Array<ol.Overlay>}
     */
    this.annotationOverlays_ = [];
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
    this.styles_ = createCrosshairStyles();
    this.layer_ = new IDEE.layer.Vector({ name: 'infocoordinatesLayerFeatures' });
    this.layer_.displayInLayerSwitcher = false;
    map.addLayers(this.layer_);
    this.layer_.setZIndex(999);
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
   * @returns {String|undefined} Unidades o undefined si no está registrada.
   * @api
   */
  getProjectionUnits(code) {
    const projection = ol.proj.get(code);
    return projection ? projection.getUnits() : undefined;
  }

  /**
   * Este método transforma unas coordenadas a otro sistema de referencia.
   *
   * @public
   * @function
   * @param {Array<Number>} coordinate Coordenadas [x, y].
   * @param {String} source Sistema de referencia de las coordenadas.
   * @param {String} target Sistema de referencia de destino.
   * @returns {Array<Number>} Coordenadas transformadas.
   * @api
   */
  transform(coordinate, source, target) {
    return ol.proj.transform(coordinate, source, target);
  }

  /**
   * Este método devuelve las coordenadas de un punto en la proyección del mapa.
   *
   * @private
   * @function
   * @param {Object} point Punto con coordinate y srs.
   * @returns {Array<Number>} Coordenadas en la proyección del mapa.
   */
  toMapCoordinate_(point) {
    return this.transform(point.coordinate, point.srs, this.facadeMap_.getProjection().code);
  }

  /**
   * Este método crea una ventana sobre el mapa en la posición de un punto.
   *
   * @private
   * @function
   * @param {HTMLElement} element Contenido de la ventana.
   * @param {Object} point Punto con coordinate y srs.
   * @returns {ol.Overlay} Ventana añadida al mapa.
   */
  addOverlay_(element, point) {
    const overlay = new ol.Overlay({
      element,
      offset: [10, -5],
    });
    overlay.setPosition(this.toMapCoordinate_(point));
    this.facadeMap_.getMapImpl().addOverlay(overlay);
    return overlay;
  }

  /**
   * Este método elimina los overlays del mapa.
   *
   * @private
   * @function
   * @param {Array<ol.Overlay>} overlays Ventanas.
   */
  removeOverlays_(overlays) {
    const olMap = this.facadeMap_.getMapImpl();
    overlays.forEach((overlay) => olMap.removeOverlay(overlay));
  }

  /**
   * Este método dibuja los puntos numerados y resalta el elegido.
   *
   * @public
   * @function
   * @param {Array<Object>} points Puntos con id, coordinate y srs.
   * @param {Number|null} selectedId Identificador del punto elegido.
   * @api
   */
  drawPoints(points, selectedId) {
    const features = points.map((point) => new IDEE.Feature(String(point.id), {
      type: 'Feature',
      id: String(point.id),
      geometry: {
        type: 'Point',
        coordinates: this.toMapCoordinate_(point),
      },
      properties: {},
    }));
    this.layer_.removeFeatures(this.layer_.getFeatures());
    this.layer_.addFeatures(features);
    features.forEach((feature, index) => {
      const { selected, unselected } = this.styles_;
      feature.setStyle(points[index].id === selectedId ? selected : unselected);
    });

    this.removeOverlays_(this.numberOverlays_);
    this.numberOverlays_ = points.map((point, index) => {
      const element = document.createElement('div');
      element.className = point.id === selectedId ? 'contenedorPuntoSelect' : 'contenedorPunto';
      element.appendChild(createLinesTable([String(index + 1)]));
      return this.addOverlay_(element, point);
    });
  }

  /**
   * Este método muestra junto a cada punto sus líneas de texto y oculta los números.
   *
   * @public
   * @function
   * @param {Array<Object>} annotations Anotaciones con id, coordinate, srs y lines.
   * @api
   */
  showAnnotations(annotations) {
    this.removeOverlays_(this.annotationOverlays_);
    this.numberOverlays_.forEach((overlay) => {
      const { style } = overlay.getElement();
      style.display = 'none';
    });
    this.annotationOverlays_ = annotations.map((annotation) => {
      return this.addOverlay_(createAnnotationElement(annotation.lines), annotation);
    });
  }

  /**
   * Este método quita las líneas de texto de los puntos y vuelve a mostrar los números.
   *
   * @public
   * @function
   * @api
   */
  hideAnnotations() {
    this.removeOverlays_(this.annotationOverlays_);
    this.annotationOverlays_ = [];
    this.numberOverlays_.forEach((overlay) => {
      const { style } = overlay.getElement();
      style.display = '';
    });
  }

  /**
   * Este método quita del mapa la capa y las ventanas de los puntos.
   *
   * @public
   * @function
   * @api
   */
  destroy() {
    this.removeOverlays_(this.numberOverlays_.concat(this.annotationOverlays_));
    this.numberOverlays_ = [];
    this.annotationOverlays_ = [];
    this.facadeMap_.removeLayers(this.layer_);
    this.layer_ = null;
    super.destroy();
  }
}
