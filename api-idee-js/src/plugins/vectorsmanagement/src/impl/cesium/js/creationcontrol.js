/**
 * @module IDEE/impl/control/Creationcontrol
 */
import Interaction, {
  DrawInteraction,
  EVENTS,
  SKETCH_COLOR,
} from './interaction';
import SnapManager from './snapmanager';
import {
  createFeature,
  localFrame,
  pickCoordinate,
  terrainHeight,
  toCartesian,
  transformCoordinate,
} from './cesiumutils';

/**
 * Lados de la figura por defecto (cuadrilátero).
 * @const
 * @type {Number}
 */
const DEFAULT_SIDES = 4;

/**
 * Distancia en píxeles por debajo de la cual soltar el ratón no termina la figura (se
 * sigue dibujando hasta el siguiente clic).
 * @const
 * @type {Number}
 */
const DRAG_TOLERANCE = 4;

/**
 * Vértices de un polígono de n lados inscrito en una caja local [minX, minY, maxX, maxY].
 * @param {Number} sides Lados.
 * @param {Array<Number>} box Caja en metros.
 * @returns {Array<Array<Number>>} Vértices locales.
 */
const fitToBox = (sides, [minX, minY, maxX, maxY]) => {
  const start = sides === 4 ? Math.PI / 4 : Math.PI / 2;
  const unit = Array.from({ length: sides }, (v, i) => {
    const angle = start + (2 * Math.PI * i) / sides;
    return [Math.cos(angle), Math.sin(angle)];
  });
  const ux = unit.map(([x]) => x);
  const uy = unit.map(([, y]) => y);
  const [ux0, ux1, uy0, uy1] = [Math.min(...ux), Math.max(...ux), Math.min(...uy), Math.max(...uy)];
  return unit.map(([x, y]) => [
    minX + ((x - ux0) / (ux1 - ux0 || 1)) * (maxX - minX),
    minY + ((y - uy0) / (uy1 - uy0 || 1)) * (maxY - minY),
  ]);
};

/**
 * @classdesc
 * Dibujo de figuras de n lados con los gestos de DrawRegular de ol-ext: la figura ocupa
 * la caja entre el punto inicial y el cursor (cuadrada salvo que sea irregular); con
 * Ctrl se centra en el punto inicial y, si es regular, gira con el cursor. Se dibuja
 * arrastrando o con clic, movimiento y clic.
 */
class FigureInteraction extends Interaction {
  /**
   * @constructor
   * @param {IDEE.Map} map Mapa de fachada.
   * @param {Object} options Opciones.
   * @param {Number} options.sides Lados de la figura.
   * @param {function(): Boolean} options.isRegular Indica si la figura es regular.
   * @param {function(Cesium.Cartesian2, Array<Number>, Object): Array<Number>} options.snap
   * Ajusta una coordenada.
   * @param {function(Object)} options.onEnd Recibe el polígono GeoJSON dibujado.
   */
  constructor(map, {
    sides, isRegular, snap, onEnd,
  }) {
    super(map);
    this.sides_ = sides;
    this.isRegular_ = isRegular;
    this.snap_ = snap;
    this.onEnd_ = onEnd;
    this.reset_();
  }

  /**
   * Cambia el número de lados.
   * @public
   * @function
   * @param {Number} sides Lados.
   */
  setSides(sides) {
    this.sides_ = sides;
  }

  /**
   * @protected
   * @function
   */
  onActivate() {
    this.sketch.add({
      polygon: {
        hierarchy: new Cesium.CallbackProperty(
          () => new Cesium.PolygonHierarchy(this.vertices_.map(toCartesian)),
          false,
        ),
        perPositionHeight: true,
        material: SKETCH_COLOR.withAlpha(0.25),
      },
      polyline: {
        positions: new Cesium.CallbackProperty(() => (this.vertices_.length > 0
          ? [...this.vertices_, this.vertices_[0]].map(toCartesian) : []), false),
        width: 2,
        material: SKETCH_COLOR,
        depthFailMaterial: SKETCH_COLOR,
      },
    });
    this.on(EVENTS.LEFT_DOWN, (event, keys) => this.down_(event.position, keys));
    this.on(EVENTS.MOUSE_MOVE, (event, keys) => this.move_(event.endPosition, keys));
    this.on(EVENTS.LEFT_UP, (event, keys) => this.up_(event.position, keys));
  }

  /**
   * @protected
   * @function
   */
  onDeactivate() {
    this.reset_();
  }

  /**
   * @private
   * @function
   */
  reset_() {
    this.start_ = null;
    this.downPixel_ = null;
    this.following_ = false;
    this.vertices_ = [];
  }

  /**
   * @private
   * @function
   */
  pick_(pixel, sketch = []) {
    const coordinate = pickCoordinate(this.viewer, pixel);
    return coordinate ? this.snap_(pixel, coordinate, { sketch }) : null;
  }

