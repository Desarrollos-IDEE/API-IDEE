/**
 * @module IDEE/control/WindowSyncControl
 */
import template from 'templates/windowsync';
import WindowSyncImplControl from 'impl/windowsynccontrol';
import { getValue } from './i18n/language';
import { getBaseLayers, getLayers } from './utils';
import { handlerErrorPluginWindowSync, handlerErrorURLWindowSync } from './errorhandling';

/**
 * Script del núcleo.
 * @const
 * @type {RegExp}
 */
const CORE_SCRIPT_REGEXP = /(^|\/)apiidee[^/]*\.min\.js([?#]|$)/;

/**
 * Script de configuración.
 * @const
 * @type {RegExp}
 */
const CONFIGURATION_SCRIPT_REGEXP = /(^|\/)configuration[^/]*\.js([?#]|$)/;

export default class WindowSyncControl extends IDEE.Control {
  /**
     * @classdesc
     * Main constructor of the class. Creates a PluginControl
     * control
     *
     * @constructor
     * @extends {IDEE.Control}
     * @api stable
     */
  constructor({ controls, plugins = [] }, controlsLayers, map) {
    // 1. checks if the implementation can create PluginControl
    if (IDEE.utils.isUndefined(WindowSyncImplControl)
      || (IDEE.utils.isObject(WindowSyncImplControl)
      && IDEE.utils.isNullOrEmpty(Object.keys(WindowSyncImplControl)))) {
      IDEE.exception(getValue('exception'));
    }

    // 2. implementation of this control
    const impl = new WindowSyncImplControl();
    super('WindowSync', impl);
    this.implControl_ = impl;

    /**
      * Name plugin
      * @private
      * @type {String}
      */
    this.name_ = 'WindowSyncControl';

    /**
      * Facade of the map
      * @private
      * @type {IDEE.Map}
      */
    this.map_ = map;

    this.plugins = plugins;

    this.controls = controls;

    this.mapsWindows_ = [
      {
        id: 'base',
        map,
      },
    ];
    // ? Referencia de los mapas que se van cargando
    this.implControl_.maps = this.mapsWindows_;

    this.layers = controlsLayers;

    this.implementation_ = map.getImplementation();

    this.pluginScript = this.getScriptAndLink('script');
    this.linksStyle = this.getScriptAndLink('link');

    this.activate = this.activate.bind(this);
    this.closeWindows = this.closeWindows.bind(this);
  }

  /**
     * This function creates the view
     *
     * @public
     * @function
     * @param {IDEE.Map} map to add the control
     * @api stable
     */
  active(html) {
    const templateResult = new Promise((success, fail) => {
      const options = {
        jsonp: true,
        vars: {
          translations: {
            closeAll: getValue('closeAll'),
            openWindow: getValue('openWindow'),
          },
        },
      };

      this.template = IDEE.template.compileSync(template, options);

      success(this.template);
    });

    templateResult
      .then((t) => {
        html.querySelector('#m-comparators-contents').appendChild(t);

        const btnOpenWindow = t.querySelector('#new_windowsync');
        const btnCloseWindow = t.querySelector('#deleteAll_windowsync');
        if (btnOpenWindow) {
          btnOpenWindow.addEventListener('click', this.activate);
        }

        if (btnCloseWindow) {
          btnCloseWindow.addEventListener('click', this.closeWindows);
        }
      });

    this.map_.addLayers(this.layers);
    this.map_.getLayers().forEach((l) => !l.isBase && l.setVisible(false));
  }

  /**
     * Abre una ventana nueva con un mapa sincronizado.
     *
     * @public
     * @function
     * @api stable
     */
  activate() {
    const newWindow = window.open('', '_blank', 'width=800,height=800');
    this.generateNewMap(newWindow);

    const intervalID = setInterval(() => {
      if (newWindow.NEW_API_MAP !== undefined) {
        this.addEventMap(newWindow);
        clearInterval(intervalID);
      }
    }, 500);
  }

  addEventMap(nWindow) {
    const newWindow = nWindow;
    const randomNumber = Math.floor(Math.random() * 9000) + 1000;

    const id = `map_${randomNumber}`;
    newWindow.ID_MAP = id;

    this.mapsWindows_.push({
      id,
      map: newWindow.NEW_API_MAP,
      window: newWindow,
    });

    this.handerCloseWindow(newWindow, id);

    newWindow.NEW_API_MAP.on(IDEE.evt.COMPLETED, () => {
      this.implControl_.removeEventListeners(this.mapsWindows_);
      this.implControl_.syncView(this.map_, newWindow.NEW_API_MAP);
      this.implControl_.handleMoveMap(this.mapsWindows_);
    });
  }

  handerCloseWindow(newWindow, id) {
    const timer = setInterval(() => {
      if (newWindow.closed) {
        clearInterval(timer);
        const index = this.mapsWindows_.findIndex((obj) => obj.id === id);
        if (index !== -1) {
          this.implControl_.removeEventListeners(this.mapsWindows_);
          this.mapsWindows_.splice(index, 1);
          this.implControl_.handleMoveMap(this.mapsWindows_);
        }
      }
    }, 1000);
  }

  generateNewMap(newWindow) {
    const centerMap = this.map_.getCenter();
    const center = JSON.stringify([centerMap.x, centerMap.y]);
    const projection = `${this.map_.getProjection().code}*${this.map_.getProjection().units}`;
    const zoom = this.map_.getZoom();
    const bgColorContainer = this.map_.getBGColorContainer();
    const controls = JSON.stringify(this.controls);
    const plugins = this.generatePlugins() || '';
    const layers = JSON.stringify([...this.layers, ...getLayers(this.map_)]);
    const baseLayers = JSON.stringify(getBaseLayers(this.map_));
    const ticket = IDEE.config.TICKET;

    const contenidoHTML = `
       <!DOCTYPE html>
       <html>
       <head>
          <meta charset="UTF-8">
          <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=0">
          <meta http-equiv="X-UA-Compatible" content="IE=edge" />
          <meta name="api-idee" content="yes">

           <title>${getValue('newWindowTitle')}</title>
           ${this.linksStyle.join(' ')}
           <style rel="stylesheet">
           html,
           body {
               margin: 0;
               padding: 0;
               height: 100%;
               overflow: hidden;
           }
       </style>
       </head>
       <body>
           <div id="map"></div>
           ${this.pluginScript.join(' ')}
           <script>
           const newMap = IDEE.map({
             container: 'map',
             bgColorContainer: '${bgColorContainer}',
             center: ${center},
             zoom: ${zoom},
             layers: ${baseLayers},
             projection: '${projection}',
             ${controls ? `controls:${controls},` : ''}
             ${ticket ? `ticket: '${ticket}'` : ''}
           });
           ${plugins}
           newMap.addLayers(${layers})
           window.NEW_API_MAP = newMap;
           </script>
       </body>
       </html>
       `;
    // Escribir el contenido en la nueva ventana
    newWindow.document.write(contenidoHTML);
    newWindow.document.close();
  }

  /**
   * Devuelve los elementos link o script del html necesarios para cargar el
   * mapa, plugins, ...
   * @param {String} type script o link como valores posibles
   * @returns
   */
  getScriptAndLink(type) {
    const attr = type === 'link' ? 'href' : 'src';
    let elements = [...document.querySelectorAll(`${type}[${attr}*="${IDEE.config.API_IDEE_URL}"]`)]
      .filter((element) => this.isCurrentImplementationResource_(element.getAttribute(attr)));
    if (elements.length === 0) {
      elements = this.getAPIRestScriptAndLink(type, attr);
    }
    if (type === 'script') {
      elements = this.sortScripts_(elements);
    }
    return elements.map((l) => l.outerHTML);
  }

  /**
   * Ordena los scripts de la ventana nueva.
   * El ImplementationSwitcher añade el núcleo al final del documento y con URL absoluta.
   * Sin él no se definen IDEE.config.terrain ni IDEE.config.CESIUM_URL.
   *
   * @private
   * @function
   * @param {Array<HTMLScriptElement>} elements Scripts de la ventana nueva.
   * @returns {Array<HTMLScriptElement>} Scripts ordenados y sin repetir.
   */
  sortScripts_(elements) {
    const isCore = (element) => CORE_SCRIPT_REGEXP.test(element.getAttribute('src') || '');
    const configuration = [...document.querySelectorAll('script[src]')]
      .find((element) => CONFIGURATION_SCRIPT_REGEXP.test(element.getAttribute('src')));
    const others = elements.filter((element) => !isCore(element) && element !== configuration);
    return [...elements.filter(isCore), configuration, ...others].filter(Boolean);
  }

  /**
   * Indica si un recurso es de la implementación actual o no depende de la implementación.
   *
   * @private
   * @function
   * @param {String} url URL del recurso.
   * @returns {Boolean} Verdadero si se debe cargar en la ventana nueva.
   */
  isCurrentImplementationResource_(url) {
    const match = /\.(ol|cesium)\.min\./.exec(url || '');
    return match === null || match[1] === this.implementation_;
  }

  getAPIRestScriptAndLink(type, attr) {
    return [...document.querySelectorAll(`${type}[${attr}*=".${this.implementation_}.min"]`)];
  }

  pluginScriptAndLinkAPI(style, script, name) {
    const link = `<link type="text/css" rel="stylesheet" href="plugins/${name}/${name}.${this.implementation_}.min.css">`;
    const pluginScript = `<script type="text/javascript" src="plugins/${name}/${name}.${this.implementation_}.min.js"></script>`;
    if (!style && !this.linksStyle.includes(link)) {
      this.linksStyle.push(link);
    }

    if (!script && !this.pluginScript.includes(pluginScript)) {
      this.pluginScript.push(pluginScript);
    }
  }

  generatePlugins() {
    if (this.plugins === undefined) {
      return '';
    }
    const plugins = this.plugins.map(({ name, params = {} }) => {
      this.handlePluginScrips(name);
      try {
        return `newMap.addPlugin(new IDEE.plugin.${name}(${JSON.stringify(params)}));`;
      } catch (error) {
        handlerErrorPluginWindowSync(error, name);
        return '';
      }
    }, this);
    return plugins.join(' ');
  }

  closeWindows() {
    this.implControl_.removeEventListeners(this.mapsWindows_);
    this.mapsWindows_.slice(1).forEach(({ window }) => {
      window.close();
    });
    this.mapsWindows_.splice(1);
  }

  handlePluginScrips(name) {
    const style = this.getScriptAndLink('link').some((s) => s.includes(`${name.toLowerCase()}.${this.implementation_}.min.css`));
    const script = this.getScriptAndLink('script').some((s) => s.includes(`${name.toLowerCase()}.${this.implementation_}.min.js`));

    const currentUrl = window.location.href;
    if (currentUrl.includes('comparators') && (currentUrl.includes(IDEE.config.API_IDEE_URL))) {
      this.pluginScriptAndLinkAPI(style, script, name.toLowerCase());
    } else {
      handlerErrorURLWindowSync(style, script, name);
    }
  }

  /**
     * Deactivate SpyEye
     *
     * @public
     * @function
     * @api stable
     */
  deactivate() {
    if (this.layerSelected === null) this.layerSelected = this.layers[0];

    if (this.template) this.template.remove();
    this.layerSelected = null;

    this.closeWindows();
  }

  destroy() {
    this.name_ = null;
    this.map_ = null;
    this.layers = null;

    this.closeWindows();
  }

  /**
     * This function compares controls
     *
     * @public
     * @function
     * @param {IDEE.Control} control to compare
     * @api stable
     * @return {Boolean}
     */
  equals(control) {
    return control instanceof WindowSyncControl;
  }
}
