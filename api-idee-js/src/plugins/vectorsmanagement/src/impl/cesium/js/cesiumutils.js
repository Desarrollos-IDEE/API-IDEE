/**
 * Utilidades de Cesium de las implementaciones 3D de VectorsManagement.
 *
 * Las coordenadas se manejan como [lon, lat, altura] en grados y metros (EPSG:4979, la
 * proyección del mapa en Cesium). Las clases de Cesium se importan de 'cesium', que las
 * configuraciones Cesium del plugin declaran externa: el bundle usa la librería que publica
 * el núcleo y no empaqueta otra copia.
 */
import {
  Cartesian2,
  Cartesian3,
  Cartographic,
  Cesium3DTileFeature,
  Cesium3DTilePointFeature,
  Cesium3DTileset,
  defined,
  Entity,
  Math as CesiumMath,
  Matrix4,
  SceneTransforms,
  Transforms,
} from 'cesium';

/**
 * Proyecciones en grados que no necesitan transformarse entre sí.
 * @const
 * @type {Array<String>}
 */
const GEOGRAPHIC_CODES = ['EPSG:4326', 'EPSG:4979', 'CRS:84', 'EPSG:4258'];

/**
 * Coordenada [lon, lat, altura] de una posición de Cesium.
 * @param {Cesium.Cartesian3} cartesian Posición.
 * @returns {Array<Number>} Coordenada en grados y metros.
 */
export const toCoordinate = (cartesian) => {
  const { longitude, latitude, height } = Cartographic.fromCartesian(cartesian);
  return [CesiumMath.toDegrees(longitude), CesiumMath.toDegrees(latitude), height];
};

/**
 * Posición de Cesium de una coordenada [lon, lat, altura?].
 * @param {Array<Number>} coordinate Coordenada en grados y metros.
 * @returns {Cesium.Cartesian3} Posición.
 */
export const toCartesian = ([lon, lat, height]) => Cartesian3
  .fromDegrees(lon, lat, height || 0);

/**
 * Altura del terreno cargado en una coordenada.
 * @param {Cesium.Viewer} viewer Visor.
 * @param {Number} lon Longitud.
 * @param {Number} lat Latitud.
 * @param {Number} [fallback=0] Altura si el terreno no está cargado en ese punto.
 * @returns {Number} Altura en metros.
 */
export const terrainHeight = (viewer, lon, lat, fallback = 0) => {
  const height = viewer.scene.globe.getHeight(Cartographic.fromDegrees(lon, lat));
  return Number.isFinite(height) ? height : fallback;
};

/**
 * Coordenada bajo un píxel. Usa la superficie de las teselas 3D si están debajo, después
 * el globo y, si no tiene teselas dibujadas en ese punto, el elipsoide.
 * @param {Cesium.Viewer} viewer Visor.
 * @param {Cesium.Cartesian2} pixel Píxel.
 * @returns {Array<Number>|undefined} Coordenada; undefined si el píxel es cielo.
 */
export const pickCoordinate = (viewer, pixel) => {
  const { scene, camera } = viewer;
  let position;
  if (scene.pickPositionSupported) {
    const picked = scene.pick(pixel);
    const onTiles = picked instanceof Cesium3DTileFeature
      || picked instanceof Cesium3DTilePointFeature
      || picked?.primitive instanceof Cesium3DTileset;
    if (onTiles) position = scene.pickPosition(pixel);
  }
  if (!defined(position)) {
    const ray = camera.getPickRay(pixel);
    position = defined(ray) ? scene.globe.pick(ray, scene) : undefined;
  }
  if (!defined(position)) position = camera.pickEllipsoid(pixel, scene.globe.ellipsoid);
  return defined(position) ? toCoordinate(position) : undefined;
};

/**
 * Píxel de una coordenada.
 * @param {Cesium.Viewer} viewer Visor.
 * @param {Array<Number>} coordinate Coordenada.
 * @returns {Cesium.Cartesian2|undefined} Píxel; undefined si no se ve.
 */
export const toPixel = (viewer, coordinate) => {
  const pixel = SceneTransforms.worldToWindowCoordinates(
    viewer.scene,
    toCartesian(coordinate),
    new Cartesian2(),
  );
  return defined(pixel) ? pixel : undefined;
};

