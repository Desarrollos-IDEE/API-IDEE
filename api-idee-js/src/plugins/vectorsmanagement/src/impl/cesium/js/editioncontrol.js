/**
 * @module IDEE/impl/control/Editioncontrol
 */
import Interaction, {
  DrawInteraction,
  EVENTS,
  SKETCH_COLOR,
  SelectInteraction,
} from './interaction';
import SnapManager from './snapmanager';
import {
  extentOf,
  featuresAtPixel,
  flatCoordinates,
  localFrame,
  mapCoordinates,
  onTerrain,
  pickCoordinate,
  toCartesian,
} from './cesiumutils';

/**
 * Copia profunda de una geometría GeoJSON.
 * @param {Object} geometry Geometría.
 * @returns {Object} Copia.
 */
const cloneGeometry = (geometry) => JSON.parse(JSON.stringify(geometry));

/**
 * Elemento de unas coordenadas GeoJSON en una ruta de índices.
 * @param {Array} coordinates Coordenadas.
 * @param {Array<Number>} path Ruta.
 * @returns {Array} Elemento.
 */
const getAt = (coordinates, path) => path.reduce((node, index) => node[index], coordinates);

/**
 * Copia de unas coordenadas GeoJSON con un elemento sustituido.
 * @param {Array} coordinates Coordenadas.
 * @param {Array<Number>} path Ruta del elemento.
 * @param {Array} value Nuevo elemento.
 * @returns {Array} Coordenadas.
 */
const setAt = (coordinates, path, value) => {
  let result = value;
  if (path.length > 0) {
    result = coordinates.slice();
    result[path[0]] = setAt(coordinates[path[0]], path.slice(1), value);
  }
  return result;
};

/**
 * Líneas editables de una geometría: cada punto, línea o anillo, con su ruta.
 * @param {Object} geometry Geometría GeoJSON.
 * @returns {Array<{path: Array<Number>, point: Boolean, closed: Boolean}>} Líneas.
 */
const editableLines = (geometry) => {
  const { type, coordinates } = geometry;
  let lines = [];
  if (type === 'Point') {
    lines = [{ path: [], point: true, closed: false }];
  } else if (type === 'MultiPoint') {
    lines = coordinates.map((c, i) => ({ path: [i], point: true, closed: false }));
  } else if (type === 'LineString') {
    lines = [{ path: [], point: false, closed: false }];
  } else if (type === 'MultiLineString') {
    lines = coordinates.map((c, i) => ({ path: [i], point: false, closed: false }));
  } else if (type === 'Polygon') {
    lines = coordinates.map((c, r) => ({ path: [r], point: false, closed: true }));
  } else if (type === 'MultiPolygon') {
    lines = coordinates.flatMap((polygon, i) => polygon
      .map((c, r) => ({ path: [i, r], point: false, closed: true })));
  }
  return lines;
};

/**
 * Vértices de una línea editable (sin repetir el cierre de los anillos).
 * @param {Object} geometry Geometría.
 * @param {Object} line Línea editable.
 * @returns {Array<Array<Number>>} Vértices.
 */
const verticesOf = (geometry, line) => {
  const node = getAt(geometry.coordinates, line.path);
  let vertices;
  if (line.point) {
    vertices = [node];
  } else {
    vertices = line.closed ? node.slice(0, -1) : node.slice();
  }
  return vertices;
};

/**
 * Geometría con los vértices de una línea editable sustituidos.
 * @param {Object} geometry Geometría.
 * @param {Object} line Línea editable.
 * @param {Array<Array<Number>>} vertices Vértices (sin el cierre de los anillos).
 * @returns {Object} Geometría nueva.
 */
const withVertices = (geometry, line, vertices) => {
  let value = vertices;
  if (line.point) [value] = vertices;
  else if (line.closed) value = [...vertices, vertices[0]];
  return { type: geometry.type, coordinates: setAt(geometry.coordinates, line.path, value) };
};

/**
 * Indica si un punto [lon, lat] está dentro de un anillo (algoritmo del rayo).
 * @param {Array<Number>} point Punto.
 * @param {Array<Array<Number>>} ring Anillo.
 * @returns {Boolean} Verdadero si está dentro.
 */
const inRing = ([x, y], ring) => {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};

/**
 * Polígono (y parte) de una capa que contiene un punto, fuera de sus agujeros.
 * @param {IDEE.layer.Vector} layer Capa.
 * @param {Array<Number>} point Punto [lon, lat].
 * @returns {{feature: IDEE.Feature, part: Number|null}|null} Objeto y parte del MultiPolygon.
 */
