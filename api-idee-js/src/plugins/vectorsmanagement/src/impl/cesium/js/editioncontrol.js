/**
 * @module IDEE/impl/control/Editioncontrol
 */
import {
  CallbackPositionProperty,
  CallbackProperty,
  Color,
  PolygonHierarchy,
} from 'cesium';
import Interaction, {
  DrawInteraction,
  EVENTS,
  SKETCH_COLOR,
  SelectInteraction,
} from './interaction';
import SnapManager from './snapmanager';
import {
  entitiesOf,
  extentOf,
  extentRing,
  featuresAtPixel,
  flatCoordinates,
  mapCoordinates,
  onTerrain,
  pickCoordinate,
  terrainHeight,
  toCartesian,
} from './cesiumutils';

/**
 * Tiempo máximo (ms) que se espera a que el visor pinte un objeto editado antes de quitar
 * su vista previa.
 * @const
 * @type {Number}
 */
const DISPLAY_READY_TIMEOUT = 3000;

/**
 * Tipo de cada parte de las geometrías multiparte.
 * @const
 * @type {Object<String, String>}
 */
const PART_TYPES = Object.freeze({
  MultiPoint: 'Point',
  MultiLineString: 'LineString',
  MultiPolygon: 'Polygon',
});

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
 * Geometrías de las entidades de un objeto: la geometría simple o, si es multiparte, cada
 * parte en el orden de sus entidades.
 * @param {Object} geometry Geometría GeoJSON.
 * @returns {Array<Object>} Geometrías simples.
 */
const partsOf = (geometry) => {
  const single = PART_TYPES[geometry.type];
  return single
    ? geometry.coordinates.map((coordinates) => ({ type: single, coordinates }))
    : [geometry];
};

/**
 * Posiciones de un anillo cerrado, sin repetir el vértice de cierre.
 * @param {Array<Array<Number>>} ring Anillo.
 * @returns {Array<Cesium.Cartesian3>} Posiciones.
 */
const ringPositions = (ring = []) => ring.slice(0, -1).map(toCartesian);

/**
 * Geometría con la altura del terreno en los vértices que no tienen altura.
 * @param {Cesium.Viewer} viewer Visor.
 * @param {Object} geometry Geometría GeoJSON.
 * @returns {Object} Geometría (copia).
 */
const withTerrainHeights = (viewer, geometry) => ({
  type: geometry.type,
  coordinates: mapCoordinates(geometry.coordinates, (coordinate) => (
    Number.isFinite(coordinate[2]) ? coordinate.slice()
      : [coordinate[0], coordinate[1], terrainHeight(viewer, coordinate[0], coordinate[1])]
  )),
});

/**
 * Espera a que el visor haya pintado algún fotograma con todas sus entidades listas.
 * @param {Cesium.Viewer} viewer Visor.
 * @param {Function} callback Función que se ejecuta entonces.
 * @returns {Function} Cancela la espera sin ejecutar la función.
 */
const whenDisplayReady = (viewer, callback) => {
  const started = Date.now();
  let frames = 0;
  const remove = viewer.scene.postRender.addEventListener(() => {
    frames += 1;
    const ready = viewer.dataSourceDisplay?.ready !== false;
    if (frames > 1 && (ready || Date.now() - started > DISPLAY_READY_TIMEOUT)) {
      remove();
      callback();
    } else {
      viewer.scene.requestRender();
    }
  });
  viewer.scene.requestRender();
  return remove;
};

/**
 * @classdesc
 * Vista previa de los objetos que se editan, como el objeto que se transforma en vivo en
 * OpenLayers: mientras se arrastra se ocultan sus entidades y se dibujan en el boceto de la
 * interacción con sus mismos gráficos sobre la geometría de trabajo. Al terminar, las
 * entidades vuelven a mostrarse con la geometría aplicada cuando el visor la ha pintado.
 */
class FeaturePreview {
  /**
   * @constructor
   * @param {Interaction} interaction Interacción en cuyo boceto se dibuja.
   */
  constructor(interaction) {
    this.interaction_ = interaction;
    this.items_ = [];
    this.cancelWait_ = null;
  }

