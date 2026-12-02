/**
 * @module IDEE/control/PredefinedZoomControl
 */
import template from 'templates/predefinedzoom';
import PredefinedZoomImpl from 'impl/predefinedzoomcontrol';
import { getValue } from './i18n/language';
import { SOURCE_SRS } from './utils/options';

export default class PredefinedZoomControl extends IDEE.Control {
  /**
   * Main constructor of the class. Creates a PluginControl
   * control
   *
   * @constructor
   * @extends {IDEE.Control}
   * @param {IDEE.Map} map Mapa.
   * @param {Array<Object>} views Vistas normalizadas (ver utils/options).
   * @api
   */
  constructor(map, views) {
    if (IDEE.utils.isUndefined(PredefinedZoomImpl) || (IDEE.utils.isObject(PredefinedZoomImpl)
      && IDEE.utils.isNullOrEmpty(Object.keys(PredefinedZoomImpl)))) {
      IDEE.exception(getValue('exception.impl_predefinedzoom'));
    }
    const impl = new PredefinedZoomImpl();
    super('PredefinedZoomImpl', impl);
    impl.facadeMap = map;

    this.savedZooms_ = views;
    this.map = map;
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
    const predefinedzoomactive = html.querySelector('#m-viewmanagement-predefinedzoom').classList.contains('activated');
    this.deactive(html);
    if (!predefinedzoomactive) {
      if (this.savedZooms_.length > 1) {
        html.querySelector('#m-viewmanagement-predefinedzoom').classList.add('activated');
        const panel = IDEE.template.compileSync(template);
        this.savedZooms_.forEach((view) => {
          const newDiv = document.createElement('div');
          newDiv.classList.add('m-predefinedzoom-button-container');
          const newBtn = document.createElement('button');
          newBtn.setAttribute('class', 'g-cartografia-viewmanagement-icon-expand');
          const label = this.getLabel_(view);
          newBtn.setAttribute('id', `m-predefinedzoom-${view.index + 1}`);
          newBtn.setAttribute('title', label);
          newDiv.addEventListener('click', () => this.zoomToView_(newBtn, view));
          const newSpan = document.createElement('span');
          newSpan.classList.add('m-predefinedzoom-namezoom');
          newSpan.textContent = label;
          newDiv.appendChild(newBtn);
          newDiv.appendChild(newSpan);
          panel.appendChild(newDiv);
        });
        document.querySelector('#div-contenedor-viewmanagement').appendChild(panel);
      } else {
        const element = html.querySelector('#m-viewmanagement-predefinedzoom');
        element.classList.add('activated');
        this.zoomToView_(element, this.savedZooms_[0]);
      }
    }
  }

  /**
   * Este método devuelve el nombre de una vista o «Vista n»
   * si no lo tiene.
   *
   * @private
   * @function
   * @param {Object} view Vista normalizada.
   * @returns {String} Texto de la vista.
   */
  getLabel_(view) {
    return view.label === null ? `${getValue('view')} ${view.index + 1}` : view.label;
  }

  /**
   * Este método hace zoom a una vista según su modalidad.
   *
   * @private
   * @function
   * @param {Node} element Botón pulsado.
   * @param {Object} view Vista normalizada.
   */
  zoomToView_(element, view) {
    if (view.bbox) {
      this.zoomToGivenBox(element, view.bbox);
    } else {
      this.zoomToCenter(element, view.center, view.zoom);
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
    html.querySelector('#m-viewmanagement-predefinedzoom').classList.remove('activated');
    const panel = html.querySelector('#m-predefinedzoom-panel');
    if (panel) {
      document.querySelector('#div-contenedor-viewmanagement').removeChild(panel);
    }
  }

  /**
   * Zooms to predefined Bbox.
   *
   * @function
   * @public
   * @param {Node} element
   * @param {Array<Number>} bbox [minX, minY, maxX, maxY] en EPSG:3857.
   * @api
   */
  zoomToGivenBox(element, bbox) {
    element.classList.add('activated');
    setTimeout(() => {
      element.classList.remove('activated');
    }, 1000);
    this.getImpl().fitExtent(bbox, SOURCE_SRS);
  }

  /**
   * Zooms to predefined center with a zoom level.
   *
   * @function
   * @public
   * @param {Node} element
   * @param {Array<Number>} center [x, y] o [x, y, z] en EPSG:3857.
   * @param {Number} zoom
   * @api
   */
  zoomToCenter(element, center, zoom) {
    element.classList.add('activated');
    setTimeout(() => {
      element.classList.remove('activated');
    }, 1000);
    this.getImpl().centerOn(center, zoom, SOURCE_SRS);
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
    return control instanceof PredefinedZoomControl;
  }

  /**
   * Este método destruye el control.
   *
   * @public
   * @function
   * @api
   */
  destroy() {
    this.getImpl().destroy();
  }
}
