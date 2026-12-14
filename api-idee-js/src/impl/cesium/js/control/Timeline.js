/**
 * @module IDEE/impl/control/Timeline
 */
import {
  Cartesian3,
  Color,
  CustomDataSource,
  HeightReference,
  PolylineDashMaterialProperty,
} from 'cesium';
import FilterFunction from 'IDEE/filter/Function';
import { isFunction, isNullOrEmpty } from 'IDEE/util/Utils';
import * as LayerType from 'IDEE/layer/Type';
import { createElevationPolicy } from '../../../common/scene/elevationPolicies';
import { forgetSource, markHasZ, placeEntity } from '../scene/elevation';
import Profil from '../ext/Profil';
import Control from './Control';

/**
 * Tipos que Cesium sabe filtrar por tiempo: WMS mediante CQL y las capas vectoriales con
 * entidades en memoria mediante filtros de la API.
 * @const
 * @private
 */
const TEMPORAL_FILTER_TYPES = [
  LayerType.WMS,
  LayerType.GPX,
  LayerType.KML,
  LayerType.KMZ,
  LayerType.GeoJSON,
  LayerType.WFS,
  LayerType.OGCAPIFeatures,
  LayerType.DataIDEE,
  LayerType.Vector,
];

/**
 * Tipos que solo pueden mostrarse u ocultarse por paso (timeline absoluteSimple). MapLibre
 * no existe en Cesium; Tiles3D solo existe en Cesium.
 * @const
 * @private
 */
const DISCRETE_TYPES = [
  LayerType.WMTS,
  LayerType.XYZ,
  LayerType.TMS,
  LayerType.OSM,
  LayerType.MBTiles,
  LayerType.MVT,
  LayerType.MBTilesVector,
  LayerType.GeoTIFF,
  LayerType.GeoPackageTile,
  LayerType.Tiles3D,
];

/**
 * Tipos cuyas entidades (líneas o puntos) pueden formar un recorrido.
 * @const
 * @private
 */
const TRACK_SOURCE_TYPES = TEMPORAL_FILTER_TYPES.filter((type) => type !== LayerType.WMS);

/**
 * Proyección en la que se piden las altitudes del perfil: métrica y sin ambigüedad en el
 * orden de los ejes, a diferencia de la del mapa (EPSG:4979).
 * @const
 * @private
 */
const ELEVATION_PROJECTION = 'EPSG:3857';

/**
 * Nombre de la fuente de datos propia del recorrido.
 * @const
 * @private
 */
const TRACK_NAME = '__timeline_track__';

/**
 * Colores del recorrido si el token de diseño no los define.
 * @const
 * @private
 */
const FALLBACK_COLORS = { primary: '#364b5f', secondary: '#1b2733' };

/**
 * Convierte un color CSS en un color Cesium.
 * @private
 * @param {String} value Color CSS.
 * @param {String} fallback Color si el valor no es válido.
 * @returns {Cesium.Color} Color.
 */
const toColor = (value, fallback) => (isNullOrEmpty(value) ? null
  : Color.fromCssColorString(String(value).trim())) ?? Color.fromCssColorString(fallback);

/**
 * Sentido de avance sobre el terreno a partir del calculado en grados: corrige la
 * longitud con el coseno de la latitud.
 * @private
 * @param {Number} heading Ángulo en radianes desde el este, antihorario, en grados del mapa.
 * @param {Number} latitude Latitud en grados.
 * @returns {Number} Ángulo en radianes desde el este, antihorario, sobre el terreno.
 */
const toGroundHeading = (heading, latitude) => Math.atan2(
  Math.sin(heading),
  Math.cos(heading) * Math.cos((latitude * Math.PI) / 180),
);

/**
 * Flecha del marcador del recorrido, dibujada apuntando al norte.
 * @private
 * @param {Cesium.Color} fill Relleno.
 * @param {Cesium.Color} stroke Borde.
 * @returns {HTMLCanvasElement} Imagen.
 */