  /**
   * Oculta los objetos y empieza a dibujarlos con las geometrías indicadas.
   * @public
   * @function
   * @param {Array<IDEE.Feature>} features Objetos.
   * @param {Array<Object>} geometries Geometrías de trabajo, en el orden de los objetos.
   */
  start(features, geometries) {
    this.stop();
    this.items_ = features.map((feature, index) => {
      const item = { geometry: geometries[index], hidden: [], clones: [] };
      entitiesOf(feature).forEach((entity, part) => {
        item.hidden.push({ entity, show: entity.show });
        item.clones.push(this.addClone_(entity, () => partsOf(item.geometry)[part]));
        // eslint-disable-next-line no-param-reassign
        entity.show = false;
      });
      return item;
    });
    this.interaction_.requestRender();
  }

  /**
   * Cambia las geometrías de trabajo.
   * @public
   * @function
   * @param {Array<Object>} geometries Geometrías, en el orden de los objetos.
   */
  update(geometries) {
    this.items_.forEach((item, index) => {
      // eslint-disable-next-line no-param-reassign
      item.geometry = geometries[index];
    });
    this.interaction_.requestRender();
  }

  /**
   * Aplica los cambios y deja la vista previa hasta que el visor pinta los objetos con la
   * geometría aplicada; después los vuelve a mostrar y quita la vista previa.
   * @public
   * @function
   * @param {Function} apply Aplica las geometrías a los objetos.
   */
  finish(apply) {
    const { viewer } = this.interaction_;
    const items = this.items_;
    apply();
    if (!viewer || items.length === 0) {
      this.stop();
    } else {
      this.cancelWait_ = whenDisplayReady(viewer, () => {
        this.restore_(items, false);
        this.cancelWait_ = whenDisplayReady(viewer, () => {
          this.cancelWait_ = null;
          this.stop();
        });
      });
    }
  }

  /**
   * Quita la vista previa y vuelve a mostrar los objetos.
   * @public
   * @function
   */
  stop() {
    if (this.cancelWait_) {
      this.cancelWait_();
      this.cancelWait_ = null;
    }
    this.restore_(this.items_, true);
    this.items_ = [];
    this.interaction_.requestRender();
  }

  /**
   * Vuelve a mostrar las entidades de los objetos y, si se indica, quita sus copias.
   * @private
   * @function
   * @param {Array<Object>} items Objetos de la vista previa.
   * @param {Boolean} removeClones Quita las copias del boceto.
   */
  restore_(items, removeClones) {
    items.forEach(({ hidden, clones }) => {
      hidden.forEach(({ entity, show }) => {
        // eslint-disable-next-line no-param-reassign
        entity.show = show;
      });
      if (removeClones && this.interaction_.isActive()) {
        clones.forEach((clone) => this.interaction_.sketch.remove(clone));
      }
    });
    this.interaction_.requestRender();
  }

  /**
   * Copia en el boceto los gráficos de una entidad sobre la geometría de trabajo de su parte.
   * @private
   * @function
   * @param {Cesium.Entity} entity Entidad del objeto.
   * @param {function(): Object} partOf Geometría de trabajo de la parte.
   * @returns {Cesium.Entity} Copia.
   */
  addClone_(entity, partOf) {
    const options = {};
    if (entity.polygon) {
      const polygon = entity.polygon.clone();
      polygon.hierarchy = new CallbackProperty(() => {
        const [outer, ...holes] = partOf()?.coordinates || [];
        return new PolygonHierarchy(
          ringPositions(outer),
          holes.map((hole) => new PolygonHierarchy(ringPositions(hole))),
        );
      }, false);
      polygon.perPositionHeight = true;
      polygon.height = undefined;
      polygon.extrudedHeight = undefined;
      polygon.heightReference = undefined;
      options.polygon = polygon;
    }
    if (entity.polyline) {
      const polyline = entity.polyline.clone();
      polyline.positions = new CallbackProperty(() => {
        const { type, coordinates = [] } = partOf() || {};
        const line = type === 'Polygon' ? coordinates[0] || [] : coordinates;
        return line.map(toCartesian);
      }, false);
      polyline.clampToGround = false;
      options.polyline = polyline;
    }
    if (partOf()?.type === 'Point') {
      ['point', 'billboard', 'label'].filter((name) => entity[name]).forEach((name) => {
        const graphics = entity[name].clone();
        graphics.heightReference = undefined;
        options[name] = graphics;
      });
      options.position = new CallbackPositionProperty(() => {
        const coordinates = partOf()?.coordinates;
        return coordinates ? toCartesian(coordinates) : undefined;
      }, false);
    }
    return this.interaction_.sketch.add(options);
  }
}