const polygonAt = (layer, point) => {
  const contains = (rings) => inRing(point, rings[0])
    && !rings.slice(1).some((hole) => inRing(point, hole));
  let found = null;
  layer.getFeatures().some((feature) => {
    const geometry = feature.getGeometry();
    if (geometry?.type === 'Polygon' && contains(geometry.coordinates)) {
      found = { feature, part: null };
    } else if (geometry?.type === 'MultiPolygon') {
      const part = geometry.coordinates.findIndex(contains);
      if (part >= 0) found = { feature, part };
    }
    return found !== null;
  });
  return found;
};

/**
 * Añade una línea temporal (contorno de una geometría) a las entidades de una interacción.
 * @param {Cesium.EntityCollection} entities Entidades temporales.
 * @param {Object} geometry Geometría GeoJSON.
 * @returns {Array<Cesium.Entity>} Entidades añadidas.
 */
const addOutline = (entities, geometry) => editableLines(geometry).map((line) => {
  const vertices = verticesOf(geometry, line);
  let entity;
  if (line.point) {
    entity = entities.add({
      position: toCartesian(vertices[0]),
      point: {
        pixelSize: 8,
        color: SKETCH_COLOR,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
      },
    });
  } else {
    const positions = (line.closed ? [...vertices, vertices[0]] : vertices).map(toCartesian);
    entity = entities.add({
      polyline: {
        positions,
        width: 2,
        material: SKETCH_COLOR,
        depthFailMaterial: SKETCH_COLOR,
      },
    });
  }
  return entity;
});

/**
 * @classdesc
 * Modificación de los vértices de los objetos seleccionados, como ol.interaction.Modify:
 * se arrastra un vértice para moverlo, el punto medio de un lado para insertar uno nuevo
 * y Alt+clic sobre un vértice lo borra. Los cambios se aplican al soltar.
 */
class ModifyInteraction extends Interaction {
  /**
   * @constructor
   * @param {IDEE.Map} map Mapa de fachada.
   * @param {Object} options Opciones.
   * @param {function(): Array<IDEE.Feature>} options.getFeatures Objetos que se editan.
   * @param {function(Cesium.Cartesian2, Array<Number>, Object): Array<Number>} options.snap
   * Ajusta una coordenada.
   * @param {function(Array<IDEE.Feature>)} options.onModify Recibe los objetos modificados.
   */
  constructor(map, { getFeatures, snap, onModify }) {
    super(map);
    this.getFeatures_ = getFeatures;
    this.snap_ = snap;
    this.onModify_ = onModify;
    this.handles_ = new Map();
    this.drag_ = null;
    this.preview_ = [];
  }

  /**
   * @protected
   * @function
   */
  onActivate() {
    this.refresh();
    this.on(EVENTS.LEFT_DOWN, (event) => this.down_(event.position));
    this.on(EVENTS.MOUSE_MOVE, (event) => this.move_(event.endPosition));
    this.on(EVENTS.LEFT_UP, () => this.up_());
    this.on(EVENTS.LEFT_CLICK, (event, keys) => {
      if (keys.alt) this.removeVertex_(event.position);
    });
  }

  /**
   * @protected
   * @function
   */
  onDeactivate() {
    this.handles_.clear();
    this.drag_ = null;
    this.preview_ = [];
  }

  /**
   * Indica si hay un tirador bajo un píxel.
   * @public
   * @function
   * @param {Cesium.Cartesian2} pixel Píxel.
   * @returns {Boolean} Verdadero si hay un tirador.
   */
  isHandleAt(pixel) {
    return Boolean(this.handleAt_(pixel));
  }

  /**
   * Vuelve a dibujar los tiradores de los objetos que se editan.
   * @public
   * @function
   */
  refresh() {
    if (this.isActive()) {
      this.handles_.forEach((meta, entity) => this.sketch.remove(entity));
      this.handles_.clear();
      this.getFeatures_().forEach((feature) => {
        const geometry = feature.getGeometry();
        if (geometry) {
          editableLines(geometry).forEach((line) => {
            const vertices = verticesOf(geometry, line);
            vertices.forEach((vertex, index) => this.addHandle_(vertex, {
              feature, line, index, kind: 'vertex',
            }));
            if (!line.point) {
              const segments = line.closed ? vertices.length : vertices.length - 1;
              for (let index = 0; index < segments; index += 1) {
                const a = vertices[index];
                const b = vertices[(index + 1) % vertices.length];
                const middle = a.map((value, i) => (value + (b[i] ?? value)) / 2);
                this.addHandle_(middle, {
                  feature, line, index, kind: 'middle',
                });
              }
            }
          });
        }
      });
      this.requestRender();
    }
  }

