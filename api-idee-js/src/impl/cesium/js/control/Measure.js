/**
 * @module IDEE/impl/control/Measure
 */
import {
  Cartesian2,
  Cartesian3,
  Cartographic,
  CallbackProperty,
  Color,
  ColorMaterialProperty,
  CustomDataSource,
  Ellipsoid,
  EllipsoidalOccluder,
  PolygonHierarchy,
  PolylineDashMaterialProperty,
  SceneTransforms,
  ScreenSpaceEventHandler,
  ScreenSpaceEventType,
  Math as CesiumMath,
} from 'cesium';
import FacadeMeasure from 'IDEE/control/Measure';
import Control from './Control';
import tooltipPointerHTML from '../../../../templates/measure_pointer_tooltip';
import tooltipHTML from '../../../../templates/measure_tooltip';
import { compileSync } from '../../../../facade/js/util/Template';
import { isNullOrEmpty } from '../../../../facade/js/util/Utils';

const POLYGON = 'Polygon';
const COLOR_FINAL = Color.fromCssColorString('#337ceb');
const COLOR_SKETCH = Color.fromCssColorString('#b54d01');
const CLOSE_TOLERANCE_PX = 12; // píxeles, como snapTolerance de ol/interaction/Draw
const MIN_VERTEX_DISTANCE = 0.01; // metros, evita vértices duplicados (doble clic)

/**
 * @classdesc
 * Equivalente en Cesium de la clase `Overlay` de OpenLayers: elemento HTML anclado a una
 * coordenada [lon, lat] del globo. Su posición en pantalla se actualiza en cada frame.
 * @private
 */
class Overlay {
  constructor({ element, offset = [0, 0], positioning = 'bottom-center' }) {
    this.element_ = element;
    this.offset_ = offset;
    this.positioning_ = positioning;
    this.position_ = undefined;
    this.wrapper_ = document.createElement('div');
    Object.assign(this.wrapper_.style, {
      position: 'absolute',
      left: '0',
      top: '0',
      pointerEvents: 'none',
      display: 'none',
      zIndex: '1000',
    });
    this.wrapper_.appendChild(element);
  }

  getElement() {
    return this.element_;
  }

  getWrapper() {
    return this.wrapper_;
  }

  setOffset(offset) {
    this.offset_ = offset;
  }

  /**
   * @param {Array<number>} coordinate [lon, lat] en grados.
   */
  setPosition(coordinate) {
    this.position_ = isNullOrEmpty(coordinate)
      ? undefined : Cartesian3.fromDegrees(coordinate[0], coordinate[1]);
  }

  /**
   * Reposiciona el overlay en pantalla.
   * @param {Cesium.Scene} scene Escena.
   * @param {Cesium.EllipsoidalOccluder} occluder Oclusor del globo.
   */
  update(scene, occluder) {
    const screen = this.position_ && occluder.isPointVisible(this.position_)
      ? SceneTransforms.worldToWindowCoordinates(scene, this.position_, new Cartesian2())
      : undefined;
    if (!screen) {
      this.wrapper_.style.display = 'none';
      return;
    }
    const anchor = this.positioning_ === 'center-left' ? '0, -50%' : '-50%, -100%';
    const x = screen.x + this.offset_[0];
    const y = screen.y + this.offset_[1];
    this.wrapper_.style.display = 'block';
    this.wrapper_.style.transform = `translate(${x}px, ${y}px) translate(${anchor})`;
  }

  remove() {
    this.wrapper_.remove();
  }
}

/**
 * @classdesc
 * Hereda de {@link module:IDEE/impl/control/Control|Control}.
 * Control base para herramientas de medición en el mapa de Cesium. Proporciona la
 * funcionalidad de dibujar geometrías (líneas, polígonos) y calcular sus medidas
 * (distancia, área). Es el equivalente de `impl/ol/js/control/Measure`: conserva sus
 * métodos y su flujo (activate, draw start/end, tooltips, clear...), sustituyendo
 * VectorLayer/Draw/Overlay por CustomDataSource/ScreenSpaceEventHandler/Overlay HTML.
 *
 * Las coordenadas que manejan `formatGeometry` y `getTooltipCoordinate` son un array de
 * `[lon, lat]` en grados (en Cesium no hay proyección del mapa que transformar).
 *
 * @property {string} [type_] Tipo de geometría a medir (LineString o Polygon).
 * @property {Cesium.CustomDataSource} [layer_] Capa donde se dibuja la geometría.
 * @property {Cesium.ScreenSpaceEventHandler} [draw_] Interacción de dibujo.
 * @property {Overlay} [helpTooltip_] Tooltip que sigue al ratón.
 * @property {Overlay} [measureTooltip_] Tooltip con el resultado de la medida.
 * @property {IDEE.Map} [facadeMap_] Referencia al mapa de fachada.
 * @api stable
 * @extends {module:IDEE/impl/control/Control}
 */
