/**
 * @module IDEE/control/Panzoombar
 */
import 'assets/css/controls/panzoombar';
import myhelp from 'templates/panzoombarhelp';
import templateCesium from 'templates/panzoombarCesium';
import PanzoombarImpl from 'impl/control/Panzoombar';
import FacadeControl from './Control';
import { isUndefined, isNullOrEmpty, isObject } from '../util/Utils';
import Exception from '../exception/exception';
import { compileSync as compileTemplate } from '../util/Template';
import { getValue } from '../i18n/language';
import * as Position from '../ui/position';
import * as MapImplType from '../../../impl/common/mapImplType';

/**
 * @typedef {Object} module:IDEE/control/Panzoombar~Options
 * @api
 * @property {string} [position] Posición del control en el mapa.
 * @property {Object} [vendorOptions] Opciones de proveedor para la biblioteca base.
 * @property {String} [tooltip] Texto del tooltip.
 * @property {Number} [order] Accesibilidad, z-index.
 */

/**
 * @classdesc
 * Añade una barra de desplazamiento para acercar/alejar el mapa.
 *
 * @api
 * @extends {FacadeControl}
 */
class Panzoombar extends FacadeControl {
  /**
   * Constructor principal de la clase.
   *
   * @constructor
   * @param {module:IDEE/control/Panzoombar~Options} options recibe las opciones de
   * configuración por defecto
   * @example
   * const control = new IDEE.control.Panzoombar({
   *   position: 'left',
   *   tooltip: 'Barra de zoom',
   *   order: 1,
   *   vendorOptions: { className: 'm-panzoombar' },
   * });
   * @api
   */
  constructor(options = {}) {
    if (isUndefined(PanzoombarImpl) || (isObject(PanzoombarImpl)
      && isNullOrEmpty(Object.keys(PanzoombarImpl)))) {
      Exception(getValue('exception').panzoombar_method);
    }

    // implementation of this control
    const impl = new PanzoombarImpl(options.vendorOptions);

    // calls the super constructor
    super(Panzoombar.NAME, impl, options);

    // Asignar la posición
    this.position = options.position ?? Position.LEFT;
  }

  /**
   * Esta función crea la vista del mapa especificado.
   *
   * @public
   * @function
   * @param {IDEE.Map} map Mapa
   * @returns {Promise} Plantilla HTML.
   * @api
   */
  createView(map) {
    if (map.getImplementation() === MapImplType.Cesium) {
      // Asigna al elemento de Fachada
      this.element = compileTemplate(templateCesium);
      return this.element;
    }
    // Obtiene el DOM de OL
    const element = this.getImpl().getElement();
    // Asigna al elemento de Fachada
    this.element = element;
    return element;
  }

  /**
   * Obtiene la ayuda del control
   *
   * @function
   * @public
   * @api
  */
  getHelp() {
    const textHelp = getValue('panzoombar').textHelp;
    return {
      title: Panzoombar.NAME,
      content: new Promise((success) => {
        const html = compileTemplate(myhelp, {
          vars: {
            urlImages: `${IDEE.config.STATIC_RESOURCES_URL}/imagenes/controles`,
            translations: {
              help1: textHelp.text1,
            },
          },
        });
        success(html);
      }),
    };
  }

  /**
   * Esta función comprueba si un objeto es igual
   * a este control.
   *
   * @public
   * @function
   * @param {*} obj Objeto a comparar.
   * @returns {boolean} Iguales devuelve verdadero, falso si no son iguales.
   * @api
   */
  equals(obj) {
    const equals = (obj instanceof Panzoombar);
    return equals;
  }
}

/**
 * Nombre para identificar este control.
 * @const
 * @type {string}
 * @public
 * @api
 */
Panzoombar.NAME = 'panzoombar';

export default Panzoombar;
