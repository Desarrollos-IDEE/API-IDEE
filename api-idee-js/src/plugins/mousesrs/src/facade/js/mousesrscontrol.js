/**
 * @module IDEE/control/MouseSRSControl
 */

import MouseSRSImplControl from 'impl/mousesrscontrol';
import template from '../../templates/mousesrs';
import srsTemplate from '../../templates/srs';
import { getValue } from './i18n/language';

/**
 * Sistema de referencia que se usa cuando el indicado no es válido.
 * @const
 * @type {String}
 */
const DEFAULT_SRS = 'EPSG:4326';

/**
 * Separador entre las coordenadas mostradas.
 * @const
 * @type {String}
 */
const SEPARATOR = '&nbsp;&nbsp;&nbsp;';

/**
 * @typedef {Object} MouseSRSReadout
 * @property {String} srs Código EPSG en el que se muestran las coordenadas.
 * @property {String} label Etiqueta que se muestra junto a las coordenadas.
 * @property {Number} decimals Número de decimales de las coordenadas.
 */

/**
 * @classdesc
 * Fachada del control MouseSRS. Guarda el sistema de referencia elegido y contiene la
 * lógica común a todas las implementaciones: el número de decimales, el formato de las
 * coordenadas y de la altura, la accesibilidad del indicador y el selector de EPSG.
 *
 * Contrato que cumple cada implementación (resuelta con el alias "impl"):
 * - addTo(map, html): crea el indicador y llama a bindReadout y formatPosition.
 * - getSupportedProjections(): proyecciones que se pueden elegir.
 * - ensureProjection(code): Promise<Boolean>, registra la proyección si hace falta.
 * - getProjectionUnits(code): unidades de la proyección ('degrees', 'd', 'm'...).
 * - refresh(): vuelve a crear el indicador con el sistema de referencia actual.
 * - destroy(): libera eventos y recursos.
 *
 * @api
 */
class MouseSRSControl extends IDEE.Control {
  /**
   * @classdesc
   * Main constructor of the class. Creates a PluginControl
   * control
   *
   * @constructor
   * @extends {IDEE.Control}
   * @api
   */
  constructor(options = {}) {
    if (IDEE.utils.isUndefined(MouseSRSImplControl)
      || (IDEE.utils.isObject(MouseSRSImplControl)
      && IDEE.utils.isNullOrEmpty(Object.keys(MouseSRSImplControl)))) {
      IDEE.exception(getValue('exception.impl'));
    }

    const impl = new MouseSRSImplControl(options);
    super('MouseSRS', impl, {
      tooltip: options.tooltip,
      position: options.position,
      order: options.order,
    });

    impl.facadeControl = this;

    /**
     * Coordinates spatial reference system
     * @private
     * @type {String}
     */
    this.srs = options.srs;

    /**
     * Label to show
     * @private
     * @type {String}
     */
    this.label = options.label;

    /**
     * Precision of coordinates
     * @private
     * @type {Number}
     */
    this.precision = options.precision;

    /**
     * Number of decimal digits for geographic coordinates.
     * @private
     * @type {Number}
     */
    this.geoDecimalDigits = options.geoDecimalDigits;

    /**
     * Number of decimal digits for UTM coordinates.
     * @private
     * @type {Number}
     */
    this.utmDecimalDigits = options.utmDecimalDigits;

    /**
     * URL to the help for the icon
     * @private
     * @type {String}
     */
    this.helpUrl = options.helpUrl;

    /**
     * Option to show the SRS of the selected EPSG
     * @private
     * @type {Boolean}
     */
    this.epsgFormat = options.epsgFormat;

    /**
     * Option that allows the EPSG selector modal to be draggable
     * @private
     * @type {Boolean}
     */
    this.draggableDialog = options.draggableDialog;

    /**
     * Diálogo abierto del selector de EPSG.
     * @private
     * @type {HTMLElement|null}
     */
    this.dialog_ = null;

    /**
     * Selector de EPSG del diálogo.
     * @private
     * @type {IDEE.ui.SelectEditable|null}
     */
    this.selectEditable_ = null;

    /**
     * Manejador de la tecla Escape mientras el diálogo está abierto.
     * @private
     * @type {function|null}
     */
    this.onDialogKeyDown_ = null;
  }