/**
 * Entidades de Cesium de un objeto geográfico (la principal y sus partes).
 * @param {IDEE.Feature} feature Objeto geográfico.
 * @returns {Array<Cesium.Entity>} Entidades.
 */
export const entitiesOf = (feature) => {
  const impl = feature.getImpl();
  return typeof impl.getParts === 'function' ? impl.getParts() : [impl.getFeature()];
};

/**
 * Objeto geográfico de una capa al que pertenece una entidad.
 * @param {IDEE.layer.Vector} layer Capa.
 * @param {Cesium.Entity} entity Entidad (principal o parte).
 * @returns {IDEE.Feature|undefined} Objeto geográfico.
 */
export const featureOfEntity = (layer, entity) => layer.getFeatures()
  .find((feature) => entitiesOf(feature).includes(entity));

/**
 * Objetos geográficos de una capa bajo un píxel, sin repetir.
 * @param {Cesium.Viewer} viewer Visor.
 * @param {IDEE.layer.Vector} layer Capa.
 * @param {Cesium.Cartesian2} pixel Píxel.
 * @returns {Array<IDEE.Feature>} Objetos geográficos, del más cercano al más lejano.
 */
export const featuresAtPixel = (viewer, layer, pixel) => {
  const collection = layer?.getImpl().getLayer()?.entities;
  let features = [];
  if (collection) {
    features = viewer.scene.drillPick(pixel)
      .map((picked) => picked?.id)
      .filter((entity) => entity && collection.contains(entity))
      .map((entity) => featureOfEntity(layer, entity))
      .filter(Boolean);
  }
  return features.filter((feature, index) => features.indexOf(feature) === index);
};

/**
 * Sistema de coordenadas local este-norte-arriba (en metros) centrado en un punto.
 * @param {Array<Number>} origin Coordenada del origen.
 * @returns {{toLocal: function(Array<Number>): Array<Number>,
 * toCoordinate: function(Array<Number>): Array<Number>}} Conversión entre coordenadas
 * [lon, lat, altura] y [este, norte, arriba] en metros.
 */
export const localFrame = (origin) => {
  const frame = Transforms.eastNorthUpToFixedFrame(toCartesian(origin));
  const inverse = Matrix4.inverseTransformation(frame, new Matrix4());
  return {
    toLocal: (coordinate) => {
      const local = Matrix4.multiplyByPoint(
        inverse,
        toCartesian(coordinate),
        new Cartesian3(),
      );
      return [local.x, local.y, local.z];
    },
    toCoordinate: ([x, y, z]) => toCoordinate(Matrix4.multiplyByPoint(
      frame,
      new Cartesian3(x, y, z || 0),
      new Cartesian3(),
    )),
  };
};

/**
 * Indica si una proyección es geográfica (grados sobre WGS84/ETRS89).
 * @param {String} code Código de la proyección.
 * @returns {Boolean} Verdadero si no hace falta transformar las coordenadas.
 */
const isGeographic = (code) => GEOGRAPHIC_CODES.includes(String(code).toUpperCase());

/**
 * Transforma una coordenada entre proyecciones, conservando la altura.
 * @param {Array<Number>} coordinate Coordenada.
 * @param {String} source Proyección de origen.
 * @param {String} target Proyección de destino.
 * @returns {Array<Number>} Coordenada transformada.
 */
export const transformCoordinate = (coordinate, source, target) => {
  let transformed;
  if (source === target || (isGeographic(source) && isGeographic(target))) {
    transformed = coordinate.slice();
  } else {
    const [x, y] = IDEE.utils.reproject([coordinate[0], coordinate[1]], source, target);
    transformed = coordinate.length > 2 ? [x, y, coordinate[2]] : [x, y];
  }
  return transformed;
};

/**
 * Aplica una función a cada coordenada de una geometría GeoJSON.
 * @param {Array} coordinates Coordenadas de la geometría (de cualquier nivel).
 * @param {function(Array<Number>): Array<Number>} fn Función.
 * @returns {Array} Coordenadas con la misma estructura.
 */
