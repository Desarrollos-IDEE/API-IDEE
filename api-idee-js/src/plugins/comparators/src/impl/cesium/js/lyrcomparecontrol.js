/**
 * @module IDEE/impl/control/Lyrcomparecontrol
 */
import LyrcompareInteraction from './lyrcompareinteraction';

/**
 * @classdesc
 * Implementación para Cesium del control LyrCompare.
 *
 * @api
 */
export default class Lyrcomparecontrol extends IDEE.impl.Control {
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
  }

  /**
   * Aplica la cortina a las capas.
   *
   * @public
   * @function
   * @param {IDEE.Layer} lyrA Capa A.
   * @param {IDEE.Layer} lyrB Capa B.
   * @param {IDEE.Layer} lyrC Capa C.
   * @param {IDEE.Layer} lyrD Capa D.
   * @param {Number} opacityVal Opacidad.
   * @param {Number} staticDivision Tipo de división.
   * @param {Number} comparisonMode Modo de comparación.
   * @api stable
   */
  effectSelectedCurtain(lyrA, lyrB, lyrC, lyrD, opacityVal, staticDivision, comparisonMode) {
    if (lyrA && lyrB) {
      lyrA.setVisible(true);
      lyrB.setVisible(true);
      if (this.interaction_ === undefined) {
        this.interaction_ = new LyrcompareInteraction(
          this.viewer_,
          (layer) => this.notifyLayerNotComparable_(layer),
        );
      }
      this.interaction_.setLayers(lyrA, lyrB, lyrC, lyrD);
      this.setOpacity(opacityVal);
      this.setComparisonMode(comparisonMode);
      this.setStaticDivision(staticDivision);
    }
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
   * Muestra u oculta C y D según el modo.
   *
   * @public
   * @function
   * @api stable
   */
  setVisibilityLayersCD() {
    if (this.interaction_ !== undefined) {
      this.interaction_.setVisibilityLayersCD();
    }
  }

  /**
   * Establece la opacidad de las capas.
   *
   * @public
   * @function
   * @param {Number} opacityVal Opacidad.
   * @api stable
   */
  setOpacity(opacityVal) {
    if (this.interaction_ !== undefined) {
      this.interaction_.setOpacity(opacityVal);
    }
  }

  /**
   * Establece el modo de comparación.
   *
   * @public
   * @function
   * @param {Number} comparisonMode Modo.
   * @api stable
   */
  setComparisonMode(comparisonMode) {
    if (this.interaction_ !== undefined) {
      this.interaction_.setComparisonMode(comparisonMode);
    }
    this.setVisibilityLayersCD();
  }

  /**
   * Establece el tipo de división.
   *
   * @public
   * @function
   * @param {Number} staticDivision Tipo de división.
   * @api stable
   */
  setStaticDivision(staticDivision) {
    if (this.interaction_ !== undefined) {
      this.interaction_.setStaticDivision(staticDivision);
    }
  }

  /**
   * Retira el efecto de cortina.
   *
   * @public
   * @function
   * @api stable
   */
  removeEffectsCurtain() {
    if (this.interaction_ !== undefined) {
      this.interaction_.clear();
    }
  }

  /**
   * Retira la interacción de cortina.
   *
   * @public
   * @function
   * @api stable
   */
  removeInteraction() {}

  /**
   * Retira la cortina y libera las vistas superpuestas.
   *
   * @public
   * @function
   * @api stable
   */
  destroy() {
    if (this.interaction_ !== undefined) {
      this.interaction_.destroy();
      this.interaction_ = undefined;
    }
  }
}
