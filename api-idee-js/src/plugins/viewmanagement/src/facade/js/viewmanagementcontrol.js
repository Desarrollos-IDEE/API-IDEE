/**
 * @module IDEE/control/ViewManagementControl
 */
import ViewManagementImpl from 'impl/viewmanagement';
import template from '../../templates/viewmanagement';
import { getValue } from './i18n/language';
import ViewHistoryControl from './viewhistorycontrol';
import ZoomPanelControl from './zoompanelcontrol';
import PredefinedZoomControl from './predefinedzoomcontrol';
import ZoomExtentControl from './zoomextentcontrol';
import { resolvePredefinedZoom } from './utils/options';
import { reportProblems } from './utils/problems';

class ViewManagementControl extends IDEE.Control {
  /**
   * Main constructor of the class. Creates a PluginControl
   * control
   *
   * @constructor
   * @extends {IDEE.Control}
   * @api
   */
  constructor(predefinedzoom, zoomextent, viewhistory, zoompanel, order) {
    if (IDEE.utils.isUndefined(ViewManagementImpl) || (IDEE.utils.isObject(ViewManagementImpl)
      && IDEE.utils.isNullOrEmpty(Object.keys(ViewManagementImpl)))) {
      IDEE.exception(getValue('exception.impl'));
    }

    const impl = new ViewManagementImpl();
    super(ViewManagementControl.NAME, impl);

    const { views, errors, warnings } = resolvePredefinedZoom(predefinedzoom);
    reportProblems(errors, warnings);

    /**
     * Valid predefined views. The control PredefinedZoom is added only if there is any.
     * @private
     * @type {Array<Object>}
     */
    this.views_ = views;

    /**
     * Indicates if the control ZoomExtent is added to the plugin
     * @private
     * @type {Boolean}
     */
    this.zoomextent_ = zoomextent;

    /**
     * Indicates if the control ViewHistory is added to the plugin
     * @private
     * @type {Boolean}
     */
    this.viewhistory_ = viewhistory;

    /**
     * Indicates if the control ZoomPanel is added to the plugin
     * @private
     * @type {Boolean}
     */
    this.zoompanel_ = zoompanel;

    /**
     * Order of plugin
     * @public
     * @type {Number}
     */
    this.order = order;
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
    this.map_ = map;
    return new Promise((success, fail) => {
      const html = IDEE.template.compileSync(template, {
        vars: {
          predefinedzoom: this.views_.length > 0,
          zoomextent: this.zoomextent_,
          viewhistory: this.viewhistory_,
          zoompanel: this.zoompanel_,
          translations: {
            headertitle: getValue('tooltip'),
            plugin: getValue('plugin'),
            predefinedzoom: getValue('predefinedzoom'),
            zoomextent: getValue('zoomextent'),
            viewhistory: getValue('viewhistory'),
            zoompanel: getValue('zoompanel'),
          },
        },
      });
      this.html = html;
      if (this.views_.length > 0) {
        this.predefinedzoomControl = new PredefinedZoomControl(map, this.views_);
        this.bindButton_(html, 'predefinedzoom', this.predefinedzoomControl);
      }
      if (this.zoomextent_) {
        this.zoomextentControl = new ZoomExtentControl(map);
        this.bindButton_(html, 'zoomextent', this.zoomextentControl);
      }
      if (this.viewhistory_) {
        this.viewhistoryControl = new ViewHistoryControl(map);
        this.bindButton_(html, 'viewhistory', this.viewhistoryControl);
      }
      if (this.zoompanel_) {
        this.zoompanelControl = new ZoomPanelControl(map);
        this.bindButton_(html, 'zoompanel', this.zoompanelControl);
      }
      this.accessibilityTab(html);
      success(html);
    });
  }

  /**
   * Este método activa un control al pulsar su botón.
   *
   * @private
   * @function
   * @param {HTMLElement} html Panel del plugin.
   * @param {String} name Nombre del control.
   * @param {IDEE.Control} control Control.
   */
  bindButton_(html, name, control) {
    const button = html.querySelector(`#m-viewmanagement-${name}`);
    const activate = () => {
      this.deactive(html, name);
      control.active(html);
    };
    button.addEventListener('click', activate);
    button.addEventListener('keydown', ({ key }) => {
      if (key === 'Enter') {
        activate();
      }
    });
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
    return control instanceof ViewManagementControl;
  }

  /**
   * This function deactivates the activated control
   * before activating another
   *
   * @public
   * @function
   * @param {Node} html
   * @param {String} control
   * @api
   */
  deactive(html, control) {
    const active = html.querySelectorAll('#m-viewmanagement-previews .activated')[0];
    if (active && !active.id.includes(control)) {
      if (active.id === 'm-viewmanagement-zoomextent') {
        this.zoomextentControl.deactive();
      }
      active.classList.remove('activated');
      const container = document.querySelector('#div-contenedor-viewmanagement');
      if (container && container.children.length > 1) {
        container.removeChild(container.children[1]);
      }
    }
  }

  /**
   * This function changes number of tabindex
   *
   * @public
   * @function
   * @param {Node} html
   * @api
   */
  accessibilityTab(html) {
    html.querySelectorAll('[tabindex="0"]').forEach((el) => el.setAttribute('tabindex', this.order));
  }

  /**
   * This function destroys controls inside this control
   *
   * @public
   * @function
   * @api
   */
  destroy() {
    [
      this.predefinedzoomControl,
      this.zoomextentControl,
      this.viewhistoryControl,
      this.zoompanelControl,
    ].forEach((control) => {
      if (!IDEE.utils.isNullOrEmpty(control)) {
        control.destroy();
      }
    });
  }
}

/**
 * Identifier name to this control
 * @const
 * @type {string}
 * @public
 * @api
 */
ViewManagementControl.NAME = 'ViewManagement';

export default ViewManagementControl;
