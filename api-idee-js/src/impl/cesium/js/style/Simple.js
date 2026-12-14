/**
 * @module IDEE/impl/style/Simple
 */
import { isNullOrEmpty, isFunction, extendsObj } from 'IDEE/util/Utils';
import {
  Entity, HeadingPitchRoll, JulianDate, ModelGraphics, PointGraphics, PolylineGraphics, Transforms,
} from 'cesium';
import * as EventType from 'IDEE/event/eventtype';
import { mergeElevation } from 'IDEE/scene/options';
import ImplUtils from '../util/Utils';
import Style from './Style';
import Feature from '../feature/Feature';
import { groundLabelReference, placeEntity } from '../scene/elevation';
import { getParts } from '../feature/parts';

const templateRegexp = /^\{\{([^}]+)\}\}$/;

const groundOutlines = new WeakSet();

const valueOf = (property) => (property && typeof property.getValue === 'function'
  ? property.getValue(JulianDate.now()) : property);

const hasFunctionValues = (value) => {
  if (isFunction(value)) return true;
  if (value === null || typeof value !== 'object') return false;
  return Object.keys(value).some((key) => hasFunctionValues(value[key]));
};

const syncGroundOutline = (entity) => {
  const { polygon } = entity;
  const color = valueOf(polygon.outlineColor);
  const onGround = isNullOrEmpty(valueOf(polygon.height))
    && isNullOrEmpty(valueOf(polygon.extrudedHeight)) && !valueOf(polygon.perPositionHeight);
  const hierarchy = valueOf(polygon.hierarchy);
  const positions = Array.isArray(hierarchy) ? hierarchy : hierarchy?.positions;
  const outlined = valueOf(polygon.outline) === true || groundOutlines.has(entity);
  if (onGround && outlined && color && color.alpha > 0
    && Array.isArray(positions) && positions.length > 1) {
    // eslint-disable-next-line no-param-reassign
    entity.polyline = new PolylineGraphics({
      positions: positions.concat([positions[0]]),
      clampToGround: true,
      width: valueOf(polygon.outlineWidth) || 1,
      material: color,
    });
    polygon.outline = false;
    groundOutlines.add(entity);
  } else if (groundOutlines.has(entity)) {
    // eslint-disable-next-line no-param-reassign
    entity.polyline = undefined;
    groundOutlines.delete(entity);
    polygon.outline = !!(color && color.alpha > 0);
  }
};

/**
 * @classdesc
 * Esta clase genera estilos simples.
 * @api
 * @namespace IDEE.impl.style.Simple
 */
class Simple extends Style {
  /**
   * Constructor principal de la clase.
   * @constructor
   * @param {Object} options Opciones de la clase.
   * - icon (src): Ruta del icono.
   * @api stable
   */
  constructor(options = {}) {
    super(options);
    this.updateFacadeOptions(options);
  }

  /**
   * Este método obtiene la función de estilo de Cesium
   * de la Implementación.
   * @public
   * @function
   * @returns {Object} Implementación de Cesium.
   * @api stable
   */
  get olStyleFn() {
    return this.olStyleFn_;
  }

  /**
   * Este método aplica los estilos a la capa.
   * @public
   * @function
   * @param {IDEE.layer.Vector} layer Capa.
   * @api stable
   */
  applyToLayer(layer) {
    this.layer_ = layer;
    if (!isNullOrEmpty(layer)) {
      if (layer.type === 'KML' || layer.type === 'KMZ') {
        if (!isNullOrEmpty(layer.options) && layer.options.extractStyles === false) {
          this.featuresToStyle_(layer).forEach(this.applyToFeature, this);
          this.watchView_(layer);
        }
      } else {
        this.featuresToStyle_(layer).forEach(this.applyToFeature, this);
        this.watchView_(layer);
      }
    }
  }

  /**
   * Devuelve los objetos geográficos de la capa que toman su estilo: los que no tienen un
   * estilo propio distinto.
   * - ⚠️ Advertencia: Este método no debe ser llamado por el usuario.
   *
   * @function
   * @private
   * @param {IDEE.layer.Vector} layer Capa.
   * @returns {Array<IDEE.Feature>} Objetos geográficos.
   */
  featuresToStyle_(layer) {
    return layer.getFeatures().filter((feature) => {
      const style = feature.getStyle();
      return isNullOrEmpty(style) || style.getImpl() === this;
    });
  }

