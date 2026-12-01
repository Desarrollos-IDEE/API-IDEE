/**
 * @module IDEE/impl/Feature
 */
import FacadeFeature from 'IDEE/feature/Feature';
import StyleFeature from 'IDEE/style/Feature';
import { isNullOrEmpty, generateRandom, isString } from 'IDEE/util/Utils';
import {
  Cartesian3,
  Entity,
  PointGraphics,
  PolygonGraphics,
  PolylineGraphics,
  Color,
  BillboardGraphics,
  PolylineOutlineMaterialProperty,
  ImageMaterialProperty,
  ModelGraphics,
  Cartographic,
  HeightReference,
  JulianDate,
  PolygonHierarchy,
} from 'cesium';
import {
  getValue,
} from 'IDEE/i18n/language';
import FormatGeoJSON from '../format/GeoJSON';
import ImplUtils from '../util/Utils';
import { forgetSource, markHasZ } from '../scene/elevation';
import {
  MULTI_TYPES,
  clearParts,
  getMultiType,
  getParts,
  isMultiType,
  setDataGeometry,
  setParts,
} from './parts';

/**
 * @classdesc
 * Crea un objeto geográfico.
 */
/**
 * Transparencia de un color de Cesium (propiedad o color), si lo hay.
 * @param {Cesium.Property|Cesium.Color} property Color.
 * @returns {Number|undefined} Valor alfa.
 */
const alphaOf = (property) => {
  const color = property && typeof property.getValue === 'function' ? property.getValue() : property;
  return color ? color.alpha : undefined;
};

/**
 * Gráficos de Cesium que puede tener una parte de un objeto geográfico.
 * @const
 * @type {Array<String>}
 */
const PART_GRAPHICS = ['point', 'billboard', 'model', 'polyline', 'polygon'];

/**
 * Posición de Cesium de una coordenada GeoJSON [lon, lat, altura?].
 * @param {Array<Number>} coordinate Coordenada en grados.
 * @returns {Cesium.Cartesian3} Posición.
 */
const toCartesian = ([lon, lat, height]) => Cartesian3.fromDegrees(lon, lat, height || 0);

/**
 * Indica si alguna coordenada de una geometría GeoJSON tiene Z.
 * @param {Array} coordinates Coordenadas de la geometría.
 * @returns {Boolean} Verdadero si alguna coordenada tiene tercera componente.
 */
const coordinatesHaveZ = (coordinates) => {
  let hasZ = false;
  if (Array.isArray(coordinates)) {
    if (typeof coordinates[0] === 'number') {
      hasZ = coordinates.length > 2;
    } else {
      hasZ = coordinates.some(coordinatesHaveZ);
    }
  }
  return hasZ;
};

/**
 * Cambia la geometría de una entidad (una parte) conservando sus gráficos y estilo.
 * Los polígonos admiten agujeros; si el polígono tiene el contorno pegado al terreno
 * (polilínea de la misma entidad), también se actualiza.
 *
 * @param {Cesium.Entity} entity Entidad.
 * @param {String} type Point, LineString o Polygon.
 * @param {Array} coordinates Coordenadas GeoJSON de la parte en grados.
 */
const setEntityGeometry = (entity, type, coordinates) => {
  const target = entity;
  if (type === 'Point') {
    target.position = toCartesian(coordinates);
    if (!target.point && !target.billboard && !target.model) target.point = new PointGraphics();
  } else if (type === 'LineString') {
    if (!target.polyline) target.polyline = new PolylineGraphics();
    target.polyline.positions = coordinates.map(toCartesian);
  } else if (type === 'Polygon') {
    const [outer = [], ...holes] = coordinates;
    const positions = outer.map(toCartesian);
    if (!target.polygon) target.polygon = new PolygonGraphics();
    target.polygon.hierarchy = new PolygonHierarchy(
      positions,
      holes.map((ring) => new PolygonHierarchy(ring.map(toCartesian))),
    );
    if (target.polyline && positions.length > 1) {
      target.polyline.positions = positions.concat([positions[0]]);
    }
  }
};