  /**
   * @private
   * @function
   */
  addHandle_(coordinate, meta) {
    const vertex = meta.kind === 'vertex';
    const entity = this.sketch.add({
      position: toCartesian(coordinate),
      point: {
        pixelSize: vertex ? 10 : 7,
        color: vertex ? Cesium.Color.WHITE : Cesium.Color.WHITE.withAlpha(0.6),
        outlineColor: SKETCH_COLOR,
        outlineWidth: 2,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
      },
    });
    this.handles_.set(entity, meta);
  }

  /**
   * @private
   * @function
   */
  handleAt_(pixel) {
    const picked = this.viewer?.scene.pick(pixel);
    return picked?.id ? this.handles_.get(picked.id) || null : null;
  }

  /**
   * @private
   * @function
   */
  down_(pixel) {
    const meta = this.handleAt_(pixel);
    if (meta) {
      const geometry = cloneGeometry(meta.feature.getGeometry());
      let { index } = meta;
      let start = geometry;
      if (meta.kind === 'middle') {
        const vertices = verticesOf(geometry, meta.line);
        const coordinate = pickCoordinate(this.viewer, pixel);
        if (coordinate) {
          vertices.splice(meta.index + 1, 0, coordinate);
          start = withVertices(geometry, meta.line, vertices);
          index = meta.index + 1;
        } else {
          start = null;
        }
      }
      if (start) {
        this.drag_ = {
          feature: meta.feature, line: meta.line, index, geometry: start, working: null,
        };
        this.setCameraEnabled(false);
      }
    }
  }

  /**
   * @private
   * @function
   */
  move_(pixel) {
    const coordinate = this.drag_ ? pickCoordinate(this.viewer, pixel) : undefined;
    if (coordinate) {
      const { feature, line, index } = this.drag_;
      const snapped = this.snap_(pixel, coordinate, { exclude: [feature] });
      const vertices = verticesOf(this.drag_.geometry, line);
      vertices[index] = snapped;
      this.drag_.working = withVertices(this.drag_.geometry, line, vertices);
      this.preview_.forEach((entity) => this.sketch.remove(entity));
      this.preview_ = addOutline(this.sketch, this.drag_.working);
      this.requestRender();
    }
  }

  /**
   * @private
   * @function
   */
  up_() {
    if (this.drag_) {
      const { feature, working } = this.drag_;
      this.drag_ = null;
      this.setCameraEnabled(true);
      this.preview_.forEach((entity) => this.sketch.remove(entity));
      this.preview_ = [];
      if (working) this.apply_(feature, working);
    }
  }

  /**
   * Borra el vértice bajo un píxel si la línea conserva vértices suficientes.
   * @private
   * @function
   */
  removeVertex_(pixel) {
    const meta = this.handleAt_(pixel);
    if (meta && meta.kind === 'vertex' && !meta.line.point) {
      const geometry = meta.feature.getGeometry();
      const vertices = verticesOf(geometry, meta.line);
      if (vertices.length > (meta.line.closed ? 3 : 2)) {
        vertices.splice(meta.index, 1);
        this.apply_(meta.feature, withVertices(geometry, meta.line, vertices));
      }
    }
  }

  /**
   * @private
   * @function
   */
  apply_(feature, geometry) {
    feature.setGeometry(geometry);
    this.onModify_([feature]);
    this.refresh();
  }
}

/**
 * @classdesc
 * Mover, girar o escalar los objetos seleccionados arrastrando sobre ellos, como la
 * interacción Transform de ol-ext. El giro y la escala se calculan respecto al centro de
 * la extensión de la selección, que se dibuja con su recuadro como guía. Al soltar, cada
 * vértice vuelve a apoyarse en el terreno.
 */
