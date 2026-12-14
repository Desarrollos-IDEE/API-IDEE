/**
 * @module IDEE/control/ImplementationSwitcher
 */
import 'assets/css/controls/implementationswitcher';
import ImplementationSwitcherImpl from 'impl/control/ImplementationSwitcher';
import template from 'templates/implementationswitcher';
import myhelp from 'templates/implementationswitcherhelp';
import ControlBase from './Control';
import { compileSync as compileTemplate } from '../util/Template';
import Exception from '../exception/exception';
import { getValue } from '../i18n/language';
import { IMPLEMENTATION_CHANGE } from '../event/eventtype';
import {
  isUndefined, isNullOrEmpty, isObject,
  isBoolean,
} from '../util/Utils';
import * as Dialog from '../dialog';
import * as Position from '../ui/position';
import {
  getRegistry, captureState, restoreState, trackLayers, isLayerReference,
} from '../util/ImplementationState';
import {
  activateImplementation,
  getImplementations,
  loadPlugins,
  toggleStylesheets,
} from '../util/ImplementationLoader';

/**
 * Evento de `window` que avisa del mapa nuevo tras cambiar de implementación.
 * `event.detail`: { map, implementation, previous }.
 * @const
 * @type {string}
 */

/**
 * @typedef {Object} module:IDEE/control/ImplementationSwitcher~Options
 * @api
 * @property {String} [position] Posición del control en el mapa.
 * @property {Boolean} [collapsible] Indica si el control es colapsable.
 * @property {Boolean} [collapsed] Indica si el control está colapsado.
 * @property {String} [tooltip] Texto del tooltip.
 * @property {Number} [order] Accesibilidad, z-index.
 * @property {Object} [vendorOptions] Opciones específicas para la implementación.
 */

/**
 * @classdesc
 * Agrega la herramienta de cambio de implementación (p. ej. OpenLayers ⇄ Cesium).
 *
 * Como ol-cesium, cada núcleo se carga una sola vez y se conserva: al volver a una
 * implementación no se recarga nada. En cada cambio se guarda un estado del mapa
 * independiente de la implementación (vista, capas, grupos, secciones, controles, plugins
 * con sus opciones, configuración e idioma) y se recrea el mapa con el núcleo de destino.
 * Lo que el destino no admite se conserva y se recupera al volver.
 *
 * Las implementaciones disponibles salen de `IDEE.config.implementationswitcher`:
 * `[{ id, type, title, js, css, plugins: { <nombre>: { js, css } } }]`. Sin `plugins`, los
 * ficheros de cada plugin se buscan en `${API_IDEE_URL}plugins/<nombre>/<nombre>.<type>.min.js`.
 *
 * Antes de cambiar, el control pregunta, uno a uno, a los plugins y controles del mapa que
 * tengan el método `beforeImplementationChange()`. Cada uno decide qué hacer con su estado
 * (por ejemplo, pedir al usuario que guarde los cambios pendientes) y devuelve, o resuelve,
 * `false` para cancelar el cambio.
 *
 * Los plugins y los controles del núcleo se recrean con sus opciones. Uno con estado propio
 * (por ejemplo, la opción elegida o el paso de la línea de tiempo) puede definir
 * `getImplementationOptions()`, que devuelve las opciones con las que se recreará; en ese
 * caso, sus capas (instancias de `IDEE.Layer`) también se recrean en el núcleo de destino. Las
 * que este no admite llegan sin crear (ver `isUnavailableLayer`) y se recuperan al volver. Las
 * capas del mapa que un plugin o un control vuelve a crear él mismo (por ejemplo, las de sus
 * opciones) las devuelve su método `getImplementationLayers()`, y el cambio no las guarda
 * como capas del mapa.
 *
 * Las capas que se cargan desde una fuente (GeoJSON, KML, GPX, WFS, OGC API y tablas de
 * GeoPackage) conservan sus ediciones: si sus objetos han cambiado desde que se cargaron,
 * se llevan al mapa nuevo.
 *
 * Tras el cambio se lanza en `window` el evento `IDEE.evt.IMPLEMENTATION_CHANGE`
 * (`'idee:implementationchange'`) con el mapa nuevo. El mapa anterior se destruye: el código
 * que guarde referencias al mapa o a sus plugins y las use después del cambio debe
 * actualizarlas al recibir este evento.
 *
 * @property {Boolean} [collapsible=true] Indica si el control es colapsable.
 * @property {Boolean} [collapsed=true] Indica si el control está colapsado.
 *
 * @api
 * @extends {IDEE.Control}
 */
