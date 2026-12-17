/**
 * @module IDEE/plugin/AIAssistant
 */
import 'assets/css/aiassistant';
// Webpack lo incrusta como data URI (asset/inline); SidePanelButton lo lee con fetch
// eslint-disable-next-line import/extensions
import ICON_SVG from 'assets/images/aiassistant.svg';
import AIAssistantControl from './aiassistantcontrol';
import { stashConversation, claimConversation } from './conversationTransfer';
import api from '../../api';
import { getValue } from './i18n/language';
import myhelp from '../../templates/myhelp';

import es from './i18n/es';
import en from './i18n/en';
import ca from './i18n/ca';

/**
 * Equivalencia de las posiciones de API-IDEE 1.x (TL, TR, BL, BR) con los
 * laterales de API-IDEE 2.0, para no romper las URL y configuraciones previas.
 */
const POSITION_LEGACY = {
  TL: 'left',
  BL: 'left',
  TR: 'right',
  BR: 'right',
};

const normalizePosition = (position) => {
  if (!position) {
    return 'right';
  }
  return POSITION_LEGACY[position] || position;
};

export default class AIAssistant extends IDEE.Plugin {
  /**
   * @classdesc
   * Plugin que añade un botón para abrir un panel lateral con un chat
   * asistido por IA.
   *
   * @constructor
   * @extends {IDEE.Plugin}
   * @param {Object} options Opciones para el plugin
   * @param {string} [options.position] Lateral del mapa: 'left' o 'right' (por defecto).
   * @param {boolean} [options.collapsed] Indica si el panel se inicia cerrado (por defecto, true).
   * @param {number} [options.order] Orden del botón dentro de su contenedor.
   * @param {string} [options.tooltip] Texto informativo del botón.
   * @param {string} [options.serviceUrl] URL base del servicio del asistente.
   * @api stable
   */
  constructor(options = {}) {
    super('aiassistant', {
      position: normalizePosition(options.position),
      tooltip: options.tooltip || getValue('tooltip'),
      order: options.order,
    });

    /**
     * Parámetros del plugin
     * @public
     * @type {object}
     */
    this.options = options;

    /**
     * Clase CSS del panel
     * @private
     * @type {string}
     */
    this.className = 'm-plugin-aiassistant';

    /**
     * Indica si el panel se inicia cerrado
     * @public
     * @type {boolean}
     */
    this.collapsed = IDEE.utils.isBoolean(options.collapsed) ? options.collapsed : true;

    /**
     * URL base del servicio del asistente
     * @private
     * @type {string}
     */
    this.serviceUrl = options.serviceUrl;

    /**
     * Metadata api.json
     * @private
     * @type {Object}
     */
    this.metadata_ = api.metadata;

    /**
     * Separador de parámetros de la API REST
     * @private
     * @type {string}
     */
    this.separatorApiJson = api.url.separator;

    // El chat necesita un panel más ancho que el predeterminado
    this.minPanelWidth = options.minPanelWidth || 360;
    this.maxPanelWidth = options.maxPanelWidth || 550;
  }

  /**
   * Devuelve el diccionario del plugin según el idioma
   *
   * @public
   * @function
   * @param {string} lang lenguaje
   * @api stable
   */
  static getJSONTranslations(lang) {
    const translations = { es, en, ca };
    if (lang in translations) {
      return translations[lang];
    }
    return IDEE.language.getTranslation(lang).aiassistant;
  }

  /**
   * Añade el plugin al mapa
   *
   * @public
   * @function
   * @param {IDEE.Map} map mapa donde se añadirá el plugin
   * @api stable
   */
  addTo(map) {
    // Si el núcleo llama dos veces a addTo, se retira lo creado antes para no duplicarlo
    if (this.map && this.control) {
      this.map.removeButton(this.button);
      this.map.removePanel(this.panel);
      this.map.removeControls(this.controls);
    }
    this.map = map;
    this.control = new AIAssistantControl({
      tooltip: this.tooltip,
      position: this.position,
      order: this.order,
      serviceUrl: this.serviceUrl,
    });
    this.controls = [this.control];

    // Conversación de la instancia anterior (cambio de implementación 2D ⇄ 3D)
    const transfer = claimConversation(this.serviceUrl);
    if (transfer) {
      this.control.restoreConversation(transfer.conversation);
    }
    const collapsed = transfer ? !transfer.panelOpen : this.collapsed;

    this.button = new IDEE.ui.buttons.SidePanelButton(this.name, {
      position: this.position,
      tooltip: this.tooltip,
      svgPath: ICON_SVG,
      order: this.order,
    });
    map.addButtons(this.button);

    this.panel = new IDEE.ui.panels.PluginSidePanel(this.name, {
      collapsed,
      position: this.position,
      minWidth: this.minPanelWidth,
      maxWidth: this.maxPanelWidth,
      className: this.className,
      tooltip: this.tooltip,
      order: this.order,
    });

    this.control.on(IDEE.evt.ADDED_TO_MAP, () => {
      this.ensureViewInPanel_();
      this.fire(IDEE.evt.ADDED_TO_MAP);
    });

    this.panel.addControls(this.controls);
    this.button.panel = this.panel;
    this.panel.button = this.button;
    map.addPanels(this.panel);
    this.ensureViewInPanel_();
    // Por si el núcleo añade el control más tarde (según el orden de eventos de Cesium)
    setTimeout(() => this.ensureViewInPanel_(), 0);
  }

