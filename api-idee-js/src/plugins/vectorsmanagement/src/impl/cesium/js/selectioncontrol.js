/**
 * @module IDEE/impl/control/Selectioncontrol
 */
import { SelectInteraction } from './interaction';

/**
 * @classdesc
 * Implementación Cesium de la herramienta de selección (SELECT_INTERACTION): selección
 * por clic en la capa gestionada, con Ctrl para añadir o quitar objetos.
 *
 * @extends {IDEE.impl.Control}
 */
export default class Selectioncontrol extends IDEE.impl.Control {
  /**
   * @constructor
   * @param {IDEE.Map} map Mapa de fachada.
   * @api
   */
  constructor(map) {
    super();

    /**
     * Mapa de fachada.
     * @private
     * @type {IDEE.Map}
     */
    this.facadeMap_ = map;

    /**
     * Interacción de selección activa.
     * @private
     * @type {SelectInteraction|null}
     */
    this.select_ = null;
  }

  /**
   * Activa la selección partiendo de los objetos ya seleccionados. Notifica cada
   * selección a la fachada con onSelect({ features }).
   *
   * @public
   * @function
   * @param {Array<IDEE.Feature>} features Objetos seleccionados.
   * @api
   */
  activateSelection(features = []) {
    this.removeSelectInteraction();
    const layer = this.facadeControl.getLayer();
    if (layer && layer.getImpl().getLayer()) {
      this.select_ = new SelectInteraction(this.facadeMap_, {
        getLayer: () => this.facadeControl.getLayer(),
        onSelect: (selected) => this.facadeControl.onSelect({ features: selected }),
        features,
        toggleKey: 'ctrl',
      });
      this.select_.add();
    }
  }

  /**
   * Quita la interacción de selección.
   *
   * @public
   * @function
   * @api
   */
  removeSelectInteraction() {
    if (this.select_) {
      this.select_.remove();
      this.select_ = null;
    }
  }

  /**
   * Entidades de Cesium de unos objetos geográficos de la API.
   *
   * @public
   * @function
   * @param {Array<IDEE.Feature>} features Objetos geográficos.
   * @returns {Array<Cesium.Entity>} Entidades.
   * @api
   */
  getNativeFeatures(features) {
    return features.map((feature) => feature.getImpl().getFeature());
  }
}