  /**
   * Vuelve a aplicar el estilo al mover la cámara si tiene valores calculados con funciones.
   * - ⚠️ Advertencia: Este método no debe ser llamado por el usuario.
   *
   * @function
   * @param {IDEE.layer.Vector} layer Capa.
   */
  watchView_(layer) {
    if (this.removeViewListener_ || !hasFunctionValues(this.options_)) return;
    const viewer = layer.getImpl?.()?.getMap?.()?.getMapImpl?.();
    if (!viewer?.camera?.moveEnd) return;
    const remove = viewer.camera.moveEnd.addEventListener(() => {
      if (layer.getStyle?.()?.getImpl?.() !== this || isNullOrEmpty(layer.getImpl().getMap())) {
        remove();
        this.removeViewListener_ = null;
        return;
      }
      this.applyToLayer(layer);
    });
    this.removeViewListener_ = remove;
  }

  /**
   * Este método aplica los estilos a los objetos geográficos.
   *
   * @public
   * @param {IDEE.Feature} feature Objetos geográficos.
   * @function
   * @api stable
   */
  applyToFeature(feature) {
    // eslint-disable-next-line no-underscore-dangle
    feature.getImpl().isLoadCesiumFeature_.then(() => {
      if (!isNullOrEmpty(this.olStyleFn_)) {
        getParts(feature.getImpl().getFeature()).forEach((cesiumFeature, index) => {
          this.applyToEntity_(feature, cesiumFeature, index === 0);
        });
      }
    });
  }

  /**
   * Este método aplica los estilos a una entidad del objeto geográfico. En los objetos
   * multiparte la etiqueta solo se pone en la entidad principal y el evento de estilo
   * aplicado se lanza una vez.
   *
   * @private
   * @param {IDEE.Feature} feature Objeto geográfico.
   * @param {Entity} entity Entidad de Cesium (la principal o una parte).
   * @param {Boolean} isMain Indica si es la entidad principal.
   * @function
   */
  applyToEntity_(feature, entity, isMain) {
    const cesiumFeature = entity;
    const styles = this.olStyleFn_(cesiumFeature);
    styles.forEach((style) => {
      const {
        type,
        label,
        icon,
        ...props
      } = style;
      let cesiumType;

      if (type === 'line') cesiumType = 'polyline';
      else cesiumType = type;

      // eslint-disable-next-line no-underscore-dangle
      const keepsIcon = feature.getImpl().hasPropertyIcon_;
      if (type === 'point' && isNullOrEmpty(icon) && isNullOrEmpty(cesiumFeature.point)
        && (cesiumFeature.billboard || cesiumFeature.model) && !keepsIcon) {
        cesiumFeature.billboard = undefined;
        cesiumFeature.model = undefined;
        cesiumFeature.point = new PointGraphics();
      }

      const isBillboardIcon = type === 'point' && !isNullOrEmpty(icon)
        && !(icon instanceof ModelGraphics);
      const hasGraphics = !isNullOrEmpty(cesiumFeature[cesiumType])
        || (isBillboardIcon && !isNullOrEmpty(cesiumFeature.billboard));

      if (hasGraphics) {
        if (!isNullOrEmpty(label) && isMain) {
          cesiumFeature.label = label;
          if (type !== 'point') {
            cesiumFeature.position = ImplUtils.getCenter(
              cesiumFeature[cesiumType],
              style.extrudedHeight,
            );
          }
        } else {
          cesiumFeature.label = undefined;
        }
        if (!isNullOrEmpty(icon)) {
          if (icon instanceof ModelGraphics) {
            cesiumFeature.model = icon;
            cesiumFeature.orientation = Transforms.headingPitchRollQuaternion(
              cesiumFeature.position.getValue(),
              new HeadingPitchRoll(icon.rotation, 0, 0),
            );
          } else {
            this.replacePointByIcon_(cesiumFeature, icon, props.heightReference);
          }
        // eslint-disable-next-line no-underscore-dangle
        } else if (!feature.getImpl().hasPropertyIcon_) {
          cesiumFeature.billboard = undefined;
          cesiumFeature.model = undefined;
        }
        if (!isNullOrEmpty(cesiumFeature[cesiumType])) {
          cesiumFeature[cesiumType] = Object.assign(cesiumFeature[cesiumType], props);
        }
        if (cesiumType === 'polygon') syncGroundOutline(cesiumFeature);
        this.placeFeature_(feature, cesiumFeature, type);
        if (isMain) {
          // eslint-disable-next-line no-underscore-dangle, no-param-reassign
          feature.getImpl().hasPropertyIcon_ = false;
          feature.fire(EventType.COMPLETED_CHANGE_STYLE_FEATURE);
        }
      }
    });
  }

