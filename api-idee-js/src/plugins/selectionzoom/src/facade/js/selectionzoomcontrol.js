/**
 * @module IDEE/control/SelectionZoomControl
 */

import SelectionZoomImpl from 'impl/selectionzoomcontrol';
import template from '../../templates/selectionzoom';
import { getValue } from './i18n/language';
import { normalizeOptions, SOURCE_SRS } from './utils/options';
import { reportProblems } from './utils/problems';

/**
 * Clase CSS de la vista activa.
 * @const
 * @type {String}
 */
const ACTIVE_CLASS = 'activeSelectionZoomDiv';

/**
 * @classdesc
 * Fachada del control SelectionZoom. Normaliza y valida las vistas predefinidas, notifica
 * sus problemas, pinta el panel, gestiona la selección y guarda la vista del mapa previa
 * para restaurarla. Las operaciones de
 * cámara las resuelve la implementación (alias "impl"), que cumple este contrato:
 * - fitExtent(bbox, srs): encuadra [minX, minY, maxX, maxY] en el SRS indicado.
 * - centerOn(center, zoom, srs): centra en [x, y] o [x, y, z] con el zoom indicado.
 * - captureView(): devuelve el estado actual de la vista.
 * - restoreView(view): restaura un estado devuelto por captureView.
 * - destroy(): libera los recursos.
 *
 * "bbox" y "center" de las vistas están en EPSG:3857.
 *
 * @api
 */
export default class SelectionZoomControl extends IDEE.Control {
  /**
   * @constructor
   * @extends {IDEE.Control}
   * @param {Array<Object>|String} views Vistas predefinidas del plugin (objetos o su JSON).
   * @param {Number} order Orden de tabulación.
   * @api stable
   */
  constructor(views, order) {
    if (IDEE.utils.isUndefined(SelectionZoomImpl) || (IDEE.utils.isObject(SelectionZoomImpl)
      && IDEE.utils.isNullOrEmpty(Object.keys(SelectionZoomImpl)))) {
      IDEE.exception(getValue('exception.impl'));
    }
    const impl = new SelectionZoomImpl();
    super('SelectionZoom', impl);

    impl.facadeControl = this;

    const { options, errors, warnings } = normalizeOptions(views);
    reportProblems(errors, warnings);

    /**
     * Vistas válidas normalizadas.
     * @public
     * @type {Array<Object>}
     */
    this.views = options;

    /**
     * Posición de la vista activa en el panel (-1: ninguna).
     * @public
     * @type {Number}
     */
    this.activeView = -1;

    /**
     * Orden de tabulación.
     * @public
     * @type {Number}
     */
    this.order = order;

    /**
     * Tarjetas del panel de cada vista, en el mismo orden que "views".
     * @private
     * @type {Array<HTMLElement>}
     */
    this.elements_ = [];

    /**
     * Vista del mapa anterior a la selección, que se restaura al desactivar la vista activa.
     * @private
     * @type {Object|null}
     */
    this.initialView_ = null;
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
    return new Promise((success, fail) => {
      const html = IDEE.template.compileSync(template, {
        vars: {
          views: this.views,
          translations: {
            headertitle: getValue('tooltip'),
            plugin: getValue('plugin'),
          },
        },
      });

      this.accessibilityTab(html);
      this.listen(html);
      success(html);
    });
  }

  /**
   * Este método activa o desactiva una vista. Al activarla sin ninguna vista activa
   * guarda la vista actual del mapa; al desactivar la vista activa la restaura.
   *
   * @function
   * @public
   * @api
   * @param {Number} index Posición de la vista en el panel.
   */
  toggleView(index) {
    const element = this.elements_[index];
    const view = this.views[index];
    const isActivated = element.classList.contains(ACTIVE_CLASS);
    const impl = this.getImpl();

    this.elements_.forEach((item) => item.classList.remove(ACTIVE_CLASS));

    if (isActivated) {
      if (this.initialView_ !== null) {
        impl.restoreView(this.initialView_);
        this.initialView_ = null;
      }
    } else {
      if (this.initialView_ === null) {
        this.initialView_ = impl.captureView();
      }
      this.activeView = index;
      element.classList.add(ACTIVE_CLASS);
      if (view.bbox) {
        impl.fitExtent(view.bbox, SOURCE_SRS);
      } else {
        impl.centerOn(view.center, view.zoom, SOURCE_SRS);
      }
    }

    this.fire('selectionzoom:activeChanges', [{ activeLayerId: this.activeView }]);
  }

  /**
   * Este método guarda las tarjetas del panel y les añade los eventos de clic e Intro.
   *
   * @function
   * @public
   * @api
   * @param {HTMLElement} html Panel del control.
   */
  listen(html) {
    this.elements_ = Array.from(html.querySelectorAll('div[id^="m-selectionzoom-lyr-"]'));
    this.elements_.forEach((element, index) => {
      element.addEventListener('click', () => this.toggleView(index));
      element.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') this.toggleView(index);
      });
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
    return control instanceof SelectionZoomControl;
  }

  accessibilityTab(html) {
    html.querySelectorAll('[tabindex="0"]').forEach((el) => el.setAttribute('tabindex', this.order));
  }
}