  /**
   * @private
   * @function
   */
  down_(pixel, keys) {
    if (this.start_ && this.following_) {
      this.finish_(pixel, keys);
    } else {
      const start = this.pick_(pixel);
      if (start) {
        this.start_ = start;
        this.downPixel_ = pixel.clone();
        this.setCameraEnabled(false);
      }
    }
  }

  /**
   * @private
   * @function
   */
  move_(pixel, keys) {
    if (this.start_) {
      const cursor = this.pick_(pixel, [this.start_]);
      if (cursor) this.vertices_ = this.compute_(cursor, keys);
      this.requestRender();
    }
  }

  /**
   * @private
   * @function
   */
  up_(pixel, keys) {
    if (this.start_ && !this.following_) {
      this.setCameraEnabled(true);
      if (Cesium.Cartesian2.distance(pixel, this.downPixel_) < DRAG_TOLERANCE) {
        this.following_ = true;
      } else {
        this.finish_(pixel, keys);
      }
    }
  }

  /**
   * Termina la figura y entrega el polígono.
   * @private
   * @function
   */
  finish_(pixel, keys) {
    const cursor = this.pick_(pixel, [this.start_]);
    const vertices = cursor ? this.compute_(cursor, keys) : this.vertices_;
    this.reset_();
    this.setCameraEnabled(true);
    this.requestRender();
    if (vertices.length >= 3) {
      this.onEnd_({ type: 'Polygon', coordinates: [[...vertices, vertices[0]]] });
    }
  }

  /**
   * Vértices de la figura entre el punto inicial y el cursor, con la altura del terreno.
   * @private
   * @function
   * @returns {Array<Array<Number>>} Vértices [lon, lat, altura].
   */
  compute_(cursor, { ctrl } = {}) {
    const frame = localFrame(this.start_);
    const [x, y] = frame.toLocal(cursor);
    const regular = this.isRegular_();
    const radius = Math.hypot(x, y);
    let local = [];
    if (radius > 0) {
      if (ctrl && regular) {
        const rotation = Math.atan2(y, x);
        local = Array.from({ length: this.sides_ }, (v, i) => {
          const angle = rotation + (2 * Math.PI * i) / this.sides_;
          return [radius * Math.cos(angle), radius * Math.sin(angle)];
        });
      } else if (ctrl) {
        local = fitToBox(this.sides_, [-Math.abs(x), -Math.abs(y), Math.abs(x), Math.abs(y)]);
      } else {
        const side = Math.max(Math.abs(x), Math.abs(y));
        const [w, h] = regular ? [Math.sign(x) * side, Math.sign(y) * side] : [x, y];
        local = fitToBox(this.sides_, [
          Math.min(0, w), Math.min(0, h), Math.max(0, w), Math.max(0, h),
        ]);
      }
    }
    return local.map(([lx, ly]) => {
      const [lon, lat] = frame.toCoordinate([lx, ly, 0]);
      return [lon, lat, terrainHeight(this.viewer, lon, lat, this.start_[2] || 0)];
    });
  }
}

/**
 * @classdesc
 * Implementación Cesium de la herramienta de dibujo (DRAWING y SNAPPING): puntos, líneas,
 * polígonos, figuras, puntos por coordenadas y objetos multiparte. Cada vértice guarda la
 * altura del terreno (o de las teselas 3D) donde se dibuja.
 *
 * @extends {IDEE.impl.Control}
 */
export default class Creationcontrol extends IDEE.impl.Control {
  /**
   * @constructor
   * @param {IDEE.Map} map Mapa de fachada.
   * @api
   */
  constructor(map) {
    super();
    this.facadeMap_ = map;
    this.snapManager_ = new SnapManager(map);
    this.layer_ = null;
    this.draw_ = null;
    this.figure_ = null;
  }

  /**
   * Define la capa de dibujo, en la que se añaden los objetos terminados.
   *
   * @public
   * @function
   * @param {IDEE.layer.Vector} layer Capa.
   * @api
   */
  setLayer(layer) {
    this.layer_ = layer;
  }

  /**
   * Vacía la capa de dibujo.
   *
   * @public
   * @function
   * @api
   */
  clearVectorSource() {
    if (this.layer_) this.clearLayer(this.layer_);
  }

  /**
   * Vacía una capa, incluidos los objetos que todavía se están añadiendo.
   *
   * @public
   * @function
   * @param {IDEE.layer.Vector} layer Capa.
   * @api
   */
  clearLayer(layer) {
    layer.removeFeatures(layer.getFeatures(true));
  }

  /**
   * Añade un objeto a la capa de dibujo.
   *
   * @public
   * @function
   * @param {IDEE.Feature} feature Objeto geográfico.
   * @api
   */
  addFeatureToVectorSource(feature) {
    if (this.layer_) this.layer_.addFeatures(feature);
  }

  /**
   * Indica si la capa de dibujo tiene el objeto o lo está añadiendo (en Cesium las
   * entidades se añaden de forma asíncrona).
   *
   * @public
   * @function
   * @param {IDEE.Feature} feature Objeto geográfico.
   * @returns {Boolean} Verdadero si la capa lo ha incorporado.
   * @api
   */
  hasFeature(feature) {
    const impl = this.layer_?.getImpl();
    let contained;
    if (typeof impl?.containsFeature === 'function') {
      contained = impl.containsFeature(feature);
    } else {
      contained = Boolean(this.layer_?.getFeatures(true).includes(feature));
    }
    return contained;
  }