class Feature {
  /**
   * Contructor para generar un objeto geográfico de Cesium.
   * @constructor
   * @implements {IDEE.impl.Layer}
   * @param {String} id Identificador del objeto geográfico.
   * @param {Object} geojson GeoJSON con objetos geográficos.
   * @param {Object} style Estilo de los objetos geográficos.
   * @api stable
   */
  constructor(id, geojson, style) {
    const geojsonVariable = geojson;
    this.facadeFeature_ = null;

    this.formatter_ = new FormatGeoJSON();

    this.referenceFacadeLayer = null;

    this.hasPropertyIcon_ = false;

    this.isOnlyFeature_ = true;

    if (!isNullOrEmpty(geojson)) {
      if (isNullOrEmpty(geojson.type)) {
        geojsonVariable.type = 'Feature';
      }

      if (!isNullOrEmpty(geojson.geometry)) {
        this.coordinates_ = geojson.geometry.coordinates;
      }

      this.clampToGround_ = geojsonVariable.clampToGround;

      this.isLoadCesiumFeature_ = this.formatter_
        .readFeatureFromObject(
          geojsonVariable,
          { clampToGround: this.clampToGround_, elevation: geojsonVariable.elevation },
        ).then((feature) => {
          this.cesiumFeature_ = feature[0];
          if (!isNullOrEmpty(id)) {
            // eslint-disable-next-line no-underscore-dangle
            this.cesiumFeature_._id = id;
          } else if (isNullOrEmpty(this.cesiumFeature_.id)) {
            // eslint-disable-next-line no-underscore-dangle
            this.cesiumFeature_._id = generateRandom('apiIdee_feature_');
          }
          const geometryType = geojsonVariable.geometry?.type;
          setDataGeometry(this.cesiumFeature_, geojsonVariable.geometry);
          if (isMultiType(geometryType)) {
            const children = feature.slice(1);
            children.forEach((child, index) => {
              // eslint-disable-next-line no-underscore-dangle, no-param-reassign
              child._id = `${this.cesiumFeature_.id}__part${index + 1}`;
            });
            setParts(this.cesiumFeature_, geometryType, children);
            this.isOnlyFeature_ = false;
          } else if (feature.length > 1) {
            feature.shift();
            this.othersEntities = feature;
            this.isOnlyFeature_ = false;
          } else if (feature.length === 1) {
            this.isOnlyFeature_ = false;
          }
          this.isLoadCesiumF_ = true;
          return this.cesiumFeature_;
        });
    } else {
      this.cesiumFeature_ = new Entity();
    }
  }

  /**
   * Este método devuelve el objeto openlayers del objeto geográfico.
   * @public
   * @function
   * @return {Entity} Devuelve el objeto openlayers del objeto geográfico.
   * @api stable
   */
  getFeature() {
    return this.cesiumFeature_;
  }

  /**
   * Este método devuelve las entidades de Cesium del objeto geográfico: la principal y,
   * si su geometría es multiparte, una por cada parte restante.
   * @public
   * @function
   * @return {Array<Entity>} Entidades en el orden de las partes.
   * @api
   */
  getParts() {
    return getParts(this.cesiumFeature_);
  }

  /**
   * Este método devuelve el tipo multiparte del objeto geográfico.
   * @public
   * @function
   * @return {String|null} MultiPoint, MultiLineString, MultiPolygon o null si no es
   * multiparte.
   * @api
   */
  getMultiType() {
    return getMultiType(this.cesiumFeature_);
  }

  /**
   * Este método sobrescribe el objeto geográfico de Cesium.
   * @public
   * @param {Entity} cesiumFeature Nuevo objeto geográfico.
   * @param {Boolean} canBeModified Define si puede ser modificable, genera un nuevo id.
   * @function
   * @api stable
   */
  setFeature(cesiumFeature, canBeModified) {
    if (!isNullOrEmpty(cesiumFeature)) {
      this.cesiumFeature_ = cesiumFeature;
      if (canBeModified !== false && isNullOrEmpty(this.cesiumFeature_.id)) {
        // eslint-disable-next-line no-underscore-dangle
        this.cesiumFeature_._id = generateRandom('apiIdee_feature_');
      }
    }
  }