class TransformInteraction extends Interaction {
  /**
   * @constructor
   * @param {IDEE.Map} map Mapa de fachada.
   * @param {Object} options Opciones.
   * @param {String} options.mode translate, rotate o scale.
   * @param {function(): IDEE.layer.Vector} options.getLayer Capa de los objetos.
   * @param {Array<IDEE.Feature>} options.features Objetos que se transforman.
   * @param {function(Array<IDEE.Feature>)} options.onModify Recibe los objetos modificados.
   */
  constructor(map, {
    mode, getLayer, features, onModify,
  }) {
    super(map);
    this.mode_ = mode;
    this.getLayer_ = getLayer;
    this.features_ = features.slice();
    this.onModify_ = onModify;
    this.guides_ = [];
    this.drag_ = null;
  }

  /**
   * Cambia los objetos que se transforman.
   * @public
   * @function
   * @param {Array<IDEE.Feature>} features Objetos.
   */
  setFeatures(features) {
    this.features_ = features.slice();
    this.drawGuides_();
  }

  /**
   * @protected
   * @function
   */
  onActivate() {
    this.drawGuides_();
    this.on(EVENTS.LEFT_DOWN, (event) => this.down_(event.position));
    this.on(EVENTS.MOUSE_MOVE, (event) => this.move_(event.endPosition));
    this.on(EVENTS.LEFT_UP, () => this.up_());
  }

  /**
   * @protected
   * @function
   */
  onDeactivate() {
    this.guides_ = [];
    this.drag_ = null;
  }

  /**
   * Centro de la extensión de los objetos, con la altura media de sus vértices.
   * @private
   * @function
   */
  center_(geometries) {
    const coordinates = geometries.flatMap((geometry) => flatCoordinates(geometry.coordinates));
    let bounds = null;
    if (coordinates.length > 0) {
      const [minX, minY, maxX, maxY] = extentOf(coordinates);
      const height = coordinates.reduce((sum, c) => sum + (c[2] || 0), 0) / coordinates.length;
      bounds = {
        center: [(minX + maxX) / 2, (minY + maxY) / 2, height],
        box: [minX, minY, maxX, maxY],
      };
    }
    return bounds;
  }

  /**
   * Dibuja el recuadro y el centro de la selección.
   * @private
   * @function
   */
  drawGuides_(geometries = this.features_.map((f) => f.getGeometry()).filter(Boolean)) {
    if (this.isActive()) {
      this.guides_.forEach((entity) => this.sketch.remove(entity));
      this.guides_ = [];
      const bounds = this.center_(geometries);
      if (bounds) {
        const [minX, minY, maxX, maxY] = bounds.box;
        this.guides_.push(this.sketch.add({
          polyline: {
            positions: [[minX, minY], [maxX, minY], [maxX, maxY], [minX, maxY], [minX, minY]]
              .map(toCartesian),
            width: 1.5,
            clampToGround: true,
            material: SKETCH_COLOR,
          },
        }));
        this.guides_.push(this.sketch.add({
          position: toCartesian(bounds.center),
          point: {
            pixelSize: 9,
            color: SKETCH_COLOR,
            outlineColor: Cesium.Color.WHITE,
            outlineWidth: 1,
            disableDepthTestDistance: Number.POSITIVE_INFINITY,
          },
        }));
        if (this.drag_?.working) {
          this.drag_.working.forEach((geometry) => {
            this.guides_.push(...addOutline(this.sketch, geometry));
          });
        }
      }
      this.requestRender();
    }
  }

  /**
   * @private
   * @function
   */
  down_(pixel) {
    const layer = this.getLayer_();
    const hit = Boolean(layer) && this.features_.length > 0
      && featuresAtPixel(this.viewer, layer, pixel)
        .some((feature) => this.features_.includes(feature));
    const start = hit ? pickCoordinate(this.viewer, pixel) : null;
    if (start) {
      const originals = this.features_.map((feature) => cloneGeometry(feature.getGeometry()));
      const { center } = this.center_(originals);
      const frame = localFrame(center);
      this.drag_ = {
        originals, frame, start: frame.toLocal(start), working: null,
      };
      this.setCameraEnabled(false);
    }
  }

  /**
   * @private
   * @function
   */
  move_(pixel) {
    const coordinate = this.drag_ ? pickCoordinate(this.viewer, pixel) : undefined;
    if (coordinate) {
      const { frame, start, originals } = this.drag_;
      const transform = this.transform_(start, frame.toLocal(coordinate));
      if (transform) {
        this.drag_.working = originals.map((geometry) => ({
          type: geometry.type,
          coordinates: mapCoordinates(geometry.coordinates, (c) => {
            const [x, y, z] = frame.toLocal(c);
            const [tx, ty] = transform(x, y);
            return frame.toCoordinate([tx, ty, z]);
          }),
        }));
        this.drawGuides_(this.drag_.working);
      }
    }
  }

