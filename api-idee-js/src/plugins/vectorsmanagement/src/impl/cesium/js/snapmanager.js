/**
 * @module IDEE/impl/control/SnapManager
 */
import {
  extentOf,
  flatCoordinates,
  pickCoordinate,
  toCartesian,
  toPixel,
} from './cesiumutils';

/**
 * Opciones de ajuste por defecto (las mismas que en OpenLayers).
 * @const
 * @type {Object}
 */
const DEFAULT_SNAP_OPTIONS = {
  active: true,
  vertex: true,
  edge: true,
  intersection: false,
  pixelTolerance: 10,
  allLayers: false,
  guides: false,
};

/**
 * Tecla que desactiva el ajuste mientras está pulsada.
 * @const
 * @type {String}
 */
const DISABLE_SNAP_KEY = 'Control';

/**
 * Tiempo durante el que se reutilizan las geometrías candidatas (ms).
 * @const
 * @type {Number}
 */
const CANDIDATES_TTL = 500;

/**
 * Color del indicador del punto ajustado.
 * @const
 * @type {Cesium.Color}
 */
const INDICATOR_COLOR = Cesium.Color.fromCssColorString('#FF00FF');

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

const lerp = (a, b, t) => a.map((value, i) => value + ((b[i] ?? value) - value) * t);

/**
 * Punto de un segmento de pantalla más cercano a un píxel.
 * @param {Cesium.Cartesian2} p Píxel.
 * @param {Cesium.Cartesian2} a Inicio.
 * @param {Cesium.Cartesian2} b Fin.
 * @returns {{t: Number, point: Cesium.Cartesian2}} Parámetro sobre el segmento y punto.
 */
const closestOnSegment = (p, a, b) => {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length2 = dx * dx + dy * dy;
  const t = length2 === 0 ? 0
    : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length2));
  return { t, point: new Cesium.Cartesian2(a.x + dx * t, a.y + dy * t) };
};

/**
 * Intersección de dos segmentos de pantalla.
 * @returns {{t: Number, point: Cesium.Cartesian2}|null} Parámetro sobre el primero y punto.
 */
const segmentIntersection = (a, b, c, d) => {
  const r = { x: b.x - a.x, y: b.y - a.y };
  const s = { x: d.x - c.x, y: d.y - c.y };
  const denominator = r.x * s.y - r.y * s.x;
  let intersection = null;
  if (Math.abs(denominator) >= 1e-9) {
    const t = ((c.x - a.x) * s.y - (c.y - a.y) * s.x) / denominator;
    const u = ((c.x - a.x) * r.y - (c.y - a.y) * r.x) / denominator;
    if (t > 0 && t < 1 && u > 0 && u < 1) {
      intersection = { t, point: new Cesium.Cartesian2(a.x + r.x * t, a.y + r.y * t) };
    }
  }
  return intersection;
};

/**
 * Segmentos [inicio, fin] de una geometría GeoJSON.
 * @param {Object} geometry Geometría.
 * @returns {Array<Array<Array<Number>>>} Segmentos.
 */
const segmentsOf = (geometry) => {
  const lines = {
    LineString: () => [geometry.coordinates],
    MultiLineString: () => geometry.coordinates,
    Polygon: () => geometry.coordinates,
    MultiPolygon: () => geometry.coordinates.flat(),
  }[geometry.type];
  let segments = [];
  if (lines) {
    segments = lines().flatMap((line) => line.slice(1).map((end, i) => [line[i], end]));
  }
  return segments;
};