  /**
   * Este método retorna los atributos de un objeto geográfico.
   * @public
   * @return {Object} Atributos.
   * @function
   * @api stable
   */
  getAttributes() {
    const properties = this.cesiumFeature_.properties;
    if (properties) {
      // eslint-disable-next-line no-return-assign
      const res = properties.propertyNames.reduce((acc, curr) => {
        if (properties[curr]) {
          const value = properties[curr].getValue();
          acc[curr] = value;
        }
        return acc;
      }, {});
      return res;
    }

    return {};
  }

  /**
   * Este método retorna los atributos de un objeto geográfico.
   *
   * @public
   * @function
   * @return {string} Identificador del objeto geográfico.
   * @api stable
   */
  getId() {
    return this.cesiumFeature_.id;
  }

  /**
   * Este método modifica el identificador del objeto geográfico.
   *
   * @public
   * @function
   * @param {string} id Identificador del objeto geográfico.
   * @api stable
   */
  setId(id) {
    // eslint-disable-next-line no-underscore-dangle
    this.cesiumFeature_._id = id;
  }

  /**
   * Este método sobrescribe los atributos del objeto geográfico.
   *
   * @public
   * @function
   * @param {Object} attributes Nuevos atributos.
   * @api stable
   */
  setAttributes(attributes) {
    this.cesiumFeature_.properties = attributes;
  }

  /**
   * Este método de la clase transforma "Entity" (Objeto geográfico de Cesium)
   * a "IDEE.Feature" (Objeto geográfico de API-IDEE).
   *
   * @public
   * @function
   * @param {Entity} cesiumFeature "Entity".
   * @param {boolean} canBeModified Define si puede ser modificado.
   * @return {IDEE.Feature} Retorna "IDEE.Feature" modificado.
   * @api stable
   */
  static feature2Facade(cesiumFeature, canBeModified) {
    let facadeFeature = null;
    if (!isNullOrEmpty(cesiumFeature)) {
      facadeFeature = new FacadeFeature();
      facadeFeature.getImpl().setFeature(cesiumFeature, canBeModified);
      // eslint-disable-next-line no-underscore-dangle
      facadeFeature.getImpl().isLoadCesiumFeature_ = new Promise((resolve) => {
        resolve(true);
      });
    }
    return facadeFeature;
  }

  /**
   * Este método de la clase transforma "RenderFeature"
   * a "IDEE.Feature" (Objeto geográfico de API-IDEE).
   * No disponible para Cesium.
   *
   * @public
   * @function
   * @return {String} Retorna nulo.
   * @api stable
   */
  static RenderFeature2Facade() {
    console.warn(getValue('exception').no_renderFeature); // eslint-disable-line
    return null;
  }

  /**
   * Este método de la clase transforma "IDEE.Feature" (Objeto geográfico de API-IDEE)
   * a "Entity" (Objeto geográfico de Cesium).
   *
   * @public
   * @function
   * @param {IDEE.Feature} feature "IDEE.Feature".
   * @return {Entity} Retorna "Entity".
   * @api stable
   */
  static facade2Feature(feature) {
    return feature.getImpl().getFeature();
  }

  /**
   * Este método retorna el valor del atributo.
   *
   * @public
   * @function
   * @param {string} attribute Nombre del atributo.
   * @return  {string|number|object} Retorna el valor del atributo.
   * @api stable
   */
  getAttribute(attribute) {
    if (this.cesiumFeature_.properties && this.cesiumFeature_.properties.hasProperty(attribute)) {
      return this.cesiumFeature_.properties[attribute].getValue();
    }
    return undefined;
  }