export const mapCoordinates = (coordinates, fn) => (typeof coordinates[0] === 'number'
  ? fn(coordinates) : coordinates.map((child) => mapCoordinates(child, fn)));

/**
 * Lista plana de coordenadas de una geometría GeoJSON.
 * @param {Array} coordinates Coordenadas de la geometría.
 * @returns {Array<Array<Number>>} Coordenadas.
 */
export const flatCoordinates = (coordinates) => (typeof coordinates[0] === 'number'
  ? [coordinates] : coordinates.flatMap(flatCoordinates));

/**
 * Transforma una geometría GeoJSON entre proyecciones.
 * @param {Object} geometry Geometría.
 * @param {String} source Proyección de origen.
 * @param {String} target Proyección de destino.
 * @returns {Object} Geometría transformada (copia).
 */
export const transformGeometry = (geometry, source, target) => (geometry ? {
  type: geometry.type,
  coordinates: mapCoordinates(
    geometry.coordinates,
    (coordinate) => transformCoordinate(coordinate, source, target),
  ),
} : geometry);

/**
 * Vuelve a poner sobre el terreno cada vértice de una geometría.
 * @param {Cesium.Viewer} viewer Visor.
 * @param {Object} geometry Geometría GeoJSON.
 * @returns {Object} Geometría con la altura del terreno en cada vértice (copia).
 */
export const onTerrain = (viewer, geometry) => ({
  type: geometry.type,
  coordinates: mapCoordinates(geometry.coordinates, ([lon, lat, height]) => [
    lon, lat, terrainHeight(viewer, lon, lat, height || 0),
  ]),
});

/**
 * Extensión [minX, minY, maxX, maxY] de unas coordenadas.
 * @param {Array<Array<Number>>} coordinates Coordenadas.
 * @returns {Array<Number>} Extensión.
 */
export const extentOf = (coordinates) => coordinates.reduce((extent, [x, y]) => [
  Math.min(extent[0], x), Math.min(extent[1], y), Math.max(extent[2], x), Math.max(extent[3], y),
], [Infinity, Infinity, -Infinity, -Infinity]);

/**
 * Anillo cerrado del contorno de una extensión con vértices intermedios cada `step` grados
 * como máximo, para que ningún tramo una puntos antípodas (Cesium no puede trazarlos, por
 * ejemplo de polo a polo en una extensión de todo el globo).
 * @param {Array<Number>} extent Extensión [minX, minY, maxX, maxY].
 * @param {Number} [step=10] Separación máxima entre vértices, en grados.
 * @returns {Array<Array<Number>>} Coordenadas [lon, lat] del anillo.
 */
export const extentRing = ([minX, minY, maxX, maxY], step = 10) => {
  const corners = [[minX, minY], [maxX, minY], [maxX, maxY], [minX, maxY], [minX, minY]];
  return corners.slice(1).reduce((ring, [ex, ey], index) => {
    const [sx, sy] = corners[index];
    const parts = Math.max(1, Math.ceil(Math.max(Math.abs(ex - sx), Math.abs(ey - sy)) / step));
    for (let i = 1; i <= parts; i += 1) {
      ring.push([sx + ((ex - sx) * i) / parts, sy + ((ey - sy) * i) / parts]);
    }
    return ring;
  }, [corners[0]]);
};

/**
 * Crea un objeto geográfico de API-IDEE a partir de una geometría GeoJSON en grados. A
 * diferencia de new IDEE.Feature(id, geojson), que en Cesium crea la entidad de forma
 * asíncrona, el objeto se puede leer y modificar en cuanto se crea.
 * @param {Object} geometry Geometría (admite agujeros y multipartes).
 * @param {Object} [properties] Atributos.
 * @param {String} [id] Identificador.
 * @returns {IDEE.Feature} Objeto geográfico.
 */
export const createFeature = (
  geometry,
  properties = {},
  id = IDEE.utils.generateRandom('vectorsmanagement_'),
) => {
  const feature = IDEE.impl.Feature.feature2Facade(new Entity({ id, properties }));
  if (geometry) feature.setGeometry(geometry);
  return feature;
};