const drawArrow = (fill, stroke) => {
  const canvas = document.createElement('canvas');
  canvas.width = 28;
  canvas.height = 28;
  const context = canvas.getContext('2d');
  context.beginPath();
  context.moveTo(14, 2);
  context.lineTo(25, 25);
  context.lineTo(14, 19);
  context.lineTo(3, 25);
  context.closePath();
  context.fillStyle = fill.toCssColorString();
  context.strokeStyle = stroke.toCssColorString();
  context.lineWidth = 2;
  context.fill();
  context.stroke();
  return canvas;
};

/**
 * @classdesc
 * Fuente de datos Cesium propia del recorrido: completo (pendiente, discontinuo), tramo
 * realizado, extremos de cada segmento y marcador orientado según el sentido de avance. Se
 * colocan con la regla de altura de la capa de origen (la misma que usan sus entidades):
 * pegados al suelo si no tiene Z o su modo es 'clamp' y, si no, a la altura de sus datos,
 * siempre visibles sobre la capa. No forma parte de las capas de la API, de modo que no
 * aparece en el LayerSwitcher ni toca las capas de origen, y se mantiene sobre las demás
 * fuentes de datos.
 *
 * @private
 */
class TrackLayer {
  /**
   * @param {Cesium.Viewer} viewer Visor.
   * @param {Array<Array<Array<Number>>>} segments Segmentos del recorrido en grados, con la
   * Z de origen como tercera componente si la tienen.
   * @param {Object} colors Colores {primary, secondary}.
   * @param {Object|String} [elevation] Opciones de elevación de la capa de origen.
   */
  constructor(viewer, segments, colors, elevation) {
    this.viewer_ = viewer;
    this.segments_ = segments;
    this.elevation_ = elevation;
    this.hasZ_ = segments.some((segment) => segment
      .some((coordinate) => Number.isFinite(coordinate[2])));
    const policy = createElevationPolicy(elevation);
    this.clamped_ = policy.resolve('LineString', this.hasZ_).clampToGround;
    this.pointReference_ = HeightReference[policy.resolve('Point', this.hasZ_).heightReference];
    this.primary_ = toColor(colors?.primary, FALLBACK_COLORS.primary);
    this.secondary_ = toColor(colors?.secondary, FALLBACK_COLORS.secondary);
    this.arrow_ = drawArrow(this.primary_, this.secondary_);
    this.source_ = new CustomDataSource(TRACK_NAME);
    const { entities } = this.source_;
    const dashed = () => new PolylineDashMaterialProperty({
      color: this.secondary_, dashLength: 16,
    });
    segments.filter((segment) => segment.length > 1).forEach((segment) => this.place(entities.add({
      polyline: this.polyline(segment.map((coordinate) => this.toPosition(coordinate)), 3, dashed),
    })));
    segments.flatMap((segment) => [segment[0], segment[segment.length - 1]])
      .forEach((coordinate) => this.place(entities.add({
        position: this.toPosition(coordinate),
        point: {
          pixelSize: 8,
          color: Color.WHITE,
          outlineColor: this.secondary_,
          outlineWidth: 2,
          heightReference: this.pointReference_,
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
        },
      })));
    this.travelled_ = segments.map(() => entities.add({
      show: false,
      polyline: this.polyline([], 5, () => this.primary_),
    }));
    this.marker_ = entities.add({
      show: false,
      position: Cartesian3.ZERO,
      billboard: {
        image: this.arrow_,
        alignedAxis: Cartesian3.UNIT_Z,
        heightReference: this.pointReference_,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
      },
      point: {
        show: false,
        pixelSize: 16,
        color: this.primary_,
        outlineColor: this.secondary_,
        outlineWidth: 2,
        heightReference: this.pointReference_,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
      },
    });
    this.onSourceAdded_ = () => this.raise();
    viewer.dataSources.dataSourceAdded.addEventListener(this.onSourceAdded_);
    viewer.dataSources.add(this.source_).then(() => this.raise());
  }