  /**
   * Este método sobrescribe el valor de un atributo del objeto geográfico.
   *
   * @public
   * @function
   * @param {string} attribute Nombre del atributo.
   * @return  {string|number|object} Retorna el valor del atributo modificado.
   * @api stable
   */
  setAttribute(attribute, value) {
    if (this.cesiumFeature_.properties.hasProperty(attribute)) {
      return this.cesiumFeature_.properties[attribute].setValue(value);
    }
    return this.cesiumFeature_.properties.addProperty(attribute, value);
  }

  /**
   * Este método retorna la geometría del objeto geográfico.
   *
   * @public
   * @function
   * @param {object} geojson Objeto geográfico en formato GeoJSON.
   * @return {object} Geometría del objeto geográfico.
   * @api stable
   */
  static getGeometry(geojson) {
    let geometry;
    const type = geojson.geometry.type.toLowerCase();
    if (type === 'linestring') {
      let coordinates = [];
      let positions;
      geojson.geometry.coordinates.forEach((coord) => {
        coordinates = coordinates.concat(coord);
        coordinates = coordinates.flat();
      });

      if (coordinates.length % 2 === 0) {
        positions = Cartesian3.fromDegreesArray(coordinates);
      } else {
        positions = Cartesian3.fromDegreesArrayHeights(coordinates);
      }

      geometry = new PolylineGraphics({
        positions,
      });
    } else if (type === 'multilinestring') {
      geometry = [];
      geojson.geometry.coordinates.forEach((linea) => {
        let coordinates = [];
        let positions;
        linea.forEach((coord) => {
          coordinates = coordinates.concat(coord);
          coordinates = coordinates.flat();
        });

        if (coordinates.length % 2 === 0) {
          positions = Cartesian3.fromDegreesArray(coordinates);
        } else {
          positions = Cartesian3.fromDegreesArrayHeights(coordinates);
        }

        geometry.push(new PolylineGraphics({
          positions,
        }));
      });
    } else if (type === 'multipoint') {
      geometry = [];
      // eslint-disable-next-line no-console
      console.warn(getValue('exception').geometry_point);
      geojson.geometry.coordinates.forEach(
        () => geometry.push(new PointGraphics()),
      );
    } else if (type === 'multipolygon') {
      geometry = [];
      geojson.geometry.coordinates.forEach((poligono) => {
        let coordinates = [];
        let positions;
        poligono.forEach((coord) => {
          coordinates = coordinates.concat(coord);
          coordinates = coordinates.flat();
        });

        if (coordinates.length % 2 === 0) {
          positions = Cartesian3.fromDegreesArray(coordinates);
        } else {
          positions = Cartesian3.fromDegreesArrayHeights(coordinates);
        }

        geometry.push(new PolygonGraphics({
          hierarchy: positions,
        }));
      });
    } else if (type === 'point') {
      // eslint-disable-next-line no-console
      console.warn(getValue('exception').geometry_point);
      geometry = new PointGraphics();
    } else if (type === 'polygon') {
      let coordinates = [];
      let positions;
      geojson.geometry.coordinates.forEach((coord) => {
        coordinates = coordinates.concat(coord);
        coordinates = coordinates.flat();
      });

      if (coordinates.length % 2 === 0) {
        positions = Cartesian3.fromDegreesArray(coordinates);
      } else {
        positions = Cartesian3.fromDegreesArrayHeights(coordinates);
      }

      geometry = new PolygonGraphics({
        hierarchy: positions,
      });
    }
    return geometry;
  }

  /**
   * Este método modifica la geometría del objeto geográfico.
   *
   * @public
   * @function
   * @param {object} Geometry Geometría del objeto geográfico.
   * @api stable
   */
  setGeometry(geometry) {
    const main = this.cesiumFeature_;
    const { type } = geometry;
    const partType = MULTI_TYPES[type] || type;
    const partsCoordinates = isMultiType(type) ? geometry.coordinates : [geometry.coordinates];
    if (!isNullOrEmpty(main) && Array.isArray(partsCoordinates) && partsCoordinates.length > 0) {
      const current = this.getParts();
      current.forEach(forgetSource);
      const hasZ = coordinatesHaveZ(geometry.coordinates);
      const entities = partsCoordinates.map((coordinates, index) => {
        const entity = current[index] || this.createPart_(index);
        setEntityGeometry(entity, partType, coordinates);
        markHasZ(entity, hasZ);
        return entity;
      });
      const collection = this.getLayerEntities_();
      current.slice(entities.length).forEach((part) => {
        if (collection?.contains(part)) collection.remove(part);
      });
      if (collection?.contains(main)) {
        entities.slice(1).filter((part) => !collection.contains(part))
          .forEach((part) => collection.add(part));
      }
      if (isMultiType(type)) {
        setParts(main, type, entities.slice(1));
      } else {
        clearParts(main);
      }
      setDataGeometry(main, geometry);
    }
  }

