/**
 * @module IDEE/plugin/BidirectionalLink
 */
import 'assets/css/bidirectionallink';
import BidirectionalLinkControl from './bidirectionallinkcontrol';
import api from '../../api';
import { getValue } from './i18n/language';
import myhelp from '../../templates/myhelp';

import es from './i18n/es';
import en from './i18n/en';

/**
 * Icono del botón del panel.
 * @const
 * @type {String}
 */
const SVG_PATH = 'https://componentes.idee.es/estaticos/Simbologia/svg/icons_cota/icn_link.svg';

/**
 * @classdesc
 * Muestra en un panel lateral la normativa HTML de los GeoPackages que publican tablas
 * de visor (visor_Layers, visor_Normative y visor_Vinculaciones) y vincula en ambos
 * sentidos sus artículos con las geometrías del mapa. Los GeoPackages sin estas tablas
 * no se ven afectados.
 *
 * @api
 * @extends {IDEE.Plugin}
 */
export default class BidirectionalLink extends IDEE.Plugin {
  /**
   * @constructor
   * @param {Object} [options] Opciones del plugin.
   * @param {String} [options.position] Posición del panel: 'left' o 'right' (por
   * defecto).
   * @param {Boolean} [options.collapsed] Indica si el panel empieza cerrado (por
   * defecto, true). Se abre al cargar un paquete con normativa.
   * @param {Boolean} [options.collapsible] Indica si el panel se puede cerrar.
   * @param {String} [options.tooltip] Texto del botón.
   * @param {Number} [options.order] Orden del botón entre los del mapa.
   * @api
   */
  constructor(options = {}) {
    super('bidirectionallink', {
      position: options.position || 'right',
      tooltip: options.tooltip || getValue('tooltip'),
      order: options.order,
      collapsible: !(options.collapsible === false || options.collapsible === 'false'),
    });

    /**
     * Parámetros del plugin.
     * @public
     * @type {Object}
     */
    this.options = options;

    /**
     * Anchura mínima del panel: la normativa contiene tablas y texto largo.
     * @public
     * @type {Number}
     */
    this.minPanelWidth = 360;

    /**
     * Anchura máxima del panel al redimensionarlo.
     * @public
     * @type {Number}
     */
    this.maxPanelWidth = 608;

    /**
     * Indica si el panel empieza cerrado.
     * @private
     * @type {Boolean}
     */
    this.collapsed_ = !(options.collapsed === false || options.collapsed === 'false');

    /**
     * Metadatos de api.json.
     * @private
     * @type {Object}
     */
    this.metadata_ = api.metadata;

    /**
     * Control del plugin.
     * @private
     * @type {BidirectionalLinkControl|null}
     */
    this.control_ = null;
  }

  /**
   * Traducciones del plugin.
   *
   * @public
   * @function
   * @param {String} lang Idioma.
   * @returns {Object} Traducciones.
   * @api
   */
  static getJSONTranslations(lang) {
    let translations;
    if (lang === 'en' || lang === 'es') {
      translations = lang === 'en' ? en : es;
    } else {
      translations = IDEE.language.getTranslation(lang).bidirectionallink;
    }
    return translations;
  }

  /**
   * Añade el plugin al mapa: botón, panel y control.
   *
   * @public
   * @function
   * @param {IDEE.Map} map Mapa.
   * @api
   */
  addTo(map) {
    this.map = map;
    this.button = new IDEE.ui.buttons.SidePanelButton(this.name, {
      position: this.position,
      tooltip: this.tooltip,
      svgPath: SVG_PATH,
      order: this.order,
    });
    map.addButtons(this.button);

    this.panel = new IDEE.ui.panels.PluginSidePanel(this.name, {
      collapsed: this.collapsed_,
      collapsible: this.collapsible,
      position: this.position,
      minWidth: this.minPanelWidth,
      maxWidth: this.maxPanelWidth,
      className: 'm-plugin-bidirectionallink',
      tooltip: this.tooltip,
      order: this.order,
    });

    this.control_ = new BidirectionalLinkControl({
      onPackageDetected: () => this.openPanel_(),
      onSessionEnded: () => this.closePanel_(),
    });
    this.controls.push(this.control_);
    this.control_.on(IDEE.evt.ADDED_TO_MAP, () => this.fire(IDEE.evt.ADDED_TO_MAP));
    this.panel.addControls(this.controls);

    this.button.panel = this.panel;
    this.panel.button = this.button;
    map.addPanels(this.panel);
  }

  /**
   * Abre el panel si está cerrado.
   * @private
   */
  openPanel_() {
    if (this.button && !this.button.pressed) {
      this.button.activate();
    }
  }

  /**
   * Cierra el panel si está abierto.
   * @private
   */
  closePanel_() {
    if (this.button && this.button.pressed) {
      this.button.deactivate();
    }
  }

  /**
   * Control del plugin, con la sesión del paquete activo (getSession).
   *
   * @public
   * @function
   * @returns {BidirectionalLinkControl|null} Control.
   * @api
   */
  getControl() {
    return this.control_;
  }

  /**
   * Quita el plugin: termina la sesión, quita el resaltado, el botón y el panel.
   *
   * @public
   * @function
   * @api
   */
  destroy() {
    if (this.control_) {
      this.control_.destroy();
    }
    this.control_ = null;
    this.map.removeButton(this.button);
    this.map.removePanel(this.panel);
  }

  /**
   * Indica si el plugin recibido es una instancia de BidirectionalLink.
   *
   * @public
   * @function
   * @param {Object} plugin Plugin.
   * @returns {Boolean} Verdadero si lo es.
   * @api
   */
  equals(plugin) {
    return plugin instanceof BidirectionalLink;
  }

  /**
   * Metadatos del plugin.
   *
   * @public
   * @function
   * @returns {Object} Metadatos.
   * @api
   */
  getMetadata() {
    return this.metadata_;
  }

  /**
   * Cadena API-REST del plugin.
   *
   * @public
   * @function
   * @returns {String} Cadena.
   * @api
   */
  getAPIRest() {
    return `${this.name}=${IDEE.utils.serializeUrlParams(this.options)}`;
  }

  /**
   * Cadena API-REST del plugin en base64.
   *
   * @public
   * @function
   * @returns {String} Cadena.
   * @api
   */
  getAPIRestBase64() {
    return `${this.name}=base64=${IDEE.utils.encodeBase64(this.options)}`;
  }

  /**
   * Ayuda del plugin.
   *
   * @public
   * @function
   * @returns {Object} Título y contenido.
   * @api
   */
  getHelp() {
    return {
      title: this.name,
      content: new Promise((success) => {
        const html = IDEE.template.compileSync(myhelp, {
          vars: {
            translations: {
              help1: getValue('textHelp.help1'),
              help2: getValue('textHelp.help2'),
              help3: getValue('textHelp.help3'),
              help4: getValue('textHelp.help4'),
              help5: getValue('textHelp.help5'),
              help6: getValue('textHelp.help6'),
            },
          },
        });
        success(html);
      }),
    };
  }
}