  /**
   * Inicia el dibujo de un tipo de geometría.
   *
   * @public
   * @function
   * @param {String} geometry Point, LineString o Polygon.
   * @param {Object} snapOptions Opciones de ajuste.
   * @api
   */
  addDrawInteraction(geometry, snapOptions) {
    this.removeDrawInteraction();
    this.draw_ = new DrawInteraction(this.facadeMap_, {
      type: geometry,
      snap: (pixel, coordinate, context) => this.snapManager_.snap(pixel, coordinate, context),
      onEnd: (drawn) => this.finishDrawing_(drawn, 'onDraw'),
    });
    this.draw_.add();
    this.snapManager_.enable(this.draw_, () => this.facadeControl.getLayer(), snapOptions);
  }

  /**
   * Termina el dibujo de la geometría.
   *
   * @public
   * @function
   * @api
   */
  removeDrawInteraction() {
    this.snapManager_.disable();
    if (this.draw_) {
      this.draw_.remove();
      this.draw_ = null;
    }
  }

  /**
   * Inicia el dibujo de figuras con los lados elegidos en el selector de figuras.
   *
   * @public
   * @function
   * @param {Object} snapOptions Opciones de ajuste.
   * @api
   */
  addFigureInteraction(snapOptions) {
    this.removeFigureDrawInteraction();
    const selector = document.getElementById('figuresSelector');
    this.figure_ = new FigureInteraction(this.facadeMap_, {
      sides: parseInt(selector?.value, 10) || DEFAULT_SIDES,
      isRegular: () => !document.getElementById('m-vectorsmanagement-irregularFigure')?.checked,
      snap: (pixel, coordinate, context) => this.snapManager_.snap(pixel, coordinate, context),
      onEnd: (drawn) => this.finishDrawing_(drawn, 'onDrawFigure'),
    });
    this.figure_.add();
    this.snapManager_.enable(this.figure_, () => this.facadeControl.getLayer(), snapOptions);
  }

  /**
   * Cambia los lados de la figura.
   *
   * @public
   * @function
   * @param {Event} evt Cambio del selector de figuras.
   * @api
   */
  changeFigure(evt) {
    const sides = parseInt(evt.target.value, 10) || DEFAULT_SIDES;
    if (this.figure_) this.figure_.setSides(sides);
  }

  /**
   * Termina el dibujo de figuras.
   *
   * @public
   * @function
   * @api
   */
  removeFigureDrawInteraction() {
    this.snapManager_.disable();
    if (this.figure_) {
      this.figure_.remove();
      this.figure_ = null;
    }
  }

  /**
   * Cambia las opciones de ajuste de la interacción activa.
   *
   * @public
   * @function
   * @param {Object} snapOptions Opciones de ajuste.
   * @api
   */
  updateSnap(snapOptions) {
    this.snapManager_.update(snapOptions);
  }

  /**
   * Crea un punto a partir de unas coordenadas, con la altura del terreno.
   *
   * @public
   * @function
   * @param {Array<Number>} coordinates Coordenadas.
   * @param {String} srs Proyección de las coordenadas.
   * @returns {IDEE.Feature} Punto en la proyección del mapa.
   * @api
   */
  createPointFeature(coordinates, srs) {
    const [lon, lat] = transformCoordinate(coordinates, srs, 'EPSG:4326');
    const height = terrainHeight(this.facadeMap_.getMapImpl(), lon, lat);
    return createFeature({ type: 'Point', coordinates: [lon, lat, height] });
  }

  /**
   * Crea un objeto multiparte a partir de las coordenadas de sus partes.
   *
   * @public
   * @function
   * @param {String} type MultiPoint, MultiLineString o MultiPolygon.
   * @param {Array} coordinates Coordenadas de las partes.
   * @returns {IDEE.Feature} Objeto multiparte.
   * @api
   */
  createMultiGeometryFeature(type, coordinates) {
    return createFeature({ type, coordinates });
  }

  /**
   * Coordenadas de un objeto en la proyección del mapa.
   *
   * @public
   * @function
   * @param {IDEE.Feature} feature Objeto geográfico.
   * @returns {Array} Coordenadas.
   * @api
   */
  getFeatureCoordinates(feature) {
    return feature.getGeometry().coordinates;
  }

  /**
   * Crea el objeto dibujado, lo añade a la capa de dibujo y lo notifica a la fachada.
   * @private
   * @function
   * @param {Object} geometry Geometría dibujada.
   * @param {String} notify Función de la fachada (onDraw u onDrawFigure).
   */
  finishDrawing_(geometry, notify) {
    const feature = createFeature(geometry);
    this.addFeatureToVectorSource(feature);
    this.facadeControl[notify]({ feature });
  }
}
