/**
 * @module IDEE/control/BackImgLayerControl
 */

import BackImgLayerImplControl from 'impl/backimglayercontrol';
import template from '../../templates/backimglayer';
import { getValue } from './i18n/language';
import { createRestOptions } from './backgroundoptions';
import BackgroundSelection from './backgroundselection';

const ACTIVE_CLASS = 'm-backimglayer-active';

/**
 * @classdesc
 * Background layers selector api-idee control (the plugin view). It shows the configured
 * background options and delegates the layer switching to BackgroundSelection, which only uses
 * the facade map API and therefore works with every implementation (OpenLayers, Cesium).
 * Options whose layers cannot be created in the current implementation (for example MapLibre
 * layers in Cesium) are shown disabled; if the initial option is one of them, the first available
 * option is used.
 *
 * Public state kept for compatibility: `layers` (options), `flattedLayers` (all their layers),
 * `activeLayer` (index of the last selected option) and `visible`.
 */
export default class BackImgLayerControl extends IDEE.Control {
  /**
   * @constructor
   * @extends {IDEE.Control}
   * @param {Object} options Control options.
   * @param {IDEE.Map} options.map Map.
   * @param {Boolean} options.visible Shows the selected option when the control is added.
   * @param {Array<Object>} [options.layerOpts] Options { id, title, preview, layers }.
   * @param {Number|null} options.layerId Initial option; null to use the map base layers.
   * @param {String} options.ids Option ids separated by ','.
   * @param {String} options.titles Option titles separated by ','.
   * @param {String} options.previews Option previews separated by ','.
   * @param {String} options.layers Option layers separated by ',' ('sumar' between stacked layers).
   * @param {Boolean} options.empty Adds the "none" option.
   * @param {Number} options.order Tab order.
   * @param {Number} options.columnsNumber Number of columns of the previews.
   * @api stable
   */
  constructor({
    map,
    visible,
    layerOpts,
    layerId: idLayer,
    ids,
    titles,
    previews,
    layers,
    empty,
    order,
    columnsNumber,
  }) {
    if (IDEE.utils.isUndefined(BackImgLayerImplControl)
      || (IDEE.utils.isObject(BackImgLayerImplControl)
        && IDEE.utils.isNullOrEmpty(Object.keys(BackImgLayerImplControl)))) {
      IDEE.exception(getValue('exception.impl'));
    }
    const impl = new BackImgLayerImplControl();
    super('BackImgLayer', impl);
    impl.facadeControl = this;

    this.selection_ = new BackgroundSelection(
      map,
      layerOpts || createRestOptions({
        ids, titles, previews, layers,
      }, map),
    );
    this.idLayer = idLayer === null ? 0 : idLayer;
    this.visible = visible;
    this.empty = empty;
    this.columnsNumber = columnsNumber;
    this.order = order;

    if (idLayer === null) {
      const requested = this.selection_.addRequestedOption();
      if (requested === -1) {
        this.idLayer = -1;
        this.visible = false;
      } else if (requested !== undefined) {
        this.idLayer = requested;
      }
    }
    this.syncOptions_();
    this.activeLayer = -1;
  }

  /**
   * This function returns the layers of the active option
   *
   * @public
   * @function
   * @returns {Array<IDEE.Layer>} Layers of the active option; empty if there is none
   * @api
   */
  getSelectedBaseLayers() {
    return this.selection_.getSelectedBaseLayers();
  }

  /**
   * This function creates the view
   *
   * @public
   * @function
   * @param {IDEE.Map} map to add the control
   * @api stable
   */
  createView(map) {
    this.map = map;
    return new Promise((success) => {
      const html = IDEE.template.compileSync(template, {
        vars: {
          layers: this.layers.map((option, index) => ({
            ...option,
            unsupported: !this.selection_.isSupported(index),
          })),
          columnsNumber: this.columnsNumber,
          empty: this.empty,
          translations: {
            headertitle: getValue('tooltip'),
            none: getValue('none'),
            unsupported: getValue('unsupported'),
          },
        },
      });
      this.accessibilityTab(html);
      this.html = html;
      this.listen(html);
      this.on(IDEE.evt.ADDED_TO_MAP, () => this.showInitialOption_(html));
      success(html);
    });
  }