export default class SnapManager {
  /**
   * @classdesc
   * Ajuste de las interacciones de dibujo y edición en 3D a vértices, aristas e
   * intersecciones de los objetos visibles, y a guías ortogonales del boceto. El ajuste se
   * calcula en pantalla, como en OpenLayers, con la tolerancia en píxeles.
   *
   * @constructor
   * @param {IDEE.Map} map Mapa de fachada.
   * @api
   */
  constructor(map) {
    this.facadeMap_ = map;
    this.interaction_ = null;
    this.getLayer_ = null;
    this.options_ = { ...DEFAULT_SNAP_OPTIONS };
    this.keyDisabled_ = false;
    this.candidates_ = null;
    this.indicator_ = null;
    this.guide_ = null;
    this.keydownListener_ = this.onKeyChange_.bind(this, true);
    this.keyupListener_ = this.onKeyChange_.bind(this, false);
  }

  /**
   * Activa el ajuste de una interacción.
   * @public
   * @function
   * @param {Object} interaction Interacción 3D (con su visor y fuente temporal).
   * @param {Function} getLayer Devuelve la capa gestionada.
   * @param {Object} options Opciones de ajuste.
   * @api
   */
  enable(interaction, getLayer, options) {
    this.disable();
    this.interaction_ = interaction;
    this.getLayer_ = getLayer;
    this.options_ = { ...DEFAULT_SNAP_OPTIONS, ...options };
    document.addEventListener('keydown', this.keydownListener_);
    document.addEventListener('keyup', this.keyupListener_);
  }

  /**
   * Cambia las opciones de ajuste.
   * @public
   * @function
   * @param {Object} options Opciones de ajuste.
   * @api
   */
  update(options) {
    this.options_ = { ...DEFAULT_SNAP_OPTIONS, ...options };
    this.candidates_ = null;
    this.hide();
  }

  /**
   * Desactiva el ajuste.
   * @public
   * @function
   * @api
   */
  disable() {
    this.hide();
    this.interaction_ = null;
    this.candidates_ = null;
    this.keyDisabled_ = false;
    document.removeEventListener('keydown', this.keydownListener_);
    document.removeEventListener('keyup', this.keyupListener_);
  }

  /**
   * Ajusta una coordenada.
   * @public
   * @function
   * @param {Cesium.Cartesian2} pixel Píxel del cursor.
   * @param {Array<Number>} coordinate Coordenada bajo el cursor.
   * @param {Object} [context] Contexto del ajuste.
   * @param {Array<Array<Number>>} [context.sketch] Vértices ya fijados del boceto (guías).
   * @param {Array<IDEE.Feature>} [context.exclude] Objetos a los que no se ajusta.
   * @returns {Array<Number>} Coordenada ajustada, o la recibida si no hay ajuste.
   * @api
   */
  snap(pixel, coordinate, { sketch = [], exclude = [] } = {}) {
    const viewer = this.interaction_?.viewer;
    const {
      active, vertex, edge, intersection, guides,
    } = this.options_;
    let result = null;
    if (viewer && active && !this.keyDisabled_ && coordinate) {
      const tolerance = parseInt(this.options_.pixelTolerance, 10) || 0;
      if (guides) result = this.snapToGuides_(viewer, pixel, sketch, tolerance);
      if (vertex || edge || intersection) {
        const snapped = this.snapToFeatures_(viewer, pixel, exclude, tolerance);
        if (snapped) result = { coordinate: snapped, anchor: null };
      }
    }
    let snappedCoordinate = coordinate;
    if (result) {
      this.show_(result.coordinate, result.anchor);
      snappedCoordinate = result.coordinate;
    } else {
      this.hide();
    }
    return snappedCoordinate;
  }

  /**
   * Oculta el indicador y la guía.
   * @public
   * @function
   * @api
   */
  hide() {
    const entities = this.interaction_?.isActive() ? this.interaction_.sketch : null;
    if (entities) {
      if (this.indicator_) entities.remove(this.indicator_);
      if (this.guide_) entities.remove(this.guide_);
      this.interaction_.requestRender();
    }
    this.indicator_ = null;
    this.guide_ = null;
  }