class Measure extends Control {
  constructor(type) {
    super();

    /**
     * Type of the measure geometry
     * @private
     * @type {string}
     */
    this.type_ = type;

    /**
     * Data source layer to draw the measures
     * @private
     * @type {Cesium.CustomDataSource}
     */
    this.layer_ = this.createLayer_();

    /**
     * Map interaction
     * @private
     * @type {Cesium.ScreenSpaceEventHandler}
     */
    this.draw_ = null;

    /**
     * Overlay to show the help messages
     * @private
     * @type {Overlay}
     */
    this.helpTooltip_ = null;

    /**
     * The measure tooltip element
     * @private
     * @type {Overlay}
     */
    this.measureTooltip_ = null;

    /**
     * Facade of the map
     * @private
     * @type {IDEE.Map}
     */
    this.facadeMap_ = null;

    /**
     * Currently drawn feature: { positions, cursor, entities }.
     * @private
     * @type {Object}
     */
    this.currentFeature_ = null;

    /**
     * Currently drawn feature coordinate.
     * @private
     * @type {Array<number>}
     */
    this.tooltipCoord_ = null;

    /**
     * Finished measure tooltips.
     * @private
     * @type {array<Overlay>}
     */
    this.overlays_ = [];

    /**
     * All the overlays added to the map (they are repositioned on every frame).
     * @private
     * @type {array<Overlay>}
     */
    this.mapOverlays_ = [];

    /**
     * Default double click action of the viewer, saved while drawing.
     * @private
     * @type {Function}
     */
    this.previousDoubleClick_ = null;

    this.onPostRender_ = this.updateOverlays_.bind(this);
    this.onKeyUp_ = this.checkEscKey.bind(this);
  }

  /**
   * This function adds the control to the specified map
   *
   * @public
   * @function
   * @param {IDEE.Map} map - Map to add the control
   * @param {HTMLElement} element - template of this control
   * @api stable
   */
  addTo(map, element) {
    // adds layer
    map.getMapImpl().dataSources.add(this.layer_);
    map.getMapImpl().scene.postRender.addEventListener(this.onPostRender_);
    // super addTo
    super.addTo(map, element);
    this.createHelpTooltip_();
    this.createMeasureTooltip_();
  }

  /**
   * This function enables control pressed
   *
   * @public
   * @function
   * @api stable
   */
  activate() {
    const viewer = this.facadeMap_.getMapImpl();
    this.invokeEscKey();
    this.createHelpTooltip_();

    // el doble clic por defecto del visor haría "tracking" de las entidades pulsadas
    this.previousDoubleClick_ = viewer.screenSpaceEventHandler
      .getInputAction(ScreenSpaceEventType.LEFT_DOUBLE_CLICK);
    viewer.screenSpaceEventHandler.removeInputAction(ScreenSpaceEventType.LEFT_DOUBLE_CLICK);

    this.draw_ = this.createIteractionDraw_();
    this.active = true;
    this.createMeasureTooltip_();
    document.body.style.cursor = 'crosshair';
    document.addEventListener('keyup', this.onKeyUp_);
  }

  checkEscKey(evt) {
    if (evt.key === 'Escape' && this.active && this.element) {
      const button = this.element.querySelector('button');
      if (button) button.click();
    }
  }

  invokeEscKey() {
    try {
      document.dispatchEvent(new window.KeyboardEvent('keyup', {
        key: 'Escape',
        keyCode: 27,
        code: '',
        which: 69,
        shiftKey: false,
        ctrlKey: false,
        metaKey: false,
      }));
    } catch (err) {
      /* eslint-disable no-console */
      console.error(err);
    }
  }