class ImplementationSwitcher extends ControlBase {
  /**
   * Constructor principal de la clase.
   *
   * @constructor
   * @param {module:IDEE/control/ImplementationSwitcher~Options} options Opciones de configuración
   * para el control de fachada.
   * @example
   * const control = new IDEE.control.ImplementationSwitcher({
   *   position: 'right',
   *   tooltip: 'Cambiar implementación',
   *   order: 1,
   *   collapsible: true,
   * });
   * @api
   */
  constructor(options = {}) {
    if (isUndefined(ImplementationSwitcherImpl) || (isObject(ImplementationSwitcherImpl)
      && isNullOrEmpty(Object.keys(ImplementationSwitcherImpl)))) {
      Exception(getValue('exception').implementationswitcher_method);
    }

    const implementationSwitcherImpl = new ImplementationSwitcherImpl();

    super(ImplementationSwitcher.NAME, implementationSwitcherImpl, options);

    this.position = options.position ?? Position.RIGHT;

    if (!window.implementations) {
      window.implementations = (IDEE.config.implementationswitcher || []).map((impl) => ({
        ...impl,
        epsg: impl.type === 'cesium' ? 'EPSG:4979' : impl.epsg,
      }));
    }

    this.collapsible = isBoolean(options.collapsible) ? options.collapsible : true;

    this.collapsed = isBoolean(options.collapsed) ? options.collapsed : this.collapsible;

    this.switching_ = false;
  }

  /**
   * Implementaciones configuradas, marcando la del mapa actual.
   *
   * @public
   * @function
   * @param {IDEE.Map} map Mapa actual.
   * @returns {Array<Object>} Implementaciones.
   * @api
   */
  getImplementations(map) {
    const current = map ? map.getImplementation() : undefined;
    return getImplementations().map((implementation) => ({
      ...implementation,
      selected: implementation.type === current,
    }));
  }

  /**
   * Este método crea la vista del mapa especificado.
   *
   * @public
   * @function
   * @param {IDEE.Map} map Añade el control al mapa.
   * @returns {Promise} HTML generado, promesa.
   * @api
   */
  createView(map) {
    trackLayers(map);
    return new Promise((resolve) => {
      this.html = compileTemplate(template, {
        vars: {
          title: this.tooltip ?? getValue(ImplementationSwitcher.NAME).title,
          description: getValue(ImplementationSwitcher.NAME).description,
          implementations: this.getImplementations(map),
        },
      });

      this.listen(this.html);

      resolve(this.html);
    });
  }

  /**
   * Esta función agrega el detector de eventos en el desplegable de implementaciones.
   * @param {HTMLElement} html Elemento desplegable.
   * @function
   * @public
   * @api
   */
  listen(html) {
    html.querySelectorAll('select#m-implementationswitcher-select').forEach((element) => {
      element.addEventListener('change', (e) => {
        const implementation = this.getImplementations(this.map)[e.target.selectedIndex];
        this.switchTo(implementation).catch((error) => {
          // eslint-disable-next-line no-console
          console.error(error);
        });
      });
    });
  }

  /**
   * Cambia el mapa a otra implementación conservando su estado.
   *
   * @public
   * @function
   * @param {Object} implementation Entrada de `IDEE.config.implementationswitcher`.
   * @returns {Promise<IDEE.Map>} Mapa nuevo (el actual si no hay cambio).
   * @api
   */
  async switchTo(implementation) {
    const map = this.map;
    const previous = map.getImplementation();
    if (isNullOrEmpty(implementation) || implementation.type === previous || this.switching_) {
      return map;
    }
    this.switching_ = true;

    if (!(await this.confirmChange_(map))) {
      this.resetSelect_(previous);
      this.switching_ = false;
      return map;
    }

    const registry = getRegistry();
    const source = window.IDEE;
    const message = `${getValue(ImplementationSwitcher.NAME).load_error} ${implementation.title || implementation.type}`;
    const fail = (error) => {
      // eslint-disable-next-line no-console
      console.error(error);
      window.IDEE = source;
      toggleStylesheets(registry, previous);
      Dialog.error(message, getValue(ImplementationSwitcher.NAME).title);
    };

    let state;
    let target;
    try {
      state = captureState(map);
      target = await activateImplementation(implementation);
      await loadPlugins(implementation, state.plugins);
    } catch (error) {
      fail(error);
      this.resetSelect_(previous);
      this.switching_ = false;
      return map;
    }

    const container = map.getFrameContainer();
    try {
      map.removePlugins(map.getPlugins());
    } catch (error) {
      // eslint-disable-next-line no-console
      console.warn(error);
    }
    try {
      map.destroy();
    } catch (error) {
      // eslint-disable-next-line no-console
      console.warn(error);
    }

    let newMap;
    try {
      // Código del núcleo de destino: crea el mapa con sus propias clases
      newMap = target.control.ImplementationSwitcher.restoreState(state, container);
    } catch (error) {
      // Sin mapa en destino: se recupera el de origen
      fail(error);
      newMap = ImplementationSwitcher.restoreState(state, container);
    }

    this.switching_ = false;
    window.dispatchEvent(new CustomEvent(IMPLEMENTATION_CHANGE, {
      detail: { map: newMap, implementation: newMap.getImplementation(), previous },
    }));
    return newMap;
  }