  /**
   * Fuente de datos del recorrido.
   * @returns {Cesium.CustomDataSource} Fuente de datos.
   */
  get source() {
    return this.source_;
  }

  /**
   * Gráfico de línea del recorrido. Pegada al suelo según la regla de la capa; si no, con
   * el mismo material cuando no supera la prueba de profundidad, para verse sobre la línea
   * de la capa aunque coincida con ella.
   * @param {Array<Cesium.Cartesian3>} positions Posiciones.
   * @param {Number} width Ancho en píxeles.
   * @param {Function} material Crea el material.
   * @returns {Object} Opciones del gráfico de línea.
   */
  polyline(positions, width, material) {
    return {
      positions,
      width,
      clampToGround: this.clamped_,
      material: material(),
      depthFailMaterial: this.clamped_ ? undefined : material(),
    };
  }

  /**
   * Posición de una coordenada [lon, lat, z?]: a la altura de origen salvo pegada al suelo.
   * @param {Array<Number>} coordinate Coordenada.
   * @param {Number} [height] Altura; por defecto, la Z de la coordenada.
   * @returns {Cesium.Cartesian3} Posición.
   */
  toPosition([lon, lat, z], height = z) {
    return Cartesian3.fromDegrees(lon, lat, this.clamped_ || !Number.isFinite(height) ? 0 : height);
  }

  /**
   * Coloca una entidad con las opciones de elevación de la capa de origen (desplazamiento,
   * geoide o modo relativo), como sus propias entidades.
   * @param {Cesium.Entity} entity Entidad.
   * @returns {Cesium.Entity} Entidad.
   */
  place(entity) {
    forgetSource(entity);
    markHasZ(entity, this.hasZ_);
    placeEntity(entity, this.elevation_).then(() => {
      if (!this.viewer_.isDestroyed()) this.viewer_.scene.requestRender();
    });
    return entity;
  }

  /**
   * Altura de origen de un punto del recorrido: la de su vértice o la interpolada en el tramo
   * más próximo del segmento indicado (de todos, si no se indica).
   * @param {Number|null} segment Índice del segmento.
   * @param {Array<Number>} coordinate Coordenada [lon, lat].
   * @returns {Number|undefined} Altura o undefined si no hay Z.
   */
  heightAt(segment, [lon, lat]) {
    if (!this.hasZ_ || this.clamped_) return undefined;
    const segments = Number.isInteger(segment) && this.segments_[segment]
      ? [this.segments_[segment]] : this.segments_;
    let best = { distance: Infinity, height: undefined };
    segments.forEach((points) => points.forEach(([x1, y1, z1 = 0], index) => {
      const [x2, y2, z2 = z1] = points[index + 1] ?? [x1, y1, z1];
      const dx = x2 - x1;
      const dy = y2 - y1;
      const length = dx * dx + dy * dy;
      const t = length > 0
        ? Math.min(1, Math.max(0, ((lon - x1) * dx + (lat - y1) * dy) / length)) : 0;
      const distance = Math.hypot(x1 + t * dx - lon, y1 + t * dy - lat);
      if (distance < best.distance) best = { distance, height: z1 + (z2 - z1) * t };
    }));
    return best.height;
  }

  /**
   * Coloca el recorrido sobre las demás fuentes de datos.
   */
  raise() {
    const { dataSources } = this.viewer_;
    if (dataSources.contains(this.source_)) dataSources.raiseToTop(this.source_);
    this.viewer_.scene.requestRender();
  }

