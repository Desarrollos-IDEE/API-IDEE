/**
 * @module IDEE/impl/control/BackImgLayerControl
 */

/**
 * @classdesc
 * Cesium implementation of the BackImgLayer control. The control needs no engine-specific code:
 * the background switching only uses the facade map API (getBaseLayers, addLayers, removeLayers
 * and the layers z-index). In Cesium the options are imagery layers ordered by z-index, and the
 * terrain is never a base layer, so changing the background keeps it.
 *
 * @extends {IDEE.impl.Control}
 * @api
 */
export default class BackImgLayerControl extends IDEE.impl.Control {}