  /**
   * Capas a las que se ajusta: la gestionada y, con allLayers, el resto de capas
   * vectoriales visibles.
   * @private
   * @function
   * @returns {Array<IDEE.layer.Vector>} Capas.
   */
  getLayers_() {
    const selected = this.getLayer_ ? this.getLayer_() : null;
    const others = !this.options_.allLayers ? [] : this.facadeMap_.getLayers()
      .concat(this.facadeMap_.getImpl().getAllLayerInGroup())
      .filter((l) => (l instanceof IDEE.layer.Vector || l instanceof IDEE.layer.GenericVector)
        && l !== selected && l.name !== 'selectLayer' && l.isVisible());
    return [selected, ...others].filter((l, i, list) => l && list.indexOf(l) === i);
  }

  /**
   * Geometrías candidatas con su extensión, reutilizadas durante un instante.
   * @private
   * @function
   * @returns {Array<Object>} { feature, geometry, extent }.
   */
  getCandidates_() {
    const now = Date.now();
    if (!this.candidates_ || now - this.candidates_.time >= CANDIDATES_TTL) {
      const list = this.getLayers_().flatMap((layer) => layer.getFeatures()).map((feature) => {
        let geometry = null;
        try {
          geometry = feature.getGeometry();
        } catch (error) {
          geometry = null;
        }
        let candidate = null;
        if (geometry?.coordinates) {
          candidate = {
            feature, geometry, extent: extentOf(flatCoordinates(geometry.coordinates)),
          };
        }
        return candidate;
      }).filter(Boolean);
      this.candidates_ = { time: now, list };
    }
    return this.candidates_.list;
  }