  /**
   * Actualiza el tramo realizado y el marcador, a la altura de origen del recorrido. Un
   * tramo sin longitud (todas sus posiciones iguales, como al empezar) no se dibuja.
   * @param {Object} position Posición.
   * @param {Array<Number>|null} position.coordinate Posición actual o null para ocultarla.
   * @param {Array<Array<Array<Number>>>} position.travelled Tramo realizado por segmentos.
   * @param {Number|null} position.heading Sentido de avance en grados del mapa.
   * @param {Number|null} position.segment Segmento de la posición actual.
   */
  update({
    coordinate, travelled, heading, segment,
  }) {
    this.travelled_.forEach((entity, index) => {
      const part = travelled?.[index] ?? [];
      /* eslint-disable no-param-reassign */
      entity.show = part.some(([lon, lat]) => lon !== part[0][0] || lat !== part[0][1]);
      if (entity.show) {
        entity.polyline.positions = part
          .map((point) => this.toPosition(point, this.heightAt(index, point)));
        this.place(entity);
      }
      /* eslint-enable no-param-reassign */
    });
    this.marker_.show = !isNullOrEmpty(coordinate);
    if (this.marker_.show) {
      const [, lat] = coordinate;
      const oriented = Number.isFinite(heading);
      this.marker_.position = this.toPosition(coordinate, this.heightAt(segment, coordinate));
      this.marker_.billboard.show = oriented;
      this.marker_.point.show = !oriented;
      if (oriented) this.marker_.billboard.rotation = toGroundHeading(heading, lat) - Math.PI / 2;
      this.place(this.marker_);
    }
    this.viewer_.scene.requestRender();
  }

  /**
   * Retira la fuente de datos del visor.
   */
  remove() {
    if (this.viewer_.isDestroyed()) return;
    this.viewer_.dataSources.dataSourceAdded.removeEventListener(this.onSourceAdded_);
    if (this.viewer_.dataSources.contains(this.source_)) {
      this.viewer_.dataSources.remove(this.source_, true);
    }
    this.viewer_.scene.requestRender();
  }
}

/**
 * @classdesc
 * Hereda de {@link module:IDEE/impl/control/Control|Control}.
 * Adaptador Cesium del control de línea de tiempo. Cumple el mismo contrato que la
 * implementación OpenLayers (ver su cabecera):
 * - absoluteSimple muestra u oculta las mismas capas que en OpenLayers salvo MapLibre, que
 *   no existe en Cesium, y además las capas Tiles3D;
 * - absolute y relative filtran WMS (CQL_FILTER) y las capas vectoriales con entidades en
 *   memoria;
 * - el recorrido se dibuja en una fuente de datos propia, con la regla de altura de su capa
 *   de origen y siempre visible sobre ella;
 * - el perfil topográfico usa el panel de Cesium y pide las altitudes en EPSG:3857.
 *
 * @api
 * @extends {module:IDEE/impl/control/Control}
 */
class Timeline extends Control {
  /**
   * Constructor principal de la clase.
   *
   * @constructor
   * @api
   */
  constructor() {
    super();

    /**
     * Filtros o CQL que tenían las capas antes de aplicar el filtro temporal.
     * @private
     * @type {Map<IDEE.layer.Layer, Object>}
     */
    this.originalFilters_ = new Map();

    /**
     * Perfil topográfico abierto.
     * @private
     * @type {Profil|null}
     */
    this.profile_ = null;

    /**
     * Recorrido dibujado.
     * @private
     * @type {TrackLayer|null}
     */
    this.track_ = null;
  }

  /**
   * Visor Cesium del mapa, si existe.
   * @private
   * @returns {Cesium.Viewer|null} Visor.
   */
  getViewer_() {
    const viewer = this.facadeMap_?.getMapImpl();
    return isNullOrEmpty(viewer) || viewer.isDestroyed() ? null : viewer;
  }

  /**
   * Indica si la implementación dispone de funcionalidad temporal.
   *
   * @public
   * @function
   * @returns {Boolean} Verdadero en Cesium.
   * @api
   */
  isSupported() {
    return true;
  }

  /**
   * Indica si la capa puede utilizarse en la modalidad temporal indicada.
   *
   * @public
   * @function
   * @param {IDEE.layer.Layer|Object} layer Capa o descriptor con "type".
   * @param {String} timelineType 'absoluteSimple', 'absolute', 'relative' o 'track'.
   * @returns {Boolean} Verdadero si la capa es compatible.
   * @api
   */
  supportsLayer(layer, timelineType) {
    const type = layer?.type;
    if (isNullOrEmpty(type)) return false;
    if (timelineType === 'absoluteSimple') {
      return TEMPORAL_FILTER_TYPES.includes(type) || DISCRETE_TYPES.includes(type);
    }
    if (timelineType === 'track') return this.supportsTrackSource(layer);
    return TEMPORAL_FILTER_TYPES.includes(type);
  }