  /**
   * This function dissable control
   *
   * @public
   * @function
   * @api stable
   */
  deactivate() {
    const viewer = this.facadeMap_ && this.facadeMap_.getMapImpl();
    if (viewer && !viewer.isDestroyed()) {
      document.body.style.cursor = 'default';
      if (this.previousDoubleClick_) {
        viewer.screenSpaceEventHandler.setInputAction(
          this.previousDoubleClick_,
          ScreenSpaceEventType.LEFT_DOUBLE_CLICK,
        );
      }
    }
    this.previousDoubleClick_ = null;
    document.removeEventListener('keyup', this.onKeyUp_);

    if (this.draw_) {
      this.draw_.destroy();
      this.draw_ = null;
    }
    this.removeCurrentFeature_();
    if (!isNullOrEmpty(this.helpTooltip_)) {
      this.removeOverlay_(this.helpTooltip_);
    }
    if (!isNullOrEmpty(this.measureTooltip_)) {
      this.removeOverlay_(this.measureTooltip_);
    }
    if (this.element) this.element.classList.remove('activated');
    this.active = false;
  }

  /**
   * This function create the layer to draw the measures
   *
   * @function
   * @private
   * @return {Cesium.CustomDataSource} layer - Data source
   */
  createLayer_() {
    return new CustomDataSource('measure');
  }

  /**
   * This function create interaction draw
   *
   * @private
   * @function
   * @return {Cesium.ScreenSpaceEventHandler} draw - Interaction draw
   */
  createIteractionDraw_() {
    const draw = new ScreenSpaceEventHandler(this.facadeMap_.getMapImpl().scene.canvas);
    draw.setInputAction(this.onDrawClick_.bind(this), ScreenSpaceEventType.LEFT_CLICK);
    draw.setInputAction((evt) => {
      this.pointerMoveHandler_({ coordinate: this.pickCoordinate_(evt.endPosition) });
    }, ScreenSpaceEventType.MOUSE_MOVE);
    draw.setInputAction(this.finishDraw_.bind(this), ScreenSpaceEventType.LEFT_DOUBLE_CLICK);
    return draw;
  }

  /**
   * This function create tooltip with the help
   *
   * @private
   * @function
   */
  createHelpTooltip_() {
    if (!isNullOrEmpty(this.helpTooltip_)) {
      this.removeOverlay_(this.helpTooltip_);
    }
    const helpTooltipElement = compileSync(tooltipPointerHTML, {
      jsonp: true,
      vars: {
        translations: FacadeMeasure.translation.text,
      },
    });

    this.helpTooltip_ = new Overlay({
      element: helpTooltipElement,
      offset: [15, 0],
      positioning: 'center-left',
    });
    this.addOverlay_(this.helpTooltip_);
  }

  /**
   * This function create Measure tooltip
   *
   * @private
   * @function
   */
  createMeasureTooltip_() {
    const measureTooltipElement = compileSync(tooltipHTML, {
      jsonp: true,
      vars: {
        translations: FacadeMeasure.translation.text,
      },
    });

    if (!isNullOrEmpty(this.measureTooltip_)) {
      this.overlays_.push(this.measureTooltip_);
    }
    this.measureTooltip_ = new Overlay({
      element: measureTooltipElement,
      offset: [0, -15],
      positioning: 'bottom-center',
    });
    this.addOverlay_(this.measureTooltip_);
  }

  /**
   * Click handler of the draw interaction: adds a vertex (and starts the drawing
   * when it is the first one).
   *
   * @private
   * @function
   * @param {Object} evt - Cesium event (position)
   */
  onDrawClick_(evt) {
    const position = this.pick_(evt.position);
    if (!position) return;

    if (!this.currentFeature_) {
      this.onDrawStart_({ coordinate: this.toDegrees_([position])[0] });
    }
    const { positions } = this.currentFeature_;
    const last = positions[positions.length - 1];
    if (last && Cartesian3.distance(last, position) < MIN_VERTEX_DISTANCE) {
      // Como en OL: volver a pulsar el último vértice cierra la geometría
      this.finishDraw_();
      return;
    }
    // Como en OL: pulsar el primer vértice de un polígono lo cierra
    if (this.type_ === POLYGON && positions.length >= 3
      && this.isNearPixel_(positions[0], evt.position)) {
      this.finishDraw_();
      return;
    }

    positions.push(position);
    this.currentFeature_.cursor = position;
    this.onGeometryChange_();
  }

  /**
   * This function allows start to draw
   * @private
   * @function
   * @param {Object} evt - Event draw start
   */
  onDrawStart_(evt) {
    this.currentFeature_ = { positions: [], cursor: null, entities: [] };
    this.tooltipCoord_ = evt.coordinate;
    this.createSketchEntities_(this.currentFeature_);
  }