  /**
   * Garantiza que la vista del control esté dentro del panel lateral. Según el orden
   * de eventos del núcleo (p. ej. Cesium tras un cambio de implementación), el control
   * puede quedarse en el contenedor de herramientas del mapa, fuera del panel.
   *
   * @private
   * @function
   */
  ensureViewInPanel_() {
    const element = this.control && this.control.getElement();
    const container = this.panel && this.panel.getControlsContainer();
    if (element && container && element.parentNode !== container) {
      container.appendChild(element);
    }
    this.removeOrphanViews_(element);
  }

  /**
   * Elimina las copias de la vista del chat que hayan quedado fuera del panel
   * (en el contenedor de herramientas del mapa) y la que se mantiene es `keep`.
   *
   * @private
   * @function
   * @param {HTMLElement} keep Vista vigente.
   */
  removeOrphanViews_(keep) {
    const frame = this.map && this.map.getFrameContainer && this.map.getFrameContainer();
    const root = frame || document;
    root.querySelectorAll('.m-aiassistant').forEach((element) => {
      if (element !== keep && element.parentNode) {
        element.parentNode.removeChild(element);
      }
    });
  }

  /**
   * Elimina el plugin
   *
   * @public
   * @function
   * @api
   */
  destroy() {
    // Si el plugin se vuelve a crear en el mismo ciclo (cambio de implementación),
    // la nueva instancia continúa la conversación; si no, se cierra la sesión.
    if (this.control) {
      const conversation = this.control.detachConversation();
      stashConversation(
        { conversation, panelOpen: !!this.panel && !this.panel.isCollapsed() },
        this.serviceUrl,
        () => AIAssistantControl.forgetSession(conversation, this.serviceUrl),
      );
    }
    if (this.map) {
      if (this.button) {
        this.map.removeButton(this.button);
      }
      if (this.panel) {
        this.map.removePanel(this.panel);
      }
      if (this.controls.length > 0) {
        this.map.removeControls(this.controls);
      }
    }
    this.map = null;
    this.control = null;
    this.controls = [];
    this.panel = null;
    this.button = null;
  }

  /**
   * Devuelve los controles del plugin
   *
   * @public
   * @function
   * @api
   */
  getControls() {
    return this.controls;
  }

  /**
   * Devuelve el panel del plugin
   *
   * @public
   * @function
   * @api
   */
  getPanel() {
    return this.panel;
  }

  /**
   * Compara si dos plugins son iguales
   *
   * @public
   * @function
   * @param {IDEE.Plugin} plugin plugin para comparar
   * @api
   */
  equals(plugin) {
    return plugin instanceof AIAssistant;
  }

  /**
   * Obtiene API-REST
   *
   * @function
   * @public
   * @api
   */
  getAPIRest() {
    const sep = this.separatorApiJson;
    const serviceUrl = this.serviceUrl ? `${sep}${this.serviceUrl}` : '';
    return `${this.name}=${this.position}${sep}${this.collapsed}${sep}${this.order}${sep}${this.tooltip}${serviceUrl}`;
  }

  /**
   * Obtiene API-REST Base64
   *
   * @function
   * @public
   * @api
   */
  getAPIRestBase64() {
    return `${this.name}=base64=${IDEE.utils.encodeBase64(this.options)}`;
  }

  /**
   * Metadata
   *
   * @public
   * @function
   * @api stable
   */
  getMetadata() {
    return this.metadata_;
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
            translations: {
              help1: getValue('textHelp.help1'),
              help2: getValue('textHelp.help2'),
            },
          },
        });
        success(html);
      }),
    };
  }
}