  /**
   * Indica si las líneas o puntos de la capa pueden formar un recorrido: capas
   * vectoriales con entidades en memoria.
   *
   * @public
   * @function
   * @param {IDEE.layer.Layer|Object} layer Capa o descriptor con "type".
   * @returns {Boolean} Verdadero si la capa puede ser origen de un recorrido.
   * @api
   */
  supportsTrackSource(layer) {
    return TRACK_SOURCE_TYPES.includes(layer?.type);
  }

  /**
   * Aplica un filtro temporal a la capa, combinándolo con el filtro previo.
   * WMS utiliza el parámetro CQL_FILTER; las capas vectoriales, un filtro de función.
   *
   * @public
   * @function
   * @param {IDEE.layer.Layer} layer Capa.
   * @param {Object} temporalFilter Filtro con los métodos matches(feature) y toCQL().
   * @returns {Boolean} Verdadero si se ha aplicado.
   * @api
   */
  applyTemporalFilter(layer, temporalFilter) {
    if (!TEMPORAL_FILTER_TYPES.includes(layer?.type)) return false;
    if (layer.type === LayerType.WMS) {
      if (!this.originalFilters_.has(layer)) {
        this.originalFilters_.set(layer, {
          cql: layer.cql,
          paramsCql: layer.options?.params?.CQL_FILTER,
        });
      }
      const { cql, paramsCql } = this.originalFilters_.get(layer);
      const original = cql ?? paramsCql;
      const temporal = temporalFilter.toCQL();
      // eslint-disable-next-line no-param-reassign
      layer.cql = isNullOrEmpty(original) ? temporal : `(${original}) AND (${temporal})`;
      return true;
    }
    if (!this.originalFilters_.has(layer)) {
      this.originalFilters_.set(layer, { filter: layer.getFilter() });
    }
    const { filter } = this.originalFilters_.get(layer);
    layer.setFilter(new FilterFunction((feature) => temporalFilter.matches(feature)
      && (isNullOrEmpty(filter) || filter.execute([feature]).length > 0)));
    return true;
  }

  /**
   * Restaura el filtro que tenía la capa antes del filtro temporal.
   *
   * @public
   * @function
   * @param {IDEE.layer.Layer} layer Capa.
   * @api
   */
  removeTemporalFilter(layer) {
    if (!this.originalFilters_.has(layer)) return;
    const original = this.originalFilters_.get(layer);
    this.originalFilters_.delete(layer);
    if (layer.type === LayerType.WMS) {
      // eslint-disable-next-line no-param-reassign
      layer.cql = original.cql ?? original.paramsCql;
    } else {
      layer.setFilter(original.filter ?? null);
    }
  }

  /**
   * Dibuja un recorrido completo en una fuente de datos propia, sin unir sus segmentos y
   * con la regla de altura de su capa de origen. Sustituye al anterior.
   *
   * @public
   * @function
   * @param {Array<Array<Array<Number>>>} segments Segmentos de coordenadas en grados, con
   * la Z de origen si la tienen.
   * @param {Object} options Opciones.
   * @param {Object} options.colors Colores {primary, secondary}.
   * @param {IDEE.layer.Layer} [options.layer] Capa de origen.
   * @returns {Boolean} Verdadero si se ha dibujado.
   * @api
   */
  showTrack(segments, { colors, layer } = {}) {
    this.hideTrack();
    const viewer = this.getViewer_();
    const parts = (segments ?? []).filter((segment) => segment.length > 0);
    if (isNullOrEmpty(viewer) || parts.length === 0) return false;
    this.track_ = new TrackLayer(viewer, parts, colors, layer?.getImpl?.()?.elevation);
    return true;
  }