  /**
   * Transformación local del arrastre entre dos puntos.
   * @private
   * @function
   * @returns {function(Number, Number): Array<Number>|null} Transformación de (x, y).
   */
  transform_([sx, sy], [cx, cy]) {
    let transform = null;
    if (this.mode_ === 'translate') {
      transform = (x, y) => [x + cx - sx, y + cy - sy];
    } else if (this.mode_ === 'rotate') {
      const angle = Math.atan2(cy, cx) - Math.atan2(sy, sx);
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      transform = (x, y) => [x * cos - y * sin, x * sin + y * cos];
    } else if (Math.hypot(sx, sy) > 0) {
      const factor = Math.hypot(cx, cy) / Math.hypot(sx, sy);
      transform = (x, y) => [x * factor, y * factor];
    }
    return transform;
  }

  /**
   * @private
   * @function
   */
  up_() {
    if (this.drag_) {
      const { working } = this.drag_;
      this.drag_ = null;
      this.setCameraEnabled(true);
      if (working) {
        this.features_.forEach((feature, i) => {
          feature.setGeometry(onTerrain(this.viewer, working[i]));
        });
        this.onModify_(this.features_.slice());
      }
      this.drawGuides_();
    }
  }
}

/**
 * @classdesc
 * Implementación Cesium de la herramienta de edición: selección y modificación de vértices
 * (MODIFY_INTERACTION), agujeros (HOLE_INTERACTION), mover, girar y escalar
 * (TRANSFORM_INTERACTIONS), datos de los objetos (FEATURE_DATA) y ajuste (SNAPPING).
 *
 * @extends {IDEE.impl.Control}
 */
export default class Editioncontrol extends IDEE.impl.Control {
  /**
   * @constructor
   * @param {IDEE.Map} map Mapa de fachada.
   * @api
   */
  constructor(map) {
    super();
    this.facadeMap_ = map;
    this.snapManager_ = new SnapManager(map);
    this.select_ = null;
    this.edit_ = null;
    this.hole_ = null;
    this.transforms_ = {};
    this.editFeatures_ = [];
  }