  /**
   * Finishes the drawing (double click). A geometry without enough
   * vertices is discarded.
   *
   * @private
   * @function
   */
  finishDraw_() {
    if (!this.currentFeature_) return;
    const min = this.type_ === POLYGON ? 3 : 2;
    if (this.currentFeature_.positions.length < min) {
      this.removeCurrentFeature_();
      this.measureTooltip_.getElement().innerHTML = '';
      this.measureTooltip_.setPosition(null);
      return;
    }
    this.onDrawEnd_({ feature: this.currentFeature_ });
  }

  /**
   * Whether a position is within CLOSE_TOLERANCE_PX pixels of a screen point.
   *
   * @private
   * @function
   * @param {Cesium.Cartesian3} position - World position
   * @param {Cesium.Cartesian2} pixel - Screen point
   * @return {boolean}
   */
  isNearPixel_(position, pixel) {
    const screen = SceneTransforms.worldToWindowCoordinates(
      this.facadeMap_.getMapImpl().scene,
      position,
    );
    return !!screen && Cartesian2.distance(screen, pixel) <= CLOSE_TOLERANCE_PX;
  }

  /**
   * This function allows end to draw
   *
   * @private
   * @function
   * @param {Object} evt - Event draw end
   */
  onDrawEnd_(evt) {
    const { positions } = evt.feature;
    this.removeCurrentFeature_();
    this.createFinalEntities_(positions);

    this.measureTooltip_.getElement().classList.add('static');
    this.measureTooltip_.setOffset([0, -7]);

    this.createMeasureTooltip_();
  }

  /**
   * Handle pointer move.
   *
   * private
   * function
   * @param {Object} evt - Event pointer move (coordinate)
   */
  pointerMoveHandler_(evt) {
    const { coordinate } = evt;
    if (!coordinate) return;

    let helpMsg = this.helpMsg_;
    if (this.currentFeature_) {
      helpMsg = this.helpMsgContinue_;
    }
    if (!isNullOrEmpty(this.helpTooltip_)) {
      this.helpTooltip_.getElement().innerHTML = helpMsg;
      this.helpTooltip_.setPosition(coordinate);
    }

    if (this.currentFeature_) {
      this.currentFeature_.cursor = Cartesian3.fromDegrees(coordinate[0], coordinate[1]);
      this.onGeometryChange_();
    }
  }

  /**
   * Handle geometry change.
   * private
   * function
   */
  onGeometryChange_() {
    const { positions, cursor } = this.currentFeature_;
    const geometry = this.toDegrees_(cursor ? [...positions, cursor] : positions);
    const tooltipText = this.formatGeometry(geometry);
    const tooltipCoord = this.getTooltipCoordinate(geometry);

    if (!isNullOrEmpty(this.measureTooltip_)) {
      this.measureTooltip_.getElement().innerHTML = tooltipText;
      this.measureTooltip_.setPosition(tooltipCoord);
    }
  }

  /**
   * Clear all measures
   *
   * @public
   * @function
   * @api stable
   */
  clear() {
    if (!isNullOrEmpty(this.layer_)) {
      this.layer_.entities.removeAll();
    }
    this.currentFeature_ = null;
    this.overlays_.forEach((overlay) => {
      this.removeOverlay_(overlay);
    }, this);
    this.overlays_.length = 0;
  }

  /**
   * This function destroys this control and cleaning the HTML
   *
   * @public
   * @function
   * @api stable
   */
  destroy() {
    this.deactivate();
    const viewer = this.facadeMap_ && this.facadeMap_.getMapImpl();
    if (viewer && !viewer.isDestroyed()) {
      viewer.scene.postRender.removeEventListener(this.onPostRender_);
      viewer.dataSources.remove(this.layer_, true);
    }
    this.clear();
    super.destroy();
    this.overlays_.length = 0;
  }

  // ---------------------------------------------------------------------------
  // Utilidades propias de la implementación Cesium
  // ---------------------------------------------------------------------------