  /**
   * Crea una parte nueva de un objeto multiparte con los gráficos (y el estilo) de la
   * entidad principal.
   *
   * @private
   * @function
   * @param {Number} index Posición de la parte.
   * @return {Entity} Entidad de la parte.
   */
  createPart_(index) {
    const main = this.cesiumFeature_;
    const part = new Entity({
      id: `${main.id}__part${index}`,
      properties: main.properties,
    });
    PART_GRAPHICS.filter((name) => main[name]).forEach((name) => {
      part[name] = main[name].clone();
    });
    return part;
  }

  /**
   * Colección de entidades de la capa a la que pertenece el objeto geográfico.
   *
   * @private
   * @function
   * @return {Cesium.EntityCollection|undefined} Colección, si el objeto está en una capa.
   */
  getLayerEntities_() {
    const layer = this.referenceFacadeLayer?.getImpl?.()?.getLayer?.();
    return layer?.entities;
  }

  /**
   * Este método establece el vector de la clase de la fachada.
   *
   * @function
   * @param {object} obj Vector de la fachada.
   * @api stable
   */
  setFacadeObj(obj) {
    this.facadeFeature_ = obj;
  }

  /**
   * Este método retorna el centroide del objeto geográfico.
   *
   * @public
   * @function
   * @return {Array<number>} Centroide.
   * @api stable
   */
  getCentroid() {
    let cesiumCentroid;
    const cesiumFeature = this.getFeature();
    const geometry = ImplUtils.getGeometryEntity(cesiumFeature);
    let center = geometry instanceof PointGraphics
      ? cesiumFeature.position
      : ImplUtils.getCentroid(geometry);
    const parts = this.getParts();
    if (parts.length > 1) {
      const time = JulianDate.now();
      const centers = parts.map((part) => {
        const partGeometry = ImplUtils.getGeometryEntity(part);
        return partGeometry instanceof PointGraphics
          ? part.position?.getValue(time) : ImplUtils.getCentroid(partGeometry);
      }).filter((partCenter) => !isNullOrEmpty(partCenter));
      center = centers.length === 0 ? null : Cartesian3.multiplyByScalar(
        centers.reduce((sum, partCenter) => Cartesian3.add(sum, partCenter, sum), new Cartesian3()),
        1 / centers.length,
        new Cartesian3(),
      );
    }
    if (!isNullOrEmpty(center)) {
      const geom = new PointGraphics();
      cesiumCentroid = new Entity({
        point: geom,
        name: 'centroid',
        position: center,
      });
    }

    if (!isNullOrEmpty(cesiumCentroid)) {
      cesiumCentroid = Feature.feature2Facade(cesiumCentroid);
    }

    return cesiumCentroid;
  }

  /**
   * Este método elimina el estilo del objeto geográfico.
   *
   * @public
   * @function
   * @return {Array<number>}
   * @api stable
   */
  clearStyle() {
    if (!isNullOrEmpty(this.referenceFacadeLayer)) {
      this.getParts().forEach((entity) => {
        const part = entity;
        if ((part.billboard || part.model) && !part.point) {
          part.billboard = undefined;
          part.model = undefined;
          part.point = new PointGraphics({
            color: Color.WHITE,
            outlineColor: Color.BLACK,
            pixelSize: 5,
          });
        }
      });
      this.applyLayerStyle();
    }
  }