  /**
   * Activa la selección (Mayús para añadir o quitar objetos) y la modificación de los
   * vértices de los objetos seleccionados.
   *
   * @public
   * @function
   * @param {Object} snapOptions Opciones de ajuste.
   * @api
   */
  activateSelection(snapOptions) {
    this.removeSelectInteraction();
    this.removeEditInteraction();
    const layer = this.facadeControl.getLayer();
    if (layer && layer.getImpl().getLayer()) {
      this.editFeatures_ = [];
      this.edit_ = new ModifyInteraction(this.facadeMap_, {
        getFeatures: () => this.editFeatures_,
        snap: (pixel, coordinate, context) => this.snapManager_.snap(pixel, coordinate, context),
        onModify: (features) => this.facadeControl.onModify({ features }),
      });
      this.select_ = new SelectInteraction(this.facadeMap_, {
        getLayer: () => this.facadeControl.getLayer(),
        toggleKey: 'shift',
        ignorePixel: (pixel) => Boolean(this.edit_?.isHandleAt(pixel)),
        onSelect: (features) => {
          this.editFeatures_ = features;
          this.facadeControl.onSelect({ features });
          this.edit_?.refresh();
        },
      });
      this.select_.add();
      this.edit_.add();
      this.snapManager_.enable(this.edit_, () => this.facadeControl.getLayer(), snapOptions);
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
   * Activa el dibujo de agujeros: el anillo empieza dentro del polígono de la capa en el
   * que se abre el agujero.
   *
   * @public
   * @function
   * @param {Object} snapOptions Opciones de ajuste.
   * @api
   */
  addHoleDrawInteraction(snapOptions) {
    this.removeDrawHoleInteraction();
    let target = null;
    this.hole_ = new DrawInteraction(this.facadeMap_, {
      type: 'Polygon',
      snap: (pixel, coordinate, context) => this.snapManager_.snap(pixel, coordinate, context),
      canStart: (coordinate) => {
        target = polygonAt(this.facadeControl.getLayer(), coordinate);
        return target !== null;
      },
      onEnd: (drawn) => {
        if (target) {
          const { feature, part } = target;
          target = null;
          const [ring] = drawn.coordinates;
          const geometry = cloneGeometry(feature.getGeometry());
          if (part === null) geometry.coordinates.push(ring);
          else geometry.coordinates[part].push(ring);
          feature.setGeometry(geometry);
          this.facadeControl.onModify({ features: [feature] });
        }
      },
    });
    this.hole_.add();
    this.snapManager_.enable(this.hole_, () => this.facadeControl.getLayer(), snapOptions);
  }

  /**
   * @private
   * @function
   */
  addTransform_(mode, features) {
    this.removeTransform_(mode);
    const transform = new TransformInteraction(this.facadeMap_, {
      mode,
      getLayer: () => this.facadeControl.getLayer(),
      features,
      onModify: (modified) => this.facadeControl.onModify({ features: modified }),
    });
    transform.add();
    this.transforms_[mode] = transform;
  }

  /**
   * @private
   * @function
   */
  removeTransform_(mode) {
    if (this.transforms_[mode]) {
      this.transforms_[mode].remove();
      delete this.transforms_[mode];
    }
  }

  /**
   * Activa el giro de los objetos.
   * @public
   * @function
   * @param {Array<IDEE.Feature>} features Objetos que se editan.
   * @api
   */
  addRotateInteraction(features) {
    this.addTransform_('rotate', features);
  }

  /**
   * Cambia los objetos que se giran.
   * @public
   * @function
   * @param {Array<IDEE.Feature>} features Objetos que se editan.
   * @api
   */
  refreshRotateSelection(features) {
    this.transforms_.rotate?.setFeatures(features);
  }

  /**
   * Activa el desplazamiento de los objetos.
   * @public
   * @function
   * @param {Array<IDEE.Feature>} features Objetos que se editan.
   * @api
   */
  addMoveInteraction(features) {
    this.addTransform_('translate', features);
  }

  /**
   * Cambia los objetos que se desplazan.
   * @public
   * @function
   * @param {Array<IDEE.Feature>} features Objetos que se editan.
   * @api
   */
  refreshMoveSelection(features) {
    this.transforms_.translate?.setFeatures(features);
  }

  /**
   * Activa el escalado de los objetos.
   * @public
   * @function
   * @param {Array<IDEE.Feature>} features Objetos que se editan.
   * @api
   */
  addScaleInteraction(features) {
    this.addTransform_('scale', features);
  }

  /**
   * Cambia los objetos que se escalan.
   * @public
   * @function
   * @param {Array<IDEE.Feature>} features Objetos que se editan.
   * @api
   */
  refreshScaleSelection(features) {
    this.transforms_.scale?.setFeatures(features);
  }

  /**
   * Quita el dibujo de agujeros.
   * @public
   * @function
   * @api
   */
  removeDrawHoleInteraction() {
    this.snapManager_.disable();
    if (this.hole_) {
      this.hole_.remove();
      this.hole_ = null;
    }
  }

  /**
   * Quita el giro.
   * @public
   * @function
   * @api
   */
  removeRotateInteraction() {
    this.removeTransform_('rotate');
  }

  /**
   * Quita el desplazamiento.
   * @public
   * @function
   * @api
   */
  removeMoveInteraction() {
    this.removeTransform_('translate');
  }

  /**
   * Quita el escalado.
   * @public
   * @function
   * @api
   */
  removeScaleInteraction() {
    this.removeTransform_('scale');
  }

  /**
   * Quita la modificación de vértices.
   * @public
   * @function
   * @api
   */
  removeEditInteraction() {
    this.snapManager_.disable();
    if (this.edit_) {
      this.edit_.remove();
      this.edit_ = null;
    }
  }

  /**
   * Quita la selección.
   * @public
   * @function
   * @api
   */
  removeSelectInteraction() {
    if (this.select_) {
      this.select_.remove();
      this.select_ = null;
    }
  }

  /**
   * Extensión de un objeto en la proyección del mapa (grados).
   * @public
   * @function
   * @param {IDEE.Feature} feature Objeto geográfico.
   * @returns {Array<Number>} [minX, minY, maxX, maxY].
   * @api
   */
  getFeatureExtent(feature) {
    return extentOf(flatCoordinates(feature.getGeometry().coordinates));
  }

  /**
   * Elimina un atributo de un objeto.
   * @public
   * @function
   * @param {IDEE.Feature} feature Objeto geográfico.
   * @param {String} name Nombre del atributo.
   * @api
   */
  unsetAttribute(feature, name) {
    const properties = feature.getImpl().getFeature().properties;
    if (properties?.hasProperty(name)) properties.removeProperty(name);
  }
}