/**
 * @classdesc
 * Modificación de los vértices de los objetos seleccionados, como ol.interaction.Modify:
 * se arrastra un vértice para moverlo, el punto medio de un lado para insertar uno nuevo
 * y Alt+clic sobre un vértice lo borra. El objeto se deforma en vivo y los cambios se
 * aplican al soltar.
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
    this.preview_ = new FeaturePreview(this);
    this.marker_ = null;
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
    this.preview_.stop();
    this.handles_.clear();
    this.drag_ = null;
    this.marker_ = null;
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
          const placed = withTerrainHeights(this.viewer, geometry);
          editableLines(geometry).forEach((line) => {
            const vertices = verticesOf(placed, line);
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
        color: vertex ? Color.WHITE : Color.WHITE.withAlpha(0.6),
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
   * Empieza la vista previa del arrastre: oculta los tiradores y deja uno en el vértice.
   * @private
   * @function
   */
  startPreview_() {
    this.handles_.forEach((meta, entity) => {
      // eslint-disable-next-line no-param-reassign
      entity.show = false;
    });
    this.marker_ = this.sketch.add({
      position: new CallbackPositionProperty(() => {
        const drag = this.drag_;
        const vertex = drag?.working ? verticesOf(drag.working, drag.line)[drag.index] : null;
        return vertex ? toCartesian(vertex) : undefined;
      }, false),
      point: {
        pixelSize: 10,
        color: Color.WHITE,
        outlineColor: SKETCH_COLOR,
        outlineWidth: 2,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
      },
    });
    const { feature, geometry } = this.drag_;
    this.preview_.start([feature], [withTerrainHeights(this.viewer, geometry)]);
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
      if (!this.drag_.working) this.startPreview_();
      this.drag_.working = withVertices(this.drag_.geometry, line, vertices);
      this.preview_.update([withTerrainHeights(this.viewer, this.drag_.working)]);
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
      if (this.marker_) {
        this.sketch.remove(this.marker_);
        this.marker_ = null;
      }
      if (working) this.preview_.finish(() => this.apply_(feature, working));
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
 * Radio de la esfera del plano local de las transformaciones (el de EPSG:3857), en metros.
 * @const
 * @type {Number}
 */
const PLANAR_RADIUS = 6378137;

/**
 * Plano local equirrectangular centrado en un punto: [este, norte] en metros, con los
 * meridianos y paralelos como ejes, como el plano de EPSG:3857 en que transforma OpenLayers.
 * El recuadro de la selección, alineado con la retícula, conserva sus lados al escalar.
 * @param {Array<Number>} origin Coordenada del origen [lon, lat].
 * @returns {{toLocal: function(Array<Number>): Array<Number>,
 * toCoordinate: function(Array<Number>): Array<Number>}} Conversión entre coordenadas
 * [lon, lat, altura] y [este, norte, altura]; la altura no cambia.
 */
const planarFrame = ([lon0, lat0]) => {
  const ky = (Math.PI / 180) * PLANAR_RADIUS;
  const kx = ky * Math.cos((lat0 * Math.PI) / 180);
  return {
    toLocal: ([lon, lat, height]) => [(lon - lon0) * kx, (lat - lat0) * ky, height],
    toCoordinate: ([x, y, height]) => {
      const coordinate = [lon0 + x / kx, lat0 + y / ky];
      return height === undefined ? coordinate : [...coordinate, height];
    },
  };
};

/**
 * Cursores de los tiradores, los mismos que la interacción Transform de ol-ext.
 * @const
 * @type {Object<String, String>}
 */
const TRANSFORM_CURSORS = Object.freeze({
  translate: 'move',
  rotate: 'move',
  scale0: 'nesw-resize',
  scale1: 'nwse-resize',
  scale2: 'nesw-resize',
  scale3: 'nwse-resize',
});

/**
 * Esquinas de una extensión en el orden de ol.geom.Polygon.fromExtent.
 * @param {Array<Number>} box Extensión [minX, minY, maxX, maxY].
 * @returns {Array<Array<Number>>} Esquinas.
 */
const cornersOf = ([minX, minY, maxX, maxY]) => [
  [minX, minY], [minX, maxY], [maxX, maxY], [maxX, minY],
];

/**
 * @classdesc
 * Mover, girar o escalar los objetos seleccionados con los gestos de la interacción
 * Transform de ol-ext: se mueve arrastrando un objeto seleccionado, se gira con el tirador
 * de la esquina del recuadro de la selección y se escala con los tiradores de sus cuatro
 * esquinas (Mayús mantiene la proporción y Ctrl escala desde la esquina opuesta). El giro y
 * la escala se calculan respecto al centro del recuadro. Los objetos se transforman en
 * vivo y, al soltar, cada vértice vuelve a apoyarse en el terreno.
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
    this.handles_ = new Map();
    this.box_ = null;
    this.centerMarker_ = null;
    this.guideShape_ = null;
    this.drag_ = null;
    this.preview_ = new FeaturePreview(this);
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
    this.on(EVENTS.LEFT_DOWN, (event, keys) => this.down_(event.position, keys));
    this.on(EVENTS.MOUSE_MOVE, (event, keys) => this.move_(event.endPosition, keys));
    this.on(EVENTS.LEFT_UP, () => this.up_());
  }

  /**
   * @protected
   * @function
   */
  onDeactivate() {
    this.preview_.stop();
    this.guides_ = [];
    this.handles_.clear();
    this.box_ = null;
    this.centerMarker_ = null;
    this.guideShape_ = null;
    this.drag_ = null;
  }

  /**
   * Recuadro de los objetos y su centro, con la altura media de sus vértices.
   * @private
   * @function
   */
  bounds_(geometries) {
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
   * Indica si la selección es un único punto, que no tiene recuadro ni tiradores.
   * @private
   * @function
   */
  isSinglePoint_() {
    return this.features_.length === 1 && this.features_[0].getGeometry()?.type === 'Point';
  }

  /**
   * Dibuja el recuadro de la selección y los tiradores de la herramienta.
   * @private
   * @function
   */
  drawGuides_() {
    if (this.isActive()) {
      this.guides_.forEach((entity) => this.sketch.remove(entity));
      this.guides_ = [];
      this.handles_.forEach((meta, entity) => this.sketch.remove(entity));
      this.handles_.clear();
      this.box_ = null;
      this.centerMarker_ = null;
      const geometries = this.features_.map((f) => f.getGeometry()).filter(Boolean);
      if (geometries.length > 0 && !this.isSinglePoint_()) {
        this.box_ = this.sketch.add({
          polyline: {
            width: 1.5,
            material: SKETCH_COLOR,
          },
        });
        this.guides_.push(this.box_);
        if (this.mode_ === 'scale') {
          [0, 1, 2, 3].forEach((option) => this.addHandle_({ handle: 'scale', option }));
        } else if (this.mode_ === 'rotate') {
          this.addHandle_({ handle: 'rotate', option: 3 });
          this.centerMarker_ = this.sketch.add({
            show: false,
            point: {
              pixelSize: 9,
              color: SKETCH_COLOR,
              outlineColor: Color.WHITE,
              outlineWidth: 1,
              disableDepthTestDistance: Number.POSITIVE_INFINITY,
            },
          });
          this.guides_.push(this.centerMarker_);
        }
      }
      this.setGuideGeometries_(geometries);
    }
  }

  /**
   * Esquinas y contorno del recuadro de unas geometrías, sobre el terreno.
   * @private
   * @function
   * @param {Array<Object>} geometries Geometrías.
   * @returns {{corners: Array<Array<Number>>, ring: Array<Array<Number>>}|null} Esquinas
   * (en el orden de los tiradores) y anillo del contorno.
   */
  guideShapeOf_(geometries) {
    const bounds = this.bounds_(geometries);
    return bounds ? {
      corners: cornersOf(bounds.box).map((corner) => this.onGround_(corner)),
      ring: extentRing(bounds.box).map((coordinate) => this.onGround_(coordinate)),
    } : null;
  }

  /**
   * Coloca el recuadro y los tiradores sobre el recuadro de unas geometrías con valores
   * constantes: el visor solo vuelve a generar sus gráficos cuando cambian.
   * @private
   * @function
   * @param {Array<Object>} geometries Geometrías.
   */
  setGuideGeometries_(geometries) {
    const guides = this.guideShapeOf_(geometries);
    this.guideShape_ = guides;
    if (guides && this.box_) {
      this.box_.polyline.positions = guides.ring.map(toCartesian);
      this.handles_.forEach(({ option }, entity) => {
        // eslint-disable-next-line no-param-reassign
        entity.position = toCartesian(guides.corners[option]);
      });
    }
    if (this.centerMarker_) this.centerMarker_.show = false;
    this.requestRender();
  }

  /**
   * Hace que el recuadro y los tiradores sigan a las esquinas de trabajo mientras dura el
   * arrastre, sin regenerar sus gráficos en cada movimiento.
   * @private
   * @function
   */
  followGuides_() {
    if (this.box_) {
      this.box_.polyline.positions = new CallbackProperty(() => (
        this.guideShape_ ? this.guideShape_.ring.map(toCartesian) : []
      ), false);
      this.handles_.forEach(({ option }, entity) => {
        // eslint-disable-next-line no-param-reassign
        entity.position = new CallbackPositionProperty(() => {
          const corner = this.guideShape_?.corners[option];
          return corner ? toCartesian(corner) : undefined;
        }, false);
      });
    }
    if (this.centerMarker_ && this.drag_?.mode === 'rotate') {
      this.centerMarker_.position = toCartesian(this.onGround_(this.drag_.centerCoordinate));
      this.centerMarker_.show = true;
    }
  }

  /**
   * Coordenada [lon, lat] con la altura del terreno.
   * @private
   * @function
   */
  onGround_([x, y]) {
    return [x, y, terrainHeight(this.viewer, x, y)];
  }

  /**
   * @private
   * @function
   * @param {Object} meta Tirador ({ handle, option }, con option la esquina).
   */
  addHandle_(meta) {
    const entity = this.sketch.add({
      point: {
        pixelSize: 11,
        color: Color.WHITE,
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
   * Indica si un píxel está sobre un objeto seleccionado. La búsqueda exhaustiva recorre
   * todas las entidades bajo el píxel; la rápida, solo la de encima (para el cursor).
   * @private
   * @function
   */
  isOverSelection_(pixel, exhaustive) {
    const layer = this.getLayer_();
    let over = false;
    if (layer && this.features_.length > 0) {
      if (exhaustive) {
        over = featuresAtPixel(this.viewer, layer, pixel)
          .some((feature) => this.features_.includes(feature));
      } else {
        const entity = this.viewer.scene.pick(pixel)?.id;
        over = Boolean(entity) && this.features_.some((feature) => entitiesOf(feature)
          .includes(entity));
      }
    }
    return over;
  }

  /**
   * Cursor del tirador u objeto bajo un píxel.
   * @private
   * @function
   */
  cursorAt_(pixel) {
    const meta = this.handleAt_(pixel);
    let cursor = '';
    if (meta) {
      cursor = TRANSFORM_CURSORS[meta.handle === 'scale' ? `scale${meta.option}` : meta.handle];
    } else if (this.mode_ === 'translate' && this.isOverSelection_(pixel, false)) {
      cursor = TRANSFORM_CURSORS.translate;
    }
    return cursor;
  }

  /**
   * @private
   * @function
   */
  down_(pixel) {
    const meta = this.handleAt_(pixel);
    let mode = meta ? meta.handle : null;
    if (!mode && this.mode_ === 'translate' && this.isOverSelection_(pixel, true)) {
      mode = 'translate';
    }
    const picked = mode ? pickCoordinate(this.viewer, pixel) : null;
    if (picked) {
      const originals = this.features_.map((feature) => cloneGeometry(feature.getGeometry()));
      const { center, box } = this.bounds_(originals);
      const frame = planarFrame(center);
      const corners = cornersOf(box).map(([x, y]) => frame.toLocal([x, y, center[2]]));
      const option = meta?.option;
      this.drag_ = {
        mode,
        option,
        originals,
        frame,
        corners,
        centerCoordinate: center,
        start: mode === 'scale' ? corners[option] : frame.toLocal(picked),
        working: null,
      };
      this.setCameraEnabled(false);
      this.setCursor(TRANSFORM_CURSORS[mode === 'scale' ? `scale${option}` : mode]);
    }
  }

  /**
   * @private
   * @function
   */
  move_(pixel, keys) {
    if (!this.drag_) {
      this.setCursor(this.cursorAt_(pixel));
    } else {
      const coordinate = pickCoordinate(this.viewer, pixel);
      const transform = coordinate
        ? this.transform_(this.drag_, this.drag_.frame.toLocal(coordinate), keys) : null;
      if (transform) {
        const { frame, originals } = this.drag_;
        const working = originals.map((geometry) => onTerrain(this.viewer, {
          type: geometry.type,
          coordinates: mapCoordinates(geometry.coordinates, (c) => {
            const [x, y, z] = frame.toLocal(c);
            const [tx, ty] = transform(x, y);
            return frame.toCoordinate([tx, ty, z]);
          }),
        }));
        if (!this.drag_.working) {
          this.preview_.start(this.features_, originals.map((g) => onTerrain(this.viewer, g)));
          this.followGuides_();
        }
        this.drag_.working = working;
        this.preview_.update(working);
        this.guideShape_ = this.guideShapeOf_(working);
        this.requestRender();
      }
    }
  }

  /**
   * Transformación del arrastre en el plano local, en metros respecto al centro del
   * recuadro.
   * @private
   * @function
   * @param {Object} drag Arrastre.
   * @param {Array<Number>} current Posición local del cursor.
   * @param {Object} keys Teclas pulsadas.
   * @returns {function(Number, Number): Array<Number>|null} Transformación de (x, y).
   */
  transform_({
    mode, option, start, corners,
  }, [cx, cy], keys = {}) {
    const [sx, sy] = start;
    let transform = null;
    if (mode === 'translate') {
      transform = (x, y) => [x + cx - sx, y + cy - sy];
    } else if (mode === 'rotate') {
      const angle = Math.atan2(cy, cx) - Math.atan2(sy, sx);
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      transform = (x, y) => [x * cos - y * sin, x * sin + y * cos];
    } else if (mode === 'scale') {
      const [ox, oy] = keys.ctrl ? corners[(option + 2) % 4] : [0, 0];
      let scx = sx !== ox ? (cx - ox) / (sx - ox) : 1;
      let scy = sy !== oy ? (cy - oy) / (sy - oy) : 1;
      if (keys.shift) {
        scx = Math.min(scx, scy);
        scy = scx;
      }
      transform = (x, y) => [ox + (x - ox) * scx, oy + (y - oy) * scy];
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
      this.setCursor();
      const features = this.features_.slice();
      if (working) {
        this.preview_.finish(() => {
          features.forEach((feature, i) => feature.setGeometry(working[i]));
          this.onModify_(features);
        });
        this.setGuideGeometries_(features.map((feature) => feature.getGeometry()).filter(Boolean));
      }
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
      this.snapManager_.enable(this.edit_, this.facadeControl, snapOptions);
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
    this.snapManager_.enable(this.hole_, this.facadeControl, snapOptions);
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
