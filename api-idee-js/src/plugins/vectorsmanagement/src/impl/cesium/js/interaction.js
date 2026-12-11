/**
 * Interacciones 3D de VectorsManagement sobre el visor de Cesium: la base común, la
 * selección por clic y el dibujo de puntos, líneas y polígonos.
 */
import {
  CallbackPositionProperty,
  CallbackProperty,
  Cartesian2,
  Color,
  CustomDataSource,
  KeyboardEventModifier,
  PolygonHierarchy,
  ScreenSpaceEventHandler,
  ScreenSpaceEventType,
} from 'cesium';
import {
  featuresAtPixel,
  pickCoordinate,
  toCartesian,
  toPixel,
} from './cesiumutils';

/**
 * Distancia en píxeles por debajo de la cual dos clics se consideran el mismo punto.
 * @const
 * @type {Number}
 */
const CLICK_TOLERANCE = 6;

/**
 * Modificadores de teclado que Cesium distingue en los eventos del ratón. Sin registrar
 * una acción para cada uno, un clic con la tecla pulsada no llega a la interacción.
 * @const
 * @type {Array<Object>}
 */
const MODIFIERS = [
  { modifier: undefined, keys: { ctrl: false, alt: false, shift: false } },
  { modifier: KeyboardEventModifier.CTRL, keys: { ctrl: true, alt: false, shift: false } },
  { modifier: KeyboardEventModifier.ALT, keys: { ctrl: false, alt: true, shift: false } },
  { modifier: KeyboardEventModifier.SHIFT, keys: { ctrl: false, alt: false, shift: true } },
];

/**
 * Color de los elementos temporales de las interacciones (bocetos, tiradores, guías).
 * @const
 * @type {Cesium.Color}
 */
export const SKETCH_COLOR = Color.fromCssColorString('#71a7d3');

/**
 * Tipos de evento del ratón de Cesium.
 * @const
 * @type {Object}
 */
export const EVENTS = ScreenSpaceEventType;

/**
 * @classdesc
 * Interacción sobre el visor de Cesium. Se registra con el mapa de la API
 * (map.getImpl().addInteraction), que llama a activate y deactivate. Mientras está activa
 * desactiva el doble clic del visor (seguir una entidad), dibuja sus elementos temporales
 * en una fuente de datos propia y puede bloquear la cámara durante un arrastre.
 */
export default class Interaction {
  /**
   * @constructor
   * @param {IDEE.Map} map Mapa de fachada.
   */
  constructor(map) {
    this.facadeMap_ = map;
    this.viewer_ = null;
    this.handler_ = null;
    this.overlay_ = null;
    this.doubleClickAction_ = null;
    this.cameraInputs_ = true;
    this.cursor_ = '';
  }

  /**
   * Añade la interacción al mapa.
   * @public
   * @function
   */
  add() {
    this.facadeMap_.getImpl().addInteraction(this);
  }

  /**
   * Quita la interacción del mapa.
   * @public
   * @function
   */
  remove() {
    this.facadeMap_.getImpl().removeInteraction(this);
  }

  /**
   * Indica si la interacción está activa en el visor.
   * @public
   * @function
   * @returns {Boolean} Verdadero si está activa.
   */
  isActive() {
    return this.viewer_ !== null;
  }

  /**
   * Activa la interacción (lo llama el mapa).
   * @public
   * @function
   * @param {Cesium.Viewer} viewer Visor.
   */
  activate(viewer) {
    this.viewer_ = viewer;
    this.handler_ = new ScreenSpaceEventHandler(viewer.scene.canvas);
    this.overlay_ = new CustomDataSource('vectorsmanagement-interaction');
    viewer.dataSources.add(this.overlay_);
    const defaultHandler = viewer.screenSpaceEventHandler;
    this.doubleClickAction_ = defaultHandler.getInputAction(EVENTS.LEFT_DOUBLE_CLICK);
    defaultHandler.removeInputAction(EVENTS.LEFT_DOUBLE_CLICK);
    this.onActivate();
    viewer.scene.requestRender();
  }

  /**
   * Desactiva la interacción (lo llama el mapa).
   * @public
   * @function
   */
  deactivate() {
    if (this.viewer_) {
      this.onDeactivate();
      this.setCameraEnabled(true);
      this.setCursor();
      this.handler_.destroy();
      this.handler_ = null;
      if (this.doubleClickAction_) {
        this.viewer_.screenSpaceEventHandler
          .setInputAction(this.doubleClickAction_, EVENTS.LEFT_DOUBLE_CLICK);
      }
      this.doubleClickAction_ = null;
      if (!this.viewer_.isDestroyed() && this.viewer_.dataSources.contains(this.overlay_)) {
        this.viewer_.dataSources.remove(this.overlay_, true);
      }
      this.overlay_ = null;
      this.viewer_.scene.requestRender();
      this.viewer_ = null;
    }
  }