  /**
   * This function creates the view
   *
   * @public
   * @function
   * @param {IDEE.Map} map to add the control
   * @api
   */
  createView(map) {
    return new Promise((success, fail) => {
      const html = IDEE.template.compileSync(template, {
        vars: {
          translations: {
            tooltip: this.tooltip,
            plugin: getValue('accessibility.plugin'),
          },
          order: this.order,
        },
      });
      html.style.setProperty('order', this.order, 'important');
      success(html);
    });
  }

  /**
   * Este método comprueba que el sistema de referencia está disponible (si no, usa
   * EPSG:4326 y avisa) y calcula la etiqueta y los decimales con que se muestran las
   * coordenadas.
   *
   * @public
   * @function
   * @returns {Promise<MouseSRSReadout>} Opciones del indicador.
   * @api
   */
  async getReadoutOptions() {
    const impl = this.getImpl();
    if (!await impl.ensureProjection(this.srs)) {
      this.srs = DEFAULT_SRS;
      this.label = this.formatEPSG(this.srs);
      IDEE.dialog.error(`${getValue('exception.srs')} ${this.srs}`);
    }
    const units = impl.getProjectionUnits(this.srs);
    let decimals;
    if (['d', 'degrees'].includes(units) && this.geoDecimalDigits !== undefined) {
      decimals = this.geoDecimalDigits;
    } else if (units === 'm' && this.utmDecimalDigits !== undefined) {
      decimals = this.utmDecimalDigits;
    } else {
      decimals = this.precision;
    }
    return {
      srs: this.srs,
      label: this.epsgFormat ? this.formatEPSG(this.label) : this.label,
      decimals,
    };
  }

  /**
   * Este método da formato a las coordenadas X e Y: decimales fijos, coma decimal y
   * separación con espacios.
   *
   * @public
   * @function
   * @param {Array<Number>} coordinate Coordenada en el sistema de referencia elegido.
   * @param {Number} decimals Número de decimales.
   * @returns {String} Coordenadas en HTML.
   * @api
   */
  formatCoordinates(coordinate, decimals) {
    return coordinate.slice(0, 2)
      .map((value) => value.toFixed(decimals).replace('.', ','))
      .join(SEPARATOR);
  }

  /**
   * Este método indica si una altura se muestra. Es la regla común a todas las
   * implementaciones: solo los números finitos que, redondeados a metros, son mayores
   * que 0. Sin datos (null, undefined, NaN), mientras se consulta, en el mar o fuera de
   * la zona cubierta por el servicio, los servicios devuelven 0 o ningún valor, y la
   * altura no se muestra.
   *
   * @public
   * @function
   * @param {Number|null|undefined} elevation Altura en metros.
   * @returns {Boolean} Verdadero si se muestra.
   * @api
   */
  isElevationShown(elevation) {
    return Number.isFinite(elevation) && Math.round(elevation) > 0;
  }

  /**
   * Este método da formato a la altura: metros redondeados.
   *
   * @public
   * @function
   * @param {Number} elevation Altura en metros.
   * @returns {String} Altura en HTML.
   * @api
   */
  formatElevation(elevation) {
    return `<span class="m-mousesrs-z">${Math.round(elevation)}</span>`;
  }

  /**
   * Este método construye el HTML del indicador: coordenadas, altura (si se muestra,
   * ver isElevationShown) y la etiqueta del sistema de referencia, que abre el selector.
   *
   * @public
   * @function
   * @param {Array<Number>|null} coordinate Coordenada o null si no hay posición.
   * @param {Number|null|undefined} elevation Altura en metros o null si no hay.
   * @param {MouseSRSReadout} readout Opciones del indicador.
   * @returns {String} HTML del indicador.
   * @api
   */
  formatPosition(coordinate, elevation, readout) {
    let html = '';
    if (coordinate) {
      html = this.formatCoordinates(coordinate, readout.decimals);
      if (this.isElevationShown(elevation)) {
        html += `${SEPARATOR}${this.formatElevation(elevation)}`;
      }
    }
    html += ` | <b role="button" tabindex="${this.order}" aria-label="${getValue('accessibility.src')}" class="m-mousesrs-pointer">${readout.label}</b>`;
    return html;
  }