  /**
   * Dibuja el tramo realizado y la posición actual del recorrido.
   *
   * @public
   * @function
   * @param {Object} position Posición.
   * @param {Array<Number>|null} position.coordinate Posición actual o null para ocultarla.
   * @param {Array<Array<Array<Number>>>} position.travelled Tramo realizado por segmentos.
   * @param {Number|null} position.heading Sentido de avance en radianes.
   * @param {Number|null} position.segment Segmento de la posición actual.
   * @api
   */
  updateTrack(position) {
    this.track_?.update(position);
  }

  /**
   * Retira el recorrido del visor.
   *
   * @public
   * @function
   * @api
   */
  hideTrack() {
    this.track_?.remove();
    this.track_ = null;
  }

  /**
   * Indica si la implementación puede mostrar perfiles topográficos.
   *
   * @public
   * @function
   * @returns {Boolean} Verdadero en Cesium.
   * @api
   */
  supportsTopographicProfile() {
    return true;
  }

  /**
   * Proyección en la que se piden las altitudes del perfil: EPSG:3857, porque la del mapa
   * (EPSG:4979) es ambigua en el orden de los ejes para el servicio.
   *
   * @public
   * @function
   * @returns {String} Código de la proyección.
   * @api
   */
  getElevationProjection() {
    return ELEVATION_PROJECTION;
  }

  /**
   * Muestra el perfil topográfico de unos segmentos en un panel sobre el visor: la curva
   * se corta entre segmentos y la distancia no cuenta los huecos. Cierra el perfil
   * anterior. Los textos del panel salen de las traducciones "profile" de la API.
   *
   * @public
   * @function
   * @param {Array<Array<Array<Number>>>} segments Segmentos de puntos [lon, lat, z].
   * @param {Object} options Opciones.
   * @param {String} [options.title] Título del panel.
   * @param {Object} [options.colors] Colores de la curva y del marcador {line, marker}.
   * @param {Function} [options.onClose] Se llama si el usuario cierra el panel.
   * @returns {Boolean} Verdadero si se ha mostrado.
   * @api
   */
  showTopographicProfile(segments, { title, colors, onClose } = {}) {
    this.hideTopographicProfile();
    const parts = (segments ?? []).filter((segment) => segment.length > 1);
    if (isNullOrEmpty(this.getViewer_()) || parts.length === 0) return false;
    this.profile_ = new Profil({
      title,
      colors,
      width: 400,
      height: 200,
      controlClassName: 'm-timeline-profile-panel',
      draggable: true,
      centered: true,
    });
    const closeButton = this.profile_.element.querySelector('.profile-close-button');
    closeButton?.classList.add('g-cartografia-cancelar');
    closeButton?.addEventListener('click', () => {
      this.hideTopographicProfile();
      if (isFunction(onClose)) onClose();
    });
    this.profile_.addTo(this.facadeMap_);
    this.profile_.setGeometry({ type: 'MultiLineString', coordinates: parts });
    this.profile_.show();
    return true;
  }

  /**
   * Coloca el cursor del perfil abierto a una fracción de la longitud de un segmento.
   *
   * @public
   * @function
   * @param {Object} position Posición.
   * @param {Number} position.segment Índice del segmento.
   * @param {Number} position.fraction Fracción del segmento, de 0 a 1.
   * @api
   */
  setTopographicProfilePosition({ segment, fraction } = {}) {
    if (this.profile_?.element.isConnected && Number.isInteger(segment)) {
      this.profile_.setPositionAt(segment, fraction);
    }
  }

  /**
   * Cierra el perfil topográfico y retira su marcador del visor.
   *
   * @public
   * @function
   * @api
   */
  hideTopographicProfile() {
    this.profile_?.close();
    this.profile_ = null;
  }

  /**
   * Elimina el control.
   *
   * @public
   * @function
   * @api
   */
  destroy() {
    this.hideTopographicProfile();
    this.hideTrack();
    this.originalFilters_.clear();
    super.destroy();
  }
}

export default Timeline;