  showInitialOption_(html) {
    const visible = this.visible;
    const initial = this.idLayer > -1 ? this.selection_.firstSupported(this.idLayer) : -1;
    this.selection_.removeLayers();
    if (initial > -1) {
      const event = { currentTarget: { parentElement: html } };
      this.showBaseLayer(event, this.layers[initial], initial);
    }
    if (visible === false) {
      this.selection_.deactivate();
      this.html.querySelector(`.${ACTIVE_CLASS}`)?.classList.remove(ACTIVE_CLASS);
      this.syncState_();
    }
    if (initial < 0) {
      this.fire('backimglayer:activeChanges', [{ activeLayerId: -1 }]);
    }
  }

  /**
   * Method fire the click event on HTMLElement of *`empty layer`*
   * @public
   * @function
   * @param {HTMLElement} html
   * @api
   */
  showEmptyLayer(html) {
    const elem = html.querySelector(`#backimglayer-previews div.${ACTIVE_CLASS}`);
    if (elem !== null) {
      elem.click();
    }
  }

  /**
   * This function shows the option bound to the button clicked; if it is already active, it is
   * hidden (and the "none" option is marked if it exists). Options that the current map
   * implementation cannot load are ignored.
   *
   * @function
   * @public
   * @api
   * @param {Event} e Event of the option element (its parent contains every option).
   * @param {Object} layersInfo Option { id, title, preview, layers }.
   * @param {Number} i Index of the option.
   */
  showBaseLayer(e, layersInfo, i) {
    if (!this.selection_.isSupported(i)) return;
    this.selection_.toggle(i);
    this.syncState_();
    this.markActiveOption_(e.currentTarget.parentElement, layersInfo);
    this.fire('backimglayer:activeChanges', [{ activeLayerId: this.activeLayer }]);
  }

  markActiveOption_(container, layersInfo) {
    container.querySelectorAll('div[id^="backimglayer-layer-"]').forEach((option) => {
      option.classList.remove(ACTIVE_CLASS);
    });
    if (this.visible) {
      container.querySelector(`#backimglayer-layer-${layersInfo.id}`).classList.add(ACTIVE_CLASS);
    } else if (this.empty) {
      container.querySelector('#backimglayer-layer-empty').classList.add(ACTIVE_CLASS);
    }
  }

  syncOptions_() {
    this.layers = this.selection_.getOptions();
    this.flattedLayers = this.selection_.getLayers();
  }

  syncState_() {
    this.activeLayer = this.selection_.getActive();
    this.visible = this.selection_.isVisible();
  }

  /**
   * This function indicates whether an option was added from the map "baseLayer" option because
   * it did not match any configured option.
   * @function
   * @public
   * @param {Number} index Index of the option.
   * @returns {Boolean} True for the option added from the map base layers.
   * @api
   */
  isRequestedOption(index) {
    return this.selection_.isRequested(index);
  }

  /**
   * This function removes the layers of every option and the map base layers.
   * @function
   * @public
   * @api
   */
  removeLayers() {
    this.selection_.removeLayers();
  }

  /**
   * This function add the events listener to each button of the html
   * @param {HTMLElement} html
   * @function
   * @public
   * @api
   */
  listen(html) {
    html.querySelectorAll('div[id^="backimglayer-layer-"]').forEach((b, i) => {
      if (b.id === 'backimglayer-layer-empty') {
        b.addEventListener('click', this.showEmptyLayer.bind(this, html));
        b.addEventListener('keydown', ({ key }) => {
          if (key === 'Enter') this.showEmptyLayer(html);
        });
      } else {
        b.addEventListener('click', (e) => this.showBaseLayer(e, this.layers[i], i));
        b.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') this.showBaseLayer(e, this.layers[i], i);
        });
      }
    });
  }

  /**
   * This function compares controls
   *
   * @public
   * @function
   * @param {IDEE.Control} control to compare
   * @api stable
   */
  equals(control) {
    return control instanceof BackImgLayerControl;
  }

  accessibilityTab(html) {
    html.querySelectorAll('[tabindex="0"]').forEach((el) => el.setAttribute('tabindex', this.order));
  }
}
