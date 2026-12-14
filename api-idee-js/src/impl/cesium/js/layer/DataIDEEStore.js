/**
 * Almacén de objetos de una sesión de edición de DataIDEE en Cesium: las entidades de la
 * capa y su GeoJSON. Es el adaptador que usa DataIDEEEditingSession (impl/common) para
 * trabajar con los objetos nativos (la entidad principal de cada objeto geográfico).
 */
import FeatureImpl from '../feature/Feature';
import FormatGeoJSON from '../format/GeoJSON';
import { getDataGeometry, getOwner } from '../feature/parts';

/**
 * Coordenadas sin la tercera componente.
 * @param {Array} coordinates Coordenadas GeoJSON de cualquier nivel.
 * @returns {Array} Coordenadas 2D.
 */
const stripZ = (coordinates) => (typeof coordinates[0] === 'number'
  ? coordinates.slice(0, 2) : coordinates.map(stripZ));

/**
 * Crea el almacén de una capa DataIDEE de Cesium.
 *
 * Las altas, bajas y cambios se leen de los eventos de la colección de entidades de la
 * capa y se notifican una vez por objeto al terminar la tarea en curso: así el vaciado y
 * la recarga de entidades que hace redraw() (las mismas entidades) no cuentan como bajas
 * y altas, y los cambios de las partes de un objeto multiparte cuentan como cambios del
 * objeto.
 *
 * @param {Object} options Opciones.
 * @param {IDEE.layer.DataIDEE} options.layer Capa de fachada.
 * @param {Boolean} options.keepZ Indica si la colección tiene geometrías 3D. Si no, la Z
 * que añaden las herramientas 3D se quita al escribir los objetos.
 * @returns {Object} Almacén.
 */
const createDataIDEEStore = ({ layer, keepZ }) => {
  const format = new FormatGeoJSON();
  const unassigned = new WeakSet();
  const facades = new WeakMap();
  const entities = () => layer.getImpl().getLayer().entities;

  const facadeOf = (native) => {
    let feature = facades.get(native)
      || layer.getFeatures(true).find((f) => f.getImpl().getFeature() === native);
    if (!feature) feature = FeatureImpl.feature2Facade(native);
    facades.set(native, feature);
    return feature;
  };

  return {
    listen({ add, change, remove }) {
      const collection = entities();
      const known = new Set(collection.values.filter((entity) => getOwner(entity) === entity));
      layer.getFeatures(true).forEach((feature) => {
        facades.set(feature.getImpl().getFeature(), feature);
      });
      const touched = new Set();
      const changed = new Set();
      let scheduled = false;
      const flush = () => {
        scheduled = false;
        touched.forEach((entity) => {
          const present = collection.contains(entity);
          if (present && !known.has(entity)) {
            known.add(entity);
            changed.delete(entity);
            add(entity);
          } else if (!present && known.has(entity)) {
            known.delete(entity);
            changed.delete(entity);
            remove(entity);
          }
        });
        touched.clear();
        changed.forEach((entity) => {
          if (known.has(entity) && collection.contains(entity)) change(entity);
        });
        changed.clear();
      };
      const note = (entity, main) => {
        const owner = getOwner(entity);
        if (main && owner === entity) touched.add(entity);
        else changed.add(owner);
      };
      const listener = (eventCollection, added, removed, modified) => {
        added.forEach((entity) => note(entity, true));
        removed.forEach((entity) => note(entity, true));
        modified.forEach((entity) => note(entity, false));
        if (!scheduled) {
          scheduled = true;
          Promise.resolve().then(flush);
        }
      };
      return collection.collectionChanged.addEventListener(listener);
    },

    serialize(native) {
      const geojson = format.writeFeatureObject(native);
      geojson.geometry = getDataGeometry(native) || geojson.geometry;
      if (geojson.geometry?.coordinates && !keepZ) {
        geojson.geometry = {
          type: geojson.geometry.type,
          coordinates: stripZ(geojson.geometry.coordinates),
        };
      }
      if (unassigned.has(native)) delete geojson.id;
      if (!geojson.properties) geojson.properties = {};
      return geojson;
    },

    restore(native, serialized) {
      const feature = facadeOf(native);
      if (serialized?.geometry) feature.setGeometry(serialized.geometry);
      feature.setAttributes({ ...(serialized?.properties || {}) });
    },

    has: (native) => entities().contains(native)
      || layer.getFeatures(true).some((f) => f.getImpl().getFeature() === native),

    findById: (key) => layer.getFeatures(true)
      .find((f) => String(f.getId()) === String(key))?.getImpl().getFeature() || null,

    getId: (native) => (unassigned.has(native) ? undefined : native.id),

    setId(native, id) {
      const target = native;
      if (id === undefined || id === null) {
        unassigned.add(target);
      } else {
        unassigned.delete(target);
        if (target.id !== id) {
          const collection = entities();
          const present = collection.contains(target);
          if (present) collection.remove(target);
          // eslint-disable-next-line no-underscore-dangle
          target._id = id;
          if (present) collection.add(target);
        }
      }
    },

    setProperties(native, properties) {
      const target = native;
      if (target.properties) {
        Object.entries(properties).forEach(([name, value]) => {
          if (target.properties.hasProperty(name)) target.properties[name].setValue(value);
          else target.properties.addProperty(name, value);
        });
      } else {
        target.properties = { ...properties };
      }
    },

    unset(native, name) {
      if (native.properties?.hasProperty(name)) native.properties.removeProperty(name);
    },

    geometryType: (native) => (getDataGeometry(native)
      || format.writeFeatureObject(native).geometry)?.type?.toLowerCase(),

    add: (native) => layer.addFeatures([facadeOf(native)]),

    remove: (native) => layer.removeFeatures([facadeOf(native)]),
  };
};

export default createDataIDEEStore;
