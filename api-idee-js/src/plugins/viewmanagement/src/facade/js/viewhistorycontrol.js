/**
 * @module IDEE/control/ViewHistoryControl
 */

import template from 'templates/viewhistory';
import ViewHistoryImpl from 'impl/viewhistorycontrol';
import { getValue } from './i18n/language';

export default class ViewHistoryControl extends IDEE.Control {
  /**
   * Main constructor of the class. Creates a PluginControl
   * control
   *
   * @constructor
   * @extends {IDEE.Control}
   * @param {IDEE.Map} map Mapa.
   * @api
   */
  constructor(map) {
    if (IDEE.utils.isUndefined(ViewHistoryImpl) || (IDEE.utils.isObject(ViewHistoryImpl)
      && IDEE.utils.isNullOrEmpty(Object.keys(ViewHistoryImpl)))) {
      IDEE.exception(getValue('exception.impl_viewhistory'));
    }
    const impl = new ViewHistoryImpl();
    super('ViewHistoryImpl', impl);
    impl.facadeMap = map;

    /**
     * Vistas guardadas, de la más antigua a la más reciente.
     * @private
     * @type {Array<Object>}
     */
    this.history_ = [];

    /**
     * Posición de la vista actual en el historial.
     * @private
     * @type {Number}
     */
    this.index_ = -1;

    this.registerViewEvents_();
  }

  /**
   * This function registers view events on map
   *
   * @function
   * @private
   */
  registerViewEvents_() {
    this.saveView_();
    this.getImpl().onViewChange(() => this.saveView_());
  }

  /**
   * Este método guarda la vista actual si es distinta de la vista actual del historial.
   * Descarta las vistas siguientes a la actual.
   *
   * @private
   * @function
   */
  saveView_() {
    const impl = this.getImpl();
    const view = impl.captureView();
    const current = this.history_[this.index_];
    if (current === undefined || !impl.isSameView(view, current)) {
      this.history_ = this.history_.slice(0, this.index_ + 1).concat([view]);
      this.index_ = this.history_.length - 1;
    }
  }

  /**
   * This functions active control
   *
   * @public
   * @function
   * @param {Node} html
   * @api
   */
  active(html) {
    const viewhistoryactive = html.querySelector('#m-viewmanagement-viewhistory').classList.contains('activated');
    this.deactive(html);
    if (!viewhistoryactive) {
      html.querySelector('#m-viewmanagement-viewhistory').classList.add('activated');
      const panel = IDEE.template.compileSync(template, {
        vars: {
          translations: {
            previousView: getValue('previousView'),
            nextView: getValue('nextView'),
          },
        },
      });
      document.querySelector('#div-contenedor-viewmanagement').appendChild(panel);
      html.querySelector('#m-historyprevious-button').addEventListener('click', this.previousStep_.bind(this));
      html.querySelector('#m-historynext-button').addEventListener('click', this.nextStep_.bind(this));
    }
  }

  /**
   * This functions deactive control
   *
   * @public
   * @function
   * @param {Node} html
   * @api
   */
  deactive(html) {
    html.querySelector('#m-viewmanagement-viewhistory').classList.remove('activated');
    const panel = html.querySelector('#m-viewhistory-panel');
    if (panel) {
      document.querySelector('#div-contenedor-viewmanagement').removeChild(panel);
    }
  }

  /**
   * Este método restaura la vista de una posición del historial.
   *
   * @private
   * @function
   * @param {Number} index Posición.
   */
  goTo_(index) {
    if (index >= 0 && index < this.history_.length) {
      this.index_ = index;
      this.getImpl().restoreView(this.history_[index]);
    }
  }

  /**
   * This function shows the next zoom change to the map
   *
   * @private
   * @function
   * @param {Event} evt - Event
   */
  nextStep_(evt) {
    evt.preventDefault();
    evt.target.classList.add('activated');
    setTimeout(() => {
      evt.target.classList.remove('activated');
    }, 1000);
    this.goTo_(this.index_ + 1);
  }

  /**
   * This function shows the previous zoom change to the map
   *
   * @private
   * @function
   * @param {Event} evt - Event
   */
  previousStep_(evt) {
    evt.preventDefault();
    evt.target.classList.add('activated');
    setTimeout(() => {
      evt.target.classList.remove('activated');
    }, 1000);
    this.goTo_(this.index_ - 1);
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
    return control instanceof ViewHistoryControl;
  }

  /**
   * This function destroys this control
   *
   * @public
   * @function
   * @api
   */
  destroy() {
    this.getImpl().offViewChange();
  }
}
