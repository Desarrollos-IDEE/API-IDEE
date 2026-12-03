/**
 * Almacén de objetos de una sesión de edición de DataIDEE en OpenLayers: la fuente
 * vectorial de la capa y su formato GeoJSON. Es el adaptador que usa
 * DataIDEEEditingSession (impl/common) para trabajar con los objetos nativos.
 *
 * @param {Object} options Opciones.
 * @param {ol.source.Vector} options.source Fuente de la capa.
 * @param {IDEE.format.GeoJSON} options.format Formato GeoJSON.
 * @param {ol.proj.Projection} options.projection Proyección de la vista.
 * @returns {Object} Almacén.
 */
const createDataIDEEStore = ({ source, format, projection }) => ({
  listen({
    add, change, remove, clear,
  }) {
    const onAdd = (event) => add(event.feature);
    const onChange = (event) => change(event.feature);
    const onRemove = (event) => remove(event.feature);
    const onClear = (event) => clear(event.features);
    source.on('addfeature', onAdd);
    source.on('changefeature', onChange);
    source.on('removefeature', onRemove);
    source.on('clear', onClear);
    return () => {
      source.un('addfeature', onAdd);
      source.un('changefeature', onChange);
      source.un('removefeature', onRemove);
      source.un('clear', onClear);
    };
  },

  serialize(native) {
    return format.getImpl().writeFeatureObject(native, {
      featureProjection: projection, defaultDataProjection: 'EPSG:4326',
    });
  },

  restore(native, serialized) {
    const restored = format.getImpl().readFeature(JSON.stringify(serialized), {
      featureProjection: projection, dataProjection: 'EPSG:4326',
    });
    const original = restored?.getImpl?.().getFeature?.() || restored;
    if (original) {
      Object.keys(native.getProperties()).forEach((name) => {
        if (name !== native.getGeometryName()
          && !Object.hasOwn(original.getProperties(), name)) native.unset(name);
      });
      const properties = original.getProperties();
      delete properties[original.getGeometryName()];
      native.setProperties(properties);
      native.setGeometry(original.getGeometry());
    }
  },

  has: (native) => source.hasFeature(native),
  findById: (key) => source.getFeatureById(key),
  getId: (native) => native.getId(),
  setId: (native, id) => native.setId(id),
  setProperties: (native, properties) => native.setProperties(properties),
  unset: (native, name) => native.unset(name),
  geometryType: (native) => native.getGeometry()?.getType()?.toLowerCase(),
  add: (native) => source.addFeature(native),
  remove: (native) => source.removeFeature(native),
});

export default createDataIDEEStore;
