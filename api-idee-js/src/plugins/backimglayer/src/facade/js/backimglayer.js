/**
 * @module IDEE/plugin/BackImgLayer
 */

import '../assets/css/backimglayer';
import api from '../../api';
import myhelp from '../../templates/myhelp';
import BackImgLayerControl from './backimglayercontrol';
import { toRestOptions, withAvailableLayers } from './backgroundoptions';
import { getValue } from './i18n/language';

import es from './i18n/es';
import en from './i18n/en';

export default class BackImgLayer extends IDEE.Plugin {
  /**
   * @classdesc
   * Main facade plugin object. This class creates a plugin
   * object which has an implementation Object
   *
   * @constructor
   * @extends {IDEE.Plugin}
   * @param {Object} impl implementation object
   * @api stable
   */
  constructor(options = {}) {
    super('backimglayer', {
      position: options.position || 'right',
      tooltip: options.tooltip || getValue('tooltip'),
      order: options.order,
    });

    /**
     * Plugin parameters
     * @public
     * @type {object}
     */
    this.options = options;

    /**
     * Position of current background layer on layers array.
     * @private
     * @type {Number}
     */
    this.layerId = options.layerId || 0;

    /**
     * Visibility of current background layer.
     * @private
     * @type {Boolean}
     */
    this.layerVisibility = !!(options.layerVisibility);

    /**
     * Layers to use as background. Each one has id, title, preview and layers attributes.
     * @private
     * @type {Object}
     */
    this.layerOpts = options.layerOpts;

    /**
     * Layers id's separated by ','.
     * @public
     * @type {String}
     */
    this.ids = options.ids || 'wmts';

    /**
     * Layers titles separated by ','.
     * @public
     * @type {String}
     */
    this.titles = options.titles || 'IGNBaseTodo';

    /**
     * Layers preview urls separated by ','.
     * @public
     * @type {String}
     */
    this.previews = options.previews || 'https://componentes.idee.es/api-idee/plugins/backimglayer/images/svqmapa.png';

    /**
     * Layers separated by ','.
     * Each base layer can contain more than one layer separated by 'sumar' (before: '+').
     * Each of these layers has different parameters separated by 'asterisco'(NOT * ).
     * @public
     * @type {String}
     */
    this.layers = options.layers || 'QUICK*BASE_MapaBase_IGNBaseTodo_WMTS';

    /**
     * @private
     * @type {string}
     *
     * Indicates if the plugin is collapsed on entry (true/false).
     */
    this.collapsed = options.collapsed !== undefined ? options.collapsed : true;

    /**
     * @private
     * @type {string}
     *
     * Empty Layer
     */
    this.empty = options.empty !== undefined ? options.empty : false;

    /**
     * @private
     * @type {string}
    *
    * Number of columns that parameterize the table of services shown.
    */
    this.columnsNumber = 1;

    const columnsNumber = options.columnsNumber;
    if (columnsNumber !== '' && columnsNumber !== null) {
      const numbCols = Number(columnsNumber);
      if (!Number.isNaN(numbCols) && columnsNumber > 0) this.columnsNumber = numbCols;
    }

    /**
     * Metadata from api.json
     * @private
     * @type {Object}
     */
    this.metadata_ = api.metadata;

    this.visible = options.visible !== undefined ? options.visible : true;
  }

  /**
   * Return plugin language
   *
   * @public
   * @function
   * @param {string} lang type language
   * @api stable
   */
  static getJSONTranslations(lang) {
    if (lang === 'en' || lang === 'es') {
      return (lang === 'en') ? en : es;
    }
    return IDEE.language.getTranslation(lang).backimglayer;
  }

  /**
   * This function adds this plugin into the map
   *
   * @public
   * @function
   * @param {IDEE.Map} map the map to add the plugin
   * @api stable
   */
  addTo(map) {
    this.map = map;

    this.button = new IDEE.ui.buttons.SidePanelButton(this.name, {
      position: this.position,
      tooltip: this.tooltip,
      svgPath: 'https://componentes.idee.es/estaticos/Simbologia/svg/icons_cota/icn_fondo.svg',
      order: this.order,
    });
    map.addButtons(this.button);

    this.panel = new IDEE.ui.panels.PluginSidePanel(this.name, {
      tooltip: this.tooltip,
      position: this.position,
      minWidth: this.minPanelWidth,
      maxWidth: this.maxPanelWidth,
      className: 'm-plugin-backimglayer',
      collapsed: this.collapsed,
      collapsedButtonClass: 'backimglyr-simbolo-cuadros',
      order: this.order,
    });

    this.controls.push(new BackImgLayerControl({
      map,
      visible: this.visible,
      layerOpts: this.layerOpts,
      layerId: this.options.layerId === undefined ? null : this.layerId,
      layerVisibility: this.layerVisibility,
      ids: this.ids,
      titles: this.titles,
      previews: this.previews,
      layers: this.layers,
      empty: this.empty,
      columnsNumber: this.columnsNumber,
      order: this.order,
    }));
    this.controls[0].on('backimglayer:activeChanges', (data) => {
      this.layerId = data.activeLayerId;
    });
    this.panel.addControls(this.controls);

    this.button.panel = this.panel;
    this.panel.button = this.button;

    map.addPanels(this.panel);
  }