  /**
   * Este método prepara el elemento del indicador: accesibilidad y apertura del
   * selector con clic o Intro.
   *
   * @public
   * @function
   * @param {HTMLElement} element Elemento del indicador.
   * @api
   */
  bindReadout(element) {
    element.setAttribute('role', 'text');
    element.setAttribute('tabIndex', this.order);
    element.addEventListener('click', () => this.openChangeSRS());
    element.addEventListener('keydown', ({ key }) => {
      if (key === 'Enter') {
        this.openChangeSRS();
      }
    });
  }

  /**
   * Este método abre el diálogo para elegir o añadir un EPSG.
   *
   * @public
   * @function
   * @api
   */
  openChangeSRS() {
    this.releaseDialog_();
    const content = IDEE.template.compileSync(srsTemplate, {
      parseToHtml: false,
      vars: {
        hasHelp: this.helpUrl !== undefined && IDEE.utils.isUrl(this.helpUrl),
        helpUrl: this.helpUrl,
        srs_menu: getValue('accessibility.srs_menu'),
        help_epsg: getValue('help_epsg'),
        order: this.order,
      },
    });

    this.dialog_ = IDEE.dialog.info(content, getValue('select_srs'), this.order);
    this.selectEditable_ = new IDEE.ui.SelectEditable({
      id: 'm-mousesrs-epsg',
      items: this.getImpl().getSupportedProjections().map((projection) => projection.codes[0]),
      value: this.srs,
      item: 'EPSG',
      label: getValue('select_srs'),
      order: this.order,
      onSelect: (value) => this.changeSRS(value),
      onCreate: (value) => this.changeSRS(value),
    }).mount(this.dialog_.querySelector('.m-mousesrs-srs-selector-container'));

    const button = this.dialog_.querySelector('div.m-button > button');
    button.innerHTML = getValue('close');
    button.addEventListener('click', () => this.releaseDialog_());

    if (this.draggableDialog) {
      IDEE.utils.draggabillyElement('.m-dialog .m-modal .m-content', '.m-dialog .m-modal .m-content .m-title');
    }

    this.onDialogKeyDown_ = (evt) => {
      if (evt.key === 'Escape') {
        button.click();
      }
    };
    document.addEventListener('keydown', this.onDialogKeyDown_);
  }

  /**
   * Este método cierra el diálogo del selector y elimina sus eventos.
   *
   * @private
   * @function
   */
  releaseDialog_() {
    if (this.onDialogKeyDown_ !== null) {
      document.removeEventListener('keydown', this.onDialogKeyDown_);
      this.onDialogKeyDown_ = null;
    }
    if (this.selectEditable_ !== null) {
      this.selectEditable_.destroy();
      this.selectEditable_ = null;
    }
    if (this.dialog_ !== null) {
      this.dialog_.remove();
      this.dialog_ = null;
    }
  }

  /**
   * Este método cambia el sistema de referencia y vuelve a crear el indicador.
   *
   * @public
   * @function
   * @param {String} value Código EPSG, con o sin el prefijo "EPSG:".
   * @api
   */
  changeSRS(value) {
    const srs = value.startsWith('EPSG:') ? value : `EPSG:${value}`;
    this.srs = srs;
    this.label = srs;
    this.releaseDialog_();
    this.getImpl().refresh();
  }

  /**
   * Este método devuelve el nombre descriptivo (datum y proyección) de un EPSG.
   *
   * @public
   * @function
   * @param {String} epsg Código EPSG.
   * @returns {String} Nombre descriptivo o el propio código si no se conoce.
   * @api
   */
  formatEPSG(epsg) {
    const projection = this.getImpl().getSupportedProjections()
      .find((p) => p.codes.includes(epsg));
    let format = epsg;
    if (projection) {
      format = `${projection.datum} - ${projection.proj} `;
    }
    return format;
  }

  /**
   * This function compares controls
   *
   * @public
   * @function
   * @param {IDEE.Control} control to compare
   * @api
   */
  equals(control) {
    return control instanceof MouseSRSControl;
  }

  /**
   * Este método destruye el control: cierra el selector y libera la implementación.
   *
   * @public
   * @function
   * @api
   */
  destroy() {
    this.releaseDialog_();
    this.getImpl().destroy();
  }
}

/**
   * Nombre para identificar este control.
   * @const
   * @type {string}
   * @public
   * @api
   */
MouseSRSControl.NAME = 'mousesrs';

export default MouseSRSControl;
