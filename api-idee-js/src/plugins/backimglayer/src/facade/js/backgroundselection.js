import { isAvailableLayer } from './backgroundoptions';

const FIRST_LAYER_ZINDEX = 0;
const STACKED_LAYERS_ZINDEX_OFFSET = 16;

const isLayer = (layer) => layer instanceof IDEE.Layer;

const restKey = (layers) => IDEE.utils.getRestLayerResourceKey(layers
  .map((layer) => (isLayer(layer) ? layer.getRestLayer() : layer)));

const stackBelowUserLayers = (layers) => layers.forEach((layer, index) => {
  if (isLayer(layer)) {
    layer.setZIndex(index === 0 ? FIRST_LAYER_ZINDEX : index + STACKED_LAYERS_ZINDEX_OFFSET);
  }
});

const removeFromMap = (map, layers) => {
  try {
    map.removeLayers(layers);
  } catch (error) {
    // Capas que ya no están en el mapa
  }
};

export default class BackgroundSelection {
  constructor(map, options) {
    this.map_ = map;
    this.options_ = options;
    this.active_ = -1;
    this.visible_ = false;
    this.requested_ = -1;
  }

  getOptions() {
    return this.options_;
  }

  getLayers() {
    return this.options_
      .reduce((layers, option) => layers.concat(option.layers), [])
      .filter(isAvailableLayer);
  }

  isSupported(index) {
    const option = this.options_[index];
    return option !== undefined && option.layers.every(isAvailableLayer);
  }

  firstSupported(index) {
    if (this.isSupported(index)) return index;
    return this.options_.findIndex((option, optionIndex) => this.isSupported(optionIndex));
  }

  getActive() {
    return this.active_;
  }

  isVisible() {
    return this.visible_;
  }

  isActive(index) {
    return this.visible_ && this.active_ === index;
  }

  getSelectedBaseLayers() {
    return this.visible_ && this.active_ > -1 ? this.options_[this.active_].layers : [];
  }

  addRequestedOption() {
    const requested = this.map_.getRequestedBaseLayers();
    if (IDEE.utils.isNull(requested)) return undefined;
    if (requested.length === 0) return -1;
    const key = restKey(requested);
    const index = this.options_.findIndex(({ layers }, optionIndex) => layers.length > 0
      && this.isSupported(optionIndex) && restKey(layers) === key);
    if (index > -1) return index;
    this.options_.push({
      id: 'baselayer',
      title: requested.map((layer) => layer.legend || layer.name).join(' + '),
      preview: '',
      layers: requested,
    });
    this.requested_ = this.options_.length - 1;
    return this.requested_;
  }

  isRequested(index) {
    return index === this.requested_;
  }

  toggle(index) {
    if (!this.isSupported(index)) return;
    if (this.isActive(index)) {
      this.deactivate();
    } else {
      this.activate(index);
    }
  }

  activate(index) {
    const { layers } = this.options_[index];
    this.removeLayers();
    stackBelowUserLayers(layers);
    this.map_.addLayers(layers);
    this.active_ = index;
    this.visible_ = true;
  }

  deactivate() {
    this.removeLayers();
    this.visible_ = false;
  }

  removeLayers() {
    removeFromMap(this.map_, this.getLayers());
    removeFromMap(this.map_, this.map_.getBaseLayers());
  }
}