  /**
   * Gets the API REST Parameters of the plugin, with the option currently selected as layerId.
   *
   * @function
   * @public
   * @api
   */
  getAPIRest() {
    const { layerOpts, ...options } = this.options;
    const layerId = this.getSelectedLayerId_();
    if (layerId !== undefined) options.layerId = layerId;
    if (layerOpts !== undefined) {
      Object.assign(options, toRestOptions(withAvailableLayers(layerOpts)));
    }
    return `${this.name}=${IDEE.utils.serializeUrlParams(options)}`;
  }

  /**
   * Gets the options used to create the plugin again when the map implementation changes
   * (IDEE.control.ImplementationSwitcher): the user options with the selected option and its
   * visibility. this.options is not modified.
   *
   * @function
   * @public
   * @returns {Object} Plugin options.
   * @api
   */
  getImplementationOptions() {
    const options = { ...this.options };
    const control = this.controls[0];
    if (control !== undefined) options.visible = control.visible;
    const layerId = this.getSelectedLayerId_();
    if (layerId !== undefined) options.layerId = layerId;
    return options;
  }

  /**
   * Gets the map layers that the plugin creates again itself when the map implementation
   * changes (IDEE.control.ImplementationSwitcher): the layers of every background option.
   *
   * @function
   * @public
   * @returns {Array<IDEE.Layer>} Layers of the options.
   * @api
   */
  getImplementationLayers() {
    const control = this.controls[0];
    return control === undefined ? [] : control.flattedLayers;
  }

  getSelectedLayerId_() {
    const control = this.controls[0];
    if (control === undefined || control.activeLayer < 0) return undefined;
    if (this.layerOpts === undefined && control.isRequestedOption(control.activeLayer)) {
      return undefined;
    }
    return control.activeLayer;
  }

  /**
   * Gets the API REST Parameters in base64 of the plugin
   *
   * @function
   * @public
   * @api
   */
  getAPIRestBase64() {
    return `${this.name}=base64=${IDEE.utils.encodeBase64(this.options)}`;
  }

  /**
   * Turns layerOpts parameter into piece of REST url.
   * @public
   * @function
   * @deprecated Use getAPIRest(), which already includes the REST parameters of layerOpts.
   * @api
   */
  turnLayerOptsIntoUrl() {
    const {
      ids, titles, previews, layers,
    } = toRestOptions(withAvailableLayers(this.layerOpts));
    return `${ids}*!${titles}*!${previews}*!${layers}`;
  }

  /**
   * This function destroys this plugin
   *
   * @public
   * @function
   * @api stable
   */
  destroy() {
    this.map.removeButton(this.button);
    this.map.removePanel(this.panel);
  }

  /**
   * This function compare if pluging recieved by param is instance of IDEE.plugin.BackImgLayer
   *
   * @public
   * @function
   * @param {IDEE.plugin} plugin to comapre
   * @api stable
   */
  equals(plugin) {
    return plugin instanceof BackImgLayer;
  }

  /**
   * This function gets metadata plugin
   *
   * @public
   * @function
   * @api stable
   */
  getMetadata() {
    return this.metadata_;
  }

  changeStyleResponsive(change) {
    // eslint-disable-next-line no-unused-expressions
    (change)
      ? document.querySelectorAll('.m-panel.m-plugin-backimglayer').forEach((e) => e.classList.add('changeStyleResponsive'))
      : document.querySelectorAll('.m-panel.m-plugin-backimglayer').forEach((e) => e.classList.remove('changeStyleResponsive'));
  }

  /**
   * Obtiene la ayuda del plugin
   *
   * @function
   * @public
   * @api
   */
  getHelp() {
    return {
      title: this.name,
      content: new Promise((success) => {
        const html = IDEE.template.compileSync(myhelp, {
          vars: {
            urlImages: `${IDEE.config.API_IDEE_URL}plugins/backimglayer/images/`,
            translations: {
              help1: getValue('textHelp.help1'),
              help2: getValue('textHelp.help2'),
              help3: getValue('textHelp.help3'),
              help4: getValue('textHelp.help4'),
              help5: getValue('textHelp.help5'),
              help6: getValue('textHelp.help6'),
              help7: getValue('textHelp.help7'),
              help8: getValue('textHelp.help8'),
              help9: getValue('textHelp.help9'),
              help10: getValue('textHelp.help10'),
              help11: getValue('textHelp.help11'),
              help12: getValue('textHelp.help12'),
            },
          },
        });
        success(html);
      }),
    };
  }
}