  /**
   * Pregunta a los plugins y controles del mapa con `beforeImplementationChange()` si se
   * puede cambiar de implementación. Si uno devuelve `false` o falla, no se pregunta al resto.
   *
   * @private
   * @function
   * @param {IDEE.Map} map Mapa actual.
   * @returns {Promise<Boolean>} Verdadero si todos aceptan el cambio.
   */
  confirmChange_(map) {
    const participants = [...map.getPlugins(), ...map.getControls()]
      .filter((item) => item && typeof item.beforeImplementationChange === 'function');
    return participants.reduce((previous, item) => previous.then((accepted) => {
      if (!accepted) return false;
      return Promise.resolve()
        .then(() => item.beforeImplementationChange())
        .then((result) => result !== false, (error) => {
          // eslint-disable-next-line no-console
          console.error(error);
          return false;
        });
    }), Promise.resolve(true));
  }

  /** Vuelve a marcar en el desplegable la implementación actual. @private */
  resetSelect_(type) {
    const select = this.html && this.html.querySelector('select#m-implementationswitcher-select');
    const index = this.getImplementations(this.map).findIndex((impl) => impl.type === type);
    if (select && index >= 0) select.selectedIndex = index;
  }

  /**
   * Captura el estado del mapa independiente de la implementación.
   *
   * @public
   * @function
   * @param {IDEE.Map} map Mapa.
   * @returns {Object} Estado.
   * @api
   */
  static captureState(map) {
    return captureState(map);
  }

  /**
   * Recrea un mapa a partir de un estado capturado, con el núcleo actual.
   *
   * @public
   * @function
   * @param {Object} state Estado capturado.
   * @param {HTMLElement} container Contenedor del mapa.
   * @returns {IDEE.Map} Mapa.
   * @api
   */
  static restoreState(state, container) {
    return restoreState(state, container);
  }

  /**
   * Indica si un valor de las opciones de un plugin es una capa que el núcleo actual no ha
   * podido crear al cambiar de implementación.
   *
   * @public
   * @function
   * @param {*} value Valor de las opciones del plugin.
   * @returns {Boolean} Verdadero si la capa no está disponible en el núcleo actual.
   * @api
   */
  static isUnavailableLayer(value) {
    return isLayerReference(value);
  }

  /**
   * Obtiene la ayuda del control
   *
   * @function
   * @public
   * @api
  */
  getHelp() {
    const textHelp = getValue(ImplementationSwitcher.NAME).textHelp;
    return {
      title: ImplementationSwitcher.NAME,
      content: new Promise((success) => {
        const html = compileTemplate(myhelp, {
          vars: {
            urlImages: `${IDEE.config.STATIC_RESOURCES_URL}/imagenes/controles`,
            translations: {
              help1: textHelp.text1,
              help2: textHelp.text2,
            },
          },
        });
        success(html);
      }),
    };
  }

  equals(obj) {
    const equals = (obj instanceof ImplementationSwitcher);
    return equals;
  }
}

/**
 * Nombre del control.
 * @const
 * @type {string}
 * @public
 * @api
 */
ImplementationSwitcher.NAME = 'implementationswitcher';

/**
 * Evento de `window` que avisa del mapa nuevo tras cambiar de implementación.
 * @const
 * @type {string}
 * @public
 * @deprecated Usar IDEE.evt.IMPLEMENTATION_CHANGE.
 * @api
 */
ImplementationSwitcher.CHANGE_EVENT = IMPLEMENTATION_CHANGE;

export default ImplementationSwitcher;