  /**
   * Sustituye el punto de una entidad por el icono del estilo. Una entidad no puede tener
   * los dos: si el punto está pegado al terreno, Cesium lo dibuja con el mismo billboard que
   * el icono y el PointVisualizer, que se ejecuta después, le pone su propia imagen,
   * así que el icono no se ve.
   * - ⚠️ Advertencia: Este método no debe ser llamado por el usuario.
   *
   * @function
   * @private
   * @param {Entity} entity Entidad de Cesium.
   * @param {BillboardGraphics} icon Icono del estilo.
   * @param {Number} [styleHeightReference] Referencia de altura del estilo.
   */
  replacePointByIcon_(entity, icon, styleHeightReference) {
    const target = entity;
    const graphics = icon;
    const reference = styleHeightReference
      ?? valueOf(target.point?.heightReference)
      ?? valueOf(target.billboard?.heightReference);
    if (graphics.heightReference === undefined && reference !== undefined) {
      graphics.heightReference = reference;
    }
    if (graphics.disableDepthTestDistance === undefined) {
      graphics.disableDepthTestDistance = Number.POSITIVE_INFINITY;
    }
    target.model = undefined;
    target.point = undefined;
    target.billboard = graphics;
  }

  /**
   * Coloca en altura un objeto geográfico con la elevación de su capa combinada con la
   * del estilo (prevalece la del estilo) y pega al terreno las etiquetas de las líneas y
   * los polígonos que están sobre él.
   * - ⚠️ Advertencia: Este método no debe ser llamado por el usuario.
   *
   * @function
   * @private
   * @param {IDEE.Feature} feature Objeto geográfico.
   * @param {Entity} entity Entidad de Cesium.
   * @param {String} type Tipo de geometría del estilo ("point", "line" o "polygon").
   */
  placeFeature_(feature, entity, type) {
    const layer = this.layer_ || feature.getImpl().referenceFacadeLayer;
    const styleElevation = this.options_?.[type]?.elevation ?? this.options_?.elevation;
    const elevation = mergeElevation(layer?.getImpl?.()?.elevation, styleElevation);
    if (entity.label && type !== 'point' && valueOf(entity.label.heightReference) === undefined) {
      // eslint-disable-next-line no-param-reassign
      entity.label.heightReference = groundLabelReference(entity);
    }
    placeEntity(entity, elevation).then(() => {
      if (type === 'polygon') syncGroundOutline(entity);
    });
  }

  /**
   * Este método de la clase obtiene el valor de la función con la que coincide la tecla
   * el parámetro "attr"
   * @public
   * @function
   * @param {string|number|function} attr Atributo o función.
   * @param {Entity} cesiumFeature Objeto geográfico de Cesium.
   * @param {IDEE.layer.Vector} layer Capas.
   * @api stable
   */
  static getValue(attr, cesiumFeature, layer) {
    if (isNullOrEmpty(attr)) return undefined;
    let attrFeature = attr;
    if (isFunction(attr)) {
      if (cesiumFeature instanceof Entity) { // || olFeature instanceof RenderFeature
        const feature = Feature.feature2Facade(cesiumFeature, false);
        attrFeature = attr(feature, isNullOrEmpty(layer) ? undefined : layer.getImpl().getMap());
        if (isNullOrEmpty(attrFeature)) return undefined;
      } else {
        return undefined;
      }
    } else if (templateRegexp.test(attr)) {
      if (cesiumFeature instanceof Entity) { // || olFeature instanceof RenderFeature
        const feature = Feature.feature2Facade(cesiumFeature, false);
        const keyFeature = attr.replace(templateRegexp, '$1');
        attrFeature = feature.getAttribute(keyFeature);
        if (isNullOrEmpty(attrFeature)) return undefined;
      } else {
        return undefined;
      }
    }
    return attrFeature;
  }

  /**
   * Este método clona el estilo.
   *
   * @public
   * @return {IDEE.style.Simple} Devuelve un "new Simple".
   * @function
   * @api
   */
  clone() {
    const optsClone = {};
    extendsObj(optsClone, this.options_);
    return new this.constructor(optsClone);
  }
}

export default Simple;