  /**
   * Este método aplica al objeto geográfico el estilo de su capa sin asignárselo como
   * estilo propio.
   * - ⚠️ Advertencia: Este método no debe ser llamado por el usuario.
   *
   * @public
   * @function
   * @param {IDEE.style.Feature} style Estilo de la capa; por defecto, el de su capa.
   * @api
   */
  applyLayerStyle(style = this.referenceFacadeLayer?.getStyle()) {
    if (style instanceof StyleFeature) {
      style.applyToFeature(this.facadeFeature_);
    }
  }

  /**
   * Este método modifica la altura del objeto geográfico según el valor de la
   * propiedad dada por el usuario.
   * En los polígonos fija su altura; en los puntos y las líneas, la de todos sus vértices.
   * - ⚠️ Advertencia: Este método no debe ser llamado por el usuario.
   *
   * @param {Number|String} height Altura
   * @public
   * @function
   * @api
   */
  setHeightGeometry(height) {
    let h;

    if (isString(height) && this.cesiumFeature_.properties.hasProperty(height)) {
      h = this.cesiumFeature_.properties[height];
    } else if (!isString(height)) {
      h = height;
    }

    if (!isNullOrEmpty(h)) {
      const time = JulianDate.now();
      const value = Number(h && typeof h.getValue === 'function' ? h.getValue(time) : h);
      const withHeight = (position) => {
        const { longitude, latitude } = Cartographic.fromCartesian(position);
        return Cartesian3.fromRadians(longitude, latitude, value);
      };
      this.getParts().forEach((part) => {
        const entity = part;
        if (entity.polygon) {
          entity.polygon.height = h;
        } else if (entity.polyline && Number.isFinite(value)) {
          entity.polyline.positions = (entity.polyline.positions?.getValue(time) || [])
            .map(withHeight);
          entity.polyline.clampToGround = false;
        } else if (entity.position && Number.isFinite(value)) {
          entity.position = withHeight(entity.position.getValue(time));
          [entity.point, entity.billboard, entity.model].filter(Boolean).forEach((graphics) => {
            // eslint-disable-next-line no-param-reassign
            graphics.heightReference = HeightReference.NONE;
          });
        }
      });
    }
  }

  /**
   * Este método devuelve la opacidad del feature.
   *
   * @public
   * @function
   * @return {Number} Opacidad
   * @api
   */
  getFeatureOpacity() {
    let opacity;
    if (this.cesiumFeature_) {
      const geometry = ImplUtils.getGeometryEntity(this.cesiumFeature_);
      if (geometry instanceof PointGraphics) {
        if (geometry.color) {
          opacity = alphaOf(geometry.color);
        } else if (geometry.outlineColor) {
          opacity = alphaOf(geometry.outlineColor);
        } else if (this.cesiumFeature_.billboard) {
          opacity = alphaOf(this.cesiumFeature_.billboard.color);
        } else if (this.cesiumFeature_.model) {
          opacity = alphaOf(this.cesiumFeature_.model.color);
        }
      } else if (geometry instanceof BillboardGraphics || geometry instanceof ModelGraphics) {
        if (geometry.color) {
          opacity = alphaOf(geometry.color);
        }
      } else if (geometry instanceof PolylineGraphics || geometry instanceof PolygonGraphics) {
        if (geometry.material) {
          // PolylineOutline
          if (geometry.material instanceof PolylineOutlineMaterialProperty) {
            if (geometry.material.color) {
              // fill
              opacity = alphaOf(geometry.material.color);
            } else if (geometry.material.outlineColor) {
              // stroke
              opacity = alphaOf(geometry.material.outlineColor);
            }
          } else if (geometry.material instanceof ImageMaterialProperty) {
            if (geometry.material.color) {
              // fill
              opacity = alphaOf(geometry.material.color);
            }
          } else {
            opacity = alphaOf(geometry.material.color);
          }
        } else if (geometry instanceof PolygonGraphics && geometry.outlineColor) {
          // stroke
          opacity = alphaOf(geometry.outlineColor);
        }
      }
    }
    return opacity;
  }
}
export default Feature;
