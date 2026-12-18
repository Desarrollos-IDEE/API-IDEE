const OPTION_SEPARATOR = ',';
const LAYER_SEPARATOR = 'sumar';
const FIELD_SEPARATOR = '*';
const QUICK_LAYER = /QUICK.*/;
const QUICK_PREFIX = 'QUICK*';
const TYPED_SPEC = /^(\w+)\*.+$/;
const WMTS_TYPE = 'WMTS';
const POSITIONAL_FIELDS = [
  'type', 'url', 'name', 'matrixSet', 'legend', 'transparent', 'format', 'displayInLayerSwitcher',
  'queryable',
];

const text = (value) => `${value}`;

const isWMTS = (type) => text(type).toUpperCase() === WMTS_TYPE;

export const parseRestOptions = ({
  ids, titles, previews, layers,
}) => {
  const idList = ids.split(OPTION_SEPARATOR);
  const titleList = titles.split(OPTION_SEPARATOR);
  const previewList = previews.split(OPTION_SEPARATOR);
  return layers.split(OPTION_SEPARATOR).map((specs, index) => ({
    id: idList[index],
    title: titleList[index],
    preview: previewList[index],
    layerSpecs: specs.split(LAYER_SEPARATOR),
  }));
};

const readSafely = (read) => {
  try {
    return read();
  } catch (error) {
    return undefined;
  }
};

const layerField = (layer, field) => (field === 'queryable'
  ? readSafely(() => layer.isExtractable())
  : layer[field]);

const positionalFields = (options, field) => {
  const visible = options.visibility === undefined ? true : options.visibility;
  return [...POSITIONAL_FIELDS.map(field), visible];
};

const legacyLayerToRest = (layer) => {
  const options = layer.options || {};
  const fields = Object.keys(options).length > 0
    ? positionalFields(options, (field) => options[field])
    : [
      layer.type, layer.name, layer.url, layer.isVisible(), layer.transparent,
      layer.tileGridMaxZoom,
    ];
  return fields.map(text).join(FIELD_SEPARATOR);
};

const wmtsLayerToRest = (layer) => {
  const options = layer.options || {};
  if (Object.keys(options).length === 0) return legacyLayerToRest(layer);
  const field = (name) => (options[name] !== undefined ? options[name] : layerField(layer, name));
  const fields = positionalFields(options, field);
  if (field('useCapabilities') === false) fields.push(false);
  return fields.map(text).join(FIELD_SEPARATOR);
};

const standardLayerToRest = (layer) => {
  const rest = readSafely(() => layer.getRestLayer());
  return typeof rest === 'string' && rest.length > 0 ? rest : legacyLayerToRest(layer);
};

const layerToRest = (layer) => {
  if (layer === null || layer === undefined) return '';
  if (typeof layer === 'string') return layer;
  const options = layer.options || {};
  const type = options.type !== undefined ? options.type : layer.type;
  return isWMTS(type) ? wmtsLayerToRest(layer) : standardLayerToRest(layer);
};

export const isAvailableLayer = (layer) => !IDEE.utils.isNullOrEmpty(layer)
  && IDEE.control.ImplementationSwitcher?.isUnavailableLayer?.(layer) !== true;

export const withAvailableLayers = (options) => options.map((option) => ({
  ...option,
  layers: option.layers.map((layer) => (isAvailableLayer(layer) ? layer : null)),
}));

export const toRestOptions = (options) => ({
  ids: options.map(({ id }) => text(id)).join(OPTION_SEPARATOR),
  titles: options.map(({ title }) => text(title)).join(OPTION_SEPARATOR),
  previews: options.map(({ preview }) => text(preview)).join(OPTION_SEPARATOR),
  layers: options
    .map(({ layers }) => layers.map(layerToRest).join(LAYER_SEPARATOR))
    .join(OPTION_SEPARATOR),
});

const otherLayerType = (spec) => {
  const [, prefix] = spec.match(TYPED_SPEC) || [];
  if (prefix === undefined || isWMTS(prefix)) return undefined;
  return Object.values(IDEE.layer.type)
    .find((type) => text(type).toUpperCase() === prefix.toUpperCase());
};

const createTypedLayer = (spec, map) => {
  const layer = readSafely(() => map.getLayerByString(spec));
  return layer instanceof IDEE.Layer ? layer : new IDEE.layer.WMTS(spec);
};

export const createOptionLayer = (spec, map) => {
  const quickLayer = QUICK_LAYER.test(spec)
    ? IDEE.getQuickLayers(spec.replace(QUICK_PREFIX, ''))
    : null;
  if (IDEE.utils.isNullOrEmpty(quickLayer)) {
    return otherLayerType(spec) === undefined
      ? new IDEE.layer.WMTS(spec)
      : createTypedLayer(spec, map);
  }
  return typeof quickLayer === 'string' ? new IDEE.layer.WMTS(quickLayer) : quickLayer;
};

const createLayerOrNull = (spec, map) => {
  try {
    return createOptionLayer(spec, map);
  } catch (error) {
    // eslint-disable-next-line no-console
    console.warn(error);
    return null;
  }
};

export const createRestOptions = (parameters, map) => parseRestOptions(parameters)
  .map(({ layerSpecs, ...option }) => ({
    ...option,
    layers: layerSpecs.map((spec) => createLayerOrNull(spec, map)),
  }));