  /**
   * Ajuste a vértices, intersecciones y aristas de los objetos cercanos al cursor.
   * @private
   * @function
   * @returns {Array<Number>|null} Coordenada ajustada.
   */
  snapToFeatures_(viewer, pixel, exclude, tolerance) {
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]]
      .map(([dx, dy]) => pickCoordinate(viewer, new Cesium.Cartesian2(
        pixel.x + dx * tolerance,
        pixel.y + dy * tolerance,
      )))
      .filter(Boolean);
    let best = null;
    if (corners.length > 0) {
      const [minX, minY, maxX, maxY] = extentOf(corners);
      const near = this.getCandidates_().filter(({ feature, extent }) => !exclude.includes(feature)
        && extent[0] <= maxX && extent[2] >= minX && extent[1] <= maxY && extent[3] >= minY);
      const consider = (coordinate, screen, priority) => {
        const d = distance(screen, pixel);
        const better = !best || priority < best.priority
          || (priority === best.priority && d < best.d);
        if (d <= tolerance && better) {
          best = { coordinate, d, priority };
        }
      };
      const segments = [];
      near.forEach(({ geometry }) => {
        if (this.options_.vertex) {
          flatCoordinates(geometry.coordinates).forEach((coordinate) => {
            const screen = toPixel(viewer, coordinate);
            if (screen) consider(coordinate, screen, 0);
          });
        }
        segmentsOf(geometry).forEach(([a, b]) => {
          const pa = toPixel(viewer, a);
          const pb = toPixel(viewer, b);
          if (pa && pb) {
            const closest = closestOnSegment(pixel, pa, pb);
            if (distance(closest.point, pixel) <= tolerance) {
              segments.push({
                a, b, pa, pb, closest,
              });
            }
          }
        });
      });
      if (this.options_.intersection) {
        segments.forEach((first, i) => segments.slice(i + 1).forEach((second) => {
          const cross = segmentIntersection(first.pa, first.pb, second.pa, second.pb);
          if (cross) consider(lerp(first.a, first.b, cross.t), cross.point, 0);
        }));
      }
      if (this.options_.edge) {
        segments.forEach(({ a, b, closest }) => consider(lerp(a, b, closest.t), closest.point, 1));
      }
    }
    return best ? best.coordinate : null;
  }

  /**
   * Ajuste a las guías perpendiculares al primer y al último segmento del boceto, que
   * pasan por su primer y su último vértice (como SnapGuides de ol-ext).
   * @private
   * @function
   * @returns {{coordinate: Array<Number>, anchor: Array<Number>}|null} Coordenada ajustada
   * y vértice del que sale la guía.
   */
  snapToGuides_(viewer, pixel, sketch, tolerance) {
    let result = null;
    if (sketch.length >= 2) {
      const guides = [
        [sketch[sketch.length - 1], sketch[sketch.length - 2]],
        [sketch[0], sketch[1]],
      ].map(([anchor, other]) => {
        const pa = toPixel(viewer, anchor);
        const po = toPixel(viewer, other);
        let guide = null;
        if (pa && po && distance(pa, po) !== 0) {
          const direction = new Cesium.Cartesian2(-(po.y - pa.y), po.x - pa.x);
          const far = new Cesium.Cartesian2(pa.x + direction.x, pa.y + direction.y);
          const dx = far.x - pa.x;
          const dy = far.y - pa.y;
          const t = ((pixel.x - pa.x) * dx + (pixel.y - pa.y) * dy) / (dx * dx + dy * dy);
          const point = new Cesium.Cartesian2(pa.x + dx * t, pa.y + dy * t);
          guide = {
            anchor, pa, far, point, d: distance(point, pixel),
          };
        }
        return guide;
      }).filter((guide) => guide && guide.d <= tolerance);
      if (guides.length > 0) {
        let screen = guides.sort((a, b) => a.d - b.d)[0].point;
        if (guides.length === 2) {
          const [g1, g2] = guides;
          const r = { x: g1.far.x - g1.pa.x, y: g1.far.y - g1.pa.y };
          const s = { x: g2.far.x - g2.pa.x, y: g2.far.y - g2.pa.y };
          const denominator = r.x * s.y - r.y * s.x;
          if (Math.abs(denominator) > 1e-9) {
            const t = ((g2.pa.x - g1.pa.x) * s.y - (g2.pa.y - g1.pa.y) * s.x) / denominator;
            const cross = new Cesium.Cartesian2(g1.pa.x + r.x * t, g1.pa.y + r.y * t);
            if (distance(cross, pixel) <= tolerance) screen = cross;
          }
        }
        const coordinate = pickCoordinate(viewer, screen);
        if (coordinate) result = { coordinate, anchor: guides[0].anchor };
      }
    }
    return result;
  }

  /**
   * Muestra el punto ajustado y, si viene de una guía, la guía.
   * @private
   * @function
   */
  show_(coordinate, anchor) {
    const entities = this.interaction_.sketch;
    if (!this.indicator_) {
      this.indicator_ = entities.add({
        point: {
          pixelSize: 14,
          color: INDICATOR_COLOR.withAlpha(0.2),
          outlineColor: INDICATOR_COLOR,
          outlineWidth: 2,
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
        },
      });
    }
    this.indicator_.position = toCartesian(coordinate);
    if (anchor) {
      if (!this.guide_) {
        this.guide_ = entities.add({
          polyline: {
            width: 1.5,
            material: new Cesium.PolylineDashMaterialProperty({ color: INDICATOR_COLOR }),
            depthFailMaterial: new Cesium.PolylineDashMaterialProperty({ color: INDICATOR_COLOR }),
          },
        });
      }
      this.guide_.polyline.positions = [toCartesian(anchor), toCartesian(coordinate)];
    } else if (this.guide_) {
      entities.remove(this.guide_);
      this.guide_ = null;
    }
    this.interaction_.requestRender();
  }

  /**
   * Desactiva el ajuste mientras se pulsa la tecla Control.
   * @private
   * @function
   * @param {Boolean} pressed Verdadero al pulsarla.
   * @param {KeyboardEvent} evt Evento de teclado.
   */
  onKeyChange_(pressed, evt) {
    if (evt.key === DISABLE_SNAP_KEY) {
      this.keyDisabled_ = pressed;
      if (pressed) this.hide();
    }
  }
}
