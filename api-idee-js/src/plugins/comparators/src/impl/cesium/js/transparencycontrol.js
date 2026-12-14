/**
 * @module IDEE/impl/control/TransparencyControl
 */
import TransparentInteraction from './transparentInteraction';

/**
 * @classdesc
 * Implementación para Cesium del control Transparency.
 *
 * @api
 */
export default class TransparencyControl extends IDEE.impl.Control {
  /**
   * Guarda el mapa.
   *
   * @public
   * @function
   * @param {IDEE.Map} map Mapa.
   * @api stable
   */
  addTo(map) {
    this.map = map;
    this.viewer_ = map.getMapImpl();
    this.freezePosition = false;
  }

  /**
   * Aplica la lupa a la capa.
   *
   * @public
   * @function
   * @param {IDEE.Layer} layers Capa.
   * @param {Number} radius Radio en píxeles.
   * @param {Boolean} freeze Verdadero si la posición está congelada.
   * @api stable
   */
  effectSelected(layers, radius, freeze) {
    layers.setVisible(true);
    if (this.transparentInteraction_ === undefined) {
      this.transparentInteraction_ = new TransparentInteraction(
        this.viewer_,
        (layer) => this.notifyLayerNotComparable_(layer),
      );
    }
    this.transparentInteraction_.setLayer(layers, radius, freeze, this.freezePosition);
  }

  /**
   * Avisa a la fachada de una capa que no se puede comparar.
   *
   * @private
   * @function
   * @param {IDEE.Layer} layer Capa.
   */
  notifyLayerNotComparable_(layer) {
    if (this.facadeControl) {
      this.facadeControl.notifyLayerNotComparable(layer);
    }
  }

  /**
   * Establece el radio.
   *
   * @public
   * @function
   * @param {Number} radius Radio en píxeles.
   * @api stable
   */
  setRadius(radius) {
    if (this.transparentInteraction_ !== undefined) {
      this.transparentInteraction_.setRadius(radius);
    }
  }

  /**
   * Congela o descongela la posición.
   *
   * @public
   * @function
   * @param {Boolean} value Verdadero para congelarla.
   * @api stable
   */
  setFreeze(value) {
    if (this.transparentInteraction_ !== undefined) {
      this.freezePosition = this.transparentInteraction_.pos;
      this.transparentInteraction_.setFreeze(value);
    }
  }

  /**
   * Alterna la congelación de la posición.
   *
   * @public
   * @function
   * @api stable
   */
  toogleFreeze() {
    if (this.transparentInteraction_ !== undefined) {
      this.freezePosition = this.transparentInteraction_.pos;
      this.transparentInteraction_.toogleFreeze();
    }
  }

  /**
   * Retira el efecto.
   *
   * @public
   * @function
   * @api stable
   */
  removeEffects() {
    if (this.transparentInteraction_ !== undefined) {
      this.transparentInteraction_.clear();
    }
  }

  /**
   * Retira el efecto y libera la vista superpuesta.
   *
   * @public
   * @function
   * @api stable
   */
  destroy() {
    if (this.transparentInteraction_ !== undefined) {
      this.transparentInteraction_.destroy();
      this.transparentInteraction_ = undefined;
    }
  }
}