  /**
   * Registra la función de un evento del ratón para cualquier combinación de teclas.
   * @protected
   * @function
   * @param {Cesium.ScreenSpaceEventType} type Tipo de evento.
   * @param {function(Object, Object)} callback Recibe el evento de Cesium y las teclas
   * pulsadas ({ ctrl, alt, shift }).
   */
  on(type, callback) {
    MODIFIERS.forEach(({ modifier, keys }) => {
      this.handler_.setInputAction((event) => callback(event, keys), type, modifier);
    });
  }

  /**
   * Activa o desactiva el movimiento de la cámara (durante los arrastres).
   * @protected
   * @function
   * @param {Boolean} enabled Verdadero para permitir mover la cámara.
   */
  setCameraEnabled(enabled) {
    if (this.viewer_ && this.cameraInputs_ !== enabled) {
      this.viewer_.scene.screenSpaceCameraController.enableInputs = enabled;
      this.cameraInputs_ = enabled;
    }
  }

  /**
   * Cambia el cursor del visor; sin valor, recupera el del visor.
   * @protected
   * @function
   * @param {String} [cursor] Cursor CSS.
   */
  setCursor(cursor = '') {
    if (this.viewer_ && this.cursor_ !== cursor) {
      this.viewer_.canvas.style.cursor = cursor;
      this.cursor_ = cursor;
    }
  }

  /**
   * Fuente de datos de los elementos temporales de la interacción.
   * @protected
   * @function
   * @returns {Cesium.EntityCollection} Entidades temporales.
   */
  get sketch() {
    return this.overlay_.entities;
  }

  /**
   * Visor de Cesium.
   * @protected
   * @function
   * @returns {Cesium.Viewer} Visor.
   */
  get viewer() {
    return this.viewer_;
  }

  /**
   * Pide un nuevo fotograma (el visor puede pintar solo bajo demanda).
   * @protected
   * @function
   */
  requestRender() {
    this.viewer_?.scene.requestRender();
  }

  /**
   * Se llama al activar la interacción.
   * @protected
   * @function
   */
  onActivate() {}

  /**
   * Se llama al desactivar la interacción.
   * @protected
   * @function
   */
  onDeactivate() {}
}

/**
 * @classdesc
 * Selección de objetos de una capa por clic, como ol.interaction.Select: un clic
 * sustituye la selección y, con la tecla de alternar pulsada, añade o quita el objeto.
 * Solo se notifica cuando la selección tiene algún objeto; un clic fuera de los objetos
 * vacía la selección interna sin notificar.
 */
export class SelectInteraction extends Interaction {
  /**
   * @constructor
   * @param {IDEE.Map} map Mapa de fachada.
   * @param {Object} options Opciones.
   * @param {function(): IDEE.layer.Vector} options.getLayer Capa en la que se selecciona.
   * @param {function(Array<IDEE.Feature>)} options.onSelect Recibe la selección.
   * @param {Array<IDEE.Feature>} [options.features] Selección inicial.
   * @param {String} [options.toggleKey='ctrl'] Tecla que alterna objetos (ctrl o shift).
   * @param {function(Cesium.Cartesian2): Boolean} [options.ignorePixel] Indica si un clic
   * pertenece a otra interacción (por ejemplo, un tirador de vértice) y no selecciona.
   */
  constructor(map, {
    getLayer, onSelect, features = [], toggleKey = 'ctrl', ignorePixel = () => false,
  }) {
    super(map);
    this.getLayer_ = getLayer;
    this.onSelect_ = onSelect;
    this.selected_ = features.slice();
    this.toggleKey_ = toggleKey;
    this.ignorePixel_ = ignorePixel;
  }

  /**
   * Objetos seleccionados.
   * @public
   * @function
   * @returns {Array<IDEE.Feature>} Objetos.
   */
  getFeatures() {
    return this.selected_.slice();
  }

  /**
   * Sustituye la selección sin notificarla.
   * @public
   * @function
   * @param {Array<IDEE.Feature>} features Objetos.
   */
  setFeatures(features) {
    this.selected_ = features.slice();
  }

  /**
   * @protected
   * @function
   */
  onActivate() {
    this.on(EVENTS.LEFT_CLICK, (event, keys) => this.select(event.position, keys));
  }

  /**
   * Selecciona el objeto bajo un píxel.
   * @public
   * @function
   * @param {Cesium.Cartesian2} pixel Píxel.
   * @param {Object} [keys] Teclas pulsadas ({ ctrl, alt, shift }).
   * @returns {Boolean} Verdadero si se ha notificado una selección.
   */
  select(pixel, keys = {}) {
    const layer = this.getLayer_();
    let notified = false;
    if (layer && this.viewer && !this.ignorePixel_(pixel)) {
      const [feature] = featuresAtPixel(this.viewer, layer, pixel);
      const toggle = Boolean(keys[this.toggleKey_]);
      if (feature) {
        if (toggle) {
          this.selected_ = this.selected_.includes(feature)
            ? this.selected_.filter((f) => f !== feature) : [...this.selected_, feature];
        } else {
          this.selected_ = [feature];
        }
        if (this.selected_.length > 0) {
          this.onSelect_(this.selected_.slice());
          notified = true;
        }
      } else if (!toggle) {
        this.selected_ = [];
      }
    }
    return notified;
  }
}

