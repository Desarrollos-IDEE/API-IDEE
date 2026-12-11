/**
 * @module IDEE/control/ZoomExtentControl
 */

import ZoomExtentImpl from 'impl/zoomextentcontrol';
import { getValue } from './i18n/language';

class ZoomExtentControl extends IDEE.Control {
  /**
   * Main constructor of the class. Creates a PluginControl
   * control
   *
   * @constructor
   * @extends {IDEE.Control}
   * @api
   */
  constructor(map) {
    if (IDEE.utils.isUndefined(ZoomExtentImpl) || (IDEE.utils.isObject(ZoomExtentImpl)
      && IDEE.utils.isNullOrEmpty(Object.keys(ZoomExtentImpl)))) {
      IDEE.exception(getValue('exception.impl_zoomextent'));
    }
    const impl = new ZoomExtentImpl();
    super(ZoomExtentControl.NAME, impl);
    impl.facadeControl = this;
    this.map_ = map;
    this.getImpl().createInteraction(map);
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
    const zoomextentactive = html.querySelector('#m-viewmanagement-zoomextent').classList.contains('activated');
    if (!zoomextentactive) {
      html.querySelector('#m-viewmanagement-zoomextent').classList.add('activated');
      this.getImpl().activateClick(this.map_);
      this.escKey_ = this.checkEscKey.bind(this);
      document.addEventListener('keydown', this.escKey_);
    } else {
      this.deactive();
    }
  }

  /**
   * This function disables control when pressing
   * the Escape key
   *
   * @public
   * @function
   * @param {Event} evt
   * @api
   */
  checkEscKey(evt) {
    if (evt.key === 'Escape') {
      this.deactive();
    }
  }

  /**
   * Este método avisa de que el recuadro dibujado no está sobre el mapa
   * y no se puede hacer zoom a él.
   *
   * @public
   * @function
   * @api
   */
  notifyNoSurface() {
    IDEE.toast.warning(getValue('exception.zoomextent_no_surface'), undefined, 6000);
  }

  /**
   * This functions deactive control
   *
   * @public
   * @function
   * @param {Node} html
   * @api
   */
  deactive() {
    document.querySelector('#m-viewmanagement-zoomextent').classList.remove('activated');
    this.getImpl().deactivateClick(this.map_);
    document.removeEventListener('keydown', this.escKey_);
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
    return control instanceof ZoomExtentControl;
  }

  /**
   * This function destroys this control
   *
   * @public
   * @function
   * @api
   */
  destroy() {
    this.getImpl().removeInteraction();
    document.removeEventListener('keydown', this.escKey_);
  }
}

/**
 * Identifier name to this control
 * @const
 * @type {string}
 * @public
 * @api
 */
ZoomExtentControl.NAME = 'ZoomExtentImpl';

export default ZoomExtentControl;