  /**
   * Entidades provisionales de la geometría en curso (siguen al cursor).
   * La línea y el polígono se dibujan pegados al terreno y con trazado geodésico
   * (lo que en OL se consigue con `getGeodesicFeature`).
   *
   * @private
   * @param {Object} feature Geometría en curso.
   */
  createSketchEntities_(feature) {
    const getPositions = () => (feature.cursor
      ? [...feature.positions, feature.cursor] : feature.positions.slice());

    feature.entities.push(this.layer_.entities.add({
      polyline: {
        positions: new CallbackProperty(() => {
          const positions = getPositions();
          return (this.type_ === POLYGON && positions.length > 2)
            ? [...positions, positions[0]] : positions;
        }, false),
        width: 2,
        clampToGround: true,
        material: new PolylineDashMaterialProperty({ color: COLOR_SKETCH, dashLength: 10 }),
      },
    }));

    if (this.type_ === POLYGON) {
      feature.entities.push(this.layer_.entities.add({
        polygon: {
          hierarchy: new CallbackProperty(() => {
            const positions = getPositions();
            return positions.length >= 3 ? new PolygonHierarchy(positions) : undefined;
          }, false),
          material: new ColorMaterialProperty(Color.WHITE.withAlpha(0.5)),
        },
      }));
    }
  }

  /**
   * Entidades estáticas de la medida terminada.
   *
   * @private
   * @param {Array<Cesium.Cartesian3>} positions Vértices.
   */
  createFinalEntities_(positions) {
    const isPolygon = this.type_ === POLYGON;
    this.layer_.entities.add({
      polyline: {
        positions: isPolygon ? [...positions, positions[0]] : positions,
        width: 2,
        clampToGround: true,
        material: COLOR_FINAL,
      },
    });
    if (isPolygon) {
      this.layer_.entities.add({
        polygon: {
          hierarchy: new PolygonHierarchy(positions),
          material: COLOR_FINAL.withAlpha(0.2),
        },
      });
    }
  }

  /**
   * Descarta la geometría en curso y sus entidades.
   *
   * @private
   */
  removeCurrentFeature_() {
    if (this.currentFeature_) {
      this.currentFeature_.entities.forEach((entity) => this.layer_.entities.remove(entity));
    }
    this.currentFeature_ = null;
  }

  /**
   * Equivalente a `map.addOverlay` de OL.
   *
   * @private
   * @param {Overlay} overlay Overlay.
   */
  addOverlay_(overlay) {
    this.facadeMap_.getMapImpl().container.appendChild(overlay.getWrapper());
    this.mapOverlays_.push(overlay);
  }

  /**
   * Equivalente a `map.removeOverlay` de OL.
   *
   * @private
   * @param {Overlay} overlay Overlay.
   */
  removeOverlay_(overlay) {
    overlay.remove();
    this.mapOverlays_ = this.mapOverlays_.filter((o) => o !== overlay);
  }

  /**
   * Reposiciona en pantalla los overlays anclados al globo (cada frame).
   *
   * @private
   */
  updateOverlays_() {
    const viewer = this.facadeMap_ && this.facadeMap_.getMapImpl();
    if (!viewer || viewer.isDestroyed() || this.mapOverlays_.length === 0) return;
    const occluder = new EllipsoidalOccluder(Ellipsoid.WGS84, viewer.camera.positionWC);
    this.mapOverlays_.forEach((overlay) => overlay.update(viewer.scene, occluder));
  }

  /**
   * @private
   * @param {Cesium.Cartesian2} pixel Píxel del visor.
   * @return {Array<number>|undefined} Coordenada [lon, lat, altura] bajo el píxel.
   */
  pickCoordinate_(pixel) {
    // eslint-disable-next-line no-underscore-dangle
    return this.facadeMap_.getImpl().pickCoordinate_(pixel);
  }

  /**
   * @private
   * @param {Cesium.Cartesian2} pixel Píxel del visor.
   * @return {Cesium.Cartesian3|undefined} Posición a altura 0 (entidades pegadas al terreno).
   */
  pick_(pixel) {
    const coord = this.pickCoordinate_(pixel);
    return coord ? Cartesian3.fromDegrees(coord[0], coord[1]) : undefined;
  }

  /**
   * @private
   * @param {Array<Cesium.Cartesian3>} positions Posiciones.
   * @return {Array<Array<number>>} Coordenadas [lon, lat] en grados.
   */
  toDegrees_(positions) {
    return positions.map((position) => {
      const c = Cartographic.fromCartesian(position);
      return [CesiumMath.toDegrees(c.longitude), CesiumMath.toDegrees(c.latitude)];
    });
  }
}

export default Measure;