/**
 * @classdesc
 * Dibujo de un punto, una línea o un polígono con los gestos de ol.interaction.Draw: cada
 * clic añade un vértice y el doble clic termina (también un clic sobre el último vértice
 * de una línea o sobre el primero de un polígono). Las coordenadas guardan la altura del
 * terreno (o de las teselas 3D) bajo el cursor y pasan por la función de ajuste.
 */
export class DrawInteraction extends Interaction {
  /**
   * @constructor
   * @param {IDEE.Map} map Mapa de fachada.
   * @param {Object} options Opciones.
   * @param {String} options.type Point, LineString o Polygon.
   * @param {function(Object)} options.onEnd Recibe la geometría GeoJSON dibujada.
   * @param {function(Cesium.Cartesian2, Array<Number>, Object): Array<Number>} [options.snap]
   * Ajusta una coordenada.
   * @param {function(Array<Number>): Boolean} [options.canStart] Indica si el dibujo puede
   * empezar en una coordenada.
   */
  constructor(map, {
    type, onEnd, snap = (pixel, coordinate) => coordinate, canStart = () => true,
  }) {
    super(map);
    this.type_ = type;
    this.onEnd_ = onEnd;
    this.snap_ = snap;
    this.canStart_ = canStart;
    this.points_ = [];
    this.cursor_ = null;
  }

  /**
   * @protected
   * @function
   */
  onActivate() {
    const positions = () => [...this.points_, this.cursor_].filter(Boolean).map(toCartesian);
    this.cursorEntity_ = this.sketch.add({
      position: new CallbackPositionProperty(
        () => (this.cursor_ ? toCartesian(this.cursor_) : undefined),
        false,
      ),
      point: {
        pixelSize: 8,
        color: SKETCH_COLOR,
        outlineColor: Color.WHITE,
        outlineWidth: 1,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
      },
    });
    if (this.type_ !== 'Point') {
      this.sketch.add({
        polyline: {
          positions: new CallbackProperty(() => {
            const line = positions();
            return this.type_ === 'Polygon' && line.length > 2 ? [...line, line[0]] : line;
          }, false),
          width: 2,
          material: SKETCH_COLOR,
          depthFailMaterial: SKETCH_COLOR,
        },
      });
    }
    if (this.type_ === 'Polygon') {
      this.sketch.add({
        polygon: {
          hierarchy: new CallbackProperty(
            () => new PolygonHierarchy(positions()),
            false,
          ),
          perPositionHeight: true,
          material: SKETCH_COLOR.withAlpha(0.25),
        },
      });
    }
    this.on(EVENTS.MOUSE_MOVE, (event) => {
      this.cursor_ = this.pick_(event.endPosition);
      this.requestRender();
    });
    this.on(EVENTS.LEFT_CLICK, (event) => this.click_(event.position));
    this.on(EVENTS.LEFT_DOUBLE_CLICK, () => this.finish());
  }

  /**
   * @protected
   * @function
   */
  onDeactivate() {
    this.points_ = [];
    this.cursor_ = null;
  }

  /**
   * Coordenada ajustada bajo un píxel.
   * @private
   * @function
   */
  pick_(pixel) {
    const coordinate = pickCoordinate(this.viewer, pixel);
    return coordinate ? this.snap_(pixel, coordinate, { sketch: this.points_ }) : null;
  }

  /**
   * Añade un vértice o termina el dibujo.
   * @private
   * @function
   */
  click_(pixel) {
    const coordinate = this.pick_(pixel);
    if (coordinate && (this.points_.length > 0 || this.canStart_(coordinate))) {
      if (this.type_ === 'Point') {
        this.points_ = [coordinate];
        this.finish();
      } else {
        const near = (point) => {
          const screen = point ? toPixel(this.viewer, point) : null;
          return screen ? Cartesian2.distance(screen, pixel) < CLICK_TOLERANCE : false;
        };
        const last = this.points_[this.points_.length - 1];
        if (near(last)) {
          if (this.type_ === 'LineString') this.finish();
        } else if (this.type_ === 'Polygon' && this.points_.length > 2 && near(this.points_[0])) {
          this.finish();
        } else {
          this.points_.push(coordinate);
          this.requestRender();
        }
      }
    }
  }

  /**
   * Termina el dibujo si tiene vértices suficientes y entrega la geometría.
   * @public
   * @function
   */
  finish() {
    const points = this.points_;
    const minimum = { Point: 1, LineString: 2, Polygon: 3 }[this.type_];
    if (points.length >= minimum) {
      this.points_ = [];
      const geometry = {
        Point: () => ({ type: 'Point', coordinates: points[0] }),
        LineString: () => ({ type: 'LineString', coordinates: points }),
        Polygon: () => ({ type: 'Polygon', coordinates: [[...points, points[0]]] }),
      }[this.type_]();
      this.requestRender();
      this.onEnd_(geometry);
    }
  }
}
