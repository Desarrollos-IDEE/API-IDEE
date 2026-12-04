/**
 * @module IDEE/impl/control/BackImgLayerControl
 */

/**
 * @classdesc
 * OpenLayers implementation of the BackImgLayer control. The control needs no engine-specific
 * code: the background switching only uses the facade map API (getBaseLayers, addLayers,
 * removeLayers and the layers z-index), which every implementation provides.
 *
 * @extends {IDEE.impl.Control}
 * @api
 */
export default class BackImgLayerControl extends IDEE.impl.Control {}
